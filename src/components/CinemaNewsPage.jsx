import { useEffect, useMemo, useState } from 'react'
import {
  IconCake,
  IconClapperPlay,
  IconNewspaper,
  IconSun,
  IconMoon,
  IconBarChart,
  IconUser,
  IconClapper,
} from './icons.jsx'
import { addToOrderList, lookupDirectorFromTmdbUrl } from '../utils/orderList.js'
import { proxyImg } from '../utils/proxyImg.js'
import { imdbUrl } from '../utils/imdbLink.js'
import SureImage from './SureImage.jsx'

// منوی مرتب: Box Office داخل Trending، Trailers داخل Coming Soon؛ People به دو آیتم جدا (چهره‌ها / تولدها) تقسیم شد
const TABS = [
  { key: 'news', sub: 'Headlines, movies & series', label: 'News', icon: IconNewspaper },
  { key: 'comingsoon', sub: 'Upcoming releases & trailers', label: 'Coming Soon', icon: IconClapperPlay },
  { key: 'trending', sub: 'Trending & box office', label: 'Trending & Box Office', icon: IconBarChart },
  { key: 'people', sub: 'Trending people', label: 'People', icon: IconUser },
  { key: 'birthdays', sub: 'Born today', label: 'Birthdays', icon: IconCake },
  { key: 'festivals', sub: 'Festivals & awards', label: 'Festivals', icon: IconCake },
]

// بنر اختصاصی هر کارت Cinema News (public/news-banners)
const NEWS_BANNERS = {
  news: 'news', comingsoon: 'coming-soon', trending: 'trending-box-office',
  people: 'people', birthdays: 'birthdays', festivals: 'festivals',
}

// نشان جشنواره‌ها (فقط اگر بنر نباشد) (نوشتاری و رسم‌شده؛ بدون وابستگی به عکس بیرونی)
const FESTIVAL_MARKS = [
  { name: 'CANNES', sub: 'Palme d’Or', bg: '#0f3d2e', fg: '#e8c96a' },
  { name: 'VENICE', sub: 'Golden Lion', bg: '#7a1f1f', fg: '#f3d9a4' },
  { name: 'BERLINALE', sub: 'Golden Bear', bg: '#1b1b1b', fg: '#e5e5e5' },
]

function formatUpdatedAt(sqliteDatetime) {
  if (!sqliteDatetime) return null
  try {
    const d = new Date(sqliteDatetime.replace(' ', 'T') + 'Z')
    return d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
  } catch {
    return null
  }
}

function formatDate(iso) {
  if (!iso) return ''
  try {
    return new Date(iso).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' })
  } catch {
    return iso
  }
}

function timeAgo(pubDate) {
  if (!pubDate) return ''
  const then = new Date(pubDate).getTime()
  if (Number.isNaN(then)) return ''
  const diffH = Math.max(1, Math.round((Date.now() - then) / 3600000))
  if (diffH < 24) return `${diffH}h ago`
  return `${Math.round(diffH / 24)}d ago`
}

// دسته‌بندی تقریبیِ هر تیتر به فیلم/سریال، فقط بر اساس چند کلیدواژه‌ی رایج
// (انگلیسی + فارسی). چون این سایت‌ها بیشتر خبر سینما می‌ذارن، پیش‌فرض «فیلم»
// هست مگر کلیدواژه‌ی سریال توش باشه — این‌طوری هیچ تیتری حذف نمی‌شه.
const SERIES_WORDS = [
  'series', 'season', 'episode', 'tv show', 'streaming series', 'renewed', 'canceled', 'cancelled', 'spinoff', 'spin-off',
  'سریال', 'فصل', 'قسمت',
]
function classifyHeadline(title) {
  const t = (title || '').toLowerCase()
  return SERIES_WORDS.some((w) => t.includes(w)) ? 'series' : 'movie'
}

// چک می‌کنه که آیا یه عنوان از قبل تو آرشیو (بلوری یا دیجیتال) هست یا نه —
// برای قاب قرمز + دکمه‌ی Order رو بخش‌های Coming Soon.
function titleInArchive(films, title) {
  const t = (title || '').trim().toLowerCase()
  if (!t || !Array.isArray(films)) return false
  return films.some((f) => (f.title || '').trim().toLowerCase() === t)
}

function OrderBadge({ title, releaseDate, source, director, infoUrl }) {
  const [state, setState] = useState('idle') // idle | adding | added
  const handleClick = async (e) => {
    e.preventDefault()
    e.stopPropagation()
    if (state !== 'idle') return
    setState('adding')
    try {
      const resolvedDirector = director || (await lookupDirectorFromTmdbUrl(infoUrl))
      await addToOrderList({ title, releaseDate, source, director: resolvedDirector })
      setState('added')
    } catch {
      setState('idle')
    }
  }
  return (
    <button type="button" className="cinema-news-order-badge" onClick={handleClick} disabled={state !== 'idle'}>
      {state === 'added' ? 'Added ✓' : state === 'adding' ? '…' : 'Order'}
    </button>
  )
}

function HeadlineList({ items, rtl }) {
  if (!items.length) return <p className="cinema-news-headline-meta">Nothing here right now.</p>
  return (
    <ul className={rtl ? 'cinema-news-headline-list cinema-news-headline-list-rtl' : 'cinema-news-headline-list'}>
      {items.map((h) => (
        <li key={h.link}>
          <a href={h.link} target="_blank" rel="noopener noreferrer" className="cinema-news-headline-link">
            {h.title}
          </a>
          {h.titleFa && <p className="cinema-news-headline-translation">{h.titleFa}</p>}
          <span className="cinema-news-headline-meta">
            {h.source} · {timeAgo(h.pubDate)}
          </span>
        </li>
      ))}
    </ul>
  )
}

function daysUntil(dateStr) {
  const target = new Date(dateStr + 'T00:00:00')
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  return Math.round((target - today) / 86400000)
}

function formatFestivalRange(start, end) {
  const s = new Date(start + 'T00:00:00')
  const e = new Date(end + 'T00:00:00')
  const sameMonth = s.getMonth() === e.getMonth() && s.getFullYear() === e.getFullYear()
  const opts = { day: 'numeric', month: 'short' }
  if (start === end) return s.toLocaleDateString('en-US', { ...opts, year: 'numeric' })
  if (sameMonth) {
    return `${s.getDate()}–${e.toLocaleDateString('en-US', { ...opts, year: 'numeric' })}`
  }
  return `${s.toLocaleDateString('en-US', opts)} – ${e.toLocaleDateString('en-US', { ...opts, year: 'numeric' })}`
}

function FestivalCalendar({ festivals }) {
  const sorted = [...festivals].sort((a, b) => new Date(a.start) - new Date(b.start))
  return (
    <ul className="person-recommendations-list">
      {sorted.map((f) => {
        const startsIn = daysUntil(f.start)
        const endsIn = daysUntil(f.end)
        const isOngoing = startsIn <= 0 && endsIn >= 0
        const isSoon = !isOngoing && startsIn > 0 && startsIn <= 30
        return (
          <li key={f.name} className="person-recommendation-item cinema-news-upcoming-item">
            <a href={f.url} target="_blank" rel="noopener noreferrer" className="cinema-news-upcoming-link">
              <span className="person-recommendation-info">
                <span className="person-recommendation-title">
                  {f.name}
                  {isOngoing && <span className="cinema-news-festival-badge cinema-news-festival-badge-live"> در حال برگزاری</span>}
                  {isSoon && <span className="cinema-news-festival-badge">{startsIn} روز دیگر</span>}
                </span>
                <span className="cinema-news-headline-meta">
                  {formatFestivalRange(f.start, f.end)} · {f.location}
                </span>
              </span>
            </a>
          </li>
        )
      })}
    </ul>
  )
}

function UpcomingList({ items, onSelectPerson, films }) {
  if (!items.length) return <p className="cinema-news-headline-meta">Nothing here right now.</p>
  return (
    <ul className="person-recommendations-list">
      {items.map((u) => {
        const missing = !titleInArchive(films, u.title)
        return (
          <li
            key={`${u.title}-${u.releaseDate}`}
            className={`person-recommendation-item cinema-news-upcoming-item${missing ? ' cinema-news-missing' : ''}`}
          >
            <a
              href={missing ? imdbUrl({ title: u.title, year: String(u.releaseDate || '').slice(0, 4) }) : u.infoUrl || `https://www.themoviedb.org/search?query=${encodeURIComponent(u.title)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="cinema-news-upcoming-link"
            >
              {u.poster && <img src={proxyImg(u.poster)} alt={u.title} className="person-recommendation-poster" onError={(e) => { e.currentTarget.style.display = "none" }} />}
              <span className="person-recommendation-info">
                <span className="person-recommendation-title">{u.title}</span>
                <span className="cinema-news-headline-meta">{formatDate(u.releaseDate)}</span>
              </span>
            </a>
            {u.personName && (
              <button type="button" className="cinema-news-person-link cinema-news-person-link-inline" onClick={() => onSelectPerson(u.personName)}>
                {u.role ? `${u.role} · ` : ''}
                {u.personName}
              </button>
            )}
            {missing && Array.isArray(films) && (
              <OrderBadge
                title={u.title}
                releaseDate={u.releaseDate}
                source="Coming soon (collection)"
                director={u.role && /director/i.test(u.role) ? u.personName : null}
                infoUrl={u.infoUrl}
              />
            )}
          </li>
        )
      })}
    </ul>
  )
}

function PosterGrid({ items, films }) {
  if (!items.length) return <p className="cinema-news-headline-meta">Nothing here right now.</p>
  return (
    <div className="cinema-news-trailer-grid">
      {items.map((g) => {
        const missing = !titleInArchive(films, g.title)
        const cardClass = `cinema-news-trailer-card cinema-news-poster-card${missing ? ' cinema-news-missing' : ''}`
        return (
          <div key={`${g.title}-${g.releaseDate}`} className={cardClass}>
            <a
              className="cinema-news-poster-card-link"
              href={missing ? imdbUrl({ title: g.title, year: String(g.releaseDate || '').slice(0, 4) }) : g.infoUrl || `https://www.themoviedb.org/search?query=${encodeURIComponent(g.title)}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              {g.poster && <img src={proxyImg(g.poster)} alt={g.title} className="cinema-news-trailer-poster" onError={(e) => { e.currentTarget.style.display = "none" }} />}
              {g.rating != null && <span className="cinema-news-rating-badge">★ {g.rating}</span>}
              <span className="cinema-news-trailer-title">{g.title}</span>
              <span className="cinema-news-trailer-date">{formatDate(g.releaseDate)}</span>
            </a>
            {missing && Array.isArray(films) && (
              <OrderBadge title={g.title} releaseDate={g.releaseDate} source="Coming soon (everywhere)" infoUrl={g.infoUrl} />
            )}
          </div>
        )
      })}
    </div>
  )
}

function formatMoney(n) {
  if (!n) return null
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`
  if (n >= 1e6) return `$${(n / 1e6).toFixed(1)}M`
  if (n >= 1e3) return `$${(n / 1e3).toFixed(0)}K`
  return `$${n}`
}

function BoxOfficeChart({ items }) {
  if (!items.length) return null
  const max = Math.max(...items.map((m) => m.revenue || 0))
  return (
    <div className="stats-bars cinema-news-boxoffice-chart">
      {items.map((m) => {
        const pct = max ? Math.round(((m.revenue || 0) / max) * 100) : 0
        return (
          <div key={m.title} className="stats-bar-item">
            <div className="stats-bar-meta">
              <span className="stats-bar-name">{m.title}</span>
              <span className="stats-bar-val">{formatMoney(m.revenue)}</span>
            </div>
            <div className="stats-bar-track">
              <div className="stats-bar-fill cinema-news-boxoffice-fill" style={{ width: `${pct}%` }} />
            </div>
          </div>
        )
      })}
    </div>
  )
}

function BoxOfficeTable({ items }) {
  if (!items.length) return <p className="cinema-news-headline-meta">Nothing here right now.</p>
  return (
    <ol className="cinema-news-boxoffice-list">
      {items.map((m, i) => (
        <li key={m.title} className="cinema-news-boxoffice-row">
          <span className="cinema-news-boxoffice-rank">{i + 1}</span>
          {m.poster && <img src={proxyImg(m.poster)} alt={m.title} className="cinema-news-boxoffice-poster" onError={(e) => { e.currentTarget.style.display = "none" }} />}
          <a href={m.infoUrl} target="_blank" rel="noopener noreferrer" className="cinema-news-boxoffice-title">
            {m.title}
          </a>
          <span className="cinema-news-boxoffice-revenue">{formatMoney(m.revenue)}</span>
        </li>
      ))}
    </ol>
  )
}

function PeopleGrid({ items, subtitleKey }) {
  if (!items.length) return <p className="cinema-news-headline-meta">Nothing here right now.</p>
  return (
    <div className="cinema-news-birthday-grid">
      {items.map((p) =>
        p.infoUrl ? (
          <a key={p.name} href={p.infoUrl} target="_blank" rel="noopener noreferrer" className="cinema-news-birthday-card">
            <span className="person-avatar-circle cinema-news-birthday-avatar">
              {p.photo ? <img src={proxyImg(p.photo)} alt={p.name} className="person-avatar-photo" onError={(e) => { e.currentTarget.style.display = "none" }} /> : p.name[0]?.toUpperCase()}
            </span>
            <span className="cinema-news-birthday-info">
              <span className="cinema-news-birthday-name">{p.name}</span>
              {p[subtitleKey] && <span className="cinema-news-birthday-films">{p[subtitleKey]}</span>}
            </span>
          </a>
        ) : (
          <div key={p.name} className="cinema-news-birthday-card">
            <span className="person-avatar-circle cinema-news-birthday-avatar">
              {p.photo ? <img src={proxyImg(p.photo)} alt={p.name} className="person-avatar-photo" onError={(e) => { e.currentTarget.style.display = "none" }} /> : p.name[0]?.toUpperCase()}
            </span>
            <span className="cinema-news-birthday-info">
              <span className="cinema-news-birthday-name">{p.name}</span>
              {p[subtitleKey] && <span className="cinema-news-birthday-films">{p[subtitleKey]}</span>}
            </span>
          </div>
        )
      )}
    </div>
  )
}

// صفحه‌ی «اخبار سینما». همه‌چیز جدا جدا نمایش داده می‌شه (بدون تب "All"):
// خبر سینما / خبر سریال / اخبار فارسی هرکدوم بخش خودشونو دارن، همین‌طور
// «در راه» کالکشن و «در راه» عمومی هم فیلم/سریال جداست. دیتا از
// /api/cinema-news، سمت سرور کش می‌شه.
export default function CinemaNewsPage({ onBack, onSelectPerson, theme, setTheme, films }) {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState(null) // null = منوی کارت‌های تصویری (مثل Discover)

  const [attempt, setAttempt] = useState(0)
  const [failed, setFailed] = useState(false)
  const [feed, setFeed] = useState('all')
  useEffect(() => {
    const controller = new AbortController()
    let active = true
    const timer = setTimeout(() => controller.abort(), 30000)
    setLoading(true)
    setFailed(false)
    fetch('/api/cinema-news', {signal:controller.signal})
      .then(r => {
        if (!r.ok) throw new Error()
        return r.json()
      })
      .then(d => {
        if (!d || d.error) throw new Error()
        if (active) setData(d)
      })
      .catch(() => { if (active) setFailed(true) })
      .finally(() => {
        clearTimeout(timer)
        if (active) setLoading(false)
      })
    return () => {
      active = false
      clearTimeout(timer)
      controller.abort()
    }
  }, [attempt])

  const birthdays = data?.birthdays || []
  const upcoming = data?.upcoming || []
  const trailers = data?.trailers || []
  const headlinesEn = data?.headlines || []
  const headlinesFa = data?.headlinesFa || []
  const generalMovies = data?.generalUpcoming?.movies || []
  const generalSeries = data?.generalUpcoming?.series || []
  const trendingMoviesWeek = data?.trending?.trendingMoviesWeek || []
  const trendingSeriesWeek = data?.trending?.trendingSeriesWeek || []
  const popularMonth = data?.trending?.popularMonth || []
  const boxOffice = data?.trending?.boxOffice || []
  const trendingPeople = data?.trendingPeople || []
  const newsUpdatedAt = formatUpdatedAt(data?.newsUpdatedAt)
  const bornTodayGeneral = useMemo(
    () =>
      (data?.bornTodayGeneral || []).map((p) => ({
        ...p,
        subtitle: p.age != null ? `Age ${p.age}` : p.birthYear ? String(p.birthYear) : null,
      })),
    [data]
  )

  // پوسترهای کارت‌ها: از داده‌ی خود صفحه، و اگر خالی بود از پوسترهای آرشیو
  const covers = useMemo(() => {
    const pick = (list, key = 'poster') => list.map((x) => x?.[key]).filter(Boolean)
    const fallback = (films || []).filter((f) => f.poster).sort((a, b) => (Number(b.rating) || 0) - (Number(a.rating) || 0)).map((f) => f.poster)
    const mk = (primary, offset) => {
      const out = [...new Set(primary)].slice(0, 3)
      for (let i = offset; out.length < 3 && i < fallback.length; i += 1) if (!out.includes(fallback[i])) out.push(fallback[i])
      return out
    }
    return {
      news: mk(pick(trailers), 0),
      comingsoon: mk([...pick(upcoming), ...pick(generalMovies)], 10),
      trending: mk([...pick(trendingMoviesWeek), ...pick(boxOffice)], 20),
      people: mk(pick(trendingPeople, 'photo'), 30),
      birthdays: mk([...pick(birthdays, 'photo'), ...pick(bornTodayGeneral, 'photo')], 40),
      festivals: mk([], 50),
    }
  }, [trailers, upcoming, generalMovies, trendingMoviesWeek, boxOffice, trendingPeople, birthdays, bornTodayGeneral, films])

  const movieHeadlines = useMemo(() => headlinesEn.filter((h) => classifyHeadline(h.title) === 'movie'), [headlinesEn])
  const seriesHeadlines = useMemo(() => headlinesEn.filter((h) => classifyHeadline(h.title) === 'series'), [headlinesEn])

  const collectionMovies = useMemo(() => upcoming.filter((u) => u.mediaType !== 'series'), [upcoming])
  const collectionSeries = useMemo(() => upcoming.filter((u) => u.mediaType === 'series'), [upcoming])

  const nothingFound =
    !loading &&
    !birthdays.length &&
    !upcoming.length &&
    !trailers.length &&
    !headlinesEn.length &&
    !headlinesFa.length &&
    !generalMovies.length &&
    !generalSeries.length &&
    !trendingMoviesWeek.length &&
    !trendingSeriesWeek.length &&
    !popularMonth.length &&
    !boxOffice.length &&
    !trendingPeople.length &&
    !bornTodayGeneral.length

  const tabHasContent = {
    news: movieHeadlines.length > 0 || seriesHeadlines.length > 0 || headlinesFa.length > 0,
    people: trendingPeople.length > 0 || birthdays.length > 0 || bornTodayGeneral.length > 0,
    comingsoon: upcoming.length > 0 || generalMovies.length > 0 || generalSeries.length > 0,
    trending: trendingMoviesWeek.length > 0 || trendingSeriesWeek.length > 0 || popularMonth.length > 0,
    boxoffice: boxOffice.length > 0,
    trailers: trailers.length > 0,
  }

  return (
    <div className="dashboard-panel cinema-news-page">
      <div className="container">
        <div className="dashboard-topbar">
          <button className="btn btn-ghost folder-back" data-inner-back={tab ? '' : undefined} onClick={() => (tab ? setTab(null) : onBack())}>
            ← Back
          </button>
          {setTheme && (
            <button
              className="btn btn-ghost theme-toggle"
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              title="Toggle dark / light"
            >
              {theme === 'dark' ? <IconSun width={16} height={16} /> : <IconMoon width={16} height={16} />}
            </button>
          )}
        </div>
        <p className="dashboard-eyebrow">Now showing</p>
        <h1 className="dashboard-title">
          <IconNewspaper width={28} height={28} style={{ verticalAlign: 'middle', marginInlineEnd: 8 }} />
          Cinema News
        </h1>
        <p className="person-subtitle" style={{ marginBottom: 20 }}>
          Headlines, upcoming releases, trends and birthdays — built from your own collection
        </p>

        {!tab && (
          <div className="discover-hub-grid">
            {TABS.map((t) => {
              const posters = [0, 1, 2].map((i) => (covers[t.key] || [])[i])
              return (
                <button key={t.key} type="button" className="discover-hub-card" onClick={() => setTab(t.key)}>
                  <span className="discover-hub-posters">
                    {NEWS_BANNERS[t.key] ? (
                      <SureImage className="hub-banner" src={`/news-banners/${NEWS_BANNERS[t.key]}.webp`} alt="" width="1536" height="324" loading="lazy" />
                    ) : t.key === 'festivals' ? FESTIVAL_MARKS.map((m) => (
                      <b key={m.name} className="festival-mark" style={{ background: m.bg, color: m.fg }}>
                        <span>{m.name}</span><small>{m.sub}</small>
                      </b>
                    )) : posters.map((p, i) => p
                      ? <img key={i} src={proxyImg(p)} alt="" loading="eager" decoding="async" onError={(e) => { e.currentTarget.style.visibility = 'hidden' }} />
                      : <i key={i} className="discover-hub-ph" aria-hidden="true" />)}
                  </span>
                  <span className="discover-hub-text">
                    <strong>{t.label}</strong>
                    <small>{t.sub}</small>
                  </span>
                </button>
              )
            })}
          </div>
        )}


        {loading && <div role="status" className="news-loading">
          Loading cinema news...
          <div aria-hidden="true"><i/><i/><i/></div>
        </div>}
        {failed && <div role="alert" className="news-loading">
          Could not load cinema news. <button className="btn btn-ghost" onClick={()=>setAttempt(n=>n+1)}>Retry</button>
        </div>}

        {!failed && tab && nothingFound && (
          <p className="person-subtitle" style={{ marginTop: 12 }}>
            Nothing to show yet — birthdays fill in as you open actor/director pages, and TMDB keys are needed for
            upcoming titles &amp; trailers.
          </p>
        )}

        {!failed && !loading && !nothingFound && tab && !tabHasContent[tab] && (
          <p className="person-subtitle" style={{ marginTop: 12 }}>
            Nothing here yet.
          </p>
        )}

        <div className="cinema-news-stack">
          {tab === 'news' && (movieHeadlines.length > 0 || seriesHeadlines.length > 0 || headlinesFa.length > 0) && (
            <>
              <p className="cinema-news-updated-meta">
                {newsUpdatedAt ? `Updated ${newsUpdatedAt}` : 'Updated recently'} · refreshes every 6 hours
              </p>
              <div className="news-filter" role="group" aria-label="Headlines">
                {Object.entries({all:'All',movies:'Movies',series:'Series',fa:'\u0641\u0627\u0631\u0633\u06cc'}).map(([key,label])=>
                  <button className="btn btn-ghost" key={key} aria-pressed={feed===key} onClick={()=>setFeed(key)}>{label}</button>)}
              </div>
              <div className="stats-section-row cinema-news-row-3 news-columns" data-feed={feed}>
              <div className="stats-box">
                <h3>
                  <IconNewspaper width={15} height={15} /> Movie news
                </h3>
                <HeadlineList items={movieHeadlines} />
              </div>
              <div className="stats-box">
                <h3>
                  <IconNewspaper width={15} height={15} /> Series news
                </h3>
                <HeadlineList items={seriesHeadlines} />
              </div>
              <div className="stats-box">
                <h3>
                  <IconNewspaper width={15} height={15} /> اخبار فارسی
                </h3>
                <HeadlineList items={headlinesFa} rtl />
              </div>
              </div>
            </>
          )}

          {tab === 'people' && trendingPeople.length > 0 && (
            <div className="stats-box">
              <h3>Trending people</h3>
              <PeopleGrid items={trendingPeople} subtitleKey="knownFor" />
            </div>
          )}

          {tab === 'birthdays' && birthdays.length > 0 && (
            <div className="stats-box">
              <h3>
                <IconCake width={15} height={15} /> Birthdays today (your collection)
              </h3>
              <div className="cinema-news-birthday-grid">
                {birthdays.map((b) => (
                  <button key={b.name} type="button" className="cinema-news-birthday-card" onClick={() => onSelectPerson(b.name)}>
                    <span className="person-avatar-circle cinema-news-birthday-avatar">
                      {b.photo ? <img src={proxyImg(b.photo)} alt={b.name} className="person-avatar-photo" onError={(e) => { e.currentTarget.style.display = "none" }} /> : b.name[0]?.toUpperCase()}
                    </span>
                    <span className="cinema-news-birthday-info">
                      <span className="cinema-news-birthday-name">
                        {b.name} {b.age != null ? <span className="person-recommendation-year">({b.age})</span> : null}
                      </span>
                      <span className="cinema-news-birthday-films">{b.films.join(', ')}</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {tab === 'birthdays' && bornTodayGeneral.length > 0 && (
            <div className="stats-box">
              <h3>
                <IconCake width={15} height={15} /> Born today (everywhere)
              </h3>
              <PeopleGrid items={bornTodayGeneral} subtitleKey="subtitle" />
            </div>
          )}

          {tab === 'festivals' && (
            <div className="stats-box">
              <h3>
                <IconCake width={15} height={15} /> Major film festivals & award ceremonies
              </h3>
              <FestivalCalendar festivals={data?.festivals || []} />
            </div>
          )}

          {tab === 'comingsoon' && upcoming.length > 0 && (
            <div className="stats-section-row">
              <div className="stats-box">
                <h3>
                  <IconClapperPlay width={15} height={15} /> Coming soon (your collection) — Movies
                </h3>
                <UpcomingList items={collectionMovies} onSelectPerson={onSelectPerson} films={films} />
              </div>
              <div className="stats-box">
                <h3>
                  <IconClapperPlay width={15} height={15} /> Coming soon (your collection) — Series
                </h3>
                <UpcomingList items={collectionSeries} onSelectPerson={onSelectPerson} films={films} />
              </div>
            </div>
          )}

          {tab === 'comingsoon' && (generalMovies.length > 0 || generalSeries.length > 0) && (
            <div className="stats-section-row">
              <div className="stats-box">
                <h3>
                  <IconClapperPlay width={15} height={15} /> Coming soon (everywhere) — Movies
                </h3>
                <PosterGrid items={generalMovies} films={films} />
              </div>
              <div className="stats-box">
                <h3>
                  <IconClapperPlay width={15} height={15} /> Coming soon (everywhere) — Series
                </h3>
                <PosterGrid items={generalSeries} films={films} />
              </div>
            </div>
          )}

          {tab === 'trending' && (trendingMoviesWeek.length > 0 || trendingSeriesWeek.length > 0) && (
            <div className="stats-section-row">
              <div className="stats-box">
                <h3>Trending this week — Movies</h3>
                <PosterGrid items={trendingMoviesWeek} />
              </div>
              <div className="stats-box">
                <h3>Trending this week — Series</h3>
                <PosterGrid items={trendingSeriesWeek} />
              </div>
            </div>
          )}

          {tab === 'trending' && popularMonth.length > 0 && (
            <div className="stats-box">
              <h3>Popular this month</h3>
              <PosterGrid items={popularMonth} />
            </div>
          )}

          {tab === 'trending' && boxOffice.length > 0 && (
            <div className="stats-section-row">
              <div className="stats-box">
                <h3>Top box office — chart</h3>
                <BoxOfficeChart items={boxOffice} />
              </div>
              <div className="stats-box">
                <h3>Top box office (worldwide revenue)</h3>
                <BoxOfficeTable items={boxOffice} />
              </div>
            </div>
          )}

          {tab === 'comingsoon' && trailers.length > 0 && (
            <div className="stats-box">
              <h3>New trailers</h3>
              <div className="cinema-news-trailer-grid">
                {trailers.map((t) => (
                  <a
                    key={t.title}
                    className="cinema-news-trailer-card"
                    href={`https://www.youtube.com/watch?v=${t.youtubeKey}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {t.poster && <img src={proxyImg(t.poster)} alt={t.title} className="cinema-news-trailer-poster" onError={(e) => { e.currentTarget.style.display = "none" }} />}
                    <span className="cinema-news-trailer-play">▶</span>
                    <span className="cinema-news-trailer-title">{t.title}</span>
                    <span className="cinema-news-trailer-date">{formatDate(t.releaseDate)}</span>
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
