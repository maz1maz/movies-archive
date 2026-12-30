import { parseDriveNumbers, driveSortValue } from '../../src/utils/driveDisplay.js'
import { findDuplicates } from './duplicates.js'
import { trashFilm } from './filmTrash.js'

// همه‌ی درایوهای چند کارت، بدون تکرار و به ترتیب شماره: «Drive 8, Drive 12»
// «A Love Story» و «Love Story» (هر دو ۱۹۷۰) عنوان یکسان حساب می‌شن ولی دو فیلمن
const linksConflict = (films) => new Set(films.map((f) => f.imdbId).filter(Boolean)).size > 1

export const mergedDrives = (films) =>
  [...new Set(films.flatMap((f) => parseDriveNumbers(f.driveNumber)))]
    .sort((a, b) => driveSortValue(a) - driveSortValue(b))
    .map((d) => `Drive ${d}`)
    .join(', ')

const FLAGS = ['watched', 'watchlisted', 'criterion', 'cultClassic', 'trailerWatched', 'experimental']
// اینا مال خود کارتن و از کارت دیگه پر نمی‌شن
const OWN = ['id', 'title', 'driveNumber', 'createdAt', 'updatedAt', 'closet', 'row', 'shelf', ...FLAGS]
const isEmpty = (v) => v === null || v === undefined || v === '' || v === '[]'

// فقط فیلدهایی که باید روی کارت ماندگار عوض بشن. جای خالی از کارت دیگه پر می‌شه و
// هیچ مقدار موجودی از بین نمی‌ره.
export function mergedFields(keep, others) {
  const set = { driveNumber: mergedDrives([keep, ...others]) || null }
  for (const name of FLAGS) if (name in keep && !keep[name] && others.some((f) => f[name])) set[name] = 1
  if (!keep.myRating) {
    const rated = others.find((f) => f.myRating)
    if (rated) set.myRating = rated.myRating
  }
  const notes = [...new Set([keep, ...others].map((f) => (f.myNotes || '').trim()).filter(Boolean))]
  if (notes.length > 1) set.myNotes = notes.join('\n')
  const reviews = [keep, ...others].flatMap((f) => {
    try { return JSON.parse(f.reviews || '[]') } catch { return [] }
  })
  const unique = [...new Map(reviews.map((r) => [JSON.stringify(r), r])).values()]
  if (unique.length && JSON.stringify(unique) !== keep.reviews) set.reviews = JSON.stringify(unique)
  for (const name of Object.keys(keep)) {
    if (OWN.includes(name) || name in set || !isEmpty(keep[name])) continue
    const from = others.find((f) => !isEmpty(f[name]))
    if (from) set[name] = from[name]
  }
  if (set.driveNumber === keep.driveNumber) delete set.driveNumber
  return set
}

// اول کارت ماندگار کامل می‌شه، بعد بقیه به سطل می‌رن؛ اگه وسط کار قطع بشه چیزی گم نمی‌شه
export async function mergeCopies(db, keepId, removeIds, username) {
  const ids = [...new Set(removeIds)].filter((id) => id !== keepId)
  if (!keepId || !ids.length || ids.length > 10) return { status: 400, error: 'Pick one entry to keep and at least one to merge' }
  const { results } = await db.prepare(`SELECT * FROM films WHERE id IN (${[keepId, ...ids].map(() => '?').join(',')})`).bind(keepId, ...ids).all()
  const keep = results.find((f) => f.id === keepId)
  if (!keep || results.length !== ids.length + 1) return { status: 404, error: 'One of these entries no longer exists. Scan again.' }
  if (results.some((f) => f.mediaType !== 'digital' || f.itemType === 'series')) return { status: 400, error: 'Only digital movies can be merged' }
  const groups = findDuplicates(results)
  if (groups.length !== 1 || groups[0].length !== results.length || groups[0][0].matchReason === 'check' || linksConflict(results)) {
    return { status: 409, error: 'These entries do not look like the same film' }
  }
  const others = ids.map((id) => results.find((f) => f.id === id))
  const set = mergedFields(keep, others)
  const names = Object.keys(set)
  if (names.length) {
    // فقط درایو تو تاریخچه میاد؛ یادداشت و نقد متن خصوصی‌ان و نسخه‌ی اصلی‌شون تو سطله
    const changes = { driveNumber: [keep.driveNumber, set.driveNumber ?? keep.driveNumber] }
    await db.batch([
      db.prepare(`UPDATE films SET ${names.map((n) => `"${n}" = ?`).join(', ')}, updatedAt = datetime('now') WHERE id = ?`).bind(...names.map((n) => set[n]), keepId),
      db.prepare("INSERT INTO audit_log (id, filmId, filmTitle, action, changes, changedBy) VALUES (?, ?, ?, 'update', ?, ?)")
        .bind(crypto.randomUUID(), keepId, keep.title, JSON.stringify(changes), username),
    ])
  }
  for (const id of ids) await trashFilm(db, id, username)
  return { status: 200, id: keepId, driveNumber: set.driveNumber ?? keep.driveNumber, removed: ids }
}
