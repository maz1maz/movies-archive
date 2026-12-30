import { savedCounts, watchCounts } from '../utils/archiveCounts.js'
import { lazy, Suspense, useEffect, useState } from 'react'
import { useAuth } from '../context/AuthContext.jsx'
import { useTheme } from '../context/ThemeContext.jsx'
import { proxyImg } from '../utils/proxyImg.js'
import { IconSearch } from './icons.jsx'
import LandingShowcase from './LandingShowcase.jsx'
import LandingSearch from './LandingSearch.jsx'
import LandingNews from './LandingNews.jsx'
import SureImage from './SureImage.jsx'
import { COPYRIGHT } from '../utils/copyright.js'
import WEEKLY_FILMS from '../data/weekly.json'
import './foyer.css'

const CinemaNewsPage = lazy(() => import('./CinemaNewsPage.jsx'))

// مجموعه‌ی ویژه هر هفته خودکار عوض می‌شه؛ group در weekly.json شماره‌ی ردیف همین‌جاست
const FEATURED = [
  { name: 'Film Noir', caption: 'Shadows, secrets and the city at night.', art: '/foyer/noir.webp' },
  { name: 'Alfred Hitchcock', caption: 'Seven studies in suspense.', art: '/discover-banners/movements-and-cult.webp' },
  { name: 'Science Fiction', caption: 'Other worlds, familiar fears.', art: '/discover-banners/best-by-genre.webp' },
]
const FIRST_WEEK = Date.UTC(2026, 11, 28)
const WEEK_MS = 7 * 86400000
const wrap = (i) => ((i % FEATURED.length) + FEATURED.length) % FEATURED.length

// گوشی: عکس ایستاده
const HERO = window.matchMedia('(max-width: 700px)').matches ? '/foyer/screen.webp' : '/foyer/library.webp'

// نسخه‌ی خیلی کوچیک همین سه عکس، تا رسیدن عکس اصلی
const BLUR = {
  '/foyer/library.webp': 'data:image/webp;base64,UklGRmoAAABXRUJQVlA4IF4AAADQAwCdASogABAAPu1iqU2ppaOiMAgBMB2JZQABHusjy02UKq3gXkgA/v5txdgJqBTkj0U/qUfToHtJZYPieopjkjLI+4g2zI6ABNJDprlJADnM1EZ8xrPAiyn+AAAA',
  '/foyer/noir.webp': 'data:image/webp;base64,UklGRmwAAABXRUJQVlA4IGAAAACQAwCdASogAAsAPu1iqU2ppaOiMAgBMB2JaQABHukWZ+7vcjoAAP7+FgUjlyN423FMl01k5qn+MhuE0fcCKFobQLi3tR9ODBDvngp9Wf+Q5/tPKi3IE1WdiKcMtP8+AAA=',
  '/foyer/screen.webp': 'data:image/webp;base64,UklGRqIAAABXRUJQVlA4IJYAAABQBQCdASoSACAAPu1gq1AppSOisBgIATAdiWUApawQ75BT9kGv5/RXDJd7ixXzKn5DQEAA/u94iuwfhl8qtilFSlkIlf/W6L4EAm/AVwjTw1juiIzl1OTl8Emd/jx3egxIxpQNE2R+rqg8s1Wyga9Mfm10wodQP7iOQzqItm+Dq3du+izTG8ZigSUHW2IwQ8zBhW/AAAA=',
}

const TOURS = [
  { title: 'Discover Cinema', art: '/discover-banners/the-year-in-film.webp', text: 'Explore film movements, genres and the craft of filmmaking.' },
  { title: 'World Cinema', art: '/insights-banners/countries.webp', text: 'Travel through the archive by country of production.' },
  { title: 'Awards & Oscars', art: '/discover-banners/awards-and-oscars.webp', text: 'Browse winners and nominees across the decades.' },
  { title: 'Directors', art: '/discover-banners/directors.webp', text: 'Trace a filmmaker’s career through the titles in the archive.' },
  { title: 'Collections', art: '/discover-banners/collections.webp', text: 'Explore film series and the editions that bring them together.' },
  { title: 'Archive Insights', art: '/insights-banners/overview.webp', text: 'See the collection in numbers, maps and charts.' },
]

function TourDialog({ tour, onClose, onLogin }) {
  return (
    <dialog
      className="foy-dialog"
      ref={(el) => {
        if (el && !el.open) el.showModal()
      }}
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      aria-label={tour.title}
    >
      <img src={tour.art} alt="" />
      <h2>{tour.title}</h2>
      <p>{tour.text}</p>
      <button type="button" className="foy-btn gold" onClick={onLogin}>Log in to explore</button>
      <button type="button" className="foy-btn" onClick={onClose}>Close</button>
    </dialog>
  )
}

export default function Landing() {
  const { openLogin } = useAuth()
  const { theme, setTheme } = useTheme()
  const [counts, setCounts] = useState(savedCounts)
  const [decades, setDecades] = useState(null)
  const [news, setNews] = useState(null)
  const [newsOpen, setNewsOpen] = useState(false)
  const [tour, setTour] = useState(null)
  const [search, setSearch] = useState({ title: '', rev: 0 })
  const [resultsEl, setResultsEl] = useState(null)
  const [week, setWeek] = useState(() => wrap(Math.floor((Date.now() - FIRST_WEEK) / WEEK_MS)))
  const featured = FEATURED[week]

  useEffect(() => {
    const stopCounts = watchCounts(setCounts)
    fetch('/api/decades')
      .then((r) => r.json())
      .then((data) => Array.isArray(data) && setDecades(data.length))
      .catch(() => {})
    // نسخه‌ی سبک اخبار: یک درخواست برای هر دو بخش «تولدها» و «به‌زودی»
    fetch('/api/cinema-news?preview=1')
      .then((r) => r.json())
      .then(setNews)
      .catch(() => {})
    return stopCounts
  }, [])

  const physical = counts && Number(counts.physical || 0) + Number(counts.physicalSeries || 0)
  const total = counts && physical + Number(counts.digitalMovies || 0) + Number(counts.digitalSeries || 0)
  const fmt = (n) => (n ? Number(n).toLocaleString('en-US') : '—')
  const stats = [
    ['Titles catalogued', fmt(total)],
    ['Physical titles', fmt(physical)],
    ['Earliest film', counts?.minYear || '—'],
    ['Decades', fmt(decades)],
  ]

  const goSearch = (title = '') => {
    setSearch((s) => ({ title, rev: s.rev + 1 }))
    // با عنوان: خود کادر جست‌وجو نتیجه‌ها رو تو دید میاره (بدون باز شدن کیبورد گوشی)
    if (title) return
    window.scrollTo({ top: 0, behavior: 'smooth' })
    requestAnimationFrame(() => document.querySelector('.foy-copy input')?.focus({ preventScroll: true }))
  }
  const openNews = () => {
    setNewsOpen(true)
    window.scrollTo(0, 0)
  }

  // مهمون‌ها هم نسخه‌ی عمومی «اخبار سینما» رو می‌بینن؛ بخش‌های شخصی رو سرور برای مهمون
  // خالی برمی‌گردونه و films=null یعنی دکمه‌ی «Order» هم نشون داده نمی‌شه.
  if (newsOpen) {
    return (
      <Suspense fallback={null}>
        <CinemaNewsPage onBack={() => setNewsOpen(false)} onSelectPerson={openLogin} theme={theme} setTheme={setTheme} films={null} />
      </Suspense>
    )
  }

  const born = (news?.bornTodayGeneral || []).filter((p) => p.name && !/^Q\d+$/i.test(p.name)).slice(0, 4)

  return (
    <div className="landing foyer">
      <header className="foy-nav">
        <span>
          <img src="/logo.png" width="35" height="35" alt="" />
          Cinefilm Archive
        </span>
        <button type="button" onClick={() => goSearch()} aria-label="Search the archive">
          <IconSearch width={21} height={21} />
        </button>
        <a href="#explore">Explore</a>
        <button type="button" className="landing-nav-cta" onClick={openLogin}>Log in</button>
      </header>

      <main>
        <section className="foy-hero">
          <SureImage fetchPriority="high" src={HERO} blur={BLUR[HERO]} alt="" />
          <div className="foy-copy">
            <h1 className="landing-h1">Cinefilm Archive</h1>
            <p>A lifetime of cinema, in one collection.</p>
            <LandingSearch key={search.rev} initialQuery={search.title} resultsIn={resultsEl} />
            <div>
              <button type="button" className="foy-btn gold" onClick={openLogin}>Enter Archive</button>
              <a className="foy-btn" href="#featured">
                Explore<span> Collection</span>
              </a>
            </div>
          </div>
        </section>

        <div className="foy-results" ref={setResultsEl} />

        <dl className="foy-stats">
          {stats.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>

        <section id="featured" aria-label="Featured collection">
          <div className="foy-feature" key={featured.name}>
            <SureImage src={featured.art} blur={BLUR[featured.art]} alt="" />
            <div aria-live="polite">
              <small>Featured Collection</small>
              <h2>{featured.name}</h2>
              <p>{featured.caption}</p>
            </div>
            <nav>
              <button type="button" aria-label="Previous collection" onClick={() => setWeek(wrap(week - 1))}>←</button>
              <button type="button" aria-label="Next collection" onClick={() => setWeek(wrap(week + 1))}>→</button>
            </nav>
          </div>
          <div className="foy-strip">
            {WEEKLY_FILMS.filter((f) => f.group === week).map((f) => (
              <button type="button" key={f.title} onClick={() => goSearch(f.title)} title={f.title} aria-label={`Search for ${f.title}`}>
                <span>{f.title}</span>
                <img src={proxyImg(f.poster)} alt="" loading="lazy" onError={(e) => { e.currentTarget.hidden = true }} />
              </button>
            ))}
          </div>
        </section>

        <section id="explore">
          <h2>Explore the Archive</h2>
          <div className="foy-grid">
            {TOURS.map((t) => (
              <button type="button" key={t.title} onClick={() => setTour(t)} aria-haspopup="dialog">
                <SureImage loading="lazy" src={t.art} alt="" />
                <span>{t.title}</span>
              </button>
            ))}
          </div>
          {tour && (
            <TourDialog
              tour={tour}
              onClose={() => setTour(null)}
              onLogin={() => {
                setTour(null)
                openLogin()
              }}
            />
          )}
        </section>

        <LandingShowcase />

        {born.length > 0 && (
          <section className="foy-today">
            <small>Born today</small>
            <h2>This day in cinema</h2>
            <p>{born.map((p) => p.name).join('  ·  ')}</p>
            <button type="button" className="foy-btn" onClick={openNews}>Cinema News →</button>
          </section>
        )}

        <LandingNews movies={(news?.generalUpcoming?.movies || []).slice(0, 6)} onSeeMore={openNews} />
      </main>

      <footer className="foy-footer">
        <small>Behind the collection</small>
        <h2>One ticket, infinite stories.</h2>
        <p>Curated by Alireza Mazlaghani</p>
        <button type="button" onClick={openLogin} className="foy-btn gold">Enter Archive</button>
        <span className="foy-copyright">{COPYRIGHT}</span>
      </footer>
    </div>
  )
}
