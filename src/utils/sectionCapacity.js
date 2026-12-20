// ظرفیت واقعی هر بخش قفسه (نسخه)، طبق کمدهای فیزیکی:
//   C1–C4: S1 ۵۵ · S2 و S3 هر کدام ۳۵ (S2/S3 جلوی S1 هستن)
//   C5–C6: S1 ۵۵ · S2 ۴۵ (S3 نداره)
//   C7–C8: S1 ۴۰ · S2 ۳۰ (S3 نداره)
// همین جدول سمت سرور (server/worker.js) هم هست.
export function sectionNumsFor(closet) {
  const c = Number(closet) || 1
  return c <= 4 ? ['1', '2', '3'] : ['1', '2']
}

export function sectionCapacity(closet, shelf) {
  const c = Number(closet) || 1
  const s = String(shelf)
  if (c <= 4) return s === '1' ? 55 : s === '2' || s === '3' ? 35 : 0
  if (c <= 6) return s === '1' ? 55 : s === '2' ? 45 : 0
  return s === '1' ? 40 : s === '2' ? 30 : 0
}

// فعلاً محدودیت ظرفیت خاموشه (جابه‌جایی/ذخیره بلاک نمی‌شه؛ فقط عدد ظرفیت نشون داده می‌شه).
// برای روشن‌کردن دوباره true کن (و ENFORCE_SECTION_CAPACITY تو server/worker.js).
export const ENFORCE_SECTION_CAPACITY = false

// حروفی که قفسه‌هاشون چیده شده: فیلم فیزیکی این حروف باید حتماً جا داشته باشه
// (سرور هم همین رو چک می‌کنه — SHELVED_LETTERS تو server/worker.js). حرف تازه‌ای که چیده شد اضافه کن.
export const SHELVED_LETTERS = new Set(['#', 'A', 'B', 'C', 'D', 'E', 'L', 'T'])
export function shelfLetterOf(title) {
  const k = String(title || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/^the\s+/, '')
  const ch = k.charAt(0).toUpperCase()
  return ch >= 'A' && ch <= 'Z' ? ch : '#'
}
export const isShelvedLetter = (title) => SHELVED_LETTERS.has(shelfLetterOf(title))
