import { words, groupCopies, closeTitles } from '../../src/utils/homeSearch.js'

const MAX_RESULTS = 6
const parse = (v, fallback) => {
  try { return (typeof v === 'string' ? JSON.parse(v) : v) || fallback } catch { return fallback }
}
// آرایه‌ی متن‌ها؛ بازیگر ممکنه {name, ...} باشه که فقط اسمش عمومیه
const list = (v) => {
  const items = parse(v, [])
  return (Array.isArray(items) ? items : []).map((x) => (typeof x === 'object' ? x?.name : x)).filter((x) => typeof x === 'string' && x)
}
const PUBLIC_COLUMNS = ['title', 'originalTitle', 'year', 'poster', 'director', 'cast', 'genre', 'runtime', 'rating', 'metascore', 'rottenTomatoes', 'synopsis', 'tagline', 'originalLanguage', 'country', 'releaseDate', 'productionCompanies', 'wikidata', 'itemType', 'mediaType']

// جواب عمومی فقط همین فیلدهاست؛ جای فیلم، شماره‌ی درایو، شناسه‌ی رکورد، یادداشت، امانت و
// امتیاز شخصی عمداً نیستن. فیلد تازه رو فقط دستی اضافه کن، هیچ‌وقت ...row ننویس.
function publicCard(group) {
  const best = (field) => group.find((f) => f[field] != null && f[field] !== '')?.[field] ?? null
  const wikidata = parse(best('wikidata'), {})
  return {
    title: group[0].title,
    originalTitle: best('originalTitle'),
    faTitle: typeof wikidata.faTitle === 'string' ? wikidata.faTitle : null,
    year: best('year'),
    poster: best('poster'),
    director: best('director'),
    genre: list(best('genre')).slice(0, 4),
    runtime: best('runtime'),
    rating: best('rating'),
    metascore: best('metascore'),
    rottenTomatoes: best('rottenTomatoes'),
    synopsis: best('synopsis'),
    tagline: best('tagline'),
    themes: list(wikidata.subjects).slice(0, 8),
    cast: list(best('cast')).slice(0, 8),
    language: best('originalLanguage'),
    country: best('country'),
    releaseDate: best('releaseDate'),
    companies: list(best('productionCompanies')).slice(0, 4),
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
        `SELECT f.id, f.imdbId, ${PUBLIC_COLUMNS.map((c) => `f."${c}"`).join(', ')}
         FROM (SELECT rowid FROM films_fts WHERE films_fts MATCH ? ORDER BY rank LIMIT 300) m JOIN films f ON f.rowid = m.rowid`
      )
      .bind(match)
      .all()
      .then((r) => r.results || [])
  let films = await find(`{title originalTitle} : "${term.toLowerCase().replace(/"/g, '""')}"`)
  // «cosmos space» یا عنوانی با «:» وسطش پشت‌سرهم پیدا نمی‌شه؛ همه‌ی کلمه‌ها باید باشن
  const parts = words(term).filter((w) => [...w].length >= 3)
  if (!films.length && parts.length) films = await find(`{title originalTitle} : (${parts.map((w) => `"${w}"`).join(' AND ')})`)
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
