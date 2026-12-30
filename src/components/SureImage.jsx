import { useEffect, useRef, useState } from 'react'
import { wholeImage } from '../utils/wholeImage.js'

// عکسی که هیچ‌وقت نصفه دیده نمی‌شه: تا کامل نرسیده، نسخه‌ی تار و خیلی کوچیکش (blur)
// دیده می‌شه و بعد عکس اصلی آروم روش میاد.
export default function SureImage({ src, blur, loading, fetchPriority, ...rest }) {
  const ref = useRef(null)
  const [ready, setReady] = useState({ src: '', url: '' })
  const [shown, setShown] = useState('')

  useEffect(() => {
    let job
    let url
    let gone = false
    const start = () => {
      job = wholeImage(src, { priority: fetchPriority })
      job.result.then(
        (blob) => { if (!gone) { url = URL.createObjectURL(blob); setReady({ src, url }) } },
        () => { if (!gone) setReady({ src, url: src }) }
      )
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
      if (url) URL.revokeObjectURL(url)
    }
  }, [src, loading, fetchPriority])

  const url = ready.src === src ? ready.url : undefined
  return (
    <>
      {blur && <img className="sure-blur" src={blur} alt="" aria-hidden="true" />}
      <img {...rest} ref={ref} className="sure-image" data-shown={!!url && shown === url} src={url} onLoad={() => setShown(url)} />
    </>
  )
}
