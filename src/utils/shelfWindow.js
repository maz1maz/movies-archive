// از هر عنوان فقط یک جلد باز می‌شود. ترتیب و شماره‌ی نسخه‌های فیزیکی ثابت می‌ماند.
export function shelfWindow(cases, id) {
  if (id == null) return null
  const center = cases.findIndex(slot => String(slot.f.id) === String(id))
  if (center < 0) return null
  const open = new Set([center])
  const seen = new Set([cases[center].f.id])
  for (const direction of [-1, 1]) {
    let count = 0
    for (let i = center + direction; cases[i] && count < 2; i += direction) {
      if (seen.has(cases[i].f.id)) continue
      seen.add(cases[i].f.id)
      open.add(i)
      count++
    }
  }
  return { center, open }
}
