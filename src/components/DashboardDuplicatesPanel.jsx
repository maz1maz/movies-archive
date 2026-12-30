import { proxyImg } from '../utils/proxyImg.js'
import { useEffect, useState } from 'react'
import { IconClose } from './icons.jsx'
import FilmModal from './FilmModal.jsx'
import EditModal from './EditModal.jsx'
import { useAuth } from '../context/AuthContext.jsx'
import { driveSortValue, parseDriveNumbers } from '../utils/driveDisplay.js'
import { useOverlayClose } from '../hooks/useOverlayClose.js'

const SCOPES = [
  { key: 'all', label: 'Everything' },
  { key: 'both', label: 'Physical + Digital' },
  { key: 'physical', label: 'Blu-ray (Physical)' },
  { key: 'digital', label: 'Digital' },
  { key: 'series', label: 'Series only' },
  { key: 'movies', label: 'Movies only' },
]

const REASONS = {
  imdb: 'Same film, different title',
  check: 'Same IMDb link, but the year or number differs — one link may be wrong',
}

// فقط فیلم‌های دیجیتالی که مطمئنیم یکی‌ان؛ «لینک یکی ولی سال یا شماره متفاوت» نه
const linksConflict = (group) => new Set(group.map((f) => f.imdbId).filter(Boolean)).size > 1
const canMerge = (group) =>
  Boolean(group[0].matchReason) && group[0].matchReason !== 'check' && !linksConflict(group) && group.every((f) => f.mediaType === 'digital' && f.itemType !== 'series')
const drivesOf = (group) =>
  [...new Set(group.flatMap((f) => parseDriveNumbers(f.driveNumber)))].sort((a, b) => driveSortValue(a) - driveSortValue(b)).map((d) => `Drive ${d}`).join(', ')
const oldest = (group) => [...group].sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')))[0].id
const quality = (f) => [f.resolution, f.videoFormat].filter(Boolean).join(' ')

export default function DashboardDuplicatesPanel({ films = [], onOpenFilm, onFilmsChanged }) {
  const { isGuest, openLogin } = useAuth()
  const [scope, setScope] = useState('all')
  const [groups, setGroups] = useState(null)
  const [busyId, setBusyId] = useState(null)
  const [keepIds, setKeepIds] = useState({}) // کارتی که کاربر برای هر گروه نگه می‌دارد
  const [mergedNote, setMergedNote] = useState('')
  const [compareGroup, setCompareGroup] = useState(null)
  const [editingFilm, setEditingFilm] = useState(null)
  const compareOverlayHandlers = useOverlayClose(() => setCompareGroup(null))

  // این اسکن کل جدول رو می‌خونه، برای همین دیگه خودکار (با باز شدن تب) اجرا
  // نمی‌شه — فقط با کلیک صریح و وارد کردن دوباره‌ی رمز.
  const load = (s) => {
    const password = window.prompt('برای اجرای اسکن دوباره‌ی موارد تکراری، رمز عبورت رو وارد کن:')
    if (!password) return
    setGroups(null)
    fetch(`/api/duplicates?scope=${s}`, { headers: { 'X-Confirm-Password': password } })
      .then((r) => {
        if (!r.ok) return r.json().then((e) => Promise.reject(new Error(e.error || 'Failed')))
        return r.json()
      })
      .then((data) => setGroups(Array.isArray(data) ? data : []))
      .catch((e) => {
        alert(e.message === 'Incorrect password' ? 'رمز اشتباهه.' : `خطا در اسکن: ${e.message}`)
        setGroups([])
      })
  }

  // این اسکن کل جدول رو می‌خونه، پس دیگه با باز شدن تب یا عوض شدن scope
  // خودکار اجرا نمی‌شه — فقط با کلیک صریح روی دکمه‌ی «اسکن» و وارد کردن رمز.

  // ردیف حذف‌شده رو از همین نتیجه برمی‌داریم. قبلاً بعد از هر حذف کل آرشیو دوباره
  // اسکن می‌شد و هر بار رمز می‌خواست.
  const removeEntry = (id) => {
    setGroups((prev) => prev && prev.map((g) => g.filter((f) => f.id !== id)).filter((g) => g.length > 1))
    setCompareGroup(null)
    if (onFilmsChanged) onFilmsChanged()
  }

  const handleDelete = async (id, title) => {
    if (isGuest) return openLogin()
    if (!window.confirm(`Delete this entry (${title})? You can restore it later from the Trash tab.`)) return
    setBusyId(id)
    try {
      const res = await fetch(`/api/films/${id}`, { method: 'DELETE' })
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Delete failed')
      removeEntry(id)
      setEditingFilm(null)
    } catch (e) {
      alert(e.message)
    } finally {
      setBusyId(null)
    }
  }

  const handleMerge = async (group, keepId) => {
    if (isGuest) return openLogin()
    setBusyId(keepId)
    try {
      const res = await fetch('/api/films/merge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ keepId, removeIds: group.filter((f) => f.id !== keepId).map((f) => f.id) }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Merge failed')
      setGroups((prev) => prev && prev.filter((g) => !g.some((f) => f.id === keepId)))
      setCompareGroup(null)
      setMergedNote(`${group.find((f) => f.id === keepId).title} is now one card${data.driveNumber ? `: ${data.driveNumber}` : ''}. ${group.length > 2 ? 'The other entries are' : 'The other entry is'} in Trash.`)
      if (onFilmsChanged) onFilmsChanged()
    } catch (e) {
      alert(e.message)
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="oscars-panel">
      <div className="card oscars-controls">
        <p className="oscars-intro">
          {scope === 'both'
            ? 'Titles you own on both Blu-ray and digital — not duplicates to clean up, just a combined view.'
            : 'The same film entered more than once on one media type, matched by title and year or by IMDb link — usually an accidental double entry, not intentional multi-copy tracking (that uses the Copies counter on a single entry instead).'}
        </p>
        <div className="row row-wrap oscars-filters">
          <div className="oscars-field">
            <label>Check where?</label>
            <select className="input" value={scope} onChange={(e) => setScope(e.target.value)}>
              {SCOPES.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
          <button className="btn btn-primary" onClick={() => load(scope)} style={{ alignSelf: 'flex-end' }}>
            Scan for duplicates
          </button>
        </div>
      </div>

      <section>
        {mergedNote && <p className="dup-note" role="status">{mergedNote}</p>}
        {groups === null ? (
          <div className="empty">Click "Scan for duplicates" to check — this reads the whole archive, so it asks for your password each time.</div>
        ) : groups.length === 0 ? (
          <div className="empty">No duplicates found here — looks clean. 🎬</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18, marginTop: 16 }}>
            {groups.map((group) => {
              const mergeable = canMerge(group)
              const keepId = group.some((f) => f.id === keepIds[group[0].id]) ? keepIds[group[0].id] : oldest(group)
              const qualities = new Set(group.map(quality))
              return (
              <div key={group[0].id} className="card oscars-category-block" style={{ padding: 16 }}>
                <h3
                  className="oscars-category-title"
                  style={{ borderBottom: 'none', marginBottom: 4, cursor: 'pointer' }}
                  onClick={() => setCompareGroup(group)}
                  title="Click to compare these entries side by side"
                >
                  {group[0].title} {group[0].year ? `(${group[0].year})` : ''} — {group.length} entries
                  <span style={{ fontSize: 11, color: 'var(--accent)', fontWeight: 500, marginInlineStart: 10 }}>
                    Compare →
                  </span>
                </h3>
                {group[0].matchReason && (
                  <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                    {[linksConflict(group) ? 'Different IMDb links — probably different films' : REASONS[group[0].matchReason], group[0].samePlace ? 'Same location' : 'Different locations'].filter(Boolean).join(' · ')}
                  </div>
                )}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10 }}>
                  {group.map((f) => (
                    <div
                      key={f.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                        padding: '6px 0',
                        borderBottom: '1px solid var(--border)',
                      }}
                    >
                      {mergeable && (
                        <input
                          type="radio"
                          name={`keep-${group[0].id}`}
                          checked={f.id === keepId}
                          onChange={() => setKeepIds((prev) => ({ ...prev, [group[0].id]: f.id }))}
                          aria-label={`Keep ${f.title}, ${f.driveNumber || 'no drive'}`}
                          title="Keep this card"
                        />
                      )}
                      <div style={{ width: 32, height: 46, flexShrink: 0, borderRadius: 4, overflow: 'hidden', background: 'var(--surface-2)' }}>
                        {f.poster && <img src={proxyImg(f.poster)} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
                      </div>
                      <div style={{ flex: 1, minWidth: 0, fontSize: 12.5, color: 'var(--muted)' }}>
                        <div style={{ color: 'var(--text)', fontWeight: 600 }}>
                          {f.title} {f.year ? `(${f.year})` : ''}
                        </div>
                        {f.director && <div>{f.director}</div>}
                        {f.mediaType === 'digital'
                          ? f.driveNumber || 'No drive set'
                          : `Closet ${f.closet || '—'} / Row ${f.row || '—'} / Section ${f.shelf || '—'}`}{' '}
                        · {f.itemType === 'series' ? 'Series' : 'Movie'} · {f.mediaType === 'digital' ? quality(f) || '—' : f.format || '—'} ·{' '}
                        {f.copies > 1 ? `${f.copies} copies` : '1 copy'}
                      </div>
                      <button className="btn btn-sm" onClick={() => onOpenFilm(f)}>
                        View
                      </button>
                      <button
                        className="btn btn-sm btn-ghost"
                        onClick={() => handleDelete(f.id, f.title)}
                        disabled={busyId === f.id}
                        style={{ color: 'var(--marquee-ruby, #9c2b3c)' }}
                      >
                        {busyId === f.id ? 'Deleting…' : 'Delete'}
                      </button>
                    </div>
                  ))}
                </div>
                {mergeable && (
                  <div className="dup-merge">
                    <span>
                      Keeps <strong>{group.find((f) => f.id === keepId).title}</strong> with <strong>{drivesOf(group) || 'no drive'}</strong>
                      {qualities.size > 1 && ' · The copies differ in quality; the kept card shows its own'}
                    </span>
                    <button type="button" className="btn btn-sm btn-primary" onClick={() => handleMerge(group, keepId)} disabled={busyId === keepId}>
                      {busyId === keepId ? 'Merging…' : 'Merge'}
                    </button>
                  </div>
                )}
              </div>
              )
            })}
          </div>
        )}
      </section>

      {compareGroup && (
        <div className="modal-overlay" {...compareOverlayHandlers}>
          <div
            className="modal modal-compare"
            onClick={(e) => e.stopPropagation()}
            style={{ width: 'min(1400px, 96vw)', maxHeight: '92vh', overflowY: 'auto', padding: 20 }}
          >
            <div className="stats-header">
              <h2>
                Comparing {compareGroup.length} entries — {compareGroup[0].title}
              </h2>
              <button className="icon-btn" onClick={() => setCompareGroup(null)}>
                <IconClose width={18} height={18} />
              </button>
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: `repeat(${Math.min(compareGroup.length, 2)}, 1fr)`,
                gap: 16,
              }}
            >
              {compareGroup.map((entry) => {
                const full = films.find((f) => f.id === entry.id) || entry
                return (
                  <div key={entry.id} className="card" style={{ padding: 12, overflow: 'hidden' }}>
                    <FilmModal
                      film={full}
                      films={films}
                      panel
                      hasBluray={false}
                      hasDigital={false}
                      onClose={() => {}}
                      onEdit={(f) => {
                        if (isGuest) return openLogin()
                        setEditingFilm(f)
                      }}
                      onNavigate={() => {}}
                      onSaveSeasonDrive={async (f, seasonDrives) => {
                        await fetch(`/api/films/${f.id}`, {
                          method: 'PATCH',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ seasonDrives }),
                        })
                        if (onFilmsChanged) onFilmsChanged()
                      }}
                    />
                    <button
                      className="btn btn-sm btn-ghost"
                      style={{ marginTop: 10, width: '100%', color: 'var(--marquee-ruby, #9c2b3c)' }}
                      onClick={() => handleDelete(entry.id, full.title)}
                      disabled={busyId === entry.id}
                    >
                      {busyId === entry.id ? 'Deleting…' : 'Delete this one'}
                    </button>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      )}
      {editingFilm && (
        <EditModal
          film={editingFilm}
          onClose={() => setEditingFilm(null)}
          onSave={async (patch) => {
            const res = await fetch(`/api/films/${editingFilm.id}`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(patch),
            })
            if (!res.ok) return alert((await res.json().catch(() => ({}))).error || 'Save failed')
            setGroups((prev) => prev && prev.map((g) => g.map((f) => (f.id === editingFilm.id ? { ...f, ...patch } : f))))
            setEditingFilm(null)
            setCompareGroup(null)
            if (onFilmsChanged) onFilmsChanged()
          }}
          onDelete={() => handleDelete(editingFilm.id, editingFilm.title)}
        />
      )}
    </div>
  )
}
