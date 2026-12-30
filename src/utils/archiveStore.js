// نسخه‌ی آرشیو روی همین مرورگر (IndexedDB). قبلاً هر بار باز شدن سایت کل آرشیو (~۱۰ مگابایت
// فشرده) از نو می‌اومد. حالا فقط بار اول؛ بعدش تغییرها از /api/films/delta میان. دانلود
// نیمه‌کاره هم از همون‌جا ادامه پیدا می‌کنه.
//
// meta  = { user, version, token, savedAt, revision, count, after, complete }
// c<i>  = تکه‌ی iاُم آرشیو، دست‌نخورده
// patch = { token, revision, changes } تغییرهای بعد از revision پایه
const DB = 'cinefilm-archive'
const STORE = 'kv'
const FLAG = 'fa_archive_saved'
const VERSION = 1 // با عوض شدن شکل ردیف‌ها (ستون تازه، parseFilmRow) یکی زیادش کن
const MAX_AGE = 7 * 86400_000 // هفته‌ای یک بار از نو، تا هیچ اختلافی ماندگار نشه
const MAX_PATCH = 3000

let opening
function open() {
  opening ||= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE)
    req.onsuccess = () => resolve(req.result)
    req.onerror = req.onblocked = () => reject(req.error || new Error('IndexedDB blocked'))
  }).catch((error) => {
    opening = null
    throw error
  })
  return opening
}

async function run(mode, work) {
  const db = await open()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode)
    let result
    tx.oncomplete = () => resolve(result)
    tx.onerror = tx.onabort = () => reject(tx.error || new Error('IndexedDB aborted'))
    work(tx.objectStore(STORE), (value) => { result = value })
  })
}

const flag = (on) => {
  try { on ? localStorage.setItem(FLAG, '1') : localStorage.removeItem(FLAG) } catch {}
}
export const archiveIsSaved = () => {
  try { return localStorage.getItem(FLAG) === '1' } catch { return false }
}

// خروج از حساب: چیزی روی دستگاه نمی‌مونه
export async function clearArchive() {
  flag(false)
  try { await run('readwrite', (s) => s.clear()) } catch {}
}

// هر خطای حافظه (حالت ناشناس، پر بودن دیسک) فقط یعنی «ذخیره نداریم»؛ جلوی کار رو نمی‌گیره
export function archiveStore(user) {
  let token = null
  // فقط وقتی می‌نویسیم که یه تب دیگه از نو شروع نکرده باشه
  const update = async (change) => {
    if (!token) return
    try {
      await run('readwrite', (s) => {
        s.get('meta').onsuccess = (e) => {
          if (e.target.result?.token === token) change(s, e.target.result)
        }
      })
    } catch (error) {
      token = null
      console.warn('Archive was not saved on this device', error)
    }
  }
  return {
    async load() {
      try {
        const saved = await run('readonly', (s, done) => {
          s.get('meta').onsuccess = (e) => {
            const meta = e.target.result
            if (!meta || meta.user !== user || meta.version !== VERSION || !(Date.now() - meta.savedAt < MAX_AGE)) return
            const out = { ...meta, parts: [], patch: null }
            for (let i = 0; i < meta.count; i++) s.get('c' + i).onsuccess = (r) => { out.parts[i] = r.target.result }
            s.get('patch').onsuccess = (r) => { if (r.target.result?.token === meta.token) out.patch = r.target.result }
            done(out)
          }
        })
        if (!saved || saved.parts.some((p) => !Array.isArray(p)) || saved.parts.length !== saved.count) return null
        token = saved.token
        return saved
      } catch {
        return null
      }
    },
    async begin(revision) {
      flag(false)
      const next = `${Date.now()}-${Math.random()}`
      try {
        await run('readwrite', (s) => {
          s.clear()
          s.put({ user, version: VERSION, token: next, savedAt: Date.now(), revision, count: 0, after: 0, complete: false }, 'meta')
        })
        token = next
      } catch {
        token = null
      }
    },
    async addPart(index, rows, after, complete) {
      await update((s, meta) => {
        if (meta.count !== index || meta.complete) return
        s.put(rows, 'c' + index)
        s.put({ ...meta, count: index + 1, after, complete }, 'meta')
        if (complete) flag(true)
      })
    },
    async addChanges(revision, changes) {
      await update((s, meta) => {
        if (!meta.complete) return
        s.get('patch').onsuccess = (e) => {
          const old = e.target.result?.token === token ? e.target.result : null
          if (old && old.revision >= revision) return
          const merged = new Map([...(old?.changes || []), ...changes])
          // وصله‌ی خیلی بزرگ: دفعه‌ی بعد از نو
          if (merged.size > MAX_PATCH) { s.clear(); flag(false) }
          else s.put({ token, revision, changes: merged }, 'patch')
        }
      })
    },
    clear: clearArchive,
  }
}
