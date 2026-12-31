import test from 'node:test'
import assert from 'node:assert/strict'
import { copyFinder, countLabel, isOwned, personRecords, titleIndex, uniqueFilms } from '../src/utils/personFilms.js'

const film = (id, title, year, more = {}) => ({ id, title, year, cast: ['A', 'B', 'C'], mediaType: 'physical', ...more })
const films = [
  film(1, "'71", 2014, { cast: ['Jack', { name: 'Sam Reid' }] }),
  film(2, 'The Railway Man', 2013, { imdbId: 'tt1' }),
  film(3, 'The Railway Man', 2013, { imdbId: 'tt1', mediaType: 'digital' }),
  film(4, 'Waiting for the Barbarians', 2019),
  film(5, 'Belle', 2013),
  film(6, 'Belle', 2014),
  film(7, 'Belle', 1973),
  film(8, 'Making Of', 2014, { runtime: 20 }),
]
const credits = [['71', 2014], ['The Railway Man', 2013], ['Waiting for the Barbarians', 2020], ['Belle', 2013], ['Making Of', 2014], ['Not Mine', 2015], ['Belle', null]].map(([t, y]) => ({ t, o: null, y }))
const ids = (name, c) => uniqueFilms(personRecords(films, name, c)).map((f) => f.id)

test('فیلم‌هایی که بازیگر در آن‌ها ذخیره نشده هم می‌آیند', () => {
  assert.deepEqual(ids('Sam Reid', credits), [1, 3, 4, 5])
  assert.deepEqual(ids('Sam Reid', null), [1])
})

test('فیلم‌شناسی یک هم‌نام قاطی نمی‌شود', () => {
  assert.deepEqual(ids('Sam Reid', [{ t: 'Belle', o: null, y: 2013 }]), [1])
})

test('سریال با قسمت کوتاه حذف نمی‌شود و جدا شمرده می‌شود', () => {
  const list = [film(1, 'Movie', 2000, { cast: ['Z'] }), film(2, 'Sitcom', 2001, { cast: ['Z'], runtime: 22, itemType: 'series' })]
  const found = personRecords(list, 'Z', null)
  assert.equal(found.length, 2)
  assert.equal(countLabel(found), '1 film · 1 series')
})

test('کارت جای نسخه‌ی بلوری را پیدا می‌کند حتی وقتی نماینده دیجیتال است', () => {
  const list = [
    film(1, 'Birth', 2004, { mediaType: 'digital' }),
    film(2, 'Birth', 2004),
    film(3, 'Birth', 2004, { closet: '6' }),
    film(4, 'Only Digital', 2005, { mediaType: 'digital' }),
  ]
  const copies = copyFinder(list)
  assert.equal(copies(list[0]).physical.id, 3)
  assert.deepEqual(copies(list[0]).digital.map((f) => f.id), [1])
  assert.equal(copies(list[3]).physical, null)
})

test('فیلمی که در آرشیو هست با املای دیگر هم «ندارید» حساب نمی‌شود', () => {
  const index = titleIndex([film(20, 'Tár', 2022, { originalTitle: 'Tar' }), film(21, 'La Vérité', 1960, { originalTitle: 'The Truth' }), film(22, 'Evil', 2003)])
  assert.ok(isOwned(index, ['TÁR'], 2022))
  assert.ok(isOwned(index, ['The Truth'], 1961))
  assert.ok(!isOwned(index, ['Evil'], 2010))
  assert.ok(!isOwned(index, ['Little Children', null], 2006))
})
