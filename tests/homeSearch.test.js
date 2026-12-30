import test from 'node:test'
import assert from 'node:assert/strict'
import { closeTitles, groupCopies } from '../src/utils/homeSearch.js'

const f = (title, year, imdbId, mediaType = 'physical') => ({ id: title + mediaType, title, year, imdbId, mediaType })
const titles = (films) => films.map((x) => x.title)

test('نسخه‌های یک فیلم با عنوان متفاوت یک ردیف می‌شوند', () => {
  const g = groupCopies([f('100 Meters', 2016, 'tt1'), f('100 metros', 2016, 'tt1', 'digital'), f('Alien 3', 1992, 'tt2'), f('Alien³', 1992, 'tt2', 'digital'), f('100 Meters', 2016, null, 'digital')])
  assert.deepEqual(g.map((x) => x.length), [3, 2])
  assert.equal(groupCopies([f('310 to Yuma', 1957, 'tt3'), f('3:10 to Yuma', 1957, 'tt3', 'digital')]).length, 1)
})

test('شماره یا سال متفاوت، حتی با شناسه‌ی یکسان، یکی نمی‌شود', () => {
  assert.equal(groupCopies([f('Alienoid 1', 2022, 'tt1'), f('Alienoid 2', 2022, 'tt1')]).length, 2)
  assert.equal(groupCopies([f('Gloria', 1980, 'tt2'), f('Gloria', 1999, 'tt2')]).length, 2)
})

test('املای غلط، نزدیک‌ترین عنوان را پیدا می‌کند', () => {
  const all = [f('Memento', 2000), f('Mementos', 2003), f('Moment', 1978), f('The Godfather', 1972), f('The Godfather Part II', 1974), f('Heat', 1995), f('Pan\u2019s Labyrinth', 2006)]
  assert.equal(titles(closeTitles(all, 'Momento'))[0], 'Memento')
  assert.deepEqual(titles(closeTitles(all, 'godfahter')), ['The Godfather', 'The Godfather Part II'])
  assert.deepEqual(titles(closeTitles(all, 'pans labirynth')), ['Pan\u2019s Labyrinth'])
  assert.deepEqual(closeTitles(all, 'zzzz'), [])
  assert.deepEqual(closeTitles(all, 'hat'), [])
})
