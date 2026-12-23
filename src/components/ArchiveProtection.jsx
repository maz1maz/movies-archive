import { useEffect, useState } from 'react'

export default function ArchiveProtection({ detailed }) {
  const [health, setHealth] = useState(null)
  useEffect(() => {
    const controller = new AbortController()
    const refresh = async () => {
      try {
        const res = await fetch('/api/backups/health', { signal: controller.signal, cache: 'no-store' })
        if (!res.ok) throw new Error()
        const data = await res.json()
        if (!Number.isFinite(data.current)) throw new Error()
        setHealth(data)
      } catch {
        if (!controller.signal.aborted) setHealth({ failed: true })
      }
    }
    refresh()
    const timer = setInterval(refresh, 3600000)
    return () => { clearInterval(timer); controller.abort() }
  }, [])
  if (!health) return null
  const warning = health.failed || health.stale || health.drop
  if (!detailed && !warning) return null
  return (
    <section className="card" role={warning ? 'alert' : 'status'} dir="rtl"
      style={{ padding: 16, margin: '12px 0', borderColor: warning ? 'var(--accent)' : undefined, lineHeight: 1.9 }}>
      <strong>{warning ? 'هشدار حفاظت از آرشیو' : 'وضعیت بکاپ آرشیو'}</strong>
      {health.failed ? <div>بررسی وضعیت بکاپ ممکن نشد.</div> : <>
        {health.drop && <div>تعداد رکوردها حداقل ۵٪ افت کرده است. برای حفظ نسخهٔ قبلی، جایگزینی خودکار بکاپ متوقف شد.</div>}
        {health.stale && <div>بکاپ روزانه در ۲۵ ساعت گذشته تأیید نشده است.</div>}
        <div>رکوردهای فعلی {health.current.toLocaleString('fa-IR')} · مبنای مقایسه {health.reference.toLocaleString('fa-IR')}</div>
        <div>آخرین بکاپ {health.savedAt ? (health.estimated ? 'حدود ' : '') + new Date(health.savedAt).toLocaleString('fa-IR') : 'نامشخص'}
          {health.lastCount != null && ' · ' + health.lastCount.toLocaleString('fa-IR') + ' رکورد'}</div>
        {health.savedAt && <a className="btn btn-ghost" href="/api/backups/latest?compressed=1" download>دانلود آخرین بکاپ ذخیره‌شده</a>}
        {' '}<a className="btn btn-ghost" href="/api/export/full" download>دانلود نسخهٔ مستقل از وضعیت فعلی</a>
      </>}
    </section>
  )
}
