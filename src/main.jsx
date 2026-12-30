import React, { useEffect } from 'react'
import ReactDOM from 'react-dom/client'
import Landing from './components/Landing.jsx'
import ErrorBoundary from './ErrorBoundary.jsx'
import { AuthProvider, useAuth } from './context/AuthContext.jsx'
import { ThemeProvider } from './context/ThemeContext.jsx'
import LoginModal from './components/LoginModal.jsx'
import SplashScreen from './components/SplashScreen.jsx'
import { reportClientError } from './utils/reportClientError.js'
import { startTvNav } from './utils/tvNav.js'
import './styles.css'

startTvNav()

window.addEventListener('error', () => reportClientError('script'))
window.addEventListener('unhandledrejection', () => reportClientError('promise'))
// بعد از انتشار نسخه‌ی تازه، تبِ باز فایل‌های نسخه‌ی قبل (مثل صفحه‌ی قفسه‌ها) رو پیدا نمی‌کنه و
// به‌جای خطا یک بار خودش نسخه‌ی تازه رو می‌گیره. سقف ۳۰ ثانیه جلوی حلقه‌ی رفرش رو می‌گیره.
window.addEventListener('vite:preloadError', (event) => {
  try {
    if (Date.now() - Number(sessionStorage.getItem('fa_reloaded') || 0) < 30000) return
    sessionStorage.setItem('fa_reloaded', String(Date.now()))
  } catch { return }
  event.preventDefault()
  window.location.reload()
})
const AdminUsersModal = React.lazy(() => import('./components/AdminUsersModal.jsx'))
const App = React.lazy(() => import('./App.jsx'))

// زمان‌بندی بوت برای عیب‌یابی اپ تلویزیون (لاگ در نوار پایین اپ اندروید دیده میشه)
const bootT0 = performance.now()
export const bootMark = (msg) => console.info('[boot] ' + msg + ' ' + Math.round(performance.now() - bootT0) + 'ms')
bootMark('main start')

if ('caches' in window) {
  caches.keys().then((keys) => {
    keys.forEach((key) => {
      if (key.startsWith('film-archive-app')) {
        caches.delete(key)
      }
    })
  })
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').then((reg) => {
      reg.update().catch(error => console.warn('Service worker update failed', error))
      if (reg.waiting) {
        reg.waiting.postMessage({ type: 'SKIP_WAITING' })
      }
    }).catch(error => console.warn('Service worker registration failed', error))
  })
}

// وقتی سقف روزانه‌ی D1 پر شده، سرور فیلم‌ها رو از آخرین بکاپ برای خواندن می‌ده و هدر
// X-Stale-Data می‌فرسته — یه نوار ثابت بالای صفحه نشون می‌دیم تا کاربر بدونه تغییرات غیرفعاله.
;(() => {
  const nativeFetch = window.fetch.bind(window)
  let shown = false
  window.fetch = async (...args) => {
    const res = await nativeFetch(...args)
    try {
      if (!shown && res.headers.get('X-Stale-Data')) {
        shown = true
        const bar = document.createElement('div')
        bar.textContent = 'Database daily limit reached — showing the saved copy. Changes are disabled until it resets (about 03:30 Tehran).'
        bar.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:99999;background:#b45309;color:#fff;font:600 12.5px system-ui,sans-serif;padding:6px 12px;text-align:center'
        document.body.appendChild(bar)
      }
    } catch {}
    return res
  }
})()

function AdminModalMount() {
  const { adminOpen, setAdminOpen } = useAuth()
  return adminOpen && <React.Suspense fallback={null}><AdminUsersModal open onClose={() => setAdminOpen(false)} /></React.Suspense>
}

// Logged-out visitors land on the marketing page; only signed-in users see
// the actual archive. Auth status resolves before the splash screen fades,
// so there is no flash of the wrong view.
function RootView() {
  const { user, isGuest, loading } = useAuth()
  useEffect(() => {
    if (!loading) bootMark('auth ready')
  }, [loading])
  if (loading) return null
  return isGuest ? <Landing /> : <React.Suspense fallback={null}><App key={`${user?.id}:${user?.role}`} /></React.Suspense>
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary>
      <ThemeProvider>
        <AuthProvider>
          <RootView />
          <LoginModal />
          <AdminModalMount />
          <SplashScreen />
        </AuthProvider>
      </ThemeProvider>
    </ErrorBoundary>
  </React.StrictMode>,
)
