import { useEffect, useRef, useState } from 'react'
import { compareTitles, shelfSlotOf, slotLabel } from '../utils/shelfOrder.js'
import { isShelvedLetter, shelfLetterOf } from '../utils/sectionCapacity.js'
import { IconClose, IconSave, IconSearch, IconLink } from './icons.jsx'
import StarRating from './StarRating.jsx'
import { normalizeDriveValue } from '../utils/driveDisplay.js'
import { useOverlayClose } from '../hooks/useOverlayClose.js'

// همون منطق normalizeDriveValue، برای فیلد «فصل‌ها» — «Season 3»،
// «Seasons 1-3» و «3» رو یکدست می‌کنه («3»، «1-3») تا هم با هم هماهنگ
// باشن هم نصفشون کلمه‌ی Season نداشته باشه نصفشون داشته باشه.
function normalizeSeasonsValue(raw) {
  return String(raw || '')
    .replace(/seasons?/gi, '')
    .replace(/[.\s]+/g, ' ')
    .trim()
}

function toForm(film) {
  return {
    title: film.title || '',
    originalTitle: film.originalTitle || '',
    closet: film.closet || '',
    shelf: film.shelf || '',
    row: film.row || '',
    year: film.year ?? '',
    director: film.director || '',
    producer: film.producer || '',
    cast: Array.isArray(film.cast)
      ? film.cast.map((x) => (typeof x === 'object' ? x.name : x)).join(', ')
      : film.cast || '',
    genre: Array.isArray(film.genre) ? film.genre.join(', ') : film.genre || '',
    rating: film.rating ?? '',
    runtime: film.runtime || '',
    country: film.country || '',
    studio: film.studio || '',
    rated: film.rated || film.mpaa || '',
    letterboxdRating: film.letterboxdRating ?? '',
    poster: film.poster || '',
    synopsis: film.synopsis || '',
    watched: film.watched === true,
    watchlisted: film.watchlisted === true,
    myRating: film.myRating || 0,
    criterion: film.criterion === true,
    criterionCopies: film.criterionCopies || 1,
    copies: film.copies || 1,
    mediaType: film.mediaType === 'digital' ? 'digital' : 'physical',
    driveNumber: film.driveNumber || '',
    resolution: film.resolution || '',
    videoFormat: film.videoFormat || '',
    hasSubtitle: film.hasSubtitle === true,
    dubbed: film.dubbed === true,
    itemType: film.itemType === 'series' ? 'series' : 'movie',
    seasonsEpisodes: film.seasonsEpisodes || '',
    seasonDrives:
      Array.isArray(film.seasonDrives) && film.seasonDrives.length > 0
        ? film.seasonDrives
        : [{ seasons: '', drive: '' }],
    imdbId: film.imdbId || '',
    imdbVotes: film.imdbVotes || '',
    cinematicMovement: film.cinematicMovement || '',
    basedOnBook: film.basedOnBook || '',
    bookAuthor: film.bookAuthor || '',
    screenwriter: film.screenwriter || '',
    cultClassic: film.cultClassic === true,
    shootingLocation: film.shootingLocation || '',
    editionType: film.editionType || '',
    screeningFormat: film.screeningFormat || '',
    pacing: film.pacing || '',
    experimental: film.experimental === true,
    myNotes: film.myNotes || '',
    trailerWatched: film.trailerWatched === true,
    trailerWatchedDate: film.trailerWatchedDate || '',
    originalLanguage: film.originalLanguage || '',
    boxOffice: film.boxOffice || '',
    tagline: film.tagline || '',
    budget: film.budget ?? '',
    revenue: film.revenue ?? '',
    metascore: film.metascore ?? '',
    rottenTomatoes: film.rottenTomatoes || '',
    releaseDate: film.releaseDate || '',
    productionCompanies: Array.isArray(film.productionCompanies) ? film.productionCompanies.join(', ') : film.productionCompanies || '',
    productionCountries: Array.isArray(film.productionCountries) ? film.productionCountries.join(', ') : film.productionCountries || '',
    homepage: film.homepage || '',
    spokenLanguages: Array.isArray(film.spokenLanguages) ? film.spokenLanguages.join(', ') : film.spokenLanguages || '',
    status: film.status || '',
    popularity: film.popularity ?? '',
    network: film.network || '',
    seriesStatus: film.seriesStatus || '',
    schedule: film.schedule || '',
  }
}

// عنوان رو برای مقایسه‌ی تکراری ساده می‌کنه: حروف کوچیک، بدون فاصله‌ی اضافه،
// و بدون "the" اول (که خیلی وقتا فرقش باعث می‌شه یه فیلم یکسان تشخیص داده نشه).
function normalizeTitleForMatch(t) {
  return (t || '')
    .toString()
    .trim()
    .toLowerCase()
    .replace(/^the\s+/, '')
    .replace(/\s+/g, ' ')
}

// جای الفبایی پیشنهادی برای یه فیلم فیزیکی جدید: بین فیلم‌های قفسه‌دار،
// قبلی و بعدیِ الفبایی رو پیدا می‌کنه و بخشِ فیلم قبلی (یا اگه نبود، بعدی) رو پیشنهاد می‌ده.
const shelfSortKey = (t) => String(t || '').replace(/^the\s+/i, '').toLowerCase()
function suggestShelfSpot(existingFilms, title) {
  if (!title || !Array.isArray(existingFilms)) return null
  const shelved = existingFilms
    .filter((f) => f.mediaType !== 'digital' && f.closet)
    .sort(compareTitles)
  if (!shelved.length) return null
  const idx = shelved.findIndex((f) => compareTitles(f, { title }) > 0)
  const prev = idx === -1 ? shelved[shelved.length - 1] : idx > 0 ? shelved[idx - 1] : null
  const next = idx === -1 ? null : shelved[idx]
  const anchor = prev || next
  const loc = { closet: String(anchor.closet), row: String(anchor.row || ''), shelf: String(anchor.shelf || '') }
  const copiesHere = existingFilms
    .filter((f) => f.mediaType !== 'digital' && String(f.closet) === loc.closet && String(f.row || '') === loc.row && String(f.shelf || '') === loc.shelf)
    .reduce((n, f) => n + Math.max(1, Number(f.copies) || 1), 0)
  // جایگاه پیشنهادی تو بخش: بعد از همه‌ی نسخه‌هایی که تو ترتیب قفسه قبل از این عنوان می‌آن
  const slot =
    existingFilms
      .filter((f) => f.mediaType !== 'digital' && String(f.closet) === loc.closet && String(f.row || '') === loc.row && String(f.shelf || '') === loc.shelf)
      .filter((f) => compareTitles(f, { title }) <= 0)
      .reduce((n, f) => n + Math.max(1, Number(f.copies) || 1), 0) + 1
  // بخش‌های قابل‌قبول: بخشِ قبلی یا بعدیِ الفبایی (روی مرز بین دو بخش هر دو درسته)
  const sections = [prev, next].filter(Boolean).map((f) => `${f.closet}|${f.row || ''}|${f.shelf || ''}`)
  return { ...loc, prev: prev?.title || null, next: next?.title || null, copiesHere, slot, sections }
}

const itemKind = (f) => (f.itemType === 'series' ? 'series' : 'movie')

// فیلم‌های هم‌خونِ آرشیو رو پیدا می‌کنه. اگه هر دو طرف شناسه‌ی IMDb دارن فقط همون
// ملاکه؛ وگرنه عنوان (یا عنوان اصلی) باید یکی باشه *و* سال هم (اگه هر دو سال دارن).
// این‌طوری «Dune 1984» با «Dune 2021» تکراری حساب نمی‌شه.
function findArchiveMatches(existingFilms, candidate) {
  if (!Array.isArray(existingFilms) || !existingFilms.length) return []
  const titles = [candidate.title, candidate.originalTitle].map(normalizeTitleForMatch).filter(Boolean)
  const year = candidate.year ? Number(candidate.year) : null
  return existingFilms.filter((f) => {
    if (candidate.itemType && itemKind(f) !== candidate.itemType) return false
    if (candidate.imdbId && f.imdbId) return candidate.imdbId === f.imdbId
    const fTitles = [f.title, f.originalTitle].map(normalizeTitleForMatch).filter(Boolean)
    if (!fTitles.some((t) => titles.includes(t))) return false
    return !year || !f.year || Number(f.year) === year
  })
}

// کش سمت کلاینت برای پیشنهاد عنوان — همون کوئری دوباره به سرور نمی‌ره
const titleSearchCache = new Map()

function filmLocation(f) {
  if (f.mediaType === 'digital') return f.driveNumber ? (/^drive/i.test(String(f.driveNumber)) ? String(f.driveNumber) : `Drive ${f.driveNumber}`) : 'Digital'
  // اسم‌ها همون برچسب‌های فرمه: closet=Closet، row=Row، shelf=Section
  const parts = [
    f.closet && `Closet ${f.closet}`,
    f.row && `Row ${f.row}`,
    f.shelf && `Section ${f.shelf}`,
  ].filter(Boolean)
  return parts.join(' · ') || 'Blu-ray (no location)'
}

export default function EditModal({ film, onClose, onSave, onAutofill, onDelete, startWithLink, existingFilms, onOpenExisting, onAddCopy }) {
  const isNew = !film.id
  const overlayHandlers = useOverlayClose(onClose)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [form, setForm] = useState(() => toForm(film))
  const [autofilling, setAutofilling] = useState(false)
  const [lookupError, setLookupError] = useState('')
  const [linkUrl, setLinkUrl] = useState('')
  const [linkLoading, setLinkLoading] = useState(false)
  const [linkConflicts, setLinkConflicts] = useState(null) // [{key, label, oldVal, newVal, checked}] | null
  const [duplicateWarning, setDuplicateWarning] = useState(null) // [archive film] | null
  const [confirmingDuplicate, setConfirmingDuplicate] = useState(false)
  const [confirmingMove, setConfirmingMove] = useState(false)
  const linkInputRef = useRef(null)
  // پیشنهاد زنده‌ی عنوان (فقط برای فیلم جدید) — موقع تایپ عنوان از TMDB سرچ می‌کنیم
  const [titleSuggestions, setTitleSuggestions] = useState([])
  const [suggestOpen, setSuggestOpen] = useState(false)
  const [suggestIndex, setSuggestIndex] = useState(-1)
  const [suggestStatus, setSuggestStatus] = useState('') // '' | 'loading' | 'empty' | پیام خطا
  // کدوم فیلد (title یا originalTitle) آخرین بار دستی تایپ شده — فقط برای اون سرچ می‌کنیم
  const [suggestField, setSuggestField] = useState(null)

  const FIELD_LABELS = {
    title: 'Title', originalTitle: 'Original Title', year: 'Year', director: 'Director',
    producer: 'Producer', cast: 'Cast', genre: 'Genre', rating: 'IMDb Rating',
    runtime: 'Runtime', country: 'Country', studio: 'Studio', rated: 'MPA Rating',
    letterboxdRating: 'Letterboxd Rating', poster: 'Poster', synopsis: 'Synopsis',
    imdbId: 'IMDb ID', imdbVotes: 'IMDb Votes',
  }
  const SKIP_KEYS = ['closet', 'shelf', 'row', 'mediaType', 'driveNumber', 'resolution', 'videoFormat', 'hasSubtitle', 'dubbed', 'itemType', 'watched', 'watchlisted', 'myRating', 'criterion', 'criterionCopies', 'copies', 'seasonsEpisodes', 'seasonDrives']

  const lookupNewFilmFromImdb = async () => {
    if (!form.title.trim()) {
      setLookupError('Enter the film title first')
      return null
    }
    const qs = new URLSearchParams({ title: form.title.trim() })
    if (form.year) qs.set('year', form.year)
    const res = await fetch(`/api/omdb-lookup?${qs.toString()}`)
    const data = await res.json()
    if (!res.ok) throw new Error(data.error || 'Not found')
    return data
  }

  const lookupFromLink = async (overrideUrl) => {
    const link = typeof overrideUrl === 'string' ? overrideUrl : linkUrl.trim()
    if (!link) {
      setLookupError('Paste an IMDb, Letterboxd, or TVMaze link')
      return
    }
    setLookupError('')
    setLinkLoading(true)
    try {
      const qs = new URLSearchParams({ url: link })
      const res = await fetch(`/api/link-lookup?${qs.toString()}`)
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Not found')
      const fetched = toForm(data)
      if (isNew) {
        // فیلم جدید، فرم خالیه — همه‌چیز رو از لینک پر می‌کنیم به‌جز محل فیزیکی/نوع رسانه.
        // itemType (فیلم/سریال) رو فقط وقتی از لینک اومده باشه (data.itemType) عوض
        // می‌کنیم، وگرنه همون چیزی که از قبل توی بخش (فیلم/سریال) انتخاب شده می‌مونه.
        setForm((prev) => ({
          ...fetched,
          // عنوان اصلی‌ای که از قبل (مثلاً از پیشنهاد عنوان) پر شده، با خالیِ لینک پاک نشه
          originalTitle: fetched.originalTitle || prev.originalTitle,
          closet: prev.closet,
          shelf: prev.shelf,
          row: prev.row,
          mediaType: prev.mediaType,
          driveNumber: prev.driveNumber,
          resolution: prev.resolution,
          videoFormat: prev.videoFormat,
          hasSubtitle: prev.hasSubtitle,
          dubbed: prev.dubbed,
          itemType: data.itemType || prev.itemType,
        }))

        // چک تکراری: هم‌عنوان‌هایی که از قبل تو آرشیو هستن رو پیدا کن (بین
        // همون نوع - فیلم/سریال - تا با تیتر مشابه ولی نوع متفاوت قاطی نشه)
        const matches = findArchiveMatches(existingFilms, {
          title: fetched.title,
          originalTitle: fetched.originalTitle,
          year: fetched.year,
          imdbId: fetched.imdbId,
          itemType: data.itemType || form.itemType,
        })
        setDuplicateWarning(matches.length ? matches : null)
        return
      }
      // فیلم موجود — دیتای لینک نسبت به دیتای قبلی ارجحیت داره، ولی هر جا با
      // چیزی که از قبل پر بوده فرق داشت، اول نشون می‌دیم و تایید می‌گیریم.
      const conflicts = []
      const autoFillOnly = {}
      for (const key of Object.keys(fetched)) {
        if (SKIP_KEYS.includes(key)) continue
        const current = form[key]
        const incoming = fetched[key]
        const isEmpty = current === '' || current === null || current === undefined || (Array.isArray(current) && current.length === 0)
        const isIncomingEmpty = incoming === '' || incoming === null || incoming === undefined
        if (isIncomingEmpty) continue
        if (isEmpty) {
          autoFillOnly[key] = incoming
        } else if (String(current) !== String(incoming)) {
          conflicts.push({ key, label: FIELD_LABELS[key] || key, oldVal: current, newVal: incoming, checked: true })
        }
      }
      if (Object.keys(autoFillOnly).length) {
        setForm((prev) => ({ ...prev, ...autoFillOnly }))
      }
      if (conflicts.length) {
        setLinkConflicts(conflicts)
      }
    } catch (e) {
      setLookupError(e.message)
    } finally {
      setLinkLoading(false)
    }
  }

  useEffect(() => {
    if (!isNew || !suggestField) return
    const q = (form[suggestField] || '').trim()
    if (q.length < 2) {
      setTitleSuggestions([])
      setSuggestStatus('')
      return
    }
    const cacheKey = `${form.itemType}:${q.toLowerCase()}`
    const show = (list, status = list.length ? '' : 'empty') => {
      setTitleSuggestions(list)
      setSuggestStatus(status)
      setSuggestIndex(-1)
      setSuggestOpen(true)
    }
    if (titleSearchCache.has(cacheKey)) {
      show(titleSearchCache.get(cacheKey))
      return
    }
    const controller = new AbortController()
    setSuggestStatus('loading')
    setSuggestOpen(true)
    const timer = setTimeout(async () => {
      try {
        const qs = new URLSearchParams({ q, type: form.itemType })
        const res = await fetch(`/api/title-search?${qs.toString()}`, { signal: controller.signal })
        const data = await res.json().catch(() => null)
        if (!res.ok || !Array.isArray(data)) {
          show([], `Online search failed${data?.error ? ` — ${data.error}` : ` (HTTP ${res.status})`}`)
          return
        }
        if (data.length) titleSearchCache.set(cacheKey, data)
        show(data)
      } catch (e) {
        if (e.name !== 'AbortError') show([], `Online search failed — ${e.message}`)
      }
    }, 300)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [form.title, form.originalTitle, form.itemType, suggestField, isNew])

  // هر پیشنهادی که تو آرشیو هست (هم‌عنوان و هم‌سال) علامت می‌خوره
  const suggestionsWithArchive = titleSuggestions.map((s) => ({
    ...s,
    inArchive: findArchiveMatches(existingFilms, { ...s, itemType: form.itemType }),
  }))

  const pickSuggestion = async (s) => {
    setSuggestField(null)
    setSuggestOpen(false)
    setTitleSuggestions([])
    setForm((prev) => ({
      ...prev,
      title: s.title,
      originalTitle: s.originalTitle && s.originalTitle !== s.title ? s.originalTitle : prev.originalTitle,
      year: s.year ?? prev.year,
    }))
    try {
      // نتیجه‌های OMDb شناسه‌ی IMDb رو مستقیم دارن؛ TMDB‌ها باید تبدیل بشن
      let imdbId = s.imdbId || null
      if (!imdbId && s.tmdbId) {
        const qs = new URLSearchParams({ tmdbId: s.tmdbId, type: form.itemType })
        const res = await fetch(`/api/title-search/imdb-id?${qs.toString()}`)
        imdbId = res.ok ? (await res.json()).imdbId : null
      }
      if (imdbId) {
        const imdbUrl = `https://www.imdb.com/title/${imdbId}/`
        setLinkUrl(imdbUrl)
        await lookupFromLink(imdbUrl)
      }
    } catch (e) {
      setLookupError(e.message)
    }
  }

  const onTitleKeyDown = (e) => {
    if (!suggestOpen || !titleSuggestions.length) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setSuggestIndex((i) => (i + 1) % titleSuggestions.length)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setSuggestIndex((i) => (i <= 0 ? titleSuggestions.length - 1 : i - 1))
    } else if (e.key === 'Enter' && suggestIndex >= 0) {
      e.preventDefault()
      pickSuggestion(titleSuggestions[suggestIndex])
    } else if (e.key === 'Escape') {
      // فقط لیست رو ببند، نه کل مودال رو
      e.stopPropagation()
      e.nativeEvent.stopImmediatePropagation()
      setSuggestOpen(false)
    }
  }

  const typedInto = (key) => (e) => {
    setSuggestField(key)
    set(key)(e)
  }

  const renderSuggestions = () =>
    isNew && suggestOpen && (suggestionsWithArchive.length > 0 || suggestStatus) && (
      <ul className="title-suggest-list" role="listbox">
        {suggestionsWithArchive.length === 0 && (
          <li className="title-suggest-status" aria-disabled="true">
            {suggestStatus === 'loading' ? 'Searching…' : suggestStatus === 'empty' ? 'No matches found online' : suggestStatus}
          </li>
        )}
        {suggestionsWithArchive.map((s, i) => (
          <li
            key={s.key || s.tmdbId}
            role="option"
            aria-selected={i === suggestIndex}
            className={i === suggestIndex ? 'active' : ''}
            onMouseDown={(e) => {
              e.preventDefault()
              pickSuggestion(s)
            }}
            onMouseEnter={() => setSuggestIndex(i)}
          >
            {s.poster ? <img src={s.poster} alt="" /> : <span className="title-suggest-noposter" />}
            <span className="title-suggest-text">
              <span className="title-suggest-name">{s.title}</span>
              <span className="title-suggest-meta">
                {[s.year, s.director, s.originalTitle && s.originalTitle !== s.title ? s.originalTitle : null].filter(Boolean).join(' · ')}
              </span>
            </span>
            {s.inArchive.length > 0 && (
              <span className="title-suggest-badge" title={s.inArchive.map(filmLocation).join(', ')}>
                {(() => {
                  // نوع نسخه‌ی موجود تو آرشیو: Physical / Digital / هر دو
                  const hasDigital = s.inArchive.some((f) => f.mediaType === 'digital')
                  const hasPhysical = s.inArchive.some((f) => f.mediaType !== 'digital')
                  return hasDigital && hasPhysical ? 'Physical + Digital' : hasDigital ? 'Digital' : 'Physical'
                })()}
              </span>
            )}
          </li>
        ))}
      </ul>
    )

  const toggleConflict = (key) => {
    setLinkConflicts((prev) => prev.map((c) => (c.key === key ? { ...c, checked: !c.checked } : c)))
  }

  const applyLinkConflicts = () => {
    setForm((prev) => {
      const next = { ...prev }
      for (const c of linkConflicts) {
        if (c.checked) next[c.key] = c.newVal
      }
      return next
    })
    setLinkConflicts(null)
  }

  const dismissLinkConflicts = () => setLinkConflicts(null)

  useEffect(() => {
    if (startWithLink && linkInputRef.current) linkInputRef.current.focus()
  }, [startWithLink])

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [onClose])

  const set = (key) => (event) => {
    setForm((previous) => ({ ...previous, [key]: event.target.value }))
  }

  // تغییر عنوان فیلمِ فیزیکی، جایگاهش تو قفسه (ترتیب الفبایی) رو عوض می‌کنه — باید دیسک رو هم
  // جابه‌جا کرد. قبل از ذخیره هشدار می‌دیم.
  const slotMove = (() => {
    if (isNew || film.mediaType === 'digital' || !film.closet || !Array.isArray(existingFilms)) return null
    if (!form.title || form.title === film.title) return null
    // لیست کل آرشیو ممکنه هنوز (یا دیگه) خودِ این فیلم رو نداشته باشه (مثلاً بعد از ایمپورت،
    // قبل از ریفرش) — بدون این، شماره‌ی جایگاه null می‌شد و هشدار اصلاً نمی‌اومد
    const list = existingFilms.some((f) => f.id === film.id) ? existingFilms : [...existingFilms, film]
    const before = shelfSlotOf(list, film)
    const renamed = { ...film, title: form.title }
    const after = shelfSlotOf(list.map((f) => (f.id === film.id ? renamed : f)), renamed)
    if (!before || !after || before.start === after.start) return null
    return { from: slotLabel(before), to: slotLabel(after), where: `C${film.closet} · R${film.row || '–'} · S${film.shelf || '–'}` }
  })()
  useEffect(() => setConfirmingMove(false), [form.title])

  // فیلم فیزیکی جدیدِ حرف‌های چیده‌شده: جای الفبایی خودکار تو فرم پر می‌شه (قابل‌تغییر).
  // اگه عنوان عوض شد و کاربر جا رو دستی عوض نکرده بود، جا هم دوباره حساب می‌شه.
  const autoSpotRef = useRef(null)
  const autoSpot = (() => {
    if (!isNew || form.mediaType !== 'physical' || !isShelvedLetter(form.title)) return null
    return suggestShelfSpot(existingFilms, form.title)
  })()
  useEffect(() => {
    const last = autoSpotRef.current
    const untouched = !form.closet && !form.row && !form.shelf
    const sameAsLastAuto = last && form.closet === last.closet && form.row === last.row && form.shelf === last.shelf
    if (!autoSpot) {
      if (sameAsLastAuto) {
        autoSpotRef.current = null
        setForm((prev) => ({ ...prev, closet: '', row: '', shelf: '' }))
      }
      return
    }
    if (untouched || sameAsLastAuto) {
      autoSpotRef.current = { closet: autoSpot.closet, row: autoSpot.row, shelf: autoSpot.shelf }
      setForm((prev) => ({ ...prev, closet: autoSpot.closet, row: autoSpot.row, shelf: autoSpot.shelf }))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoSpot?.closet, autoSpot?.row, autoSpot?.shelf, autoSpot?.slot])
  const autoSpotActive =
    autoSpot && autoSpotRef.current && form.closet === autoSpotRef.current.closet && form.row === autoSpotRef.current.row && form.shelf === autoSpotRef.current.shelf

  const sameFormatOf = (f) => (f.mediaType === 'digital' ? 'digital' : 'physical') === form.mediaType
  // نسخه‌ی هم‌فرمتی که از قبل تو آرشیوه — افزودن دوباره‌ش تکراری می‌سازه
  const sameFormatDuplicate = isNew && duplicateWarning ? duplicateWarning.find(sameFormatOf) : null

  const save = () => {
    if (sameFormatDuplicate && !confirmingDuplicate) {
      setConfirmingDuplicate(true)
      return
    }
    // تأیید تکراری: رکورد دوم نمی‌سازیم، تعداد نسخه‌ی همون فیلم یکی زیاد می‌شه
    // (اگه این یکی Criterion باشه، یه Criterion هم به شمارشش اضافه می‌شه)
    if (sameFormatDuplicate && confirmingDuplicate && onAddCopy) {
      onAddCopy(sameFormatDuplicate, { criterion: !!form.criterion })
      return
    }
    if (slotMove && !confirmingMove) {
      setConfirmingMove(true)
      return
    }
    // فیلم فیزیکی حروف چیده‌شده باید جا داشته باشه: اگه انتخاب نشده، جای الفبایی پیشنهاد می‌شه و تأیید می‌گیریم
    let spot = null
    if (form.mediaType === 'physical' && isShelvedLetter(form.title) && !(form.closet && form.row && form.shelf)) {
      spot = suggestShelfSpot(existingFilms, form.title)
      if (!spot) {
        window.alert(`Films starting with "${shelfLetterOf(form.title)}" are already shelved — choose Closet, Row and Section before saving.`)
        return
      }
      const ok = window.confirm(
        `این فیلم جا ندارد و حرفش (${shelfLetterOf(form.title)}) چیده شده است.\n\nجای پیشنهادی: Closet ${spot.closet} · Row ${spot.row} · Section ${spot.shelf} · Slot ${spot.slot}\n${spot.prev ? `بعد از «${spot.prev}»` : ''}${spot.prev && spot.next ? ' و ' : ''}${spot.next ? `قبل از «${spot.next}»` : ''}\n\nتأیید می‌کنی؟`
      )
      if (!ok) return
    }
    // تغییر نام فیلمِ چیده‌شده: اگه جای الفبایی جدید تو یه بخش دیگه‌ست، جای تازه پیشنهاد و تأیید می‌شه
    let renameSpot = null
    if (
      !isNew &&
      form.mediaType === 'physical' &&
      film.closet &&
      form.title.trim() !== String(film.title || '').trim() &&
      (isShelvedLetter(form.title) || isShelvedLetter(film.title)) &&
      String(form.closet) === String(film.closet) &&
      String(form.row || '') === String(film.row || '') &&
      String(form.shelf || '') === String(film.shelf || '')
    ) {
      const others = (existingFilms || []).filter((f) => f.id !== film.id)
      const sp = isShelvedLetter(form.title) ? suggestShelfSpot(others, form.title) : null
      const here = `${film.closet}|${film.row || ''}|${film.shelf || ''}`
      if (sp && !sp.sections.includes(here)) {
        const ok = window.confirm(
          `با تغییر نام، جای الفبایی این فیلم عوض می‌شود.\n\nجای فعلی: C${film.closet} · R${film.row || '–'} · S${film.shelf || '–'}\nجای جدید: C${sp.closet} · R${sp.row} · S${sp.shelf} · Slot ${sp.slot}\n${sp.prev ? `بعد از «${sp.prev}»` : ''}${sp.prev && sp.next ? ' و ' : ''}${sp.next ? `قبل از «${sp.next}»` : ''}\n\nبه جای جدید منتقل شود؟ (لغو = همان جای فعلی بماند)`
        )
        if (ok) renameSpot = sp
      }
    }
    const patch = {
      title: form.title,
      originalTitle: form.originalTitle,
      closet: renameSpot ? renameSpot.closet : spot ? spot.closet : form.closet,
      shelf: renameSpot ? renameSpot.shelf : spot ? spot.shelf : form.shelf,
      row: renameSpot ? renameSpot.row : spot ? spot.row : form.row,
      year: form.year !== '' ? parseInt(form.year, 10) : undefined,
      director: form.director || undefined,
      producer: form.producer || undefined,
      // اسم‌هایی که عوض نشدن، آبجکتِ کاملشون (عکس/نقش) حفظ می‌شه
      cast: form.cast
        .split(',')
        .map((name) => name.trim())
        .filter(Boolean)
        .map((name) => {
          const prev = Array.isArray(film.cast)
            ? film.cast.find((x) => typeof x === 'object' && x?.name?.toLowerCase() === name.toLowerCase())
            : null
          return prev || name
        }),
      genre: form.genre
        .split(',')
        .map((genre) => genre.trim())
        .filter(Boolean),
      rating: form.rating !== '' ? parseFloat(form.rating) : undefined,
      runtime: form.runtime !== '' ? parseInt(form.runtime, 10) : undefined,
      country: form.country || undefined,
      studio: form.studio || undefined,
      rated: form.rated || undefined,
      letterboxdRating: form.letterboxdRating !== '' ? parseFloat(form.letterboxdRating) : undefined,
      poster: form.poster || undefined,
      synopsis: form.synopsis || undefined,
      watched: form.watched,
      watchlisted: form.watchlisted,
      myRating: form.myRating,
      criterion: form.criterion,
      criterionCopies: form.criterion ? (form.criterionCopies ? parseInt(form.criterionCopies, 10) : 1) : undefined,
      copies: form.copies ? parseInt(form.copies, 10) : 1,
      mediaType: form.mediaType,
      driveNumber: form.mediaType === 'digital' ? normalizeDriveValue(form.driveNumber) || undefined : undefined,
      resolution: form.mediaType === 'digital' ? form.resolution || undefined : undefined,
      videoFormat: form.mediaType === 'digital' ? form.videoFormat || undefined : undefined,
      hasSubtitle: form.mediaType === 'digital' ? form.hasSubtitle : undefined,
      dubbed: form.mediaType === 'digital' ? form.dubbed : undefined,
      itemType: form.itemType,
      seasonsEpisodes: form.itemType === 'series' ? form.seasonsEpisodes || undefined : undefined,
      seasonDrives:
        form.mediaType === 'digital' && form.itemType === 'series'
          ? form.seasonDrives
              .map((sd) => ({ seasons: normalizeSeasonsValue(sd.seasons), drive: normalizeDriveValue(sd.drive) }))
              .filter((sd) => sd.seasons || sd.drive)
          : undefined,
      imdbId: form.imdbId || undefined,
      imdbVotes: form.imdbVotes || undefined,
      cinematicMovement: form.cinematicMovement || undefined,
      basedOnBook: form.basedOnBook || undefined,
      bookAuthor: form.bookAuthor || undefined,
      screenwriter: form.screenwriter || undefined,
      cultClassic: form.cultClassic,
      shootingLocation: form.shootingLocation || undefined,
      editionType: form.editionType || undefined,
      screeningFormat: form.screeningFormat || undefined,
      pacing: form.pacing || undefined,
      experimental: form.experimental,
      myNotes: form.myNotes || undefined,
      trailerWatched: form.trailerWatched,
      trailerWatchedDate: form.trailerWatched ? (form.trailerWatchedDate || new Date().toISOString().slice(0, 10)) : undefined,
      originalLanguage: form.originalLanguage || undefined,
      boxOffice: form.boxOffice || undefined,
      tagline: form.tagline || undefined,
      budget: form.budget !== '' ? parseInt(form.budget, 10) : undefined,
      revenue: form.revenue !== '' ? parseInt(form.revenue, 10) : undefined,
      metascore: form.metascore !== '' ? parseInt(form.metascore, 10) : undefined,
      rottenTomatoes: form.rottenTomatoes || undefined,
      releaseDate: form.releaseDate || undefined,
      productionCompanies: form.productionCompanies
        ? form.productionCompanies.split(',').map((s) => s.trim()).filter(Boolean)
        : undefined,
      productionCountries: form.productionCountries
        ? form.productionCountries.split(',').map((s) => s.trim()).filter(Boolean)
        : undefined,
      homepage: form.homepage || undefined,
      spokenLanguages: form.spokenLanguages
        ? form.spokenLanguages.split(',').map((s) => s.trim()).filter(Boolean)
        : undefined,
      status: form.status || undefined,
      popularity: form.popularity !== '' ? parseFloat(form.popularity) : undefined,
      network: form.network || undefined,
      seriesStatus: form.seriesStatus || undefined,
      schedule: form.schedule || undefined,
    }
    onSave(patch)
  }

  const autofill = async () => {
    setLookupError('')
    setAutofilling(true)
    try {
      if (isNew) {
        const data = await lookupNewFilmFromImdb()
        if (data) {
          setForm((prev) => ({
            ...toForm(data),
            closet: prev.closet,
            shelf: prev.shelf,
            row: prev.row,
            title: data.title || prev.title,
          }))
        }
      } else {
        if (!onAutofill) return
        const enriched = await onAutofill()
        if (enriched) setForm(toForm(enriched))
      }
    } catch (e) {
      setLookupError(e.message)
    } finally {
      setAutofilling(false)
    }
  }

  return (
    <div className="modal-overlay" {...overlayHandlers}>
      <div className="modal edit-modal" onClick={(event) => event.stopPropagation()}>
        <button className="modal-close" onClick={onClose} aria-label="Close">
          <IconClose width={15} height={15} />
        </button>
        <h2 className="edit-title">{isNew ? 'Add Film' : 'Edit Film'}</h2>

        <div className="edit-actions edit-actions-top">
          <div className="edit-actions-left">
            {isNew || onAutofill ? (
              <button className="btn btn-ghost" onClick={autofill} disabled={autofilling}>
                <IconSearch width={13} height={13} />{' '}
                {autofilling
                  ? 'Auto-filling…'
                  : isNew
                  ? 'Auto-fill from IMDb'
                  : 'Auto-fill missing details'}
              </button>
            ) : <span />}
            {lookupError && <span className="edit-lookup-error">{lookupError}</span>}
            {!isNew && onDelete && (
              confirmingDelete ? (
                <span className="edit-delete-confirm">
                  <span>Delete this film permanently?</span>
                  <button className="btn btn-danger" onClick={() => onDelete(film)}>
                    Yes, delete
                  </button>
                  <button className="btn btn-ghost" onClick={() => setConfirmingDelete(false)}>
                    Cancel
                  </button>
                </span>
              ) : (
                <button className="btn btn-ghost btn-danger-text" onClick={() => setConfirmingDelete(true)}>
                  Delete film
                </button>
              )
            )}
          </div>
          <div className="edit-primary-actions">
            {confirmingMove && slotMove && (
              <span className="edit-duplicate-confirm">
                ⚠️ With the new title this film moves from Slot {slotMove.from} to Slot {slotMove.to} in {slotMove.where} — move the physical disc too (other films shift by one).
                <button type="button" className="btn btn-ghost" onClick={() => setConfirmingMove(false)}>
                  Back
                </button>
              </span>
            )}
            {confirmingDuplicate && sameFormatDuplicate && (
              <span className="edit-duplicate-confirm">
                ⚠️ You already own this {form.mediaType === 'digital' ? 'Digital' : 'Blu-ray'}.
                {onAddCopy && (
                  <button type="button" className="btn btn-ghost" onClick={() => onAddCopy(sameFormatDuplicate, { criterion: !!form.criterion })}>
                    +1 copy instead
                  </button>
                )}
                <button type="button" className="btn btn-ghost" onClick={() => setConfirmingDuplicate(false)}>
                  Back
                </button>
              </span>
            )}
            <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
            <button className="btn btn-primary" onClick={save}>
              <IconSave width={14} height={14} /> {!isNew ? (confirmingMove && slotMove ? 'Save anyway' : 'Save') : confirmingDuplicate && sameFormatDuplicate ? (onAddCopy ? 'Add as +1 copy' : 'Add anyway') : 'Add Film'}
            </button>
          </div>
        </div>

        <div className="edit-form">
          <label className="edit-field full edit-link-field">
            <span><IconLink width={13} height={13} style={{ verticalAlign: 'middle', marginInlineEnd: 4 }} /> {isNew ? 'Fill from IMDb / Letterboxd / TVMaze link' : 'Update from IMDb / Letterboxd / TVMaze link'}</span>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                ref={linkInputRef}
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), lookupFromLink())}
                placeholder="https://www.imdb.com/title/tt.../ or letterboxd.com/film/.../ or boxd.it/... or tvmaze.com/shows/..."
              />
              <button type="button" className="btn btn-ghost" onClick={lookupFromLink} disabled={linkLoading}>
                {linkLoading ? '...' : 'Fetch'}
              </button>
            </div>
            {lookupError && <span className="edit-lookup-error">{lookupError}</span>}
          </label>

          {linkConflicts && linkConflicts.length > 0 && (
            <div className="edit-field full link-conflicts-panel">
              <span>These fields already had values — the link data differs. Which should be replaced?</span>
              <div className="link-conflicts-list">
                {linkConflicts.map((c) => (
                  <label key={c.key} className="link-conflict-row">
                    <input type="checkbox" checked={c.checked} onChange={() => toggleConflict(c.key)} />
                    <div className="link-conflict-body">
                      <div className="link-conflict-label">{c.label}</div>
                      <div className="link-conflict-values">
                        <span className="link-conflict-old">{String(c.oldVal)}</span>
                        <span className="link-conflict-arrow">→</span>
                        <span className="link-conflict-new">{String(c.newVal)}</span>
                      </div>
                    </div>
                  </label>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                <button type="button" className="btn btn-primary" onClick={applyLinkConflicts}>Apply selected</button>
                <button type="button" className="btn btn-ghost" onClick={dismissLinkConflicts}>Cancel</button>
              </div>
            </div>
          )}

          {duplicateWarning && (
            <div className="edit-field full duplicate-warning-panel">
              <span className="duplicate-compare-title">
                Already in your archive? Left: the film you're adding. Right: matching copies you own — compare posters
              </span>
              <div className="duplicate-compare">
                <div className="duplicate-card duplicate-card-new">
                  {form.poster ? <img src={form.poster} alt="" /> : <div className="duplicate-noposter" />}
                  <div className="duplicate-card-label">➕ Adding now</div>
                  <div className="duplicate-card-title">{form.title}</div>
                  <div className="duplicate-card-meta">{form.year || '—'}</div>
                  {form.director && <div className="duplicate-card-meta">{form.director}</div>}
                </div>
                {duplicateWarning.map((f) => {
                  const sameFormat = (f.mediaType === 'digital' ? 'digital' : 'physical') === form.mediaType
                  return (
                    <div key={f.id} className={`duplicate-card ${sameFormat ? 'duplicate-card-danger' : 'duplicate-card-info'}`}>
                      {f.poster ? <img src={f.poster} alt="" /> : <div className="duplicate-noposter" />}
                      <div className="duplicate-card-label">
                        {sameFormat
                          ? `⚠️ You own this ${f.mediaType === 'digital' ? 'Digital' : 'Blu-ray'}`
                          : `📀 You own a ${f.mediaType === 'digital' ? 'Digital' : 'Blu-ray'} copy`}
                      </div>
                      <div className="duplicate-card-title">{f.title}</div>
                      <div className="duplicate-card-meta">{[f.year, filmLocation(f)].filter(Boolean).join(' · ')}</div>
                      <div className="duplicate-card-meta">{f.copies > 1 ? `${f.copies} copies owned` : '1 copy owned'}</div>
                      {f.director && <div className="duplicate-card-meta">{f.director}</div>}
                      {onOpenExisting && (
                        <button type="button" className="btn btn-ghost" onClick={() => onOpenExisting(f)}>
                          View
                        </button>
                      )}
                      {sameFormat && onAddCopy && (
                        <button
                          type="button"
                          className="btn btn-ghost"
                          onClick={() => onAddCopy(f, { criterion: !!form.criterion })}
                          title={`Raise copies owned from ${f.copies || 1} to ${(f.copies || 1) + 1} instead of adding a duplicate`}
                        >
                          Copies +1
                        </button>
                      )}
                    </div>
                  )
                })}
              </div>
              <button type="button" className="btn btn-ghost duplicate-warning-dismiss" onClick={() => setDuplicateWarning(null)}>
                Not the same — dismiss
              </button>
            </div>
          )}

          <label className="edit-field full title-suggest-field">
            <span>Title</span>
            <input
              value={form.title}
              onChange={typedInto('title')}
              onKeyDown={onTitleKeyDown}
              onFocus={() => suggestField === 'title' && titleSuggestions.length && setSuggestOpen(true)}
              onBlur={() => setTimeout(() => setSuggestOpen(false), 150)}
              placeholder={isNew ? 'Start typing to search online…' : undefined}
              autoComplete="off"
            />
            {suggestField === 'title' && renderSuggestions()}
          </label>

          <label className="edit-field full">
            <span>Original Title (if different — French, Italian, etc.)</span>
            <input
              value={form.originalTitle}
              onChange={typedInto('originalTitle')}
              onKeyDown={onTitleKeyDown}
              onFocus={() => suggestField === 'originalTitle' && titleSuggestions.length && setSuggestOpen(true)}
              onBlur={() => setTimeout(() => setSuggestOpen(false), 150)}
              placeholder="e.g. Il buono, il brutto, il cattivo"
              autoComplete="off"
            />
            {suggestField === 'originalTitle' && renderSuggestions()}
          </label>

          {/* تو حالت افزودن، فیلدهای متادیتا پنهانن — خلاصه‌ی چیزی که از لینک/سرچ
              اومده این‌جا نشون داده می‌شه تا معلوم باشه فیلم درست انتخاب شده. */}
          {isNew && (form.poster || form.director || form.synopsis) && (
            <div className="edit-field full add-fetched-card">
              {form.poster ? <img src={form.poster} alt="" /> : <div className="duplicate-noposter" />}
              <div className="add-fetched-body">
                <div className="add-fetched-title">
                  {form.title}
                  {form.year ? <span> ({form.year})</span> : null}
                </div>
                {/* کارگردان و بازیگرها جدا و با برچسب، تا قبل از افزودن معلوم باشه
                    فیلم درست (و نه یه هم‌نام) انتخاب شده */}
                {form.director && (
                  <div className="add-fetched-meta">
                    <span className="add-fetched-key">Directed by</span> <strong>{form.director}</strong>
                  </div>
                )}
                {form.cast && (
                  <div className="add-fetched-meta">
                    <span className="add-fetched-key">Starring</span>{' '}
                    <strong>
                      {form.cast
                        .split(',')
                        .map((n) => n.trim())
                        .filter(Boolean)
                        .slice(0, 4)
                        .join(', ')}
                    </strong>
                  </div>
                )}
                <div className="add-fetched-meta">
                  {[form.runtime ? `${form.runtime} min` : null, form.country].filter(Boolean).join(' · ')}
                </div>
                {form.genre && <div className="add-fetched-meta">{form.genre}</div>}
                {form.rating !== '' && form.rating != null && <div className="add-fetched-meta">IMDb {form.rating}</div>}
                {form.synopsis && <p className="add-fetched-synopsis">{form.synopsis}</p>}
              </div>
            </div>
          )}

          <label className="edit-field">
            <span>Media Type</span>
            <select
              value={form.mediaType}
              onChange={(event) =>
                setForm((previous) => ({ ...previous, mediaType: event.target.value }))
              }
            >
              <option value="physical">Physical</option>
              <option value="digital">Digital</option>
            </select>
          </label>
          <label className="edit-field">
            <span>Content Type</span>
            <select
              value={form.itemType}
              onChange={(event) =>
                setForm((previous) => ({ ...previous, itemType: event.target.value }))
              }
            >
              <option value="movie">Movie</option>
              <option value="series">Series</option>
            </select>
          </label>

          {form.mediaType === 'digital' && form.itemType !== 'series' ? (
            <label className="edit-field">
              <span>Drive Number</span>
              <input
                value={form.driveNumber}
                onChange={set('driveNumber')}
                placeholder="e.g. 1, 2"
              />
            </label>
          ) : form.mediaType === 'physical' ? (
            <>
              {isNew && !form.closet && (() => {
                const spot = suggestShelfSpot(existingFilms, form.title)
                if (!spot) return null
                return (
                  <div className="edit-field full shelf-spot-suggest">
                    <span>
                      📍 Suggested spot: <strong>C{spot.closet} · R{spot.row} · S{spot.shelf} · Slot {spot.slot}</strong>
                      {spot.prev && spot.next
                        ? ` — between “${spot.prev}” and “${spot.next}”`
                        : spot.prev
                        ? ` — after “${spot.prev}”`
                        : ` — before “${spot.next}”`}
                      <span className="shelf-spot-count"> · {spot.copiesHere} copies there now</span>
                    </span>
                    <button
                      type="button"
                      className="btn btn-ghost"
                      onClick={() => setForm((prev) => ({ ...prev, closet: spot.closet, row: spot.row, shelf: spot.shelf }))}
                    >
                      Use this spot
                    </button>
                  </div>
                )
              })()}
              {autoSpotActive && (
                <div className="edit-field full shelf-spot-suggest">
                  <span>
                    📍 Auto-placed: <strong>C{autoSpot.closet} · R{autoSpot.row} · S{autoSpot.shelf} · Slot {autoSpot.slot}</strong>
                    {autoSpot.prev && autoSpot.next
                      ? ` — between “${autoSpot.prev}” and “${autoSpot.next}”`
                      : autoSpot.prev
                      ? ` — after “${autoSpot.prev}”`
                      : ` — before “${autoSpot.next}”`}
                    <span className="shelf-spot-count"> · change the fields below if you want another spot</span>
                  </span>
                </div>
              )}
              <label className="edit-field">
                <span>Closet</span>
                <select className="select" value={form.closet} onChange={set('closet')}>
                  <option value="">—</option>
                  {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                    <option key={n} value={n}>{n}</option>
                  ))}
                </select>
              </label>
              <label className="edit-field">
                <span>Row</span>
                <select className="select" value={form.row} onChange={set('row')}>
                  <option value="">—</option>
                  {Array.from({ length: 13 }, (_, i) => i + 1).map((n) => (
                    <option key={n} value={n}>{n}</option>
                  ))}
                </select>
              </label>
              <label className="edit-field">
                <span>Section</span>
                <select className="select" value={form.shelf} onChange={set('shelf')}>
                  <option value="">—</option>
                  {[1, 2, 3].map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </label>
            </>
          ) : null}

          {form.itemType === 'series' && (
            <label className="edit-field">
              <span>Seasons (total count)</span>
              <input
                value={form.seasonsEpisodes}
                onChange={set('seasonsEpisodes')}
                placeholder="e.g. 5"
              />
            </label>
          )}

          {form.mediaType === 'digital' && form.itemType === 'series' && (
            <div className="edit-field full seasondrives-field">
              <span>Seasons on which drive</span>
              {form.seasonDrives.map((sd, idx) => (
                <div key={idx} className="seasondrive-row">
                  <input
                    value={sd.seasons}
                    placeholder="e.g. 1-3"
                    onChange={(e) =>
                      setForm((prev) => {
                        const next = [...prev.seasonDrives]
                        next[idx] = { ...next[idx], seasons: e.target.value }
                        return { ...prev, seasonDrives: next }
                      })
                    }
                  />
                  <input
                    value={sd.drive}
                    placeholder="e.g. 1"
                    onChange={(e) =>
                      setForm((prev) => {
                        const next = [...prev.seasonDrives]
                        next[idx] = { ...next[idx], drive: e.target.value }
                        return { ...prev, seasonDrives: next }
                      })
                    }
                  />
                  <button
                    type="button"
                    className="btn btn-ghost seasondrive-remove"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        seasonDrives: prev.seasonDrives.filter((_, i) => i !== idx),
                      }))
                    }
                    aria-label="Remove row"
                  >
                    ×
                  </button>
                </div>
              ))}
              <button
                type="button"
                className="btn btn-ghost seasondrive-add"
                onClick={() =>
                  setForm((prev) => ({
                    ...prev,
                    seasonDrives: [...prev.seasonDrives, { seasons: '', drive: '' }],
                  }))
                }
              >
                + Add row
              </button>
            </div>
          )}

          {form.mediaType === 'digital' && (
            <>
              <label className="edit-field">
                <span>Resolution</span>
                <select className="select" value={form.resolution} onChange={set('resolution')}>
                  <option value="">—</option>
                  <option value="480p">480p</option>
                  <option value="720p">720p</option>
                  <option value="1080p">1080p</option>
                  <option value="4K">4K</option>
                </select>
              </label>
              <label className="edit-field">
                <span>Video Format</span>
                <input
                  value={form.videoFormat}
                  onChange={set('videoFormat')}
                  placeholder="e.g. MKV, MP4"
                />
              </label>
              <label className="edit-field edit-checkbox-field">
                <span>Subtitles</span>
                <span className="edit-checkbox-row">
                  <input
                    type="checkbox"
                    checked={form.hasSubtitle}
                    onChange={(event) =>
                      setForm((previous) => ({ ...previous, hasSubtitle: event.target.checked }))
                    }
                  />
                  Has subtitles
                </span>
              </label>
              <label className="edit-field edit-checkbox-field">
                <span>Dubbed</span>
                <span className="edit-checkbox-row">
                  <input
                    type="checkbox"
                    checked={form.dubbed}
                    onChange={(event) =>
                      setForm((previous) => ({ ...previous, dubbed: event.target.checked }))
                    }
                  />
                  Dubbed audio
                </span>
              </label>
            </>
          )}
          <label className="edit-field">
            <span>Copies owned</span>
            <input
              type="number"
              min="1"
              value={form.copies}
              onChange={(event) =>
                setForm((previous) => ({ ...previous, copies: event.target.value }))
              }
            />
          </label>

          <label className="edit-field">
            <span>Year</span>
            <input type="number" value={form.year} onChange={set('year')} />
          </label>
          <label className="edit-field">
            <span>My Rating</span>
            <StarRating
              value={form.myRating}
              onChange={(n) => setForm((prev) => ({ ...prev, myRating: n }))}
              size={19}
            />
          </label>

          {!isNew && (
            <>
            <label className="edit-field">
              <span>Rating (IMDb)</span>
              <input type="number" step="0.1" value={form.rating} onChange={set('rating')} />
            </label>
            <label className="edit-field">
              <span>Studio / Distributor</span>
              <input value={form.studio} onChange={set('studio')} placeholder="e.g. Paramount Pictures" />
            </label>
            <label className="edit-field">
              <span>Letterboxd Rating (0–5)</span>
              <input type="number" step="0.5" min="0" max="5" value={form.letterboxdRating} onChange={set('letterboxdRating')} placeholder="e.g. 4.5" />
            </label>

            <label className="edit-field">
              <span>Runtime (min)</span>
              <input type="number" value={form.runtime} onChange={set('runtime')} />
            </label>
            <label className="edit-field">
              <span>Country</span>
              <input value={form.country} onChange={set('country')} />
            </label>

            <label className="edit-field full">
              <span>Director</span>
              <input value={form.director} onChange={set('director')} />
            </label>
            <label className="edit-field full">
              <span>Producer {form.itemType === 'series' ? '(for series, often more useful than Director since it varies per episode)' : ''}</span>
              <input value={form.producer} onChange={set('producer')} />
            </label>
            <label className="edit-field full">
              <span>Cast (comma separated)</span>
              <input value={form.cast} onChange={set('cast')} />
            </label>
            <label className="edit-field full">
              <span>Genre (comma separated)</span>
              <input value={form.genre} onChange={set('genre')} />
            </label>
            <label className="edit-field full">
              <span>Poster URL</span>
              <input value={form.poster} onChange={set('poster')} />
            </label>
            </>
          )}
          <label className="edit-field">
            <span>Watch status</span>
            <select
              value={form.watched ? 'watched' : form.watchlisted ? 'watchlisted' : 'unwatched'}
              onChange={(event) => {
                const v = event.target.value
                setForm((previous) => ({
                  ...previous,
                  watched: v === 'watched',
                  watchlisted: v === 'watchlisted',
                }))
              }}
            >
              <option value="unwatched">Unwatched</option>
              <option value="watchlisted">Watchlisted</option>
              <option value="watched">Watched</option>
            </select>
          </label>
          <label className="edit-field edit-checkbox-field">
            <span>Edition</span>
            <span className="edit-checkbox-row">
              <input
                type="checkbox"
                checked={form.criterion}
                onChange={(event) =>
                  setForm((previous) => ({ ...previous, criterion: event.target.checked }))
                }
              />
              Criterion Collection
              {form.criterion && (
                <span className="criterion-copies-inline">
                  ×
                  <input
                    type="number"
                    min="1"
                    className="criterion-copies-input"
                    value={form.criterionCopies}
                    onChange={(event) =>
                      setForm((previous) => ({ ...previous, criterionCopies: event.target.value }))
                    }
                  />
                  {' '}Criterion cop{form.criterionCopies == 1 ? 'y' : 'ies'}
                </span>
              )}
            </span>
          </label>
          {!isNew && (
            <>
            <label className="edit-field full">
              <span>Synopsis</span>
              <textarea rows="3" value={form.synopsis} onChange={set('synopsis')} />
            </label>
            </>
          )}
          {/* جزئیات تکمیلی (گیشه، بودجه، تگ‌لاین…) فقط تو ویرایش نشون داده می‌شن؛
              موقع افزودن اگه لینک پرشون کرده باشه، تو state هست و ذخیره می‌شه. */}
          {!isNew && (
            <>
            <label className="edit-field">
              <span>زبان اصلی</span>
              <input value={form.originalLanguage} onChange={set('originalLanguage')} placeholder="مثلاً English" />
            </label>
            <label className="edit-field">
              <span>فروش گیشه</span>
              <input value={form.boxOffice} onChange={set('boxOffice')} placeholder="مثلاً $134,821,952" />
            </label>
            <label className="edit-field full">
              <span>تگ‌لاین</span>
              <input value={form.tagline} onChange={set('tagline')} placeholder="شعار تبلیغاتی فیلم…" />
            </label>
            <label className="edit-field">
              <span>بودجه ($)</span>
              <input type="number" value={form.budget} onChange={set('budget')} />
            </label>
            <label className="edit-field">
              <span>فروش جهانی ($)</span>
              <input type="number" value={form.revenue} onChange={set('revenue')} />
            </label>
            <label className="edit-field">
              <span>Metascore</span>
              <input type="number" min="0" max="100" value={form.metascore} onChange={set('metascore')} />
            </label>
            <label className="edit-field">
              <span>Rotten Tomatoes</span>
              <input value={form.rottenTomatoes} onChange={set('rottenTomatoes')} placeholder="مثلاً 87%" />
            </label>
            <label className="edit-field">
              <span>تاریخ اکران دقیق</span>
              <input value={form.releaseDate} onChange={set('releaseDate')} placeholder="مثلاً 14 Feb 2020" />
            </label>
            <label className="edit-field">
              <span>وضعیت اکران</span>
              <input value={form.status} onChange={set('status')} placeholder="Released / Post Production…" />
            </label>
            <label className="edit-field">
              <span>محبوبیت TMDB</span>
              <input type="number" step="0.1" value={form.popularity} onChange={set('popularity')} />
            </label>
            <label className="edit-field full">
              <span>لینک رسمی فیلم</span>
              <input value={form.homepage} onChange={set('homepage')} placeholder="https://…" />
            </label>
            <label className="edit-field full">
              <span>شرکت‌های تولیدکننده</span>
              <input value={form.productionCompanies} onChange={set('productionCompanies')} placeholder="با کاما جدا کن" />
            </label>
            <label className="edit-field">
              <span>کشورهای تولیدکننده</span>
              <input value={form.productionCountries} onChange={set('productionCountries')} placeholder="با کاما جدا کن" />
            </label>
            <label className="edit-field">
              <span>زبان‌های فیلم</span>
              <input value={form.spokenLanguages} onChange={set('spokenLanguages')} placeholder="با کاما جدا کن" />
            </label>
            {form.itemType === 'series' && (
              <>
                <label className="edit-field">
                  <span>شبکه‌ی پخش</span>
                  <input value={form.network} onChange={set('network')} />
                </label>
                <label className="edit-field">
                  <span>وضعیت سریال</span>
                  <input value={form.seriesStatus} onChange={set('seriesStatus')} placeholder="Running / Ended / Cancelled" />
                </label>
                <label className="edit-field">
                  <span>روز/ساعت پخش</span>
                  <input value={form.schedule} onChange={set('schedule')} placeholder="مثلاً Friday 21:00" />
                </label>
              </>
            )}
            </>
          )}

          <label className="edit-field full">
            <span>یادداشت شخصی (خصوصی)</span>
            <textarea rows="3" value={form.myNotes} onChange={set('myNotes')} placeholder="یادداشت خودت درباره این فیلم…" />
          </label>
        </div>
      </div>
    </div>
  )
}
