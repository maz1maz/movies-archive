import test from 'node:test'
import assert from 'node:assert/strict'
import { archivePageResponse, browseTotalKey } from '../server/lib/archiveCache.js'
import { createSearchCache } from '../src/utils/searchCache.js'

const url = 'https://example.test/api/films/chunk?after=1'
const rows = [{ id: 1, title: 'فیلم', watched: false }]
test('مرورگر فقط پس از بررسی مجدد می‌تواند از صفحه آرشیو استفاده کند', async () => {
  const first = await archivePageResponse(new Request(url), rows, { Vary: 'Origin' })
  const headers = { 'If-None-Match': first.headers.get('etag') }
  assert.deepEqual(await first.json(), rows)
  assert.match(first.headers.get('cache-control'), /private, no-cache, must-revalidate/)
  assert.match(first.headers.get('vary'), /Origin, Cookie, Authorization/i)
  const next = await archivePageResponse(new Request(url, { headers }), rows)
  assert.equal(next.status, 304)
  assert.equal(next.body, null)
  const weak = { 'If-None-Match': 'W/' + first.headers.get('etag') }
  assert.equal((await archivePageResponse(new Request(url, { headers: weak }), rows)).status, 304)
  const changed = await archivePageResponse(new Request(url, { headers }), [{ ...rows[0], watched: true }])
  assert.equal(changed.status, 200)
  assert.equal((await changed.json())[0].watched, true)
})

test('شمارنده بین صفحه‌های یک بخش مشترک است ولی برای فیلترها استفاده نمی‌شود', () => {
  const key = suffix => browseTotalKey('k', new URLSearchParams('mediaType=physical&itemType=movie&sort=random&limit=48' + suffix), 'title_az', true)
  assert.ok(key(''))
  assert.equal(key(''), key('&offset=48'))
  for (const filter of ['q', 'theme', 'genre', 'drive', 'alpha', 'watched', 'other']) {
    assert.equal(key('&' + filter + '=1'), null)
  }
})

test('جست‌وجو به تفکیک فیلتر، صفحه و زمان نگهداری می‌شود', () => {
  let time = 0
  const cache = createSearchCache(() => time)
  cache.put('q=test&offset=0', rows, 12, cache.generation)
  assert.equal(cache.get('q=test&offset=0').total, 12)
  assert.equal(cache.get('q=test&offset=48'), null)
  assert.equal(cache.get('q=test&offset=0&theme=x'), null)
  time = 15000
  assert.equal(cache.get('q=test&offset=0'), null)
})

test('نتیجه قدیمی بعد از ویرایش وارد کش نمی‌شود و حافظه محدود است', () => {
  const cache = createSearchCache()
  const before = cache.generation
  for (let i = 0; i < 9; i++) cache.put(i, rows, 1, before)
  assert.equal(cache.get(0), null)
  assert.ok(cache.get(1))
  cache.clear()
  cache.put(0, rows, 1, before)
  assert.equal(cache.get(0), null)
  assert.equal(cache.get(1), null)
})
