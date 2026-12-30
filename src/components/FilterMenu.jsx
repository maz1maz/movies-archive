import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'

// منوی کشویی مرتب به‌جای ردیف‌های شلوغ دکمه: برچسب انتخاب‌شده + تعداد، جست‌وجو داخل منو،
// بسته‌شدن با کلیک بیرون/Escape، مناسب لمس (ردیف‌های ۴۴px) و با تم روز/شب هماهنگ.
// روی صفحه‌ی لمسی، فوکوس خودکار کیبورد رو بالا می‌آورد و فهرست زیرش پنهان می‌شد
const touch = typeof window !== 'undefined' && Boolean(window.matchMedia?.('(pointer: coarse)').matches)

// options: [{ value, label, count?, hint? }]
export default function FilterMenu({ value, options, onChange, label, ariaLabel, searchable, className = '', align = 'left' }) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const root = useRef(null)
  const pop = useRef(null)
  const current = options.find((o) => o.value === value) || options[0]
  const canSearch = searchable ?? options.length > 9

  useEffect(() => {
    if (!open) return
    const onDown = (e) => { if (root.current && !root.current.contains(e.target)) setOpen(false) }
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('touchstart', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('touchstart', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  // اگه منو از لبه‌ی صفحه بیرون می‌زد، همون‌قدر می‌کشیمش داخل
  useLayoutEffect(() => {
    if (!open || !pop.current) return
    pop.current.style.translate = ''
    const { left, right } = pop.current.getBoundingClientRect()
    const width = document.documentElement.clientWidth
    const shift = left < 8 ? 8 - left : Math.min(0, Math.max(width - 8 - right, 8 - left))
    if (shift) pop.current.style.translate = `${shift}px`
  }, [open])

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase()
    return t ? options.filter((o) => String(o.label).toLowerCase().includes(t)) : options
  }, [options, q])

  const pick = (v) => { onChange(v); setOpen(false); setQ('') }
  const text = (o) => (o ? `${o.label}${o.count != null ? ` (${o.count})` : ''}` : '')

  return (
    <div className={`filter-menu ${className}`} ref={root}>
      <button
        type="button"
        className={`filter-menu-btn${open ? ' open' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel || label}
        title={text(current)}
        onClick={() => setOpen((v) => !v)}
      >
        {label && <span className="filter-menu-label">{label}</span>}
        <span className="filter-menu-value">{text(current)}</span>
        <svg className="filter-menu-caret" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
      </button>
      {open && (
        <div ref={pop} className={`filter-menu-pop filter-menu-pop-${align}`} role="listbox" aria-label={ariaLabel || label}>
          {canSearch && (
            <input
              className="filter-menu-search"
              type="search"
              placeholder="Search…"
              autoFocus={!touch}
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          )}
          <div className="filter-menu-list">
            {shown.map((o) => (
              <button
                type="button"
                key={o.value}
                role="option"
                aria-selected={o.value === value}
                className={`filter-menu-item${o.value === value ? ' active' : ''}`}
                title={text(o)}
                onClick={() => pick(o.value)}
              >
                <span className="filter-menu-item-label">{o.label}</span>
                {o.count != null && <span className="filter-menu-item-count">{o.count}</span>}
                {o.value === value && <span className="filter-menu-check" aria-hidden="true">✓</span>}
              </button>
            ))}
            {!shown.length && <p className="filter-menu-empty">No matches</p>}
          </div>
        </div>
      )}
    </div>
  )
}

// آیکون اطلاعات ⓘ: توضیح بلند به‌جای متن ثابت بالای صفحه؛ با کلیک/لمس باز می‌شود و با hover هم در title دیده می‌شود.
export function InfoTip({ children, text }) {
  const [open, setOpen] = useState(false)
  const root = useRef(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e) => { if (root.current && !root.current.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('touchstart', onDown)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('touchstart', onDown) }
  }, [open])
  return (
    <span className="info-tip" ref={root}>
      <button type="button" className="info-tip-btn" aria-label="Info" aria-expanded={open} title={text} onClick={() => setOpen((v) => !v)}>ⓘ</button>
      {open && <span className="info-tip-bubble" role="note">{children || text}</span>}
    </span>
  )
}
