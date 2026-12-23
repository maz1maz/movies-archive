import { protectionStatus } from './protection.js'
import { parseFilmRow } from './filmsDb.js'

// هشدار خطای سرور از طریق تلگرام — اگه TELEGRAM_BOT_TOKEN و TELEGRAM_CHAT_ID
// (هر دو wrangler secret) ست نشده باشن، بی‌سروصدا رد می‌شه. برای گرفتن این دوتا:
//   ۱) با @BotFather تو تلگرام یه بات بساز، توکنش رو بگیر (TELEGRAM_BOT_TOKEN)
//   ۲) به بات پیام بده، بعد https://api.telegram.org/bot<TOKEN>/getUpdates رو باز کن
//      و chat.id رو از جواب JSON بردار (TELEGRAM_CHAT_ID)
export async function notifyServerError(env, message) {
  const token = env.TELEGRAM_BOT_TOKEN
  const chatId = env.TELEGRAM_CHAT_ID
  if (!token || !chatId) return
  return fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text: `🎬 Cinefilm Archive — خطای سرور:\n${message}`,
    }),
    signal: AbortSignal.timeout(8000),
  }).then(response => response.ok).catch(() => false)
}


// هر روز ساعت ۴ بامداد UTC (یه ساعت بعد از enrichment) کل جدول films رو به‌صورت
// JSON در KV ذخیره می‌کنه؛ کلید بر اساس تاریخ ساخته می‌شه (backup:YYYY-MM-DD) تا
// تاریخچه‌ی روزانه حفظ بشه. بکاپ‌های قدیمی‌تر از ۳۰ روز خودکار پاک می‌شن تا فضای
// KV پر نشه. یه کلید ثابت "backup:latest" هم برای دسترسی سریع نگه داشته می‌شه.
//
// علاوه بر KV (که هر دو رو Cloudflare نگه می‌داره)، یه کپی هم رو GitHub push
// می‌شه (backups/latest-backup.json تو همون repo) تا اگه یه روز خود اکانت
// Cloudflare مشکل پیدا کرد (هک/تعلیق/حذف اشتباه)، یه نسخه‌ی کاملاً جدا هم
// وجود داشته باشه. این بخش نیاز به GITHUB_BACKUP_TOKEN داره (wrangler secret)؛
// اگه ست نشده باشه، فقط رد می‌شه و بکاپ KV طبق معمول انجام می‌شه.
// داده‌ی خام و متن JSON کل آرشیو هم‌زمان در حافظه نگهداری نمی‌شوند.
export async function compressFilms(db, size = 1000) {
  const { count, revision } = await db.prepare(
    'SELECT COUNT(*) AS count, (SELECT COALESCE(MAX(revision), 0) FROM archive_changes) AS revision FROM films'
  ).first()
  if (!count) throw new Error('Empty film archive')
  const backedUpAt = new Date().toISOString()
  const encoder = new TextEncoder()
  let after = 0, written = 0
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode(`{"backedUpAt":"${backedUpAt}","count":${count},"films":[`))
    },
    async pull(controller) {
      const { results } = await db.prepare('SELECT rowid AS _rid, * FROM films WHERE rowid > ? ORDER BY rowid LIMIT ?').bind(after, size).all()
      if (!results.length) {
        const last = await db.prepare('SELECT COALESCE(MAX(revision), 0) AS revision FROM archive_changes').first()
        if (written !== count || last.revision !== revision) throw new Error('Archive changed during backup')
        controller.enqueue(encoder.encode(']}'))
        controller.close()
        return
      }
      after = results[results.length - 1]._rid
      const text = results.map(({ _rid, ...film }) => JSON.stringify(parseFilmRow(film))).join(',')
      controller.enqueue(encoder.encode((written ? ',' : '') + text))
      written += results.length
    },
  })
  const compressed = new Uint8Array(await new Response(stream.pipeThrough(new CompressionStream('gzip'))).arrayBuffer())
  return { compressed, count, dateKey: backedUpAt.slice(0, 10) }
}

export async function runDailyBackup(env) {
  const db = env.DB
  const { compressed, count, dateKey } = await compressFilms(db)
  const health = await protectionStatus(env, count)
  if (health.drop) throw new Error(`Backup blocked: ${count} records, reference ${health.reference}. Previous backups preserved.`)
  const metadata = { savedAt: new Date().toISOString(), count, peak: Math.max(count, health.reference) }
  await env.BACKUPS.put(`backup:${dateKey}`, compressed, { metadata })
  await env.BACKUPS.put('backup:latest', compressed, { metadata })

  // پاکسازی بکاپ‌های قدیمی‌تر از ۳۰ روز
  const list = await env.BACKUPS.list({ prefix: 'backup:' })
  const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000
  for (const key of list.keys) {
    const m = key.name.match(/^backup:(\d{4}-\d{2}-\d{2})$/)
    if (!m) continue
    const keyDate = new Date(m[1] + 'T00:00:00Z').getTime()
    if (keyDate < cutoff) {
      await env.BACKUPS.delete(key.name)
    }
  }

  console.log(`Daily backup: saved ${count} films as backup:${dateKey} (${compressed.byteLength} bytes gzipped)`)

  try {
    await pushBackupToGitHub(env, compressed, dateKey)
  } catch (e) {
    console.warn("github_backup_failed")
  }

  // هفته‌ای یه‌بار (جمعه) خروجیِ کامل (همه‌ی جدول‌ها) به Google Drive
  if (new Date().getUTCDay() === 5 || env.FORCE_DRIVE_BACKUP) {
    try {
      const full = await fullExportGzipBytes(db)
      await uploadBackupToDrive(env, full, `movies-archive-full-${dateKey}.json.gz`)
    } catch (e) {
      await notifyServerError(env, `Google Drive weekly backup failed: ${e.message}`).catch(() => {})
    }
  }
}

// کل دیتابیس (همه‌ی جدول‌ها) برای مهاجرت/بکاپ کامل، به‌صورت gzip‌ِ استریمی:
// ردیف‌ها ۵۰۰تا‌۵۰۰تا خونده و مستقیم فشرده می‌شن، تا کل JSON هیچ‌وقت یه‌جا
// تو حافظه نباشه (۱۸ هزار فیلم از سقف ۱۲۸ مگ حافظه‌ی Worker رد می‌شد).
// سشن‌ها و کش‌ها حذف می‌شن؛ هشِ رمز کاربرها هم بیرون نمی‌ره.
export function fullExportGzipStream(db) {
  const gzip = new CompressionStream('gzip')
  const writer = gzip.writable.getWriter()
  const enc = new TextEncoder()
  const write = (str) => writer.write(enc.encode(str))
  ;(async () => {
    try {
      const SKIP = new Set(['sessions', 'cinema_news_cache', 'api_usage_daily'])
      const { results: tables } = await db
        .prepare("SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name NOT LIKE 'd1_%'")
        .all()
      const keep = tables.filter((t) => !SKIP.has(t.name))
      const schema = Object.fromEntries(keep.map((t) => [t.name, t.sql]))
      await write(`{"exportedAt":${JSON.stringify(new Date().toISOString())},"schema":${JSON.stringify(schema)},"tables":{`)
      for (let ti = 0; ti < keep.length; ti++) {
        const name = keep[ti].name.replace(/"/g, '')
        await write(`${ti ? ',' : ''}${JSON.stringify(name)}:[`)
        let first = true
        for (let offset = 0; ; offset += 500) {
          const { results } = await db.prepare(`SELECT * FROM "${name}" LIMIT 500 OFFSET ?`).bind(offset).all()
          if (!results.length) break
          const rows = name === 'users' ? results.map(({ passwordHash, passwordSalt, ...u }) => u) : results
          await write((first ? '' : ',') + rows.map((r) => JSON.stringify(r)).join(','))
          first = false
          if (results.length < 500) break
        }
        await write(']')
      }
      await write('}}')
      await writer.close()
    } catch (e) {
      await writer.abort(e)
    }
  })()
  return gzip.readable
}

export async function fullExportGzipBytes(db) {
  return new Uint8Array(await new Response(fullExportGzipStream(db)).arrayBuffer())
}

// آپلود به Google Drive با OAuth refresh token (سه secret:
// GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET / GOOGLE_REFRESH_TOKEN، و اختیاری
// GOOGLE_DRIVE_FOLDER_ID). اگه ست نشده باشن، بی‌سروصدا رد می‌شه.
export async function uploadBackupToDrive(env, bytes, filename) {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.GOOGLE_REFRESH_TOKEN) return false
  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      refresh_token: env.GOOGLE_REFRESH_TOKEN,
      grant_type: 'refresh_token',
    }),
  })
  if (!tokenRes.ok) throw new Error(`Google token ${tokenRes.status}`)
  const { access_token } = await tokenRes.json()

  const meta = { name: filename, mimeType: 'application/gzip' }
  if (env.GOOGLE_DRIVE_FOLDER_ID) meta.parents = [env.GOOGLE_DRIVE_FOLDER_ID]
  const boundary = 'cinefilm' + Date.now()
  const head = new TextEncoder().encode(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\nContent-Type: application/gzip\r\n\r\n`
  )
  const tail = new TextEncoder().encode(`\r\n--${boundary}--`)
  const body = new Uint8Array(head.length + bytes.length + tail.length)
  body.set(head, 0)
  body.set(bytes, head.length)
  body.set(tail, head.length + bytes.length)
  const up = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart', {
    method: 'POST',
    headers: { Authorization: `Bearer ${access_token}`, 'Content-Type': `multipart/related; boundary=${boundary}` },
    body,
  })
  if (!up.ok) throw new Error(`Drive upload ${up.status}: ${(await up.text()).slice(0, 200)}`)
  return true
}


// gzip یه رشته و برگردوندن Uint8Array — برای دور زدن محدودیت ۲۵ مگابایتی KV
// و کوچیک نگه‌داشتن فایل قبل از push به GitHub.
export async function gzipText(text) {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))
  const buf = await new Response(stream).arrayBuffer()
  return new Uint8Array(buf)
}


// عکس gzipText — یه Uint8Array/ArrayBuffer فشرده رو به رشته‌ی اصلی برمی‌گردونه.
export async function gunzipToText(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  return await new Response(stream).text()
}


// بکاپ روزانه (فشرده‌شده با gzip) رو به‌صورت یه فایل ثابت
// (backups/latest-backup.json.gz) تو repo خود پروژه commit می‌کنه — هر بار
// overwrite می‌شه، تا تاریخچه‌ی git بی‌جهت پر نشه. چون فایل چند مگابایته و
// GitHub Contents API فقط تا ۱ مگابایت جواب می‌ده، از Git Data API
// (blob → tree → commit → update ref) استفاده می‌کنیم که تا ۱۰۰ مگابایت رو
// پشتیبانی می‌کنه. اگه GITHUB_BACKUP_TOKEN ست نشده باشه، بی‌سروصدا رد می‌شه.
export async function pushBackupToGitHub(env, compressedBytes, dateKey) {
  const token = env.GITHUB_BACKUP_TOKEN
  if (!token) return
  const owner = env.GITHUB_BACKUP_OWNER || 'maz1maz'
  const repo = env.GITHUB_BACKUP_REPO || 'movies-archive'
  const branch = env.GITHUB_BACKUP_BRANCH || 'main'
  const filePath = 'backups/latest-backup.json.gz'
  const api = `https://api.github.com/repos/${owner}/${repo}`
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'User-Agent': 'CinefilmArchive-Backup/1.0',
  }
  const gh = async (path, opts = {}) => {
    const res = await fetch(`${api}${path}`, { ...opts, headers: { ...headers, ...(opts.headers || {}) } })
    if (!res.ok) {
      const errText = await res.text().catch(() => '')
      throw new Error(`GitHub API ${opts.method || 'GET'} ${path} -> ${res.status}: ${errText.slice(0, 300)}`)
    }
    return res.json()
  }

  // 1) sha آخرین commit روی برنچ
  const ref = await gh(`/git/refs/heads/${branch}`)
  const latestCommitSha = ref.object.sha

  // 2) sha درخت (tree) پایه‌ی همون commit
  const latestCommit = await gh(`/git/commits/${latestCommitSha}`)
  const baseTreeSha = latestCommit.tree.sha

  // 3) آپلود محتوای فایل به‌عنوان blob (بدون محدودیت ۱ مگابایتی Contents API)
  const blob = await gh(`/git/blobs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ content: uint8ToBase64(compressedBytes), encoding: 'base64' }),
  })

  // 4) ساخت tree جدید که فقط همین فایل رو نسبت به base tree عوض می‌کنه
  const tree = await gh(`/git/trees`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      base_tree: baseTreeSha,
      tree: [{ path: filePath, mode: '100644', type: 'blob', sha: blob.sha }],
    }),
  })

  // 5) ساخت commit جدید روی همون tree
  const commit = await gh(`/git/commits`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: `Daily backup ${dateKey}`,
      tree: tree.sha,
      parents: [latestCommitSha],
    }),
  })

  // 6) هدایت برنچ به commit جدید
  await gh(`/git/refs/heads/${branch}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sha: commit.sha }),
  })

  console.log(`GitHub backup: pushed ${filePath} (${dateKey}, ${compressedBytes.byteLength} bytes)`)
}


// base64 encode یه Uint8Array بزرگ بدون خطای call-stack (chunk-by-chunk،
// چون String.fromCharCode.apply روی آرایه‌های چندمگابایتی کرش می‌کنه)
export function uint8ToBase64(bytes) {
  const CHUNK = 8192
  let binary = ''
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK))
  }
  return btoa(binary)
}
