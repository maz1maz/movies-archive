// «مهمان» فقط وقتی که خود سرور بگه. قبلاً هر قطعی، کندی یا ۴۲۹ موقع بررسی حساب،
// کاربر واردشده رو به صفحه‌ی ورود می‌انداخت، با این‌که نشستش سالم بود.
const KEY = 'fa_user'
const WAITS = [1500, 3000, 6000, 15000]

// فقط برای نمایش؛ دسترسی واقعی رو سرور با کوکی نشست بررسی می‌کنه
export function savedUser() {
  try {
    const u = JSON.parse(localStorage.getItem(KEY))
    return u && u.id ? u : null
  } catch { return null }
}

export function saveUser(user) {
  try {
    if (user) localStorage.setItem(KEY, JSON.stringify({ id: user.id, username: user.username, role: user.role }))
    else localStorage.removeItem(KEY)
  } catch {}
}

// تا جواب قطعی دوباره می‌پرسه. onFail هر بار که جواب نرسید صدا زده می‌شه. خروجی = تابع توقف
export function watchAuth(onAnswer, onFail, { fetcher = (...a) => fetch(...a), waits = WAITS, timeout = 8000 } = {}) {
  let stopped = false
  let timer
  let controller
  const attempt = async (n) => {
    controller = new AbortController()
    const limit = setTimeout(() => controller.abort(), timeout)
    try {
      const r = await fetcher('/api/auth/me', { signal: controller.signal })
      const data = r.ok ? await r.json() : null
      // stale = خود پایگاه داده جواب نداده؛ «مهمان» بودنش قطعی نیست
      if (!data || !('user' in data) || (data.stale && !data.user)) throw new Error('No answer')
      if (!stopped) onAnswer(data.user || null)
    } catch {
      if (stopped) return
      onFail()
      timer = setTimeout(() => attempt(n + 1), waits[Math.min(n, waits.length - 1)])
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
