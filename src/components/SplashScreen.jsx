import { useEffect, useState } from 'react'
import { useAuth } from '../context/AuthContext.jsx'

// عکس شروع در مجموع حدود یک ثانیه؛ قبلاً نزدیک ۵ ثانیه بود و سایت رو کند نشون می‌داد
const HOLD_MS = 650
const FADE_MS = 350
const VIDEO_TIMEOUT_MS = 8000

export default function SplashScreen() {
  // ویدیو فقط وقتی نشون داده می‌شه که قراره صفحه‌ی لاگین بیاد (یعنی مهمونی).
  // اگه از قبل لاگینی، ویدیو رد می‌شه و مستقیم همون توالی قدیمی (عکس splash
  // با hold/fade) شروع می‌شه — دیگه هر رفرش ویدیو نمیاد.
  const { isGuest, loading: authLoading } = useAuth()
  const [phase, setPhase] = useState('checking') // checking -> video|hold -> fading -> gone

  useEffect(() => {
    if (phase !== 'checking' || authLoading) return
    // اپ اندروید: ویدیوی سنگین رو رد کن (تلویزیون ضعیف)
    const inApp = typeof navigator !== 'undefined' && /CinefilmArchiveApp/.test(navigator.userAgent)
    if (!isGuest || inApp) return setPhase('hold')
    // گوشی و «حرکت کمتر»: بدون ویدیو. بقیه فقط بار اول
    if (window.matchMedia('(max-width: 700px), (prefers-reduced-motion: reduce)').matches) return setPhase('gone')
    try {
      if (localStorage.getItem('cinefilm-intro')) return setPhase('gone')
      localStorage.setItem('cinefilm-intro', 'seen')
    } catch {}
    setPhase('video')
  }, [phase, authLoading, isGuest])

  useEffect(() => {
    if (phase !== 'hold') return
    const holdTimer = setTimeout(() => setPhase('fading'), HOLD_MS)
    return () => clearTimeout(holdTimer)
  }, [phase])

  useEffect(() => {
    if (phase !== 'fading') return
    const fadeTimer = setTimeout(() => setPhase('gone'), FADE_MS)
    return () => clearTimeout(fadeTimer)
  }, [phase])

  // اگه ویدیو به هر دلیلی (بلاک شدن autoplay، خطای شبکه، فایل خراب) پخش
  // نشه یا onEnded صدا زده نشه، این تایم‌اوت بعد از چند ثانیه صفحه رو باز
  // می‌کنه تا کاربر برای همیشه پشت یه صفحه‌ی سیاه گیر نکنه.
  useEffect(() => {
    if (phase !== 'video') return
    const timeout = setTimeout(() => setPhase('gone'), VIDEO_TIMEOUT_MS)
    return () => clearTimeout(timeout)
  }, [phase])

  if (phase === 'gone') return null

  // تا وضعیت لاگین معلوم بشه، یه صفحه‌ی ساده‌ی تیره (بدون فلیکر) نشون بده.
  if (phase === 'checking') {
    return <div className="splash-screen" aria-hidden="true" />
  }

  if (phase === 'video') {
    return (
      <div className="splash-screen" onClick={() => setPhase('gone')} style={{ cursor: 'pointer' }}>
        <button type="button" className="foy-btn" style={{ position: 'absolute', bottom: 24, right: 24, zIndex: 2 }}>Skip intro</button>
        <video
          autoPlay
          preload="auto"
          muted
          playsInline
          onEnded={() => setPhase('gone')}
          onError={() => setPhase('gone')}
          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
          className="splash-video"
        >
          <source src="/login-bg.mp4" type="video/mp4" />
        </video>
      </div>
    )
  }

  return (
    <div className={`splash-screen ${phase === 'fading' ? 'splash-fading' : ''}`} aria-hidden="true">
      <img src="/splash-cinefilm-archive.jpg" alt="" className="splash-image" loading="eager" />
    </div>
  )
}
