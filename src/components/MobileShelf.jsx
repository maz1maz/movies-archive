import { useLayoutEffect, useRef, useState } from 'react'
import { proxyImg } from '../utils/proxyImg.js'

// ترتیب نسخه‌ها همان ترتیب قفسه‌ی فیزیکی است. نسخه‌های تکراری جایگاه مستقل دارند.
export default function MobileShelf({ cases, start, onOpen }) {
  const track = useRef(null)
  const [active, setActive] = useState(start)
  const index = Math.min(active, cases.length - 1)
  const { f, copyIdx } = cases[index]
  const go = (i, smooth = true) => {
    const el = track.current
    const item = el?.children[i]
    if (!item) return
    const left = item.offsetLeft + item.offsetWidth / 2 - el.clientWidth / 2
    el.scrollTo({ left, behavior: smooth && !window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto' })
  }
  useLayoutEffect(() => {
    setActive(start)
    go(start, false)
  }, [start])
  const update = e => {
    const el = e.currentTarget
    if (el.children.length < 2) return
    const step = el.children[1].offsetLeft - el.children[0].offsetLeft
    if (step > 0) setActive(Math.max(0, Math.min(cases.length - 1, Math.round(el.scrollLeft / step))))
  }

  return (
    <section className="mobile-shelf" aria-label="Shelf covers" dir="ltr">
      <div className="mobile-shelf-track" ref={track} onScroll={update}>
        {cases.map(({ f: film, copyIdx: copy }, i) => (
          <button type="button" className="mobile-shelf-cover" key={film.id + ':' + copy}
            aria-label={film.title + ' · Slot ' + (i + 1)} aria-current={i === index ? 'true' : undefined}
            onClick={() => i === index ? onOpen(film) : go(i)}>
            <span>{film.title}</span>
            {film.poster && <img loading={Math.abs(i - index) <= 1 ? 'eager' : 'lazy'} decoding="async"
              src={proxyImg(film.poster)} alt="" onError={e => { e.currentTarget.hidden = true }} />}
          </button>
        ))}
      </div>
      <div className="mobile-shelf-nav">
        <button type="button" aria-label="Previous slot" disabled={!index} onClick={() => go(index - 1)}>←</button>
        <strong aria-live="polite">Slot {index + 1} / {cases.length}{f.copies > 1 ? ' · Copy ' + (copyIdx + 1) + '/' + f.copies : ''}</strong>
        <button type="button" aria-label="Next slot" disabled={index === cases.length - 1} onClick={() => go(index + 1)}>→</button>
      </div>
      <div className="mobile-shelf-info">
        <div>
          <h3>{f.title}</h3>
          <p>{[f.year, f.director, f.rating && '★ ' + f.rating].filter(Boolean).join(' · ')}</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => onOpen(f)}>Open case</button>
      </div>
    </section>
  )
}
