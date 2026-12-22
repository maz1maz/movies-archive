// نتیجه‌ها فقط برای همین صفحه و با کل فیلترها و شماره صفحه نگهداری می‌شوند.
export function createSearchCache(now = Date.now) {
  const entries = new Map()
  let generation = 0
  return {
    get generation() { return generation },
    get(key) {
      const entry = entries.get(key)
      if (!entry || entry.expires <= now()) {
        entries.delete(key)
        return null
      }
      return entry
    },
    put(key, rows, total, version) {
      if (generation !== version) return
      entries.delete(key)
      if (entries.size >= 8) entries.delete(entries.keys().next().value)
      entries.set(key, { rows, total, expires: now() + 15000 })
    },
    clear() {
      generation++
      entries.clear()
    },
  }
}
