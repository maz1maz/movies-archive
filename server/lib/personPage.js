import { tmdbFetch } from './tmdb.js'

// پیدا کردن صفحه‌ی درستِ یک هنرمند. قبلاً فقط عنوان دقیق ویکی‌پدیا امتحان می‌شد:
// «Benicio Del Toro» (تغییر مسیر) و «Sam Reid» (صفحه‌ی ابهام‌زدایی) هر دو بی‌نتیجه بودن
// و زندگی‌نامه و جوایز نمی‌اومد. حالا اول شناسه‌ی خود شخص از TMDB گرفته می‌شه.
const HEADERS = { headers: { 'User-Agent': 'CinefilioArchive/1.0 (personal film archive app)' } }
const WIKI = 'https://en.wikipedia.org/w/api.php?format=json&action=query'
const DATA = 'https://www.wikidata.org/w/api.php?format=json'
const FILM_WORK = /\bact(or|ress|ing|s|ed)\b|film|direct|cinema|televis|writer|comedi|sing|music|produc|model|danc/i

const norm = (t) => (t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

export const isBadBio = (bio) => !bio || /\b(may|can|could) (also )?refer to\b/i.test(bio.slice(0, 200))

async function getJson(res) {
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.json()
}
const wiki = async (url) => {
  const data = await getJson(await fetch(url, HEADERS))
  if (data.error) throw new Error(data.error.code || 'wiki error')
  return data
}

async function tmdbPerson(env, name, extra = 'external_ids') {
  if (!env?.TMDB_API_KEY) return null
  const key = `api_key=${env.TMDB_API_KEY}`
  const found = await getJson(await tmdbFetch(`https://api.themoviedb.org/3/search/person?${key}&query=${encodeURIComponent(name)}`, env))
  const hit = (found.results || []).find((p) => norm(p.name) === norm(name))
  if (!hit) return null
  return getJson(await tmdbFetch(`https://api.themoviedb.org/3/person/${hit.id}?${key}&append_to_response=${extra}`, env))
}

async function pageByTitle(title) {
  const data = await wiki(
    `${WIKI}&redirects=1&prop=pageimages%7Cextracts%7Cpageprops&piprop=thumbnail&pithumbsize=200&exintro=1&explaintext=1&exsentences=3&titles=${encodeURIComponent(title)}`
  )
  const page = Object.values(data.query?.pages || {})[0]
  if (!page || page.missing !== undefined || page.pageprops?.disambiguation !== undefined) return null
  const bio = (page.extract || '').trim()
  return { qid: page.pageprops?.wikibase_item || null, bio: isBadBio(bio) ? null : bio, photo: page.thumbnail?.source || null }
}

// {qid, bio, photo, birthDate, deathDate, imdbId}. اگه سرویسی جواب نده خطا می‌ده، تا
// نتیجه‌ی ناقص به جای «چیزی پیدا نشد» ذخیره نشه.
export async function findPerson(env, name) {
  const person = await tmdbPerson(env, name)
  const imdbId = person?.external_ids?.imdb_id || null
  let qid = person?.external_ids?.wikidata_id || null
  if (!qid && imdbId) {
    const hit = await wiki(`${DATA}&action=query&list=search&srlimit=1&srsearch=${encodeURIComponent(`haswbstatement:P345=${imdbId}`)}`)
    qid = hit.query?.search?.[0]?.title || null
  }
  let page = null
  if (qid) {
    const links = await wiki(`${DATA}&action=wbgetentities&ids=${qid}&props=sitelinks&sitefilter=enwiki`)
    const title = links.entities?.[qid]?.sitelinks?.enwiki?.title
    if (title) page = await pageByTitle(title)
  } else {
    // شخص شناسه نداره: صفحه‌ی هم‌اسم فقط وقتی قبوله که اهل سینما یا هنر باشه
    const same = await pageByTitle(name)
    if (same?.bio && FILM_WORK.test(same.bio)) page = same
  }
  const tmdbBio = (person?.biography || '').trim()
  return {
    qid: qid || page?.qid || null,
    bio: page?.bio || tmdbBio.split(/(?<=[.!?])\s+(?=[A-Z])/).slice(0, 3).join(' ') || null,
    photo: page?.photo || (person?.profile_path ? `https://image.tmdb.org/t/p/w185${person.profile_path}` : null),
    birthDate: person?.birthday || null,
    deathDate: person?.deathday || null,
    imdbId,
  }
}

// پوستر فیلم‌هایی که جایزه بابتشون بوده، از فیلم‌شناسی خود شخص (نه جست‌وجوی اسم، که
// هم‌نام می‌آورد). poster: null یعنی گشتیم و نبود؛ بدون این فیلد یعنی هنوز نگشتیم.
export const needsPosters = (awards) => awards.some((a) => a.forWork && a.poster === undefined)
export async function addAwardPosters(env, name, awards) {
  if (!env?.TMDB_API_KEY || !needsPosters(awards)) return awards
  const person = await tmdbPerson(env, name, 'combined_credits')
  const credits = [...(person?.combined_credits?.cast || []), ...(person?.combined_credits?.crew || [])]
    .filter((c) => c.poster_path)
    .map((c) => ({
      names: [c.title, c.name, c.original_title, c.original_name].map(norm).filter(Boolean),
      year: Number((c.release_date || c.first_air_date || '').slice(0, 4)) || null,
      poster: `https://image.tmdb.org/t/p/w300${c.poster_path}`,
    }))
  return awards.map((a) => {
    if (!a.forWork) return a
    const work = norm(a.forWork)
    const same = credits.filter((c) => c.names.includes(work))
    // «Che» در TMDB دو قسمت جداست
    const pool = same.length ? same : credits.filter((c) => c.names.some((n) => n.startsWith(`${work} part `)))
    // بین چند فیلم هم‌نام، نزدیک‌ترین به سال جایزه
    const gap = (c) => (a.year && c.year ? Math.abs(a.year - c.year) : 99)
    return { ...a, poster: pool.sort((x, y) => gap(x) - gap(y))[0]?.poster || null }
  })
}

// «نتیجه‌ای نبود» یک هفته یادداشت می‌شه تا هر بار باز کردن پنجره دوباره نگرده
export async function searchedRecently(db, key) {
  const row = await db.prepare("SELECT 1 FROM cinema_news_cache WHERE key = ? AND fetchedAt > datetime('now', '-7 days')").bind(key).first()
  return Boolean(row)
}
export const markSearched = (db, key) =>
  db.prepare("INSERT OR REPLACE INTO cinema_news_cache (key, data, fetchedAt) VALUES (?, '1', datetime('now'))").bind(key).run()
