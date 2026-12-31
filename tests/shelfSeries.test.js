import test from 'node:test'
import assert from 'node:assert/strict'
import { belongsOnShelves } from '../src/utils/shelfOrder.js'

test('سریال بلوریِ بی‌جا در قفسه‌ی فیلم‌ها نمی‌آید', () => {
  assert.equal(belongsOnShelves({ mediaType: 'physical', itemType: 'series' }), false)
  assert.equal(belongsOnShelves({ mediaType: 'physical', itemType: 'series', closet: '3' }), true)
  assert.equal(belongsOnShelves({ mediaType: 'physical', itemType: 'movie' }), true)
  assert.equal(belongsOnShelves({ mediaType: 'physical' }), true)
  assert.equal(belongsOnShelves({ mediaType: 'digital', itemType: 'movie' }), false)
})
