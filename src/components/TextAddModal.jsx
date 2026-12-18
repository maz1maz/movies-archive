import { useMemo, useState } from 'react'
import { IconClose, IconCheck } from './icons.jsx'
import { useOverlayClose } from '../hooks/useOverlayClose.js'
import { isShelvedLetter } from '../utils/sectionCapacity.js'

// افزودن چندتا فیلم با متن ساده، هر خط یه فیلم:
//   Title (2026) Studio زیرنویس فارسی
// عنوان، سال، استودیو/توزیع‌کننده و «زیرنویس فارسی» (و «دوبله») از خط خونده می‌شن؛
// بعد از پیش‌نمایش، هر فیلم با همون POST عادی ساخته می‌شه (متادیتا خودکار پر می‌شه).
const SUBTITLE_RE = /زیرنویس\s*فارسی|زیرنویس/g
const DUBBED_RE = /دوبله(\s*فارسی)?/g

export function parseFilmLines(text) {
  return String(text || '')
    .split(/\r?\n/)
    .map((raw) => raw.trim())
    .filter(Boolean)
    .map((line) => {
      const hasSubtitle = /زیرنویس/.test(line)
      const dubbed = /دوبله/.test(line)
      const clean = line.replace(SUBTITLE_RE, ' ').replace(DUBBED_RE, ' ').replace(/\s+/g, ' ').trim()
      const m = clean.match(/^(.*?)\s*\((\d{4})\)\s*(.*)$/)
      if (m) return { raw: line, title: m[1].trim(), year: m[2], studio: m[3].trim(), hasSubtitle, dubbed }
      return { raw: line, title: clean, year: '', studio: '', hasSubtitle, dubbed }
    })
    .filter((r) => r.title)
}

export default function TextAddModal({ onClose, onAddFilm, defaultMediaType = 'digital', existingFilms = [] }) {
  const overlayHandlers = useOverlayClose(onClose)
  const [text, setText] = useState('')
  const [mediaType, setMediaType] = useState(defaultMediaType)
  const [driveNumber, setDriveNumber] = useState('')
  const [rows, setRows] = useState(null) // null = مرحله‌ی نوشتن؛ آرایه = پیش‌نمایش
  const [adding, setAdding] = useState(false)
  const [addedCount, setAddedCount] = useState(0)

  const norm = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ')
  const kindOf = (f) => (f.mediaType === 'digital' ? 'digital' : 'physical')
  const findDuplicate = (r, mt) =>
    existingFilms.find(
      (f) => kindOf(f) === mt && norm(f.title) === norm(r.title) && (!r.year || !f.year || Number(f.year) === Number(r.year))
    ) || null
  const needsLocation = (r, mt) => mt === 'physical' && isShelvedLetter(r.title)

  const parsed = useMemo(() => parseFilmLines(text), [text])

  const goPreview = () => {
    setRows(
      parsed.map((r) => {
        const dup = findDuplicate(r, mediaType)
        return { ...r, duplicateOf: dup, selected: !dup && !needsLocation(r, mediaType) }
      })
    )
  }

  const update = (i, patch) =>
    setRows((prev) =>
      prev.map((r, idx) => {
        if (idx !== i) return r
        const next = { ...r, ...patch }
        if (patch.title !== undefined || patch.year !== undefined) next.duplicateOf = findDuplicate(next, mediaType)
        return next
      })
    )

  const selectedCount = (rows || []).filter((r) => r.selected).length

  const addSelected = async () => {
    if (!rows || !selectedCount || adding) return
    setAdding(true)
    setAddedCount(0)
    let ok = 0
    for (const r of rows) {
      if (!r.selected || !r.title.trim()) continue
      try {
        await onAddFilm({
          title: r.title.trim(),
          year: r.year ? parseInt(r.year, 10) : undefined,
          studio: r.studio || undefined,
          mediaType,
          itemType: 'movie',
          ...(mediaType === 'digital'
            ? {
                hasSubtitle: r.hasSubtitle || undefined,
                dubbed: r.dubbed || undefined,
                driveNumber: driveNumber.trim() || undefined,
              }
            : {}),
        })
        ok++
        setAddedCount(ok)
      } catch {
        // یکی fail بشه، بقیه ادامه پیدا می‌کنن
      }
    }
    setAdding(false)
    if (ok > 0) onClose()
  }

  return (
    <div className="modal-overlay" {...overlayHandlers}>
      <div className="modal edit-modal photo-scan-modal" onClick={(e) => e.stopPropagation()}>
        <button className="modal-close" onClick={onClose} aria-label="Close">
          <IconClose width={15} height={15} />
        </button>
        <h2 className="edit-title">Add from Text</h2>

        {!rows && (
          <div className="photo-scan-body">
            <p className="export-sub" style={{ marginTop: 0 }}>
              One film per line: <code>Title (Year) Studio</code>. Add <code>زیرنویس فارسی</code> for Persian subtitles
              (and <code>دوبله</code> for dubbed). You can review everything before adding.
            </p>
            <textarea
              className="film-selector-search"
              dir="ltr"
              rows={7}
              style={{ width: '100%', fontFamily: 'inherit', resize: 'vertical' }}
              placeholder={'Beware Boiuna (2026) Lionsgate Films زیرنویس فارسی\nSemolina Pilchard (2026) Last Slate Video زیرنویس فارسی'}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center', marginTop: '10px' }}>
              <label className="edit-field" style={{ margin: 0 }}>
                <span>Add as</span>
                <select className="select" value={mediaType} onChange={(e) => setMediaType(e.target.value)}>
                  <option value="digital">Digital</option>
                  <option value="physical">Physical (Blu-ray)</option>
                </select>
              </label>
              {mediaType === 'digital' && (
                <label className="edit-field" style={{ margin: 0 }}>
                  <span>Drive (optional)</span>
                  <input value={driveNumber} onChange={(e) => setDriveNumber(e.target.value)} placeholder="e.g. 12" />
                </label>
              )}
              <span className="film-selector-count" style={{ marginLeft: 'auto' }}>{parsed.length} line{parsed.length === 1 ? '' : 's'} recognized</span>
            </div>
            <div className="edit-actions" style={{ marginTop: '14px' }}>
              <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
              <button className="btn btn-primary" disabled={!parsed.length} onClick={goPreview}>
                Review {parsed.length || ''}
              </button>
            </div>
          </div>
        )}

        {rows && (
          <div className="photo-scan-body">
            <p className="export-sub" style={{ marginTop: 0 }}>
              {mediaType === 'digital' ? 'Digital' : 'Physical'} · {selectedCount} of {rows.length} will be added
              {mediaType === 'digital' && driveNumber.trim() ? ` · Drive ${driveNumber.trim()}` : ''}
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '52vh', overflowY: 'auto' }}>
              {rows.map((r, i) => (
                <div key={i} className="photo-scan-step-card" style={{ opacity: r.selected ? 1 : 0.65 }}>
                  <label className="photo-scan-step-toggle">
                    <input type="checkbox" checked={r.selected} onChange={(e) => update(i, { selected: e.target.checked })} />
                    <span>
                      {r.duplicateOf
                        ? 'Already in archive — skipped'
                        : needsLocation(r, mediaType)
                        ? 'Needs a shelf location — use + Add Film instead'
                        : 'Add this one'}
                    </span>
                  </label>
                  <div className="photo-scan-step-fields" style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                    <input type="text" className="film-selector-search" dir="ltr" style={{ flex: '2 1 200px' }} value={r.title} onChange={(e) => update(i, { title: e.target.value })} />
                    <input type="text" className="film-selector-search" style={{ flex: '0 0 80px' }} value={r.year} placeholder="Year" onChange={(e) => update(i, { year: e.target.value.replace(/\D/g, '').slice(0, 4) })} />
                    <input type="text" className="film-selector-search" dir="ltr" style={{ flex: '1 1 140px' }} value={r.studio} placeholder="Studio" onChange={(e) => update(i, { studio: e.target.value })} />
                  </div>
                  {mediaType === 'digital' && (
                    <div style={{ display: 'flex', gap: '14px', marginTop: '4px' }}>
                      <label className="photo-scan-step-toggle">
                        <input type="checkbox" checked={!!r.hasSubtitle} onChange={(e) => update(i, { hasSubtitle: e.target.checked })} />
                        <span>Persian subtitle</span>
                      </label>
                      <label className="photo-scan-step-toggle">
                        <input type="checkbox" checked={!!r.dubbed} onChange={(e) => update(i, { dubbed: e.target.checked })} />
                        <span>Dubbed</span>
                      </label>
                    </div>
                  )}
                </div>
              ))}
            </div>
            <div className="edit-actions" style={{ marginTop: '14px' }}>
              <button className="btn btn-ghost" disabled={adding} onClick={() => setRows(null)}>Back</button>
              <button className="btn btn-primary" disabled={!selectedCount || adding} onClick={addSelected}>
                <IconCheck width={14} height={14} /> {adding ? `Adding… ${addedCount}/${selectedCount}` : `Add ${selectedCount} film${selectedCount === 1 ? '' : 's'}`}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
