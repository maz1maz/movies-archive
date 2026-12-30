import { test } from 'node:test'
import assert from 'node:assert/strict'
import { findDuplicates } from '../server/lib/duplicates.js'

const f = (title, year, imdbId, extra = {}) => ({ id: `${title}${year}${extra.mediaType || ''}${extra.shelf || ''}`, title, year, imdbId, mediaType: 'physical', itemType: 'movie', closet: '1', row: '1', shelf: '1', ...extra })

test('تکراری دواسمی با لینک IMDb پیدا می‌شود و نسخه‌ی دیجیتال جداست', () => {
  const g = findDuplicates([f('La Bete Humaine', 1938, 'tt1'), f('The Human Beast', 1938, 'tt1'), f('The Human Beast', 1938, 'tt1', { mediaType: 'digital' })])
  assert.equal(g.length, 1)
  assert.deepEqual(g[0].map((x) => [x.title, x.matchReason, x.samePlace]), [['La Bete Humaine', 'imdb', true], ['The Human Beast', 'imdb', true]])
})

test('عنوان+سال یکسان بدون لینک هم مثل قبل پیدا می‌شود و گروه‌ها به هم وصل می‌شوند', () => {
  const g = findDuplicates([f('The Truth', 2019, null), f('Truth', 2019, 'tt2'), f('La vérité', 2019, 'tt2', { shelf: '3' }), f('Heat', 1995, 'tt3')])
  assert.equal(g.length, 1)
  assert.equal(g[0].length, 3)
  assert.equal(g[0][0].samePlace, false)
})

test('سال یا شماره‌ی متفاوت با لینک یکسان، مشکوک علامت می‌خورد و آخر می‌آید', () => {
  const g = findDuplicates([f('Alienoid 1', 2022, 'tt4'), f('Alienoid 2', 2022, 'tt4'), f('Zulu', 1964, 'tt5'), f('Zulu', 1964, 'tt5', { shelf: '2' })])
  assert.deepEqual(g.map((x) => [x[0].title, x[0].matchReason]), [['Zulu', 'title'], ['Alienoid 1', 'check']])
})
