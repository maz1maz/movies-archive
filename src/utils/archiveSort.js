// همون ترتیب الفبایی پیش‌فرض سرور (worker.js، /api/films)، سمت مرورگر:
// «The» ابتدای عنوان نادیده گرفته می‌شه و عنوان‌هایی که با عدد یا علامت شروع می‌شن اول میان.
// برای بارگذاری کل آرشیو با ?order=none که مرتب‌سازی رو از D1 برداشته.
function sortKey(title) {
  const t = String(title || '')
  const key = t.toLowerCase().startsWith('the ') ? t.slice(4) : t
  // group 0 = عدد/علامت (قبل از «A» تو ASCII)، group 1 = حروف — مثل ORDER BY سرور
  return { digit: key.charAt(0) < 'A' ? 0 : 1, key: key.toLowerCase() }
}

export function sortArchiveByTitle(films) {
  const keyed = films.map((f) => ({ f, k: sortKey(f.title) }))
  keyed.sort((a, b) => a.k.digit - b.k.digit || (a.k.key < b.k.key ? -1 : a.k.key > b.k.key ? 1 : 0))
  return keyed.map((x) => x.f)
}
// برای چند ویرایش، کل آرشیو را دوباره کلیدگذاری و مرتب نمی‌کنیم.
export function mergeFilmChanges(films, changes) {
  if (!changes.size) return films
  const next = films.filter(film => !changes.has(film.id))
  const additions = [...changes.values()].filter(Boolean)
  if (additions.length > 64) return sortArchiveByTitle(next.concat(additions))
  for (const film of additions) {
    const a = sortKey(film.title)
    let lo = 0, hi = next.length
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      const other = next[mid]
      const b = sortKey(other.title)
      const order = a.digit - b.digit || (a.key < b.key ? -1 : a.key > b.key ? 1 : (film._rid || 0) - (other._rid || 0))
      if (order < 0) hi = mid
      else lo = mid + 1
    }
    next.splice(lo, 0, film)
  }
  return next
}
