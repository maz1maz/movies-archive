import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useAuth } from '../context/AuthContext.jsx'
import { useOverlayClose } from '../hooks/useOverlayClose.js'
import { proxyImg } from '../utils/proxyImg.js'
import { IconClose, IconSearch, IconStar } from './icons.jsx'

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
  const facts = [film.year, film.itemType === 'series' ? 'Series' : null, film.runtime ? `${film.runtime} min` : null, film.formats.join(' + ')]
  // portal: پنل شیشه‌ای backdrop-filter داره و position:fixed رو داخل خودش زندانی می‌کنه
  return createPortal(
    <div className="modal-overlay" {...overlay}>
      <div className="landing-film" role="dialog" aria-modal="true" aria-label={film.title}>
        <Poster film={film} />
        <div>
          <h3>{film.title}</h3>
          <p>{facts.filter(Boolean).join(' · ')}</p>
          {film.rating > 0 && (
            <p>
              <IconStar width={14} height={14} className="landing-gold-icon" /> {film.rating}
            </p>
          )}
          {film.genre.length > 0 && <p>{film.genre.join(', ')}</p>}
          {film.director && <p>Directed by {film.director}</p>}
          {film.synopsis && <p>{film.synopsis}</p>}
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
// children (ردیف پوسترها) تا وقتی چیزی جست‌وجو نشده دیده می‌شه.
export default function LandingSearch({ children }) {
  const [query, setQuery] = useState('')
  const [found, setFound] = useState({ term: '', films: [] })
  const [open, setOpen] = useState(null)
  const term = query.trim()
  const active = term.length >= MIN_CHARS
  const boxRef = useRef(null)

  // روی گوشی کادر پایین صفحه‌ست و نتیجه‌ها زیر کیبورد می‌موندن
  useEffect(() => {
    if (active && window.matchMedia('(max-width: 900px)').matches) boxRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' })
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
      {active ? (
        <div className="landing-results">
          <div role="status">{status && <p>{status}</p>}</div>
          {!pending && found.films.length > 0 && (
            <div className="landing-results-grid">
              {found.films.map((film, i) => (
                <button type="button" className="landing-result" key={i} onClick={() => setOpen(film)}>
                  <Poster film={film} />
                  <b>{film.title}</b>
                  {film.year}
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        children
      )}
      {open && <FilmCard film={open} onClose={() => setOpen(null)} />}
    </>
  )
}
