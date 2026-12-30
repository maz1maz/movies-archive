// عکس را کامل می‌گیرد. اگر چند ثانیه هیچ داده‌ای نرسد یا وسطش قطع شود، یک درخواست
// تازه هم کنارش می‌فرستد و هرکدام زودتر کامل شد برنده‌ست. بیشتر از دو درخواست هم‌زمان باز
// نمی‌ماند، و اگر همه‌ی تلاش‌ها گیر کردند خطا می‌دهد (نه انتظار بی‌پایان).
export const isWhole = (bytes, length) => {
  if (!bytes.length || (length && bytes.length < length)) return false
  // فایل webp اندازه‌ی کامل خودش رو تو بایت ۴ تا ۸ نوشته
  const tag = String.fromCharCode(...bytes.subarray(0, 4))
  return tag !== 'RIFF' || new DataView(bytes.buffer, bytes.byteOffset).getUint32(4, true) + 8 <= bytes.length
}

export function wholeImage(src, { priority = 'auto', stallMs = 5000, tries = 5 } = {}) {
  const running = []
  const timers = new Set()
  let over = false
  const end = () => {
    over = true
    running.forEach((c) => c.abort())
    timers.forEach(clearTimeout)
  }
  const result = new Promise((resolve, reject) => {
    let left = tries
    let open = 0
    const start = async () => {
      if (over) return
      if (!left) {
        end()
        return reject(new Error('stalled'))
      }
      const n = tries - left
      left -= 1
      open += 1
      const mine = new AbortController()
      running.push(mine)
      running[running.length - 3]?.abort()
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
        const res = await fetch(n ? `${src}?again=${n}` : src, { priority, signal: mine.signal })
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
        end()
      } catch (e) {
        clearTimeout(timer)
        open -= 1
        if (over) return
        if (left) next()
        else if (!open) {
          end()
          reject(e)
        }
      }
    }
    start()
  })
  return { result, cancel: end }
}
