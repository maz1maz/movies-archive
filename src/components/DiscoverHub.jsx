import { useMemo } from 'react'
import { proxyImg } from '../utils/proxyImg.js'
import ThemeToggle from './ThemeToggle.jsx'
import SureImage from './SureImage.jsx'

// صفحه‌ی «Discover Cinema»: کارت‌های تصویری (پوستر) به‌جای ردیف تب
const CARDS = [
  { key: 'year', title: 'The Year in Film', sub: 'Best of each year' },
  { key: 'movements', title: 'Movements & Cult', sub: 'New waves, cult & avant-garde' },
  { key: 'oscars', title: 'Awards & Oscars', sub: 'Winners & nominees' },
  { key: 'genretops', title: 'Best by Genre', sub: 'Top films per genre' },
  { key: 'crafts', title: 'Best by Craft', sub: 'Cinematography, music, editing…' },
  { key: 'directors', title: 'Directors', sub: 'Browse filmographies' },
  { key: 'recommend', title: 'What to Watch', sub: 'Tonight’s pick' },
  { key: 'watchlists', title: 'Watchlists', sub: 'Saved for later' },
  { key: 'followed', title: 'People I Follow', sub: 'Directors & actors' },
  { key: 'collections', title: 'Collections', sub: 'Bond, Batman & other series' },
  { key: 'themes', title: 'Themes & Eras', sub: 'Subjects, periods, black & white' },
]

// بنر اختصاصی هر کارت (public/discover-banners)
const BANNERS = {
  year: 'the-year-in-film', movements: 'movements-and-cult', oscars: 'awards-and-oscars', genretops: 'best-by-genre',
  crafts: 'best-by-craft', directors: 'directors', recommend: 'what-to-watch', watchlists: 'watchlists',
  followed: 'people-i-follow', collections: 'collections', themes: 'themes-and-eras',
}

const rating = (f) => Number(f.rating) || 0
const pickers = {
  year: (f) => Number(f.year) >= 1990,
  movements: (f) => f.cinematicMovement || f.cultClassic,
  oscars: (f) => /oscar|academy/i.test(JSON.stringify(f.festivalAwards || '')),
  genretops: () => true,
  crafts: (f) => f.cinematicMovement || rating(f) >= 8,
  directors: () => true,
  recommend: (f) => !f.watched,
  watchlists: (f) => f.watchlisted,
  followed: () => true,
  collections: (f) => f.collectionName,
  themes: (f) => f.wikidata && Object.keys(f.wikidata).length,
}

export default function DiscoverHub({ films = [], onBack, onOpen }) {
  const covers = useMemo(() => {
    const withPoster = films.filter((f) => f.poster).sort((a, b) => rating(b) - rating(a) || String(a.title).localeCompare(String(b.title)))
    const used = new Set()
    const out = {}
    CARDS.forEach((c) => {
      const test = pickers[c.key] || (() => true)
      const chosen = []
      for (const f of withPoster) {
        if (chosen.length >= 3) break
        const id = f.imdbId || f.id
        if (used.has(id) || !test(f)) continue
        used.add(id)
        chosen.push(f.poster)
      }
      for (const f of withPoster) {
        if (chosen.length >= 3) break
        const id = f.imdbId || f.id
        if (used.has(id)) continue
        used.add(id)
        chosen.push(f.poster)
      }
      out[c.key] = chosen
    })
    return out
  }, [films])
  return (
    <main className="dashboard-panel discover-hub">
      <div className="container">
        <div className="dashboard-topbar">
          <button className="btn btn-ghost folder-back" onClick={onBack}>← Back</button>
          <ThemeToggle />
        </div>
        <p className="dashboard-eyebrow">Explore</p>
        <h1 className="dashboard-title">Discover Cinema</h1>
        <div className="discover-hub-grid">
          {CARDS.map((c) => (
            <button key={c.key} type="button" className="discover-hub-card" onClick={() => onOpen(c.key)}>
              <span className="discover-hub-posters">
                {/* همیشه ۳ جای پوستر؛ تا بارگذاری، placeholder متحرک نشان داده می‌شود و عکس‌ها فوری (eager) لود می‌شوند */}
                {BANNERS[c.key] ? (
                  <SureImage className="hub-banner" src={`/discover-banners/${BANNERS[c.key]}.webp`} alt="" width="1536" height="324" loading="lazy" />
                ) : [0, 1, 2].map((i) => {
                  const p = (covers[c.key] || [])[i]
                  return p
                    ? <img key={i} src={proxyImg(p)} alt="" loading="eager" decoding="async" />
                    : <i key={i} className="discover-hub-ph" aria-hidden="true" />
                })}
              </span>
              <span className="discover-hub-text">
                <strong>{c.title}</strong>
                <small>{c.sub}</small>
              </span>
            </button>
          ))}
        </div>
      </div>
    </main>
  )
}
