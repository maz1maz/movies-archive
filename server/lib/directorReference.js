import { tmdbFetch } from './tmdb.js'

const clean = s => String(s || '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

export function directedMovies(credits, today) {
  const films = new Map()
  for (const c of credits || []) {
    if (c.job !== 'Director' || !c.title || !c.id || !/^\d{4}-\d\d-\d\d$/.test(c.release_date) || c.release_date > today) continue
    films.set(c.id, {
      tmdbId: c.id, title: c.title, originalTitle: c.original_title, releaseDate: c.release_date,
      year: Number(c.release_date.slice(0,4)), country: c.origin_country || [],
      poster: c.poster_path ? 'https://image.tmdb.org/t/p/w185' + c.poster_path : null,
    })
  }
  return [...films.values()].sort((a,b) => a.releaseDate.localeCompare(b.releaseDate))
}

export async function directorReference(db, env, name, personId) {
  const key = 'directed:v1:' + clean(name) + ':' + (personId || '')
  const cached = await db.prepare('SELECT data, fetchedAt FROM cinema_news_cache WHERE key = ?').bind(key).first()
  if (cached && Date.now() - Date.parse(cached.fetchedAt.replace(' ', 'T') + 'Z') < 86400000) return JSON.parse(cached.data)
  if (!env.TMDB_API_KEY) throw new Error('TMDB unavailable')
  async function request(path, params) {
    const query = new URLSearchParams({ ...params, api_key: env.TMDB_API_KEY })
    const res = await tmdbFetch('https://api.themoviedb.org/3/' + path + '?' + query, env)
    if (!res.ok) throw new Error('TMDB unavailable')
    return res.json()
  }
  const people = (await request('search/person', { query: name })).results || []
  const matches = people.filter(p => [p.name,p.original_name].some(n => clean(n) === clean(name)))
  // در تشابه اسمی، انتخاب شخص را به کاربر واگذار می‌کنیم.
  const choices = (matches.length ? matches : people.slice(0,5)).map(p => ({
    id: p.id, name: p.name, known: (p.known_for || []).map(f => f.title || f.name).join(', ')
  }))
  const person = personId ? choices.find(p => String(p.id) === personId) : matches.length === 1 ? choices[0] : null
  if (!person) return { choices }
  const payload = await request('person/' + person.id + '/movie_credits', {})
  const movies = directedMovies(payload.crew, new Date().toISOString().slice(0,10))
  const data = { movies, person }
  if (movies.length) await db.prepare("INSERT OR REPLACE INTO cinema_news_cache (key,data,fetchedAt) VALUES (?,?,datetime('now'))")
    .bind(key, JSON.stringify(data)).run().catch(() => {})
  return data
}
