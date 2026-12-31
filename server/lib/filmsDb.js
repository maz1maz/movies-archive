import { ENRICHABLE_FIELDS, isEmptyMetadata } from '../helpers.js'
import { enrichFilm } from '../omdb.js'
import { isCacheFresh } from './cache.js'
import { tmdbFetch } from './tmdb.js'
import { applyTmdbExtras, fetchTmdbExtras } from './tmdbEnrich.js'


// فهرست کل آرشیو فقط اسم بازیگرها رو لازم داره. نقش و لینک عکسِ ۱۲ نفر برای هر فیلم
// دانلود اول رو چند ده مگابایت بزرگ می‌کرد؛ پنجره‌ی فیلم اونا رو از /full-cast می‌گیره.
export function parseListRow(row) {
  const film = parseFilmRow(row)
  if (Array.isArray(film?.cast)) film.cast = film.cast.map((c) => (c && typeof c === 'object' ? c.name : c)).filter(Boolean)
  return film
}

// ویرایش از روی فهرست فقط اسم‌ها رو می‌فرسته؛ نقش و عکسِ اسم‌هایی که عوض نشدن می‌مونه
export function mergeCast(next, stored) {
  const known = new Map((Array.isArray(stored) ? stored : []).filter((c) => c?.name).map((c) => [c.name.toLowerCase(), c]))
  return next.map((c) => (typeof c === 'string' ? known.get(c.trim().toLowerCase()) || c : c))
}

export function parseFilmRow(row) {
  if (!row) return null
  const film = { ...row }
  if (typeof film.cast === 'string') {
    try { film.cast = JSON.parse(film.cast) } catch { film.cast = [] }
  }
  if (typeof film.genre === 'string') {
    try { film.genre = JSON.parse(film.genre) } catch { film.genre = [] }
  }
  if (typeof film.seasonDrives === 'string' && film.seasonDrives) {
    try { film.seasonDrives = JSON.parse(film.seasonDrives) } catch { film.seasonDrives = [] }
  }
  if (typeof film.reviews === 'string' && film.reviews) {
    try { film.reviews = JSON.parse(film.reviews) } catch { film.reviews = [] }
  } else if (!film.reviews) {
    film.reviews = []
  }
  if (typeof film.shootingCoords === 'string' && film.shootingCoords) {
    try { film.shootingCoords = JSON.parse(film.shootingCoords) } catch { film.shootingCoords = [] }
  }
  if (typeof film.wikidata === 'string' && film.wikidata) {
    try { film.wikidata = JSON.parse(film.wikidata) } catch { film.wikidata = {} }
  }
  if (film.watched != null) film.watched = Boolean(film.watched)
  if (film.watchlisted != null) film.watchlisted = Boolean(film.watchlisted)
  if (film.criterion != null) film.criterion = Boolean(film.criterion)
  if (film.hasSubtitle != null) film.hasSubtitle = Boolean(film.hasSubtitle)
  if (film.dubbed != null) film.dubbed = Boolean(film.dubbed)
  if (!film.mediaType) film.mediaType = 'physical'
  if (!film.itemType) film.itemType = 'movie'
  if (!film.copies) film.copies = 1
  if (typeof film.relatedFilms === 'string' && film.relatedFilms) {
    try { film.relatedFilms = JSON.parse(film.relatedFilms) } catch { film.relatedFilms = [] }
  } else if (!film.relatedFilms) {
    film.relatedFilms = []
  }
  if (typeof film.festivalAwards === 'string' && film.festivalAwards) {
    try { film.festivalAwards = JSON.parse(film.festivalAwards) } catch { film.festivalAwards = [] }
  } else if (!film.festivalAwards) {
    film.festivalAwards = []
  }
  if (typeof film.productionCompanies === 'string' && film.productionCompanies) {
    try { film.productionCompanies = JSON.parse(film.productionCompanies) } catch { film.productionCompanies = [] }
  } else if (!film.productionCompanies) {
    film.productionCompanies = []
  }
  if (typeof film.productionCountries === 'string' && film.productionCountries) {
    try { film.productionCountries = JSON.parse(film.productionCountries) } catch { film.productionCountries = [] }
  } else if (!film.productionCountries) {
    film.productionCountries = []
  }
  if (typeof film.spokenLanguages === 'string' && film.spokenLanguages) {
    try { film.spokenLanguages = JSON.parse(film.spokenLanguages) } catch { film.spokenLanguages = [] }
  } else if (!film.spokenLanguages) {
    film.spokenLanguages = []
  }
  film.trailerWatched = Boolean(film.trailerWatched)
  film.cultClassic = Boolean(film.cultClassic)
  film.experimental = Boolean(film.experimental)
  return film
}

// ---------- TMDB Collections (based on / sequel / prequel graph) ----------

// جزئیات کامل یه مجموعه‌ی TMDB (اسم، پوستر، لیست همه‌ی فیلم‌های عضو) —
// ۳۰ روز کش می‌شه چون به‌ندرت تغییر می‌کنه (فقط وقتی فیلم جدیدی به مجموعه اضافه بشه).
export async function fetchCollectionDetails(db, env, collectionId) {
  const cacheKey = `collection:v2:${collectionId}`
  try {
    const cached = await db.prepare('SELECT data, fetchedAt FROM cinema_news_cache WHERE key = ?').bind(cacheKey).first()
    const fresh = isCacheFresh(cached?.fetchedAt, cached?.data, 30 * 24 * 60 * 60 * 1000)
    if (fresh) {
      try {
        return JSON.parse(cached.data)
      } catch {}
    }
  } catch {}

  if (!env.TMDB_API_KEY) return null
  try {
    const res = await tmdbFetch(`https://api.themoviedb.org/3/collection/${collectionId}?api_key=${env.TMDB_API_KEY}`, env)
    if (!res.ok) return null
    const data = await res.json()
    const result = {
      id: data.id,
      name: data.name,
      poster: data.poster_path ? `https://image.tmdb.org/t/p/w342${data.poster_path}` : null,
      parts: (data.parts || [])
        .filter((p) => p.release_date)
        .map((p) => ({
          tmdbId: p.id,
          originalTitle: p.original_title,
          releaseDate: p.release_date,
          title: p.title,
          year: p.release_date ? parseInt(p.release_date.slice(0, 4), 10) : null,
          poster: p.poster_path ? `https://image.tmdb.org/t/p/w185${p.poster_path}` : null,
        }))
        .sort((a, b) => (a.year || 9999) - (b.year || 9999)),
    }
    await db
      .prepare("INSERT OR REPLACE INTO cinema_news_cache (key, data, fetchedAt) VALUES (?, ?, datetime('now'))")
      .bind(cacheKey, JSON.stringify(result))
      .run()
    return result
  } catch {
    return null
  }
}


// یه فیلم رو به یه TMDB collection وصل می‌کنه (اگه قبلاً چک نشده باشه). نتیجه
// رو مستقیم روی ردیف films ذخیره می‌کنه (collectionId='' یعنی چک‌شده و متعلق
// به هیچ مجموعه‌ای نیست، تا دوباره هر بار fetch نشه).
const COLLECTION_RECHECK_MS = 30 * 24 * 60 * 60 * 1000

// زمان آخرین چکِ عضویت هر فیلم تو cinema_news_cache (کلید collcheck:<id>)
// نگه داشته می‌شه تا بدون تغییر schema هر ۳۰ روز یه بار دوباره چک بشه.
// ردیف‌های قدیمی که هنوز زمان ندارن «همین الان چک‌شده» حساب می‌شن — یعنی
// جوابشون می‌مونه و ۳۰ روز بعد خودکار تازه می‌شن.
// کلید TMDB از ۲۱ سپتامبر تا این لحظه خراب بود؛ «عضو هیچ مجموعه‌ای نیست»‌هایی
// که قبل از این زمان ثبت شدن قابل اعتماد نیستن و یه‌بار دوباره چک می‌شن.
const TMDB_KEY_FIXED_AT = Date.parse('2026-10-16T19:30:00Z')

async function collectionCheckIsFresh(db, filmId, isEmpty = false) {
  const key = `collcheck:${filmId}`
  try {
    const row = await db.prepare('SELECT fetchedAt FROM cinema_news_cache WHERE key = ?').bind(key).first()
    if (!row) {
      if (isEmpty) return false
      await markCollectionChecked(db, filmId)
      return true
    }
    const checkedAt = new Date(row.fetchedAt.replace(' ', 'T') + (row.fetchedAt.endsWith('Z') ? '' : 'Z')).getTime()
    if (isEmpty && checkedAt < TMDB_KEY_FIXED_AT) return false
    return Date.now() - checkedAt < COLLECTION_RECHECK_MS
  } catch {
    return true
  }
}

async function markCollectionChecked(db, filmId) {
  try {
    await db
      .prepare("INSERT OR REPLACE INTO cinema_news_cache (key, data, fetchedAt) VALUES (?, '1', datetime('now'))")
      .bind(`collcheck:${filmId}`)
      .run()
  } catch {}
}

export async function resolveFilmCollection(db, env, film) {
  if (film.collectionId != null && (await collectionCheckIsFresh(db, film.id, film.collectionId === ''))) {
    // تو ۳۰ روز اخیر چک شده — یا عضو یه مجموعه‌ست، یا مطمئنیم که نیست
    if (!film.collectionId) return null
    return { collectionId: film.collectionId, collectionName: film.collectionName, collectionPoster: film.collectionPoster }
  }
  const cachedResult = film.collectionId
    ? { collectionId: film.collectionId, collectionName: film.collectionName, collectionPoster: film.collectionPoster }
    : null
  if (!env.TMDB_API_KEY || film.itemType === 'series') {
    return null // TMDB collections فقط برای فیلمن، نه سریال
  }

  let tmdbMovieId = null
  // فقط وقتی همه‌ی درخواست‌های TMDB واقعاً جواب دادن «عضو هیچ مجموعه‌ای
  // نیست» ('') ذخیره می‌شه. قبلاً یه خطای گذرا (429/شبکه) هم '' دائمی
  // می‌نوشت و فیلمی مثل Casino Royale برای همیشه مجموعه‌ش رو گم می‌کرد.
  let lookupFailed = false
  try {
    if (film.imdbId) {
      const findRes = await tmdbFetch(`https://api.themoviedb.org/3/find/${film.imdbId}?api_key=${env.TMDB_API_KEY}&external_source=imdb_id`, env)
      if (findRes.ok) {
        const findData = await findRes.json()
        tmdbMovieId = findData?.movie_results?.[0]?.id || null
      } else {
        lookupFailed = true
      }
    }
    if (!tmdbMovieId && film.title) {
      const q = encodeURIComponent(film.title)
      const yearParam = film.year ? `&year=${film.year}` : ''
      const searchRes = await tmdbFetch(`https://api.themoviedb.org/3/search/movie?api_key=${env.TMDB_API_KEY}&query=${q}${yearParam}`, env)
      if (searchRes.ok) {
        const searchData = await searchRes.json()
        tmdbMovieId = searchData?.results?.[0]?.id || null
      } else {
        lookupFailed = true
      }
    }
    if (!tmdbMovieId) {
      if (lookupFailed) return cachedResult
      await db.prepare("UPDATE films SET collectionId = '' WHERE id = ?").bind(film.id).run()
      await markCollectionChecked(db, film.id)
      return null
    }

    const movieRes = await tmdbFetch(`https://api.themoviedb.org/3/movie/${tmdbMovieId}?api_key=${env.TMDB_API_KEY}`, env)
    if (!movieRes.ok) return cachedResult
    const movieData = await movieRes.json()
    const collection = movieData.belongs_to_collection

    if (!collection) {
      await db.prepare("UPDATE films SET collectionId = '' WHERE id = ?").bind(film.id).run()
      await markCollectionChecked(db, film.id)
      return null
    }

    const collectionPoster = collection.poster_path ? `https://image.tmdb.org/t/p/w342${collection.poster_path}` : null
    await db
      .prepare('UPDATE films SET collectionId = ?, collectionName = ?, collectionPoster = ? WHERE id = ?')
      .bind(String(collection.id), collection.name, collectionPoster, film.id)
      .run()
    await markCollectionChecked(db, film.id)
    return { collectionId: String(collection.id), collectionName: collection.name, collectionPoster }
  } catch {
    return cachedResult
  }
}


// اقتباس از کتاب — خودکار از Wikidata، فیلد P144 «based on». اگه فیلم روی
// اثری مبتنیه، اسم اثر + نویسنده (P50) رو برمی‌گردونه. مثل collections، فقط
// یه بار چک می‌شه: basedOnBook=NULL یعنی هنوز چک‌نشده، ''=چک‌شده بدون اقتباس.
export async function resolveBookAdaptation(db, env, film) {
  if (film.basedOnBook != null) {
    if (!film.basedOnBook) return null
    return { basedOnBook: film.basedOnBook, bookAuthor: film.bookAuthor || null }
  }
  if (!film.imdbId) return null

  try {
    const headers = {
      'User-Agent': 'CinefilmArchive/1.0 (https://github.com/maz1maz/movies-archive; personal, single-user film archive app)',
      accept: 'application/sparql-results+json',
    }
    const sparql = `SELECT ?workLabel ?authorLabel WHERE {
      ?film wdt:P345 "${film.imdbId}".
      ?film wdt:P144 ?work.
      OPTIONAL { ?work wdt:P50 ?author. }
      SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
    } LIMIT 1`

    let res = await fetch(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(sparql)}`, { headers })
    if (!res.ok) {
      res = await fetch(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(sparql)}`, { headers })
    }
    if (!res.ok) return null
    const data = await res.json()
    const row = data?.results?.bindings?.[0]

    if (!row) {
      await db.prepare("UPDATE films SET basedOnBook = '' WHERE id = ?").bind(film.id).run()
      return null
    }

    const workTitle = row.workLabel?.value || ''
    const author = row.authorLabel?.value || null
    if (!workTitle) {
      await db.prepare("UPDATE films SET basedOnBook = '' WHERE id = ?").bind(film.id).run()
      return null
    }

    await db.prepare('UPDATE films SET basedOnBook = ?, bookAuthor = ? WHERE id = ?').bind(workTitle, author, film.id).run()
    return { basedOnBook: workTitle, bookAuthor: author }
  } catch {
    return null
  }
}


// لوکیشن فیلم‌برداری — خودکار از Wikidata، فیلد P915 «filming location». مثل
// basedOnBook: shootingLocation=NULL یعنی هنوز چک‌نشده، ''=چک‌شده بدون لوکیشن ثبت‌شده.
export async function resolveShootingLocation(db, env, film) {
  if (film.shootingLocation != null) {
    return film.shootingLocation || null
  }
  if (!film.imdbId) return null

  try {
    const headers = {
      'User-Agent': 'CinefilmArchive/1.0 (https://github.com/maz1maz/movies-archive; personal, single-user film archive app)',
      accept: 'application/sparql-results+json',
    }
    const sparql = `SELECT ?locationLabel WHERE {
      ?film wdt:P345 "${film.imdbId}".
      ?film wdt:P915 ?location.
      SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
    } LIMIT 5`

    let res = await fetch(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(sparql)}`, { headers })
    if (!res.ok) {
      res = await fetch(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(sparql)}`, { headers })
    }
    if (!res.ok) return null
    const data = await res.json()
    const rows = data?.results?.bindings || []

    if (!rows.length) {
      await db.prepare("UPDATE films SET shootingLocation = '' WHERE id = ?").bind(film.id).run()
      return null
    }

    const locations = [...new Set(rows.map((r) => r.locationLabel?.value).filter(Boolean))].join(', ')
    if (!locations) {
      await db.prepare("UPDATE films SET shootingLocation = '' WHERE id = ?").bind(film.id).run()
      return null
    }

    await db.prepare('UPDATE films SET shootingLocation = ? WHERE id = ?').bind(locations, film.id).run()
    return locations
  } catch {
    return null
  }
}

// مختصات لوکیشن‌های فیلم‌برداری از Wikidata (P915 → P625) برای نقشه.
// shootingCoords=NULL یعنی چک‌نشده، '[]' یعنی چک‌شده بدون مختصات.
// متن لوکیشن (shootingLocation) هم همین‌جا پر می‌شه اگه خالی بود.
export async function resolveShootingCoords(db, film) {
  // فقط شناسه‌ی معتبر؛ مقدار خام مستقیم توی متن کوئری SPARQL می‌ره
  if (!/^tt\d+$/.test(film.imdbId || '')) return null
  try {
    const headers = {
      'User-Agent': 'CinefilmArchive/1.0 (https://github.com/maz1maz/movies-archive; personal, single-user film archive app)',
      accept: 'application/sparql-results+json',
    }
    const sparql = `SELECT ?locationLabel ?coord WHERE {
      ?film wdt:P345 "${film.imdbId}".
      ?film wdt:P915 ?location.
      OPTIONAL { ?location wdt:P625 ?coord. }
      SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
    } LIMIT 30`
    const res = await fetch(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(sparql)}`, { headers })
    if (!res.ok) return null
    const rows = (await res.json())?.results?.bindings || []

    const seen = new Set()
    const coords = []
    const labels = []
    for (const r of rows) {
      const label = r.locationLabel?.value
      if (label && !labels.includes(label)) labels.push(label)
      const m = /Point\(([-\d.]+) ([-\d.]+)\)/.exec(r.coord?.value || '')
      if (!label || !m || seen.has(label)) continue
      seen.add(label)
      coords.push({ label, lat: Number(m[2]), lon: Number(m[1]) })
    }
    const text = labels.slice(0, 5).join(', ')
    await db
      .prepare("UPDATE films SET shootingCoords = ?, shootingLocation = CASE WHEN shootingLocation IS NULL OR shootingLocation = '' THEN ? ELSE shootingLocation END WHERE id = ?")
      .bind(JSON.stringify(coords), text, film.id)
      .run()
    return coords
  } catch {
    return null
  }
}

// داده‌های اضافه از Wikidata برای یک فیلم (با imdbId). دو کوئری موازی:
// ۱) آیتم‌ها: محل داستان، دوره، موضوع، نامزدی، رنگ
// ۲) مقدارهای تکی: عنوان/ویکی فارسی، گیشه/بودجه به دلار، شناسه‌های سایت‌های دیگه
// خروجی در ستون wikidata ذخیره می‌شه؛ اگه Wikidata جواب نده null برمی‌گرده
// و ستون NULL می‌مونه تا دفعه‌ی بعد دوباره امتحان بشه.
const WD_ITEM_PROPS = { P840: 'setIn', P2408: 'periods', P921: 'subjects', P1411: 'nominations', P462: 'color' }
const WD_USD = 'http://www.wikidata.org/entity/Q4917'
const WD_WORLDWIDE = 'http://www.wikidata.org/entity/Q13780930'
const WD_US = 'http://www.wikidata.org/entity/Q30'

async function wikidataSparql(query) {
  const res = await fetch(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(query)}`, {
    headers: {
      'User-Agent': 'CinefilmArchive/1.0 (https://github.com/maz1maz/movies-archive; personal, single-user film archive app)',
      accept: 'application/sparql-results+json',
    },
  })
  if (!res.ok) throw new Error(`wikidata ${res.status}`)
  return (await res.json())?.results?.bindings || []
}

// «https://fa.wikipedia.org/wiki/۱۲_مرد_خشمگین_(فیلم_۱۹۵۷)» → «۱۲ مرد خشمگین»
export function faTitleFromWikiUrl(url) {
  if (!url || !url.includes('/wiki/')) return null
  try {
    const t = decodeURIComponent(url.split('/wiki/')[1]).replace(/_/g, ' ').replace(/\s*\([^)]*\)\s*$/, '').trim()
    return t || null
  } catch {
    return null
  }
}

export async function fetchWikidataExtras(imdbId) {
  if (!/^tt\d+$/.test(imdbId || '')) return null
  const itemsQuery = `SELECT ?prop ?vLabel ?coord WHERE {
    ?f wdt:P345 "${imdbId}".
    VALUES ?prop { ${Object.keys(WD_ITEM_PROPS).map((p) => `wdt:${p}`).join(' ')} }
    ?f ?prop ?v.
    OPTIONAL { ?v wdt:P625 ?coord. }
    SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
  } LIMIT 200`
  const scalarQuery = `SELECT ?faTitle ?faWiki ?box ?boxUnit ?boxPlace ?budget ?budgetUnit ?mubi ?rt ?mc WHERE {
    ?f wdt:P345 "${imdbId}".
    OPTIONAL { ?f rdfs:label ?faTitle FILTER(lang(?faTitle) = "fa") }
    OPTIONAL { ?faWiki schema:about ?f; schema:isPartOf <https://fa.wikipedia.org/> }
    OPTIONAL { ?f p:P2142 ?boxSt. ?boxSt psv:P2142 [ wikibase:quantityAmount ?box; wikibase:quantityUnit ?boxUnit ]. OPTIONAL { ?boxSt pq:P3005 ?boxPlace } }
    OPTIONAL { ?f p:P2130/psv:P2130 [ wikibase:quantityAmount ?budget; wikibase:quantityUnit ?budgetUnit ] }
    OPTIONAL { ?f wdt:P7299 ?mubi }
    OPTIONAL { ?f wdt:P1258 ?rt }
    OPTIONAL { ?f wdt:P1712 ?mc }
  } LIMIT 100`

  let items, scalars
  try {
    ;[items, scalars] = await Promise.all([wikidataSparql(itemsQuery), wikidataSparql(scalarQuery)])
  } catch {
    return null
  }

  const out = {}
  for (const r of items) {
    const key = WD_ITEM_PROPS[(r.prop?.value || '').split('/').pop()]
    const label = r.vLabel?.value
    // آیتمی که برچسب انگلیسی نداره، Q-id خام برمی‌گرده؛ به کار کاربر نمیاد.
    if (!key || !label || /^Q\d+$/.test(label)) continue
    if (key === 'setIn') {
      out.setIn = out.setIn || []
      if (out.setIn.some((x) => x.label === label)) continue
      const m = /Point\(([-\d.]+) ([-\d.]+)\)/.exec(r.coord?.value || '')
      out.setIn.push(m ? { label, lat: Number(m[2]), lon: Number(m[1]) } : { label })
    } else if (key === 'color') {
      out.color = out.color || label
    } else {
      out[key] = out[key] || []
      if (!out[key].includes(label)) out[key].push(label)
    }
  }

  // چند ردیف به‌خاطر ضرب OPTIONALها؛ برای گیشه/بودجه بزرگ‌ترین مقدار دلاری.
  // place: فقط ردیف‌هایی که قید «معتبر در» (P3005) شون این مکانه.
  const maxUsd = (rows, val, unit, place) => {
    let best = null
    for (const r of rows) {
      if (r[unit]?.value !== WD_USD) continue
      if (place && r.boxPlace?.value !== place) continue
      const n = Number(r[val]?.value)
      if (Number.isFinite(n) && n > 0 && (best == null || n > best)) best = n
    }
    return best
  }
  const first = (k) => scalars.find((r) => r[k]?.value)?.[k]?.value
  const boxOffice = maxUsd(scalars, 'box', 'boxUnit')
  const budget = maxUsd(scalars, 'budget', 'budgetUnit')
  if (boxOffice) out.boxOffice = boxOffice
  // گیشه‌ی جهانی و آمریکا جدا؛ boxOffice بالا بزرگ‌ترین عدده و ممکنه هر کدوم باشه
  const boxWorld = maxUsd(scalars, 'box', 'boxUnit', WD_WORLDWIDE)
  const boxUS = maxUsd(scalars, 'box', 'boxUnit', WD_US)
  if (boxWorld) out.boxOfficeWorld = boxWorld
  if (boxUS) out.boxOfficeUS = boxUS
  if (budget) out.budget = budget
  // برچسب فارسی Wikidata نیم‌فاصله (ZWNJ) نداره («بچههای آسمان»)؛ عنوان مقاله‌ی
  // ویکی‌پدیای فارسی درسته («بچه‌های آسمان»)، پس اول از اون استفاده می‌کنیم.
  const faTitle = faTitleFromWikiUrl(first('faWiki')) || first('faTitle')
  if (faTitle) out.faTitle = faTitle
  if (first('faWiki')) out.faWiki = first('faWiki')
  const links = {}
  if (first('mubi')) links.mubi = `https://mubi.com/films/${first('mubi')}`
  if (first('rt')) links.rottenTomatoes = `https://www.rottentomatoes.com/${first('rt')}`
  if (first('mc')) links.metacritic = `https://www.metacritic.com/${first('mc')}`
  if (Object.keys(links).length) out.links = links
  return out
}

// اطلاعات یه مکان روی نقشه (کارت مکان): عکس، توضیح، نوع، کشور، جمعیت، ویکی‌پدیا.
// مکان با اسم انگلیسی + مختصات P625 خودش پیدا می‌شه (مختصات ذخیره‌شده‌ی ما از
// همون آیتم اومده، پس شعاع ۲ کیلومتر کافیه و با هم‌نام‌های دیگه قاطی نمی‌شه).
export async function fetchPlaceInfo(label, lat, lon) {
  const clean = String(label || '').slice(0, 200)
  if (!clean || !Number.isFinite(lat) || !Number.isFinite(lon)) return null
  const lit = clean.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
  // اگه چند آیتم هم‌نام همون‌جا باشن (مثلاً «New York City» شهر و یه ضرابخونه)،
  // اونی که بیشترین لینک ویکی‌پدیا داره انتخاب می‌شه
  const query = `SELECT ?item ?desc ?faLabel ?faDesc ?image ?typeLabel ?countryLabel ?pop ?enwiki ?fawiki WHERE {
    {
      SELECT ?item WHERE {
        SERVICE wikibase:around {
          ?item wdt:P625 ?loc.
          bd:serviceParam wikibase:center "Point(${lon} ${lat})"^^geo:wktLiteral; wikibase:radius "2".
        }
        ?item rdfs:label "${lit}"@en; wikibase:sitelinks ?links.
      } ORDER BY DESC(?links) LIMIT 1
    }
    OPTIONAL { ?item schema:description ?desc FILTER(lang(?desc) = "en") }
    OPTIONAL { ?item rdfs:label ?faLabel FILTER(lang(?faLabel) = "fa") }
    OPTIONAL { ?item schema:description ?faDesc FILTER(lang(?faDesc) = "fa") }
    OPTIONAL { ?item wdt:P18 ?image }
    OPTIONAL { ?item wdt:P31 ?type }
    OPTIONAL { ?item wdt:P17 ?country }
    OPTIONAL { ?item wdt:P1082 ?pop }
    OPTIONAL { ?enwiki schema:about ?item; schema:isPartOf <https://en.wikipedia.org/> }
    OPTIONAL { ?fawiki schema:about ?item; schema:isPartOf <https://fa.wikipedia.org/> }
    SERVICE wikibase:label { bd:serviceParam wikibase:language "en". ?type rdfs:label ?typeLabel. ?country rdfs:label ?countryLabel. }
  } LIMIT 40`
  let rows
  try {
    rows = await wikidataSparql(query)
  } catch {
    return null
  }
  if (!rows.length) return {}
  const first = (k) => rows.find((r) => r[k]?.value)?.[k]?.value
  const out = { wikidataUrl: first('item') }
  if (first('desc')) out.description = first('desc')
  if (first('faDesc')) out.faDescription = first('faDesc')
  const fawiki = first('fawiki')
  // عنوان مقاله‌ی ویکی‌پدیای فارسی نیم‌فاصله‌ی درست داره، برچسب Wikidata نه
  const faLabel = faTitleFromWikiUrl(fawiki) || first('faLabel')
  if (faLabel) out.faLabel = faLabel
  if (first('image')) out.image = `${first('image').replace(/^http:/, 'https:')}?width=480`
  const types = [...new Set(rows.map((r) => r.typeLabel?.value).filter((t) => t && !/^Q\d+$/.test(t)))].slice(0, 2)
  if (types.length) out.types = types
  if (first('countryLabel') && !/^Q\d+$/.test(first('countryLabel'))) out.country = first('countryLabel')
  const pops = rows.map((r) => Number(r.pop?.value)).filter((n) => n > 0)
  if (pops.length) out.population = Math.max(...pops)
  if (first('enwiki')) out.enwiki = first('enwiki')
  if (fawiki) out.fawiki = fawiki
  return out
}

export async function resolveWikidataExtras(db, film) {
  const data = await fetchWikidataExtras(film.imdbId)
  if (!data) return null
  await db.prepare('UPDATE films SET wikidata = ? WHERE id = ?').bind(JSON.stringify(data), film.id).run()
  return data
}

// جدول تشخیص جشنواره از روی متن اسم جایزه (Wikidata P166) — فقط ۵ جشنواره‌ی
// معتبر اصلی رو می‌شناسیم تا کارت پر از بج نشه؛ جوایز صنفی/منطقه‌ای نادیده
// گرفته می‌شن. هر کدوم یه emoji و رنگ مخصوص به خودش داره (نه لوگوی واقعی —
// به‌خاطر کپی‌رایت، لوگوهای رسمی جشنواره‌ها استفاده نمی‌شن).
export const FESTIVAL_BADGES = [
  { test: /palme d.?or|cannes/i, festival: 'Cannes', icon: '🌿', color: '#d4af37' },
  { test: /golden lion|venice/i, festival: 'Venice', icon: '🦁', color: '#c9a227' },
  { test: /golden bear|berlin/i, festival: 'Berlin', icon: '🐻', color: '#c0392b' },
  { test: /academy award|oscar/i, festival: 'Oscar', icon: '🏆', color: '#f5c518' },
  { test: /sundance/i, festival: 'Sundance', icon: '🏔️', color: '#4a90d9' },
]


// همه‌ی جوایز واقعی فیلم — خودکار از Wikidata P166 «award received»، با سال
// دقیق (P585 قید «point in time») و دسته/عنوان جایزه (مثلاً «Academy Award
// for Best Actor»). ۵ جشنواره‌ی اصلی (بالا) بج و آیکون رنگی می‌گیرن، بقیه‌ی
// جوایز (گلدن گلوب، بفتا، اسکار، امی، جوایز صنفی و ...) هم لیست می‌شن ولی با
// آیکون عمومی. festivalAwards=NULL یعنی هنوز چک‌نشده، '[]'=چک‌شده بدون جایزه.
export async function resolveFestivalAwards(db, env, film) {
  if (film.festivalAwards != null) {
    try {
      return JSON.parse(film.festivalAwards || '[]')
    } catch {
      return []
    }
  }
  if (!film.imdbId) return []

  try {
    const headers = {
      'User-Agent': 'CinefilmArchive/1.0 (https://github.com/maz1maz/movies-archive; personal, single-user film archive app)',
      accept: 'application/sparql-results+json',
    }
    // p:P166/ps:P166 + pq:P585 برای گرفتن قید «سال» روی خودِ claim
    // (wdt:P166 ساده فقط اسم جایزه رو می‌ده، بدون سال).
    const sparql = `SELECT ?awardLabel ?year WHERE {
      ?film wdt:P345 "${film.imdbId}".
      ?film p:P166 ?statement.
      ?statement ps:P166 ?award.
      OPTIONAL { ?statement pq:P585 ?time. BIND(YEAR(?time) AS ?year) }
      SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
    } LIMIT 60`

    let res = await fetch(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(sparql)}`, { headers })
    if (!res.ok) {
      res = await fetch(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(sparql)}`, { headers })
    }
    if (!res.ok) return []
    const data = await res.json()
    const rows = data?.results?.bindings || []

    const matched = []
    const seen = new Set()
    for (const r of rows) {
      const label = r.awardLabel?.value
      if (!label) continue
      const year = r.year?.value ? parseInt(r.year.value, 10) : null
      const key = `${label}|${year}`
      if (seen.has(key)) continue
      seen.add(key)
      const badge = FESTIVAL_BADGES.find((b) => b.test.test(label))
      matched.push({
        award: label,
        year,
        festival: badge?.festival || null,
        icon: badge?.icon || '🏅',
        color: badge?.color || '#8a8a8a',
      })
    }

    matched.sort((a, b) => (b.year || 0) - (a.year || 0))
    await db.prepare('UPDATE films SET festivalAwards = ? WHERE id = ?').bind(JSON.stringify(matched), film.id).run()
    return matched
  } catch {
    return []
  }
}


// پوسترهای جایگزین یه فیلم/سریال از TMDB — برای اسلایدشوی خودکار روی کارت
// تو گرید. با imdbId فیلم TMDB رو پیدا می‌کنیم، عکس‌هاش رو می‌گیریم، تا ۵ تای
// برتر (بر اساس رأی) رو نگه می‌داریم. ۳۰ روز کش می‌شه (نتیجه‌ی خالی فقط
// ۳۰ دقیقه، تا اگه فیلم تازه امروز اضافه شده دوباره امتحان بشه).
// اسکن کل آرشیو برای پیدا کردن لینک‌های پوستر خراب (404 یا هر خطای دیگه).
// دسته‌دسته (concurrency محدود) چک می‌شه تا subrequest محدودیت Workers رد
// نشه؛ هر چند صد تا یه‌بار پیشرفت رو تو DB ذخیره می‌کنه تا حتی وسط کار هم
// بشه وضعیتش رو دید.
// اسکن کل آرشیو برای پیدا کردن لینک‌های پوستر خراب (404 یا هر خطای دیگه) —
// تکه‌تکه (هر بار CHUNK_SIZE فیلم). قبلاً بین تکه‌ها با یه fetch واقعی به
// خودِ Worker ادامه می‌داد، ولی self-fetch به دامنه‌ی workers.dev ظاهراً با
// یه محافظت لبه‌ی Cloudflare برخورد می‌کرد و ۴۰۴ می‌گرفت. الان به‌جاش یه
// کرون هر-۱-دقیقه (به wrangler.jsonc نگاه کن) هر بار یه تکه رو پیش می‌بره —
// چون هر تیک کرون یه invocation کاملاً جدا و مستقله، مشکل سقف subrequest هم
// همچنان حل می‌مونه، بدون نیاز به self-fetch.
export async function runPosterAuditChunk(db) {
  const CHUNK_SIZE = 25
  const saveProgress = async (payload) => {
    try {
      await db
        .prepare("INSERT OR REPLACE INTO cinema_news_cache (key, data, fetchedAt) VALUES ('poster_audit', ?, datetime('now'))")
        .bind(JSON.stringify(payload))
        .run()
    } catch {}
  }

  try {
    const row = await db.prepare('SELECT data FROM cinema_news_cache WHERE key = ?').bind('poster_audit').first()
    const prev = row ? JSON.parse(row.data) : null
    if (!prev || prev.status !== 'running') return // چیزی برای ادامه نیست

    // قبلاً کل جدول (همه‌ی فیلم‌های دارای پوستر) رو با SELECT بدون LIMIT
    // می‌خوند و فقط سمت JS با slice() یه تکه‌ی ۲۵تایی برمی‌داشت — یعنی هر
    // چانک، صرف‌نظر از اینکه فقط ۲۵ ردیف لازم داشت، هزاران row-read از D1
    // مصرف می‌کرد. الان مستقیم با LIMIT/OFFSET همون ۲۵ تا رو می‌خونه.
    const offset = prev._offset || 0
    const totalRow = await db
      .prepare("SELECT COUNT(*) as cnt FROM films WHERE poster IS NOT NULL AND poster != ''")
      .first()
    const total = (totalRow && totalRow.cnt) || 0
    const batchRows = await db
      .prepare("SELECT id, title, poster FROM films WHERE poster IS NOT NULL AND poster != '' LIMIT ? OFFSET ?")
      .bind(CHUNK_SIZE, offset)
      .all()
    const batch = batchRows.results || []
    const broken = prev.broken || []

    await Promise.all(
      batch.map(async (f) => {
        try {
          const headers = { 'User-Agent': 'CinefilmArchive/1.0 (personal film archive app; poster link check)' }
          let res
          try {
            res = await fetch(f.poster, { method: 'HEAD', headers, signal: AbortSignal.timeout(8000) })
          } catch {
            res = null
          }
          if (!res || !res.ok) {
            res = await fetch(f.poster, { method: 'GET', headers, signal: AbortSignal.timeout(8000) })
          }
          if (!res.ok) broken.push({ id: f.id, title: f.title, poster: f.poster, status: res.status })
        } catch (e) {
          broken.push({ id: f.id, title: f.title, poster: f.poster, status: 'error', error: String(e).slice(0, 80) })
        }
      })
    )

    const newOffset = offset + batch.length
    const done = newOffset >= total
    await saveProgress({
      status: done ? 'done' : 'running',
      total,
      checked: newOffset,
      broken,
      _offset: newOffset,
    })
  } catch (e) {
    await saveProgress({ status: 'error', error: String(e) })
  }
}


export async function fetchAltPosters(db, env, film) {
  const cacheKey = `posters:${film.id}`
  try {
    const cached = await db.prepare('SELECT data, fetchedAt FROM cinema_news_cache WHERE key = ?').bind(cacheKey).first()
    const fresh = isCacheFresh(cached?.fetchedAt, cached?.data, 30 * 24 * 60 * 60 * 1000)
    if (fresh) {
      try {
        return JSON.parse(cached.data)
      } catch {}
    }
  } catch {}

  if (!env.TMDB_API_KEY) return []
  try {
    const mediaType = film.itemType === 'series' ? 'tv' : 'movie'
    let tmdbId = null
    if (film.imdbId) {
      const findRes = await tmdbFetch(`https://api.themoviedb.org/3/find/${film.imdbId}?api_key=${env.TMDB_API_KEY}&external_source=imdb_id`, env)
      if (!findRes.ok) return []
      const findData = await findRes.json()
      tmdbId = findData?.[`${mediaType}_results`]?.[0]?.id || null
    }
    // حدود ۲۰٪ آرشیو imdbId نداره و قبلاً همیشه فقط یه پوستر می‌گرفت —
    // حالا با عنوان+سال تو TMDB جست‌وجو می‌کنیم (مثل resolveFilmCollection).
    if (!tmdbId && film.title) {
      const yearKey = mediaType === 'tv' ? 'first_air_date_year' : 'year'
      const yearParam = film.year ? `&${yearKey}=${film.year}` : ''
      const searchRes = await tmdbFetch(`https://api.themoviedb.org/3/search/${mediaType}?api_key=${env.TMDB_API_KEY}&query=${encodeURIComponent(film.title.replace(/\s*\([^)]*\)\s*$/, ''))}${yearParam}`, env)
      if (!searchRes.ok) return []
      const searchData = await searchRes.json()
      tmdbId = searchData?.results?.[0]?.id || null
    }
    if (!tmdbId) return []

    const imgRes = await tmdbFetch(`https://api.themoviedb.org/3/${mediaType}/${tmdbId}/images?api_key=${env.TMDB_API_KEY}`, env)
    if (!imgRes.ok) return []
    const imgData = await imgRes.json()
    const candidates = (imgData.posters || [])
      .filter((p) => p.file_path)
      .sort((a, b) => (b.vote_count || 0) - (a.vote_count || 0))
      .slice(0, 10)
      .map((p) => `https://image.tmdb.org/t/p/w500${p.file_path}`)

    // چندتا از این «پوسترهای جایگزین» عکس کاملاً یکسانن (فقط file_path
    // TMDB فرق داره — مثلاً یه‌بار با کیفیت متفاوت آپلود شده). بایت‌های هر
    // عکس رو می‌گیریم و هش می‌کنیم؛ اگه هش یکی بود یعنی عیناً همون عکسه، رد
    // می‌شه. این فقط یه‌بار در ماه (وقتی کش این فیلم منقضی شده) اجرا می‌شه.
    const seenHashes = new Set()
    const posters = []
    for (const url of candidates) {
      if (posters.length >= 5) break
      try {
        const imgFetch = await fetch(url)
        if (!imgFetch.ok) continue
        const buf = await imgFetch.arrayBuffer()
        const hashBuf = await crypto.subtle.digest('SHA-256', buf)
        const hashHex = [...new Uint8Array(hashBuf)].map((b) => b.toString(16).padStart(2, '0')).join('')
        if (seenHashes.has(hashHex)) continue
        seenHashes.add(hashHex)
        posters.push(url)
      } catch {
        posters.push(url)
      }
    }

    await db
      .prepare("INSERT OR REPLACE INTO cinema_news_cache (key, data, fetchedAt) VALUES (?, ?, datetime('now'))")
      .bind(cacheKey, JSON.stringify(posters))
      .run()
    return posters
  } catch {
    return []
  }
}


export async function insertFilm(db, film) {
  const { id, title, originalTitle, closet, shelf, row, director, producer, cast, year, genre, rating, runtime, country, synopsis, poster, studio, rated, format, borrowedTo, borrowedDate, watched, imdbId, imdbVotes, metadataEnrichmentAttemptedAt, myRating, criterion, criterionCopies, copies, mediaType, driveNumber, resolution, videoFormat, hasSubtitle, dubbed, itemType, seasonsEpisodes, letterboxdRating, watchlisted, seasonDrives,
    originalLanguage, boxOffice, tagline, budget, revenue, metascore, rottenTomatoes, releaseDate,
    productionCompanies, productionCountries, homepage, spokenLanguages, status, popularity,
    network, seriesStatus, schedule } = film
  await db.prepare(
    `INSERT INTO films (id, title, originalTitle, closet, shelf, row, director, producer, cast, year, genre, rating, runtime, country, synopsis, poster, studio, rated, format, borrowedTo, borrowedDate, watched, imdbId, imdbVotes, metadataEnrichmentAttemptedAt, myRating, criterion, criterionCopies, copies, mediaType, driveNumber, resolution, videoFormat, hasSubtitle, dubbed, itemType, seasonsEpisodes, letterboxdRating, watchlisted, seasonDrives,
      originalLanguage, boxOffice, tagline, budget, revenue, metascore, rottenTomatoes, releaseDate,
      productionCompanies, productionCountries, homepage, spokenLanguages, status, popularity,
      network, seriesStatus, schedule)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?,
      ?, ?, ?)`
  ).bind(
    id, title || null, originalTitle || null, closet || null, shelf || null, row || null,
    director || null, producer || null, cast ? (Array.isArray(cast) ? JSON.stringify(cast) : cast) : null,
    year || null, genre ? (Array.isArray(genre) ? JSON.stringify(genre) : genre) : null,
    rating || null, runtime || null, country || null,
    synopsis || null, poster || null, studio || null, rated || null,
    format || null, borrowedTo || null, borrowedDate || null,
    watched ? 1 : 0, imdbId || null, imdbVotes || null,
    metadataEnrichmentAttemptedAt || null, myRating || 0, criterion ? 1 : 0,
    criterion ? (criterionCopies || 1) : null,
    copies || 1, mediaType || 'physical', driveNumber || null,
    resolution || null, videoFormat || null, hasSubtitle != null ? (hasSubtitle ? 1 : 0) : null, dubbed != null ? (dubbed ? 1 : 0) : null,
    itemType || 'movie', seasonsEpisodes || null, letterboxdRating || null, watchlisted ? 1 : 0,
    seasonDrives ? (Array.isArray(seasonDrives) ? JSON.stringify(seasonDrives) : seasonDrives) : null,
    originalLanguage || null, boxOffice || null, tagline || null, budget || null, revenue || null,
    metascore || null, rottenTomatoes || null, releaseDate || null,
    productionCompanies ? (Array.isArray(productionCompanies) ? JSON.stringify(productionCompanies) : productionCompanies) : null,
    productionCountries ? (Array.isArray(productionCountries) ? JSON.stringify(productionCountries) : productionCountries) : null,
    homepage || null,
    spokenLanguages ? (Array.isArray(spokenLanguages) ? JSON.stringify(spokenLanguages) : spokenLanguages) : null,
    status || null, popularity || null,
    network || null, seriesStatus || null, schedule || null
  ).run()
}


// بر اساس ?mediaType= و ?itemType= توی کوئری‌استرینگ، یه شرط AND اضافه
// می‌سازه تا enrichBatch/شمارش‌باقی‌مونده فقط رو همون قسمتی که کاربر بازش
// کرده (فیلم فیزیکی/سریال فیزیکی/فیلم دیجیتال/سریال دیجیتال) کار کنه.
// مقدار نامعتبر یا نبودن پارامتر = بدون فیلتر (کل آرشیو، رفتار قبلی).
export function enrichScopeClause(searchParams) {
  const mediaType = searchParams.get('mediaType')
  const itemType = searchParams.get('itemType')
  let clause = ''
  if (mediaType === 'digital') clause += " AND mediaType = 'digital'"
  else if (mediaType === 'physical') clause += " AND (mediaType IS NULL OR mediaType != 'digital')"
  if (itemType === 'series') clause += " AND itemType = 'series'"
  else if (itemType === 'movie') clause += " AND (itemType IS NULL OR itemType != 'series')"
  return clause
}


// یه دسته از فیلم‌های بی‌اطلاعات رو enrich می‌کنه — هم دکمه‌ی «Fill missing
// details» تو اپ، هم کرون روزانه از همین استفاده می‌کنن.
// باگ قبلی (۱): بدون ORDER BY، هر بار همون چند فیلم اولِ بی‌پوستر (که OMDb اصلاً
// پوستری براشون نداره یا اسمشون قابل‌تشخیص نیست) انتخاب می‌شدن؛ دکمه هیچ‌وقت
// به فیلم‌های واقعاً بررسی‌نشده نمی‌رسید.
// باگ قبلی (۲، جدی‌تر): معیار «remaining»/انتخاب کاندیدها شاملِ
// «poster IS NULL OR poster = ''» بود، نه فقط «هنوز امتحان نشده». یعنی فیلمی
// که OMDb واقعاً پوستری براش نداره، حتی بعد از یه بار enrich کامل (که
// metadataEnrichmentAttemptedAt رو هم ست می‌کنه) هنوز «remaining» حساب
// می‌شد و همون فیلم‌های بی‌پوستر دوباره و دوباره انتخاب می‌شدن — یعنی
// دکمه رو یه عدد ثابت (همون تعداد فیلم‌های بی‌پوستر) برای همیشه گیر می‌کرد.
// الان معیار تکمیل‌شدن فقط «امتحان شده یا نه»ست؛ اگه یه‌بار enrich شد و
// OMDb پوستری نداشت، همون‌جا تمومه، دیگه دوباره امتحان نمی‌شه.
// scopeClause (اختیاری): خروجیِ enrichScopeClause، برای محدود کردن به یه بخش خاص.
export async function enrichBatch(db, env, limit, scopeClause = '') {
  const all = await db
    .prepare(
      `SELECT * FROM films
       WHERE metadataEnrichmentAttemptedAt IS NULL${scopeClause}
       ORDER BY id ASC
       LIMIT ?`
    )
    .bind(limit)
    .all()
  const candidates = all.results || []

  let updated = 0
  let quotaExceeded = false
  let apiError = null
  for (const film of candidates) {
    const parsed = parseFilmRow(film)
    const before = { ...parsed }
    let enriched
    try {
      enriched = await enrichFilm(parsed, env.OMDB_API_KEY, () => bumpApiUsage('omdb'))
    } catch (e) {
      if (e.code === 'OMDB_QUOTA_EXCEEDED') {
        quotaExceeded = true
        break
      }
      // مشکل واقعیِ OMDb (کلید نامعتبر، خطای سرویس) — همه‌ی کاندیدهای بعدی
      // هم به همین شکل fail می‌شن، برای همین به‌جای throw کردن (که کل batch/
      // کرون شبانه رو می‌ترکونه)، همینجا متوقف می‌شیم و خطا رو تو جواب برمی‌گردونیم.
      if (e.code === 'OMDB_API_ERROR' || e.code === 'OMDB_HTTP_ERROR') {
        apiError = e.message
        break
      }
      throw e
    }
    try {
      const { extras } = await fetchTmdbExtras(enriched.imdbId, enriched.itemType, env)
      applyTmdbExtras(enriched, extras)
    } catch {}
    const fields = ENRICHABLE_FIELDS.filter((f) => isEmptyMetadata(before[f]) && !isEmptyMetadata(enriched[f]))
    if (fields.length) updated++
    enriched.metadataEnrichmentAttemptedAt = new Date().toISOString()
    await updateFilm(db, enriched)
    try {
      await syncSharedMetadataToSibling(db, enriched)
    } catch {}
  }

  const remaining = await db
    .prepare(
      `SELECT COUNT(*) as count FROM films WHERE metadataEnrichmentAttemptedAt IS NULL${scopeClause}`
    )
    .first()

  return { processed: candidates.length, updated, remaining: remaining?.count || 0, quotaExceeded, apiError }
}


export async function updateFilm(db, film) {
  const { id, title, originalTitle, closet, shelf, row, director, producer, cast, year, genre, rating, runtime, country, synopsis, poster, studio, rated, format, borrowedTo, borrowedDate, watched, imdbId, imdbVotes, metadataEnrichmentAttemptedAt, myRating, criterion, criterionCopies, copies, mediaType, driveNumber, resolution, videoFormat, hasSubtitle, dubbed, itemType, seasonsEpisodes, letterboxdRating, letterboxdVotes, watchlisted, seasonDrives, personalReview, personalReviewUrl, personalReviewDate, reviews,
    cinematicMovement, relatedFilms, trailerWatched, trailerWatchedDate, basedOnBook, bookAuthor, screenwriter, cultClassic, shootingLocation, editionType, festivalAwards, screeningFormat, pacing, experimental, myNotes,
    originalLanguage, boxOffice, tagline, budget, revenue, metascore, rottenTomatoes, releaseDate,
    productionCompanies, productionCountries, homepage, spokenLanguages, status, popularity,
    network, seriesStatus, schedule } = film
  await db.prepare(
    `UPDATE films SET title=?, originalTitle=?, closet=?, shelf=?, row=?, director=?, producer=?, cast=?, year=?, genre=?, rating=?, runtime=?, country=?, synopsis=?, poster=?, studio=?, rated=?, format=?, borrowedTo=?, borrowedDate=?, watched=?, imdbId=?, imdbVotes=?, metadataEnrichmentAttemptedAt=?, myRating=?, criterion=?, criterionCopies=?, copies=?, mediaType=?, driveNumber=?, resolution=?, videoFormat=?, hasSubtitle=?, dubbed=?, itemType=?, seasonsEpisodes=?, letterboxdRating=?, letterboxdVotes=?, watchlisted=?, seasonDrives=?, personalReview=?, personalReviewUrl=?, personalReviewDate=?, reviews=?,
      cinematicMovement=?, relatedFilms=?, trailerWatched=?, trailerWatchedDate=?, basedOnBook=?, bookAuthor=?, screenwriter=?, cultClassic=?, shootingLocation=?, editionType=?, festivalAwards=?, screeningFormat=?, pacing=?, experimental=?, myNotes=?,
      originalLanguage=?, boxOffice=?, tagline=?, budget=?, revenue=?, metascore=?, rottenTomatoes=?, releaseDate=?,
      productionCompanies=?, productionCountries=?, homepage=?, spokenLanguages=?, status=?, popularity=?,
      network=?, seriesStatus=?, schedule=?
     WHERE id=?`
  ).bind(
    title || null, originalTitle || null, closet || null, shelf || null, row || null,
    director || null, producer || null, cast && Array.isArray(cast) ? JSON.stringify(cast) : cast || null,
    year || null, genre && Array.isArray(genre) ? JSON.stringify(genre) : genre || null,
    rating || null, runtime || null, country || null,
    synopsis || null, poster || null, studio || null, rated || null,
    format || null, borrowedTo || null, borrowedDate || null,
    watched ? 1 : 0, imdbId || null, imdbVotes || null,
    metadataEnrichmentAttemptedAt || null, myRating || 0, criterion ? 1 : 0,
    criterion ? (criterionCopies || 1) : null,
    copies || 1, mediaType || 'physical', driveNumber || null,
    resolution || null, videoFormat || null, hasSubtitle != null ? (hasSubtitle ? 1 : 0) : null, dubbed != null ? (dubbed ? 1 : 0) : null,
    itemType || 'movie', seasonsEpisodes || null, letterboxdRating || null, letterboxdVotes || null, watchlisted ? 1 : 0,
    seasonDrives ? (Array.isArray(seasonDrives) ? JSON.stringify(seasonDrives) : seasonDrives) : null,
    personalReview || null, personalReviewUrl || null, personalReviewDate || null,
    reviews ? (Array.isArray(reviews) ? JSON.stringify(reviews) : reviews) : null,
    cinematicMovement || null,
    relatedFilms ? (Array.isArray(relatedFilms) ? JSON.stringify(relatedFilms) : relatedFilms) : null,
    trailerWatched ? 1 : 0, trailerWatchedDate || null,
    basedOnBook || null, bookAuthor || null, screenwriter || null,
    cultClassic ? 1 : 0, shootingLocation || null, editionType || null,
    festivalAwards ? (Array.isArray(festivalAwards) ? JSON.stringify(festivalAwards) : festivalAwards) : null,
    screeningFormat || null, pacing || null, experimental ? 1 : 0, myNotes || null,
    originalLanguage || null, boxOffice || null, tagline || null, budget || null, revenue || null,
    metascore || null, rottenTomatoes || null, releaseDate || null,
    productionCompanies ? (Array.isArray(productionCompanies) ? JSON.stringify(productionCompanies) : productionCompanies) : null,
    productionCountries ? (Array.isArray(productionCountries) ? JSON.stringify(productionCountries) : productionCountries) : null,
    homepage || null,
    spokenLanguages ? (Array.isArray(spokenLanguages) ? JSON.stringify(spokenLanguages) : spokenLanguages) : null,
    status || null, popularity || null,
    network || null, seriesStatus || null, schedule || null,
    id
  ).run()
}

// فیلدهای «توصیفیِ» فیلم که مستقل از فرمت (فیزیکی/دیجیتال) هستن و باید بین
// دو نسخه‌ی هم‌نام (بلوری + دیجیتالِ همون فیلم) یکسان بمونن. فیلدهای مخصوص
// فرمت (closet/shelf/row/driveNumber/format/criterion/copies/watched/...)
// عمداً اینجا نیستن، چون طبیعتاً بین دو نسخه فرق دارن.
export const SHARED_METADATA_FIELDS = [
  'originalTitle', 'director', 'producer', 'cast', 'genre', 'rating',
  'runtime', 'country', 'synopsis', 'poster', 'studio', 'rated',
  'imdbId', 'imdbVotes', 'letterboxdRating', 'letterboxdVotes',
  // جزئیات TMDB/OMDb هم مال خود فیلمن نه فرمت؛ قبلاً نبودن و نسخه‌ی بلوری و دیجیتال
  // یه فیلم جزئیات متفاوت (یکی کامل، یکی خالی) داشتن
  'originalLanguage', 'tagline', 'budget', 'revenue', 'boxOffice', 'releaseDate',
  'productionCompanies', 'productionCountries', 'spokenLanguages', 'homepage', 'status',
  'rottenTomatoes', 'metascore',
]


// بعد از هر آپدیت/enrich روی یه فیلم، اگه همون فیلم (با عنوان+سال یکسان) هم
// به‌صورت فیزیکی هم دیجیتال توی آرشیو باشه، فیلدهای توصیفی مشترک رو از رکورد
// تازه‌آپدیت‌شده روی نسخه‌ی دیگه هم می‌ریزیم — تا دیگه سینوپسیس/کست/امتیاز
// بین دو نسخه فرق نکنه. دیتای تازه‌تر (همینی که الان آپدیت شد) همیشه ارجحیت داره.
export async function syncSharedMetadataToSibling(db, film) {
  if (!film.title || !film.mediaType) return
  const otherMediaType = film.mediaType === 'digital' ? 'physical' : 'digital'
  const sibling = await db
    .prepare(
      `SELECT * FROM films WHERE id != ? AND mediaType = ? AND LOWER(TRIM(REPLACE(title, char(8217), char(39)))) = LOWER(TRIM(REPLACE(?, char(8217), char(39)))) AND (year IS ? OR year = ?) LIMIT 1`
    )
    .bind(film.id, otherMediaType, film.title, film.year ?? null, film.year ?? null)
    .first()
  if (!sibling) return
  const siblingParsed = parseFilmRow(sibling)
  let changed = false
  for (const key of SHARED_METADATA_FIELDS) {
    const incoming = film[key]
    // ۰ (مثلاً budget: 0 از TMDB یعنی «نامعلوم») هم خالی حساب می‌شه تا عدد واقعی نسخه‌ی دیگه رو پاک نکنه
    const isIncomingEmpty = incoming == null || incoming === 0 || (Array.isArray(incoming) ? incoming.length === 0 : String(incoming).trim() === '')
    if (isIncomingEmpty) continue
    const current = siblingParsed[key]
    const same = Array.isArray(incoming) && Array.isArray(current)
      ? JSON.stringify(incoming) === JSON.stringify(current)
      : incoming === current
    if (!same) {
      siblingParsed[key] = incoming
      changed = true
    }
  }
  if (changed) await updateFilm(db, siblingParsed)
}


// ---------- پر کردن imdbId گمشده از TMDB ----------
// حدود ۲۰٪ آرشیو imdbId نداره (اسم/سال برای OMDb قابل‌تشخیص نبوده)، پس نه
// پوستر جایگزین داره نه امتیاز IMDb. هر بار کرون یه دسته‌ی کوچیک رو با
// جست‌وجوی TMDB پیدا می‌کنه — فقط وقتی عنوان (یا عنوان اصلی) دقیقاً یکی و
// سال حداکثر ۱ سال فرق داره ذخیره می‌کنه، تا فیلم هم‌نام اشتباه ثبت نشه.
// هر فیلم فقط یه‌بار امتحان می‌شه (کلید imdbfill:<id> تو cinema_news_cache).
const normForMatch = (t) =>
  (t || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s*\([^)]*\)\s*$/, '')
    .replace(/^(the|a|an)\s+/, '')
    .replace(/[^a-z0-9Ѐ-ӿ؀-ۿ぀-ヿ一-鿿]+/g, '')

export async function backfillImdbIds(db, env, limit = 20) {
  if (!env.TMDB_API_KEY) return { processed: 0, matched: 0 }
  const rows = await db
    .prepare(
      // INDEXED BY: ایندکس جزئی migration 0013 (فقط فیلم‌های بی‌imdbId)؛ بدونش
      // کل جدول خونده می‌شد
      `SELECT id, title, year, itemType FROM films INDEXED BY idx_films_imdb_missing
       WHERE (imdbId IS NULL OR imdbId = '') AND year IS NOT NULL AND title IS NOT NULL
         AND NOT EXISTS (SELECT 1 FROM cinema_news_cache c WHERE c.key = 'imdbfill:' || films.id)
       LIMIT ?`
    )
    .bind(limit)
    .all()
  let processed = 0
  let matched = 0
  for (const film of rows.results || []) {
    const isTv = film.itemType === 'series'
    const kind = isTv ? 'tv' : 'movie'
    const query = encodeURIComponent(film.title.replace(/\s*\([^)]*\)\s*$/, ''))
    const searchRes = await tmdbFetch(`https://api.themoviedb.org/3/search/${kind}?api_key=${env.TMDB_API_KEY}&query=${query}`, env)
    if (!searchRes.ok) break // TMDB در دسترس نیست / rate limit — دفعه‌ی بعد ادامه
    const searchData = await searchRes.json()
    const want = normForMatch(film.title)
    const year = Number(film.year)
    const hit = (searchData.results || []).find((r) => {
      const y = parseInt(((isTv ? r.first_air_date : r.release_date) || '').slice(0, 4), 10)
      if (!y || Math.abs(y - year) > 1) return false
      const names = isTv ? [r.name, r.original_name] : [r.title, r.original_title]
      return names.some((n) => n && normForMatch(n) === want)
    })
    let imdbId = null
    if (hit) {
      const extRes = await tmdbFetch(`https://api.themoviedb.org/3/${kind}/${hit.id}/external_ids?api_key=${env.TMDB_API_KEY}`, env)
      if (!extRes.ok) break
      const ext = await extRes.json()
      if (/^tt\d+$/.test(ext?.imdb_id || '')) imdbId = ext.imdb_id
    }
    if (imdbId) {
      // metadataEnrichmentAttemptedAt خالی می‌شه تا enrich روزانه با همین
      // imdbId امتیاز/اطلاعات IMDb رو پر کنه؛ کش پوسترها هم پاک می‌شه.
      await db
        .prepare("UPDATE films SET imdbId = ?, metadataEnrichmentAttemptedAt = NULL WHERE id = ? AND (imdbId IS NULL OR imdbId = '')")
        .bind(imdbId, film.id)
        .run()
      await db.prepare('DELETE FROM cinema_news_cache WHERE key = ?').bind(`posters:${film.id}`).run()
      matched++
    }
    await db
      .prepare("INSERT OR REPLACE INTO cinema_news_cache (key, data, fetchedAt) VALUES (?, ?, datetime('now'))")
      .bind(`imdbfill:${film.id}`, imdbId || '')
      .run()
    processed++
  }
  return { processed, matched }
}


// ---------- بازیگران کامل از TMDB (یه‌بار، ذخیره تو خود ردیف فیلم) ----------
// OMDb فقط ۳ بازیگر اصلی می‌ده (بدون نقش/عکس). اولین بار که فیلمی با ۳ یا
// کمتر بازیگر باز می‌شه، تا ۱۲ بازیگر با نقش و عکس از TMDB گرفته و مستقیم
// تو ستون cast ذخیره می‌شه — دفعه‌های بعد از همون دیتابیس میاد. هر فیلم فقط
// یه‌بار امتحان می‌شه (castfill:<id>)، مگه TMDB جواب نده که بعداً دوباره.
export async function fetchFullCast(db, env, film) {
  const current = Array.isArray(film?.cast) ? film.cast : []
  if (current.some((c) => c && typeof c === 'object')) return current // قبلاً کامل شده
  if (!env.TMDB_API_KEY || !film || current.length > 3) return null
  const flagKey = `castfill:${film.id}`
  const tried = await db.prepare('SELECT 1 FROM cinema_news_cache WHERE key = ?').bind(flagKey).first()
  if (tried) return null
  const markTried = () =>
    db
      .prepare("INSERT OR REPLACE INTO cinema_news_cache (key, data, fetchedAt) VALUES (?, '1', datetime('now'))")
      .bind(flagKey)
      .run()
  const isTv = film.itemType === 'series'
  const kind = isTv ? 'tv' : 'movie'
  const key = env.TMDB_API_KEY
  let tmdbId = null
  if (film.imdbId) {
    const r = await tmdbFetch(`https://api.themoviedb.org/3/find/${film.imdbId}?api_key=${key}&external_source=imdb_id`, env)
    if (!r.ok) return null
    const d = await r.json()
    tmdbId = d?.[`${kind}_results`]?.[0]?.id || null
  }
  if (!tmdbId && film.title) {
    const yearKey = isTv ? 'first_air_date_year' : 'year'
    const yearParam = film.year ? `&${yearKey}=${film.year}` : ''
    const r = await tmdbFetch(
      `https://api.themoviedb.org/3/search/${kind}?api_key=${key}&query=${encodeURIComponent(film.title.replace(/\s*\([^)]*\)\s*$/, ''))}${yearParam}`,
      env
    )
    if (!r.ok) return null
    const d = await r.json()
    tmdbId = d?.results?.[0]?.id || null
  }
  if (!tmdbId) {
    await markTried()
    return null
  }
  const creditsPath = isTv ? `tv/${tmdbId}/aggregate_credits` : `movie/${tmdbId}/credits`
  const r = await tmdbFetch(`https://api.themoviedb.org/3/${creditsPath}?api_key=${key}`, env)
  if (!r.ok) return null
  const credits = await r.json()
  const cast = (credits?.cast || [])
    .filter((c) => c?.name)
    .slice(0, 12)
    .map((c) => ({
      name: c.name,
      character: (isTv ? c.roles?.[0]?.character : c.character) || null,
      photo: c.profile_path ? `https://image.tmdb.org/t/p/w185${c.profile_path}` : null,
    }))
  await markTried()
  if (cast.length <= current.length) return null
  await db.prepare('UPDATE films SET "cast" = ? WHERE id = ?').bind(JSON.stringify(cast), film.id).run()
  return cast
}

// عکس بازیگر از TMDB، وقتی ویکی‌پدیا عکس نداره. هر اسم فقط یه‌بار امتحان می‌شه
// (کلید tmdbphoto:<name>)، تا برای بی‌عکس‌ها هر بار درخواست الکی نزنیم.
export async function fetchTmdbPersonPhoto(db, env, name) {
  if (!env?.TMDB_API_KEY || !name) return null
  const key = `tmdbphoto:${name.toLowerCase()}`
  try {
    const tried = await db.prepare('SELECT 1 FROM cinema_news_cache WHERE key = ?').bind(key).first()
    if (tried) return null
    const res = await tmdbFetch(
      `https://api.themoviedb.org/3/search/person?api_key=${env.TMDB_API_KEY}&query=${encodeURIComponent(name)}`,
      env
    )
    if (!res.ok) return null // خطای موقت؛ علامت نزن تا دفعه‌ی بعد دوباره امتحان بشه
    const data = await res.json()
    const target = normForMatch(name)
    const hit = (data.results || []).find((p) => p.profile_path && normForMatch(p.name) === target)
    await db
      .prepare("INSERT OR REPLACE INTO cinema_news_cache (key, data, fetchedAt) VALUES (?, '1', datetime('now'))")
      .bind(key)
      .run()
    return hit ? `https://image.tmdb.org/t/p/w185${hit.profile_path}` : null
  } catch {
    return null
  }
}

// بک‌فیلِ پس‌زمینه‌ی بازیگرها: فیلم‌هایی که ≤۳ بازیگر دارن و هنوز امتحان نشدن.
// پیدا کردن فیلم‌های «هنوز انجام‌نشده» برای jobهای پس‌زمینه، با مکان‌نما (cursor).
// قبلاً هر اجرا با NOT EXISTS کل جدول رو اسکن می‌کرد (~۳۳ هزار ردیف خواندن D1
// برای پیدا کردن ۲۰ فیلم). حالا از آخرین id قبلی جلو می‌ره، پنجره‌پنجره (۵۰۰ تایی،
// روی ایندکس کلید اصلی)، و فقط تا وقتی limit تا پیدا بشه یا maxScan ردیف دیده بشه.
// به آخر جدول که رسید از اول شروع می‌کنه (wrapped) تا فیلم‌های تازه هم دیده بشن.
//   where: شرط اضافه روی ستون‌های films (اختیاری)
//   marker: پیشوند کلید cinema_news_cache که یعنی «این فیلم انجام شده»
export async function findPendingByCursor(db, { job, columns, where = '1=1', marker, limit, maxScan = 4000 }) {
  const curKey = `croncursor:${job}`
  const cur = await db.prepare('SELECT data FROM cinema_news_cache WHERE key = ?').bind(curKey).first().catch(() => null)
  let after = cur?.data || ''
  const found = []
  let scanned = 0
  let wrapped = false
  while (found.length < limit && scanned < maxScan) {
    const ids = (await db.prepare('SELECT id FROM films WHERE id > ? ORDER BY id LIMIT 500').bind(after).all()).results || []
    if (!ids.length) {
      wrapped = true
      after = ''
      break
    }
    const last = ids[ids.length - 1].id
    scanned += ids.length
    const rows = (await db.prepare(`SELECT ${columns} FROM films WHERE id > ? AND id <= ? AND (${where}) ORDER BY id`).bind(after, last).all()).results || []
    const done = new Set()
    // بدون marker: فقط مکان‌نما (هر ردیف یه بار در هر دور دیده می‌شه)
    for (let i = 0; marker && i < rows.length; i += 90) {
      const chunk = rows.slice(i, i + 90).map((r) => `${marker}${r.id}`)
      const hit = (await db.prepare(`SELECT key FROM cinema_news_cache WHERE key IN (${chunk.map(() => '?').join(',')})`).bind(...chunk).all()).results || []
      for (const h of hit) done.add(h.key)
    }
    for (const r of rows) if (!done.has(`${marker}${r.id}`)) found.push(r)
    after = last
    if (ids.length < 500) {
      wrapped = true
      after = ''
      break
    }
  }
  // اگه بیشتر از limit پیدا شد، مکان‌نما روی آخرین فیلمِ برداشته‌شده می‌مونه تا بقیه جا نیفتن
  const picked = found.slice(0, limit)
  if (found.length > limit) {
    after = picked[picked.length - 1].id
    // هنوز به آخر جدول نرسیدیم (بقیه‌ی این پنجره دفعه‌ی بعد)
    wrapped = false
  }
  await db
    .prepare("INSERT OR REPLACE INTO cinema_news_cache (key, data, fetchedAt) VALUES (?, ?, datetime('now'))")
    .bind(curKey, after)
    .run()
    .catch(() => {})
  return { rows: picked, scanned, wrapped }
}

export async function backfillFullCast(db, env, limit = 18) {
  if (!env.TMDB_API_KEY) return { skipped: 'no key' }
  const { rows: results, scanned, wrapped } = await findPendingByCursor(db, {
    job: 'cast',
    // cast تو SQL کلمه‌ی رزروشده‌ست؛ بدون گیومه D1 خطا می‌داد و این کار هیچ‌وقت اجرا نمی‌شد.
    // فقط فیلم‌های بی‌بازیگر؛ بقیه وقتی باز بشن کامل می‌شن تا دیتابیس بی‌دلیل بزرگ نشه.
    columns: 'id, title, year, imdbId, itemType, "cast"',
    where: `"cast" IS NULL OR "cast" = '' OR json_valid("cast") = 0 OR json_array_length("cast") = 0`,
    marker: 'castfill:',
    limit,
  })
  let filled = 0
  for (const row of results) {
    const got = await fetchFullCast(db, env, parseFilmRow(row)).catch(() => null)
    if (got) filled++
  }
  return { tried: results.length, filled, scanned, wrapped }
}

// عکس‌های صحنه/پشت‌صحنه (backdrops) از TMDB، کش ۹۰ روزه تو cinema_news_cache
// (کلید stills:<id>). فقط لینک ذخیره می‌شه، نه خودِ عکس.
export async function fetchFilmStills(db, env, film) {
  const key = `stills:${film.id}`
  const cached = await db.prepare('SELECT data, fetchedAt FROM cinema_news_cache WHERE key = ?').bind(key).first()
  if (cached && Date.now() - Date.parse(cached.fetchedAt.replace(' ', 'T') + 'Z') < 90 * 86400000) {
    try { return JSON.parse(cached.data) } catch {}
  }
  if (!env.TMDB_API_KEY) return []
  const isTv = film.itemType === 'series'
  const kind = isTv ? 'tv' : 'movie'
  const apiKey = env.TMDB_API_KEY
  let tmdbId = null
  if (film.imdbId) {
    const r = await tmdbFetch(`https://api.themoviedb.org/3/find/${film.imdbId}?api_key=${apiKey}&external_source=imdb_id`, env)
    if (!r.ok) return []
    tmdbId = (await r.json())?.[`${kind}_results`]?.[0]?.id || null
  }
  if (!tmdbId && film.title) {
    const yearKey = isTv ? 'first_air_date_year' : 'year'
    const yearParam = film.year ? `&${yearKey}=${film.year}` : ''
    const r = await tmdbFetch(
      `https://api.themoviedb.org/3/search/${kind}?api_key=${apiKey}&query=${encodeURIComponent(film.title.replace(/\s*\([^)]*\)\s*$/, ''))}${yearParam}`,
      env
    )
    if (!r.ok) return []
    tmdbId = (await r.json())?.results?.[0]?.id || null
  }
  let stills = []
  if (tmdbId) {
    const r = await tmdbFetch(`https://api.themoviedb.org/3/${kind}/${tmdbId}/images?api_key=${apiKey}`, env)
    if (!r.ok) return []
    const d = await r.json()
    stills = (d.backdrops || [])
      .sort((a, b) => (b.vote_count || 0) - (a.vote_count || 0))
      .slice(0, 12)
      .map((b) => `https://image.tmdb.org/t/p/w780${b.file_path}`)
  }
  await db
    .prepare("INSERT OR REPLACE INTO cinema_news_cache (key, data, fetchedAt) VALUES (?, ?, datetime('now'))")
    .bind(key, JSON.stringify(stills))
    .run()
  return stills
}

// برچسب‌های خودکار از keywordهای TMDB (کالت/تجربی/جنبش‌ها). بدون تغییر schema:
// تو cinema_news_cache با کلید tags:<id> (آرایه‌ی خالی یعنی «چک شد، چیزی نداشت»).
const TAG_RULES = [
  ['cult', /\bcult (film|classic|movie)\b/],
  ['experimental', /\b(experimental|avant[- ]garde|surreal|art film)\b/],
  ['noir', /\bfilm noir\b/],
  ['neo-noir', /\bneo[- ]noir\b/],
  ['french-new-wave', /\bfrench new wave|nouvelle vague\b/],
  ['neorealism', /\bneorealis/],
  ['german-expressionism', /\bgerman expressionism|expressionism\b/],
  ['new-hollywood', /\bnew hollywood\b/],
  ['dogme-95', /\bdogme\b/],
  ['slow-cinema', /\bslow cinema\b/],
  ['imax', /\bimax\b/],
  ['70mm', /\b70 ?mm\b/],
]

export async function fetchFilmTags(db, env, film) {
  const key = `tags:${film.id}`
  const cached = await db.prepare('SELECT data FROM cinema_news_cache WHERE key = ?').bind(key).first()
  if (cached) {
    try { return JSON.parse(cached.data) } catch { return [] }
  }
  if (!env.TMDB_API_KEY) return []
  const isTv = film.itemType === 'series'
  const kind = isTv ? 'tv' : 'movie'
  const apiKey = env.TMDB_API_KEY
  let tmdbId = null
  if (film.imdbId) {
    const r = await tmdbFetch(`https://api.themoviedb.org/3/find/${film.imdbId}?api_key=${apiKey}&external_source=imdb_id`, env)
    if (!r.ok) return []
    tmdbId = (await r.json())?.[`${kind}_results`]?.[0]?.id || null
  }
  if (!tmdbId && film.title) {
    const yearKey = isTv ? 'first_air_date_year' : 'year'
    const yearParam = film.year ? `&${yearKey}=${film.year}` : ''
    const r = await tmdbFetch(
      `https://api.themoviedb.org/3/search/${kind}?api_key=${apiKey}&query=${encodeURIComponent(film.title.replace(/\s*\([^)]*\)\s*$/, ''))}${yearParam}`,
      env
    )
    if (!r.ok) return []
    tmdbId = (await r.json())?.results?.[0]?.id || null
  }
  let tags = []
  if (tmdbId) {
    const r = await tmdbFetch(`https://api.themoviedb.org/3/${kind}/${tmdbId}/keywords?api_key=${apiKey}`, env)
    if (!r.ok) return [] // خطای موقت؛ کش نکن
    const d = await r.json()
    const names = (d.keywords || d.results || []).map((k) => (k.name || '').toLowerCase())
    tags = TAG_RULES.filter(([, re]) => names.some((n) => re.test(n))).map(([t]) => t)
  }
  await db
    .prepare("INSERT OR REPLACE INTO cinema_news_cache (key, data, fetchedAt) VALUES (?, ?, datetime('now'))")
    .bind(key, JSON.stringify(tags))
    .run()
  return tags
}

// امتیاز MUBI (میانگین از ۵ و تعداد رأی) از API عمومی MUBI، با لینک MUBI که Wikidata داده
// (https://mubi.com/films/<id>). null یعنی جواب نیومد (دوباره امتحان می‌شه).
export async function fetchMubiRating(mubiUrl) {
  const id = String(mubiUrl || '').split('/films/')[1]?.split(/[/?#]/)[0]
  if (!id || !/^[\w-]+$/.test(id)) return null
  try {
    const res = await fetch(`https://api.mubi.com/v3/films/${id}`, {
      headers: { Client: 'web', 'Client-Country': 'US', Accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    })
    if (res.status === 404) return { rating: null, votes: null }
    if (!res.ok) return null
    const d = await res.json()
    const rating = typeof d.average_rating === 'number' && d.average_rating > 0 ? d.average_rating : null
    return { rating, votes: typeof d.number_of_ratings === 'number' ? d.number_of_ratings : null }
  } catch {
    return null
  }
}

// MUBI برای یه فیلم (اگه لینک داره و هنوز امتیاز نداره)؛ تو wikidata.mubiRating/mubiVotes
// ذخیره می‌شه، با mubiCheckedAt تا هر فیلم حداکثر ماهی یه بار پرسیده بشه.
export async function resolveMubiRating(db, film) {
  let wd = film.wikidata
  if (typeof wd === 'string') {
    try { wd = JSON.parse(wd) } catch { wd = null }
  }
  if (!wd?.links?.mubi) return null
  if (wd.mubiRating != null) return { rating: wd.mubiRating, votes: wd.mubiVotes ?? null }
  if (wd.mubiCheckedAt && Date.now() - Date.parse(wd.mubiCheckedAt) < 30 * 86400000) return { rating: null, votes: null }
  const r = await fetchMubiRating(wd.links.mubi)
  if (!r) return { rating: null, votes: null }
  await db
    .prepare("UPDATE films SET wikidata = json_set(wikidata, '$.mubiRating', ?, '$.mubiVotes', ?, '$.mubiCheckedAt', ?) WHERE id = ? AND wikidata IS NOT NULL")
    .bind(r.rating, r.votes, new Date().toISOString(), film.id)
    .run()
  // fetched: تازه از MUBI گرفته و ذخیره شد (برای پاک کردن کش لیست فیلم‌ها)
  return { ...r, fetched: true }
}

// Tomatometer از خود صفحه‌ی Rotten Tomatoes (وقتی OMDb نداره، مثل خیلی از فیلم‌های
// غیرآمریکایی). عدد تو JSON صفحه‌ست: "criticsScore":{...,"scorePercent":"74%",...}.
// '' یعنی صفحه هست ولی نقدی نداره؛ null یعنی جواب نیومد.
export async function fetchRtScore(rtUrl) {
  if (!/^https:\/\/www\.rottentomatoes\.com\/m\/[\w-]+$/.test(String(rtUrl || ''))) return null
  try {
    const res = await fetch(rtUrl, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; CinefilmArchive/1.0)' }, signal: AbortSignal.timeout(10000) })
    if (res.status === 404) return ''
    if (!res.ok) return null
    const html = await res.text()
    const m = /"criticsScore":\{[^}]*?"scorePercent":"(\d{1,3}%)"/.exec(html)
    return m ? m[1] : ''
  } catch {
    return null
  }
}

// Tomatometer از صفحه‌ی RT برای یه فیلم بی‌امتیاز که لینک RT (از Wikidata) داره.
// هر فیلم حداکثر ماهی یه بار (کلید rtpage:<id>). خروجی: درصد، یا null
export async function resolveRtScore(db, film) {
  if (film.rottenTomatoes) return film.rottenTomatoes
  let wd = film.wikidata
  if (typeof wd === 'string') {
    try { wd = JSON.parse(wd) } catch { wd = null }
  }
  const url = wd?.links?.rottenTomatoes
  if (!url) return null
  const key = `rtpage:${film.id}`
  const mark = await db.prepare('SELECT fetchedAt FROM cinema_news_cache WHERE key = ?').bind(key).first().catch(() => null)
  if (mark && Date.now() - Date.parse(mark.fetchedAt.replace(' ', 'T') + 'Z') < 30 * 86400000) return null
  const score = await fetchRtScore(url)
  if (score === null) return null
  if (score) await db.prepare("UPDATE films SET rottenTomatoes = ? WHERE id = ? AND (rottenTomatoes IS NULL OR rottenTomatoes = '')").bind(score, film.id).run()
  await db.prepare("INSERT OR REPLACE INTO cinema_news_cache (key, data, fetchedAt) VALUES (?, ?, datetime('now'))").bind(key, score || '').run()
  return score || null
}

// امتیاز Rotten Tomatoes و Metascore از OMDb برای یه فیلم؛ فقط فیلدهای خالی پر می‌شن.
// بعد از هر تلاش کلید scores:<id> علامت می‌خوره تا تا ۳۰ روز دوباره پرسیده نشه.
// خروجی: { rottenTomatoes, metascore, updated, quotaExceeded }
export async function resolveOmdbScores(db, env, film) {
  const current = { rottenTomatoes: film.rottenTomatoes || null, metascore: film.metascore ?? null }
  if (!env.OMDB_API_KEY || !/^tt\d+$/.test(film.imdbId || '')) return { ...current, updated: false }
  const res = await fetch(`https://www.omdbapi.com/?apikey=${env.OMDB_API_KEY}&i=${film.imdbId}`, { signal: AbortSignal.timeout(8000) })
  try {
    const today = new Date().toISOString().slice(0, 10)
    await db
      .prepare("INSERT INTO api_usage_daily (date, service, count) VALUES (?, 'omdb', 1) ON CONFLICT(date, service) DO UPDATE SET count = count + 1")
      .bind(today)
      .run()
  } catch {}
  if (!res.ok) return { ...current, updated: false, quotaExceeded: res.status === 401 }
  const data = await res.json()
  // سهمیه‌ی روزانه تموم شده: علامت نمی‌زنیم تا فردا دوباره امتحان بشه
  if (data.Response === 'False' && /limit/i.test(data.Error || '')) return { ...current, updated: false, quotaExceeded: true }
  const rt = Array.isArray(data.Ratings) ? data.Ratings.find((r) => r.Source === 'Rotten Tomatoes')?.Value || null : null
  const ms = data.Metascore && data.Metascore !== 'N/A' ? parseInt(data.Metascore, 10) : null
  const next = {
    rottenTomatoes: current.rottenTomatoes || rt,
    metascore: current.metascore ?? (Number.isNaN(ms) ? null : ms),
  }
  const updated = next.rottenTomatoes !== current.rottenTomatoes || next.metascore !== current.metascore
  if (updated) {
    await db.prepare('UPDATE films SET rottenTomatoes = ?, metascore = ? WHERE id = ?').bind(next.rottenTomatoes, next.metascore, film.id).run()
  }
  await db
    .prepare("INSERT OR REPLACE INTO cinema_news_cache (key, data, fetchedAt) VALUES (?, '1', datetime('now'))")
    .bind(`scores:${film.id}`)
    .run()
  return { ...next, updated }
}

// پر کردن تدریجی امتیازها برای همه‌ی فیلم‌ها (cron). سهمیه‌ی رایگان OMDb روزی ۱۰۰۰ تاست؛
// این job روزانه حداکثر تا DAILY_BUDGET (شمارش کل مصرف OMDb همون روز) جلو می‌ره تا
// برای افزودن فیلم و بقیه‌ی سایت جا بمونه.
export async function backfillOmdbScores(db, env, limit = 30) {
  if (!env.OMDB_API_KEY) return { skipped: 'no key' }
  const DAILY_BUDGET = 700
  const today = new Date().toISOString().slice(0, 10)
  const used = await db.prepare("SELECT count FROM api_usage_daily WHERE date = ? AND service = 'omdb'").bind(today).first().catch(() => null)
  const room = DAILY_BUDGET - (used?.count || 0)
  if (room <= 0) return { skipped: 'daily budget' }
  const { rows, scanned, wrapped } = await findPendingByCursor(db, {
    job: 'scores',
    columns: 'id, imdbId, rottenTomatoes, metascore, wikidata',
    where: "imdbId LIKE 'tt%' AND (rottenTomatoes IS NULL OR rottenTomatoes = '' OR metascore IS NULL)",
    marker: 'scores:',
    limit: Math.min(limit, room),
  })
  let updated = 0
  for (const film of rows) {
    const r = await resolveOmdbScores(db, env, film).catch(() => null)
    if (r?.quotaExceeded) return { tried: rows.length, updated, scanned, wrapped, skipped: 'omdb quota' }
    if (r?.updated) updated++
    // OMDb امتیاز RT نداشت: از صفحه‌ی خود Rotten Tomatoes
    if (r && !r.rottenTomatoes && (await resolveRtScore(db, film).catch(() => null))) updated++
  }
  return { tried: rows.length, updated, scanned, wrapped }
}

// پر کردن تدریجی جزئیات TMDB (زبان، تاریخ اکران، شرکت‌های سازنده، بودجه، شعار، ...)
// برای فیلم‌هایی که هیچ‌وقت نگرفتن (تاریخ اکران یا شرکت‌های سازنده خالی). فقط فیلدهای خالی پر می‌شن
// (applyTmdbExtras) و نسخه‌ی دیگرِ همون فیلم هم هم‌گام می‌شه. هر فیلم یه بار (tmdbx:<id>).
export async function backfillTmdbExtras(db, env, limit = 10) {
  if (!env.TMDB_API_KEY) return { skipped: 'no key' }
  const { rows, scanned, wrapped } = await findPendingByCursor(db, {
    job: 'extras',
    columns: 'id',
    where: "imdbId LIKE 'tt%' AND (releaseDate IS NULL OR releaseDate = '' OR productionCompanies IS NULL OR productionCompanies IN ('', '[]'))",
    marker: 'tmdbx:',
    limit,
  })
  let filled = 0
  for (const { id } of rows) {
    try {
      const row = await db.prepare('SELECT * FROM films WHERE id = ?').bind(id).first()
      if (!row) continue
      const film = parseFilmRow(row)
      const { extras } = await fetchTmdbExtras(film.imdbId, film.itemType, env)
      if (extras) {
        const before = JSON.stringify(film)
        applyTmdbExtras(film, extras)
        if (JSON.stringify(film) !== before) {
          await updateFilm(db, film)
          await syncSharedMetadataToSibling(db, film).catch(() => {})
          filled++
        }
      }
      await db.prepare("INSERT OR REPLACE INTO cinema_news_cache (key, data, fetchedAt) VALUES (?, '1', datetime('now'))").bind(`tmdbx:${id}`).run()
    } catch {}
  }
  return { tried: rows.length, filled, scanned, wrapped }
}

export async function backfillFilmTags(db, env, limit = 20) {
  if (!env.TMDB_API_KEY) return { skipped: 'no key' }
  const { rows: results, scanned, wrapped } = await findPendingByCursor(db, {
    job: 'tags',
    columns: 'id, title, year, imdbId, itemType',
    marker: 'tags:',
    limit,
  })
  let tagged = 0
  for (const row of results) {
    const t = await fetchFilmTags(db, env, row).catch(() => [])
    if (t.length) tagged++
  }
  return { tried: results.length, tagged, scanned, wrapped }
}

// فیلم‌های مرتبط (ادامه/قبلی/ریمیک/اقتباس از فیلم) + فرمت اکران (IMAX/70mm/…)
// از Wikidata بر اساس imdbId. کش ۱۸۰ روزه (کلید wdrel:<id>).
export async function fetchFilmRelations(db, film, env) {
  const empty = { related: [], formats: [] }
  if (!film.imdbId) return empty
  const key = `wdrel:${film.id}`
  const cached = await db.prepare('SELECT data, fetchedAt FROM cinema_news_cache WHERE key = ?').bind(key).first()
  // پارودی‌های بزرگسال (مثل «American Hustle XXX») تو Wikidata «اقتباس» ثبت شدن — حذفشون کن
  const ADULT = /\bxxx\b|porn|\bparody\b|erotic/i
  const clean = (o) => ({ ...o, related: (o.related || []).filter((r) => !ADULT.test(r.title || '')) })
  if (cached && Date.now() - Date.parse(cached.fetchedAt.replace(' ', 'T') + 'Z') < 180 * 86400000) {
    try {
      const parsed = JSON.parse(cached.data)
      // کش‌های قدیمی امتیاز نداشتن — دوباره بگیر
      const lacksRatings = (parsed.related || []).some((r) => r.imdbId && r.rating === undefined)
      if (!lacksRatings) return clean(parsed)
    } catch {}
  }
  const imdb = String(film.imdbId).replace(/[^a-z0-9]/gi, '')
  const sparql = `SELECT ?kind ?other ?otherLabel ?otherImdb ?otherYear ?fmtLabel WHERE {
    ?film wdt:P345 "${imdb}".
    {
      { ?film wdt:P155 ?other. BIND("prequel" AS ?kind) } UNION
      { ?film wdt:P156 ?other. BIND("sequel" AS ?kind) } UNION
      { ?film wdt:P144 ?other. ?other wdt:P31/wdt:P279* wd:Q11424. BIND("based on" AS ?kind) } UNION
      { ?other wdt:P144 ?film. ?other wdt:P31/wdt:P279* wd:Q11424. BIND("remake / adaptation" AS ?kind) } UNION
      { ?film wdt:P4969 ?other. BIND("remake / adaptation" AS ?kind) }
      OPTIONAL { ?other wdt:P345 ?otherImdb. }
      OPTIONAL { ?other wdt:P577 ?date. BIND(YEAR(?date) AS ?otherYear) }
    } UNION {
      ?film wdt:P437 ?fmt. BIND("format" AS ?kind)
    }
    SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
  } LIMIT 60`
  const headers = {
    'User-Agent': 'CinefilmArchive/1.0 (https://github.com/maz1maz/movies-archive; personal, single-user film archive app)',
    accept: 'application/sparql-results+json',
  }
  let res = await fetch(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(sparql)}`, { headers })
  if (!res.ok) return empty // موقت؛ کش نکن
  const data = await res.json()
  const related = new Map()
  const formats = new Set()
  for (const b of data?.results?.bindings || []) {
    const kind = b.kind?.value
    if (kind === 'format') {
      const f = (b.fmtLabel?.value || '').toLowerCase()
      if (/imax/.test(f)) formats.add('IMAX')
      else if (/70 ?mm/.test(f)) formats.add('70mm')
      else if (/35 ?mm/.test(f)) formats.add('35mm')
      else if (/16 ?mm/.test(f)) formats.add('16mm')
      else if (/3d/.test(f)) formats.add('3D')
      continue
    }
    const label = b.otherLabel?.value
    if (!label || /^Q\d+$/.test(label) || ADULT.test(label)) continue
    const id = b.other?.value
    const prev = related.get(id)
    related.set(id, {
      kind: prev?.kind || kind,
      title: label,
      year: prev?.year || (b.otherYear?.value ? Number(b.otherYear.value) : null),
      imdbId: prev?.imdbId || b.otherImdb?.value || null,
    })
  }
  const relatedList = [...related.values()].slice(0, 20)
  // امتیاز TMDB برای هر فیلم مرتبط (کلاینت فقط خوش‌امتیازها یا موجودها رو نشون می‌ده)
  if (env?.TMDB_API_KEY) {
    await Promise.all(
      relatedList.slice(0, 12).map(async (r) => {
        r.rating = null
        r.votes = 0
        if (!r.imdbId) return
        try {
          const fr = await tmdbFetch(`https://api.themoviedb.org/3/find/${r.imdbId}?api_key=${env.TMDB_API_KEY}&external_source=imdb_id`, env)
          if (!fr.ok) return
          const fd = await fr.json()
          const m = fd.movie_results?.[0] || fd.tv_results?.[0]
          if (m) {
            r.rating = m.vote_average ? Math.round(m.vote_average * 10) / 10 : null
            r.votes = m.vote_count || 0
          }
        } catch {}
      })
    )
  }
  const out = { related: relatedList, formats: [...formats] }
  await db
    .prepare("INSERT OR REPLACE INTO cinema_news_cache (key, data, fetchedAt) VALUES (?, ?, datetime('now'))")
    .bind(key, JSON.stringify(out))
    .run()
  return out
}

// پوسترهایی که لینکشون مرده (۴۰۴) — بیشترشون لینک IMDb/media-amazon هستن که
// IMDb پاکشون کرده. برای هر کدوم پوستر TMDB رو با imdbId پیدا و جایگزین می‌کنه.
export async function repairDeadPosters(db, env, limit = 15) {
  if (!env.TMDB_API_KEY) return { skipped: 'no key' }
  // قبلاً همیشه همون ۱۵ پوستر اول (LIMIT بدون ترتیب/مکان‌نما) چک می‌شد؛ اگه سالم بودن
  // هیچ‌وقت به بقیه نمی‌رسید. حالا با مکان‌نما کل پوسترهای Amazon دور به دور چک می‌شن.
  const { rows: results, scanned, wrapped } = await findPendingByCursor(db, {
    job: 'posters',
    columns: 'id, poster, imdbId, itemType',
    where: "poster LIKE 'https://m.media-amazon.com/%' AND imdbId IS NOT NULL",
    marker: null,
    limit,
  })
  let repaired = 0
  for (const film of results || []) {
    try {
      const res = await fetch(film.poster, {
        method: 'HEAD',
        headers: { 'User-Agent': 'CinefilmArchive/1.0 (personal film archive app; poster repair)' },
        signal: AbortSignal.timeout(8000),
      })
      if (res.ok) continue
      const mediaType = film.itemType === 'series' ? 'tv' : 'movie'
      const findRes = await tmdbFetch(`https://api.themoviedb.org/3/find/${film.imdbId}?api_key=${env.TMDB_API_KEY}&external_source=imdb_id`, env)
      if (!findRes.ok) continue
      const findData = await findRes.json()
      const path = findData?.[`${mediaType}_results`]?.[0]?.poster_path
      if (!path) continue
      await db.prepare('UPDATE films SET poster = ? WHERE id = ?').bind(`https://image.tmdb.org/t/p/w500${path}`, film.id).run()
      repaired++
    } catch {}
  }
  return { tried: (results || []).length, repaired, scanned, wrapped }
}
