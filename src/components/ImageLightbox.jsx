import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { IconChevronRight, IconClose } from './icons.jsx'

const MIN_SCALE = 1
const MAX_SCALE = 4
const DEFAULT_SCALE = 2

// نمایش یه عکس (پوستر فیلم یا عکس بازیگر) به‌صورت بزرگ و وسط صفحه.
// با images چند عکس پشت هم ورق می‌خوره: فلش صفحه، کلید چپ/راست یا کشیدن انگشت.
// چرخوندن دکمه‌ی موس روی عکس زوم می‌کنه، کلیک روی پس‌زمینه یا Escape می‌بندتش.
export default function ImageLightbox({ src, alt, onClose, grayscale = false, defaultScale = DEFAULT_SCALE, images = null, onChange }) {
  const [scale, setScale] = useState(defaultScale)
  const index = images ? images.indexOf(src) : -1
  const many = index >= 0 && images.length > 1
  const step = (by) => onChange(images[(index + by + images.length) % images.length])
  const stepRef = useRef(null)
  stepRef.current = many ? step : null
  const touch = useRef(null)

  useEffect(() => {
    const onKey = (e) => {
      if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && stepRef.current) {
        e.preventDefault()
        e.stopPropagation()
        stepRef.current(e.key === 'ArrowRight' ? 1 : -1)
        return
      }
      if (e.key !== 'Escape') return
      e.stopPropagation()
      onClose()
    }
    // با فاز capture ثبت می‌شه تا قبل از هر keydown-listener دیگه‌ای
    // (مثلاً مودال زیرینِ فیلم/بازیگر) اجرا بشه و جلوی بسته‌شدن هردوشون
    // با یه Escape رو بگیره.
    window.addEventListener('keydown', onKey, true)
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey, true)
      document.body.style.overflow = ''
    }
  }, [onClose])

  // با هر عکس تازه (یا فیلم/بازیگر جدید)، زوم از اول شروع بشه
  useEffect(() => {
    setScale(defaultScale)
  }, [src, defaultScale])

  // عکس‌های کناری از قبل بیان تا ورق زدن معطلی نداشته باشه
  useEffect(() => {
    if (!many) return
    for (const by of [1, -1]) new Image().src = images[(index + by + images.length) % images.length]
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, many])

  if (!src) return null

  // کشیدن انگشت؛ دو انگشت (زوم) یا حرکت عمودی حساب نمی‌شه
  const onTouchStart = (e) => {
    touch.current = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null
  }
  const onTouchEnd = (e) => {
    const from = touch.current
    touch.current = null
    if (!from || !many || e.touches.length) return
    const dx = e.changedTouches[0].clientX - from.x
    const dy = e.changedTouches[0].clientY - from.y
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1)
  }
  const go = (by) => (e) => {
    e.stopPropagation()
    step(by)
  }

  const handleWheel = (e) => {
    e.preventDefault()
    setScale((prev) => {
      const next = prev - e.deltaY * 0.0015
      return Math.min(MAX_SCALE, Math.max(MIN_SCALE, next))
    })
  }

  return createPortal(
    <div
      className={many ? 'lightbox-overlay lightbox-gallery' : 'lightbox-overlay'}
      onClick={onClose}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      <button className="lightbox-close" onClick={onClose} aria-label="Close">
        <IconClose width={16} height={16} />
      </button>
      <img
        key={many ? src : undefined}
        src={src}
        alt={alt || ''}
        className={grayscale ? 'lightbox-img lightbox-img-gray' : 'lightbox-img'}
        style={{ transform: `scale(${scale})`, cursor: scale > 1 ? 'zoom-out' : 'zoom-in' }}
        onClick={(e) => {
          e.stopPropagation()
          setScale((prev) => (prev > 1 ? 1 : 2))
        }}
        onWheel={handleWheel}
        draggable={false}
      />
      {many && (
        <>
          <button type="button" className="lightbox-nav lightbox-prev" onClick={go(-1)} aria-label="Previous image">
            <IconChevronRight width={22} height={22} />
          </button>
          <button type="button" className="lightbox-nav lightbox-next" onClick={go(1)} aria-label="Next image">
            <IconChevronRight width={22} height={22} />
          </button>
          <span className="lightbox-count" aria-live="polite">{index + 1} / {images.length}</span>
        </>
      )}
    </div>,
    document.body
  )
}
