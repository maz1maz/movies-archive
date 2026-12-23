// تعداد تأییدشده فقط برای اولین بررسی این آرشیو، پیش از ثبت اولین مبنا در KV است.
const INITIAL_COUNT = 18819
const HOUR = 3600000

export async function protectionStatus(env, knownCount, now = Date.now()) {
  const kv = env.BACKUPS
  if (!kv) throw new Error('Backup storage unavailable')
  const current = knownCount ?? (await env.DB.prepare('SELECT COUNT(*) AS count FROM films').first()).count
  const { keys } = await kv.list({ prefix: 'backup:latest', limit: 1 })
  const latest = keys.find(k => k.name === 'backup:latest')
  const meta = latest?.metadata
  let savedAt = meta?.savedAt || null
  if (latest && !savedAt) {
    const list = await kv.list({ prefix: 'backup:20' })
    const day = list.keys.map(k => k.name.slice(7)).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort().pop()
    if (day) savedAt = day + 'T04:00:00Z'
  }
  const reference = Math.max(meta?.peak || 0, meta?.count || 0, INITIAL_COUNT)
  const stale = !savedAt || !Number.isFinite(Date.parse(savedAt)) || now - Date.parse(savedAt) > 25 * HOUR
  return { current, reference, savedAt, estimated: Boolean(savedAt && !meta?.savedAt), lastCount: meta?.count ?? null,
    stale, drop: current <= reference * 0.95 }
}

export async function checkProtection(env, notify, now = Date.now()) {
  const status = await protectionStatus(env, undefined, now)
  if (!status.stale && !status.drop) return
  const reason = [status.stale && 'backup_missing_or_late', status.drop && 'record_count_drop'].filter(Boolean).join(' + ')
  console.warn(JSON.stringify({ event: 'archive_warning', reason, ...status }))
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return
  const key = 'archive-alert:' + reason
  if (await env.BACKUPS.get(key)) return
  const sent = await notify(env, `Archive: ${reason}. Records: ${status.current}, reference: ${status.reference}. Last backup: ${status.savedAt || 'unknown'}`)
  if (sent) await env.BACKUPS.put(key, '1', { expirationTtl: 86400 })
}
