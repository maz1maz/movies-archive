import test from 'node:test'
import assert from 'node:assert/strict'
import { shelfWindow } from '../src/utils/shelfWindow.js'

const shelf = Array.from({ length: 30 }, (_, i) => ({ f: { id: i + 1 } }))
const slots = (cases, id) => [...shelfWindow(cases, id).open].map(i => i + 1).sort((a, b) => a - b)

test('فیلم جایگاه ۱۶ با دو همسایه در هر طرف باز می‌شود', () => {
  assert.deepEqual(slots(shelf, '16'), [14, 15, 16, 17, 18])
  assert.equal(shelfWindow(shelf, 16).center, 15)
})

test('در ابتدا و انتهای بخش همسایه ساختگی نداریم', () => {
  assert.deepEqual(slots(shelf, 1), [1, 2, 3])
  assert.deepEqual(slots(shelf, 30), [28, 29, 30])
  assert.equal(shelfWindow(shelf, null), null)
  assert.equal(shelfWindow([], 16), null)
})

test('نسخه‌های اضافی شماره‌ها را حفظ می‌کنند اما جای عنوان همسایه را نمی‌گیرند', () => {
  const cases = [1, 2, 2, 3, 3, 4, 5].map(id => ({ f: { id } }))
  assert.deepEqual(slots(cases, 3), [1, 3, 4, 6, 7])
})
