import { proxyImg } from '../utils/proxyImg.js'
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

function badgeFor(film, hasBoth) {
  if (hasBoth) return `Physical + Digital · ${film.itemType === 'series' ? 'Series' : 'Movie'}`
  const media = film.mediaType === 'digital' ? 'Digital' : 'Physical'
  const kind = film.itemType === 'series' ? 'Series' : 'Movie'
  return `${media} · ${kind}`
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
  const [remote, setRemote] = useState({ term: '', films: [], error: false })
  useEffect(() => {
    if (archiveReady || term.length < 2) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      const params = new URLSearchParams({ q: term, limit: '60', offset: '0' })
      fetch('/api/films?' + params, { signal: controller.signal })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then((rows) => {
          if (!Array.isArray(rows)) throw new Error('Invalid response')
          if (!controller.signal.aborted) setRemote({ term, films: rows, error: false })
        })
        .catch(() => {
          if (!controller.signal.aborted) setRemote({ term, films: [], error: true })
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
    // فیزیکال و دیجیتالِ همون عنوان (همون سال) دو ردیف جدا تو نتایج بودن —
    // یکی می‌کنیم، بج «Physical + Digital» نشون می‌ده و به رکورد فیزیکال
    // لینک می‌ده (FilmModal خودش نسخه‌ی دیگه رو هم از sibling lookup نشون می‌ده).
    const groups = new Map()
    const order = []
    for (const { film: f } of scored) {
      const key = `${(f.title || '').trim().toLowerCase()}|${f.year || ''}`
      if (!groups.has(key)) {
        groups.set(key, [])
        order.push(key)
      }
      groups.get(key).push(f)
    }
    const deduped = []
    for (const key of order) {
      if (deduped.length === 30) break
      const group = groups.get(key)
      const physical = group.find((f) => f.mediaType !== 'digital')
      const digital = group.find((f) => f.mediaType === 'digital')
      const primary = physical || digital
      deduped.push({ ...primary, __hasBoth: Boolean(physical && digital) })
    }
    return deduped
  }, [query, searchFilms])

  const searching = query.trim().length >= 2

  return (
    <div className="folder-nav">
      <span className="stage-curtain" aria-hidden="true" />
      <PosterCollage posters={posters} />
      <div className="folder-nav-content">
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
                <span className="folder-nav-stat-value">{counts.physical || 0}</span>
                <span className="folder-nav-stat-label">Blu-ray</span>
              </div>
              <div className="folder-nav-stat">
                <span className="folder-nav-stat-value">{(counts.digitalMovies || 0) + (counts.digitalSeries || 0)}</span>
                <span className="folder-nav-stat-label">Digital</span>
              </div>
              <div className="folder-nav-stat">
                <span className="folder-nav-stat-value">{(counts.digitalSeries || 0) + (counts.physicalSeries || 0)}</span>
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
                {results.length === 0 ? (
                  <p className="folder-nav-search-empty" role="status">
                    {remotePending
                      ? 'Searching…'
                      : !archiveReady && remote.error
                      ? 'Search failed. Check your connection and try again.'
                      : 'No matches in the whole archive.'}
                  </p>
                ) : (
                  results.map((f) => (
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
                        <span className="folder-nav-search-badge">{badgeFor(f, f.__hasBoth)}</span>
                      </span>
                    </button>
                  ))
                )}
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
                  <p>Physical · {counts.physical} items</p>
                </span>
                <IconChevronRight width={18} height={18} className="folder-card-chevron" />
              </button>
              <button className="folder-card folder-card-physical reveal-item reveal-5" onClick={onSelectPhysicalSeries}>
                <span className="folder-icon">
                  <IconLayers width={32} height={32} />
                </span>
                <span className="folder-card-text">
                  <h2>Blu-ray Series</h2>
                  <p>Physical · {counts.physicalSeries || 0} items</p>
                </span>
                <IconChevronRight width={18} height={18} className="folder-card-chevron" />
              </button>
              <button className="folder-card folder-card-digital reveal-item reveal-7" onClick={() => onSelectDigitalType('movie')}>
                <span className="folder-icon">
                  <IconFilm width={32} height={32} />
                </span>
                <span className="folder-card-text">
                  <h2>Digital Movies</h2>
                  <p>Drive · {counts.digitalMovies} items</p>
                </span>
                <IconChevronRight width={18} height={18} className="folder-card-chevron" />
              </button>
              <button className="folder-card folder-card-digital reveal-item reveal-8" onClick={() => onSelectDigitalType('series')}>
                <span className="folder-icon">
                  <IconTV width={32} height={32} />
                </span>
                <span className="folder-card-text">
                  <h2>Digital Series</h2>
                  <p>Drive · {counts.digitalSeries} items</p>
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
