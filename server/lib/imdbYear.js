// سال فیلم/سریال طبق خود IMDb (ملاک سال در آرشیو).
// OMDb گاهی سال اکران محلی (مثلاً آمریکا) را می‌دهد؛ مثل The Pianist: OMDb → 2003، IMDb → 2002.
// این آدرس همان API پیشنهاد جست‌وجوی IMDb است (بدون کلید): فیلد y = سال عنوان.
export async function imdbYear(imdbId, request = fetch) {
  if (!/^tt\d{5,10}$/.test(String(imdbId || ''))) return null
  try {
    const res = await request(`https://v3.sg.media-imdb.com/suggestion/t/${imdbId}.json`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(5000),
    })
    if (!res.ok) return null
    const data = await res.json()
    const hit = (data.d || []).find((item) => item.id === imdbId)
    const year = Number(hit?.y)
    return Number.isInteger(year) && year > 1870 && year < 2100 ? year : null
  } catch {
    return null
  }
}
