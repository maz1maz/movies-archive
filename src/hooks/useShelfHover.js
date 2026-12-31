import { useEffect, useRef } from 'react'
import { topLayer } from '../utils/layers.js'

// باز/بسته کردن جلدهای قفسه مستقیم با کلاس DOM (is-open روی جلد، has-open روی
// ردیف) — بدون state ری‌اکت. قبلاً هر هاور یه setState بود که کل صفحه (با
// لیست ۷هزارتایی موجودی) رو دوباره رندر می‌کرد و باز شدن جلدها لگ داشت.

// بعد از حرکت با کلید، تا وقتی موس واقعاً تکون نخورده هاور نادیده گرفته می‌شه؛
// وگرنه جابه‌جا شدن جلدها زیر نشانگرِ ساکن، انتخاب رو برمی‌گردوند.
let byKey = false

const numberOf = (row, el) => row.parentElement?.querySelector('.shelf-slot-numbers')?.children[[...row.children].indexOf(el)]

// یک جلد از ردیف باز می‌شه و شماره‌ی زیرش هم‌عرضش؛ el خالی یعنی همه بسته
function openIn(row, el) {
  row.querySelectorAll('.bluray-case.is-open').forEach((x) => {
    if (x !== el) x.classList.remove('is-open')
  })
  row.parentElement?.querySelectorAll('.shelf-slot-numbers .is-open').forEach((x) => x.classList.remove('is-open'))
  if (el) {
    el.classList.add('is-open')
    numberOf(row, el)?.classList.add('is-open')
  }
  row.classList.toggle('has-open', Boolean(el))
}

// کلیک روی شماره: همون جلد باز می‌شه و بقیه‌ی قفسه‌ها بسته، تا کلید چپ/راست بدونه از کجا بره
export function openSlot(row, el) {
  document.querySelectorAll('.bluray-shelf:not(.shelf-focus-track) .bluray-shelf-row.has-open').forEach((x) => x !== row && openIn(x, null))
  openIn(row, el)
}

// کلید چپ و راست بین جلدها، Enter برای باز کردن صفحه‌ی فیلم. stepFocus وقتی یک فیلم
// وسط قفسه باز شده (از لینک قفسه) انتخاب رو جابه‌جا می‌کنه.
export function useShelfKeys(stepFocus) {
  const step = useRef(null)
  step.current = stepFocus
  useEffect(() => {
    const onMove = (e) => { if (e.movementX || e.movementY) byKey = false }
    const onKey = (e) => {
      const by = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
      if ((!by && e.key !== 'Enter') || e.altKey || e.ctrlKey || e.metaKey) return
      if (e.target.closest?.('input, select, textarea') || !topLayer()?.matches('.shelves-overlay')) return
      const target = document.querySelector('.shelf-focus-target')
      const open = target || document.querySelector('.shelf-browser .bluray-shelf-row.has-open .bluray-case.is-open')
      if (!open) return
      if (!by) {
        if (!e.target.closest?.('button, a')) open.querySelector('.case-panel-open')?.click()
        return
      }
      e.preventDefault()
      if (target) return step.current?.(by)
      const all = [...document.querySelectorAll('.shelf-browser .bluray-case[data-film-id]')]
      const next = all[all.indexOf(open) + by]
      if (!next) return
      byKey = true
      openSlot(next.parentElement, next)
      next.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('mousemove', onMove)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('mousemove', onMove)
    }
  }, [])
}

// - ورود موس به یه جلد: همون باز می‌شه، بقیه‌ی ردیف بسته
// - خروج از کل ردیف: همه بسته
// - کلیک روی جلدِ بازشده: صفحه‌ی فیلم باز می‌شه (onOpen(filmId))؛ دیگه جلد رو
//   «بیرون نگه نمی‌داره»، چون با خروج موس بیرون موندنش گیج‌کننده بود.
export function useShelfHover(onOpen) {
  const caseOf = (e) => {
    const el = e.target.closest('.bluray-case')
    return el && !el.classList.contains('bluray-case-ghost') ? el : null
  }

  return {
    onMouseOver: (e) => {
      if (byKey) return
      const el = caseOf(e)
      if (el && !el.classList.contains('is-open')) openSlot(e.currentTarget, el)
    },
    onMouseLeave: (e) => { if (!byKey) openIn(e.currentTarget, null) },
    onClick: (e) => {
      // دکمه‌ی «Open case» خودش صفحه‌ی فیلم رو باز می‌کنه
      if (e.target.closest('.case-panel-open')) return
      const el = caseOf(e)
      if (!el) return
      // لمسی (بدون هاور): کلیک اول فقط جلد رو باز می‌کنه
      if (!el.classList.contains('is-open')) {
        openIn(e.currentTarget, el)
        return
      }
      if (el.dataset.filmId && onOpen) onOpen(el.dataset.filmId)
    },
  }
}
