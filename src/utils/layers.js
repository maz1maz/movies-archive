import { leaveSpin } from './tvNav.js'

// لایه‌ی بازِ رویی (پنجره، منو، فهرست کشویی). دکمه‌ی Back و کنترل تلویزیون هر دو از همین استفاده می‌کنن.
const LAYERS = 'dialog[open], .modal-overlay, .lightbox-overlay, .filter-menu-pop, .header-menu-panel.open, .az-popover.open, .controls-filters.open'

const shown = (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden'

export function topLayer() {
  const open = [...document.querySelectorAll(LAYERS)].filter(shown)
  if (!open.length) return null
  const z = (el) => Number(getComputedStyle(el).zIndex) || 0
  // منوی داخل یک پنجره همیشه روی همون پنجره‌ست
  return open.reduce((a, b) => (a.contains(b) || (!b.contains(a) && z(b) >= z(a)) ? b : a))
}

// اگه چیزی برای بستن بود true
export function closeTopLayer() {
  const layer = topLayer()
  if (layer?.matches('dialog')) {
    layer.close()
    return true
  }
  if (layer) {
    const closer = layer.matches('.header-menu-panel, .az-popover')
      ? document.querySelector('.menu-backdrop')
      : layer.matches('.controls-filters')
        ? document.querySelector('.filters-toggle')
        : layer.querySelector('.modal-close')
    if (closer) closer.click()
    else document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    return true
  }
  if (leaveSpin()) return true
  // صفحه‌ی داخلیِ یک بخش (مثلاً Overview در Insights): اول به فهرست همون بخش
  const inner = document.querySelector('[data-inner-back]')
  if (inner) inner.click()
  return Boolean(inner)
}
