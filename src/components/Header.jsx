import { clearArchive } from '../utils/archiveStore.js'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import AlphabetBar from './AlphabetBar.jsx'
import { useAuth } from '../context/AuthContext.jsx'
import {
  IconSearch,
  IconUpload,
  IconDownload,
  IconSun,
  IconMoon,
  IconSparkles,
  IconArchive,
  IconDisc,
  IconClapper,
  IconBookshelf,
  IconPin,
  IconCamera,
  IconHardDrive,
} from './icons.jsx'

function IconHamburger(props) {
  return (
    <svg width={props.width || 18} height={props.height || 18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
      <path d="M4 6h16M4 12h16M4 18h16" />
    </svg>
  )
}

function getPageNumbers(page, pageCount) {
  const delta = 1
  const range = []
  const withDots = []
  for (let i = 1; i <= pageCount; i++) {
    if (i === 1 || i === pageCount || (i >= page - delta && i <= page + delta)) {
      range.push(i)
    }
  }
  let prev
  for (const i of range) {
    if (prev !== undefined && i - prev > 1) withDots.push('…')
    withDots.push(i)
    prev = i
  }
  return withDots
}

function IconFilter(props) {
  return (
    <svg width={props.width || 15} height={props.height || 15} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 5h16M7 12h10M10 19h4" />
    </svg>
  )
}

export default function Header({
  query,
  setQuery,
  searchIn,
  setSearchIn,
  genre,
  setGenre,
  genres,
  subject,
  setSubject,
  loanedOnly,
  setLoanedOnly,
  criterionOnly,
  setCriterionOnly,
  watched,
  setWatched,
  minRating,
  setMinRating,
  decade,
  setDecade,
  decades,
  drive,
  setDrive,
  drives,
  sort,
  setSort,
  total,
  section,
  setSection,
  onImport,
  onImportRatings,
  onAddFilm,
  onAddViaPhoto,
  onAddFromText,
  onEnrichCatalog,
  enrichingCatalog,
  enrichRemaining,
  enrichScopeLabel,
  onOpenExport,
  onOpenLocationBrowser,
  onOpenDriveBrowser,
  onSyncLetterboxd,
  onFetchSeasonCounts,
  fetchingSeasonCounts,
  onBackfillImdbIds,
  onShowMissingImdb,
  backfillingImdb,
  onFillMissingYears,
  onShowMissingYear,
  fillingYears,
  view,
  setView,
  alpha,
  setAlpha,
  theme,
  setTheme,
  onGoToLibrary,
  page,
  pageCount,
  setPage,
  showPagination,
}) {
  const fileRef = useRef(null)
  const ratingsFileRef = useRef(null)
  const filtersWrapRef = useRef(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [filtersOpen, setFiltersOpen] = useState(false)
  // فیلتر تم (موضوع از Wikidata). فهرست فقط بار اولی که پنل فیلتر باز می‌شه
  // گرفته می‌شه. متن تایپ‌شده فقط وقتی اعمال می‌شه که دقیقاً یکی از تم‌ها باشه،
  // تا با هر حرف یه درخواست بی‌نتیجه به سرور نره.
  const [themes, setThemes] = useState(null)
  const [themeInput, setThemeInput] = useState(subject || '')
  useEffect(() => {
    setThemeInput(subject || '')
  }, [subject])
  useEffect(() => {
    if (!filtersOpen || themes) return
    fetch('/api/themes')
      .then((r) => r.json())
      .then((data) => setThemes(Array.isArray(data) ? data : []))
      .catch(() => setThemes([]))
  }, [filtersOpen, themes])
  const themeLabels = themes ? new Set(themes.map((t) => t.label)) : null
  const applyTheme = (value) => {
    setThemeInput(value)
    if (!value) {
      setSubject('')
    } else if (themeLabels?.has(value)) {
      setSubject(value)
      setFiltersOpen(false)
    }
  }
  const [azOpen, setAzOpen] = useState(false)
  const [condensed, setCondensed] = useState(false)
  const [jumpValue, setJumpValue] = useState('')
  const { user, isGuest, isViewer, isAdmin, logout, openLogin, setAdminOpen } = useAuth()

  // برای مهمان‌ها، به‌جای اجرای عملیات نوشتنی، مدال ورود باز می‌شه.
  const guarded = (fn) => () => {
    if (isGuest) {
      openLogin()
      return
    }
    fn()
  }

  // موقع اسکرول به پایین، هدر جمع‌وجورتر بشه (زیرعنوان‌ها مخفی، پدینگ کمتر)
  // تا فضای بیشتری به محتوا بده. همچنین اگه پنل فیلتر/منو/A-Z باز بود، با
  // اسکرول بسته بشه — وگرنه رو پوسترها معلق می‌مونه و جلوی دیدشون رو می‌گیره.
  // وقتی منو/فیلتر/A-Z بازه، هیچ تغییری در هدر (condensed) و بستنِ پنل با
  // اسکرول نباید بشه؛ وگرنه روی آیفون با جمع شدن نوار آدرس، پنل همون لحظه
  // بسته یا جابه‌جا می‌شه («میپره»).
  const popoverOpenRef = useRef(false)
  useEffect(() => {
    popoverOpenRef.current = menuOpen || filtersOpen || azOpen
  }, [menuOpen, filtersOpen, azOpen])

  useEffect(() => {
    let lastY = window.scrollY
    const onScroll = () => {
      const y = window.scrollY
      if (popoverOpenRef.current) return
      // موبایل‌ها با جمع‌شدن نوار آدرس (که حتی با یه تپ ساده رو صفحه هم
      // اتفاق می‌افته) یه اسکرول جعلی چندپیکسلی می‌فرستن — اگه بدون آستانه
      // این رو «اسکرول واقعی» حساب کنیم، دقیقاً همون تپی که منو رو باز
      // می‌کنه می‌تونه بلافاصله ببندتش یا با تغییر condensed (که ارتفاع
      // هدر رو عوض می‌کنه و پنل موبایل موقعیتش به همون ارتفاع وابسته‌ست)
      // باعث بشه پنل بپره.
      if (Math.abs(y - lastY) < 8) return
      lastY = y
      setCondensed(y > 40)
      setFiltersOpen(false)
      setMenuOpen(false)
      setAzOpen(false)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  // وقتی یکی از این پنل‌های موبایل (منو/فیلتر/A-Z) بازه، اسکرول صفحه‌ی
  // پشتش رو قفل می‌کنیم. بدون این، اسکرول کردن با انگشت داخل خودِ پنل
  // (که طولانی‌تر از صفحه‌ست و باید توش اسکرول کرد) گاهی به صفحه‌ی پشتی هم
  // سرایت می‌کنه — همون اسکرولِ پشتی توسط useEffect بالا «اسکرول واقعی»
  // حساب می‌شه و بلافاصله پنل رو می‌بنده یا با عوض کردن condensed
  // (ارتفاع هدر) باعث می‌شه پنل بپره، دقیقاً وسط اسکرول کردن کاربر.
  useEffect(() => {
    if (!menuOpen && !filtersOpen && !azOpen) return
    const { overflow } = document.body.style
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = overflow
    }
  }, [menuOpen, filtersOpen, azOpen])

  // کلیک بیرون از پنل فیلتر — پنل رو ببند (قبلاً فقط با اسکرول بسته می‌شد،
  // با کلیک بیرون باز می‌موند و رو صفحه معلق می‌شد).
  useEffect(() => {
    const onDocClick = (e) => {
      if (filtersOpen && filtersWrapRef.current && !filtersWrapRef.current.contains(e.target)) {
        setFiltersOpen(false)
      }
    }
    document.addEventListener('mousedown', onDocClick)
    return () => document.removeEventListener('mousedown', onDocClick)
  }, [filtersOpen])

  const onFile = (e) => {
    const file = e.target.files?.[0]
    if (file) onImport(file)
    e.target.value = ''
  }

  const onRatingsFile = (e) => {
    const file = e.target.files?.[0]
    if (file) onImportRatings(file)
    e.target.value = ''
  }

  // فقط منو و A-Z با کلیک بیرون بسته بشن. پنل فیلتر با انتخاب هر فیلتر
  // (onChange هر select) خودش بسته می‌شه؛ جدا از این، با کلیک دوباره روی
  // دکمه‌ی Filters هم toggle می‌شه.
  const anyBackdropPopoverOpen = menuOpen || azOpen
  const closeAllPopovers = () => {
    setMenuOpen(false)
    setAzOpen(false)
  }

  return (
    <header className={condensed ? 'header header-condensed' : 'header'}>
      {anyBackdropPopoverOpen &&
        // .header داره backdrop-filter داره که یه containing block جدید برای
        // فرزندهای position:fixed می‌سازه — بدون پورتال، این بک‌دراپ فقط باکس
        // خودِ هدر رو می‌پوشوند (نه کل صفحه)، برای همین کلیک روی هر چیزی زیر
        // هدر (مثلاً یه پوستر) منو رو نمی‌بست.
        createPortal(<div className="menu-backdrop" onClick={closeAllPopovers} />, document.body)}

      <div className="container header-inner">
        <div className="header-brand-group">
        <button type="button" className="brand brand-clickable" onClick={onGoToLibrary} title="Back to Library">
          <img src="/logo.png" alt="Cinefilm Archive" className="brand-logo" />
          <div className="brand-text">
            <div className="brand-title-row">
              <h1 className="brand-title text-shine">CINEFILM ARCHIVE</h1>
            </div>
            <p className="brand-meta">
              <span className="brand-owner">Alireza Mazlaghani</span>
            </p>
          </div>
        </button>
        <div className="brand-section-info">
          <div className={`section-badge section-badge-${section === 'digital-movie' || section === 'digital-series' ? 'digital' : 'physical'}`}>
            {section === 'digital-movie' ? (
              <>
                <IconClapper width={13} height={13} /> Digital Movies
              </>
            ) : section === 'digital-series' ? (
              <>
                <IconBookshelf width={13} height={13} /> Digital Series
              </>
            ) : section === 'physical-series' ? (
              <>
                <IconDisc width={13} height={13} /> Blu-ray Series
              </>
            ) : (
              <>
                <IconArchive width={13} height={13} /> Blu-ray Movies
              </>
            )}
          </div>
          <p className="brand-sub-count">
            {total}{' '}
            {section === 'digital-movie'
              ? 'digital movies'
              : section === 'digital-series'
              ? 'digital series'
              : section === 'physical-series'
              ? 'Blu-ray series'
              : 'physical films'}
          </p>
        </div>
        </div>

        <div className="actions">
          <div className="filters-wrap" ref={filtersWrapRef}>
            <button
              type="button"
              className="btn btn-ghost filters-toggle"
              onClick={() => {
                setFiltersOpen((v) => !v)
                setMenuOpen(false)
                setAzOpen(false)
              }}
              aria-expanded={filtersOpen}
              title="Filters"
            >
              <IconFilter width={14} height={14} /> <span className="btn-label">Filters</span>
            </button>

            <div className={filtersOpen ? 'controls-filters open' : 'controls-filters'}>
              <p className="filters-panel-label">Refine the archive</p>
              <div className="filters-grid">
                <select className="select" value={genre} onChange={(e) => { setGenre(e.target.value); setFiltersOpen(false) }}>
                  <option value="">All genres</option>
                  {genres.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
                <div className="theme-filter">
                  <input
                    className="select"
                    list="theme-filter-options"
                    placeholder={themes ? `Theme (${themes.length})…` : 'Theme…'}
                    value={themeInput}
                    onChange={(e) => applyTheme(e.target.value)}
                    aria-label="Theme"
                  />
                  {themeInput && (
                    <button type="button" className="theme-filter-clear" onClick={() => applyTheme('')} aria-label="Clear theme">
                      ×
                    </button>
                  )}
                  <datalist id="theme-filter-options">
                    {(themes || []).slice(0, 4000).map((t) => (
                      <option key={t.label} value={t.label}>
                        {t.count}
                      </option>
                    ))}
                  </datalist>
                </div>
                <select className="select" value={watched} onChange={(e) => { setWatched(e.target.value); setFiltersOpen(false) }}>
                  <option value="">All watch statuses</option>
                  <option value="0">Unwatched</option>
                  <option value="1">Watched</option>
                </select>
                <select className="select" value={minRating} onChange={(e) => { setMinRating(e.target.value); setFiltersOpen(false) }}>
                  <option value="">Any rating</option>
                  <option value="7">Rating 7+</option>
                  <option value="8">Rating 8+</option>
                  <option value="9">Rating 9+</option>
                </select>
                <select className="select" value={decade} onChange={(e) => { setDecade(e.target.value); setFiltersOpen(false) }}>
                  <option value="">All decades</option>
                  {decades.map((d) => (
                    <option key={d} value={d}>
                      {d}s
                    </option>
                  ))}
                </select>
                {(section === 'digital-movie' || section === 'digital-series') && drives.length > 0 && (
                  <select className="select" value={drive} onChange={(e) => { setDrive(e.target.value); setFiltersOpen(false) }}>
                    <option value="">All drives</option>
                    {drives.map((d) => (
                      <option key={d} value={d}>
                        Drive {d}
                      </option>
                    ))}
                  </select>
                )}
                <select className="select" value={sort} onChange={(e) => { setSort(e.target.value); setFiltersOpen(false) }}>
                  <option value="random">Random</option>
                  <option value="title_az">A–Z</option>
                  <option value="shelf">By shelf</option>
                  <option value="year_desc">Newest</option>
                  <option value="year_asc">Oldest</option>
                  <option value="rating">Top rated</option>
                </select>
                <label className="loan-filter">
                  <input type="checkbox" checked={loanedOnly} onChange={(e) => setLoanedOnly(e.target.checked)} />
                  Loaned only
                </label>
                <label className="loan-filter">
                  <input type="checkbox" checked={criterionOnly} onChange={(e) => setCriterionOnly(e.target.checked)} />
                  Criterion only
                </label>
              </div>
            </div>
          </div>

          {(section === 'physical' || section === 'physical-series') && (
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                onOpenLocationBrowser()
                setFiltersOpen(false)
                setMenuOpen(false)
                setAzOpen(false)
              }}
              title="Shelves: fill, empty and move sections, or see every shelf as a wall"
            >
              <IconPin width={14} height={14} /> <span className="btn-label">Shelves</span>
            </button>
          )}


          {(section === 'digital-movie' || section === 'digital-series') && onOpenDriveBrowser && (
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                onOpenDriveBrowser()
                setFiltersOpen(false)
                setMenuOpen(false)
                setAzOpen(false)
              }}
              title="Browse by drive"
            >
              <IconHardDrive width={14} height={14} /> <span className="btn-label">Browse by Drive</span>
            </button>
          )}

          <button
            type="button"
            className="btn btn-ghost refresh-btn"
            onClick={async () => {
              if ('serviceWorker' in navigator) {
                const regs = await navigator.serviceWorker.getRegistrations()
                for (const r of regs) await r.unregister()
              }
              if ('caches' in window) {
                const keys = await caches.keys()
                for (const k of keys) await caches.delete(k)
              }
              await clearArchive()
              window.location.reload(true)
            }}
            title="Force refresh & clear offline cache"
            style={{ fontSize: '12px', padding: '6px 10px' }}
            aria-label="Refresh App"
          >
            ↻ <span className="btn-label">Refresh App</span>
          </button>

          <button
            className="btn btn-ghost theme-toggle"
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            title="Toggle dark / light"
          >
            {theme === 'dark' ? <IconSun width={16} height={16} /> : <IconMoon width={16} height={16} />}
          </button>

          <div className="header-menu-wrap">
            <button
              type="button"
              className="btn btn-ghost menu-toggle"
              onClick={() => {
                setMenuOpen((v) => !v)
                setFiltersOpen(false)
                setAzOpen(false)
              }}
              aria-expanded={menuOpen}
              title="Menu"
            >
              <IconHamburger width={17} height={17} />
            </button>

            <div className={menuOpen ? 'header-menu-panel open' : 'header-menu-panel'}>
              {!isViewer && (
              <div className="header-menu-section">
                <button
                  type="button"
                  className="header-menu-primary"
                  onClick={guarded(() => {
                    onAddFilm()
                    setMenuOpen(false)
                  })}
                >
                  + Add Film
                </button>
                <button
                  type="button"
                  onClick={guarded(() => {
                    onAddViaPhoto()
                    setMenuOpen(false)
                  })}
                  title="Take or upload a photo of your Blu-ray/DVD spines — Claude reads the titles for you"
                >
                  <IconCamera width={15} height={15} /> Add via Photo
                </button>
                <button
                  type="button"
                  onClick={guarded(() => {
                    onAddFromText()
                    setMenuOpen(false)
                  })}
                  title="Paste lines like: Title (2026) Studio — add several Blu-rays at once, with shelf spots"
                >
                  + Add Blu-rays from Text
                </button>
              </div>
              )}
              <div className="header-menu-section">
                <div className="header-menu-section-title">Account</div>
                {isGuest ? (
                  <button type="button" onClick={() => { openLogin(); setMenuOpen(false) }}>
                    Log in
                  </button>
                ) : (
                  <>
                    <div style={{ padding: '4px 12px', color: 'var(--muted)', fontSize: 13 }}>
                      {user.username} {isAdmin ? '(Admin)' : isViewer ? '(View only)' : ''}
                    </div>
                    {isAdmin && (
                      <button type="button" onClick={() => { setAdminOpen(true); setMenuOpen(false) }}>
                        Manage Users
                      </button>
                    )}
                    <button type="button" onClick={() => { logout(); setMenuOpen(false) }}>
                      Log out
                    </button>
                  </>
                )}
              </div>
              {!isViewer && (
              <div className="header-menu-section">
                <div className="header-menu-section-title">Tools</div>
                <button
                  type="button"
                  onClick={guarded(() => {
                    onEnrichCatalog()
                    setMenuOpen(false)
                  })}
                  disabled={enrichingCatalog}
                  title={
                    enrichScopeLabel
                      ? `Fill missing posters, cast, genres, and other public metadata — ${enrichScopeLabel} only`
                      : 'Fill missing posters, cast, genres, and other public metadata'
                  }
                >
                  <IconSparkles width={15} height={15} />{' '}
                  {enrichingCatalog
                    ? 'Completing metadata…'
                    : enrichRemaining > 0
                    ? `Fill missing details${enrichScopeLabel ? ` (${enrichScopeLabel})` : ''} (${enrichRemaining} left)`
                    : `Fill missing details${enrichScopeLabel ? ` (${enrichScopeLabel})` : ''}`}
                </button>
                <button
                  type="button"
                  onClick={guarded(() => {
                    onSyncLetterboxd()
                    setMenuOpen(false)
                  })}
                  title="Pull your own diary entries/reviews from your public Letterboxd RSS feed"
                >
                  <IconSparkles width={15} height={15} /> Sync Letterboxd Reviews
                </button>
                <button
                  type="button"
                  onClick={guarded(() => {
                    onFetchSeasonCounts()
                    setMenuOpen(false)
                  })}
                  disabled={fetchingSeasonCounts}
                  title="Look up how many seasons have been produced so far for series missing that number"
                >
                  <IconSparkles width={15} height={15} />{' '}
                  {fetchingSeasonCounts ? 'Fetching season counts…' : 'Fetch Season Counts'}
                </button>
                <button
                  type="button"
                  onClick={guarded(() => {
                    onBackfillImdbIds()
                    setMenuOpen(false)
                  })}
                  disabled={backfillingImdb}
                  title="Find IMDb IDs for older archive entries (verified by director) so duplicate checks are exact"
                >
                  <IconSparkles width={15} height={15} />{' '}
                  {backfillingImdb ? 'Finding IMDb IDs…' : 'Fill missing IMDb IDs'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onShowMissingImdb()
                    setMenuOpen(false)
                  }}
                  title="List archive films that still have no IMDb ID"
                >
                  <IconSparkles width={15} height={15} /> Films without IMDb ID
                </button>
                <button
                  type="button"
                  onClick={guarded(() => {
                    onFillMissingYears()
                    setMenuOpen(false)
                  })}
                  disabled={fillingYears}
                  title="For films with no year: find the IMDb page and fill year and other empty details (never overwrites)"
                >
                  <IconSparkles width={15} height={15} />{' '}
                  {fillingYears ? 'Filling missing years…' : 'Fill missing years'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onShowMissingYear()
                    setMenuOpen(false)
                  }}
                  title="List archive films that still have no year"
                >
                  <IconSparkles width={15} height={15} /> Films without year
                </button>
              </div>
              )}
              {!isViewer && (
              <div className="header-menu-section">
                <div className="header-menu-section-title">Import / Export</div>
                <button
                  type="button"
                  onClick={guarded(() => {
                    fileRef.current?.click()
                    setMenuOpen(false)
                  })}
                >
                  <IconUpload width={15} height={15} /> Import Excel
                </button>
                <a className="header-menu-link" href="/api/template" onClick={() => setMenuOpen(false)}>
                  <IconDownload width={15} height={15} /> Download Template
                </a>
                <button
                  type="button"
                  onClick={guarded(() => {
                    onOpenExport()
                    setMenuOpen(false)
                  })}
                  title="Export Catalog / PDF / Excel Backup"
                >
                  <IconDownload width={15} height={15} /> Export / Backup
                </button>
                <button
                  type="button"
                  onClick={guarded(() => {
                    ratingsFileRef.current?.click()
                    setMenuOpen(false)
                  })}
                  title="Import ratings and watched status from a Letterboxd or IMDb export CSV"
                >
                  <IconUpload width={15} height={15} /> Import Ratings (Letterboxd/IMDb)
                </button>
              </div>
              )}
            </div>
          </div>

          <input ref={fileRef} type="file" accept=".xlsx,.xls" hidden onChange={onFile} />
          <input ref={ratingsFileRef} type="file" accept=".csv" hidden onChange={onRatingsFile} />
        </div>
      </div>

      <div className="container controls">
        <div className="search-box">
          <span className="search-icon">
            <IconSearch width={16} height={16} />
          </span>
          <input
            type="search"
            placeholder={searchIn === 'people' ? 'Search director, producer or actor…' : 'Search title, director or actor…'}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        {setSearchIn && (
          <select
            className="select"
            value={searchIn || 'title'}
            onChange={(e) => setSearchIn(e.target.value === 'title' ? '' : e.target.value)}
            title="سرچ رو کجا انجام بده"
            style={{ fontSize: '12.5px', minHeight: 36, padding: '8px 10px' }}
          >
            <option value="title">Title</option>
            <option value="people">Cast &amp; Crew</option>
          </select>
        )}

        {/* وقتی داخل یه بخش سریال هستی، این دکمه همون لحظه (بدون پاک شدن
            چیزی که تایپ کردی) می‌بره رو نسخه‌ی فیلمِ همون نوع رسانه. */}
        {setSection && (section === 'physical-series' || section === 'digital-series') && (
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => setSection(section === 'physical-series' ? 'physical' : 'digital-movie')}
            title="فقط تو فیلم‌ها بگرد"
          >
            Movies
          </button>
        )}

        <div className="az-popover-wrap">
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              setAzOpen((v) => !v)
              setMenuOpen(false)
              setFiltersOpen(false)
            }}
            aria-expanded={azOpen}
          >
            {alpha ? alpha.toUpperCase() : 'A–Z'}
          </button>
          <div className={azOpen ? 'az-popover open' : 'az-popover'}>
            <AlphabetBar
              alpha={alpha}
              setAlpha={(v) => {
                setAlpha(v)
                setSort('title_az')
                setAzOpen(false)
              }}
            />
          </div>
        </div>
      </div>

      {showPagination && (
        <div className="container pagination pagination-top">
          <button type="button" disabled={page === 1} onClick={() => setPage((p) => p - 1)}>← Previous</button>
          <div className="pagination-numbers">
            {getPageNumbers(page, pageCount).map((p, idx) =>
              p === '…' ? (
                <span key={`dots-${idx}`} className="pagination-dots">…</span>
              ) : (
                <button
                  key={p}
                  type="button"
                  className={p === page ? 'pagination-num pagination-num-active' : 'pagination-num'}
                  onClick={() => setPage(p)}
                >
                  {p}
                </button>
              )
            )}
          </div>
          <form
            className="pagination-jump"
            onSubmit={(e) => {
              e.preventDefault()
              const n = parseInt(jumpValue, 10)
              if (n >= 1 && n <= pageCount) setPage(n)
              setJumpValue('')
            }}
          >
            <input
              type="number"
              min={1}
              max={pageCount}
              placeholder={`Go to…`}
              value={jumpValue}
              onChange={(e) => setJumpValue(e.target.value)}
              className="pagination-jump-input"
            />
          </form>
          <button type="button" disabled={page === pageCount} onClick={() => setPage((p) => p + 1)}>Next →</button>
        </div>
      )}
    </header>
  )
}
