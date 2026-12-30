import test from 'node:test'
import assert from 'node:assert/strict'
import { enrichSeriesFromTVMaze, fetchTotalSeasons } from '../server/tvmaze.js'

const show = (id, name, premiered, imdb) => ({ id, name, premiered, externals: { imdb } })
const FLASH_2014 = show(13, 'The Flash', '2014-10-07', 'tt3107288')
const FLASH_1990 = show(14, 'The Flash', '1990-09-20', 'tt0098798')

function mock(t, routes) {
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url) => {
    const path = String(url).replace('https://api.tvmaze.com', '')
    calls.push(path)
    return path in routes ? Response.json(routes[path]) : new Response('null', { status: 404 })
  })
  return calls
}
const found = (...shows) => shows.map((s) => ({ show: s }))

test('سریال با شناسه‌ی IMDb پیدا می‌شود، نه با نتیجه‌ی اول عنوان', async (t) => {
  const calls = mock(t, { '/lookup/shows?imdb=tt0098798': FLASH_1990, '/search/shows?q=The%20Flash': found(FLASH_2014) })
  const out = await enrichSeriesFromTVMaze({ title: 'The Flash', imdbId: 'tt0098798' })
  assert.equal(out.year, 1990)
  assert.equal(out.imdbId, 'tt0098798')
  assert.ok(!calls.some((c) => c.startsWith('/search')))
})

test('شناسه‌ای که TVMaze ندارد با سریال هم‌نام دیگر پر نمی‌شود', async (t) => {
  mock(t, { '/search/shows?q=The%20Flash': found(FLASH_2014) })
  const film = { title: 'The Flash', year: 2014, imdbId: 'tt9999999' }
  assert.deepEqual(await enrichSeriesFromTVMaze(film), film)
})

test('بدون شناسه، سال نسخه‌ی درست را انتخاب می‌کند و بدون تطبیق حدس نمی‌زند', async (t) => {
  mock(t, { '/search/shows?q=The%20Flash': found(FLASH_2014, FLASH_1990) })
  assert.equal((await enrichSeriesFromTVMaze({ title: 'The Flash', year: 1990 })).imdbId, 'tt0098798')
  assert.equal((await enrichSeriesFromTVMaze({ title: 'The Flash' })).imdbId, 'tt3107288')
  assert.equal((await enrichSeriesFromTVMaze({ title: 'The Flash', year: 1975 })).imdbId, undefined)
})

test('سال یک فصل، سریال را رد نمی‌کند و شمارش فصل هم با شناسه است', async (t) => {
  const st = show(5, 'Stranger Things', '2016-07-15', 'tt4574334')
  mock(t, {
    '/search/shows?q=Stranger%20Things': found(st),
    '/lookup/shows?imdb=tt4574334': st,
    '/shows/5/seasons': [{ number: 1 }, { number: 4 }],
  })
  assert.equal((await enrichSeriesFromTVMaze({ title: 'Stranger Things Season 3', year: 2019 })).imdbId, 'tt4574334')
  assert.equal(await fetchTotalSeasons({ title: 'x', imdbId: 'tt4574334' }), 4)
})

test('عنوانی که فقط بخشی از اسم سریال دیگری است پذیرفته نمی‌شود', async (t) => {
  mock(t, { '/search/shows?q=Flash': found(show(9, 'Flash Gordon', '1995-09-21', 'tt0236899')) })
  assert.equal((await enrichSeriesFromTVMaze({ title: 'Flash', year: 1995 })).imdbId, undefined)
})
