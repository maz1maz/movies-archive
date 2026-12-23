import { getGenreTops } from '../data/genreTopsData.js'
import { getCraftTops } from '../data/craftTopsData.js'
import { buildOscarData } from '../data/oscarData.js'
import { parseCsv } from './csvImport.js'

export const normalize = value => String(value || '').toLowerCase().normalize('NFKD')
  .replace(/\p{M}/gu, '').replace(/^the\s+/, '').replace(/[^\p{L}\p{N}]/gu, '')
const names = value => (Array.isArray(value) ? value : String(value || '').split(/[,;|]/)).map(x => x.trim()).filter(Boolean)
const key = movie => normalize(movie.title) + ':' + movie.year

export function referenceLists() {
  const winners = []
  for (const [ceremony, data] of Object.entries(buildOscarData())) {
    const winner = data.categories.find(c => c.name === 'Best Picture')?.nominees.find(f => f.winner)
    if (winner && Number(ceremony) >= 2000) winners.push({ title: winner.title, year: Number(ceremony) - 1 })
  }
  const lists = [{ label: 'Best Picture · 2000–2026 ceremonies', group: 'Oscars', movies: winners }]
  for (const [genre, {movies}] of Object.entries(getGenreTops())) {
    lists.push({ label: genre, group: 'Genre picks', movies: movies.map(m => ({ ...m, genre })) })
  }
  for (const [label, {movies}] of Object.entries(getCraftTops())) lists.push({ label, group: 'Craft picks', movies })
  return lists
}

// فهرست شخصی فقط در حافظه‌ی همین صفحه خوانده می‌شود.
export function csvList(text, label) {
  const [headers, ...rows] = parseCsv(text.replace(/^\uFEFF/, ''))
  const cols = (headers || []).map(normalize)
  const idx = (...keys) => cols.findIndex(col => keys.includes(col))
  const title = idx('title', 'name', 'عنوان', 'نام'), year = idx('year', 'سال')
  if (title < 0 || year < 0) throw new Error('CSV needs Title (or Name) and Year columns.')
  const movies = []
  for (const row of rows) {
    if (!row.some(value => value.trim())) continue
    const t = row[title]?.trim(), y = Number(row[year])
    if (!normalize(t) || !Number.isInteger(y) || y < 1870 || y > 2100) throw new Error('Invalid title or year in data row ' + (movies.length + 1))
    movies.push({ title:t, year:y, country:row[idx('country','countries','کشور')], genre:row[idx('genre','genres','ژانر')],
      director:row[idx('director','directors','کارگردان')], imdbId:row[idx('imdbid','const')]?.trim().match(/^tt\d+$/)?.[0] })
  }
  if (!movies.length) throw new Error('No titles in this file.')
  return { label, group: 'Your CSV', movies }
}

export function archiveIndex(films) {
  const byTitle = new Map(), byImdb = new Map(), directors = new Map(), sets = new Map(), countries = new Map()
  const add = (map, value, f) => {
    if (!map.has(value)) map.set(value, [])
    map.get(value).push(f)
  }
  for (const film of films) {
    if (film.itemType === 'series') continue
    for (const t of new Set([normalize(film.title), normalize(film.originalTitle)])) if (t) add(byTitle,t,film)
    if (film.imdbId) add(byImdb,film.imdbId,film)
    for (const name of names(film.director)) directors.set(name, (directors.get(name) || 0) + 1)
    for (const name of names(film.country)) {
      if (!countries.has(name)) countries.set(name,new Set())
      countries.get(name).add(key(film))
    }
    if (film.collectionId && film.collectionName) sets.set(String(film.collectionId), film.collectionName)
  }
  return { byTitle, byImdb, directors: [...directors.keys()].sort((a,b) => directors.get(b) - directors.get(a) || a.localeCompare(b)),
    sets: [...sets].sort((a,b) => a[1].localeCompare(b[1])), countries: [...countries].map(([name, group]) => [name,group.size]).sort((a,b) => a[1]-b[1]) }
}

export function compareList(index, lists) {
  const unique = new Map()
  for (const list of lists) for (const movie of list.movies) {
    const id = movie.imdbId || movie.tmdbId || key(movie)
    if (!unique.has(id)) unique.set(id,{...movie, id, sources:new Set(), genres:new Set(), countries:new Set()})
    const entry = unique.get(id)
    entry.sources.add(list.group + ' · ' + list.label)
    for (const name of names(movie.genre)) entry.genres.add(name)
    for (const name of names(movie.country)) entry.countries.add(name)
    if (!entry.director && movie.director) entry.director = movie.director
  }
  return [...unique.values()].map(movie => {
    const candidates = [...new Set([movie.title,movie.originalTitle].flatMap(t => index.byTitle.get(normalize(t)) || []))]
    const hits = new Set(index.byImdb.get(movie.imdbId) || [])
    for (const f of candidates) {
      if (Number(f.year) === Number(movie.year) && !(movie.imdbId && f.imdbId && movie.imdbId !== f.imdbId)) hits.add(f)
    }
    const owned = [...hits]
    const physical = owned.find(f => f.mediaType !== 'digital')
    const digital = owned.find(f => f.mediaType === 'digital')
    const possible = !owned.length && candidates.find(f => (!f.year || Math.abs(f.year - movie.year) === 1) && !(movie.imdbId && f.imdbId && movie.imdbId !== f.imdbId))
    return { ...movie, physical, digital, film:physical || digital, watched:owned.some(f=>f.watched), possible }
  })
}

export function coverage(rows) {
  const count = prop => rows.filter(r => r[prop]).length
  const owned = count('film'), review = count('possible')
  return { total:rows.length, owned, physical:count('physical'), digital:count('digital'), watched:count('watched'),
    review, missing:rows.length-owned-review, percent:rows.length ? Math.round(owned*100/rows.length) : null }
}

export function gapGroups(rows, dimension) {
  const groups = new Map()
  for (const r of rows) {
    const keys = dimension === 'decade' ? [Math.floor(r.year / 10)*10 + 's'] : r[dimension]
    for (const k of keys) {
      if (!groups.has(k)) groups.set(k,[])
      groups.get(k).push(r)
    }
  }
  return [...groups].map(([label,items])=>({label,items, ...coverage(items)}))
    .sort((a,b)=>a.percent-b.percent || b.missing-a.missing)
}
