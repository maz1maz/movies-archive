import { words, groupCopies, closeTitles } from '../../src/utils/homeSearch.js'

const MAX_RESULTS = 6
const list = (v) => {
  try { return Array.isArray(v) ? v : JSON.parse(v || '[]') } catch { return [] }
}

// جواب عمومی فقط همین فیلدهاست؛ جای فیلم، شماره‌ی درایو، شناسه‌ی رکورد، یادداشت، امانت و
// امتیاز شخصی عمداً نیستن. فیلد تازه رو فقط دستی اضافه کن، هیچ‌وقت ...row ننویس.
function publicCard(group) {
  const best = (field) => group.find((f) => f[field] != null && f[field] !== '')?.[field] ?? null
  return {
    title: group[0].title,
    year: best('year'),
    poster: best('poster'),
    director: best('director'),
    genre: list(best('genre')).slice(0, 4),
    runtime: best('runtime'),
    rating: best('rating'),
    synopsis: best('synopsis'),
    itemType: group[0].itemType === 'series' ? 'series' : 'movie',
    formats: [...new Set(group.map((f) => (f.mediaType === 'digital' ? 'Digital' : 'Blu-ray')))].sort(),
  }
}

// کمتر = نزدیک‌تر: عنوان دقیق، شروع عنوان، شروع یکی از کلمه‌ها، وسط کلمه
function closeness(film, q) {
  let best = 9
  for (const t of [film.title, film.originalTitle]) {
    const s = words(t).join(' ').replace(/^the /, '')
    if (!s) continue
    best = Math.min(best, s === q ? 0 : s.startsWith(q + ' ') ? 1 : s.startsWith(q) ? 2 : ` ${s}`.includes(` ${q}`) ? 3 : 4)
  }
  return best
}

// جست‌وجوی صفحه‌ی ورود (بدون لاگین): فقط عنوان، فقط چند نتیجه
export async function publicSearch(db, raw) {
  const term = String(raw || '').trim().slice(0, 60)
  if ([...term].length < 3) return { films: [], suggested: false }
  // rank سقف ردیف‌های خونده‌شده رو نگه می‌داره؛ «the» هزارها فیلم داره
  const find = (match) =>
    db
      .prepare(
        `SELECT f.id, f.title, f.originalTitle, f.year, f.imdbId, f.poster, f.director, f.genre, f.runtime, f.rating, f.synopsis, f.itemType, f.mediaType
         FROM (SELECT rowid FROM films_fts WHERE films_fts MATCH ? ORDER BY rank LIMIT 300) m JOIN films f ON f.rowid = m.rowid`
      )
      .bind(match)
      .all()
      .then((r) => r.results || [])
  let films = await find(`{title originalTitle} : "${term.toLowerCase().replace(/"/g, '""')}"`)
  let suggested = false
  if (films.length) {
    const q = words(term).join(' ').replace(/^the /, '')
    films = films
      .map((film) => ({ film, d: closeness(film, q) }))
      .sort((a, b) => a.d - b.d || (Number(b.film.rating) || 0) - (Number(a.film.rating) || 0))
      .map((x) => x.film)
  } else {
    const grams = [...new Set(words(term).flatMap((w) => Array.from({ length: Math.max(0, w.length - 2) }, (_, i) => w.slice(i, i + 3))))]
    if (grams.length) films = closeTitles(await find(`{title originalTitle} : (${grams.map((g) => `"${g}"`).join(' OR ')})`), term)
    suggested = films.length > 0
  }
  return { films: groupCopies(films).slice(0, MAX_RESULTS).map(publicCard), suggested }
}
