// فیلم‌های یک نفر در آرشیو. کارت بازیگر و پنجره‌ی او هر دو همین را می‌شمرند تا عددشان یکی باشد.
export const normTitle = (t) => (t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()

// فیلم کوتاه (زیر ۴۰ دقیقه) معمولاً مستند مصاحبه‌ای یا گلچینه و حساب نمی‌شه؛
// مدت سریال مال یک قسمته، پس کوتاه نیست
const isShort = (f) => f.itemType !== 'series' && typeof f.runtime === 'number' && f.runtime > 0 && f.runtime < 40
const castNames = (f) => (Array.isArray(f.cast) ? f.cast : []).map((a) => ((typeof a === 'object' ? a?.name : a) || '').toLowerCase())
const isNamed = (f, target) =>
  [f.director, f.producer, f.screenwriter].some((v) => (v || '').toLowerCase().includes(target)) || castNames(f).some((n) => n.includes(target))

// عنوان + سال (یک سال اختلاف قبوله) → رکوردهای آرشیو
export function titleIndex(films) {
  const index = new Map()
  for (const f of Array.isArray(films) ? films : []) {
    for (const n of new Set([normTitle(f.title), normTitle(f.originalTitle)])) {
      if (!n || !f.year) continue
      if (!index.has(n)) index.set(n, [])
      index.get(n).push(f)
    }
  }
  return index
}

// همین فیلم در آرشیو هست؟ (لهجه و حروف بزرگ مهم نیست؛ یک سال اختلاف قبوله)
export const isOwned = (index, titles, year) =>
  titles.some((t) => (index.get(normTitle(t)) || []).some((f) => Math.abs(Number(f.year) - Number(year)) <= 1))

function fromCredits(index, credits) {
  const found = []
  for (const c of credits || []) {
    if (!c.y) continue
    const same = [...new Set([c.t, c.o].flatMap((t) => index.get(normTitle(t)) || []))]
    const exact = same.filter((f) => Number(f.year) === c.y)
    found.push(...(exact.length ? exact : same.filter((f) => Math.abs(Number(f.year) - c.y) === 1)))
  }
  return found
}

// named = رکوردهایی که اسم او در آن‌ها ثبت شده؛ credits = فیلم‌شناسی TMDB، چون بیشتر
// فیلم‌های آرشیو فقط سه بازیگر ذخیره دارند.
export function personRecords(films, name, credits, index = titleIndex(films)) {
  const target = (name || '').trim().toLowerCase()
  if (!target) return []
  const named = (Array.isArray(films) ? films : []).filter((f) => isNamed(f, target) && !isShort(f))
  const more = fromCredits(index, credits).filter((f) => !isShort(f))
  // هم‌نام: اگه هیچ‌کدوم از فیلم‌های ثبت‌شده تو این فیلم‌شناسی نیست، مال آدم دیگه‌ایه
  const seen = new Set(named.map((f) => f.id))
  if (named.length && !more.some((f) => seen.has(f.id))) return named
  return [...named, ...more.filter((f) => !seen.has(f.id) && seen.add(f.id))]
}

export const filmKeys = (f) => [`${normTitle(f.title) || f.title}::${f.year || ''}`, ...(f.imdbId ? [`tt:${f.imdbId}`] : [])]

// بلوری و دیجیتال یک فیلم یکی حساب می‌شه؛ نماینده‌اش نسخه‌ی دیجیتاله
export function uniqueFilms(records) {
  const out = []
  const at = new Map()
  for (const f of records) {
    const keys = filmKeys(f)
    const i = keys.map((k) => at.get(k)).find((n) => n !== undefined) ?? out.length
    if (i === out.length || (f.mediaType === 'digital' && out[i].mediaType !== 'digital')) out[i] = f
    for (const k of keys) at.set(k, i)
  }
  return out
}

// نسخه‌های هر فیلم در آرشیو. کارت از روی این‌ها می‌گه بلوری داری یا دیجیتال،
// و نسخه‌ی بلوری رو باز می‌کنه؛ قبلاً فقط نماینده (دیجیتال) دیده می‌شد.
export function copyFinder(films) {
  const byKey = new Map()
  for (const f of films) {
    for (const k of filmKeys(f)) {
      if (!byKey.has(k)) byKey.set(k, [])
      byKey.get(k).push(f)
    }
  }
  const hasShelf = (f) => Boolean(f.closet || f.shelf || f.row)
  return (film) => {
    const all = [...new Set([film, ...filmKeys(film).flatMap((k) => byKey.get(k) || [])])]
    const physical = all.filter((f) => f.mediaType !== 'digital')
    return { physical: physical.find(hasShelf) || physical[0] || null, digital: all.filter((f) => f.mediaType === 'digital') }
  }
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`
// «30 films · 5 series»
export function countLabel(films) {
  const series = films.filter((f) => f.itemType === 'series').length
  const movies = films.length - series
  return [movies && plural(movies, 'film', 'films'), series && plural(series, 'series', 'series')].filter(Boolean).join(' · ') || '0 films'
}
