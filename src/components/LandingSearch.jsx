import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useAuth } from '../context/AuthContext.jsx'
import { useOverlayClose } from '../hooks/useOverlayClose.js'
import { proxyImg } from '../utils/proxyImg.js'
import { IconClose, IconSearch } from './icons.jsx'

const MIN_CHARS = 3

function Poster({ film }) {
  const [broken, setBroken] = useState(false)
  return film.poster && !broken ? (
    <img className="landing-result-poster" src={proxyImg(film.poster)} alt="" loading="lazy" onError={() => setBroken(true)} />
  ) : (
    <span className="landing-result-poster" />
  )
}

function FilmCard({ film, onClose }) {
  const { openLogin } = useAuth()
  const overlay = useOverlayClose(onClose)
  const closeRef = useRef(null)
  useEffect(() => {
    const before = document.activeElement
    closeRef.current?.focus()
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      before?.focus?.()
    }
  }, [])
  const hours = film.runtime >= 60 ? `${Math.floor(film.runtime / 60)}h ` : ''
  const facts = [
    film.year,
    film.itemType === 'series' ? 'Series' : null,
    film.genre.join(', '),
    film.runtime ? `${hours}${film.runtime % 60 ? `${film.runtime % 60}m` : ''}`.trim() : null,
  ]
  const same = (t) => t.trim().toLowerCase() === film.title.trim().toLowerCase()
  const scores = [
    film.rating > 0 && ['IMDb', film.rating],
    film.metascore && ['Metacritic', film.metascore],
    film.rottenTomatoes && ['Rotten Tomatoes', film.rottenTomatoes],
  ].filter(Boolean)
  const details = [
    ['Director', film.director],
    ['Cast', film.cast.join(', ')],
    ['Tagline', film.tagline && <em>“{film.tagline}”</em>],
    ['Language', film.language],
    ['Country', film.country],
    ['Release date', film.releaseDate],
    ['Production', film.companies.join(', ')],
  ].filter(([, value]) => value)
  // portal: پنل شیشه‌ای backdrop-filter داره و position:fixed رو داخل خودش زندانی می‌کنه
  return createPortal(
    <div className="modal-overlay" {...overlay}>
      <div className="landing-film" role="dialog" aria-modal="true" aria-label={film.title}>
        <header>
          <h3>{film.title}</h3>
          {film.originalTitle && !same(film.originalTitle) && <p>{film.originalTitle}</p>}
          {film.faTitle && !same(film.faTitle) && (
            <p>
              <bdi dir="rtl" lang="fa">{film.faTitle}</bdi>
            </p>
          )}
          <p>{facts.filter(Boolean).join(' | ')}</p>
        </header>
        <div className="landing-film-side">
          <Poster film={film} />
          <div className="landing-film-badges">
            {film.formats.map((f) => (
              <span key={f}>{f}</span>
            ))}
          </div>
        </div>
        <div className="landing-film-main">
          {scores.length > 0 && (
            <div className="landing-film-badges landing-film-scores">
              {scores.map(([name, value]) => (
                <span key={name}>
                  {name} <b>{value}</b>
                </span>
              ))}
            </div>
          )}
          <div className="landing-film-info">
            {film.synopsis && (
              <section>
                <h4>Synopsis</h4>
                <p>{film.synopsis}</p>
              </section>
            )}
            {film.themes.length > 0 && (
              <section>
                <h4>Themes</h4>
                <div className="landing-film-badges">
                  {film.themes.map((t) => (
                    <span key={t}>{t}</span>
                  ))}
                </div>
              </section>
            )}
            {details.map(([label, value]) => (
              <section key={label}>
                <h4>{label}</h4>
                <p>{value}</p>
              </section>
            ))}
            {!film.synopsis && !details.length && <p>No details yet for this title.</p>}
          </div>
          <button
            type="button"
            className="landing-btn landing-btn-gold"
            onClick={() => {
              onClose()
              openLogin()
            }}
          >
            Log in for the full card
          </button>
        </div>
        <button type="button" className="landing-film-close" ref={closeRef} onClick={onClose} aria-label="Close">
          <IconClose width={18} height={18} />
        </button>
      </div>
    </div>,
    document.body
  )
}

// جست‌وجوی صفحه‌ی ورود؛ بدون لاگین کار می‌کنه و سرور فقط اطلاعات عمومی فیلم رو می‌ده.
// کادر روی عکس بالای صفحه‌ست و نتیجه‌ها تو resultsIn (نوار زیر عکس) باز می‌شن.
export default function LandingSearch({ resultsIn, initialQuery = '' }) {
  const [query, setQuery] = useState(initialQuery)
  const [found, setFound] = useState({ term: '', films: [] })
  const [open, setOpen] = useState(null)
  const term = query.trim()
  const active = term.length >= MIN_CHARS
  const boxRef = useRef(null)

  // کادر بیاد بالای صفحه تا نتیجه‌های زیر عکس (و بالای کیبورد گوشی) دیده بشن
  useEffect(() => {
    if (active) boxRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }, [active])

  useEffect(() => {
    if (!active) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      fetch('/api/public/search?' + new URLSearchParams({ q: term }), { signal: controller.signal })
        .then(async (r) => {
          const data = await r.json().catch(() => ({}))
          if (!r.ok || !Array.isArray(data.films)) throw new Error(r.status === 429 ? 'Too many searches. Try again in a minute.' : 'Search failed. Try again in a moment.')
          setFound({ ...data, term })
        })
        .catch((e) => {
          if (!controller.signal.aborted) setFound({ term, films: [], error: e instanceof TypeError ? 'Search failed. Check your connection.' : e.message })
        })
    }, 450)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [term, active])

  const pending = found.term !== term
  const status = pending
    ? 'Searching…'
    : found.error || (!found.films.length ? `Nothing found for “${term}”.` : found.suggested ? `No exact match for “${term}”. Did you mean:` : '')

  return (
    <>
      <label className="landing-search" ref={boxRef}>
        <IconSearch width={17} height={17} />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && setQuery('')}
          placeholder="Search the archive…"
          aria-label="Search the archive by title"
          autoComplete="off"
          enterKeyHint="search"
          maxLength={60}
        />
        {query && (
          <button type="button" onClick={() => setQuery('')} aria-label="Clear search">
            <IconClose width={16} height={16} />
          </button>
        )}
      </label>
      {active && resultsIn && createPortal(
        <div className="landing-results">
          <div role="status">{status && <p>{status}</p>}</div>
          {!pending && found.films.length > 0 && (
            <div className="landing-results-grid">
              {found.films.map((film, i) => (
                <button type="button" className="landing-result" key={i} onClick={() => setOpen(film)}>
                  <Poster film={film} />
                  <b>{film.title}</b>
                  {film.year}
                  <small>{film.formats?.join(' · ')}</small>
                </button>
              ))}
            </div>
          )}
        </div>,
        resultsIn
      )}
      {open && <FilmCard film={open} onClose={() => setOpen(null)} />}
    </>
  )
}
