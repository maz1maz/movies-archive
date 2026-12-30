import { normalizeTitle } from '../helpers.js'
import { groupCopies } from '../../src/utils/homeSearch.js'

const isDigital = (f) => f.mediaType === 'digital'
const isSeries = (f) => f.itemType === 'series'
const place = (f) => JSON.stringify(isDigital(f) ? [f.driveNumber || ''] : [f.closet || '', f.row || '', f.shelf || ''])

// ثبت‌های تکراریِ یک رسانه. قبلاً فقط عنوان+سال ملاک بود و فیلمی که با دو اسم
// (La Bete Humaine / The Human Beast) ثبت شده بود پیدا نمی‌شد؛ حالا imdbId یکسان هم ملاکه.
// روی هر ردیف matchReason می‌ذاریم:
//   title = عنوان و سال یکی، imdb = لینک یکی ولی اسم متفاوت،
//   check = لینک یکی ولی سال یا شماره فرق داره (شاید لینک یکی‌شون غلط باشه، نه تکراری)
export function findDuplicates(films) {
  const parent = new Map(films.map((f) => [f, f]))
  const root = (f) => {
    while (parent.get(f) !== f) f = parent.get(f)
    return f
  }
  const firstByKey = new Map()
  const titleKey = (f) => `${normalizeTitle(f.title)}|${f.year || ''}`
  for (const f of films) {
    const kind = `${isDigital(f)}|${isSeries(f)}`
    for (const key of [`t|${kind}|${titleKey(f)}`, f.imdbId && `i|${kind}|${f.imdbId}`]) {
      if (!key) continue
      if (firstByKey.has(key)) parent.set(root(f), root(firstByKey.get(key)))
      else firstByKey.set(key, f)
    }
  }
  const groups = new Map()
  for (const f of films) {
    const r = root(f)
    if (!groups.has(r)) groups.set(r, [])
    groups.get(r).push(f)
  }
  const samePlace = (g) => g.every((f) => place(f) === place(g[0]))
  const order = { title: 0, imdb: 0, check: 2 }
  return [...groups.values()]
    .filter((g) => g.length > 1)
    .map((g) => {
      const sameTitle = g.every((f) => titleKey(f) === titleKey(g[0]))
      const matchReason = sameTitle ? 'title' : groupCopies(g).length === 1 ? 'imdb' : 'check'
      return g.map((f) => ({ ...f, matchReason, samePlace: samePlace(g) }))
    })
    // هم‌جاها اول: احتمال ثبت تکراری توشون بیشتره؛ مشکوک به لینک غلط آخر
    .sort((a, b) => {
      const rank = (g) => order[g[0].matchReason] + (g[0].samePlace ? 0 : 1)
      return rank(a) - rank(b) || String(a[0].title).localeCompare(String(b[0].title))
    })
}
