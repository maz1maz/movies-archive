import { useEffect, useRef, useState } from 'react'
import { IconStar, IconPin, IconDisc, IconClapper } from './icons.jsx'
import StarRating from './StarRating.jsx'
import { proxyImg } from '../utils/proxyImg.js'
import { isTvApp } from '../utils/tvNav.js'
import { parseDriveNumbers, driveLabel, driveSortValue } from '../utils/driveDisplay.js'

// پالت رنگی برای کارت‌هایی که پوستر ندارن
const PALETTE = [
  ['#3a2f5b', '#1f1830'],
  ['#5b3a3a', '#301f1f'],
  ['#2f5b4f', '#183026'],
  ['#5b4f2f', '#302618'],
  ['#2f3f5b', '#182330'],
  ['#4f2f5b', '#261830'],
]

function hashCode(str) {
  let h = 0
  for (let i = 0; i < str.length; i++) {
    h = (h << 5) - h + str.charCodeAt(i)
    h |= 0
  }
  return Math.abs(h)
}

export default function FilmCard({ film, onSelect, onToggleWatch, hasBluray, hasDigital, slot }) {
  const [c1, c2] = PALETTE[hashCode(String(film.id)) % PALETTE.length]
  const isDigital = film.mediaType === 'digital'

  // برای سریال‌ها، فیلد کلی driveNumber می‌تونه با seasonDrives هماهنگ نباشه
  // (چون هر فصل جدا جابه‌جا می‌شه) — پس بج رو از مجموع درایوهای همه‌ی
  // فصل‌ها می‌سازیم، نه از فیلد کلی
  const driveDisplay = (() => {
    if (!isDigital) return ''
    if (film.itemType === 'series' && Array.isArray(film.seasonDrives) && film.seasonDrives.length) {
      const set = new Set()
      film.seasonDrives.forEach((sd) => parseDriveNumbers(sd.drive).forEach((d) => set.add(d)))
      if (set.size) return [...set].sort((a, b) => driveSortValue(a) - driveSortValue(b)).map((d) => `Drive ${d}`).join(', ')
    }
    return film.driveNumber ? driveLabel(film.driveNumber) : ''
  })()
  const hasLocation = isDigital ? driveDisplay : film.closet || film.shelf || film.row

  // پوسترهای جایگزین (از TMDB) — فقط وقتی کارت فعال شد (هاور یا وسط صفحه) یا پوسترش خراب بود
  // fetch می‌شن. قبلاً هر کارتِ تو دید دو درخواست اضافه می‌فرستاد و پشت اینترنت کند جلوی پوسترها صف می‌بستن.
  // فقط با هاور موس می‌چرخن (نه خودکار همیشه) تا صفحه اذیت‌کننده نشه.
  const cardRef = useRef(null)
  const [altPosters, setAltPosters] = useState(null)
  const [posterIndex, setPosterIndex] = useState(0)
  // پوستر اصلی لود نشد (لینک مرده): به‌جاش پوسترهای جایگزین، و به سرور گزارش می‌شه
  // تا (بعد از تأیید خرابی) برای همیشه با اولین جایگزین عوض بشه
  const [mainBroken, setMainBroken] = useState(false)
  // قطعی موقت شبکه خرابی پوستر نیست: یک بار دوباره امتحان می‌شه، بعد گزارش
  const [retry, setRetry] = useState(0)
  const retryTimer = useRef(null)
  const [fixedPoster, setFixedPoster] = useState(null)
  const [festivalAwards, setFestivalAwards] = useState(
    Array.isArray(film.festivalAwards) ? film.festivalAwards : []
  )

  useEffect(() => {
    setAltPosters(null)
    setPosterIndex(0)
    setMainBroken(false)
    setRetry(0)
    setFixedPoster(null)
    setFestivalAwards(Array.isArray(film.festivalAwards) ? film.festivalAwards : [])
  }, [film.id, film.festivalAwards])

  useEffect(() => () => clearTimeout(retryTimer.current), [film.id])

  const basePoster = fixedPoster || (mainBroken ? null : film.poster)
  const posterList =
    altPosters && altPosters.length > 0 ? [...new Set([basePoster, ...altPosters].filter(Boolean))] : null
  const reportBrokenPoster = () => {
    if (mainBroken) return
    setMainBroken(true)
    setPosterIndex(0)
    fetch(`/api/films/${film.id}/poster-broken`, { method: 'POST' })
      .then((r) => r.json())
      .then((data) => data?.poster && setFixedPoster(data.poster))
      .catch(() => {})
  }

  // چرخشِ بر اساس «دیده شدن» رو موبایل امتحان شد ولی مزاحم بود (کلی کارت
  // هم‌زمان رو صفحه پوستر عوض می‌کردن، حواس‌پرت‌کننده بود). الان فقط رو
  // دستگاه‌هایی که واقعاً هاور دارن (موس/دسکتاپ) فعاله؛ موبایل/تاچ کاملاً
  // خاموشه و همون پوستر اصلی ثابت می‌مونه.
  const supportsHover =
    typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(hover: hover)').matches
  const [isHovering, setIsHovering] = useState(false)
  // موبایل: فقط ردیفی که وسط صفحه‌ست می‌چرخه (نوار باریک وسطِ viewport)
  const [isCentered, setIsCentered] = useState(false)
  useEffect(() => {
    // تلویزیون هاور نداره و پوستر چرخان فقط بار اضافه‌ست
    if (supportsHover || isTvApp()) return
    const el = cardRef.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const obs = new IntersectionObserver(
      (entries) => {
        const on = !!entries[0]?.isIntersecting
        setIsCentered(on)
        if (!on) setPosterIndex(0)
      },
      { rootMargin: '-45% 0px -45% 0px' }
    )
    obs.observe(el)
    return () => obs.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [film.id])
  const isActive = supportsHover ? isHovering : isCentered
  useEffect(() => {
    if (altPosters !== null || (!isActive && !mainBroken)) return
    // کارتی که فقط از زیر موس یا وسط صفحه رد می‌شه درخواستی نفرسته
    const timer = setTimeout(() => {
      fetch(`/api/films/${film.id}/alt-posters`)
        .then((r) => r.json())
        .then((data) => setAltPosters(Array.isArray(data.posters) ? data.posters : []))
        .catch(() => setAltPosters([]))
      // سرور خودش چک می‌کنه که قبلاً resolve شده یا نه؛ برای بقیه فقط یه خوندن ساده از DBه
      fetch(`/api/films/${film.id}/festival-awards`)
        .then((r) => r.json())
        .then((data) => setFestivalAwards(Array.isArray(data.awards) ? data.awards : []))
        .catch(() => {})
    }, mainBroken ? 0 : 400)
    return () => clearTimeout(timer)
  }, [film.id, altPosters, isActive, mainBroken])
  useEffect(() => {
    if (!isActive || !posterList || posterList.length < 2) return
    const id = setInterval(() => {
      setPosterIndex((i) => (i + 1) % posterList.length)
    }, 2500)
    return () => clearInterval(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive, posterList?.length])

  const displayedPoster = posterList ? posterList[posterIndex % posterList.length] : basePoster

  const handleMouseEnter = () => setIsHovering(true)
  const handleMouseLeave = () => {
    setIsHovering(false)
    setPosterIndex(0)
  }

  // چرخه‌ی وضعیت تماشا با کلیک روی بج: ندیده → واچ‌لیست‌شده (زرد) →
  // دیده‌شده (سبز) → دوباره ندیده
  const status = film.watched ? 'watched' : film.watchlisted ? 'watchlisted' : 'unwatched'
  const statusLabel = status === 'watched' ? '✓ Watched' : status === 'watchlisted' ? '☆ Watchlisted' : 'Unwatched'
  const handleBadgeClick = (e) => {
    e.stopPropagation()
    if (!onToggleWatch) return
    if (status === 'unwatched') onToggleWatch(film, { watchlisted: true, watched: false })
    else if (status === 'watchlisted') onToggleWatch(film, { watchlisted: false, watched: true })
    else onToggleWatch(film, { watchlisted: false, watched: false })
  }

  return (
    <button
      ref={cardRef}
      type="button"
      className={[
        'card',
        (film.criterion || film.criterionViaCopy) && 'card-criterion',
        hasBluray && 'card-has-bluray',
        hasDigital && 'card-has-digital',
        isDigital && 'card-digital',
        film.myRating === 5 && 'card-favorite',
      ].filter(Boolean).join(' ')}
      data-film-id={film.id}
      onClick={(e) => {
        e.stopPropagation()
        onSelect(film)
      }}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      <div
        className="poster"
        style={{ background: `linear-gradient(160deg, ${c1}, ${c2})` }}
      >
        {displayedPoster && (
          <img
            key={displayedPoster + retry}
            src={proxyImg(displayedPoster) + (retry && proxyImg(displayedPoster).startsWith('/api/image-proxy') ? '&retry=1' : '')}
            alt={film.title}
            loading="lazy"
            decoding="async"
            className="poster-img-fade"
            onError={(e) => {
              if (displayedPoster === film.poster && !fixedPoster) {
                if (retry) reportBrokenPoster()
                else {
                  clearTimeout(retryTimer.current)
                  retryTimer.current = setTimeout(() => setRetry(1), 2500)
                }
              }
              else e.currentTarget.style.display = 'none'
            }}
          />
        )}
        {typeof film.rating === 'number' && (
          <span className="rating-badge">
            <IconStar width={11} height={11} /> {film.rating.toFixed(1)}
          </span>
        )}
        <span
          className={`watched-badge ${status}`}
          onClick={handleBadgeClick}
          title="Click to change watch status"
        >
          {statusLabel}
        </span>
        {hasLocation && (
          <div className="poster-badge-stack poster-badge-stack-right">
            {hasDigital && (
              <span className="digital-badge" title="Digital copy also owned">
                <IconClapper width={11} height={11} /> DIGITAL
              </span>
            )}
          </div>
        )}
        {!hasLocation && hasDigital && (
          <div className="poster-badge-stack poster-badge-stack-right">
            <span className="digital-badge" title="Digital copy also owned">
              <IconClapper width={11} height={11} /> DIGITAL
            </span>
          </div>
        )}
        {(film.criterion || film.criterionViaCopy || hasBluray || festivalAwards.length > 0) && (
          <div className="poster-badge-stack poster-badge-stack-left">
            {festivalAwards
              .filter((a) => a.festival)
              .slice(0, 1)
              .map((a) => (
                <span
                  key={a.festival}
                  className="festival-award-badge"
                  style={{ background: a.color }}
                  title={a.year ? `${a.award} (${a.year})` : a.award}
                >
                  {a.icon} {a.festival}
                </span>
              ))}
            {(film.criterion || film.criterionViaCopy) && (
              <span className="criterion-badge">
                CRITERION{film.criterionCopies > 1 ? ` ×${film.criterionCopies}` : ''}
              </span>
            )}
            {hasBluray && (
              <span className="bluray-badge" title="Blu-ray copy also owned">
                <IconDisc width={11} height={11} /> BLU-RAY
              </span>
            )}
          </div>
        )}
      </div>
      <div className="card-body">
        <h3 className="card-title">
          {film.title}
          {film.copies > 1 && <span className="copies-badge">×{film.copies}</span>}
        </h3>
        <p className="card-meta">
          {film.year || '—'} · {(Array.isArray(film.genre) ? film.genre : (film.genre || '').split(',').map(g => g.trim()).filter(Boolean)).slice(0, 2).join(', ')}
          {film.editionType && !/^theatrical$/i.test(film.editionType.trim()) && (
            <span className="edition-type-tag"> · {film.editionType}</span>
          )}
        </p>
        {hasLocation && (
          // جای فیلم (کمد، ردیف، سکشن، اسلات) زیر عنوان، با فونت درشت‌تر و خوانا
          <p className="card-location">
            <IconPin width={13} height={13} />
            {isDigital ? (
              <span>{driveDisplay}</span>
            ) : (
              <>
                <span>C{film.closet || '–'}</span>
                <span>R{film.row || '–'}</span>
                <span>S{film.shelf || '–'}</span>
                {slot ? <span className="card-location-slot">{slot}</span> : null}
              </>
            )}
          </p>
        )}
        {/* ردیف ستاره همیشه جا داره (حتی بدون امتیاز) تا خط «جای فیلم» تو همه‌ی کارت‌ها هم‌تراز بمونه */}
        <div className="card-stars">{film.myRating > 0 && <StarRating value={film.myRating} size={13} />}</div>
      </div>
    </button>
  )
}
