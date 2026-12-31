import ThemeToggle from './ThemeToggle.jsx'
import { readPage } from '../utils/readArchive.js'
import MobileShelf from './MobileShelf.jsx'
import { shelfWindow } from '../utils/shelfWindow.js'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { sortKey, compareTitles, belongsOnShelves } from '../utils/shelfOrder.js'
import { sectionCapacity, sectionNumsFor, ENFORCE_SECTION_CAPACITY } from '../utils/sectionCapacity.js'
import { IconClose, IconPin, IconFilm, IconBookshelf, IconPrinter, IconDownload, IconArchive } from './icons.jsx'
import { getSpineColor, getEditionBadge, getStudioBadgeText } from '../utils/shelfDisplay.js'
import { proxyImg } from '../utils/proxyImg.js'
import { escapeHtml } from '../utils/escapeHtml.js'
import { useOverlayClose } from '../hooks/useOverlayClose.js'
import { useShelfZoom, useShelfTheme, MIN_SHELF_ZOOM, MAX_SHELF_ZOOM } from '../hooks/useShelfZoom.js'
import BookshelfView from './BookshelfView.jsx'
import { alphabetRange } from '../utils/shelfRange.js'
import SpineCase from './SpineCase.jsx'
import { openSlot, useShelfHover, useShelfKeys } from '../hooks/useShelfHover.js'

// زوم پایه: تو این زوم یه ردیف قفسه دقیقاً SLOTS_PER_ROW_AT_BASE جلد جا می‌گیره
const BASE_ZOOM = 0.8
const SLOTS_PER_ROW_AT_BASE = 65
const SPINE_GAP = 2
const MIN_SPINE_W = 24

const CLOSET_COUNT = 8
const ROW_COUNT = 10
const PREVIEW_TITLES = 3

// هر ردیف دو بخش (shelf = بخش) داره:
//   بخش ۱: ظرفیت ۶۰ بلوری
//   بخش ۲: ظرفیت ۶۰ بلوری
// ظرفیت هر بخش از سرور (/api/settings/section-capacities) میاد؛ این فقط پیش‌فرضه
const DEFAULT_CAPACITY = 65 // پیش‌فرض و سقف هر بخش
const BASE_SECTIONS = [
  { num: '1', label: 'Section 1' },
  { num: '2', label: 'Section 2' },
  { num: '3', label: 'Section 3' },
]

function countCopies(list) {
  return list.reduce((sum, f) => sum + (Number(f.copies) || 1), 0)
}


const AZ_LETTERS = ['#', ...Array.from({ length: 26 }, (_, i) => String.fromCharCode(65 + i))]

function firstLetterOf(title) {
  const t = sortKey(title).trim()
  const ch = (t[0] || '').toUpperCase()
  return ch >= 'A' && ch <= 'Z' ? ch : '#'
}

export default function LocationBrowserModal({ films, onSelectFilm, onClose, canEdit = false, onFilmsChanged, initialView = 'section', focusFilm = null }) {
  // دو نمای صفحه‌ی Shelves: «section» (یه بخش + پر/خالی/جابه‌جایی) و «wall» (همه‌ی بخش‌ها پشت سر هم)
  const [shelvesView, setShelvesView] = useState(initialView)
  const overlayHandlers = useOverlayClose(onClose)
  // جلدها باید ایستاده و کنار هم (افقی) باشن، مثل BookshelfView: قفسه به
  // ردیف‌های bluray-shelf-row تقسیم می‌شه و تعداد هر ردیف از عرض قفسه میاد
  const shelfRef = useRef(null)
  // وقتی قفسه تو DOM می‌آد (مثلاً مستقیم با کلیک رو برچسب موقعیت یه فیلم باز شده،
  // نه با انتخاب دستی کمد/ردیف/بخش)، اندازه‌گیری عرض دوباره اجرا بشه — وگرنه
  // ردیف‌ها با پیش‌فرض ۲۰ جلدی و جلدهای باریک می‌موندن
  const [shelfEl, setShelfEl] = useState(null)
  const shelfRefCb = useCallback((el) => {
    shelfRef.current = el
    setShelfEl(el)
  }, [])
  const [casesPerRow, setCasesPerRow] = useState(20)
  // نوار جزئیات بالای قفسه فقط جلدِ «بیرون کشیده» (کلیک‌شده) رو نشون می‌ده —
  // هاور دیگه state ری‌اکت عوض نمی‌کنه (useShelfHover)، که باعث لگ می‌شد
  const shelfHover = useShelfHover((id) => {
    const f = (films.length ? films : spot.films || []).find((x) => x.id === id)
    if (f) onSelectFilm(f)
  })
  // اگه با کلیک رو برچسب موقعیت یه فیلم باز شده، مستقیم همون Closet/Row/Section رو باز کن
  const [closet, setCloset] = useState(focusFilm?.closet ? String(focusFilm.closet) : '')
  const [row, setRow] = useState(focusFilm?.row ? String(focusFilm.row) : '')
  const [shelf, setShelf] = useState(focusFilm?.shelf ? String(focusFilm.shelf) : '')
  // تا رسیدن آرشیو (چند مگابایت)، همین یک بخش رو جدا می‌گیریم. قبلاً تو این مدت
  // قفسه‌ی پر به‌اشتباه «Nothing shelved here yet» نشون می‌داد.
  const waiting = !films.length
  const spotKey = closet && row && shelf ? `${closet}|${row}|${shelf}` : ''
  const [spot, setSpot] = useState({ key: '', films: null, error: false })
  const [spotTry, setSpotTry] = useState(0)
  useEffect(() => {
    if (!waiting || !spotKey) return
    const controller = new AbortController()
    setSpot({ key: spotKey, films: null, error: false })
    readPage('/api/shelf/films?' + new URLSearchParams({ closet, row, shelf }), controller.signal, (url, options) => fetch(url, { ...options, priority: 'high' }), 12000)
      .then((rows) => {
        if (!controller.signal.aborted) setSpot({ key: spotKey, films: rows, error: false })
      })
      .catch(() => {
        if (!controller.signal.aborted) setSpot({ key: spotKey, films: null, error: true })
      })
    return () => controller.abort()
  }, [waiting, spotKey, spotTry])
  // ظرفیت هر بخش به کمد بستگی داره (C1–C4: ۵۵/۳۵/۳۵، C5–C6: ۵۵/۴۵، C7–C8: ۴۰/۳۰)
  const SECTIONS = useMemo(
    () => sectionNumsFor(closet).map((num) => ({ num, label: `Section ${num}`, capacity: sectionCapacity(closet, num) })),
    [closet]
  )
  const [selectedIds, setSelectedIds] = useState(() => new Set())
  const [filmQuery, setFilmQuery] = useState('')
  const [moving, setMoving] = useState(false)
  const [hideShelved, setHideShelved] = useState(true)
  const [azLetter, setAzLetter] = useState(null)
  const [shelfViewMode, setShelfViewMode] = useState('spine')
  const [mobile, setMobile] = useState(() => window.matchMedia('(max-width: 640px)').matches)
  const [tools, setTools] = useState(false)
  // Cards یا Spines برای هر دو نمای Section و Wall. تا کاربر انتخاب نکرده، گوشی در Section
  // کارت نشون می‌ده و بقیه عطف. از لینک قفسه‌ی یک فیلم همیشه با حالت پیش‌فرض باز می‌شه.
  const [mode, setMode] = useState(() => {
    if (focusFilm) return null
    try {
      return window.localStorage.getItem('cinefilm:shelf-mode')
    } catch {
      return null
    }
  })
  const pickMode = (m) => {
    setMode(m)
    setShelfViewMode('spine')
    try {
      window.localStorage.setItem('cinefilm:shelf-mode', m)
    } catch {}
  }
  const modeIn = (view) => (mode === 'cards' || mode === 'spines' ? mode : view === 'section' && mobile ? 'cards' : 'spines')
  const bodyRef = useRef(null)
  const jumpToInventory = useRef(false)
  const showCards = shelfViewMode === 'spine' && modeIn('section') === 'cards'
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 640px)')
    const resize = () => setMobile(mq.matches)
    mq.addListener(resize)
    return () => mq.removeListener(resize)
  }, [])
  useLayoutEffect(() => {
    if (!mobile || !bodyRef.current) return
    if (tools && jumpToInventory.current) {
      bodyRef.current.querySelector('.film-selector')?.scrollIntoView({ block: 'start' })
      jumpToInventory.current = false
    } else bodyRef.current.scrollTop = 0
  }, [closet, row, shelf, shelvesView, mobile, tools])
  const [shelfScale, setShelfScale] = useShelfZoom(BASE_ZOOM)
  const [spineWidth, setSpineWidth] = useState(null) // همون اندازه‌ی پیش‌فرض BookshelfView
  // قبل از اولین نقاشی اندازه می‌گیریم تا جلدها اول پهن و چندردیفه دیده نشن
  useLayoutEffect(() => {
    const el = shelfRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const update = () => {
      // .cinema-wood-shelf حدود 28px padding از هر طرف داره
      const w = el.clientWidth - 56
      if (w <= 0) return
      // تو زوم ۸۰٪ دقیقاً ۶۵ جلد (ظرفیت یه بخش) یه ردیف کامل رو پر می‌کنن؛
      // زوم‌های دیگه به همون نسبت پهن‌تر/باریک‌ترن
      // تو صفحه‌ی باریک (موبایل) ۶۵ جلد تو یه ردیف می‌شد نخ‌های ریز و ناخوانا؛
      // حداقل عرض جلد می‌ذاریم و ردیف‌ها چندتایی می‌شن
      const spineW = Math.max((w / SLOTS_PER_ROW_AT_BASE - SPINE_GAP) * (shelfScale / BASE_ZOOM), MIN_SPINE_W * (shelfScale / BASE_ZOOM))
      setSpineWidth(spineW)
      setCasesPerRow(Math.max(3, Math.floor((w + 0.5) / (spineW + SPINE_GAP))))
    }
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [shelfScale, closet, row, shelf, shelfViewMode, shelvesView, shelfEl])
  const [shelfTheme, setShelfTheme] = useShelfTheme()

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [onClose])

  // همه فیلم‌های فیزیکی (بلوری) — برای لیست انتخاب. سریال‌ها جای جدا دارن و
  // «بی‌جا» حساب نمی‌شن
  const physicalAll = useMemo(
    () => films.filter(belongsOnShelves),
    [films]
  )
  // فقط فیلم‌هایی که مکان دارند — برای شمارش و نقشه‌ی کمد. «مکان» یعنی کمد
  // داشته باشه؛ فیلمی که فقط بخش/ردیف داره (بدون کمد) هیچ‌جای نقشه دیده
  // نمی‌شه، پس باید بی‌آدرس حساب بشه تا تو موجودی بیاد و بشه جاش داد.
  const isShelved = (f) => !!f.closet
  const physical = useMemo(
    () => physicalAll.filter(isShelved),
    [physicalAll]
  )

  const physicalSorted = useMemo(
    () => [...physicalAll].sort(compareTitles),
    [physicalAll]
  )

  const shelvedCount = useMemo(
    () => countCopies(physicalSorted.filter(isShelved)),
    [physicalSorted]
  )

  // آیا یک فیلم در مکان هدفِ (کاملاً) انتخاب‌شده هست؟ اگر بله، از لیست انتخاب حذفش می‌کنیم
  // تا فیلمی که همین حالا در اون گروه هست دوباره نشون داده نشه.
  const atTarget = (f) =>
    closet && row && shelf &&
    String(f.closet || '') === closet &&
    String(f.row || '') === row &&
    String(f.shelf || '') === shelf

  const filteredFilms = useMemo(() => {
    const q = filmQuery.trim().toLowerCase()
    let base = physicalSorted
    if (hideShelved) {
      base = base.filter((f) => !isShelved(f))
    } else if (closet && row && shelf) {
      base = base.filter((f) => !atTarget(f))
    }
    if (azLetter) {
      base = base.filter((f) => firstLetterOf(f.title) === azLetter)
    }
    if (!q) return base
    return base.filter(
      (f) =>
        String(f.title || '').toLowerCase().includes(q) ||
        String(f.year || '').includes(q)
    )
  }, [physicalSorted, filmQuery, hideShelved, closet, row, shelf, azLetter])

  const targetExcludedCount = useMemo(() => {
    if (!(closet && row && shelf)) return 0
    return physicalSorted.filter((f) => atTarget(f)).length
  }, [physicalSorted, closet, row, shelf])

  const selectedCount = selectedIds.size

  const toggleSelect = (id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const selectAllFiltered = () => {
    setSelectedIds(new Set(filteredFilms.map((f) => f.id)))
  }
  const clearSelection = () => setSelectedIds(new Set())

  const hasTarget = Boolean(closet && row && shelf)
  const targetLabel = hasTarget ? `C${closet}R${row}S${shelf}` : ''

  const countFor = (c, r, s) =>
    countCopies(
      physical.filter(
        (f) =>
          (!c || String(f.closet || '–') === c) &&
          (!r || String(f.row || '–') === r) &&
          (!s || String(f.shelf || '–') === s)
      )
    )

  const currentTargetCopies = useMemo(() => {
    return countFor(closet, row, shelf)
  }, [closet, row, shelf, physical])

  const selectedCopiesCount = useMemo(() => {
    const selectedSet = selectedIds
    return countCopies(filteredFilms.filter((f) => selectedSet.has(f.id)))
  }, [selectedIds, filteredFilms])

  const targetCapacity = useMemo(() => {
    if (!shelf) return DEFAULT_CAPACITY
    const sec = SECTIONS.find((s) => s.num === shelf)
    return sec ? sec.capacity : DEFAULT_CAPACITY
  }, [shelf, SECTIONS])

  const wouldExceedCapacity = Boolean(
    ENFORCE_SECTION_CAPACITY &&
    hasTarget && currentTargetCopies + selectedCopiesCount > targetCapacity
  )

  const moveSelected = async () => {
    if (!hasTarget || !selectedCount || moving) return
    if (ENFORCE_SECTION_CAPACITY && currentTargetCopies + selectedCopiesCount > targetCapacity) {
      alert(
        `Cannot exceed section capacity of ${targetCapacity} copies. Currently ${currentTargetCopies}/${targetCapacity} copies in C${closet}R${row}S${shelf}, and you selected ${selectedCopiesCount} copies (${Math.max(
          0,
          targetCapacity - currentTargetCopies
        )} spots left).`
      )
      return
    }
    setMoving(true)
    try {
      const res = await fetch('/api/films/bulk-move', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ids: Array.from(selectedIds),
          closet,
          row,
          shelf,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'move failed')
      setSelectedIds(new Set())
      if (onFilmsChanged) onFilmsChanged()
    } catch (e) {
      console.error(e)
      alert(e.message)
    } finally {
      setMoving(false)
    }
  }

  // حذف تکی: مکان یک فیلم را خالی می‌کند تا به «بی‌آدرس» منتقل شود
  const [removingId, setRemovingId] = useState(null)
  const removeFromLocation = async (f) => {
    if (removingId) return
    setRemovingId(f.id)
    try {
      const res = await fetch('/api/films/' + f.id, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ closet: '', row: '', shelf: '' }),
      })
      if (!res.ok) throw new Error('remove failed')
      if (onFilmsChanged) onFilmsChanged()
    } catch (e) {
      console.error(e)
    } finally {
      setRemovingId(null)
    }
  }

  // خالی کردن کامل یه بخش یا ردیف: همه‌ی فیلم‌هاش به «بی‌آدرس» برمی‌گردن
  const [emptying, setEmptying] = useState(false)
  const emptyLocation = async (list, label) => {
    if (emptying || !list.length) return
    const copies = list.reduce((sum, f) => sum + Math.max(1, Number(f.copies) || 1), 0)
    if (!window.confirm(`Empty ${label}?\n\n${copies} copies (${list.length} titles) will move back to unassigned inventory. Nothing is deleted.`)) return
    setEmptying(true)
    try {
      const res = await fetch('/api/films/bulk-unassign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: list.map((f) => f.id) }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'empty failed')
      if (onFilmsChanged) onFilmsChanged()
    } catch (e) {
      console.error(e)
      alert(e.message)
    } finally {
      setEmptying(false)
    }
  }
  // انتقال کامل یه بخش (یا یه ردیف، بخش‌به‌بخش) به جای دیگه — با همون
  // bulk-move که سقف ۶۰ نسخه‌ی هر بخش رو سمت سرور چک می‌کنه
  const [moveTarget, setMoveTarget] = useState(null) // {mode:'section'|'row', closet, row, shelf} | null
  const [relocating, setRelocating] = useState(false)
  useEffect(() => setMoveTarget(null), [closet, row, shelf])
  const bulkMove = async (ids, c, r, s) => {
    const res = await fetch('/api/films/bulk-move', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids, closet: c, row: r, shelf: s }),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(data.error || 'move failed')
  }
  const relocate = async () => {
    if (!moveTarget || relocating) return
    const t = moveTarget
    const plan =
      t.mode === 'section'
        ? [{ from: shelf, to: t.shelf }]
        : SECTIONS.map((sec) => ({ from: sec.num, to: sec.num }))
    const steps = plan
      .map((p) => ({ ...p, ids: (sectionIndex[`${closet}|${row}|${p.from}`] || []).map((f) => f.id) }))
      .filter((p) => p.ids.length)
    if (!steps.length) return
    const targetLabel = t.mode === 'section' ? `C${t.closet} · R${t.row} · S${t.shelf}` : `C${t.closet} · R${t.row}`
    const sourceLabel = t.mode === 'section' ? `C${closet} · R${row} · S${shelf}` : `C${closet} · R${row}`
    const total = steps.reduce((n, p) => n + p.ids.length, 0)
    const totalCopies = steps.reduce((n, p) => n + countCopies(sectionIndex[`${closet}|${row}|${p.from}`] || []), 0)
    if (!window.confirm(`Move ${totalCopies} copies (${total} titles) from ${sourceLabel} to ${targetLabel}?\n\nFilms already there stay; each section holds at most ${SECTIONS.map((sec) => `S${sec.num}: ${sec.capacity}`).join(', ')} copies.`)) return
    setRelocating(true)
    const failed = []
    for (const p of steps) {
      try {
        await bulkMove(p.ids, t.closet, t.row, p.to)
      } catch (e) {
        failed.push(`S${p.from} → S${p.to}: ${e.message}`)
      }
    }
    setRelocating(false)
    setMoveTarget(null)
    if (onFilmsChanged) onFilmsChanged()
    if (failed.length) alert(`Some sections were not moved:\n\n${failed.join('\n')}`)
  }
  const renderMovePicker = (mode) =>
    moveTarget?.mode === mode && (
      <span className="shelf-move-picker">
        Move to
        <select value={moveTarget.closet} onChange={(e) => setMoveTarget({ ...moveTarget, closet: e.target.value })}>
          {Array.from({ length: CLOSET_COUNT }, (_, i) => String(i + 1)).map((c) => (
            <option key={c} value={c}>C{c}</option>
          ))}
        </select>
        <select value={moveTarget.row} onChange={(e) => setMoveTarget({ ...moveTarget, row: e.target.value })}>
          {Array.from({ length: ROW_COUNT }, (_, i) => String(i + 1)).map((r) => (
            <option key={r} value={r}>R{r}</option>
          ))}
        </select>
        {mode === 'section' && (
          <select value={moveTarget.shelf} onChange={(e) => setMoveTarget({ ...moveTarget, shelf: e.target.value })}>
            {SECTIONS.map((sec) => (
              <option key={sec.num} value={sec.num}>S{sec.num}</option>
            ))}
          </select>
        )}
        <button
          type="button"
          className="shelf-back-btn"
          disabled={
            relocating ||
            (moveTarget.closet === String(closet) &&
              moveTarget.row === String(row) &&
              (mode === 'row' || moveTarget.shelf === String(shelf)))
          }
          onClick={relocate}
        >
          {relocating ? 'Moving…' : 'Move'}
        </button>
        <button type="button" className="shelf-back-btn" onClick={() => setMoveTarget(null)}>
          Cancel
        </button>
      </span>
    )

  const filmsInRow = (c, r) =>
    Object.entries(sectionIndex)
      .filter(([key]) => key.startsWith(`${c}|${r}|`))
      .flatMap(([, list]) => list)

  const closets = useMemo(() => Array.from({ length: CLOSET_COUNT }, (_, i) => String(i + 1)), [])
  const rows = useMemo(() => Array.from({ length: ROW_COUNT }, (_, i) => String(i + 1)), [])

  // ایندکس سریع: closet|row|shelf -> لیست فیلم‌ها
  const sectionIndex = useMemo(() => {
    const map = {}
    for (const f of physical) {
      if (!f.closet) continue
      const c = String(f.closet)
      const r = String(f.row || '–')
      const s = String(f.shelf || '–')
      const key = `${c}|${r}|${s}`
      ;(map[key] = map[key] || []).push(f)
    }
    return map
  }, [physical])

  // نقشه‌ی کمد انتخاب‌شده: ۱۰ ردیف × ۲ بخش
  const cabinetRows = useMemo(() => {
    if (!closet) return []
    return rows.map((r) => {
      const sections = SECTIONS.map((sec) => {
        const list = (sectionIndex[`${closet}|${r}|${sec.num}`] || [])
          .slice()
          .sort(compareTitles)
        const copiesCount = countCopies(list)
        return {
          num: sec.num,
          capacity: sec.capacity,
          label: sec.label,
          count: copiesCount,
          filmCount: list.length,
          previews: list.slice(0, PREVIEW_TITLES),
        }
      })
      return {
        row: r,
        sections,
        total: sections.reduce((sum, s) => sum + s.count, 0),
      }
    })
  }, [closet, rows, sectionIndex, SECTIONS])

  // فیلم‌های قفسه‌ی (بخش) انتخاب‌شده
  const shelfFilms = useMemo(() => {
    if (!closet || !row || !shelf) return []
    const here = waiting ? (spot.key === spotKey && spot.films) || [] : sectionIndex[`${closet}|${row}|${shelf}`] || []
    return here
      .slice()
      .sort(compareTitles)
  }, [closet, row, shelf, sectionIndex, waiting, spot, spotKey])
  const spotPending = waiting && !(spot.key === spotKey && spot.films)

  // هر نسخه یه جلد جدا رو قفسه‌ست (مثل BookshelfView)، نه یه جلد با «×N»
  const shelfCases = useMemo(
    () =>
      shelfFilms.flatMap((f) =>
        Array.from({ length: Math.max(1, Number(f.copies) || 1) }, (_, copyIdx) => ({ f, copyIdx }))
      ),
    [shelfFilms]
  )

  const shelfCopiesCount = useMemo(() => countCopies(shelfFilms), [shelfFilms])

  const currentSection = SECTIONS.find((s) => s.num === shelf) || null

  // جای خالیِ بخش (ظرفیت منهای نسخه‌ها) به‌صورت جلدهای کم‌رنگ، بعد از جلدهای
  // واقعی — ولی فقط تا آخر آخرین ردیفی که جلد واقعی داره، تا قفسه هم‌قدِ
  // Bookshelf بمونه و ردیف خالیِ اضافه نسازه (نوار «x / ظرفیت» ظرفیت کامل رو نشون می‌ده)
  const shelfSlots = useMemo(() => {
    const free = Math.max(0, (currentSection?.capacity || 0) - shelfCases.length)
    const ghosts = free
    return [...shelfCases, ...Array.from({ length: ghosts }, (_, i) => ({ ghost: true, ghostIdx: i }))]
  }, [shelfCases, currentSection, casesPerRow])

  const [focusId, setFocusId] = useState(focusFilm?.id ?? null)
  // از لینک قفسه‌ی یک فیلم اومده: فقط می‌خواد جاش رو ببینه، فهرست فیلم‌های بی‌جا بسته می‌مونه
  const [inventoryOpen, setInventoryOpen] = useState(!focusFilm)
  const scrolledTo = useRef(null)
  const windowOnShelf = useMemo(() => shelfWindow(shelfCases, focusId), [shelfCases, focusId])
  useShelfKeys((by) => {
    if (!windowOnShelf) return
    const id = String(shelfCases[windowOnShelf.center].f.id)
    let i = windowOnShelf.center + by
    while (shelfCases[i] && String(shelfCases[i].f.id) === id) i += by // نسخه‌های همون فیلم
    if (shelfCases[i]) setFocusId(shelfCases[i].f.id)
  })
  const rowSize = windowOnShelf ? shelfSlots.length : casesPerRow
  const [viewWidth, setViewWidth] = useState(0)
  useLayoutEffect(() => {
    if (!windowOnShelf || !shelfEl) return
    const scroller = shelfEl.querySelector('.shelf-focus-track')
    if (!scroller) return
    const update = () => setViewWidth(scroller.clientWidth)
    update()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(update)
    observer.observe(scroller)
    return () => observer.disconnect()
  }, [shelfEl, Boolean(windowOnShelf)])
  const fitScale = (viewWidth - 22) / (430 * (windowOnShelf?.open.size || 1))
  // روی نمایشگر کوچک یک جلد خوانا در مرکز می‌ماند و بقیه با اسکرول دیده می‌شوند.
  const focusScale = Math.min(shelfScale, fitScale >= 0.5 ? fitScale : Math.max(0.5, Math.min(0.65, (viewWidth - 6) / 430)))
  useLayoutEffect(() => {
    if (!windowOnShelf || !viewWidth) return
    const el = shelfEl?.querySelector('.shelf-focus-target')
    if (!el) return
    const track = el.closest('.shelf-focus-track')
    const a = el.getBoundingClientRect()
    const t = track.getBoundingClientRect()
    track.scrollLeft += a.left + a.width / 2 - (t.left + t.width / 2)
    // اسکرول عمودی فقط بار اولِ هر فیلم و فقط وقتی جلدش بیشتر بیرون از دیده؛ وگرنه با هر رفت‌وبرگشت
    // بین Section و Wall منوهای بالا زیر نوار می‌رفتن
    if (scrolledTo.current === focusId) return
    scrolledTo.current = focusId
    const body = el.closest('.location-browser-body').getBoundingClientRect()
    const shown = Math.min(a.bottom, body.bottom) - Math.max(a.top, body.top)
    if (shown < a.height * 0.6) el.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [shelfEl, windowOnShelf?.center, windowOnShelf?.open.size, viewWidth, focusScale, spineWidth])

  const selectCloset = (v) => {
    setCloset(v)
    setRow('')
    setShelf('')
  }
  const selectRow = (v) => {
    setRow(v)
    setShelf('')
  }
  const selectShelf = (v) => setShelf(v)

  // ---- پر کردن بخش با «حرف + تعداد»: از اولین فیلم بی‌آدرس با این حرف،
  // به ترتیب الفبا، تا «تعداد» نسخه. بعد از هر بار پر کردن، خودش می‌ره بخش
  // بعدی و حرفِ فیلم بعدی رو انتخاب می‌کنه تا فقط تعداد رو بدی. ----
  const [fillLetter, setFillLetter] = useState('#')
  const [fillCount, setFillCount] = useState('')
  const [fillPreview, setFillPreview] = useState(null)
  const [fillBusy, setFillBusy] = useState(false)
  const [fillMessage, setFillMessage] = useState(null) // {type, text}
  const [lastFill, setLastFill] = useState(null) // {ids, label}
  const letterOf = (title) => {
    const ch = String(title || '').replace(/^the\s+/i, '').replace(/^[^\p{L}\p{N}]+/u, '').charAt(0).toUpperCase()
    return /[A-Z]/.test(ch) ? ch : '#'
  }
  // باقی‌مونده‌ی هر حرف: چند نسخه‌ی بی‌آدرس با این حرف شروع می‌شن (روی دکمه‌ی حرف)
  const unassignedByLetter = useMemo(() => {
    const out = {}
    for (const f of physicalAll) {
      if (f.closet) continue
      const L = letterOf(f.title)
      out[L] = (out[L] || 0) + Math.max(1, Number(f.copies) || 1)
    }
    return out
  }, [physicalAll])
  const nextSection = (c, r, sh) => {
    const s3 = Number(sh)
    if (s3 < SECTIONS.length) return [c, r, String(s3 + 1)]
    if (Number(r) < ROW_COUNT) return [c, String(Number(r) + 1), '1']
    if (Number(c) < CLOSET_COUNT) return [String(Number(c) + 1), '1', '1']
    return null
  }
  useEffect(() => {
    setFillPreview(null)
    setFillCount('')
  }, [closet, row, shelf])
  const runFill = async (dryRun) => {
    const count = parseInt(fillCount, 10)
    if (!Number.isFinite(count) || count < 1) {
      setFillMessage({ type: 'error', text: 'Enter how many copies go in this section' })
      return
    }
    setFillBusy(true)
    setFillMessage(null)
    try {
      const res = await fetch('/api/shelf/fill', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ closet, row, shelf, startTitle: fillLetter, count, dryRun }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'fill failed')
      if (dryRun) {
        setFillPreview(data)
        return
      }
      const label = `C${closet} · R${row} · S${shelf}`
      setLastFill({ ids: data.titles.map((t) => t.id), label })
      setFillPreview(null)
      setFillMessage({
        type: 'ok',
        text:
          `${label}: placed ${data.slotsUsed} copies (${data.assigned} titles), “${data.firstTitle}” → “${data.lastTitle}”.` +
          (data.cappedByCapacity ? ` Stopped at the section capacity (${data.capacity}).` : '') +
          (data.nextTitle ? ` Next up: “${data.nextTitle}”.` : ' No unassigned films left.'),
      })
      if (onFilmsChanged) onFilmsChanged()
      // خودکار برو بخش بعدی، با حرفِ فیلم بعدی
      const nxt = nextSection(closet, row, shelf)
      if (nxt && data.nextTitle) {
        setCloset(nxt[0])
        setRow(nxt[1])
        setShelf(nxt[2])
        setFillLetter(letterOf(data.nextTitle))
      }
    } catch (e) {
      setFillMessage({ type: 'error', text: e.message })
    } finally {
      setFillBusy(false)
    }
  }
  const undoLastFill = async () => {
    if (!lastFill || fillBusy) return
    setFillBusy(true)
    try {
      const res = await fetch('/api/films/bulk-unassign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: lastFill.ids }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'undo failed')
      setFillMessage({ type: 'ok', text: `Undid the last fill of ${lastFill.label} (${lastFill.ids.length} titles back to unassigned).` })
      setLastFill(null)
      if (onFilmsChanged) onFilmsChanged()
    } catch (e) {
      setFillMessage({ type: 'error', text: e.message })
    } finally {
      setFillBusy(false)
    }
  }

  // کلیک روی بخش‌های نقشه‌ی کمد => همون ردیف/بخش رو انتخاب می‌کنه و قفسه رو نشون می‌ده
  const pickFromMap = (r, s) => {
    setRow(r)
    setShelf(s)
  }

  const locationLabel = closet || row || shelf
    ? `${closet ? `C${closet}` : ''}${row ? `R${row}` : ''}${shelf ? `S${shelf}` : ''}`
    : 'all-locations'

  const excelExportUrl = () => {
    const params = new URLSearchParams()
    if (closet) params.set('closet', closet)
    if (row) params.set('row', row)
    if (shelf) params.set('shelf', shelf)
    const qs = params.toString()
    return `/api/export/excel${qs ? `?${qs}` : ''}`
  }

  const handlePrintPDF = () => {
    const printWindow = window.open('', '_blank')
    if (!printWindow) return

    const list = shelfFilms.length ? shelfFilms : (closet ? physical.filter((f) => String(f.closet || '–') === closet) : physical)
    const rows = list
      .map(
        (f, idx) => `
      <tr>
        <td class="cell-nowrap">${idx + 1}</td>
        <td class="cell-title">${escapeHtml(f.title)}${f.originalTitle && f.originalTitle !== f.title ? ` <span class="cell-orig">(${escapeHtml(f.originalTitle)})</span>` : ''}</td>
        <td class="cell-nowrap">${f.year || '—'}</td>
        <td class="cell-nowrap">${escapeHtml(f.director) || '—'}</td>
        <td class="cell-nowrap">★ ${f.rating ? f.rating.toFixed(1) : '—'}</td>
        <td class="cell-nowrap">C${escapeHtml(f.closet) || '—'} R${escapeHtml(f.row) || '—'} S${escapeHtml(f.shelf) || '—'}</td>
        <td class="cell-nowrap">${escapeHtml(f.format) || 'Blu-ray'}</td>
        <td class="cell-nowrap">${f.criterion ? `Criterion${f.criterionCopies > 1 ? ` ×${f.criterionCopies}` : ''}` : '—'}</td>
        <td class="cell-nowrap">${f.copies > 1 ? f.copies : 1}</td>
      </tr>
    `
      )
      .join('')

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Location Catalog ${locationLabel} - ${new Date().toLocaleDateString()}</title>
          <style>
            body { font-family: system-ui, sans-serif; padding: 20px; color: #111; }
            .catalog-header { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 14px; }
            .catalog-header-logo { height: 62px; width: auto; flex-shrink: 0; }
            .catalog-header-text { text-align: right; }
            h1 { font-size: 20px; margin: 0 0 4px; }
            .catalog-header p { font-size: 12px; color: #666; margin: 0; }
            table { width: 100%; border-collapse: collapse; font-size: 10.5px; table-layout: fixed; }
            th, td { border: 1px solid #ccc; padding: 4px 6px; text-align: left; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
            .cell-title { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-weight: 600; }
            .cell-orig { font-weight: 400; color: #777; }
            .cell-nowrap { white-space: nowrap; }
            th { background: #f0f0f0; font-weight: bold; }
            tr:nth-child(even) { background: #f9f9f9; }
            @media print { body { padding: 0; } button { display: none; } }
          </style>
        </head>
        <body>
          <div class="catalog-header">
            <img class="catalog-header-logo" src="${window.location.origin}/logo.png" alt="Cinefilm Archive" />
            <div class="catalog-header-text">
              <h1>🎬 Location Catalog — ${locationLabel}</h1>
              <p>Total Items: ${list.length} titles (${countCopies(list)} copies) · Generated on ${new Date().toLocaleString()}</p>
            </div>
          </div>
          <button onclick="window.print()" style="padding:10px 18px; margin-bottom:15px; font-weight:bold; cursor:pointer;">🖨️ Print / Save as PDF</button>
          <table>
            <colgroup>
              <col style="width:4%"><col style="width:26%"><col style="width:7%"><col style="width:14%">
              <col style="width:6%"><col style="width:13%"><col style="width:9%"><col style="width:11%"><col style="width:7%">
            </colgroup>
            <thead>
              <tr>
                <th>#</th><th>Title</th><th>Year</th><th>Director</th><th>IMDb</th>
                <th>Location</th><th>Format</th><th>Criterion</th><th>Copies</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </body>
      </html>
    `)
    printWindow.document.close()
  }

  // برگه‌ی چیدمان: هر ردیف یه صفحه، بخش‌هاش کنار هم (S1 عقب → جلو) — همون‌جوری
  // که جلوی کمد می‌ایستی. هر بخش یه ستون با شماره‌ی جا از چپ (هر نسخه یه جا)،
  // هر ۵ جا یه خط پررنگ‌تر برای شمردن، و اولین → آخرین عنوان بالای ستون.
  // اگه کمدی انتخاب شده باشه فقط همون کمد.
  const handlePrintPlan = () => {
    const printWindow = window.open('', '_blank')
    if (!printWindow) return
    const num = (v) => Number(v) || 0
    const keys = Object.keys(sectionIndex).filter((k) => !closet || k.startsWith(`${closet}|`))
    const rowsMap = new Map()
    for (const k of keys) {
      const [c, r, sh] = k.split('|')
      const rk = `${c}|${r}`
      if (!rowsMap.has(rk)) rowsMap.set(rk, [])
      rowsMap.get(rk).push(sh)
    }
    const rowKeys = [...rowsMap.keys()].sort((a, b) => {
      const [ac, ar] = a.split('|').map(num)
      const [bc, br] = b.split('|').map(num)
      return ac - bc || ar - br
    })
    // S1 لایه‌ی عقبه (ته کمد)، شماره‌ی بزرگ‌تر جلوتر
    const layerName = (sh, count) => {
      const n = num(sh)
      if (count >= 3) return n === 1 ? 'back' : n === 2 ? 'middle' : 'front'
      if (count === 2) return n === 1 ? 'back' : 'front'
      return ''
    }
    let totalSections = 0
    const pagesHtml = rowKeys
      .map((rk) => {
        const [c, r] = rk.split('|')
        // ستون‌ها از عقب (S1) به جلو، تا الفبا از چپ به راست خونده بشه
        const shelves = rowsMap.get(rk).sort((a, b) => num(a) - num(b))
        const maxSh = Math.max(...shelves.map(num))
        let rowCopies = 0
        let maxLines = 0
        const allTitles = []
        const cols = shelves
          .map((sh) => {
            totalSections++
            const films = [...sectionIndex[`${c}|${r}|${sh}`]].sort(compareTitles)
            allTitles.push(...films)
            const cap = sectionCapacity(c, sh)
            let slot = 0
            const items = films
              .map((f) => {
                const n = Math.max(1, Number(f.copies) || 1)
                const from = slot + 1
                slot += n
                // خط پررنگ زیر جایی که شماره‌ی ۵، ۱۰، ۱۵… توشه
                const five = Math.floor(slot / 5) > Math.floor((from - 1) / 5)
                return `<li class="${five ? 'five' : ''}"><span class="slot">${n > 1 ? `${from}–${slot}` : from}</span><span class="t">${escapeHtml(f.title)}${f.year ? ` <em>${f.year}</em>` : ''}</span>${n > 1 ? `<span class="x">×${n}</span>` : ''}</li>`
              })
              .join('')
            rowCopies += slot
            maxLines = Math.max(maxLines, films.length)
            const layer = layerName(sh, Math.max(maxSh, shelves.length))
            return `<div class="col"><h3>S${escapeHtml(sh)}${layer ? ` <small>${layer}</small>` : ''}<span>${slot}/${cap}</span></h3>
              <div class="range">${films.length ? `${escapeHtml(films[0].title)} → ${escapeHtml(films[films.length - 1].title)}` : '—'}</div>
              <ol>${items}</ol></div>`
          })
          .join('')
        allTitles.sort(compareTitles)
        const range = allTitles.length ? alphabetRange(allTitles[0].title, allTitles[allTitles.length - 1].title) : ''
        // ارتفاع هر سطر طوری که بلندترین ستون کل صفحه‌ی A4 رو پر کنه (نه کمتر، نه بیشتر)
        const lineH = Math.max(12, Math.min(22, Math.floor((940 / Math.max(1, maxLines)) * 10) / 10))
        return `<section class="page" style="--line-h:${lineH}px"><header><div class="loc">Closet ${escapeHtml(c)} · Row ${escapeHtml(r)}</div><div class="letters">${escapeHtml(range)}</div><div class="meta">${rowCopies} copies · ${allTitles.length} titles</div></header>
          <div class="cols cols-${shelves.length}">${cols}</div></section>`
      })
      .join('')
    const scopeLabel = closet ? `Closet ${closet}` : 'All closets'
    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Shelf Plan — ${scopeLabel} — ${new Date().toLocaleDateString()}</title>
          <style>
            @page { size: A4 portrait; margin: 9mm; }
            body { font-family: system-ui, -apple-system, 'Segoe UI', sans-serif; padding: 16px; color: #111; }
            .intro h1 { font-size: 18px; margin: 0 0 2px; }
            @media print {
              .intro { display: none; }
              .page header { margin-bottom: 5px; }
              .col li { height: var(--line-h); padding: 0 4px; align-items: center; box-sizing: border-box; }
              .col ol { font-size: min(12px, calc(var(--line-h) * 0.68)); line-height: 1.1; }
              .t em { font-size: 0.85em; }
            }
            .intro p { font-size: 12px; color: #666; margin: 0 0 12px; }
            .page { break-after: page; margin-bottom: 28px; }
            .page:last-child { break-after: auto; }
            header { display: flex; align-items: baseline; gap: 14px; border-bottom: 2.5px solid #111; padding-bottom: 4px; margin-bottom: 8px; }
            .loc { font-size: 19px; font-weight: 800; }
            .letters { font-size: 22px; font-weight: 800; color: #8a6400; }
            .meta { margin-left: auto; font-size: 12px; color: #555; }
            .cols { display: grid; gap: 10px; }
            .cols-1 { grid-template-columns: 1fr; } .cols-2 { grid-template-columns: 1fr 1fr; } .cols-3 { grid-template-columns: 1fr 1fr 1fr; }
            .col { min-width: 0; }
            h3 { display: flex; align-items: baseline; gap: 6px; margin: 0; padding: 4px 6px; background: #111; color: #fff; font-size: 13px; border-radius: 3px 3px 0 0; }
            h3 small { font-weight: 400; text-transform: uppercase; letter-spacing: 0.06em; font-size: 10px; color: #f3d27a; }
            h3 span { margin-left: auto; font-weight: 400; font-size: 11px; color: #ddd; }
            .range { font-size: 9.5px; color: #555; padding: 3px 6px; background: #f3f0e8; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
            ol { list-style: none; margin: 0; padding: 0; font-size: 10px; line-height: 1.2; }
            li { display: flex; gap: 5px; padding: 1px 4px; border-bottom: 1px solid #eee; }
            li:nth-child(even) { background: #fafafa; }
            li.five { border-bottom: 1.5px solid #999; }
            .slot { min-width: 30px; color: #888; text-align: right; font-variant-numeric: tabular-nums; flex-shrink: 0; }
            .t { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-weight: 600; }
            .t em { font-style: normal; font-weight: 400; color: #888; font-size: 9px; }
            .x { color: #b45309; font-weight: 700; flex-shrink: 0; }
            @media print { body { padding: 0; } .intro button { display: none; } }
          </style>
        </head>
        <body>
          <div class="intro">
            <h1>🎬 Shelf Plan — ${scopeLabel}</h1>
            <p>${rowKeys.length} rows · ${totalSections} sections · one page per row, sections side by side, back → front (S1 = back) · numbers are slots from the left, a darker line every 5 · Generated ${new Date().toLocaleString()}</p>
            <button onclick="window.print()" style="padding:10px 18px; margin-bottom:12px; font-weight:bold; cursor:pointer;">🖨️ Print / Save as PDF</button>
          </div>
          ${pagesHtml || '<p>No films are shelved yet.</p>'}
        </body>
      </html>
    `)
    printWindow.document.close()
  }

  // برچسب لبه‌ی قفسه: برای هر بخش پرشده یه کارت کوچیک با «C1 · R1 · S1» و
  // بازه‌ی الفبا (دو حرف اول اولین و آخرین عنوان، مثل «A – Ba») — برای
  // چسبوندن جلوی هر بخش تا بعداً جای فیلم‌ها راحت پیدا بشه.
  // چک‌لیست چیدن: هر ردیف کمد یه سطر، هر بخش یه خونه با مربع تیک، بازه‌ی الفبا،
  // تعداد نسخه و اولین → آخرین عنوان — کل آرشیو تو ۲ صفحه، برای تیک زدن موقع
  // چیدن فیزیکی.
  const handlePrintChecklist = () => {
    const printWindow = window.open('', '_blank')
    if (!printWindow) return
    const num = (v) => Number(v) || 0
    const keys = Object.keys(sectionIndex).filter((k) => !closet || k.startsWith(`${closet}|`))
    const rowsMap = new Map()
    for (const k of keys) {
      const [c, r, sh] = k.split('|')
      const rk = `${c}|${r}`
      if (!rowsMap.has(rk)) rowsMap.set(rk, {})
      rowsMap.get(rk)[sh] = k
    }
    const rowKeys = [...rowsMap.keys()].sort((a, b) => {
      const [ac, ar] = a.split('|').map(num)
      const [bc, br] = b.split('|').map(num)
      return ac - bc || ar - br
    })
    const maxSh = Math.max(1, ...keys.map((k) => num(k.split('|')[2])))
    const shNums = Array.from({ length: maxSh }, (_, i) => String(i + 1))
    let prevCloset = null
    let total = 0
    const rowsHtml = rowKeys
      .map((rk) => {
        const [c, r] = rk.split('|')
        const newCloset = prevCloset !== null && prevCloset !== c
        prevCloset = c
        const cells = shNums
          .map((sh) => {
            const k = rowsMap.get(rk)[sh]
            if (!k) return '<td class="none"></td>'
            total++
            const films = [...sectionIndex[k]].sort(compareTitles)
            const copies = films.reduce((n, f) => n + Math.max(1, Number(f.copies) || 1), 0)
            const first = films[0]
            const last = films[films.length - 1]
            return `<td><div class="cell"><span class="box"></span><div class="txt">
              <div class="l1"><b>S${escapeHtml(sh)}</b> <span class="rng">${escapeHtml(alphabetRange(first.title, last.title))}</span><span class="n">${copies}</span></div>
              <div class="l2">${escapeHtml(first.title)} → ${escapeHtml(last.title)}</div></div></div></td>`
          })
          .join('')
        return `<tr class="${newCloset ? 'new-closet' : ''}"><th>C${escapeHtml(c)} · R${escapeHtml(r)}</th>${cells}</tr>`
      })
      .join('')
    const scopeLabel = closet ? `Closet ${closet}` : 'All closets'
    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Shelf Checklist — ${scopeLabel}</title>
          <style>
            @page { size: A4 portrait; margin: 8mm; }
            body { font-family: system-ui, -apple-system, 'Segoe UI', sans-serif; padding: 14px; color: #111; }
            h1 { font-size: 16px; margin: 0 0 2px; }
            .sub { font-size: 10px; color: #666; margin: 0 0 8px; }
            table { width: 100%; border-collapse: collapse; table-layout: fixed; }
            th { width: 52px; text-align: left; font-size: 11px; font-weight: 800; white-space: nowrap; padding: 0 4px; }
            td { border: 1px solid #ccc; padding: 2px 4px; vertical-align: middle; }
            td.none { background: repeating-linear-gradient(45deg, #fafafa, #fafafa 4px, #f0f0f0 4px, #f0f0f0 8px); }
            tr { height: 6.9mm; break-inside: avoid; }
            tr.new-closet th, tr.new-closet td { border-top: 2.5px solid #111; }
            .cell { display: flex; align-items: center; gap: 5px; min-width: 0; }
            .box { width: 11px; height: 11px; border: 1.5px solid #333; border-radius: 2px; flex-shrink: 0; }
            .txt { min-width: 0; flex: 1; }
            .l1 { display: flex; gap: 4px; align-items: baseline; font-size: 10.5px; line-height: 1.15; }
            .rng { font-weight: 800; color: #8a6400; }
            .n { margin-left: auto; color: #666; font-size: 9px; }
            .l2 { font-size: 7.5px; color: #666; line-height: 1.15; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
            @media print { body { padding: 0; } button { display: none; } }
          </style>
        </head>
        <body>
          <h1>☑ Shelf Checklist — ${scopeLabel}</h1>
          <p class="sub">${rowKeys.length} rows · ${total} sections · tick each section once it's placed · S1 = back · number = copies</p>
          <button onclick="window.print()" style="padding:8px 16px; margin-bottom:10px; font-weight:bold; cursor:pointer;">🖨️ Print / Save as PDF</button>
          <table>${rowsHtml || '<tr><td>No films are shelved yet.</td></tr>'}</table>
        </body>
      </html>
    `)
    printWindow.document.close()
  }

  const handlePrintLabels = () => {
    const printWindow = window.open('', '_blank')
    if (!printWindow) return
    const num = (v) => Number(v) || 0
    const keys = Object.keys(sectionIndex)
      .filter((k) => !closet || k.startsWith(`${closet}|`))
      .sort((a, b) => {
        const [ac, ar, as] = a.split('|').map(num)
        const [bc, br, bs] = b.split('|').map(num)
        return ac - bc || ar - br || as - bs
      })
    const labels = keys
      .map((k) => {
        const [c, r, sh] = k.split('|')
        const films = [...sectionIndex[k]].sort(compareTitles)
        const first = films[0]
        const last = films[films.length - 1]
        return `<div class="label">
          <div class="loc">C${escapeHtml(c)} · R${escapeHtml(r)} · S${escapeHtml(sh)}</div>
          <div class="range">${escapeHtml(alphabetRange(first.title, last.title))}</div>
          <div class="titles">${escapeHtml(first.title)} → ${escapeHtml(last.title)}</div>
        </div>`
      })
      .join('')
    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Shelf Labels — ${closet ? `Closet ${closet}` : 'All closets'}</title>
          <style>
            body { font-family: system-ui, sans-serif; padding: 16px; color: #111; }
            .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
            .label { border: 1.5px dashed #999; border-radius: 6px; padding: 8px 10px; break-inside: avoid; }
            .loc { font-size: 15px; font-weight: 800; letter-spacing: 0.5px; }
            .range { font-size: 22px; font-weight: 800; color: #8a6400; margin: 2px 0; }
            .titles { font-size: 10px; color: #555; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
            @media print { body { padding: 0; } button { display: none; } }
          </style>
        </head>
        <body>
          <button onclick="window.print()" style="padding:10px 18px; margin-bottom:12px; font-weight:bold; cursor:pointer;">🖨️ Print labels</button>
          <div class="grid">${labels || '<p>No films are shelved yet.</p>'}</div>
        </body>
      </html>
    `)
    printWindow.document.close()
  }

  return (
    <div className="modal-overlay shelves-overlay" {...overlayHandlers}>
      <div className={`location-browser shelf-browser${tools ? ' tools-open' : ''}`} onClick={(e) => e.stopPropagation()}>
        <header className="location-browser-head" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '16px', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="shelf-back-btn"
              onClick={onClose}
              title="Back to Posters / Library"
              style={{ fontSize: '13px', padding: '6px 12px' }}
            >
              {mobile ? '← Back' : '← Back to Posters'}
            </button>
            <div className="location-browser-title">
              <h2 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                <IconBookshelf width={18} height={18} /> Shelves
              </h2>
              <p className="export-sub" style={{ margin: '4px 0 0' }}>Section: pick a closet, row and section to fill, empty or move it · Wall: every filled section, one after another</p>
            </div>
          </div>
          <ThemeToggle className="shelf-back-btn shelf-theme-toggle" />
          {mobile && <button type="button" className="shelf-back-btn shelf-mobile-tools" aria-expanded={tools}
            onClick={() => setTools(value => !value)}>{tools ? 'Done' : 'Tools'}</button>}
          <div className="shelf-print-tools" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            {physical.length > 0 && (
              <button
                type="button"
                className="shelf-back-btn"
                onClick={handlePrintPlan}
                title="Printable list of every filled section, in order, with slot numbers — for arranging the real shelves"
              >
                <IconPrinter width={14} height={14} /> Print shelf plan{closet ? ` (C${closet})` : ''}
              </button>
            )}
            {physical.length > 0 && (
              <button
                type="button"
                className="shelf-back-btn"
                onClick={handlePrintLabels}
                title="Small cut-out labels for the front of each section: location and alphabetical range"
              >
                <IconPrinter width={14} height={14} /> Print shelf labels{closet ? ` (C${closet})` : ''}
              </button>
            )}
            {physical.length > 0 && (
              <button
                type="button"
                className="shelf-back-btn"
                onClick={handlePrintChecklist}
                title="One line per row, a tick box per section — check sections off while arranging the real shelves (about 2 pages)"
              >
                <IconPrinter width={14} height={14} /> Print checklist{closet ? ` (C${closet})` : ''}
              </button>
            )}
          <button className="modal-close cine-close" onClick={onClose} aria-label="Close">
            <IconClose width={16} height={16} />
          </button>
          </div>
        </header>

        <div className={`location-browser-selectors ${closet && row && shelf ? 'location-browser-selectors-collapsed' : ''}`}>
          <div className="location-browser-selector-group">
            <span className="location-browser-selector-label">Closet</span>
            <div className="location-chip-list location-chip-grid-4">
              {closets.map((c) => {
                const n = countFor(c, null, null)
                return (
                  <button
                    key={c}
                    className={
                      (c === closet ? 'location-chip location-chip-active' : 'location-chip') +
                      (n === 0 ? ' location-chip-empty' : '')
                    }
                    onClick={() => selectCloset(c)}
                  >
                    C{c} <span className="location-chip-count">{n}</span>
                  </button>
                )
              })}
            </div>
          </div>

          <div className="location-browser-selector-group">
            <span className="location-browser-selector-label">Row</span>
            <div className={'location-chip-list location-chip-grid-5' + (closet ? '' : ' location-chip-list-disabled')}>
              {rows.map((r) => {
                const n = countFor(closet, r, null)
                return (
                  <button
                    key={r}
                    className={
                      (r === row ? 'location-chip location-chip-active' : 'location-chip') +
                      (n === 0 ? ' location-chip-empty' : '') +
                      (closet ? '' : ' location-chip-disabled')
                    }
                    disabled={!closet}
                    onClick={() => selectRow(r)}
                  >
                    R{r} <span className="location-chip-count">{n}</span>
                  </button>
                )
              })}
            </div>
          </div>

          <div className="location-browser-selector-group">
            <span className="location-browser-selector-label">Section</span>
            <div className={'location-chip-list' + (row ? '' : ' location-chip-list-disabled')}>
              {SECTIONS.map((s) => {
                const n = countFor(closet, row, s.num)
                return (
                  <button
                    key={s.num}
                    className={
                      (s.num === shelf ? 'location-chip location-chip-active' : 'location-chip') +
                      (n === 0 ? ' location-chip-empty' : '') +
                      (row ? '' : ' location-chip-disabled')
                    }
                    disabled={!row}
                    onClick={() => selectShelf(s.num)}
                  >
                    S{s.num} <span className="location-chip-count">{n}</span>
                  </button>
                )
              })}
            </div>
          </div>
        </div>

        {/* چهار دکمه کنار هم: یکی از Section/Wall و یکی از Cards/Spines روشنه */}
        <div className="shelves-view-switch">
          {[['section', 'Section'], ['wall', closet ? `Wall · C${closet}` : mobile ? 'Wall' : 'Wall · all closets']].map(([v, label]) => (
            <button key={v} type="button" className={shelvesView === v ? 'active' : ''} aria-pressed={shelvesView === v} onClick={() => setShelvesView(v)}>
              {label}
            </button>
          ))}
          <span className="shelves-view-sep" aria-hidden="true" />
          {[['cards', 'Cards'], ['spines', 'Spines']].map(([m, label]) => {
            const needsSection = shelvesView === 'section' && !spotKey
            const on = !needsSection && modeIn(shelvesView) === m && (shelvesView === 'wall' || shelfViewMode === 'spine')
            return (
              <button key={m} type="button" className={on ? 'active' : ''} aria-pressed={on} disabled={needsSection}
                title={needsSection ? 'Pick a closet, row and section first' : undefined} onClick={() => { pickMode(m); if (shelvesView === 'section') setFocusId(null) }}>
                {label}
              </button>
            )
          })}
        </div>

        {waiting && !spotKey && <p className="shelves-loading" role="status">Loading the archive… counts will fill in.</p>}
        {shelvesView === 'wall' ? (
          <div className="location-browser-body" key="wall">
            <BookshelfView
              wallMode={modeIn('wall')}
              films={films}
              onSelectFilm={onSelectFilm}
              onFilmsChanged={onFilmsChanged}
              closet={closet}
              focusRow={row}
              capacityFor={(c, sh) => sectionCapacity(c, sh)}
              onPickCloset={(c) => {
                setCloset(c)
                setRow('')
                setShelf('')
              }}
              onPickSection={(c, r, sh) => {
                setCloset(c)
                setRow(r)
                setShelf(sh)
                setShelvesView('section')
              }}
            />
          </div>
        ) : (
        <div className="location-browser-body" key="section" ref={bodyRef}>
          <div className="location-browser-top">
          {!closet && (
            <div className="closet-grid-wrap">
              {mobile && <h3 className="shelf-mobile-label">Choose a closet</h3>}
              <div className="closet-grid">
                {closets.map((c) => {
                  const n = countFor(c, null, null)
                  return (
                    <button key={c} className="closet-card" onClick={() => selectCloset(c)}>
                      <span className="closet-card-idx">C{c}</span>
                      <span className="closet-card-count">{n} copies</span>
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {closet && !row && (
            <div className="cabinet-map cabinet-map-full">
              <div className="cabinet-map-head">
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <button
                    type="button"
                    className="shelf-back-btn"
                    onClick={() => setCloset('')}
                  >
                    ← All Closets
                  </button>
                  <span className="cabinet-map-title">Closet {closet} — pick a row or section</span>
                </div>
                <span className="cabinet-map-meta">{cabinetRows.length} rows · {countFor(closet, null, null)} copies</span>
              </div>
              <div className="cabinet-map-legend">
                {SECTIONS.map((sec) => (
                  <span className="cabinet-map-legend-item" key={sec.num}>
                    <span className={`cabinet-map-legend-swatch cabinet-map-legend-swatch-s${sec.num}`} /> {sec.label} · cap{' '}
                    {sec.capacity}
                  </span>
                ))}
              </div>
              <div className="cabinet-map-body">
                {cabinetRows.map((r) => (
                  <div className="cabinet-row" key={r.row}>
                    {mobile ? <button type="button" className="cabinet-row-label" onClick={() => selectRow(r.row)}>
                      <span className="cabinet-row-num">R{r.row}</span>
                      <span className="cabinet-row-total">{r.total}</span>
                    </button> : <div className="cabinet-row-label">
                      <span className="cabinet-row-num">R{r.row}</span>
                      <span className="cabinet-row-total">{r.total}</span>
                    </div>}
                    <div className="cabinet-row-shelves">
                      {r.sections.map((sec) => {
                        const pct = Math.min(100, Math.round((sec.count / sec.capacity) * 100))
                        return (
                          <button
                            key={sec.num}
                            className={
                              'cabinet-section' +
                              ` cabinet-section-s${sec.num}` +
                              (sec.count === 0 ? ' cabinet-section-empty' : '')
                            }
                            onClick={() => pickFromMap(r.row, sec.num)}
                            title={`${sec.label} · ${sec.count} copies of ${sec.capacity} (${sec.filmCount} films)`}
                          >
                            <div className="cabinet-section-top">
                              <span className="cabinet-section-label">S{sec.num}</span>
                              <span className="cabinet-section-cap">
                                {sec.count}<span className="cabinet-section-cap-slash">/{sec.capacity}</span>
                              </span>
                            </div>
                            <div className="cabinet-section-track">
                              <div className="cabinet-section-fill" style={{ width: `${pct}%` }} />
                            </div>
                            <div className="cabinet-section-previews">
                              {sec.previews.length === 0 ? (
                                <span className="cabinet-section-preview-empty">Empty section</span>
                              ) : (
                                sec.previews.map((f) => (
                                  <span className="cabinet-section-preview" key={f.id}>
                                    <IconFilm width={9} height={9} /> {f.title}
                                  </span>
                                ))
                              )}
                              {sec.filmCount > sec.previews.length && (
                                <span className="cabinet-section-preview-more">+{sec.filmCount - sec.previews.length} more</span>
                              )}
                            </div>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {closet && row && !shelf && (
            <div className="shelf-pick">
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '8px' }}>
                <button
                  type="button"
                  className="shelf-back-btn"
                  onClick={() => setRow('')}
                >
                  ← Back to C{closet}
                </button>
                <p className="shelf-pick-label" style={{ margin: 0 }}>Cabinet {closet} · Row {row} — choose a section</p>
                {canEdit && filmsInRow(closet, row).length > 0 && (
                  <button
                    type="button"
                    className="shelf-back-btn shelf-empty-btn"
                    disabled={emptying}
                    onClick={() => emptyLocation(filmsInRow(closet, row), `Cabinet ${closet} · Row ${row} (all sections)`)}
                    title="Move every film in this row back to unassigned inventory"
                  >
                    {emptying ? 'Emptying…' : `Empty row (${countCopies(filmsInRow(closet, row))} copies)`}
                  </button>
                )}
                {canEdit && filmsInRow(closet, row).length > 0 && !moveTarget && (
                  <button
                    type="button"
                    className="shelf-back-btn"
                    onClick={() => setMoveTarget({ mode: 'row', closet: String(closet), row: String(row) })}
                    title="Move this whole row (section by section) to another row"
                  >
                    Move row to…
                  </button>
                )}
                {renderMovePicker('row')}
              </div>
              <div className="shelf-pick-sections">
                {SECTIONS.map((sec) => {
                  const n = countFor(closet, row, sec.num)
                  const pct = Math.min(100, Math.round((n / sec.capacity) * 100))
                  return (
                    <button
                      key={sec.num}
                      className={'shelf-pick-card' + (sec.num !== '1' ? ` shelf-pick-card-s${sec.num}` : '')}
                      onClick={() => selectShelf(sec.num)}
                    >
                      <span className="shelf-pick-card-title">S{sec.num} · {sec.label}</span>
                      <span className="shelf-pick-card-cap">{n} / {sec.capacity} copies</span>
                      <span className="shelf-pick-card-track">
                        <span className="shelf-pick-card-fill" style={{ width: `${pct}%` }} />
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {closet && row && shelf && currentSection && (
            <div className="shelf-view">
              <div className="shelf-view-head">
                <div className="shelf-view-head-left">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '4px' }}>
                    <button
                      type="button"
                      className="shelf-back-btn"
                      onClick={() => setShelf('')}
                    >
                      {mobile ? '← Sections' : `← Back to C${closet} · R${row}`}
                    </button>
                    <div className="shelf-view-loc" style={{ margin: 0 }}>
                      C{closet} <span className="shelf-view-sep">·</span> R{row} <span className="shelf-view-sep">·</span> S{shelf}
                    </div>
                  </div>
                  <div className="shelf-view-title">
                    {currentSection.label} <span className="shelf-view-cap">(capacity {currentSection.capacity})</span>
                  </div>
                  {canEdit && (
                    <div className="shelf-view-hint">
                      To remove one film, switch to List View and use ✕ (moves it to unassigned)
                      {(sectionIndex[`${closet}|${row}|${shelf}`] || []).length > 0 && (
                        <button
                          type="button"
                          className="shelf-back-btn shelf-empty-btn"
                          disabled={emptying}
                          onClick={() =>
                            emptyLocation(sectionIndex[`${closet}|${row}|${shelf}`] || [], `C${closet} · R${row} · S${shelf}`)
                          }
                          title="Move every film in this section back to unassigned inventory"
                        >
                          {emptying ? 'Emptying…' : `Empty section (${countCopies(sectionIndex[`${closet}|${row}|${shelf}`] || [])} copies)`}
                        </button>
                      )}
                      {(sectionIndex[`${closet}|${row}|${shelf}`] || []).length > 0 && !moveTarget && (
                        <button
                          type="button"
                          className="shelf-back-btn shelf-move-btn"
                          onClick={() =>
                            setMoveTarget({ mode: 'section', closet: String(closet), row: String(row), shelf: String(shelf) })
                          }
                          title="Move every film in this section to another closet / row / section"
                        >
                          Move section to…
                        </button>
                      )}
                      {renderMovePicker('section')}
                    </div>
                  )}
                </div>
                <div className="shelf-view-actions">
                  {shelfViewMode === 'spine' && !showCards && (
                    <>
                      <div className="shelf-zoom-control">
                        <button
                          type="button"
                          className="shelf-zoom-btn"
                          onClick={() => setShelfScale((s) => Math.max(MIN_SHELF_ZOOM, Number((s - 0.1).toFixed(2))))}
                          title="Zoom Out shelf cases"
                        >
                          −
                        </button>
                        <span className="shelf-zoom-label">{Math.round(shelfScale * 100)}%</span>
                        <button
                          type="button"
                          className="shelf-zoom-btn"
                          onClick={() => setShelfScale((s) => Math.min(MAX_SHELF_ZOOM, Number((s + 0.1).toFixed(2))))}
                          title="Zoom In shelf cases"
                        >
                          +
                        </button>
                      </div>
                      <div className="shelf-theme-picker">
                        <button
                          type="button"
                          className={`shelf-theme-btn ${shelfTheme === 'wood' ? 'active' : ''}`}
                          onClick={() => setShelfTheme('wood')}
                          title="Classic Walnut Wood Shelf"
                        >
                          🪵 Wood
                        </button>
                        <button
                          type="button"
                          className={`shelf-theme-btn ${shelfTheme === 'slate' ? 'active' : ''}`}
                          onClick={() => setShelfTheme('slate')}
                          title="Modern Brushed Slate Shelf"
                        >
                          ⚙️ Slate
                        </button>
                        <button
                          type="button"
                          className={`shelf-theme-btn ${shelfTheme === 'cinema' ? 'active' : ''}`}
                          onClick={() => setShelfTheme('cinema')}
                          title="Dark Cinema Neon LED Shelf"
                        >
                          🎬 Cinema
                        </button>
                      </div>
                    </>
                  )}
                  <div className="view-toggle" style={{ marginInlineEnd: '6px' }}>
                    <button
                      type="button"
                      className={shelfViewMode === 'list' ? 'active' : ''}
                      aria-pressed={shelfViewMode === 'list'}
                      onClick={() => setShelfViewMode(shelfViewMode === 'list' ? 'spine' : 'list')}
                      title="Table / List View"
                    >
                      {mobile ? 'List' : '☰ List View'}
                    </button>
                  </div>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={handlePrintPDF} title="Print / Save as PDF">
                    <IconPrinter width={13} height={13} /> PDF
                  </button>
                  <a href={excelExportUrl()} download className="btn btn-ghost btn-sm" title="Download Excel">
                    <IconDownload width={13} height={13} /> Excel
                  </a>
                </div>
              </div>

              {canEdit && (
                <div className="shelf-fill-panel">
                  <div className="shelf-fill-head">
                    <strong>Fill this section</strong>
                    <span className="shelf-fill-sub">
                      Pick the starting letter and how many copies fit — unassigned films go in alphabetically. After each fill it jumps to the next section.
                    </span>
                  </div>
                  <div className="shelf-fill-letters">
                    {AZ_LETTERS.map((L) => {
                      const left = unassignedByLetter[L] || 0
                      return (
                        <button
                          type="button"
                          key={L}
                          className={
                            'film-selector-az-btn shelf-fill-letter' +
                            (fillLetter === L ? ' film-selector-az-btn-active' : '') +
                            (left ? '' : ' shelf-fill-letter-done')
                          }
                          onClick={() => {
                            setFillLetter(L)
                            setFillPreview(null)
                            // تعداد پیش‌فرض: هر کدوم کمتره — باقی‌مونده‌ی این حرف یا جای خالی بخش
                            const free = Math.max(0, currentSection.capacity - shelfCopiesCount)
                            if (left && free) setFillCount(String(Math.min(left, free)))
                          }}
                          title={left ? `${left} unassigned copies start with ${L}` : `No unassigned copies left for ${L}`}
                        >
                          <span>{L}</span>
                          <span className="shelf-fill-letter-left">{left}</span>
                        </button>
                      )
                    })}
                  </div>
                  <div className="shelf-fill-controls">
                    <label>
                      Copies
                      <input
                        type="number"
                        min="1"
                        max={currentSection.capacity}
                        value={fillCount}
                        placeholder={String(Math.max(0, currentSection.capacity - shelfCopiesCount))}
                        onChange={(e) => {
                          setFillCount(e.target.value)
                          setFillPreview(null)
                        }}
                        onKeyDown={(e) => e.key === 'Enter' && runFill(!fillPreview)}
                      />
                    </label>
                    <span className="shelf-fill-free">{Math.max(0, currentSection.capacity - shelfCopiesCount)} free</span>
                    {(() => {
                      // اگه تعداد از باقی‌مونده‌ی این حرف بیشتره، فیلم‌های حرف(های) بعدی هم میان
                      const count = parseInt(fillCount, 10)
                      const left = unassignedByLetter[fillLetter] || 0
                      if (!Number.isFinite(count) || fillLetter === '#' || count <= left) return null
                      return (
                        <span className="shelf-fill-warn">
                          Only {left} copies left for {fillLetter} — the rest will continue into the next letter{count - left > 1 ? 's' : ''}
                        </span>
                      )
                    })()}
                    <button type="button" className="shelf-back-btn" disabled={fillBusy} onClick={() => runFill(true)}>
                      Preview
                    </button>
                    <button type="button" className="btn btn-primary btn-sm" disabled={fillBusy} onClick={() => runFill(false)}>
                      {fillBusy ? 'Working…' : `Fill C${closet} · R${row} · S${shelf}`}
                    </button>
                    {lastFill && (
                      <button type="button" className="shelf-back-btn" disabled={fillBusy} onClick={undoLastFill}>
                        Undo last fill ({lastFill.label})
                      </button>
                    )}
                  </div>
                  {fillPreview && (
                    <div className="shelf-fill-preview">
                      <div>
                        {fillPreview.slotsUsed} copies ({fillPreview.assigned} titles): “{fillPreview.firstTitle}” → “{fillPreview.lastTitle}”
                        {fillPreview.cappedByCapacity && ` — capped at capacity ${fillPreview.capacity}`}
                        {fillPreview.nextTitle && <span className="shelf-fill-next"> · next section starts with “{fillPreview.nextTitle}”</span>}
                      </div>
                      <ol>
                        {fillPreview.titles.map((t) => (
                          <li key={t.id}>
                            {t.title}
                            {t.copies > 1 && <span className="copies-badge">×{t.copies}</span>}
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}
                  {fillMessage && <div className={`shelf-fill-msg shelf-fill-msg-${fillMessage.type}`}>{fillMessage.text}</div>}
                </div>
              )}

              <div className="shelf-view-meter">
                <span className="shelf-view-meter-count">
                  {spotPending ? '…' : shelfCopiesCount} <span className="shelf-view-meter-total">/ {currentSection.capacity}</span> copies
                  {shelfFilms.length !== shelfCopiesCount && (
                    <span className="shelf-view-meter-sub"> ({shelfFilms.length} titles)</span>
                  )}
                </span>
                <span className="shelf-view-meter-track">
                  <span
                    className="shelf-view-meter-fill"
                    style={{ width: `${Math.min(100, Math.round((shelfCopiesCount / currentSection.capacity) * 100))}%` }}
                  />
                </span>
              </div>

              {spotPending ? (
                <div className="status empty-state" role="status">
                  <span className="empty-icon"><IconArchive width={22} height={22} /></span>
                  <p>{spot.error ? 'Could not load this shelf. Check your connection.' : 'Loading this shelf…'}</p>
                  {spot.error && (
                    <button type="button" className="btn" onClick={() => setSpotTry((n) => n + 1)}>Try again</button>
                  )}
                </div>
              ) : shelfFilms.length === 0 ? (
                <div className="status empty-state">
                  <span className="empty-icon"><IconArchive width={22} height={22} /></span>
                  <p>Nothing shelved here yet. Move available films from inventory below.</p>
                </div>
              ) : showCards && mobile ? (
                <MobileShelf key={`${closet}-${row}-${shelf}`} cases={shelfCases} start={windowOnShelf?.center ?? 0} onOpen={onSelectFilm} />
              ) : showCards ? (
                <div className="shelf-poster-grid">
                  {shelfCases.map(({ f, copyIdx }, i) => (
                    <button key={`${f.id}-${copyIdx}`} type="button" className="shelf-poster" onClick={() => onSelectFilm(f)}
                      title={`${f.title}${f.copies > 1 ? ` — copy ${copyIdx + 1}/${f.copies}` : ''}`}>
                      <span className="shelf-poster-img">
                        <span>{f.title}</span>
                        {f.poster && <img src={proxyImg(f.poster)} alt="" loading="lazy" decoding="async" onError={(e) => { e.currentTarget.hidden = true }} />}
                        <b>#{i + 1}</b>
                      </span>
                      <strong>{f.title}</strong>
                      <small>{[f.year, f.copies > 1 && `copy ${copyIdx + 1}/${f.copies}`].filter(Boolean).join(' · ')}</small>
                    </button>
                  ))}
                </div>
              ) : shelfViewMode === 'spine' ? (
                <>
                  {/* عنوان بالای قفسه، مثل نمای Wall */}
                  <div className="shelf-spine-caption" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                    <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 800, color: 'var(--text)' }}>
                      Closet {closet} · Row {row} · Section {shelf}
                    </h3>
                    {windowOnShelf && (
                      <button type="button" className="shelf-focus-reset" onClick={() => setFocusId(null)}>
                        Show spines
                      </button>
                    )}
                    <span style={{ fontSize: '12.5px', color: 'var(--muted)', fontWeight: 600 }}>
                      {shelfFilms.length} titles ({shelfCopiesCount} copies)
                    </span>
                  </div>
                  <div className={`cinema-wood-shelf-wrapper shelf-theme-${shelfTheme}`}>
                    <div className="shelf-overhead-light" />
                    <div className="cinema-wood-shelf" style={{ '--spine-scale': shelfScale, ...(spineWidth ? { '--spine-w': `${spineWidth}px` } : {}) }} ref={shelfRefCb}>
                      <div className="shelf-inner-shadow" />
                      <div className={windowOnShelf ? 'bluray-shelf shelf-focus-track' : 'bluray-shelf'} id="shelf"
                        style={windowOnShelf ? { '--spine-scale': focusScale } : undefined}>
                        {Array.from({ length: Math.ceil(shelfSlots.length / rowSize) }, (_, rowIdx) => (
                        <div className="bluray-shelf-group" key={rowIdx}>
                        <div
                          className={windowOnShelf ? 'bluray-shelf-row has-open' : 'bluray-shelf-row'}
                          onMouseOver={windowOnShelf ? undefined : shelfHover.onMouseOver}
                          onMouseLeave={windowOnShelf ? undefined : shelfHover.onMouseLeave}
                          onClick={windowOnShelf ? (e) => {
                            const el = e.target.closest('.bluray-case[data-film-id]')
                            if (!el) return
                            if (el.classList.contains('is-open')) shelfHover.onClick(e)
                            else setFocusId(el.dataset.filmId)
                          } : shelfHover.onClick}
                        >
                        {shelfSlots.slice(rowIdx * rowSize, (rowIdx + 1) * rowSize).map((slot, itemIdx) => {
                          if (slot.ghost) {
                            return <div key={`ghost-${slot.ghostIdx}`} className="bluray-case bluray-case-ghost" aria-hidden="true" />
                          }
                          const { f, copyIdx } = slot
                          // رنگ از جای خودِ فیلم میاد تا همه‌ی نسخه‌هاش یه رنگ باشن
                          const style = getSpineColor(f, shelfFilms.indexOf(f))
                          const isCriterion = f.criterion || style.type === 'criterion'
                          const is4k = style.type === '4k'
                          const isSteelbook = style.type === 'steelbook'
                          const copyCount = Math.max(1, Number(f.copies) || 1)
                          return (
                            <div
                              key={`${f.id}-${copyIdx}`}
                              className={`bluray-case ${isCriterion ? 'criterion' : is4k ? 'four-k' : isSteelbook ? 'steelbook' : ''}${windowOnShelf?.open.has(itemIdx) ? ' is-open' : ''}${windowOnShelf?.center === itemIdx ? ' shelf-focus-target' : ''}`}
                              data-film-id={f.id}
                              style={{
                                backgroundColor: style.bg,
                                background: style.bg,
                                '--spine-text': style.text,
                              }}
                              title={`${f.title} (${f.year || 'N/A'}) — Dir: ${f.director || 'Unknown'}${copyCount > 1 ? ` — copy ${copyIdx + 1}/${copyCount}` : ''}`}
                            >
                              <SpineCase film={f} style={style} copyIdx={copyIdx} copyCount={copyCount} onOpen={onSelectFilm} slot={rowIdx * rowSize + itemIdx + 1} />
                            </div>
                          )
                        })}
                        </div>
                        {/* شماره‌ی جایگاه (۱ تا ظرفیت) زیر هر جلد */}
                        <div className="shelf-slot-numbers">
                          {shelfSlots.slice(rowIdx * rowSize, (rowIdx + 1) * rowSize).map((slot, i) => (
                            <span
                              key={i}
                              className={slot.ghost ? 'is-empty-slot' : windowOnShelf?.open.has(i) ? (windowOnShelf.center === i ? 'focus-slot active' : 'focus-slot') : ''}
                              onClick={(e) => {
                                // کلیک رو شماره: جلد همون جایگاه باز می‌شه
                                if (slot.ghost) return
                                if (windowOnShelf) {
                                  setFocusId(slot.f.id)
                                  return
                                }
                                const rowEl = e.currentTarget.closest('.bluray-shelf-group')?.querySelector('.bluray-shelf-row')
                                const caseEl = rowEl?.children[i]
                                if (caseEl) openSlot(rowEl, caseEl)
                              }}
                            >
                              {rowIdx * rowSize + i + 1}
                            </span>
                          ))}
                        </div>
                        </div>
                        ))}
                      </div>

                      <div className="shelf-props-layer">
                        <div className="shelf-prop prop-ticket-stub" title="Vintage Cinema Ticket" />
                        <div className="shelf-prop prop-notebook" title="Aide-Mémoire">
                          <span>Aide-Mémoire</span>
                        </div>
                        <div className="shelf-prop prop-clapperboard" title="Scene 2 Clapperboard">
                          <div className="clapper-top" />
                          <div className="clapper-number">2</div>
                        </div>
                        <div className="shelf-prop prop-receipts" title="Movie Receipt Stubs" />
                      </div>
                    </div>
                    <div className="cinema-wood-ledge" />
                  </div>
                </>
              ) : (
                <ul className="shelf-film-list">
                  {shelfFilms.map((f) => (
                    <li key={f.id} className="shelf-film-item">
                      <button className="location-title-row" onClick={() => onSelectFilm(f)}>
                        <span className="location-title-icon">
                          {f.itemType === 'series' ? <IconBookshelf width={13} height={13} /> : <IconFilm width={13} height={13} />}
                        </span>
                        <span className="location-title-main">
                          <span className="location-title-line1">
                            <span className="location-title-text">{f.title}</span>
                            {f.year && <span className="location-title-year">{f.year}</span>}
                          </span>
                          {f.director && <span className="location-title-director">{f.director}</span>}
                        </span>
                        <span className="location-title-loc">C{f.closet || '–'} R{f.row || '–'} S{f.shelf || '–'}</span>
                        {f.criterion && (
                          <span className="criterion-badge criterion-badge-list">
                            CRITERION{f.criterionCopies > 1 ? ` ×${f.criterionCopies}` : ''}
                          </span>
                        )}
                        {f.copies > 1 && <span className="copies-badge">×{f.copies}</span>}
                      </button>
                      {canEdit && (
                        <button
                          type="button"
                          className="shelf-remove-btn"
                          onClick={() => removeFromLocation(f)}
                          disabled={removingId === f.id}
                          title="Remove from this location (moves to unassigned)"
                        >
                          {removingId === f.id ? '…' : '✕'}
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          </div>

          {mobile && !tools && <button type="button" className="shelf-back-btn shelf-inventory-link"
            onClick={() => { jumpToInventory.current = true; setTools(true) }}>Available inventory</button>}
          {!inventoryOpen && !mobile && (
            <button type="button" className="shelf-back-btn shelf-inventory-link" onClick={() => setInventoryOpen(true)}>
              Assign films to this shelf
            </button>
          )}
          {(inventoryOpen || mobile) && <div className="film-selector">
            <div className="film-selector-head">
              <div className="film-selector-title">
                <h3>
                  Available Inventory ({countCopies(filteredFilms)} copies
                  <span className="inventory-title-count"> · {filteredFilms.length} titles</span>)
                </h3>
                <span className="film-selector-sub">
                  Select unassigned films from inventory, then pick a Closet / Row / Section above to assign them.
                  {hideShelved
                    ? ` Showing only unassigned films (${shelvedCount} shelved copies hidden).`
                    : targetExcludedCount > 0
                    ? ` Films already in ${targetLabel} are hidden.`
                    : ''}
                </span>
              </div>
              <div className="film-selector-controls">
                <label className="film-selector-toggle">
                  <input
                    type="checkbox"
                    checked={hideShelved}
                    onChange={(e) => {
                      setHideShelved(e.target.checked)
                      setSelectedIds(new Set())
                    }}
                  />
                  <span>Hide already shelved ({shelvedCount} copies)</span>
                </label>
                <input
                  className="film-selector-search"
                  type="text"
                  placeholder="Search available inventory…"
                  value={filmQuery}
                  onChange={(e) => setFilmQuery(e.target.value)}
                />
              </div>
            </div>

            <div className="film-selector-az">
              <button
                type="button"
                className={'film-selector-az-btn' + (!azLetter ? ' film-selector-az-btn-active' : '')}
                onClick={() => setAzLetter(null)}
              >
                All
              </button>
              {AZ_LETTERS.map((L) => (
                <button
                  key={L}
                  type="button"
                  className={'film-selector-az-btn' + (azLetter === L ? ' film-selector-az-btn-active' : '')}
                  onClick={() => setAzLetter(azLetter === L ? null : L)}
                >
                  {L}
                </button>
              ))}
            </div>

            <div className="film-selector-actions">
              <span className="film-selector-count">
                {selectedCount} selected {selectedCount > 0 && `(${selectedCopiesCount} ${selectedCopiesCount === 1 ? 'copy' : 'copies'})`}
              </span>
              <button type="button" className="btn btn-ghost btn-sm" onClick={selectAllFiltered} disabled={!filteredFilms.length}>
                Select all ({countCopies(filteredFilms)} copies)
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={clearSelection} disabled={!selectedCount}>
                Clear
              </button>
              {canEdit && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm film-selector-move"
                  onClick={moveSelected}
                  disabled={!selectedCount || !hasTarget || moving || wouldExceedCapacity}
                >
                  {moving
                    ? 'Moving…'
                    : hasTarget && currentTargetCopies >= targetCapacity
                    ? `${targetLabel} is full (${currentTargetCopies}/${targetCapacity})`
                    : `Move ${selectedCount} selected (${selectedCopiesCount} ${selectedCopiesCount === 1 ? 'copy' : 'copies'}) → ${targetLabel || '…'}`}
                </button>
              )}
              {wouldExceedCapacity && (
                <span className="film-selector-capacity-error">
                  Cannot add: {selectedCopiesCount} selected, but only {Math.max(0, targetCapacity - currentTargetCopies)} spots left in {targetLabel} (cap {targetCapacity})
                </span>
              )}
              {!canEdit && hasTarget && selectedCount > 0 && (
                <span className="film-selector-login-hint">Log in to move films</span>
              )}
            </div>

            <div className="film-selector-list">
              {filteredFilms.length === 0 ? (
                <div className="status empty-state">
                  <p>
                    {waiting
                      ? 'Loading the archive…'
                      : hideShelved && !filmQuery.trim()
                      ? 'No unassigned films available in inventory. All physical films have been added to a location.'
                      : 'No films match your search.'}
                  </p>
                </div>
              ) : (
                filteredFilms.map((f) => {
                  const isSel = selectedIds.has(f.id)
                  return (
                    <label
                      key={f.id}
                      className={'film-selector-row' + (isSel ? ' film-selector-row-selected' : '')}
                    >
                      <input
                        type="checkbox"
                        className="film-selector-check"
                        checked={isSel}
                        onChange={() => toggleSelect(f.id)}
                      />
                      <span className="film-selector-title">
                        <span className="film-selector-title-text">{f.title}</span>
                        {f.year && <span className="film-selector-year">{f.year}</span>}
                        <span className={'copies-badge' + (f.copies > 1 ? '' : ' copies-badge-single')}>×{f.copies || 1}</span>
                      </span>
                      <span className="film-selector-loc">
                        C{f.closet || '–'} R{f.row || '–'} S{f.shelf || '–'}
                      </span>
                    </label>
                  )
                })
              )}
            </div>
          </div>}
        </div>
        )}
      </div>
    </div>
  )
}
