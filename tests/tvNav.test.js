import test from 'node:test'
import assert from 'node:assert/strict'
import { pickNext } from '../src/utils/tvNav.js'

const box = (left, top, w = 100, h = 150) => ({ left, top, right: left + w, bottom: top + h })
// دو ردیف سه‌تایی + ردیف آخر ناقص
const grid = [box(0, 0), box(120, 0), box(240, 0), box(0, 170), box(120, 170), box(240, 170), box(0, 340)]

test('arrows move to the neighbouring card', () => {
  assert.equal(pickNext(grid[1], grid, 'right'), 2)
  assert.equal(pickNext(grid[1], grid, 'left'), 0)
  assert.equal(pickNext(grid[1], grid, 'down'), 4)
  assert.equal(pickNext(grid[4], grid, 'up'), 1)
})
test('down reaches a short last row, sideways never changes row', () => {
  assert.equal(pickNext(grid[5], grid, 'down'), 6)
  assert.equal(pickNext(grid[2], grid, 'right'), -1)
  assert.equal(pickNext(grid[6], grid, 'down'), -1)
})
