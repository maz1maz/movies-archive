// شمارش‌های صفحه‌ی خانه و صفحه‌ی ورود. قبلاً فقط یک بار موقع باز شدن گرفته می‌شد و
// اگه همون یک بار قطع می‌شد یا گیر می‌کرد، عددها تا رفرش صفحه خالی می‌موندن.
const KEY = 'fa_counts'
const WAITS = [1000, 2000, 4000, 8000, 15000]

export function savedCounts() {
  try { return JSON.parse(localStorage.getItem(KEY)) } catch { return null }
}

export function saveCounts(counts) {
  try { localStorage.setItem(KEY, JSON.stringify(counts)) } catch {}
}

// تا رسیدن جواب دوباره امتحان می‌کنه؛ خروجی = تابع توقف
export function watchCounts(onCounts, { fetcher = (...a) => fetch(...a), waits = WAITS, timeout = 6000 } = {}) {
  let stopped = false
  let timer
  let controller
  const attempt = async (n) => {
    controller = new AbortController()
    const limit = setTimeout(() => controller.abort(), timeout)
    try {
      const r = await fetcher('/api/films/counts', { signal: controller.signal })
      const data = r.ok ? await r.json() : null
      if (!Number.isFinite(data?.physical)) throw new Error('Invalid response')
      if (stopped) return
      saveCounts(data)
      onCounts(data)
    } catch {
      if (!stopped) timer = setTimeout(() => attempt(n + 1), waits[Math.min(n, waits.length - 1)])
    } finally {
      clearTimeout(limit)
    }
  }
  attempt(0)
  return () => {
    stopped = true
    clearTimeout(timer)
    controller?.abort()
  }
}
