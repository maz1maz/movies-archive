// در مرور صفحه‌ای، ترتیب تصادفی هم در سرور به ترتیب عنوان تبدیل می‌شود.
// وجود هر فیلتر اضافی، به‌ویژه موضوع، اعتبار شمارنده‌ی کل بخش را از بین می‌برد.
const browseKeys = new Set(['mediaType', 'itemType', 'sort', 'limit', 'offset', 'searchIn'])
export function browseTotalKey(prefix, params, sort, paginated) {
  if (!paginated || (sort && sort !== 'title_az')) return null
  for (const key of params.keys()) if (!browseKeys.has(key)) return null
  const media = params.get('mediaType')
  const item = params.get('itemType')
  if (!['physical', 'digital'].includes(media) || !['series', 'movie'].includes(item)) return null
  return `${prefix}:total:v2:${media}|${item}`
}

// پس از احراز هویت، فقط برای محتوای دقیقاً برابر پاسخ بدون بدنه می‌دهیم.
export async function archivePageResponse(request, films, extraHeaders) {
  const body = new TextEncoder().encode(JSON.stringify(films))
  const digest = await crypto.subtle.digest('SHA-256', body)
  const etag = '"' + Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, '0')).join('') + '"'
  const headers = new Headers(extraHeaders)
  headers.append('Vary', 'Cookie, Authorization')
  headers.set('Cache-Control', 'private, no-cache, must-revalidate')
  headers.set('ETag', etag)
  // Cloudflare موقع فشرده‌سازی ETag رو ضعیف می‌کنه (W/"...")؛ با مقایسه‌ی دقیق هیچ‌وقت 304
  // نمی‌دادیم و مرورگر هر بار کل آرشیو (~۱۰ مگابایت فشرده) رو دوباره می‌گرفت.
  const known = (request.headers.get('If-None-Match') || '').split(',').map(t => t.trim().replace(/^W\//, ''))
  if (known.includes(etag)) return new Response(null, { status: 304, headers })
  headers.set('Content-Type', 'application/json; charset=utf-8')
  return new Response(body, { headers })
}
