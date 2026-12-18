import { compareTitles } from './shelfOrder.js'

// جای الفبایی پیشنهادی برای یه فیلم فیزیکی جدید: بین فیلم‌های قفسه‌دار،
// قبلی و بعدیِ الفبایی رو پیدا می‌کنه و بخشِ فیلم قبلی (یا اگه نبود، بعدی) رو پیشنهاد می‌ده.
export function suggestShelfSpot(existingFilms, title) {
  if (!title || !Array.isArray(existingFilms)) return null
  const shelved = existingFilms
    .filter((f) => f.mediaType !== 'digital' && f.closet)
    .sort(compareTitles)
  if (!shelved.length) return null
  const idx = shelved.findIndex((f) => compareTitles(f, { title }) > 0)
  const prev = idx === -1 ? shelved[shelved.length - 1] : idx > 0 ? shelved[idx - 1] : null
  const next = idx === -1 ? null : shelved[idx]
  const anchor = prev || next
  const loc = { closet: String(anchor.closet), row: String(anchor.row || ''), shelf: String(anchor.shelf || '') }
  const copiesHere = existingFilms
    .filter((f) => f.mediaType !== 'digital' && String(f.closet) === loc.closet && String(f.row || '') === loc.row && String(f.shelf || '') === loc.shelf)
    .reduce((n, f) => n + Math.max(1, Number(f.copies) || 1), 0)
  // جایگاه پیشنهادی تو بخش: بعد از همه‌ی نسخه‌هایی که تو ترتیب قفسه قبل از این عنوان می‌آن
  const slot =
    existingFilms
      .filter((f) => f.mediaType !== 'digital' && String(f.closet) === loc.closet && String(f.row || '') === loc.row && String(f.shelf || '') === loc.shelf)
      .filter((f) => compareTitles(f, { title }) <= 0)
      .reduce((n, f) => n + Math.max(1, Number(f.copies) || 1), 0) + 1
  // بخش‌های قابل‌قبول: بخشِ قبلی یا بعدیِ الفبایی (روی مرز بین دو بخش هر دو درسته)
  const sections = [prev, next].filter(Boolean).map((f) => `${f.closet}|${f.row || ''}|${f.shelf || ''}`)
  return { ...loc, prev: prev?.title || null, next: next?.title || null, copiesHere, slot, sections }
}

