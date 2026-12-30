// واسط داخل ایران هر اتصال به بیرون را بعد از حدود ۵۰ کیلوبایت از دست می‌دهد. پس هر پاسخ GET
// را تکه‌تکه می‌گیرد: /api/part?u=<مسیر>&i=<شماره>. هر تکه از همان مسیر معمولی سایت رد
// می‌شود (با همان کوکی و همان بررسی ورود)؛ اینجا فقط پاسخ بریده می‌شود.
export const PART_SIZE = 32 * 1024
const KEEP_MS = 60_000
const KEEP_BYTES = 12 * 1024 * 1024
// ورود دو بار اجرا نمی‌شود و خروجی‌های بزرگ برای هر تکه از نو ساخته نمی‌شوند
const NEVER = /^\/api\/(part|auth|export|backups|template)(\/|$|\?)/

// پاسخ‌های چندتکه‌ای کوتاه‌مدت می‌مانند تا تکه‌های بعدی همان کار (و خواندن دیتابیس) را تکرار نکنند
const recent = new Map()
let recentBytes = 0
const forget = (key) => {
  recentBytes -= recent.get(key)?.body.length || 0
  recent.delete(key)
}
function remember(key, whole) {
  forget(key)
  recent.set(key, { ...whole, until: Date.now() + KEEP_MS })
  recentBytes += whole.body.length
  while (recentBytes > KEEP_BYTES) forget(recent.keys().next().value)
}

const hex = (buf) => Array.from(new Uint8Array(buf), (n) => n.toString(16).padStart(2, '0')).join('')

export function partTarget(url) {
  const path = url.searchParams.get('u') || ''
  const index = Number(url.searchParams.get('i') || 0)
  if (!path.startsWith('/') || !Number.isInteger(index) || index < 0) return null
  const target = new URL(url.origin)
  const split = path.indexOf('?')
  target.pathname = split < 0 ? path : path.slice(0, split)
  target.search = split < 0 ? '' : path.slice(split)
  if (target.origin !== url.origin || NEVER.test(decodeURIComponent(target.pathname))) return null
  return { target, index }
}

export async function servePart(request, load) {
  const url = new URL(request.url)
  let wanted = null
  try { wanted = partTarget(url) } catch {}
  if (request.method !== 'GET' || !wanted) return new Response('Bad part', { status: 400 })
  const { target, index } = wanted
  const gzip = url.searchParams.get('z') === '1'
  // کلید شامل هویت است تا پاسخ یک حساب هیچ‌وقت به حساب دیگر نرسد
  const who = ['Cookie', 'Authorization', 'If-None-Match'].map((h) => request.headers.get(h) || '').join('\n')
  const key = hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${gzip}\n${target}\n${who}`)))

  let whole = index ? recent.get(key) : null
  if (whole && Date.now() > whole.until) whole = null
  if (!whole) {
    const headers = new Headers(request.headers)
    headers.delete('Range')
    const res = await load(new Request(target, { headers }))
    if (res.status !== 200) return res
    const type = res.headers.get('Content-Type') || ''
    let body = new Uint8Array(await res.arrayBuffer())
    const head = [...res.headers].filter(([k]) => !['content-length', 'content-encoding', 'transfer-encoding'].includes(k))
    if (gzip && body.length > 1024 && /^text\/|json|javascript|xml|svg/.test(type)) {
      body = new Uint8Array(await new Response(new Blob([body]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer())
      head.push(['content-encoding', 'gzip'])
    }
    whole = { body, head, tag: hex(await crypto.subtle.digest('SHA-256', body)) }
    if (body.length > PART_SIZE) remember(key, whole)
  }
  const { body, head, tag } = whole
  return new Response(body.slice(index * PART_SIZE, (index + 1) * PART_SIZE), {
    headers: {
      'Content-Type': 'application/octet-stream',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Part-Total': String(body.length),
      'X-Part-Size': String(PART_SIZE),
      'X-Part-Tag': tag,
      'X-Part-Head': encodeURIComponent(JSON.stringify(head)),
    },
  })
}
