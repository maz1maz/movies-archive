import { useEffect, useRef, useState } from 'react'
import { wholeImage } from '../utils/wholeImage.js'

// عکسی که هیچ‌وقت نصفه دیده نمی‌شه: تا کامل نرسیده، نسخه‌ی تار و خیلی کوچیکش (blur)
// دیده می‌شه و بعد عکس اصلی آروم روش میاد. اول نسخه‌ی سبک (avif) گرفته می‌شه؛ مرورگری که
// avif بلد نیست یا نسخه‌ی سبک نرسید، می‌ره سراغ خود عکس.
const lightOf = (src) => src.replace(/^.*\/([\w-]+)\.webp$/, '/foyer/light/$1.avif')

// تا رسیدن عکس، جاش با همون اندازه خالی می‌مونه
const EMPTY = 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22/%3E'

export default function SureImage({ src, blur, className = '', loading, fetchPriority, ...rest }) {
  const ref = useRef(null)
  const [ready, setReady] = useState({ src: '', url: '' })
  const [shown, setShown] = useState('')

  useEffect(() => {
    let job
    let url
    let gone = false
    let again
    const get = async (from) => {
      job = wholeImage(from, { priority: fetchPriority })
      const blob = await job.result
      const next = URL.createObjectURL(blob)
      const probe = new Image()
      probe.src = next
      await probe.decode().catch((e) => { URL.revokeObjectURL(next); throw e })
      if (gone) return URL.revokeObjectURL(next)
      url = next
      setReady({ src, url })
    }
    const start = async () => {
      for (const from of [lightOf(src), src]) {
        try { return await get(from) } catch { if (gone) return }
      }
      again = setTimeout(start, 15000) // اینترنت قطع بود؛ کمی بعد دوباره
    }
    let watch
    if (loading === 'lazy') {
      watch = new IntersectionObserver((seen) => {
        if (seen.some((s) => s.isIntersecting)) { watch.disconnect(); start() }
      }, { rootMargin: '500px' })
      watch.observe(ref.current)
    } else start()
    return () => {
      gone = true
      watch?.disconnect()
      job?.cancel()
      clearTimeout(again)
      if (url) URL.revokeObjectURL(url)
    }
  }, [src, loading, fetchPriority])

  const url = ready.src === src ? ready.url : undefined
  return (
    <>
      {blur && <img className="sure-blur" src={blur} alt="" aria-hidden="true" />}
      <img {...rest} ref={ref} className={`sure-image ${className}`} data-shown={!!url && shown === url} src={url || EMPTY} onLoad={() => setShown(url)} />
    </>
  )
}
