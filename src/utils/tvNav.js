// حرکت با ریموت تلویزیون (جهت‌ها + OK). حرکت پیش‌فرض WebView روی نشان‌های داخل کارت گیر می‌کرد،
// دور انتخاب خطی نزدیک به سیاه می‌کشید و از پنجره‌ی باز به صفحه‌ی زیرش می‌رفت.
import { topLayer } from './layers.js'

const DIRS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }
const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled):not([type=hidden]), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'
const FIRST = '.foy-copy .foy-btn, .sphere-layout-btn-active, .folder-card, .grid > .card, .discover-hub-card'
const TV_UA = /CinefilmArchiveApp|Android TV|GoogleTV|BRAVIA|SMART-TV|SmartTV|Tizen|Web0S|webOS|HbbTV|AFT[A-Z]|CrKey|VIDAA|NetCast/i

export const isTvApp = () => typeof navigator !== 'undefined' && TV_UA.test(navigator.userAgent)

// گالری: حالت چرخاندن کره (بدون دکمه‌ی انتخاب‌شده)
let spin = false
const gallery = () => document.querySelector('.sphere-page')
export function leaveSpin() {
  if (!spin || !gallery()) return false
  spin = false
  document.querySelector('.sphere-layout-btn-active')?.focus()
  return true
}

const gap = (a1, a2, b1, b2) => Math.max(0, b1 - a2, a1 - b2)

// نزدیک‌ترین کادر در یک جهت؛ خروجی شماره‌ی کادر یا -۱
export function pickNext(o, rects, dir) {
  const vertical = dir === 'up' || dir === 'down'
  let best = -1
  let bestScore = Infinity
  rects.forEach((r, i) => {
    const ahead = dir === 'down' ? r.top - o.bottom : dir === 'up' ? o.top - r.bottom : dir === 'right' ? r.left - o.right : o.left - r.right
    // کمی هم‌پوشانی مجازه، ولی مرکزش باید واقعاً جلوتر باشه
    const oc = vertical ? (o.top + o.bottom) / 2 : (o.left + o.right) / 2
    const rc = vertical ? (r.top + r.bottom) / 2 : (r.left + r.right) / 2
    if (ahead < -6 || (dir === 'down' || dir === 'right' ? rc <= oc : rc >= oc)) return
    const side = vertical ? gap(o.left, o.right, r.left, r.right) : gap(o.top, o.bottom, r.top, r.bottom)
    if (!vertical && side > 0) return
    const shift = vertical ? Math.abs((o.left + o.right) / 2 - (r.left + r.right) / 2) : Math.abs((o.top + o.bottom) / 2 - (r.top + r.bottom) / 2)
    const score = Math.max(0, ahead) + side + shift * 0.2
    if (score < bestScore) { bestScore = score; best = i }
  })
  return best
}

const visible = (el) => {
  const r = el.getBoundingClientRect()
  if (r.width < 2 || r.height < 2) return false
  const s = getComputedStyle(el)
  return s.visibility !== 'hidden' && s.pointerEvents !== 'none'
}
const items = (root) =>
  [...root.querySelectorAll(FOCUSABLE)].filter((el) => !el.parentElement?.closest('button, a[href], [role=button]') && visible(el))

const scrollerOf = (el, layer) => {
  for (let p = el; p && p !== document.body; p = p.parentElement) {
    if (p.scrollHeight > p.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(p).overflowY)) return p
  }
  if (layer) return [layer, ...layer.querySelectorAll('*')].find((p) => p.scrollHeight > p.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(p).overflowY)) || null
  return document.scrollingElement
}

const focus = (el) => {
  el.focus({ preventScroll: true })
  el.scrollIntoView({ block: 'center', inline: 'nearest' })
}

export function startTvNav() {
  if (!isTvApp()) return
  // همین اپ روی گوشی هم نصب می‌شه؛ اونجا تا وقتی دکمه‌ی جهت زده نشده چیزی عوض نشه
  let on = false
  let lastOnPage = null
  let idle = 0
  const enable = () => {
    if (on) return
    on = true
    document.documentElement.classList.add('tv')
    setInterval(settle, 400)
  }

  const spinning = () => spin && gallery() && document.activeElement === document.body && !topLayer()

  // بعد از باز یا بسته شدن پنجره یا عوض شدن صفحه، انتخاب گم نشه
  function settle() {
    const layer = topLayer()
    const active = document.activeElement
    const here = active && active !== document.body
    if (here && (!layer || layer.contains(active))) {
      if (!layer) lastOnPage = active
      idle = 0
      return
    }
    if (!gallery()) spin = false
    if (!layer && spin) return
    if (!layer && lastOnPage?.isConnected && visible(lastOnPage)) return focus(lastOnPage)
    const root = layer || document
    const first = layer ? null : [...root.querySelectorAll(FIRST)].find(visible)
    if (first) return focus(first)
    // کارت‌ها شاید هنوز نرسیده باشن؛ کمی صبر، بعد اولین دکمه
    idle += 1
    if (!layer && idle < 6) return
    const all = items(root)
    const target = all.find((el) => !el.matches('.modal-close, .theme-toggle, input, a[target=_blank]')) || all[0]
    if (target) focus(target)
  }

  function move(dir) {
    const layer = topLayer()
    const active = document.activeElement
    const current = active !== document.body && (!layer || layer.contains(active)) ? active : null
    let list = items(layer || document).filter((el) => el !== current)
    // دکمه‌ی بستن بالای پنجره چسبیده؛ «پایین» نباید بعد از اسکرول بپره روش (بالا، راست یا Back هست)
    if (layer && dir === 'down') list = list.filter((el) => !el.matches('.modal-close'))
    if (!current && !layer) list = list.filter((el) => !el.closest('.header'))
    const W = window.innerWidth
    const H = window.innerHeight
    const box = current?.getBoundingClientRect()
    const inView = box && box.bottom > 0 && box.top < H
    // اگه بعد از اسکرول، انتخاب از دید رفته، از لبه‌ی صفحه شروع کن
    const origin = inView ? box : { left: W / 2 - 1, right: W / 2 + 1, top: dir === 'up' ? H : 0, bottom: dir === 'up' ? H : 0 }

    // هدر چسبیده بالای صفحه، بین دو ردیف کارت نپره وسط
    const inHeader = Boolean(current?.closest('.header'))
    const groups = layer ? [list] : [list.filter((el) => Boolean(el.closest('.header')) === inHeader), list.filter((el) => Boolean(el.closest('.header')) !== inHeader)]
    let next = null
    for (const group of groups) {
      const rects = group.map((el) => el.getBoundingClientRect())
      // از هدر به پایین: اولین کارتی که زیر هدر دیده می‌شه
      const i = pickNext(origin, rects, dir)
      if (i >= 0) { next = group[i]; break }
      if (dir === 'left' || dir === 'right') break
    }
    const vertical = dir === 'up' || dir === 'down'
    if (vertical) {
      const box2 = next?.getBoundingClientRect()
      const far = !next || (dir === 'down' ? box2.top > H * 1.4 : box2.bottom < -H * 0.4)
      const fromContent = next && next.closest('.header') && !inHeader
      const scroller = scrollerOf(current || layer, layer)
      const room = scroller && (dir === 'down' ? scroller.scrollTop + scroller.clientHeight < scroller.scrollHeight - 4 : scroller.scrollTop > 4)
      // متن بلند بدون دکمه: اسکرول کن تا خونده بشه، نه اینکه از روش بپره
      if (room && (far || fromContent)) return scroller.scrollBy({ top: (dir === 'down' ? 1 : -1) * H * 0.6 })
    }
    // گالری: پایین‌تر از دکمه‌ها، جهت‌ها کره رو می‌چرخونن، OK پوستر وسط رو باز می‌کنه و Back برمی‌گردونه به دکمه‌ها
    if (!layer && gallery()) {
      const zoom = (el) => Boolean(el?.closest('.sphere-zoom-controls'))
      if ((dir === 'down' && !zoom(current) && (!next || zoom(next))) || (dir === 'left' && zoom(current))) {
        spin = true
        active.blur()
        return
      }
    }
    if (next) return focus(next)
  }

  window.addEventListener('keydown', (e) => {
    const dir = DIRS[e.key]
    if (dir) enable()
    if (!on || e.altKey || e.ctrlKey || e.metaKey) return
    if (spinning()) {
      // خود گالری جهت‌ها رو می‌گیره؛ فقط حرکت پیش‌فرض مرورگر خاموش بشه
      if (dir) e.preventDefault()
      if (e.key === 'Enter') document.elementFromPoint(window.innerWidth / 2, window.innerHeight / 2)?.click()
      return
    }
    if (!dir) return
    // عکس‌های پشت هم: چپ و راست ریموت خودش ورق می‌زنه
    if ((dir === 'left' || dir === 'right') && topLayer()?.matches('.lightbox-gallery')) return
    const el = document.activeElement
    if ((dir === 'left' || dir === 'right') && el?.matches('input:not([type=checkbox]):not([type=radio]), textarea') && el.value) {
      const at = el.selectionStart
      if (at != null && at !== (dir === 'left' ? 0 : el.value.length)) return
    }
    e.preventDefault()
    e.stopPropagation()
    move(dir)
  }, true)

  if (!window.matchMedia('(any-pointer: coarse)').matches) enable()
}
