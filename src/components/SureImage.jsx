import { useEffect, useRef, useState } from 'react'

const STALL_MS = 12000
const TRIES = 2

// عکسی که پشت اینترنت کند نصفه می‌موند یا وسطش قطع می‌شد، دوباره گرفته می‌شه
export default function SureImage({ src, ...rest }) {
  const ref = useRef(null)
  const [attempt, setAttempt] = useState(0)
  const again = () => setAttempt((n) => Math.min(n + 1, TRIES))
  useEffect(() => {
    if (attempt >= TRIES) return
    const timer = setTimeout(() => {
      const img = ref.current
      // عکس lazy که هنوز شروع نشده currentSrc نداره
      if (img && !img.complete && img.currentSrc) again()
    }, STALL_MS)
    return () => clearTimeout(timer)
  }, [src, attempt])
  return <img {...rest} ref={ref} src={attempt ? `${src}?again=${attempt}` : src} onError={() => setTimeout(again, 800)} />
}
