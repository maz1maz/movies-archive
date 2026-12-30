import ThemeToggle from './ThemeToggle.jsx'
import { proxyImg } from '../utils/proxyImg.js'
import { closeTitles, groupCopies } from '../utils/homeSearch.js'
import { useEffect, useMemo, useState } from 'react'
import { IconLayers, IconTV, IconBarChart, IconDisc, IconStar, IconFilm, IconSearch, IconClose, IconSparkles, IconNewspaper, IconChevronRight, IconTrophy, IconMasks, IconGear } from './icons.jsx'
import PosterCollage from './PosterCollage.jsx'

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

// جستجوی «at» قبلاً کلی فیلم بی‌ربط می‌آورد چون فقط substring ساده بود —
// حتی تو اسم بازیگرها («Natalie»، «Matt») یا هرجای دیگه. حالا امتیازدهی
// می‌کنیم: عنوان دقیق/شروع‌شونده بالاترین امتیاز، match با مرز کلمه بعدی،
// substring ساده تو عنوان بعدش، و فقط برای عبارت‌های ۳+ حرفی توی
// بازیگر/کارگردان/ژانر هم می‌گرده (تا کوئری‌های کوتاه شلوغ نشن).
function matchScore(film, q, wordBoundaryRe, compact) {
  const title = (film.title || '').toLowerCase()
  const origTitle = (film.originalTitle || '').toLowerCase()
  if (title === q || origTitle === q) return 100
  if (title.startsWith(q) || origTitle.startsWith(q)) return 80
  if (wordBoundaryRe.test(title) || wordBoundaryRe.test(origTitle)) return 60
  if (title.includes(q) || origTitle.includes(q)) return 40
  // فاصله‌ها رو نادیده می‌گیریم تا «Davinci» هم با «Da Vinci» match بشه —
  // کاربر دقیقاً یادش نمی‌مونه کجای عنوان فاصله داشت.
  const noSpace = (s) => s.replace(/\s+/g, '')
  if (q.length >= 4 && (noSpace(title).includes(compact) || noSpace(origTitle).includes(compact))) return 30
  if (q.length >= 3) {
    const otherFields = [
      film.director,
      film.producer,
      film.studio,
      Array.isArray(film.cast) ? film.cast.join(' ') : film.cast,
      Array.isArray(film.genre) ? film.genre.join(' ') : film.genre,
    ]
    if (otherFields.some((h) => h && String(h).toLowerCase().includes(q))) return 20
  }
  return 0
}

function badgeFor(copies) {
  const count = (n, label) => (n ? `${label}${n > 1 ? ` ×${n}` : ''}` : '')
  const digital = copies.filter((f) => f.mediaType === 'digital').length
  const media = [count(copies.length - digital, 'Physical'), count(digital, 'Digital')].filter(Boolean).join(' + ')
  return `${media} · ${copies[0].itemType === 'series' ? 'Series' : 'Movie'}`
}

// نسخه‌های یک فیلم یه ردیف می‌شن و به رکورد فیزیکال لینک می‌دن (FilmModal خودش
// نسخه‌ی دیگه رو هم نشون می‌ده)
function toRows(films) {
  return groupCopies(films).slice(0, 30).map((copies) => ({
    film: copies.find((f) => f.mediaType !== 'digital') || copies[0],
    badge: badgeFor(copies),
  }))
}

// صفحه‌ی اول: مسیرهای مستقیم — فیزیکی فیلم/سریال، دیجیتال فیلم/سریال،
// مجموعه‌های ویژه، داشبورد — به‌علاوه یه سرچ سراسری که بدون توجه به بخش،
// کل آرشیو (فیزیکی+دیجیتال، فیلم+سریال) رو با هم می‌گرده
export default function FolderNav({
  onSelectPhysical,
  onSelectPhysicalSeries,
  onSelectDigitalType,
  onSelectSpecialCollections,
  onOpenBookshelf,
  onOpenDriveBrowser,
  onSelectInsights,
  onSelectDiscover,
  onSelectManagement,
  isAdmin,
  onSelectGallery,
  onSelectCinemaNews,
  counts,
  posters,
  allFilms,
  onOpenFilm,
}) {
  const [query, setQuery] = useState('')
  const [browseOpen, setBrowseOpen] = useState(true)

  // تا وقتی کل آرشیو دانلود نشده (اینترنت کند، یا واسط)، یا دانلودش شکست خورده،
  // از خود سرور می‌پرسیم. قبلاً تو این مدت به‌اشتباه «No matches» نشون داده می‌شد.
  const archiveReady = Array.isArray(allFilms) && allFilms.length > 0
  const term = query.trim()
  const [remote, setRemote] = useState({ term: '', films: [], similar: [], error: false })
  useEffect(() => {
    if (archiveReady || term.length < 2) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      const params = new URLSearchParams({ q: term, sort: 'relevance', limit: '80', offset: '0' })
      const load = async (url) => {
        const r = await fetch(url, { signal: controller.signal })
        const rows = r.ok ? await r.json() : null
        if (!Array.isArray(rows)) throw new Error('Invalid response')
        return rows
      }
      load('/api/films?' + params)
        .then(async (films) => {
          // نتیجه‌ای نبود: شاید غلط املایی باشه
          const similar = films.length ? [] : await load('/api/films/similar?' + new URLSearchParams({ q: term })).catch(() => [])
          if (!controller.signal.aborted) setRemote({ term, films, similar, error: false })
        })
        .catch(() => {
          if (!controller.signal.aborted) setRemote({ term, films: [], similar: [], error: true })
        })
    }, 350)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [archiveReady, term])
  const remotePending = !archiveReady && remote.term !== term
  const searchFilms = archiveReady ? allFilms : remotePending ? null : remote.films

  const results = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (q.length < 2 || !Array.isArray(searchFilms)) return []
    const wordBoundaryRe = new RegExp(`\\b${escapeRegex(q)}`, 'i')
    const compact = q.replace(/\s+/g, '')
    const scored = []
    for (const film of searchFilms) {
      const score = matchScore(film, q, wordBoundaryRe, compact)
      if (score > 0) scored.push({ film, score })
    }
    scored.sort((a, b) => b.score - a.score)
    return toRows(scored.map((x) => x.film))
  }, [query, searchFilms])

  // «Momento» → Memento: فقط وقتی هیچ نتیجه‌ای نیست
  const suggestions = useMemo(() => {
    if (term.length < 4 || results.length || !Array.isArray(searchFilms)) return []
    return toRows(archiveReady ? closeTitles(allFilms, term) : remote.similar)
  }, [term, results, searchFilms, archiveReady, allFilms, remote])

  // تا وقتی شمارش نرسیده «…»؛ صفر یعنی آرشیو خالیه و گمراه‌کننده بود
  const num = (...keys) => (counts ? keys.reduce((n, k) => n + (counts[k] || 0), 0) : '…')
  const searching = query.trim().length >= 2

  return (
    <div className="folder-nav">
      <span className="stage-curtain" aria-hidden="true" />
      <PosterCollage posters={posters} />
      <div className="folder-nav-content">
        <ThemeToggle className="folder-admin-gear folder-theme-toggle" size={19} />
        {isAdmin && (
          <button type="button" className="folder-admin-gear" onClick={onSelectManagement} title="Management (owner only)" aria-label="Management">
            <IconGear width={20} height={20} />
          </button>
        )}
        <div className="marquee-band">
          <div className="marquee-brand">
            <img src="/logo.png" alt="Cinefilm Archive" className="folder-nav-logo reveal-item reveal-1" />
            <p className="marquee-eyebrow reveal-item reveal-2">Now showing</p>
            <h1 className="folder-nav-title reveal-item reveal-3">Cinefilm Archive</h1>

            <button
              type="button"
              className="folder-nav-stats reveal-item reveal-3"
              onClick={() => setBrowseOpen((v) => !v)}
              aria-expanded={browseOpen}
            >
              <div className="folder-nav-stat">
                <span className="folder-nav-stat-value">{num('physical')}</span>
                <span className="folder-nav-stat-label">Blu-ray</span>
              </div>
              <div className="folder-nav-stat">
                <span className="folder-nav-stat-value">{num('digitalMovies', 'digitalSeries')}</span>
                <span className="folder-nav-stat-label">Digital</span>
              </div>
              <div className="folder-nav-stat">
                <span className="folder-nav-stat-value">{num('digitalSeries', 'physicalSeries')}</span>
                <span className="folder-nav-stat-label">Series</span>
              </div>
              <IconChevronRight width={16} height={16} className={browseOpen ? 'folder-nav-stats-chevron folder-nav-stats-chevron-open' : 'folder-nav-stats-chevron'} />
            </button>
          </div>

          <div className="folder-nav-search-outer reveal-item reveal-4">
            <div className="search-box">
              <span className="search-icon">
                <IconSearch width={16} height={16} />
              </span>
              <input
                type="search"
                placeholder="Search the archive…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              {query && (
                <button type="button" className="search-clear" onClick={() => setQuery('')} aria-label="Clear search">
                  <IconClose width={14} height={14} />
                </button>
              )}
            </div>

            {searching && (
              <div className="folder-nav-search-results">
                {results.length === 0 && (
                  <p className="folder-nav-search-empty" role="status">
                    {remotePending
                      ? 'Searching…'
                      : !archiveReady && remote.error
                      ? 'Search failed. Check your connection and try again.'
                      : suggestions.length
                      ? `No exact match for “${term}”. Did you mean:`
                      : 'No matches in the whole archive.'}
                  </p>
                )}
                {(results.length ? results : suggestions).map(({ film: f, badge }) => (
                  <button key={f.id} type="button" className="folder-nav-search-row" onClick={() => onOpenFilm(f)}>
                    {f.poster ? (
                      <img src={proxyImg(f.poster)} alt="" className="folder-nav-search-poster" />
                    ) : (
                      <span className="folder-nav-search-poster folder-nav-search-poster-empty" />
                    )}
                    <span className="folder-nav-search-info">
                      <span className="folder-nav-search-title">
                        {f.title} {f.year ? <span className="folder-nav-search-year">({f.year})</span> : null}
                      </span>
                      <span className="folder-nav-search-badge">{badge}</span>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {!searching && (
            <div className={browseOpen ? 'folder-grid folder-grid-open' : 'folder-grid folder-grid-collapsed'}>
              <div className="folder-section-label">Library</div>
                <button className="folder-card folder-card-physical reveal-item reveal-4" onClick={onSelectPhysical}>
                <span className="folder-icon">
                  <IconDisc width={32} height={32} />
                </span>
                <span className="folder-card-text">
                  <h2>Blu-ray Movies</h2>
                  <p>Physical · {num('physical')} items</p>
                </span>
                <IconChevronRight width={18} height={18} className="folder-card-chevron" />
              </button>
              <button className="folder-card folder-card-physical reveal-item reveal-5" onClick={onSelectPhysicalSeries}>
                <span className="folder-icon">
                  <IconLayers width={32} height={32} />
                </span>
                <span className="folder-card-text">
                  <h2>Blu-ray Series</h2>
                  <p>Physical · {num('physicalSeries')} items</p>
                </span>
                <IconChevronRight width={18} height={18} className="folder-card-chevron" />
              </button>
              <button className="folder-card folder-card-digital reveal-item reveal-7" onClick={() => onSelectDigitalType('movie')}>
                <span className="folder-icon">
                  <IconFilm width={32} height={32} />
                </span>
                <span className="folder-card-text">
                  <h2>Digital Movies</h2>
                  <p>Drive · {num('digitalMovies')} items</p>
                </span>
                <IconChevronRight width={18} height={18} className="folder-card-chevron" />
              </button>
              <button className="folder-card folder-card-digital reveal-item reveal-8" onClick={() => onSelectDigitalType('series')}>
                <span className="folder-icon">
                  <IconTV width={32} height={32} />
                </span>
                <span className="folder-card-text">
                  <h2>Digital Series</h2>
                  <p>Drive · {num('digitalSeries')} items</p>
                </span>
                <IconChevronRight width={18} height={18} className="folder-card-chevron" />
              </button>
              <button className="folder-card reveal-item reveal-8" onClick={onSelectSpecialCollections}>
                <span className="folder-icon">
                  <IconStar width={32} height={32} />
                </span>
                <span className="folder-card-text">
                  <h2>Special Collections</h2>
                  <p>Special editions · coming soon</p>
                </span>
                <IconChevronRight width={18} height={18} className="folder-card-chevron" />
              </button>
              <div className="folder-section-label">Explore</div>
              <button className="folder-card reveal-item reveal-9" onClick={onSelectDiscover}>
                <span className="folder-icon">
                  <IconFilm width={32} height={32} />
                </span>
                <span className="folder-card-text">
                  <h2>Discover Cinema</h2>
                  <p>Years, movements, awards &amp; more</p>
                </span>
                <IconChevronRight width={18} height={18} className="folder-card-chevron" />
              </button>
              <button className="folder-card reveal-item reveal-9" onClick={onSelectGallery}>
                <span className="folder-icon">
                  <IconSparkles width={32} height={32} />
                </span>
                <span className="folder-card-text">
                  <h2>Gallery</h2>
                  <p>Visual poster wall</p>
                </span>
                <IconChevronRight width={18} height={18} className="folder-card-chevron" />
              </button>
              <button className="folder-card reveal-item reveal-9" onClick={onSelectCinemaNews}>
                <span className="folder-icon">
                  <IconNewspaper width={32} height={32} />
                </span>
                <span className="folder-card-text">
                  <h2>Cinema News</h2>
                  <p>Birthdays &amp; what's coming</p>
                </span>
                <IconChevronRight width={18} height={18} className="folder-card-chevron" />
              </button>
              <button className="folder-card reveal-item reveal-9" onClick={onSelectInsights}>
                <span className="folder-icon">
                  <IconBarChart width={32} height={32} />
                </span>
                <span className="folder-card-text">
                  <h2>Archive Insights</h2>
                  <p>Stats, charts &amp; world map</p>
                </span>
                <IconChevronRight width={18} height={18} className="folder-card-chevron" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
