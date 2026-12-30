// منطق جست‌وجوی خانه: یکی کردن نسخه‌های یک فیلم، و پیدا کردن عنوان نزدیک به املای غلط.
// closeTitles و words تو Worker هم استفاده می‌شن (/api/films/similar).

const ROMAN = { ii: '2', iii: '3', iv: '4', vi: '6', vii: '7', viii: '8' }

export function words(s) {
  return String(s || '')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
}

// شماره‌های داخل عنوان (بدون خود سال ساخت)؛ Alienoid 1 و Alienoid 2 حتی با
// لینک IMDb یکسان (اشتباه) نباید یکی بشن
function numbersIn(film) {
  return words(film.title)
    .flatMap((w) => (ROMAN[w] || w).match(/\d+/g) || [])
    .filter((n) => n !== String(film.year))
    .join('') // «3:10» و «310» یکی هستن
}

// هر گروه = یک فیلم: عنوان+سال یکسان، یا imdbId یکسان (عنوان بلوری و دیجیتال ممکنه
// فرق کنه: 100 Meters / 100 metros) با شماره‌ی یکسان و حداکثر یک سال اختلاف
export function groupCopies(films) {
  const groups = []
  const byTitle = new Map()
  const byImdb = new Map()
  for (const f of films) {
    const titleKey = `${(f.title || '').trim().toLowerCase()}|${f.year || ''}`
    const imdbKey = f.imdbId ? `${f.imdbId}|${numbersIn(f)}` : null
    let group = byTitle.get(titleKey)
    if (!group && imdbKey) {
      const same = byImdb.get(imdbKey)
      const y = same?.[0].year
      if (same && (!y || !f.year || Math.abs(y - f.year) <= 1)) group = same
    }
    if (group) group.push(f)
    else groups.push((group = [f]))
    if (!byTitle.has(titleKey)) byTitle.set(titleKey, group)
    if (imdbKey && !byImdb.has(imdbKey)) byImdb.set(imdbKey, group)
  }
  return groups
}

// فاصله‌ی املایی؛ جابه‌جایی دو حرف کنار هم (Godfahter) یک غلط حساب می‌شه
function distance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1
  let older = []
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const row = [i]
    let best = i
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], older[j - 2] + 1)
      if (row[j] < best) best = row[j]
    }
    if (best > max) return max + 1
    older = prev
    prev = row
  }
  return prev[b.length]
}

// فیلم‌هایی که عنوانشون (یا چند کلمه‌ی پشت‌سرهمش) فقط یکی دو حرف با عبارت فرق داره.
// فقط نزدیک‌ترین‌ها برمی‌گردن تا پیشنهادها شلوغ نشن.
export function closeTitles(films, query, limit = 12) {
  const parts = words(query)
  const q = parts.join(' ')
  const max = q.length >= 8 ? 2 : q.length >= 4 ? 1 : 0
  if (!max) return []
  let best = max
  let hits = []
  for (const film of films) {
    let found = null
    for (const title of new Set([film.title, film.originalTitle])) {
      const w = words(title)
      for (let i = 0; i + parts.length <= w.length; i++) {
        const d = distance(q, w.slice(i, i + parts.length).join(' '), best)
        if (d > best) continue
        // کل عنوان بهتر از بخشی از عنوانه
        const extra = w.filter((x) => x !== 'the').length - parts.length
        if (!found || d < found.d || (d === found.d && extra < found.extra)) found = { film, d, extra }
      }
    }
    if (!found) continue
    if (found.d < best) {
      best = found.d
      hits = []
    }
    hits.push(found)
  }
  return hits.sort((a, b) => a.extra - b.extra).slice(0, limit).map((h) => h.film)
}
