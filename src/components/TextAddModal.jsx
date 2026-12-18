import { useEffect, useMemo, useRef, useState } from 'react'
import { IconClose, IconCheck } from './icons.jsx'
import { useOverlayClose } from '../hooks/useOverlayClose.js'
import { isShelvedLetter } from '../utils/sectionCapacity.js'
import { suggestShelfSpot } from '../utils/shelfSpot.js'
import { proxyImg } from '../utils/proxyImg.js'

// افزودن چندتا فیلم بلوری با متن ساده، هر خط یه فیلم:
//   Title (2026) Studio
// (عبارت‌هایی مثل «زیرنویس فارسی» نادیده گرفته می‌شن؛ این فقط برای بلوریه.)
// مراحل: ۱) متن ← ۲) پیش‌نمایش: برای هر خط فیلمِ پیدا‌شده (پوستر) + جای الفبایی پیشنهادی
// (یا «تکراریه ← یه نسخه اضافه می‌شه») ← ۳) تأیید کاربر و افزودن.
// متن فارسی انتهای خط (مثل «ترجمه اختصاصی فیلم اصلی و ملحقات») نادیده گرفته می‌شه
const ARABIC_RE = /[\u0600-\u06FF\u200c][\u0600-\u06FF\u200c\s]*/g

// هر خط: «Title / Second Name (Year) [Criterion] Studio»
//   - اسم اول → عنوان، اسم دوم (بعد از /) → عنوان اصلی (originalTitle)
//   - [Criterion] → فیلم Criterion؛ هر برچسب دیگه‌ی [..] (مثل [Radiance]) → استودیو/توزیع‌کننده
export function parseFilmLines(text) {
  return String(text || '')
    .split(/\r?\n/)
    .map((raw) => raw.trim())
    .filter(Boolean)
    .map((line) => {
      // علامت ابتدای خط (ستاره، بولت، خط‌تیره) و «(2 BD)» / «(3 discs)» (تعداد دیسک) نادیده گرفته می‌شن
      let clean = line
        .replace(/^[\s*•·\-–—]+/, '')
        .replace(/\(\s*\d+\s*(?:BD|DVD|discs?)\s*\)/gi, ' ')
        .replace(ARABIC_RE, ' ')
        .replace(/\s+/g, ' ')
        .trim()
      let criterion = false
      let tagStudio = ''
      clean = clean.replace(/\[([^\]]*)\]/g, (_, tag) => {
        if (/criterion/i.test(tag)) criterion = true
        else if (tag.trim()) tagStudio = tag.trim()
        return ' '
      })
      clean = clean.replace(/\s+/g, ' ').trim()
      const m = clean.match(/^(.*?)\s*\((\d{4})\)\s*(.*)$/)
      const head = m ? m[1].trim() : clean
      const [first, ...rest] = head.split(/\s+\/\s+|\s*\/\s*(?=[A-Za-z\u00C0-\u024F])/)
      return {
        title: (first || '').trim(),
        originalTitle: rest.join(' / ').trim(),
        year: m ? m[2] : '',
        studio: (tagStudio || (m ? m[3] : '')).trim(),
        criterion,
      }
    })
    .filter((r) => r.title)
}

const norm = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ')

export default function TextAddModal({ onClose, onAddFilm, onAddCopy, existingFilms = [] }) {
  const overlayHandlers = useOverlayClose(onClose)
  const [text, setText] = useState('')
  const [rows, setRows] = useState(null) // null = مرحله‌ی نوشتن
  const [adding, setAdding] = useState(false)
  const [addedCount, setAddedCount] = useState(0)
  const [report, setReport] = useState('')
  const searchTimers = useRef({})

  const parsed = useMemo(() => parseFilmLines(text), [text])
  const physical = useMemo(() => existingFilms.filter((f) => f.mediaType !== 'digital'), [existingFilms])

  // فیلم تکراری: فقط بین بلوری‌ها؛ با شناسه‌ی IMDb (اگه هست) وگرنه عنوان + سال
  const findOwned = (r, cand) =>
    physical.find((f) => {
      if (cand?.imdbId && f.imdbId) return cand.imdbId === f.imdbId
      const t = [f.title, f.originalTitle].map(norm)
      const mine = [r.title, r.originalTitle].map(norm).filter(Boolean)
      if (!mine.some((x) => t.includes(x)) && !(cand && t.includes(norm(cand.title)))) return false
      return !r.year || !f.year || Number(f.year) === Number(r.year)
    }) || null

  // جای پیشنهادی هر ردیف؛ ردیف‌های قبلیِ همین دسته هم تو لیست حساب می‌شن (اسلات درست بیاد)
  const withPlacement = (list) => {
    const virtual = [...existingFilms]
    return list.map((r) => {
      if (r.owned || !r.selected) return { ...r, spot: null }
      const spot = isShelvedLetter(r.title) ? suggestShelfSpot(virtual, r.title) : null
      if (spot) virtual.push({ id: `new-${r.key}`, title: r.title, mediaType: 'physical', closet: spot.closet, row: spot.row, shelf: spot.shelf, copies: 1 })
      return { ...r, spot }
    })
  }

  const lookup = async (r) => {
    try {
      const search = async (q) => {
        const res = await fetch(`/api/title-search?${new URLSearchParams({ q, type: 'movie' }).toString()}`)
        const d = await res.json().catch(() => null)
        return res.ok && Array.isArray(d) ? d : []
      }
      let data = await search(r.title)
      if (!data.length && r.originalTitle) data = await search(r.originalTitle)
      if (!data.length) return []
      // سال یکی‌ها اول
      const y = Number(r.year)
      return [...data].sort((a, b) => Number(b.year === y) - Number(a.year === y))
    } catch {
      return []
    }
  }

  const applyCands = (key, cands) =>
    setRows((prev) =>
      withPlacement(
        prev.map((r) => {
          if (r.key !== key) return r
          const cand = cands[0] || null
          const owned = findOwned(r, cand)
          return { ...r, cands, ci: 0, loading: false, owned, selected: true }
        })
      )
    )

  const goPreview = () => {
    const initial = parsed.map((r, i) => ({ ...r, key: `r${i}`, cands: [], ci: 0, loading: true, owned: findOwned(r, null), selected: true }))
    setRows(withPlacement(initial))
    initial.forEach(async (r) => applyCands(r.key, await lookup(r)))
  }

  const edit = (key, patch) => {
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch, loading: true } : r)))
    clearTimeout(searchTimers.current[key])
    searchTimers.current[key] = setTimeout(async () => {
      let cur
      setRows((prev) => {
        cur = prev.find((r) => r.key === key)
        return prev
      })
      if (cur) applyCands(key, await lookup(cur))
    }, 600)
  }
  useEffect(() => () => Object.values(searchTimers.current).forEach(clearTimeout), [])

  const nextCand = (key) =>
    setRows((prev) =>
      withPlacement(
        prev.map((r) => {
          if (r.key !== key || r.cands.length < 2) return r
          const ci = (r.ci + 1) % r.cands.length
          return { ...r, ci, owned: findOwned(r, r.cands[ci]) }
        })
      )
    )

  const toggle = (key, selected) => setRows((prev) => withPlacement(prev.map((r) => (r.key === key ? { ...r, selected } : r))))

  const selectedCount = (rows || []).filter((r) => r.selected).length
  const newCount = (rows || []).filter((r) => r.selected && !r.owned).length
  const copyCount = (rows || []).filter((r) => r.selected && r.owned).length

  const addSelected = async () => {
    if (!rows || !selectedCount || adding) return
    setAdding(true)
    setAddedCount(0)
    let ok = 0
    for (const r of rows) {
      if (!r.selected) continue
      const cand = r.cands[r.ci] || null
      try {
        if (r.owned) {
          await onAddCopy(r.owned, { criterion: !!r.criterion })
        } else {
          let imdbId = cand?.imdbId
          if (!imdbId && cand?.tmdbId) {
            try {
              const res = await fetch(`/api/title-search/imdb-id?tmdbId=${encodeURIComponent(cand.tmdbId)}&type=movie`)
              const d = await res.json().catch(() => null)
              imdbId = d?.imdbId || undefined
            } catch {}
          }
          const added = await onAddFilm({
            title: r.title.trim(),
            year: r.year ? parseInt(r.year, 10) : cand?.year || undefined,
            originalTitle: r.originalTitle || undefined,
            studio: r.studio || undefined,
            ...(r.criterion ? { criterion: true, criterionCopies: 1 } : {}),
            mediaType: 'physical',
            itemType: 'movie',
            imdbId: imdbId || undefined,
            ...(r.spot ? { closet: r.spot.closet, row: r.spot.row, shelf: r.spot.shelf } : {}),
          })
          if (added === false) throw new Error('add failed')
        }
        ok++
        setAddedCount(ok)
      } catch {
        // یکی fail بشه، بقیه ادامه پیدا می‌کنن
      }
    }
    setAdding(false)
    if (ok > 0) onClose()
    else setReport('Nothing was added — check the messages and try again.')
  }

  return (
    <div className="modal-overlay" {...overlayHandlers}>
      <div className="modal edit-modal photo-scan-modal" onClick={(e) => e.stopPropagation()}>
        <button className="modal-close" onClick={onClose} aria-label="Close">
          <IconClose width={15} height={15} />
        </button>
        <h2 className="edit-title">Add Blu-rays from Text</h2>

        {!rows && (
          <div className="photo-scan-body">
            <p className="export-sub" style={{ marginTop: 0 }}>
              One Blu-ray per line: <code>Title / Second Name (Year) [Criterion] Studio</code> — the second name is saved as the Original Title, <code>[Criterion]</code> marks a Criterion edition, any other <code>[tag]</code> (e.g. <code>[Radiance]</code>) becomes the studio, and trailing Persian text is ignored. You review each film and its shelf spot before anything is added. A film you already own gets one more copy.
            </p>
            <textarea
              className="film-selector-search"
              dir="ltr"
              rows={7}
              style={{ width: '100%', fontFamily: 'inherit', resize: 'vertical' }}
              placeholder={'Beware Boiuna (2026) Lionsgate Films\nSense and Sensibility (2026) Universal Studios'}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            <div className="edit-actions" style={{ marginTop: '14px' }}>
              <span className="film-selector-count" style={{ marginRight: 'auto' }}>{parsed.length} line{parsed.length === 1 ? '' : 's'} recognized</span>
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
              {newCount} new · {copyCount} extra cop{copyCount === 1 ? 'y' : 'ies'} — check that each film is the right one.
            </p>
            {report && <p className="status" style={{ color: 'var(--danger, #e05252)' }}>{report}</p>}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '54vh', overflowY: 'auto' }}>
              {rows.map((r) => {
                const cand = r.cands[r.ci] || null
                return (
                  <div key={r.key} className="photo-scan-step-card" style={{ opacity: r.selected ? 1 : 0.6 }}>
                    <div style={{ display: 'flex', gap: '10px', alignItems: 'flex-start' }}>
                      <div style={{ width: 54, flex: '0 0 54px' }}>
                        {cand?.poster ? (
                          <img src={proxyImg(cand.poster)} alt="" style={{ width: '100%', borderRadius: 4, display: 'block' }} />
                        ) : (
                          <div style={{ width: 54, height: 80, borderRadius: 4, background: 'rgba(255,255,255,0.08)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, textAlign: 'center' }}>
                            {r.loading ? '…' : 'no match'}
                          </div>
                        )}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <label className="photo-scan-step-toggle">
                          <input type="checkbox" checked={r.selected} onChange={(e) => toggle(r.key, e.target.checked)} />
                          <span>
                            {r.owned
                              ? `You already own it (×${r.owned.copies || 1}) → add 1 more copy`
                              : 'Add as a new Blu-ray'}
                          </span>
                        </label>
                        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: 4 }}>
                          <input type="text" className="film-selector-search" dir="ltr" style={{ flex: '2 1 180px' }} value={r.title} onChange={(e) => edit(r.key, { title: e.target.value })} />
                          <input type="text" className="film-selector-search" style={{ flex: '0 0 70px' }} value={r.year} placeholder="Year" onChange={(e) => edit(r.key, { year: e.target.value.replace(/\D/g, '').slice(0, 4) })} />
                          <input type="text" className="film-selector-search" dir="ltr" style={{ flex: '1 1 120px' }} value={r.studio} placeholder="Studio" onChange={(e) => setRows((prev) => prev.map((x) => (x.key === r.key ? { ...x, studio: e.target.value } : x)))} />
                        </div>
                        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center', marginTop: 4 }}>
                          <input type="text" className="film-selector-search" dir="ltr" style={{ flex: '1 1 200px' }} value={r.originalTitle} placeholder="Second name → saved as Original Title" onChange={(e) => edit(r.key, { originalTitle: e.target.value })} />
                          <label className="photo-scan-step-toggle">
                            <input type="checkbox" checked={!!r.criterion} onChange={(e) => setRows((prev) => prev.map((x) => (x.key === r.key ? { ...x, criterion: e.target.checked } : x)))} />
                            <span>Criterion</span>
                          </label>
                        </div>
                        <div style={{ fontSize: 12, marginTop: 5, opacity: 0.9 }}>
                          {cand ? (
                            <>
                              Found: <strong>{cand.title}</strong>{cand.year ? ` (${cand.year})` : ''}
                              {r.cands.length > 1 && (
                                <button type="button" className="btn btn-ghost" style={{ marginLeft: 8, padding: '0 8px' }} onClick={() => nextCand(r.key)}>
                                  Not this one ›
                                </button>
                              )}
                            </>
                          ) : r.loading ? (
                            'Searching…'
                          ) : (
                            'No online match — it will be added with the text you typed.'
                          )}
                        </div>
                        {!r.owned && (
                          <div style={{ fontSize: 13, marginTop: 4 }}>
                            📍{' '}
                            {r.spot ? (
                              <strong>
                                C{r.spot.closet} · R{r.spot.row} · S{r.spot.shelf} · Slot {r.spot.slot}
                              </strong>
                            ) : isShelvedLetter(r.title) ? (
                              'No shelf spot found'
                            ) : (
                              'No shelf spot yet (this letter is not shelved)'
                            )}
                            {r.spot && (
                              <span style={{ opacity: 0.75 }}>
                                {r.spot.prev && r.spot.next ? ` — between “${r.spot.prev}” and “${r.spot.next}”` : r.spot.prev ? ` — after “${r.spot.prev}”` : ` — before “${r.spot.next}”`}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
            <div className="edit-actions" style={{ marginTop: '14px' }}>
              <button className="btn btn-ghost" disabled={adding} onClick={() => setRows(null)}>Back</button>
              <button className="btn btn-primary" disabled={!selectedCount || adding} onClick={addSelected}>
                <IconCheck width={14} height={14} />{' '}
                {adding ? `Adding… ${addedCount}/${selectedCount}` : `Confirm & add ${selectedCount}`}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
