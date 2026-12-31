import { isTvApp } from './utils/tvNav.js'
import { closeTopLayer } from './utils/layers.js'
import { savedCounts, saveCounts, watchCounts } from './utils/archiveCounts.js'
import { useEffect, useMemo, useRef, useState, lazy, Suspense } from 'react'
import { sortArchiveByTitle } from './utils/archiveSort.js'
import { createSearchCache } from './utils/searchCache.js'
import { summarizeArchive } from './utils/archiveSummary.js'
import { syncArchive, readPage } from './utils/readArchive.js'
import { archiveIsSaved, archiveStore } from './utils/archiveStore.js'
import Header from './components/Header.jsx'
import FilmGrid from './components/FilmGrid.jsx'
import FilmList from './components/FilmList.jsx'
import FilmModal from './components/FilmModal.jsx'
import EditModal from './components/EditModal.jsx'
import PersonModal from './components/PersonModal.jsx'
import FolderNav from './components/FolderNav.jsx'
import ThemeToggle from './components/ThemeToggle.jsx'
import DashboardPanel, { DiscoverMenu } from './components/DashboardPanel.jsx'
import PosterCollage from './components/PosterCollage.jsx'
import { parseImportCsv, matchEntriesToFilms } from './utils/csvImport.js'
import LoanModal from './components/LoanModal.jsx'
import ImportReviewModal from './components/ImportReviewModal.jsx'
import MissingImdbModal from './components/MissingImdbModal.jsx'
import { IconArchive, IconClose } from './components/icons.jsx'
import { useAuth } from './context/AuthContext.jsx'
import { useTheme } from './context/ThemeContext.jsx'
import { parseDriveNumbers, driveSortValue } from './utils/driveDisplay.js'
import { buildSlotIndex } from './utils/shelfOrder.js'
import { sectionToMediaItemType, enrichScopeLabel, enrichScopeParams, normNames } from './utils/filmScope.js'
import Copyright from './components/Copyright.jsx'

// Lazy: pulls in the ogl WebGL library, only needed by the rarely-visited
// 3D gallery view — code-splitting it keeps it out of everyone else's
// initial page load.
const GallerySphere = lazy(() => import('./components/GallerySphere.jsx'))

// Lazy: these are all occasional modals/pages (location browser, drive
// browser, photo scan, bookshelf view, cinema news), not part of the core
// browsing flow — keeping them out of the main bundle shrinks the initial
// load for everyone who never opens them.
const LocationBrowserModal = lazy(() => import('./components/LocationBrowserModal.jsx'))
const DriveBrowserModal = lazy(() => import('./components/DriveBrowserModal.jsx'))
const PhotoScanModal = lazy(() => import('./components/PhotoScanModal.jsx'))
const TextAddModal = lazy(() => import('./components/TextAddModal.jsx'))
const CinemaNewsPage = lazy(() => import('./components/CinemaNewsPage.jsx'))
const SpecialCollectionsPage = lazy(() => import('./components/SpecialCollectionsPage.jsx'))
const DiscoverHub = lazy(() => import('./components/DiscoverHub.jsx'))
const DiscoverPanel = lazy(() => import('./components/DashboardDiscoverPanel.jsx'))

export default function App() {
  const { user, isGuest, isViewer, isAdmin, openLogin } = useAuth()
  const [films, setFilms] = useState([])
  // نسخه‌ی فیلترنشده و کامل آرشیو - فقط برای جستجوی «این بازیگر/کارگردان
  // چندتا فیلم داره» توی PersonModal، چون films (بالا) بسته به فیلترهای
  // فعلی کاربر (دهه، حرف الفبا، ژانر و...) محدود می‌شه و فیلموگرافی ناقص
  // نشون می‌ده.
  const discoverNav = (key) => {
    if (key === 'hub') return changeSection('discover')
    if (key === 'year') return changeSection('year-in-film')
    if (key === 'movements') return changeSection('movements')
    setDiscoverTab(key)
    changeSection('discover-view')
  }
  const [discoverTab, setDiscoverTab] = useState(null) // تب انتخاب‌شده از Discover Cinema
  const [managementTab, setManagementTab] = useState(null) // تب شروع Management (مثلاً export)
  const [archivePending,setArchivePending] = useState(true)
  const [allFilmsUnfiltered, setAllFilmsUnfiltered] = useState([])
  // شمارش کارت‌های صفحه‌ی اصلی (Blu-ray Movies, Digital Series, ...) — از
  // یه endpoint سبک (/api/films/counts) میاد، نه از فچ کامل allFilmsUnfiltered
  // (که برای ۱۷٬۰۰۰+ ردیف چند ده مگابایته و ممکنه fail بشه).
  // آخرین شمارش رو نگه می‌داریم تا دفعه‌ی بعد، قبل از رسیدن داده، «۰» دیده نشه
  const [serverCounts, setServerCounts] = useState(savedCounts)
  useEffect(() => watchCounts(setServerCounts), [])
  const [genres, setGenres] = useState([])
  const [decades, setDecades] = useState([])
  // درایوهای موجود برای دراپ‌داون فیلتر بالای صفحه — driveNumber می‌تونه
  // comma-separated باشه («6, 10») و/یا با پیشوند «Drive» ذخیره شده باشه؛
  // با parseDriveNumbers تک‌تک جدا و نرمال می‌شن تا مقدار دراپ‌داون همیشه
  // یه شماره‌ی خالص باشه (نه «Drive 10» که باعث «Drive Drive 10» تو فیلتر سرور می‌شد)
  const drives = useMemo(() => [
    ...new Set(
      allFilmsUnfiltered
        .filter((f) => f.mediaType === 'digital')
        .flatMap((f) => parseDriveNumbers(f.driveNumber))
    ),
  ].sort((a, b) => driveSortValue(a) - driveSortValue(b)), [allFilmsUnfiltered])
  const [query, setQuery] = useState('')
  const [searchIn, setSearchIn] = useState('') // '' = عنوان (پیش‌فرض)، 'people' = بازیگر/کارگردان/تهیه‌کننده
  const [genre, setGenre] = useState('')
  const [subject, setSubject] = useState('')
  const [loanedOnly, setLoanedOnly] = useState(false)
  const [criterionOnly, setCriterionOnly] = useState(false)
  const [watched, setWatched] = useState('')
  const [minRating, setMinRating] = useState('')
  const [decade, setDecade] = useState('')
  const [drive, setDrive] = useState('')
  const [sort, setSort] = useState('random')
  const [alpha, setAlpha] = useState('')
  const [page, setPage] = useState(1)

  const filtersActive = Boolean(
    query.trim() || searchIn || genre || subject || decade || drive || alpha || watched || minRating || loanedOnly || criterionOnly
  )
  const resetFilters = () => {
    setQuery('')
    setSearchIn('')
    setGenre('')
    setSubject('')
    setDecade('')
    setDrive('')
    setAlpha('')
    setWatched('')
    setMinRating('')
    setLoanedOnly(false)
    setCriterionOnly(false)
    setPage(1)
  }

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [page])
  // باید مضرب تعداد ستون‌های گرید باشه، وگرنه ردیف آخر هر صفحه همیشه ناقص
  // می‌مونه: دسکتاپ ۷ ستون → ۴۹؛ موبایل ۲ یا ۳ ستون → ۴۸ (بر ۲، ۳ و ۴ بخش‌پذیر)
  const [PAGE_SIZE] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(max-width: 900px)').matches ? 48 : 49
  )
  // فعلاً دکمه‌ی تعویض نما (Thumbnails/List) از هدر برداشته شده و فقط
  // Thumbnails نشون داده می‌شه؛ مقدار قبلی توی localStorage هم نادیده
  // گرفته می‌شه تا اگه قبلاً روی List بوده، حالا گرید بیاد.
  const [view, setView] = useState('grid')
  const { theme, setTheme } = useTheme()
  const [selected, setSelected] = useState(null)
  const [section, setSection] = useState(() => localStorage.getItem('fa_section') || null)

  // موقع رفتن از یه بخش (مثلاً سریال‌های دیجیتال) به بخش دیگه (مثلاً فیلم‌های
  // دیجیتال/فیزیکی/داشبورد)، جستجو/فیلترهای بخش قبلی نباید باقی بمونن و رو
  // نتایج بخش جدید هم اعمال بشن.
  const changeSection = (next) => {
    setQuery('')
    setGenre('')
    setSubject('')
    setDecade('')
    setDrive('')
    setAlpha('')
    setWatched('')
    setMinRating('')
    setLoanedOnly(false)
    setSort('random')
    setPage(1)
    // totalCount مال بخش قبلی بود (مثلاً کل آرشیو یا یه بخش دیگه) — تا
    // جواب fetch جدید نرسه، اگه پاک نشه همون عدد اشتباه/قدیمی زیر عنوان
    // بخش جدید لحظه‌ای نشون داده می‌شه (مثلاً «۱۷۶۷۴ physical films»).
    setTotalCount(null)
    // films هم مال بخش قبلی بود — چون Header وقتی totalCount هنوز null
    // باشه به sectionFilms.length برمی‌گرده، بدون پاک‌کردنش یه لحظه طول
    // صفحه‌ی قبلی (مثلاً همیشه ۴۸، یعنی PAGE_SIZE) به‌جای عدد درستِ بخش
    // جدید نشون داده می‌شد.
    setFilms([])
    // اگه موقع رفتن به بخش دیگه (یا داشبورد)، صفحه‌ی جزئیات یه فیلم هنوز باز
    // بود، بسته می‌شد ولی state=selected پاک نمی‌شد؛ برای همین همون فیلم
    // قبلی رو نگه می‌داشت و انگار صفحه عوض نشده بود.
    setSelected(null)
    setForceFilmOverlay(false)
    setSection(next)
  }

  useEffect(() => {
    if (section) localStorage.setItem('fa_section', section)
    else localStorage.removeItem('fa_section')
  }, [section])
  const [isWide, setIsWide] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(min-width: 900px)').matches
  )
  // دکمه‌ی Back مرورگر: قبلاً هیچ بخشی تو تاریخچه نبود و Back کل سایت رو عوض یا از نو
  // بار می‌کرد. حالا اول فیلم باز رو می‌بنده، بعد به بخش قبلی یا خانه برمی‌گرده.
  const historyReady = useRef(false)
  useEffect(() => {
    const state = { faSection: section }
    if (!historyReady.current) {
      // اپ تلویزیون روی آخرین بخش باز می‌شه؛ بدون یک خانه زیرش، اولین Back کل اپ رو می‌بست
      const fresh = isTvApp() && !window.history.state
      window.history.replaceState(fresh ? { faSection: null } : state, '')
      if (fresh) window.history.pushState(state, '')
    }
    else if (window.history.state?.faSection !== section) window.history.pushState(state, '')
    historyReady.current = true
  }, [section])
  const onBack = useRef(null)
  onBack.current = (state) => {
    if (!state || !('faSection' in state)) return
    // هر چیز بازی (هنرمند، قفسه‌ها، منو…) اول بسته بشه، نه اینکه صفحه‌ی زیرش عوض بشه
    if (closeTopLayer()) window.history.pushState({ faSection: section }, '')
    else if (selected) {
      window.history.pushState({ faSection: section }, '')
      closeFilmModal()
    } else if (state.faSection !== section) changeSection(state.faSection)
  }
  useEffect(() => {
    const handler = (e) => onBack.current(e.state)
    window.addEventListener('popstate', handler)
    return () => window.removeEventListener('popstate', handler)
  }, [])
  const [selectedPerson, setSelectedPerson] = useState(null)
  // وقتی از صفحه‌ی یه هنرمند رو یه فیلم کلیک می‌کنیم، اسم اون هنرمند رو اینجا
  // نگه می‌داریم تا با بستن FilmModal (ضربدر یا کلیک بیرون)، به‌جای اینکه کلاً
  // ببنده، برگردیم به همون صفحه‌ی هنرمند که ازش اومده بودیم.
  const [personBeforeFilm, setPersonBeforeFilm] = useState(null)
  // برعکسِ حالت بالا: وقتی از تو یه FilmModal (مثلاً سریال) رو اسم
  // کارگردان/تهیه‌کننده کلیک می‌کنیم، قبلاً selected کلاً پاک می‌شد و هیچ ردی
  // نمی‌موند — با بستن PersonModal، به‌جای برگشتن به همون فیلم، کاربر می‌رفت
  // صفحه‌ی اصلی. الان فیلم رو نگه می‌داریم تا با بستن PersonModal برگردیم بهش.
  const [filmBeforePerson, setFilmBeforePerson] = useState(null)
  const openPersonFromFilm = (name) => {
    setFilmBeforePerson(selected)
    setSelected(null)
    setForceFilmOverlay(false)
    setPersonBeforeFilm(null)
    setSelectedPerson(name)
  }
  const closePersonModal = () => {
    setSelectedPerson(null)
    if (filmBeforePerson) {
      setSelected(filmBeforePerson)
      setFilmBeforePerson(null)
    }
  }
  const openFilmFromPerson = (film) => {
    setPersonBeforeFilm(selectedPerson)
    setSelectedPerson(null)
    setSelected(film)
  }
  const closeFilmModal = () => {
    setSelected(null)
    setForceFilmOverlay(false)
    setShelfNavFilms(null)
    if (personBeforeFilm) {
      setSelectedPerson(personBeforeFilm)
      setPersonBeforeFilm(null)
    }
  }
  const [showLocationBrowser, setShowLocationBrowser] = useState(false)
  // فیلمی که با کلیک رو برچسب موقعیت (Closet/Row/Section) تو صفحه‌ی فیلم انتخاب شده
  const [shelfFocus, setShelfFocus] = useState(null)
  // شماره‌ی جایگاه هر فیلم تو قفسه (برای برچسب موقعیت کارت‌ها/لیست)
  // فقط فیلم‌های فیزیکی (سبک‌تر از کل آرشیو) — برای شماره‌ی اسلات و قفسه‌ها
  const [physicalFilms, setPhysicalFilms] = useState([])
  const slotIndex = useMemo(
    () => buildSlotIndex(physicalFilms.length ? physicalFilms : allFilmsUnfiltered || []),
    [physicalFilms, allFilmsUnfiltered]
  )
  // اگه فیلم از پنجره‌ی یک هنرمند باز شده بود، اون پنجره روی قفسه نیاد؛ بعد از بستن قفسه برمی‌گرده
  const [personAfterShelf, setPersonAfterShelf] = useState(null)
  const showOnShelf = (film) => {
    setShelfFocus(film)
    setShowLocationBrowser('section')
    if (personBeforeFilm) setPersonAfterShelf(personBeforeFilm)
    setPersonBeforeFilm(null)
    setSelected(null)
    setForceFilmOverlay(false)
    setShelfNavFilms(null)
  }
  const [showDriveBrowser, setShowDriveBrowser] = useState(false)
  const [forceFilmOverlay, setForceFilmOverlay] = useState(false)
  const [shelfNavFilms, setShelfNavFilms] = useState(null)
  const [loanFilm, setLoanFilm] = useState(null)
  const [editing, setEditing] = useState(null)
  const [adding, setAdding] = useState(false)
  const [photoScanOpen, setPhotoScanOpen] = useState(false)
  const [textAddOpen, setTextAddOpen] = useState(false)
  const [loading, setLoading] = useState(true)
  const [enrichingCatalog, setEnrichingCatalog] = useState(false)
  const [backfillingImdb, setBackfillingImdb] = useState(false)
  const [missingImdbOpen, setMissingImdbOpen] = useState(false)
  // 'imdb' | 'year' — کدوم لیست کمبود باز باشه
  const [missingMode, setMissingMode] = useState('imdb')
  const [fillingYears, setFillingYears] = useState(false)
  // تغییراتِ آخرین «Fill missing years» برای Undo
  const [lastYearFill, setLastYearFill] = useState(null)
  const [importReview, setImportReview] = useState(null) // {file, flagged, count} | null
  const [enrichRemaining, setEnrichRemaining] = useState(null)

  // section (physical/physical-series/digital-movie/digital-series) رو به
  // ?mediaType=&itemType= برای اندپوینت‌های enrich تبدیل می‌کنه، تا دکمه‌ی
  // «Fill missing details» فقط رو همون قسمتی که کاربر بازش کرده کار کنه.
  // سکشن‌های بدون فیلم مشخص (dashboard, special-collections, ...) => کل آرشیو.
  const refreshEnrichRemaining = () => {
    const qs = enrichScopeParams(section)
    fetch(`/api/films/enrich-status${qs ? `?${qs}` : ''}`)
      .then((r) => r.json())
      .then((data) => setEnrichRemaining(data.remaining))
      .catch(() => {})
  }

  useEffect(() => {
    refreshEnrichRemaining()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [section])
  const [toast, setToast] = useState('')
  const toastTimeoutRef = useRef(null)

  const showToast = (m, duration = 4000) => {
    if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current)
    setToast(m)
    toastTimeoutRef.current = setTimeout(() => setToast(''), duration)
  }

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 900px)')
    const handler = (e) => setIsWide(e.matches)
    mq.addEventListener('change', handler)
    return () => mq.removeEventListener('change', handler)
  }, [])

  // پنل جزئیات (سمت راست توی نمای split) با position:sticky همیشه زیر هدر
  // چسبیده می‌مونه، حتی وقتی گرید سمت چپ رو اسکرول کنی — چون ارتفاع هدر با
  // تغییر عرض صفحه عوض می‌شه، این ارتفاع رو اندازه می‌گیریم و به‌عنوان یه
  // CSS variable می‌ذاریم تا استایل بتونه ازش برای offset استفاده کنه.
  useEffect(() => {
    const headerEl = document.querySelector('.header')
    if (!headerEl) return
    const update = () => {
      document.documentElement.style.setProperty('--header-h', `${headerEl.offsetHeight}px`)
    }
    update()
    const ro = new ResizeObserver(update)
    ro.observe(headerEl)
    window.addEventListener('resize', update)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', update)
    }
  }, [])

  useEffect(() => {
    localStorage.setItem('fa_view', view)
  }, [view])

  // هر تایپ توی سرچ یه fetch جدید می‌فرسته؛ بدون این محافظت، رو موبایل که
  // تأخیر شبکه نامنظم‌تره، ممکنه جواب یه حرفِ قبلی (query عمومی‌تر، با نتایج
  // بیشتر و نامرتبط) دیرتر از جواب query نهایی برسه و نتیجه‌ی درست رو با یه
  // نتیجه‌ی قدیمی‌تر و پرت بازنویسی کنه. requestIdRef فقط جواب آخرین
  // درخواست رو قبول می‌کنه.
  const requestIdRef = useRef(0)
  const listRequest = useRef(null)
  const searchCache = useMemo(() => createSearchCache(), [])
  const needsList = Boolean(section || selected)

  const [totalCount, setTotalCount] = useState(null)

  const loadFilms = (reuseSearch = false) => {
    if (!reuseSearch) searchCache.clear()
    if (!needsList) return
    listRequest.current?.abort()
    listRequest.current = new AbortController()
    setLoading(true)
    const requestId = ++requestIdRef.current
    const params = new URLSearchParams()
    if (query.trim()) params.set('q', query.trim())
    if (searchIn) params.set('searchIn', searchIn)
    if (genre) params.set('genre', genre)
    if (subject) params.set('theme', subject)
    if (loanedOnly) params.set('loaned', '1')
    if (criterionOnly) params.set('criterion', '1')
    if (watched) params.set('watched', watched)
    if (minRating) params.set('minRating', minRating)
    if (decade) params.set('decade', decade)
    if (drive) params.set('drive', drive)
    if (sort) params.set('sort', sort)
    if (alpha) params.set('alpha', alpha)
    // فیلتر مدیا/تایپ بر اساس بخش انتخاب‌شده (Digital Movies، Blu-ray
    // Series، ...) — قبلاً این‌جا ست نمی‌شد و همیشه کل ۱۷هزار+ ردیف (چند ده
    // مگابایت) دانلود می‌شد، صرف‌نظر از این‌که کدوم بخش باز بود.
    const { mediaType, itemType } = sectionToMediaItemType(section)
    if (mediaType) params.set('mediaType', mediaType)
    if (itemType) params.set('itemType', itemType)
    // pagination سمت سرور — به‌جای دانلود کل بخش و slice کردنش تو مرورگر
    params.set('limit', String(PAGE_SIZE))
    params.set('offset', String((page - 1) * PAGE_SIZE))
    const key = params.toString()
    const generation = searchCache.generation
    const previous = query.trim() && reuseSearch && searchCache.get(key)
    if (previous) {
      setFilms(previous.rows)
      setTotalCount(previous.total)
      setLoading(false)
      return
    }
    let resultTotal = null
    fetch('/api/films?' + key, { signal: listRequest.current.signal })
      .then((r) => {
        const total = r.headers.get('X-Total-Count')
        if (total != null) resultTotal = Number(total)
        if (requestId === requestIdRef.current && total != null) setTotalCount(resultTotal)
        return r.json()
      })
      .then((data) => {
        if (requestId !== requestIdRef.current) return // یه درخواست جدیدتر در راهه، این جواب دیررسیده رو نادیده بگیر
        if (!Array.isArray(data)) {
          // پاسخ خطا (مثل مشکل موقت دیتابیس زیر بار سنگین یه ایمپورت بزرگ)
          // — قبلاً اینجا films رو خالی می‌کردیم که باعث می‌شد کاربر فکر کنه
          // همه‌ی آرشیوش پاک شده، در حالی که فقط یه fetch لحظه‌ای fail شده
          // بود و خود دیتابیس دست‌نخورده مونده بود. الان لیست قبلی رو نگه
          // می‌داریم و فقط خطا رو نشون می‌دیم.
          console.error('Unexpected /api/films response:', data)
          setLoading(false)
          showToast((data && data.error) || 'Failed to load films — previous list kept')
          return
        }
        if (query.trim() && resultTotal != null) searchCache.put(key, data, resultTotal, generation)
        setFilms(data)
        setLoading(false)
        // نکته: چون این fetch الان همیشه paginated هست (limit/offset)، دیگه
        // هیچ‌وقت «کل آرشیو» نیست، پس دیگه allFilmsUnfiltered رو از اینجا پر
        // نمی‌کنیم — loadAllFilmsUnfiltered() خودش جدا و مستقل صدا زده می‌شه.
      })
      .catch(() => {
        if (requestId === requestIdRef.current) setLoading(false)
      })
  }

  // برای query یه تأخیر کوچیک (debounce) می‌ذاریم تا هر کاراکتر تایپ‌شده
  // یه fetch جدا نفرسته — هم تعداد درخواست‌ها رو (به‌خصوص روی موبایل) کم
  // می‌کنه، هم خودش یکی از راه‌های کاهش race condition بین جواب‌هاست.
  // فیلترهای دیگه (genre, drive, ...) فوری اعمال می‌شن.
  useEffect(() => {
    setPage(1)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, searchIn, genre, subject, loanedOnly, criterionOnly, watched, minRating, decade, drive, sort, alpha, section])

  // section/page قبلاً اینجا نبودن — یعنی عوض‌کردن بخش (Digital Movies و
  // غیره) اصلاً دوباره fetch نمی‌کرد، و صفحه‌بندی هم کاملاً سمت مرورگر (روی
  // یه آرایه‌ی از پیش دانلودشده) انجام می‌شد. الان هر دو از سرور میان.
  useEffect(() => {
    // سرچ هر بار یه اسکن کامل جدول (۱۷هزار+ ردیف) روی D1 می‌شه؛ پس برای
    // تایپ‌کردن تأخیر بیشتری می‌ذاریم تا فقط بعد از مکث درخواست بره، و
    // یک‌حرفی‌ها اصلاً سرچ نمی‌شن.
    const searching = (query || '').trim().length > 0
    if (searching && query.trim().length < 2) { setLoading(false); return }
    if (!needsList) return
    const t = setTimeout(() => loadFilms(true), searching ? 350 : 250)
    return () => {
      clearTimeout(t)
      listRequest.current?.abort()
      requestIdRef.current++
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, searchIn, genre, subject, loanedOnly, criterionOnly, watched, minRating, decade, drive, sort, alpha, section, page, needsList])

  useEffect(() => {
    fetch('/api/genres')
      .then((r) => r.json())
      .then((data) => setGenres(Array.isArray(data) ? data : []))
      .catch(() => {})
    fetch('/api/decades')
      .then((r) => r.json())
      .then((data) => setDecades(Array.isArray(data) ? data : []))
      .catch(() => {})
    const timer = setTimeout(() => {
      if (!archiveRequest.current) loadAllFilmsUnfiltered()
    }, archiveIsSaved() ? 0 : 3000)
    return () => {
      clearTimeout(timer)
      archiveRequest.current?.abort()
    }
  }, [])

  const refreshMeta = () => {
    fetch('/api/decades')
      .then((r) => r.json())
      .then((data) => setDecades(Array.isArray(data) ? data : []))
      .catch(() => {})
    fetch('/api/genres')
      .then((r) => r.json())
      .then((data) => setGenres(Array.isArray(data) ? data : []))
      .catch(() => {})
  }

  const archiveRequest = useRef(null)
  const snapshot = useRef(null)
  const store = useRef(null)
  store.current ||= archiveStore(`${user?.id}:${user?.role}`)

  // با باز شدن قفسه‌ها فقط تغییرهای تازه گرفته می‌شه. قبلاً همه‌ی بلوری‌ها (چند مگابایت) جدا هم
  // دانلود می‌شد و خودِ قفسه‌ی انتخاب‌شده پشتش گیر می‌کرد.
  useEffect(() => {
    if (showLocationBrowser && !archivePending) loadAllFilmsUnfiltered()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showLocationBrowser])

  const loadAllFilmsUnfiltered = async () => {
    setArchivePending(true)
    searchCache.clear()
    archiveRequest.current?.abort()
    const controller = new AbortController()
    archiveRequest.current = controller
    try {
      const result = await syncArchive(snapshot.current, controller.signal, fetch, {
        store: store.current,
        onSaved: (saved) => {
          if (controller.signal.aborted) return
          snapshot.current = saved
          setAllFilmsUnfiltered(saved.films)
          setArchivePending(false)
        },
      })
      if (controller.signal.aborted) return
      setPhysicalFilms([])
      snapshot.current = result.revision == null ? null : result
      setAllFilmsUnfiltered(result.films)
      setServerCounts(null)
    } catch (error) {
      if (controller.signal.aborted) return
      console.error('Archive refresh failed', error)
      try {
        const rows = await readPage('/api/films?mediaType=physical&order=none', controller.signal)
        if (!controller.signal.aborted) setPhysicalFilms(sortArchiveByTitle(rows))
      } catch (fallbackError) {
        if (!controller.signal.aborted) console.warn(fallbackError)
      }
    } finally {
      if (!controller.signal.aborted) setArchivePending(false)
    }
  }

  // لینک‌دهی مستقیم به یه فیلم خاص: وقتی یه فیلم بازه، آدرس صفحه رو به‌روز
  // می‌کنیم (?film=id&section=...) تا بشه اون لینک رو به اشتراک گذاشت و با
  // بازکردنش مستقیم همون صفحه‌ی فیلم باز بشه (برای دکمه‌ی Share).
  // نکته‌ی مهم: اول لود صفحه، selected هنوز null هست (تا فیلم‌ها لود بشن و
  // بازیابی انجام بشه) — اگه همین effect زودتر از بازیابی اجرا بشه، پارامتر
  // film=... رو از آدرس پاک می‌کنه قبل از این‌که فرصت خوندنش باشه. برای همین
  // تا وقتی بازیابی تموم نشده (deepLinkReady)، این effect کاری نمی‌کنه.
  const [deepLinkReady, setDeepLinkReady] = useState(() => !new URLSearchParams(window.location.search).get('film'))

  useEffect(() => {
    if (!deepLinkReady) return
    const params = new URLSearchParams(window.location.search)
    if (selected) {
      params.set('film', selected.id)
      if (section) params.set('section', section)
    } else {
      params.delete('film')
    }
    const next = params.toString()
    const url = next ? `${window.location.pathname}?${next}` : window.location.pathname
    window.history.replaceState(window.history.state, '', url)
  }, [selected, section, deepLinkReady])

  const deepLinkRestoredRef = useRef(false)
  useEffect(() => {
    if (deepLinkRestoredRef.current) return
    if (!allFilmsUnfiltered.length) return
    deepLinkRestoredRef.current = true
    const params = new URLSearchParams(window.location.search)
    const filmId = params.get('film')
    if (filmId) {
      const film = allFilmsUnfiltered.find((f) => String(f.id) === filmId)
      if (film) {
        const restoredSection =
          params.get('section') ||
          (film.mediaType === 'digital'
            ? film.itemType === 'series'
              ? 'digital-series'
              : 'digital-movie'
            : film.itemType === 'series'
            ? 'physical-series'
            : 'physical')
        setSection(restoredSection)
        setSelected(film)
        // اگه از یه بخش فیزیکی بازیابی شده، مثل کلیک از قفسه، فلش کیبورد رو
        // به فیلم‌های فیزیکی محدود کن — وگرنه (باگ قبلی) با رفرش کردن صفحه
        // وسط باز بودن یه فیلم، همین محدودیت از دست می‌رفت.
        if (film.mediaType !== 'digital') {
          setShelfNavFilms(allFilmsUnfiltered.filter((f) => f.mediaType !== 'digital'))
        }
      }
    }
    setDeepLinkReady(true)
  }, [allFilmsUnfiltered])

  // اول پیش‌نمایش: ردیف‌هایی که شبیه فیلمی تو آرشیو هستن (هم‌عنوان) برمی‌گردن
  // و قبل از ذخیره با پوستر کنار هم نشون داده می‌شن تا کاربر تصمیم بگیره.
  const handleImport = async (file) => {
    const fd = new FormData()
    fd.append('file', file)
    showToast('Checking Excel file for duplicates…')
    try {
      const res = await fetch('/api/import?preview=1', { method: 'POST', body: fd })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'import failed')
      // فیلم‌های حرف‌های چیده‌شده که جا ندارن: جای الفبایی پیشنهادی رو نشون می‌دیم و تأیید می‌گیریم
      importAutoPlaceRef.current = false
      if (data.placements?.length) {
        const lines = data.placements
          .slice(0, 15)
          .map((p) => `• ${p.title} → C${p.closet} · R${p.row} · S${p.shelf} · Slot ${p.slot}`)
          .join('\n')
        const more = data.placements.length > 15 ? `\n… و ${data.placements.length - 15} مورد دیگر` : ''
        const ok = window.confirm(
          `${data.placements.length} فیلم از حرف‌های چیده‌شده جا ندارند. جای الفبایی پیشنهادی:\n\n${lines}${more}\n\nهمین جاها ثبت شود؟ (لغو = ایمپورت انجام نمی‌شود)`
        )
        if (!ok) return
        importAutoPlaceRef.current = true
      }
      if (data.flagged?.length) {
        setImportReview({ file, flagged: data.flagged, count: data.count, newCount: data.newCount })
        return
      }
    } catch (e) {
      showToast(e.message)
      return
    }
    runImport(file, {})
  }

  const importAutoPlaceRef = useRef(false)
  const runImport = async (file, decisions) => {
    const fd = new FormData()
    fd.append('file', file)
    fd.append('decisions', JSON.stringify(decisions))
    if (importAutoPlaceRef.current) fd.append('autoPlace', '1')
    showToast('Importing Excel file…')
    try {
      const res = await fetch('/api/import', { method: 'POST', body: fd })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'import failed')

      const total = data.total

      showToast(
        `Imported: ${data.added} new, ${data.updated} updated` +
          (data.skipped ? `, ${data.skipped} skipped` : '') +
          (data.skippedNoLocation?.length ? ` (${data.skippedNoLocation.length} without a location)` : '') +
          (data.enriched ? `, ${data.enriched} auto-enriched from OMDb` : '') +
          (total != null ? ` — ${total} films total` : ''),
        7000
      )
      setQuery('')
      setGenre('')
    setSubject('')
      setDecade('')
      setAlpha('')
      loadFilms()
      refreshMeta()
      loadAllFilmsUnfiltered()
      if (data.addedIds?.length) fillImdbIdsFor(data.addedIds)
    } catch (e) {
      showToast(e.message)
    }
  }

  // بعد از ایمپورت، شناسه‌ی IMDb فیلم‌های تازه‌اضافه‌شده رو بی‌صدا پر می‌کنیم
  // (۴تا ۴تا، به‌خاطر سقف درخواست‌های ورکر) تا تشخیص تکراری بعدی دقیق باشه.
  const fillImdbIdsFor = async (ids) => {
    let found = 0
    for (let i = 0; i < ids.length; i += 4) {
      try {
        const chunk = ids.slice(i, i + 4).join(',')
        const res = await fetch(`/api/films/backfill-imdb?limit=4&ids=${encodeURIComponent(chunk)}`, { method: 'POST' })
        if (!res.ok) return
        const data = await res.json()
        found += data.found || 0
      } catch {
        return
      }
    }
    if (found) {
      showToast(`Found IMDb IDs for ${found} newly imported film${found === 1 ? '' : 's'}`)
      loadAllFilmsUnfiltered()
    }
  }

  const handleImportRatings = async (file) => {
    const text = await file.text()
    const { format, entries } = parseImportCsv(text)
    if (format === 'unknown') {
      showToast('Unrecognized file — export a ratings/diary CSV from Letterboxd or IMDb and try again')
      return
    }
    const { matched, unmatched } = matchEntriesToFilms(entries, allFilmsUnfiltered)
    if (matched.length === 0) {
      showToast(`No matches found in your archive (checked ${entries.length} ${format === 'imdb' ? 'IMDb' : 'Letterboxd'} entries)`, 7000)
      return
    }
    showToast(`Matching ${matched.length} films from ${format === 'imdb' ? 'IMDb' : 'Letterboxd'}…`)

    // به‌روزرسانی رو تکه‌تکه (به‌جای همه‌ی درخواست‌ها یهو) می‌فرستیم تا فشار
    // زیادی روی ورکر/دی‌وان نیاد
    const chunkSize = 8
    let updated = 0
    for (let i = 0; i < matched.length; i += chunkSize) {
      const chunk = matched.slice(i, i + chunkSize)
      await Promise.all(
        chunk.map(async ({ entry, film }) => {
          try {
            const patch = { watched: true }
            if (entry.myRating) patch.myRating = entry.myRating
            const res = await fetch(`/api/films/${film.id}`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(patch),
            })
            if (res.ok) updated++
          } catch {
            // یه فیلم شکست بخوره، بقیه ادامه پیدا می‌کنن
          }
        })
      )
    }

    showToast(
      `${format === 'imdb' ? 'IMDb' : 'Letterboxd'} import: ${updated} films updated, ${unmatched.length} not in your archive (of ${entries.length} entries)`,
      8000
    )
    loadFilms()
    loadAllFilmsUnfiltered()
  }

  const handleAddFilm = async (patch) => {
    try {
      const res = await fetch('/api/films', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'add failed')
      setAdding(false)
      const filledFields = data._enrichment?.fields || []
      if (filledFields.length) {
        showToast(`Film added · auto-filled ${filledFields.length} missing detail${filledFields.length === 1 ? '' : 's'}`)
      } else if (data._enrichment?.enabled === false) {
        showToast('Film added · set OMDB_API_KEY to enable automatic metadata')
      } else {
        showToast('Film added')
      }
      loadFilms()
      refreshMeta()
      loadAllFilmsUnfiltered()
      return true
    } catch (e) {
      showToast(e.message)
      return false
    }
  }

  const handleSaveFilm = async (id, patch) => {
    try {
      const res = await fetch('/api/films/' + id, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.error || 'save failed')
      }
      const saved = await res.json()
      searchCache.clear()
      setFilms((prev) => prev.map((f) => (f.id === id ? saved : f)))
      // لیست کل آرشیو هم همگام بشه — شماره‌ی جایگاه‌ها (تعداد نسخه/محل/عنوان) ازش حساب می‌شن
      setPhysicalFilms((prev) => prev.map((f) => (f.id === id ? saved : f)))
      setAllFilmsUnfiltered((prev) => prev.map((f) => (f.id === id ? saved : f)))
      if (selected && selected.id === id) setSelected(saved)
      showToast('Saved')
      setEditing(null)
      setLoanFilm(null)
      return true
    } catch (e) {
      showToast(e.message)
      return false
    }
  }

  // مهمان‌ها نمی‌تونن ویرایش/امانت/امتیازدهی کنن — به‌جای تلاش ناموفق برای
  // ذخیره (که بک‌اند با 401 رد می‌کنه)، مستقیم مدال ورود باز می‌شه.
  // حساب «فقط تماشا» این دکمه‌ها رو اصلاً نمی‌بینه
  const guardedEdit = isViewer ? undefined : (film) => (isGuest ? openLogin() : setEditing(film))
  const guardedLoan = isViewer ? undefined : (film) => (isGuest ? openLogin() : setLoanFilm(film))
  const guardedRate = isViewer ? undefined : (film, rating) => (isGuest ? openLogin() : handleSaveFilm(film.id, { myRating: rating }))
  const guardedSeasonDrive = isViewer ? undefined : (film, seasonDrives) => (isGuest ? openLogin() : handleSaveFilm(film.id, { seasonDrives }))

  const handleDeleteFilm = async (film) => {
    try {
      const res = await fetch('/api/films/' + film.id, { method: 'DELETE' })
      if (!res.ok) throw new Error('delete failed')
      searchCache.clear()
      setFilms((prev) => prev.filter((f) => f.id !== film.id))
      setPhysicalFilms((prev) => prev.filter((f) => f.id !== film.id))
      setAllFilmsUnfiltered((prev) => prev.filter((f) => f.id !== film.id))
      if (selected && selected.id === film.id) setSelected(null)
      showToast(`Deleted "${film.title}"`)
      refreshMeta()
    } catch (e) {
      showToast(e.message)
    }
    setEditing(null)
  }

  const handleAutofillFilm = async (id) => {
    try {
      const res = await fetch(`/api/films/${id}`, { method: 'POST' })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'auto-fill failed')

      const { _enrichment, ...preview } = data
      // این فقط یه پیش‌نمایشه — چیزی هنوز ذخیره نشده. فرم ویرایش با این مقادیر
      // پر می‌شه تا کاربر ببینتشون، و فقط با زدن دکمه‌ی Save واقعاً ذخیره می‌شه.
      if (_enrichment?.fields?.length) {
        showToast(`Found ${_enrichment.fields.length} new detail${_enrichment.fields.length === 1 ? '' : 's'} — review and click Save to apply`)
      } else if (_enrichment?.enabled === false) {
        showToast('Set OMDB_API_KEY to enable automatic metadata')
      } else {
        const debugBits = [_enrichment?.verifiedDebug, _enrichment?.tmdbDebug].filter(Boolean).join(' | ')
        showToast(debugBits ? `No additional metadata found (${debugBits})` : 'No additional metadata found')
      }
      return preview
    } catch (e) {
      showToast(e.message)
      return null
    }
  }

  const handleBackfillImdbIds = async () => {
    setBackfillingImdb(true)
    let processed = 0
    let found = 0
    let directorsAdded = 0
    let cursor = ''
    try {
      for (let batch = 0; batch < 500; batch++) {
        const res = await fetch(`/api/films/backfill-imdb?limit=4&after=${encodeURIComponent(cursor)}`, { method: 'POST' })
        const data = await res.json()
        if (!res.ok) throw new Error(data.error || 'IMDb ID lookup failed')
        processed += data.processed
        found += data.found
        directorsAdded += data.directorsAdded || 0
        if (!data.processed || !data.nextCursor) break
        cursor = data.nextCursor
        showToast(`Finding IMDb IDs… ${found} found, ${data.remaining} left to check`, 60000)
        if (data.remaining === 0) break
      }
      showToast(
        `IMDb IDs: found ${found} of ${processed} films checked` +
          (directorsAdded ? ` · ${directorsAdded} directors added` : ''),
        7000
      )
      await loadAllFilmsUnfiltered()
      // اونایی که پیدا نشدن رو نشون بده تا دستی (با لینک IMDb) درستشون کنی
      if (found < processed) {
        setMissingMode('imdb')
        setMissingImdbOpen(true)
      }
    } catch (e) {
      showToast(`Stopped after ${processed} films (${found} found) — ${e.message}`, 7000)
    } finally {
      setBackfillingImdb(false)
    }
  }

  // همون مسیر دستی (لینک IMDb → Fetch → Apply → Save) برای همه‌ی فیلم‌های بی‌سال
  const handleFillMissingYears = async () => {
    setFillingYears(true)
    let processed = 0
    let fixed = 0
    let cursor = ''
    const changes = []
    let note = ''
    try {
      for (let batch = 0; batch < 500; batch++) {
        const res = await fetch(`/api/films/fill-missing-year?limit=3&after=${encodeURIComponent(cursor)}`, { method: 'POST' })
        const data = await res.json()
        if (!res.ok) throw new Error(data.error || 'Year lookup failed')
        processed += data.processed
        fixed += data.fixed
        changes.push(...(data.changes || []))
        if (data.quotaExceeded) {
          note = ' · OMDb daily limit reached, run again tomorrow'
          break
        }
        if (!data.processed || !data.nextCursor) break
        cursor = data.nextCursor
        showToast(`Filling missing years… ${fixed} fixed, ${data.remaining} left to check`, 60000)
        if (data.remaining === 0) break
      }
      showToast(`Years: fixed ${fixed} of ${processed} films${note}`, 7000)
    } catch (e) {
      showToast(`Stopped after ${processed} films (${fixed} fixed) — ${e.message}`, 7000)
    } finally {
      setFillingYears(false)
      setLastYearFill(changes.length ? changes : null)
      await loadAllFilmsUnfiltered()
      setMissingMode('year')
      setMissingImdbOpen(true)
    }
  }

  const handleUndoYearFill = async () => {
    if (!lastYearFill) return
    try {
      const res = await fetch('/api/films/undo-fill', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ changes: lastYearFill.map(({ id, fields }) => ({ id, fields })) }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Undo failed')
      showToast(`Reverted ${data.reverted} films`)
      setLastYearFill(null)
      await loadAllFilmsUnfiltered()
    } catch (e) {
      showToast(e.message)
    }
  }

  const handleEnrichCatalog = async () => {
    setEnrichingCatalog(true)
    let processed = 0
    let updated = 0

    const scopeQs = enrichScopeParams(section)
    const enrichUrl = `/api/films/enrich?limit=5${scopeQs ? `&${scopeQs}` : ''}`

    const fetchBatchWithRetry = async (attempts = 2) => {
      for (let i = 0; i <= attempts; i++) {
        try {
          const res = await fetch(enrichUrl, { method: 'POST' })
          const data = await res.json()
          if (!res.ok) throw new Error(data.error || 'metadata enrichment failed')
          return data
        } catch (err) {
          if (i === attempts) throw err
          // یه دفعه شکست خورد (مثلاً OMDb موقتاً کند بود) — یه لحظه صبر و دوباره امتحان،
          // به‌جای این‌که کل عملیات رو بندازیم دور
          await new Promise((r) => setTimeout(r, 800))
        }
      }
    }

    try {
      let remaining = null
      let hitQuota = false
      let apiError = null
      for (let batch = 0; batch < 300; batch++) {
        const data = await fetchBatchWithRetry()
        processed += data.processed
        updated += data.updated
        remaining = data.remaining
        if (data.quotaExceeded) {
          hitQuota = true
          break
        }
        // اگه enrichBatch به خاطر یه خطای واقعی OMDb (کلید نامعتبر، مشکل سرویس)
        // زودتر متوقف شده، بدون این چک، این حلقه تا ۳۰۰ بار پشت‌سرهم همون
        // خطا رو می‌گرفت بدون این‌که remaining هیچ‌وقت کم بشه — انگار گیر کرده.
        if (data.apiError) {
          apiError = data.apiError
          break
        }
        if (data.remaining === 0 || data.processed === 0) break
      }
      if (hitQuota) {
        showToast(
          `Updated ${updated} of ${processed} films — hit OMDb's daily free-tier limit (1000 requests/day). ` +
            `${remaining} films still need enrichment; a daily auto-retry is scheduled, or try again tomorrow.`,
          9000
        )
      } else if (apiError) {
        showToast(`Stopped after ${processed} films — OMDb error: ${apiError}. ${remaining} films still need enrichment.`, 9000)
      } else {
        showToast(`Metadata complete · updated ${updated} of ${processed} films`)
      }
      loadFilms()
      refreshMeta()
      loadAllFilmsUnfiltered()
      refreshEnrichRemaining()
    } catch (e) {
      showToast(`Stopped after ${processed} films — ${e.message}. Click "Fill missing details" again to resume.`, 7000)
      loadFilms()
      refreshMeta()
      loadAllFilmsUnfiltered()
      refreshEnrichRemaining()
    } finally {
      setEnrichingCatalog(false)
    }
  }

  // نظرات/امتیازهای شخصیِ کاربر رو از فید RSS عمومیِ لترباکسش می‌گیره و روی
  // فیلم‌های همنام آرشیو (با تطبیق عنوان+سال) می‌ذاره. یوزرنیم قبلی رو
  // توی localStorage نگه می‌داریم که هر بار مجبور به تایپ دوباره‌ش نباشه.
  const handleSyncLetterboxd = async () => {
    const savedUsername = localStorage.getItem('fa_letterboxd_username') || ''
    const username = window.prompt('Letterboxd username:', savedUsername)
    if (!username || !username.trim()) return
    localStorage.setItem('fa_letterboxd_username', username.trim())

    showToast('Syncing Letterboxd reviews…')
    try {
      const res = await fetch('/api/letterboxd-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim() }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Letterboxd sync failed')
      showToast(`Letterboxd sync: ${data.matched} matched, ${data.unmatched} not in archive (of ${data.processed} recent diary entries)`, 7000)
      loadFilms()
      loadAllFilmsUnfiltered()
    } catch (e) {
      showToast(e.message)
    }
  }

  // «چند فصل از این سریال تا الان ساخته شده» رو از TVMaze می‌گیره (نه اینکه
  // چند فصلش رو داریم؛ همون totalSeasonsProduced که توی صفحه‌ی فیلم کنار
  // فصل‌های موجود نشون داده می‌شه). فقط سریال‌هایی که این عدد رو ندارن.
  const [fetchingSeasonCounts, setFetchingSeasonCounts] = useState(false)
  const handleFetchSeasonCounts = async () => {
    setFetchingSeasonCounts(true)
    let processed = 0
    let updated = 0
    try {
      for (let batch = 0; batch < 100; batch++) {
        const res = await fetch('/api/films/season-counts?limit=10', { method: 'POST' })
        const data = await res.json()
        if (!res.ok) throw new Error(data.error || 'season count fetch failed')
        processed += data.processed
        updated += data.updated
        if (data.remaining === 0 || data.processed === 0) break
      }
      showToast(`Season counts: found for ${updated} of ${processed} series checked`, 7000)
      loadFilms()
      loadAllFilmsUnfiltered()
    } catch (e) {
      showToast(e.message)
    } finally {
      setFetchingSeasonCounts(false)
    }
  }

  // فیلم‌های همین صفحه بسته به این‌که کدوم بخش (فیزیکی/دیجیتال-فیلم/
  // دیجیتال-سریال) رو انتخاب کرده باشیم، محدود می‌شن
  // useMemo: این فیلتر و همه‌ی موارد allFilmsUnfiltered زیرش قبلاً هر
  // رندر (مثلاً هر keystroke تو سرچ) دوباره کامل روی کل آرشیو اجرا می‌شدن؛
  // الان فقط وقتی dependency واقعاً عوض بشه دوباره حساب می‌شن.
  // فیلم‌های همین صفحه: قبلاً اینجا از روی allFilms (کل بخش، از پیش
  // دانلودشده) فیلتر و slice می‌شد. الان films خودش از سرور، از قبل فقط
  // مال همین بخش و همین صفحه‌ست (mediaType/itemType/limit/offset تو
  // loadFilms ست می‌شن)، پس فیلتر/slice دوباره لازم نیست.
  // کرایتریون فقط روی رکورد فیزیکی ثبت می‌شه؛ نسخه‌ی دیجیتال همون فیلم هم
  // باید نشونش رو بگیره (فیلد جدا، تا موقع ادیت تو رکورد دیجیتال ذخیره نشه).
  // کلید یکسان‌سازی نسخه‌های یک فیلم: اول imdbId (عنوان بلوری/دیجیتال ممکنه فرق کنه)، وگرنه عنوان+سال
  const filmKey = (f) => (f.imdbId ? `tt:${f.imdbId}` : `${(f.title || '').trim().toLowerCase()}::${f.year || ''}`)
  const criterionKeys = useMemo(
    () =>
      new Set(
        allFilmsUnfiltered
          .filter((f) => f.mediaType !== 'digital' && f.criterion)
          .map((f) => filmKey(f))
      ),
    [allFilmsUnfiltered]
  )
  const sectionFilms = films
  const pageCount = Math.max(1, Math.ceil((totalCount ?? films.length) / PAGE_SIZE))
  const visibleFilms = useMemo(
    () =>
      films.map((f) =>
        f.mediaType === 'digital' && !f.criterion &&
        criterionKeys.has(filmKey(f))
          ? { ...f, criterionViaCopy: true }
          : f
      ),
    [films, criterionKeys]
  )

  // کلیدهای فیلم‌هایی که نسخه‌ی فیزیکی بلوری‌شون توی آرشیو موجوده؛ برای
  // نشون‌دادن نشان «بلوری هم داره» روی کارت‌های دیجیتال همون فیلم
  const blurayKeys = useMemo(
    () =>
      new Set(
        allFilmsUnfiltered
          .filter((f) => f.mediaType !== 'digital')
          .map((f) => filmKey(f))
      ),
    [allFilmsUnfiltered]
  )
  const hasBlurayCopy = (f) =>
    f.mediaType === 'digital' && blurayKeys.has(filmKey(f))
  // برعکسش: کلیدهای فیلم‌هایی که نسخه‌ی دیجیتال هم دارن، برای نشون‌دادن نشان
  // «دیجیتال هم داره» روی کارت‌های بلوری همون فیلم/سریال
  const digitalKeys = useMemo(
    () =>
      new Set(
        allFilmsUnfiltered
          .filter((f) => f.mediaType === 'digital')
          .map((f) => filmKey(f))
      ),
    [allFilmsUnfiltered]
  )
  const hasDigitalCopy = (f) =>
    f.mediaType !== 'digital' && digitalKeys.has(filmKey(f))

  // نسخه‌ی مقابل (فیزیکی/دیجیتال) همون فیلم رو برمی‌گردونه — برای نشون‌دادن
  // لوکیشن نسخه‌ی دیگه (قفسه یا هارد) کنار بج «هم داره»، نه فقط خود بولین.
  const { physicalByKey, digitalByKey } = useMemo(() => {
    const physicalByKey = {}
    const digitalByKey = {}
    for (const f of allFilmsUnfiltered) {
      const key = filmKey(f)
      if (f.mediaType === 'digital') {
        ;(digitalByKey[key] = digitalByKey[key] || []).push(f)
      } else {
        ;(physicalByKey[key] = physicalByKey[key] || []).push(f)
      }
    }
    return { physicalByKey, digitalByKey }
  }, [allFilmsUnfiltered])

  const findSiblingFilm = (f) => {
    if (!f) return null
    const key = filmKey(f)
    const candidates = f.mediaType === 'digital' ? physicalByKey[key] : digitalByKey[key]
    if (!candidates || !candidates.length) return null
    if (candidates.length === 1) return candidates[0]

    // چند کاندید با اسم+سال یکی — اول کارگردان رو چک کن (اشتراک حداقل یه نفر)
    const myDirectors = normNames(f.director)
    const byDirector = candidates.filter((c) => normNames(c.director).some((d) => myDirectors.includes(d)))
    if (byDirector.length === 1) return byDirector[0]
    const pool = byDirector.length ? byDirector : candidates

    // هنوز مبهمه (یا کارگردان کمکی نکرد) — دنبال اشتراک بازیگر بگرد
    let myCast = []
    try {
      myCast = normNames(Array.isArray(f.cast) ? f.cast.join(',') : JSON.parse(f.cast || '[]').join(','))
    } catch {
      myCast = normNames(f.cast)
    }
    const byCast = pool.filter((c) => {
      let cCast = []
      try {
        cCast = normNames(Array.isArray(c.cast) ? c.cast.join(',') : JSON.parse(c.cast || '[]').join(','))
      } catch {
        cCast = normNames(c.cast)
      }
      return cCast.some((name) => myCast.includes(name))
    })
    if (byCast.length) return byCast[0]

    // هنوز هم شبهه‌ست — به‌جای حدس اشتباه، همون اولین کاندید رو برگردون
    // (رفتار قبلی)، ولی این حالت باید نادر باشه.
    return pool[0]
  }
  // نمای تقسیم‌شده (پنل جزئیات + گرید) فقط توی حالت Thumbnails و روی صفحه‌ی
  // عریض (دسکتاپ/تبلت)؛ توی موبایل و حالت List همون مودال قبلی می‌مونه.
  // نمای «split» (پنل جزئیات نصفه‌صفحه کنار گرید) به درخواست کاربر غیرفعال شد؛
  // حالا همیشه از همون مودال کامل و وسط‌چین استفاده می‌شه، مثل جاهای دیگه‌ی اپ.
  const useSplitView = false

  // در یک پیمایش، هم شمارنده‌ها و هم فهرست پوسترهای همه‌ی بخش‌ها آماده می‌شوند.
  const { counts, homePosters, digitalPosters, physicalPosters, physicalSeriesPosters, digitalMoviePosters, digitalSeriesPosters } =
    useMemo(() => summarizeArchive(allFilmsUnfiltered), [allFilmsUnfiltered])
  const folderCounts = allFilmsUnfiltered.length ? counts : serverCounts
  useEffect(() => {
    if (allFilmsUnfiltered.length) saveCounts({ ...savedCounts(), ...counts })
  }, [allFilmsUnfiltered, counts])
  const sectionPosters =
    section === 'physical'
      ? physicalPosters
      : section === 'physical-series'
      ? physicalSeriesPosters
      : section === 'digital-movie'
      ? digitalMoviePosters
      : digitalSeriesPosters

  const gridHeading =
    section === 'physical'
      ? 'Blu-ray Movies'
      : section === 'physical-series'
      ? 'Blu-ray Series'
      : section === 'digital-movie'
      ? 'Digital Movies'
      : section === 'digital-series'
      ? 'Digital Series'
      : null

  return (
    <div className="app">
      {toast && <div className="toast">{toast}</div>}

      {!section ? (
        <>
          <FolderNav
            counts={folderCounts}
            posters={homePosters}
            allFilms={allFilmsUnfiltered}
            onOpenFilm={(film) => setSelected(film)}
            onSelectPhysical={() => changeSection('physical')}
            onSelectPhysicalSeries={() => changeSection('physical-series')}
            onSelectDigitalType={(type) => changeSection(type === 'series' ? 'digital-series' : 'digital-movie')}
            onSelectSpecialCollections={() => changeSection('special-collections')}
            onOpenBookshelf={() => setShowLocationBrowser('wall')}
            onOpenDriveBrowser={() => setShowDriveBrowser(true)}
            onSelectInsights={() => changeSection('insights')}
            onSelectDiscover={() => changeSection('discover')}
            onSelectManagement={() => { setManagementTab(null); changeSection('management') }}
            isAdmin={isAdmin}
            onSelectGallery={() => changeSection('gallery')}
            onSelectCinemaNews={() => changeSection('cinema-news')}
          />
          {selected && (
            <FilmModal
              film={selected}
              films={allFilmsUnfiltered}
              hasBluray={hasBlurayCopy(selected)}
              siblingFilm={findSiblingFilm(selected)}
              hasDigital={hasDigitalCopy(selected)}
              onNavigate={(film) => setSelected(film)}
              onSelectPerson={openPersonFromFilm}
              onManageLoan={guardedLoan}
              onRateFilm={guardedRate}
              onSaveSeasonDrive={guardedSeasonDrive}
              onEdit={guardedEdit}
              onShowOnShelf={showOnShelf}
              onClose={closeFilmModal}
            />
          )}
          {selectedPerson && (
            <PersonModal
              personName={selectedPerson}
              allFilms={allFilmsUnfiltered}
              hasBluray={hasBlurayCopy}
              hasDigital={hasDigitalCopy}
              onSelectFilm={openFilmFromPerson}
              onSelectPerson={(name) => setSelectedPerson(name)}
              onClose={closePersonModal}
            />
          )}
          {editing && (
            <EditModal
              film={editing}
              onClose={() => setEditing(null)}
              existingFilms={allFilmsUnfiltered}
          onSave={(patch) => handleSaveFilm(editing.id, patch)}
              onAutofill={() => handleAutofillFilm(editing.id)}
              onDelete={handleDeleteFilm}
            />
          )}
        </>
      ) : section === 'special-collections' ? (
        <Suspense fallback={<div className="status">Loading...</div>}>
          <SpecialCollectionsPage onBack={() => changeSection(null)} />
        </Suspense>
      ) : section === 'discover' ? (
        <Suspense fallback={<div className="status">Loading…</div>}>
          <DiscoverHub
            films={allFilmsUnfiltered}
            onBack={() => changeSection(null)}
            onOpen={discoverNav}
          />
        </Suspense>
      ) : ['year-in-film','movements'].includes(section) ? (
        <>
          <div className="discover-page">
            <div className="dashboard-topbar discover-page-back">
              <button type="button" className="btn" onClick={() => changeSection('discover')}>
                ← Back
              </button>
              <ThemeToggle />
            </div>
            <div className="discover-menu-bar">
              <DiscoverMenu current={section === 'year-in-film' ? 'year' : 'movements'} onSelect={discoverNav} />
            </div>
            <Suspense fallback={<div className="status">Loading…</div>}>
              <DiscoverPanel
                films={allFilmsUnfiltered}
                onOpenFilm={(film) => setSelected(film)}
                only={section === 'year-in-film' ? 'year' : 'tags'}
                title={section === 'year-in-film' ? 'The Year in Film' : 'Movements & Cult'}
              />
            </Suspense>
          </div>
          {selected && (
            <FilmModal
              film={selected}
              films={allFilmsUnfiltered}
              hasBluray={hasBlurayCopy(selected)}
              siblingFilm={findSiblingFilm(selected)}
              hasDigital={hasDigitalCopy(selected)}
              onNavigate={(film) => setSelected(film)}
              onSelectPerson={openPersonFromFilm}
              onManageLoan={guardedLoan}
              onRateFilm={guardedRate}
              onSaveSeasonDrive={guardedSeasonDrive}
              onEdit={guardedEdit}
              onShowOnShelf={showOnShelf}
              onClose={closeFilmModal}
            />
          )}
          {selectedPerson && (
            <PersonModal
              personName={selectedPerson}
              allFilms={allFilmsUnfiltered}
              hasBluray={hasBlurayCopy}
              hasDigital={hasDigitalCopy}
              onSelectFilm={openFilmFromPerson}
              onSelectPerson={(name) => setSelectedPerson(name)}
              onClose={closePersonModal}
            />
          )}
        </>
      ) : section === 'gallery' ? (
        <>
          <Suspense fallback={<div className="status" style={{ position: 'fixed', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#0a0a0c', color: '#eee', zIndex: 10 }}>Loading gallery…</div>}>
            <GallerySphere
              films={allFilmsUnfiltered}
              onBack={() => changeSection(null)}
              onOpenFilm={(film) => setSelected(film)}
            />
          </Suspense>
          {selected && (
            <FilmModal
              film={selected}
              films={allFilmsUnfiltered}
              hasBluray={hasBlurayCopy(selected)}
              siblingFilm={findSiblingFilm(selected)}
              hasDigital={hasDigitalCopy(selected)}
              onNavigate={(film) => setSelected(film)}
              onSelectPerson={openPersonFromFilm}
              onManageLoan={guardedLoan}
              onRateFilm={guardedRate}
              onSaveSeasonDrive={guardedSeasonDrive}
              onEdit={guardedEdit}
              onShowOnShelf={showOnShelf}
              onClose={closeFilmModal}
            />
          )}
        </>
      ) : section === 'cinema-news' ? (
        <>
          <Suspense fallback={<div className="dashboard-panel-loading">Loading…</div>}>
            <CinemaNewsPage
              onBack={() => changeSection(null)}
              onSelectPerson={(name) => setSelectedPerson(name)}
              theme={theme}
              setTheme={setTheme}
              films={allFilmsUnfiltered}
            />
          </Suspense>
          {selected && (
            <FilmModal
              film={selected}
              films={allFilmsUnfiltered}
              hasBluray={hasBlurayCopy(selected)}
              siblingFilm={findSiblingFilm(selected)}
              hasDigital={hasDigitalCopy(selected)}
              onNavigate={(film) => setSelected(film)}
              onSelectPerson={openPersonFromFilm}
              onManageLoan={guardedLoan}
              onRateFilm={guardedRate}
              onSaveSeasonDrive={guardedSeasonDrive}
              onEdit={guardedEdit}
              onShowOnShelf={showOnShelf}
              onClose={closeFilmModal}
            />
          )}
          {selectedPerson && (
            <PersonModal
              personName={selectedPerson}
              allFilms={allFilmsUnfiltered}
              hasBluray={hasBlurayCopy}
              hasDigital={hasDigitalCopy}
              onSelectFilm={openFilmFromPerson}
              onSelectPerson={(name) => setSelectedPerson(name)}
              onClose={closePersonModal}
            />
          )}
        </>
      ) : ['dashboard', 'insights', 'shopping', 'discover-view', 'management'].includes(section) ? (
        <>
          <DashboardPanel
            key={section}
            mode={section === 'discover-view' ? 'discover' : section === 'management' ? 'management' : 'insights'}
            initialTab={section === 'discover-view' ? discoverTab : section === 'management' ? managementTab : section === 'shopping' ? 'sc-missing' : undefined}
            canOrder={!isGuest}
            archivePending={archivePending}
            retryArchive={loadAllFilmsUnfiltered}
            onDiscoverNav={discoverNav}
            onOpenShelves={() => setShowLocationBrowser('section')}
            onOpenDrives={() => setShowDriveBrowser(true)}
            films={allFilmsUnfiltered}
            onBack={() => changeSection(section === 'discover-view' ? 'discover' : null)}
            onOpenFilm={(film) => setSelected(film)}
            onOpenPerson={(name) => setSelectedPerson(name)}
            theme={theme}
            setTheme={setTheme}
            isAdmin={isAdmin}
            onFilmsChanged={() => {
              loadFilms()
              loadAllFilmsUnfiltered()
            }}
          />
          {selected && (
            <FilmModal
              film={selected}
              films={allFilmsUnfiltered}
              hasBluray={hasBlurayCopy(selected)}
              siblingFilm={findSiblingFilm(selected)}
              hasDigital={hasDigitalCopy(selected)}
              onNavigate={(film) => setSelected(film)}
              onSelectPerson={openPersonFromFilm}
              onManageLoan={guardedLoan}
              onRateFilm={guardedRate}
              onSaveSeasonDrive={guardedSeasonDrive}
              onEdit={guardedEdit}
              onShowOnShelf={showOnShelf}
              onClose={closeFilmModal}
            />
          )}
          {selectedPerson && (
            <PersonModal
              personName={selectedPerson}
              allFilms={allFilmsUnfiltered}
              hasBluray={hasBlurayCopy}
              hasDigital={hasDigitalCopy}
              onSelectFilm={openFilmFromPerson}
              onSelectPerson={(name) => setSelectedPerson(name)}
              onClose={closePersonModal}
            />
          )}
        </>
      ) : (
        <>
      <PosterCollage posters={sectionPosters} count={16} fixed />

      <Header
        query={query}
        setQuery={setQuery}
        searchIn={searchIn}
        setSearchIn={setSearchIn}
        genre={genre}
        setGenre={setGenre}
        subject={subject}
        setSubject={setSubject}
        loanedOnly={loanedOnly}
        setLoanedOnly={setLoanedOnly}
        criterionOnly={criterionOnly}
        setCriterionOnly={setCriterionOnly}
        watched={watched}
        setWatched={setWatched}
        minRating={minRating}
        setMinRating={setMinRating}
        genres={genres}
        decade={decade}
        setDecade={setDecade}
        decades={decades}
        drive={drive}
        setDrive={setDrive}
        drives={drives}
        sort={sort}
        setSort={setSort}
        total={totalCount ?? sectionFilms.length}
        section={section}
        setSection={setSection}
        onImport={handleImport}
        onImportRatings={handleImportRatings}
        onAddFilm={() => setAdding('blank')}
        onAddViaPhoto={() => setPhotoScanOpen(true)}
        onAddFromText={() => setTextAddOpen(true)}
        onEnrichCatalog={handleEnrichCatalog}
        enrichScopeLabel={enrichScopeLabel(section)}
        enrichingCatalog={enrichingCatalog}
        enrichRemaining={enrichRemaining}
        onSyncLetterboxd={handleSyncLetterboxd}
        onFetchSeasonCounts={handleFetchSeasonCounts}
        fetchingSeasonCounts={fetchingSeasonCounts}
        onBackfillImdbIds={handleBackfillImdbIds}
        onShowMissingImdb={() => {
          setMissingMode('imdb')
          setMissingImdbOpen(true)
        }}
        onFillMissingYears={handleFillMissingYears}
        onShowMissingYear={() => {
          setMissingMode('year')
          setMissingImdbOpen(true)
        }}
        fillingYears={fillingYears}
        backfillingImdb={backfillingImdb}
        onOpenExport={() => {
          // به‌جای مودال جدای Export که تکراری بود، مستقیم می‌بره به تب
          // «Export & Backup» توی داشبورد — تنها جایی که خروجی‌ها ازونجا گرفته می‌شن.
          setManagementTab('export')
          changeSection('management')
        }}
        onOpenLocationBrowser={() => setShowLocationBrowser('section')}
        onOpenDriveBrowser={() => setShowDriveBrowser(true)}
        view={view}
        setView={setView}
        alpha={alpha}
        setAlpha={setAlpha}
        theme={theme}
        setTheme={setTheme}
        onGoToLibrary={() => changeSection(null)}
        page={page}
        pageCount={pageCount}
        setPage={setPage}
        showPagination={pageCount > 1 && !loading && sectionFilms.length > 0}
      />

      <main className="container">
        {loading ? (
          <div className="status">Loading films…</div>
        ) : sectionFilms.length === 0 ? (
          <div className="status empty-state">
            <span className="empty-icon">
              <IconArchive width={22} height={22} />
            </span>
            <p>
              {filtersActive
                ? 'No films match this combination of search and filters.'
                : section === 'physical'
                ? 'No physical films match here yet.'
                : section === 'physical-series'
                ? 'No physical (Blu-ray) series added yet.'
                : section === 'digital-movie'
                ? 'No digital movies added yet.'
                : 'No digital series added yet.'}
            </p>
            {filtersActive ? (
              <button type="button" className="btn btn-ghost empty-reset" onClick={resetFilters}>
                <IconClose width={14} height={14} /> Reset filters
              </button>
            ) : (
              <p className="empty-hint">
                {section === 'physical' || section === 'physical-series'
                  ? 'Use "Import Excel" or "+ Add Film" above to add titles.'
                  : 'Use "+ Add Film" above — it will be pre-filled for this section.'}
              </p>
            )}
          </div>
        ) : view === 'list' ? (
          <FilmList slotIndex={slotIndex} films={visibleFilms} onSelect={setSelected} onEdit={guardedEdit} hasBluray={hasBlurayCopy} hasDigital={hasDigitalCopy} />
        ) : useSplitView && selected ? (
          <div className="grid-split">
            <div className="grid-split-grid">
              {gridHeading && (
                <div className="grid-section-heading">
                  <span>{gridHeading}</span>
                </div>
              )}
              <FilmGrid slotIndex={slotIndex} films={visibleFilms} onSelect={setSelected} onToggleWatch={(film, patch) => handleSaveFilm(film.id, patch)} hasBluray={hasBlurayCopy} hasDigital={hasDigitalCopy} />
            </div>
            <div className="grid-split-detail">
              <FilmModal
                panel
                film={selected}
                films={sectionFilms}
                archiveFilms={allFilmsUnfiltered}
                hasBluray={hasBlurayCopy(selected)}
              siblingFilm={findSiblingFilm(selected)}
                hasDigital={hasDigitalCopy(selected)}
                onNavigate={(film) => setSelected(film)}
                onSelectPerson={openPersonFromFilm}
                onManageLoan={guardedLoan}
                onRateFilm={guardedRate}
                onSaveSeasonDrive={guardedSeasonDrive}
                onEdit={guardedEdit}
                onShowOnShelf={showOnShelf}
                onClose={closeFilmModal}
              />
            </div>
          </div>
        ) : (
          <>
            {gridHeading && (
              <div className="grid-section-heading">
                <span>{gridHeading}</span>
              </div>
            )}
            <FilmGrid slotIndex={slotIndex} films={visibleFilms} onSelect={setSelected} onToggleWatch={(film, patch) => handleSaveFilm(film.id, patch)} hasBluray={hasBlurayCopy} hasDigital={hasDigitalCopy} />
          </>
        )}
        {pageCount > 1 && !loading && (
          <div className="pagination">
            <button type="button" disabled={page === 1} onClick={() => setPage((p) => p - 1)}>← Previous</button>
            <span>Page <strong className="pagination-current">{page}</strong> of {pageCount}</span>
            <button type="button" disabled={page === pageCount} onClick={() => setPage((p) => p + 1)}>Next →</button>
          </div>
        )}
      </main>

      <footer className="footer">
        <Copyright />
      </footer>

      {selected && (!useSplitView || forceFilmOverlay) && (
        <FilmModal
          film={selected}
          films={shelfNavFilms || sectionFilms}
          archiveFilms={allFilmsUnfiltered}
          hasBluray={hasBlurayCopy(selected)}
              siblingFilm={findSiblingFilm(selected)}
          hasDigital={hasDigitalCopy(selected)}
          onNavigate={(film) => setSelected(film)}
          onSelectPerson={openPersonFromFilm}
          onManageLoan={guardedLoan}
          onRateFilm={guardedRate}
          onSaveSeasonDrive={guardedSeasonDrive}
          onEdit={guardedEdit}
          onShowOnShelf={showOnShelf}
          onClose={closeFilmModal}
        />
      )}

      {selectedPerson && (
        <PersonModal
          personName={selectedPerson}
          allFilms={allFilmsUnfiltered}
          hasBluray={hasBlurayCopy}
          hasDigital={hasDigitalCopy}
          onSelectFilm={openFilmFromPerson}
          onSelectPerson={(name) => setSelectedPerson(name)}
          onClose={closePersonModal}
        />
      )}

      {missingImdbOpen && (
        <MissingImdbModal
          // فقط فیلم‌های بخش فعلی (مثلاً تو Blu-ray فقط بلوری‌ها)
          films={(() => {
            const { mediaType, itemType } = sectionToMediaItemType(section)
            return allFilmsUnfiltered.filter(
              (f) =>
                (!mediaType || (f.mediaType === 'digital' ? 'digital' : 'physical') === mediaType) &&
                (!itemType || (f.itemType === 'series' ? 'series' : 'movie') === itemType)
            )
          })()}
          scopeLabel={enrichScopeLabel(section)}
          mode={missingMode}
          fixedChanges={missingMode === 'year' ? lastYearFill : null}
          onUndo={handleUndoYearFill}
          onClose={() => setMissingImdbOpen(false)}
          // کلیک: صفحه‌ی فیلم (از اونجا Edit هم هست)، نه مستقیم فرم ویرایش
          onEdit={(film) => {
            setMissingImdbOpen(false)
            setForceFilmOverlay(true)
            setSelected(film)
          }}
        />
      )}
      {importReview && (
        <ImportReviewModal
          flagged={importReview.flagged}
          total={importReview.count}
          newCount={importReview.newCount}
          onCancel={() => setImportReview(null)}
          onConfirm={(decisions) => {
            const { file } = importReview
            setImportReview(null)
            runImport(file, decisions)
          }}
        />
      )}
      {loanFilm && (
        <LoanModal
          film={loanFilm}
          onClose={() => setLoanFilm(null)}
          onSaveLoan={(id, patch) => handleSaveFilm(id, patch)}
        />
      )}

      {photoScanOpen && (
        <Suspense fallback={<div className="dashboard-panel-loading">Loading…</div>}>
          <PhotoScanModal
            onClose={() => setPhotoScanOpen(false)}
            onAddFilm={handleAddFilm}
            defaultMediaType={section === 'digital-movie' || section === 'digital-series' ? 'digital' : 'physical'}
            existingFilms={allFilmsUnfiltered}
          />
        </Suspense>
      )}

      {textAddOpen && (
        <Suspense fallback={<div className="dashboard-panel-loading">Loading…</div>}>
          <TextAddModal
            onClose={() => setTextAddOpen(false)}
            onAddFilm={handleAddFilm}
            onAddCopy={async (existingFilm, { criterion = false } = {}) => {
              const copies = (existingFilm.copies || 1) + 1
              const patch = { copies }
              if (criterion) {
                patch.criterion = true
                patch.criterionCopies = (existingFilm.criterion ? existingFilm.criterionCopies || 1 : 0) + 1
              }
              if (!(await handleSaveFilm(existingFilm.id, patch))) throw new Error('copy failed')
              showToast(`“${existingFilm.title}” — now ${copies} copies owned${criterion ? ` (${patch.criterionCopies} Criterion)` : ''}`)
            }}
            existingFilms={physicalFilms.length ? physicalFilms : allFilmsUnfiltered}
          />
        </Suspense>
      )}

      {adding && (
        <EditModal
          film={{
            mediaType: section === 'digital-movie' || section === 'digital-series' ? 'digital' : 'physical',
            itemType: section === 'digital-series' || section === 'physical-series' ? 'series' : 'movie',
          }}
          startWithLink={adding === 'link'}
          existingFilms={allFilmsUnfiltered}
          onOpenExisting={(existingFilm) => {
            setAdding(false)
            setForceFilmOverlay(true)
            setSelected(existingFilm)
          }}
          onAddCopy={async (existingFilm, { criterion = false } = {}) => {
            const copies = (existingFilm.copies || 1) + 1
            const patch = { copies }
            // نسخه‌ی تازه Criterion بود: تعداد Criterionها هم یکی زیاد می‌شه
            // (فیلم قبلاً Criterion نبود → ۱؛ بود → قبلی + ۱)
            if (criterion) {
              patch.criterion = true
              patch.criterionCopies = (existingFilm.criterion ? existingFilm.criterionCopies || 1 : 0) + 1
            }
            if (!(await handleSaveFilm(existingFilm.id, patch))) return
            setAdding(false)
            loadAllFilmsUnfiltered()
            showToast(`“${existingFilm.title}” — now ${copies} copies owned${criterion ? ` (${patch.criterionCopies} Criterion)` : ''}`)
          }}
          onClose={() => setAdding(false)}
          onSave={handleAddFilm}
        />
      )}

      {editing && (
        <EditModal
          film={editing}
          onClose={() => setEditing(null)}
          existingFilms={allFilmsUnfiltered}
          onSave={(patch) => handleSaveFilm(editing.id, patch)}
          onAutofill={() => handleAutofillFilm(editing.id)}
          onDelete={handleDeleteFilm}
        />
      )}
        </>
      )}

      {/* داشبورد، Year in Film، Gallery و Cinema News فرم ویرایش خودشون رو
          نداشتن؛ دکمه‌ی Edit کارت فیلم اونجا کاری نمی‌کرد و فرم بعداً تو صفحه‌ی
          کارت‌ها باز می‌شد. */}
      {editing && ['dashboard', 'insights', 'shopping', 'discover', 'discover-view', 'management', 'year-in-film', 'movements', 'gallery', 'cinema-news', 'special-collections'].includes(section) && (
        <EditModal
          film={editing}
          onClose={() => setEditing(null)}
          existingFilms={allFilmsUnfiltered}
          onSave={(patch) => handleSaveFilm(editing.id, patch)}
          onAutofill={() => handleAutofillFilm(editing.id)}
          onDelete={handleDeleteFilm}
        />
      )}
      {loanFilm && ['dashboard', 'insights', 'shopping', 'discover', 'discover-view', 'management', 'year-in-film', 'movements', 'gallery', 'cinema-news', 'special-collections'].includes(section) && (
        <LoanModal film={loanFilm} onClose={() => setLoanFilm(null)} onSaveLoan={(id, patch) => handleSaveFilm(id, patch)} />
      )}

      {showLocationBrowser && (
        <Suspense fallback={<div className="dashboard-panel-loading">Loading…</div>}>
          <LocationBrowserModal
            initialView={showLocationBrowser === 'wall' ? 'wall' : 'section'}
            focusFilm={shelfFocus}
            films={physicalFilms.length ? physicalFilms : allFilmsUnfiltered}
            canEdit={!isGuest && !isViewer}
            onSelectFilm={(film) => {
              setForceFilmOverlay(true)
              setShelfNavFilms((physicalFilms.length ? physicalFilms : allFilmsUnfiltered).filter((f) => f.mediaType !== 'digital'))
              setSelected(film)
            }}
            onFilmsChanged={loadAllFilmsUnfiltered}
            onClose={() => {
              setShowLocationBrowser(false)
              setShelfFocus(null)
              if (personAfterShelf) setSelectedPerson(personAfterShelf)
              setPersonAfterShelf(null)
            }}
          />
        </Suspense>
      )}

      {showDriveBrowser && (
        <Suspense fallback={<div className="dashboard-panel-loading">Loading…</div>}>
          <DriveBrowserModal
            films={allFilmsUnfiltered}
            canEdit={!isGuest && !isViewer}
            onSelectFilm={(film) => {
              setForceFilmOverlay(true)
              setSelected(film)
            }}
            onFilmsChanged={loadAllFilmsUnfiltered}
            onClose={() => setShowDriveBrowser(false)}
          />
        </Suspense>
      )}

    </div>
  )
}
