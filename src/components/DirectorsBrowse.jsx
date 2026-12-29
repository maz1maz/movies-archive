import { useMemo, useState } from 'react'
import { proxyImg } from '../utils/proxyImg.js'

// مرور کارگردان‌ها: بیشترین فیلم تو آرشیو اول؛ کلیک = صفحه‌ی خود کارگردان
const splitNames = (s) => String(s || '').split(',').map((x) => x.trim()).filter(Boolean)

export default function DirectorsBrowse({ films = [], onOpenPerson }) {
  const [q, setQ] = useState('')
  const list = useMemo(() => {
    const map = new Map()
    const seen = new Set()
    for (const f of films) {
      const id = f.imdbId || `${String(f.title || '').toLowerCase()}::${f.year || ''}`
      for (const name of splitNames(f.director)) {
        const k = `${name}|${id}`
        if (seen.has(k)) continue
        seen.add(k)
        const e = map.get(name) || { name, count: 0, posters: [] }
        e.count++
        if (f.poster && e.posters.length < 4) e.posters.push(f.poster)
        map.set(name, e)
      }
    }
    return [...map.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
  }, [films])
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase()
    return (t ? list.filter((d) => d.name.toLowerCase().includes(t)) : list.filter((d) => d.count >= 3)).slice(0, 120)
  }, [list, q])
  return (
    <section className="directors-browse">
      <div className="directors-browse-tools">
        <input className="film-selector-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a director…" />
        <span className="export-sub">{q ? `${shown.length} found` : `Directors with 3+ films · ${shown.length} shown`}</span>
      </div>
      <div className="directors-grid">
        {shown.map((d) => (
          <button key={d.name} type="button" className="director-card" onClick={() => onOpenPerson?.(d.name)}>
            <span className="director-card-posters">
              {d.posters.slice(0, 3).map((p, i) => <img key={i} src={proxyImg(p)} alt="" loading="lazy" />)}
            </span>
            <span className="director-card-name">{d.name}</span>
            <span className="director-card-count">{d.count} films</span>
          </button>
        ))}
        {!shown.length && <p className="dashboard-panel-loading">No directors found.</p>}
      </div>
    </section>
  )
}
