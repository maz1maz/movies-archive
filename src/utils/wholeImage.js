// عکس را کامل می‌گیرد. اگر چند ثانیه هیچ داده‌ای نرسد یا وسطش قطع شود، یک درخواست
// تازه هم کنارش می‌فرستد و هرکدام زودتر کامل شد برنده‌ست.
export const isWhole = (bytes, length) => {
  if (!bytes.length || (length && bytes.length < length)) return false
  // فایل webp اندازه‌ی کامل خودش رو تو بایت ۴ تا ۸ نوشته
  const tag = String.fromCharCode(...bytes.subarray(0, 4))
  return tag !== 'RIFF' || new DataView(bytes.buffer, bytes.byteOffset).getUint32(4, true) + 8 <= bytes.length
}

export function wholeImage(src, { priority = 'auto', stallMs = 5000, tries = 3 } = {}) {
  const stop = new AbortController()
  const timers = new Set()
  const result = new Promise((resolve, reject) => {
    let left = tries
    let open = 0
    const start = async () => {
      if (!left || stop.signal.aborted) return
      const n = tries - left
      left -= 1
      open += 1
      let spare = true
      const next = () => { if (spare) { spare = false; start() } }
      let timer
      const alive = () => {
        clearTimeout(timer)
        timers.delete(timer)
        timer = setTimeout(next, stallMs)
        timers.add(timer)
      }
      alive()
      try {
        const res = await fetch(n ? `${src}?again=${n}` : src, { priority, signal: stop.signal })
        if (!res.ok) throw new Error(String(res.status))
        const parts = []
        const reader = res.body.getReader()
        for (;;) {
          const { done, value } = await reader.read()
          if (done) break
          parts.push(value)
          alive()
        }
        const type = res.headers.get('content-type') || ''
        const blob = new Blob(parts, { type })
        const packed = res.headers.get('content-encoding')
        const bytes = new Uint8Array(await blob.arrayBuffer())
        if (!type.startsWith('image/') || !isWhole(bytes, packed ? 0 : Number(res.headers.get('content-length')))) throw new Error('cut')
        resolve(blob)
        stop.abort()
        timers.forEach(clearTimeout)
      } catch (e) {
        clearTimeout(timer)
        open -= 1
        next()
        if (!open) reject(e)
      }
    }
    start()
  })
  return { result, cancel: () => { stop.abort(); timers.forEach(clearTimeout) } }
}
