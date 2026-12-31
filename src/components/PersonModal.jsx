import { useEffect, useMemo, useState } from 'react'
import { IconClose, IconUser, IconPin, IconDisc, IconHardDrive, IconTrophy } from './icons.jsx'
import ImageLightbox from './ImageLightbox.jsx'
import { addToOrderList } from '../utils/orderList.js'
import { proxyImg } from '../utils/proxyImg.js'
import { useAuth } from '../context/AuthContext.jsx'
import { useOverlayClose } from '../hooks/useOverlayClose.js'
import { imdbUrl, imdbPersonUrl } from '../utils/imdbLink.js'
import { buildSlotIndex, slotLabel } from '../utils/shelfOrder.js'
import { copyFinder, countLabel, filmKeys, normTitle, personRecords, titleIndex, uniqueFilms } from '../utils/personFilms.js'
import { parseDriveNumbers } from '../utils/driveDisplay.js'

// رنگ جامِ هر جایزه از روی اسمش
const FESTIVALS = [
  [/cannes|palme/i, '#d4af37'],
  [/berlin|golden bear|silver bear/i, '#e2483d'],
  [/venice|golden lion|silver lion|volpi/i, '#e8a33d'],
  [/academy award|oscar/i, '#c9a227'],
  [/c[ée]sar/i, '#b8b8c8'],
  [/bafta/i, '#9a7b4f'],
  [/golden globe/i, '#f0c75e'],
  [/european film/i, '#4ea1ff'],
  [/sundance/i, '#f08a24'],
  [/toronto|tiff/i, '#e05a8a'],
  [/critics|national board|nbr/i, '#8fa3b8'],
]
const awardColor = (label) => FESTIVALS.find(([re]) => re.test(label || ''))?.[1] || '#d4af37'
const FIRST_AWARD_GROUPS = 5
// کارِ این جایزه‌ها موزیک‌ویدیو یا آلبومه، نه فیلمی که بشه سفارش داد (MTV Movie Awards مال فیلمه)
const MUSIC_AWARD = /music video|video music|grammy|brit award/i

function RecommendationOrderButton({ title, year, director, source = 'Director recommendations', label = 'Order' }) {
  const { isViewer } = useAuth()
  const [state, setState] = useState('idle') // idle | adding | added
  const handleClick = async (e) => {
    e.preventDefault()
    e.stopPropagation()
    if (state !== 'idle') return
    setState('adding')
    try {
      await addToOrderList({ title, releaseDate: year ? `${year}-01-01` : null, source, director })
      setState('added')
    } catch {
      setState('idle')
    }
  }
  if (isViewer) return null // حساب فقط تماشا نمی‌تونه سفارش ثبت کنه
  return (
    <button type="button" className="cinema-news-order-badge person-recommendation-order" onClick={handleClick} disabled={state !== 'idle'}>
      {state === 'added' ? 'Added ✓' : state === 'adding' ? '…' : label}
    </button>
  )
}

export default function PersonModal({ personName, allFilms, onSelectFilm, onSelectPerson, onClose, hasBluray }) {
  const { isGuest, openLogin } = useAuth()
  const overlayHandlers = useOverlayClose(onClose)
  const [photo, setPhoto] = useState(null)
  const [bio, setBio] = useState(null)
  const [facts, setFacts] = useState({
    age: null,
    birthDate: null,
    deathDate: null,
    height: null,
    spouse: null,
    children: null,
    imdbId: null,
    letterboxdUrl: null,
  })
  const [bioLoading, setBioLoading] = useState(false)
  const [lightboxOpen, setLightboxOpen] = useState(false)

  useEffect(() => {
    const onKey = (e) => {
      if (lightboxOpen) return
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [onClose, lightboxOpen])

  useEffect(() => {
    setPhoto(null)
    setBio(null)
    setFacts({ age: null, birthDate: null, deathDate: null, height: null, spouse: null, children: null, imdbId: null, letterboxdUrl: null })
    setLightboxOpen(false)
    if (!personName) return
    setBioLoading(true)
    let cancelled = false
    fetch(`/api/actor-photo?name=${encodeURIComponent(personName)}`)
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled) {
          setPhoto(data.photo || null)
          setBio(data.bio || null)
          setFacts({
            age: data.age ?? null,
            birthDate: data.birthDate || null,
            deathDate: data.deathDate || null,
            height: data.height || null,
            spouse: data.spouse || null,
            children: data.children || null,
            imdbId: data.imdbId || null,
            letterboxdUrl: data.letterboxdUrl || null,
          })
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setBioLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [personName])

  if (!personName) return null

  const isDeceased = Boolean(facts.deathDate)
  const birthYear = facts.birthDate ? facts.birthDate.slice(0, 4) : null
  const deathYear = facts.deathDate ? facts.deathDate.slice(0, 4) : null

  const target = personName.trim().toLowerCase()

  // قبلاً اینجا فقط لیست allFilms (که باید کل جدول فیلم‌ها رو از قبل توی
  // مرورگر لود کرده باشه) فیلتر می‌شد؛ با رشد آرشیو به ۹۰۰۰+ ردیف، اون لیست
  // گاهی هنوز کامل/به‌روز لود نشده بود و صفحه‌ی بازیگر اشتباهاً «۰ فیلم»
  // نشون می‌داد، حتی برای فیلمی که همین الان ازش باز شده بودیم. الان مستقیم
  // از سرور برای همین شخص جستجو می‌کنیم، بدون وابستگی به دیتای از‌قبل‌لودشده.
  const [serverFilms, setServerFilms] = useState(null)
  useEffect(() => {
    let cancelled = false
    setServerFilms(null)
    if (!personName) return
    fetch(`/api/films/by-person?name=${encodeURIComponent(personName)}`)
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled && Array.isArray(data)) setServerFilms(data)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [personName])

  // شماره‌ی جایگاه هر فیلم تو قفسه — از کل آرشیو (نه فقط فیلم‌های این آدم)
  const slotIndex = useMemo(() => buildSlotIndex(allFilms || []), [allFilms])

  // فیلم‌شناسی TMDB: بیشتر فیلم‌ها فقط سه بازیگر ذخیره دارن، پس بدونش فهرست ناقص بود
  const [credits, setCredits] = useState(null)
  useEffect(() => {
    let cancelled = false
    setCredits(null)
    if (!personName) return
    fetch(`/api/person-credits?name=${encodeURIComponent(personName)}`)
      .then((r) => r.json())
      .then((d) => { if (!cancelled) setCredits(Array.isArray(d.credits) ? d.credits : []) })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [personName])

  const known = useMemo(() => {
    const byId = new Map((allFilms || []).map((f) => [f.id, f]))
    for (const f of serverFilms || []) byId.set(f.id, f)
    return [...byId.values()]
  }, [allFilms, serverFilms])
  const knownIndex = useMemo(() => titleIndex(known), [known])
  const matchingFilmsRaw = useMemo(() => personRecords(known, personName, credits, knownIndex), [known, personName, credits, knownIndex])

  // نسخه‌ی بلوری هم داری؟ (برای دکمه‌ی سفارش روی فیلم‌هایی که فقط دیجیتالن)
  const copiesOf = useMemo(() => copyFinder(known), [known])
  const needsBluray = (f) => f.mediaType === 'digital' && !copiesOf(f).physical

  // بلوری و دیجیتال یک فیلم یک کارت دارن
  const dedupedFilms = useMemo(() => uniqueFilms(matchingFilmsRaw), [matchingFilmsRaw])

  // فیلمِ هر جایزه تو آرشیو: اول با عنوان (title/originalTitle)، وگرنه اگه
  // دقیقاً یه فیلمِ این شخص در همون سال یا سال قبل باشه (عنوان انگلیسیِ جایزه
  // معمولاً با عنوان اصلیِ فیلم فرق داره، مثل The Bait / L'Appât)
  const archiveCopiesForAward = (a) => {
    if (!a.forWork) return []
    const want = normTitle(a.forWork)
    let hits = matchingFilmsRaw.filter((f) => normTitle(f.title) === want || normTitle(f.originalTitle) === want)
    if (hits.length === 0 && a.year) {
      const y = Number(a.year)
      const near = matchingFilmsRaw.filter((f) => {
        const fy = Number(f.year)
        return fy === y || fy === y - 1
      })
      const keys = new Set(near.map((f) => f.imdbId || `${normTitle(f.title)}::${f.year}`))
      if (keys.size === 1) hits = near
    }
    return hits
  }

  // جایزه‌های هر فیلم زیر پوستر خودش جمع می‌شن؛ قبلاً اسم فیلم و نشانش برای هر جایزه تکرار می‌شد
  const groupAwards = (awards) => {
    const groups = new Map()
    for (const a of awards) {
      const key = normTitle(a.forWork)
      if (!groups.has(key)) groups.set(key, { key, work: a.forWork || null, awards: [], copies: [] })
      const g = groups.get(key)
      g.awards.push(a)
      if (!g.copies.length) g.copies = archiveCopiesForAward(a)
    }
    // جایزه‌های بدون فیلم مشخص، آخر
    return [...groups.values()].sort((x, y) => Number(!x.work) - Number(!y.work))
  }

  const isDirector = dedupedFilms.some((f) => (f.director || '').toLowerCase().includes(target))
  const isWriter = dedupedFilms.some((f) => (f.screenwriter || '').toLowerCase().includes(target))
  const isProducer = dedupedFilms.some((f) => (f.producer || '').toLowerCase().includes(target))

  // قبلاً isActor فقط وقتی چک می‌شد که isDirector نباشه — یعنی کسی مثل
  // استیو مک‌کویین که هم بازیگره هم کارگردان، فقط بج DIRECTOR رو می‌گرفت و
  // بازیگری‌ش دیده نمی‌شد. الان مستقل از هم چک می‌شن، همه‌ی بج‌های مرتبط
  // ممکنه هم‌زمان بیاد (کارگردان/نویسنده/تهیه‌کننده/بازیگر).
  const isActor = dedupedFilms.some((f) => {
    const castList = Array.isArray(f.cast) ? f.cast : []
    return castList.some((a) => (typeof a === 'object' ? a.name : a || '').toLowerCase() === target)
  })

  // قبلاً اگه این شخص کارگردان شناخته می‌شد، فیلم‌هایی که فقط نویسنده/
  // تهیه‌کننده‌ش بوده (نه کارگردان) از لیست حذف می‌شدن — با این توجیه که
  // ترکیبشون گیج‌کننده‌ست. ولی این باعث می‌شد فیلم واقعی موجود تو آرشیو
  // (که خودش نوشته، نه کارگردانی کرده) اصلاً نشون داده نشه. الان همه‌ی
  // نقش‌ها (کارگردان/نویسنده/تهیه‌کننده/بازیگر) نشون داده می‌شن.
  const matchingFilms = dedupedFilms

  const isFilmByDirector = (f) => (f.director || '').toLowerCase().includes(target)
  const isFilmByWriter = (f) => (f.screenwriter || '').toLowerCase().includes(target)
  const isFilmByProducer = (f) => (f.producer || '').toLowerCase().includes(target)
  const isFilmByActor = (f) => {
    const castList = Array.isArray(f.cast) ? f.cast : []
    return castList.some((a) => (typeof a === 'object' ? a.name : a || '').toLowerCase() === target)
  }

  // وقتی شخص چند نقش داره (مثلاً هم کارگردانه هم بازیگر هم نویسنده، مثل
  // استیو مک‌کویین یا خیلی از فیلم‌سازها)، فیلمو گرافی‌ش رو بر اساس نقش جدا
  // نشون می‌دیم — یه فیلم با بیشترین اولویتِ نقش (کارگردان > نویسنده >
  // تهیه‌کننده > بازیگر) تو یه بخش قرار می‌گیره، نه هرجا که match شد تکراری.
  const roleCount = [isDirector, isWriter, isProducer, isActor].filter(Boolean).length
  const showSplitFilmography = roleCount > 1

  // سریال‌ها بخش خودشون رو دارن و قاطی فیلم‌ها نمیان
  const seriesList = matchingFilms.filter((f) => f.itemType === 'series')
  const filmList = matchingFilms.filter((f) => f.itemType !== 'series')
  const remaining = new Set(filmList.map((f) => f.id))
  const takeByRole = (checker) => {
    const picked = filmList.filter((f) => remaining.has(f.id) && checker(f))
    picked.forEach((f) => remaining.delete(f.id))
    return picked
  }
  const directedFilms = showSplitFilmography ? takeByRole(isFilmByDirector) : []
  const writtenFilms = showSplitFilmography ? takeByRole(isFilmByWriter) : []
  const producedFilms = showSplitFilmography ? takeByRole(isFilmByProducer) : []
  const actedFilms = showSplitFilmography ? takeByRole(isFilmByActor) : []
  const otherRoleFilms = showSplitFilmography ? filmList.filter((f) => remaining.has(f.id)) : []

  // هم‌بازی‌های پرتکرار — کاملاً از دیتای cast موجود تو آرشیو، بدون API.
  // برای هر فیلمی که این شخص توش بازی کرده، بقیه‌ی cast رو می‌شماریم و
  // بیشترین همکاری‌ها رو نشون می‌دیم.
  const coStars = useMemo(() => {
    const tally = new Map()
    for (const f of matchingFilms) {
      const castList = Array.isArray(f.cast) ? f.cast : []
      const namesInFilm = castList.map((a) => (typeof a === 'object' ? a.name : a)).filter(Boolean)
      // اگه خود این شخص تو cast این فیلم نبود (مثلاً فقط کارگردانش بوده)، این
      // فیلم برای «هم‌بازی» حساب نمی‌شه — چون شریک بازیگری نداشته، نه شریک کارگردانی.
      if (!namesInFilm.some((n) => n.toLowerCase() === target)) continue
      for (const name of namesInFilm) {
        const lower = name.toLowerCase()
        if (lower === target) continue
        if (!tally.has(lower)) tally.set(lower, { name, count: 0 })
        tally.get(lower).count++
      }
    }
    return [...tally.values()]
      .filter((c) => c.count > 1)
      .sort((a, b) => b.count - a.count)
      .slice(0, 12)
  }, [matchingFilms, target])

  // همکاری کارگردان–بازیگر — کاملاً از دیتای director/cast موجود، بدون API.
  // اگه این شخص کارگردانه: کدوم بازیگرا رو بیشتر انتخاب کرده.
  // اگه این شخص بازیگره: با کدوم کارگردان‌ها بیشتر کار کرده.
  const directorCollabs = useMemo(() => {
    const personIsDirectorInFilm = (f) => (f.director || '').toLowerCase().includes(target)
    const tally = new Map()

    if (isDirector) {
      // این شخص کارگردانه → بازیگرای پرتکرار فیلم‌هایی که خودش کارگردانی کرده
      for (const f of matchingFilms) {
        if (!personIsDirectorInFilm(f)) continue
        const castList = Array.isArray(f.cast) ? f.cast : []
        for (const actor of castList) {
          const name = typeof actor === 'object' ? actor.name : actor
          if (!name) continue
          const lower = name.toLowerCase()
          if (!tally.has(lower)) tally.set(lower, { name, count: 0 })
          tally.get(lower).count++
        }
      }
    } else {
      // این شخص بازیگره → کارگردان‌های پرتکراری که باهاشون کار کرده
      for (const f of matchingFilms) {
        const castList = Array.isArray(f.cast) ? f.cast : []
        const inCast = castList.some((a) => (typeof a === 'object' ? a.name : a || '').toLowerCase() === target)
        if (!inCast || !f.director) continue
        for (const dName of f.director.split(',').map((d) => d.trim()).filter(Boolean)) {
          const lower = dName.toLowerCase()
          if (!tally.has(lower)) tally.set(lower, { name: dName, count: 0 })
          tally.get(lower).count++
        }
      }
    }
    return [...tally.values()]
      .filter((c) => c.count > 1) // فقط همکاری‌های تکراری (بیش از ۱ فیلم) جالبن
      .sort((a, b) => b.count - a.count)
      .slice(0, 10)
  }, [matchingFilms, target, isDirector])

  const [followState, setFollowState] = useState('unknown') // unknown | following | not-following
  useEffect(() => {
    setFollowState('unknown')
    if (!personName) return
    let cancelled = false
    fetch('/api/followed')
      .then((r) => r.json())
      .then((list) => {
        if (cancelled) return
        const isFollowed = Array.isArray(list) && list.some((p) => p.name.toLowerCase() === target)
        setFollowState(isFollowed ? 'following' : 'not-following')
      })
      .catch(() => setFollowState('not-following'))
    return () => {
      cancelled = true
    }
  }, [personName, target])

  const toggleFollow = async () => {
    if (isGuest) {
      openLogin()
      return
    }
    if (followState === 'unknown') return
    if (followState === 'following') {
      setFollowState('not-following')
      try {
        await fetch(`/api/followed/${encodeURIComponent(personName)}`, { method: 'DELETE' })
      } catch {
        setFollowState('following')
      }
    } else {
      setFollowState('following')
      try {
        await fetch('/api/followed', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: personName, type: isDirector ? 'director' : 'actor', photo }),
        })
      } catch {
        setFollowState('not-following')
      }
    }
  }

  const [directorExtras, setDirectorExtras] = useState(null)
  const [extrasLoading, setExtrasLoading] = useState(false)
  const [allAwards, setAllAwards] = useState(false)
  const recommendations = (isDirector && directorExtras?.recommendations) || []
  useEffect(() => {
    setDirectorExtras(null)
    setAllAwards(false)
    if (!personName) return
    setExtrasLoading(true)
    let cancelled = false
    fetch(`/api/director-extras?name=${encodeURIComponent(personName)}`)
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled) setDirectorExtras(data)
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setExtrasLoading(false)
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [personName])

  return (
    <>
      <div className="modal-overlay" {...overlayHandlers}>
      <div className="modal modal-person" onClick={(e) => e.stopPropagation()}>
        {/* نوار بالا هنگام اسکرول می‌مونه تا دکمه‌ی بستن روی متن نیفته */}
        <div className="person-close-bar">
          <button className="modal-close cine-close" onClick={onClose} aria-label="Close">
            <IconClose width={14} height={14} />
          </button>
        </div>

        <div className="person-header">
          <div
            className={
              isDeceased
                ? 'person-avatar-circle person-avatar-large person-avatar-deceased clickable-avatar'
                : 'person-avatar-circle person-avatar-large clickable-avatar'
            }
            onClick={() => photo && setLightboxOpen(true)}
            title={photo ? 'Click to view full photo' : undefined}
          >
            {photo ? (
              <img src={proxyImg(photo)} alt={personName} className="person-avatar-photo" />
            ) : (
              personName[0]?.toUpperCase() || <IconUser width={36} height={36} />
            )}
          </div>
          <div>
            <h2 className="person-title">
              {personName}
              {isDirector && <span className="person-role-tag">DIRECTOR</span>}
              {isWriter && <span className="person-role-tag">WRITER</span>}
              {isProducer && <span className="person-role-tag">PRODUCER</span>}
              {isActor && <span className="person-role-tag">ACTOR</span>}
              <a
                className="person-imdb-link"
                href={
                  imdbPersonUrl({ imdbId: facts.imdbId, name: personName })
                }
                target="_blank"
                rel="noopener noreferrer"
                title="View on IMDb"
                onClick={(e) => e.stopPropagation()}
              >
                IMDb ↗
              </a>
              <a
                className="person-letterboxd-link"
                href={
                  facts.letterboxdUrl
                    ? facts.letterboxdUrl
                    : `https://letterboxd.com/search/${encodeURIComponent(personName)}/`
                }
                target="_blank"
                rel="noopener noreferrer"
                title="View on Letterboxd"
                onClick={(e) => e.stopPropagation()}
              >
                Letterboxd ↗
              </a>
              <button
                type="button"
                className={followState === 'following' ? 'person-follow-btn person-follow-btn-active' : 'person-follow-btn'}
                onClick={toggleFollow}
                disabled={followState === 'unknown'}
                title={followState === 'following' ? 'Unfollow' : 'Follow'}
              >
                {followState === 'following' ? '★ Following' : '☆ Follow'}
              </button>
            </h2>
            <p className="person-subtitle">
<strong>{countLabel(matchingFilms)}</strong> in your archive
            </p>
            {(facts.age || isDeceased || facts.height || facts.spouse || facts.children) && (
              <div className="person-facts-row">
                {isDeceased ? (
                  <span className="person-fact-chip person-fact-chip-deceased">
                    <b>Deceased</b> {birthYear && deathYear ? `${birthYear}–${deathYear}` : deathYear}
                  </span>
                ) : (
                  facts.age && (
                    <span className="person-fact-chip">
                      <b>Age</b> {facts.age}
                    </span>
                  )
                )}
                {facts.height && (
                  <span className="person-fact-chip">
                    <b>Height</b> {facts.height}
                  </span>
                )}
                {facts.spouse && (
                  <span className="person-fact-chip">
                    <b>Spouse</b> {facts.spouse}
                  </span>
                )}
                {facts.children && (
                  <span className="person-fact-chip">
                    <b>Children</b> {facts.children}
                  </span>
                )}
              </div>
            )}
            {bioLoading ? (
              <p className="person-bio person-bio-loading">Loading biography…</p>
            ) : bio ? (
              <p className="person-bio">{bio}</p>
            ) : null}

            {(extrasLoading || directorExtras?.awards?.length > 0) && (
              <div className="person-director-extras">
                {extrasLoading && !directorExtras && (
                  <p className="person-extras-loading">Loading awards…</p>
                )}

                {directorExtras?.awards?.length > 0 && (
                  <div className="person-awards">
                    <h4 className="person-extras-title">Awards ({directorExtras.awards.length})</h4>
                    {(() => {
                      const groups = groupAwards(directorExtras.awards)
                      const shown = allAwards ? groups : groups.slice(0, FIRST_AWARD_GROUPS)
                      return (
                        <>
                          <ul className="person-award-groups">
                            {shown.map((g) => {
                              const physical = g.copies.find((f) => f.mediaType !== 'digital')
                              const digital = g.copies.find((f) => f.mediaType === 'digital')
                              const own = physical || digital
                              const poster = own?.poster || g.awards.find((a) => a.poster)?.poster || directorExtras.recommendations?.find((r) => normTitle(r.title) === g.key)?.poster
                              const art = poster ? <img src={proxyImg(poster)} alt="" loading="lazy" /> : <IconTrophy width={24} height={24} />
                              return (
                                <li key={g.key || 'other'} className="person-award-group">
                                  {own ? (
                                    <button type="button" className="person-award-poster" onClick={() => onSelectFilm(own)} aria-label={`Open ${own.title}`}>
                                      {art}
                                    </button>
                                  ) : g.work ? (
                                    <a className="person-award-poster" href={imdbUrl({ title: g.work, year: g.awards[0].year })} target="_blank" rel="noopener noreferrer" aria-label={`${g.work} on IMDb`}>
                                      {art}
                                    </a>
                                  ) : (
                                    <span className="person-award-poster" aria-hidden="true">{art}</span>
                                  )}
                                  <div className="person-award-body">
                                    <div className="person-award-head">
                                      {!g.work ? (
                                        <strong>Career honours</strong>
                                      ) : own ? (
                                        <strong>{g.work}</strong>
                                      ) : (
                                        // فیلمی که نداری — اسمش به IMDb لینک می‌شه
                                        <a href={imdbUrl({ title: g.work, year: g.awards[0].year })} target="_blank" rel="noopener noreferrer" className="person-award-imdb-link">
                                          {g.work}
                                        </a>
                                      )}
                                      {physical && (
                                        <button type="button" className="person-award-own is-bluray" title="Blu-ray in your archive" onClick={() => onSelectFilm(physical)}>
                                          <IconDisc width={11} height={11} /> Blu-ray
                                        </button>
                                      )}
                                      {digital && (
                                        <button type="button" className="person-award-own is-digital" title="Digital copy in your archive" onClick={() => onSelectFilm(digital)}>
                                          <IconHardDrive width={11} height={11} /> Digital
                                        </button>
                                      )}
                                      {digital && needsBluray(digital) && (
                                        <RecommendationOrderButton title={digital.title} year={digital.year} director={digital.director} source="Blu-ray upgrade" label="Order Blu-ray" />
                                      )}
                                      {g.work && !own && !g.awards.every((a) => MUSIC_AWARD.test(a.label)) && <RecommendationOrderButton title={g.work} director={personName} source="Director awards" />}
                                    </div>
                                    <ul className="person-award-list">
                                      {g.awards.map((a, i) => (
                                        <li key={`${a.label}-${a.year}-${i}`}>
                                          <span className="person-award-cup" style={{ color: awardColor(a.label) }} aria-hidden="true">
                                            <IconTrophy width={14} height={14} />
                                          </span>
                                          <span className="person-award-text">{a.label}</span>
                                          <span className="person-award-year">{a.year || ''}</span>
                                        </li>
                                      ))}
                                    </ul>
                                  </div>
                                </li>
                              )
                            })}
                          </ul>
                          {groups.length > shown.length && (
                            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setAllAwards(true)}>
                              Show all {directorExtras.awards.length} awards
                            </button>
                          )}
                        </>
                      )
                    })()}
                  </div>
                )}

              </div>
            )}
          </div>
        </div>

        {/* پیشنهادها هم‌شکل کارت‌های آرشیو؛ مرز بنفش یعنی نداری */}
        {recommendations.length > 0 && (
          <div className="person-films-section person-recommendations">
            <h3 className="person-films-section-title">Highly rated, not in your archive</h3>
            <div className="person-films-grid">
              {recommendations.map((r) => (
                <div key={`${r.title}-${r.year}`} className="person-film-card person-film-missing">
                  <a
                    className="person-film-open"
                    href={imdbUrl({ imdbId: r.imdbId, title: r.title, year: r.year })}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={r.title}
                  >
                    <div className="person-film-poster">
                      {r.poster && <img src={proxyImg(r.poster)} alt={r.title} onError={(e) => { e.currentTarget.style.display = 'none' }} />}
                      <div className="person-poster-fallback">{r.title}</div>
                    </div>
                    <div className="person-film-meta">
                      <h4 className="person-film-title">{r.title}</h4>
                      <p className="person-film-year">{r.year}</p>
                    </div>
                  </a>
                  <p className="person-film-ratings">
                    <span className="badge-imdb">★ {r.imdbRating.toFixed(1)} IMDb</span>
                    <a href={`https://letterboxd.com/search/films/${encodeURIComponent(r.title)}/`} target="_blank" rel="noopener noreferrer" title="Search on Letterboxd">
                      {r.letterboxdRating != null ? `● ${r.letterboxdRating.toFixed(1)} LB` : 'LB'} ↗
                    </a>
                  </p>
                  <RecommendationOrderButton title={r.title} year={r.year} director={personName} />
                </div>
              ))}
            </div>
          </div>
        )}

        {(() => {
          const renderFilmCard = (film) => {
            const { physical, digital } = copiesOf(film)
            const drives = [...new Set(digital.flatMap((f) => [f.driveNumber, ...(f.itemType === 'series' && Array.isArray(f.seasonDrives) ? f.seasonDrives.map((d) => d.drive) : [])]).flatMap(parseDriveNumbers))]
            return (
            <div
              key={film.id}
              className={!physical ? 'person-film-card person-film-digital' : 'person-film-card'}
            >
            <button
              type="button"
              className="person-film-open"
              onClick={() => {
                onSelectFilm(physical || film)
              }}
            >
              <div className="person-film-poster">
                <img
                  src={proxyImg(film.poster)}
                  alt={film.title}
                  onError={(e) => {
                    e.currentTarget.style.display = 'none'
                  }}
                />
                <div className="person-poster-fallback">{film.title}</div>
                {physical && (physical.closet || physical.shelf || physical.row) && (
                  <span className="person-location-badge">
                    <IconPin width={11} height={11} /> C{physical.closet || '—'} R{physical.row || '—'} S{physical.shelf || '—'}
                    {slotIndex.get(physical.id) ? ` #${slotLabel(slotIndex.get(physical.id))}` : ''}
                  </span>
                )}
                {film.itemType === 'series' && <span className="person-series-badge">SERIES</span>}
              </div>
              <div className="person-film-meta">
                <h4 className="person-film-title">{film.title}</h4>
                <p className="person-film-year">
                  {film.year || '—'} · {(Array.isArray(film.genre) ? film.genre : (film.genre || '').split(',').map(g => g.trim()).filter(Boolean)).slice(0, 2).join(', ')}
                </p>
                <p className="person-film-copies">
                  {physical && <span className="is-bluray"><IconDisc width={11} height={11} /> Blu-ray</span>}
                  {digital.length > 0 && (
                    <span className="is-digital">
                      <IconHardDrive width={11} height={11} /> {drives.length === 0 ? 'Digital' : drives.length > 2 ? `${drives.length} drives` : `Drive ${drives.join(', ')}`}
                    </span>
                  )}
                </p>
              </div>
            </button>
            {needsBluray(film) && (
              <RecommendationOrderButton title={film.title} year={film.year} director={film.director} source="Blu-ray upgrade" label="Order Blu-ray" />
            )}
            </div>
            )
          }

          if (matchingFilms.length === 0) {
            return (
              <div className="person-films-grid">
                <div className="person-empty">No other films found for {personName}</div>
              </div>
            )
          }

          const seriesSection = seriesList.length > 0 && (
            <div className="person-films-section">
              <h3 className="person-films-section-title">Series</h3>
              <div className="person-films-grid">{seriesList.map(renderFilmCard)}</div>
            </div>
          )

          if (!showSplitFilmography) {
            return (
              <>
                {filmList.length > 0 && (
                  <div className="person-films-section">
                    {(seriesList.length > 0 || recommendations.length > 0) && <h3 className="person-films-section-title">{recommendations.length > 0 ? 'Films in your archive' : 'Films'}</h3>}
                    <div className="person-films-grid">{filmList.map(renderFilmCard)}</div>
                  </div>
                )}
                {seriesSection}
              </>
            )
          }

          // شخص چند نقش داره — به‌جای یه گرید قاطی، بر اساس نقش جدا نشون می‌دیم.
          return (
            <>
              {directedFilms.length > 0 && (
                <div className="person-films-section">
                  <h3 className="person-films-section-title">As Director</h3>
                  <div className="person-films-grid">{directedFilms.map(renderFilmCard)}</div>
                </div>
              )}
              {writtenFilms.length > 0 && (
                <div className="person-films-section">
                  <h3 className="person-films-section-title">As Writer</h3>
                  <div className="person-films-grid">{writtenFilms.map(renderFilmCard)}</div>
                </div>
              )}
              {producedFilms.length > 0 && (
                <div className="person-films-section">
                  <h3 className="person-films-section-title">As Producer</h3>
                  <div className="person-films-grid">{producedFilms.map(renderFilmCard)}</div>
                </div>
              )}
              {actedFilms.length > 0 && (
                <div className="person-films-section">
                  <h3 className="person-films-section-title">As Actor</h3>
                  <div className="person-films-grid">{actedFilms.map(renderFilmCard)}</div>
                </div>
              )}
              {otherRoleFilms.length > 0 && (
                <div className="person-films-section">
                  <h3 className="person-films-section-title">Other Credits</h3>
                  <div className="person-films-grid">{otherRoleFilms.map(renderFilmCard)}</div>
                </div>
              )}
              {seriesSection}
            </>
          )
        })()}

        {directorCollabs.length > 0 && (
          <div className="stats-box" style={{ marginTop: 18 }}>
            <h3>{isDirector ? "Director's frequent cast" : 'Frequent director collaborations'}</h3>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
              {directorCollabs.map((c) => (
                <button
                  key={c.name}
                  type="button"
                  className="person-follow-btn"
                  style={{ fontSize: 12.5, padding: '5px 10px' }}
                  onClick={() => onSelectPerson && onSelectPerson(c.name)}
                >
                  {c.name} <span style={{ opacity: 0.65 }}>· {c.count} film{c.count > 1 ? 's' : ''}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {coStars.length > 0 && (
          <div className="stats-box" style={{ marginTop: 18 }}>
            <h3>Frequent co-stars</h3>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
              {coStars.map((cs) => (
                <button
                  key={cs.name}
                  type="button"
                  className="person-follow-btn"
                  style={{ fontSize: 12.5, padding: '5px 10px' }}
                  onClick={() => onSelectPerson && onSelectPerson(cs.name)}
                >
                  {cs.name} <span style={{ opacity: 0.65 }}>· {cs.count} film{cs.count > 1 ? 's' : ''}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      </div>

      {lightboxOpen && (
        <ImageLightbox
          src={proxyImg(photo)}
          alt={personName}
          grayscale={isDeceased}
          onClose={() => setLightboxOpen(false)}
        />
      )}
    </>
  )
}
