import { useEffect, useState } from 'react'

const ACTION_LABEL = {
  create: 'ایجاد',
  update: 'ویرایش',
  delete: 'حذف',
  restore: 'بازیابی',
}

const ACTION_COLOR = {
  create: 'var(--success, #3c9d5f)',
  update: 'var(--accent)',
  delete: 'var(--marquee-ruby, #9c2b3c)',
}

function formatValue(v) {
  if (v === null || v === undefined || v === '') return '—'
  const s = String(v)
  return s.length > 60 ? s.slice(0, 60) + '…' : s
}

export default function DashboardAuditPanel({ onOpenFilm, films = [], isAdmin, onFilmsChanged, initialFilter = 'all' }) {
  const [rows, setRows] = useState(null)
  const [filterAction, setFilterAction] = useState(initialFilter)

  const [filmFilter, setFilmFilter] = useState(null)
  const [offset, setOffset] = useState(0)
  const [revision, setRevision] = useState(0)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const trash = filterAction === 'trash'
  const size = 100

  useEffect(() => {
    const controller = new AbortController()
    const params = new URLSearchParams({ limit: size + 1, offset })
    if (filmFilter) params.set('filmId', filmFilter.id)
    if (trash) params.set('trash', '1')
    else if (filterAction !== 'all') params.set('action', filterAction)
    setRows(null)
    fetch('/api/audit-log?' + params, { signal: controller.signal })
      .then(r => r.json())
      .then(data => {
        if (!Array.isArray(data)) throw new Error()
        if (!controller.signal.aborted) setRows(data)
      }).catch(() => { if (!controller.signal.aborted) setRows(false) })
    return () => controller.abort()
  }, [revision, filmFilter, filterAction, offset])

  const restore = async entry => {
    if (busy || !window.confirm('فقط «' + entry.filmTitle + '» به آرشیو برگردد؟')) return
    setBusy(true)
    setMessage('')
    try {
      const r = await fetch('/api/films/restore/' + encodeURIComponent(entry.id), { method: 'POST' })
      if (r.status === 409) {
        setMessage('این رکورد موجود است یا قبلاً بازیابی شده است.')
      } else {
        if (!r.ok || !(await r.json()).restored) throw new Error()
        setMessage('«' + entry.filmTitle + '» بازیابی شد.')
        onFilmsChanged?.()
      }
      setOffset(0)
      setRevision(n => n + 1)
    } catch {
      setMessage('بازیابی تأیید نشد. وضعیت آرشیو را دوباره بررسی کنید.')
    } finally { setBusy(false) }
  }

  const filtered = Array.isArray(rows) ? rows.slice(0, size) : rows
  const filterFilm = value => {
    setFilmFilter(value)
    setFilterAction('all')
    setOffset(0)
  }

  return (
    <div className="oscars-panel">
      <div className="card oscars-controls">
        <p className="oscars-intro">
          تاریخچه‌ی تغییرات — کی، کِی، چه رکوردی رو تغییر داد و مقدار قبل/بعدش چی بود. برای مشاهدهٔ سوابق یک فیلم، «تاریخچهٔ فیلم» را انتخاب کنید.
        </p>
        <div className="row row-wrap oscars-filters">
          <div className="oscars-field">
            <label>نوع رویداد</label>
            <select className="input" value={filterAction} onChange={(e) => { setFilterAction(e.target.value); setOffset(0); setMessage('') }}>
              <option value="all">همه</option>
              <option value="create">ایجاد</option>
              <option value="update">ویرایش</option>
              <option value="delete">حذف</option>
              <option value="restore">بازیابی</option>
              <option value="trash">سطل بازیافت</option>
            </select>
          </div>
        </div>
      </div>

      <section>
        {filmFilter && <button className="btn btn-ghost" onClick={() => filterFilm(null)}>{filmFilter.title} ×</button>}
        {trash && <p dir="rtl">فقط حذف‌های ثبت‌شده پس از فعال شدن سطل بازیافت قابل بازگشت هستند. بازیابی با مدیر است.</p>}
        {message && <p role="status" dir="rtl">{message}</p>}
        {(offset > 0 || rows?.length > size) && <div className="row row-wrap">
          <button className="btn btn-ghost" disabled={!offset} onClick={() => setOffset(offset - size)}>قبلی</button>
          <span>{offset / size + 1}</span>
          <button className="btn btn-ghost" disabled={!(rows?.length > size)} onClick={() => setOffset(offset + size)}>بعدی</button>
        </div>}
        {filtered === null ? (
          <div className="empty">در حال بارگذاری…</div>
        ) : filtered === false ? (
          <div role="alert">دریافت تاریخچه ممکن نشد.</div>
        ) : filtered.length === 0 ? (
          <div className="empty">هنوز رویدادی ثبت نشده.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 16 }}>
            {filtered.map((r) => {
              const film = films.find((f) => f.id === r.filmId)
              return (
                <div key={r.id} className="card" style={{ padding: '10px 14px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        color: ACTION_COLOR[r.action] || 'var(--muted)',
                        border: `1px solid ${ACTION_COLOR[r.action] || 'var(--border)'}`,
                        borderRadius: 6,
                        padding: '2px 8px',
                      }}
                    >
                      {ACTION_LABEL[r.action] || r.action}
                    </span>
                    <strong
                      style={{ cursor: film ? 'pointer' : 'default' }}
                      onClick={() => film && onOpenFilm && onOpenFilm(film)}
                    >
                      {r.filmTitle || 'بدون عنوان'}
                    </strong>
                    {r.filmId && !filmFilter && <button type="button" className="btn btn-ghost" onClick={() => filterFilm({ id: r.filmId, title: r.filmTitle })}>تاریخچهٔ فیلم</button>}
                    {isAdmin && !!r.restorable && <button type="button" className="btn btn-primary" disabled={busy} onClick={() => restore(r)}>بازیابی این فیلم</button>}
                    <span style={{ fontSize: 12, color: 'var(--muted)' }}>توسط {r.changedBy || 'guest'}</span>
                    <span style={{ fontSize: 12, color: 'var(--muted)', marginInlineStart: 'auto' }}>{r.changedAt}</span>
                  </div>
                  {r.action === 'update' && r.changes && Object.keys(r.changes).length > 0 && (
                    <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 4 }}>
                      {Object.entries(r.changes).map(([field, [before, after]]) => (
                        <div key={field} style={{ fontSize: 12.5 }}>
                          <span style={{ color: 'var(--muted)' }}>{field}:</span>{' '}
                          <span style={{ opacity: 0.7 }}>{formatValue(before)}</span>{' '}→{' '}
                          <span>{formatValue(after)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}
