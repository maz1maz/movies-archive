import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import worker from '../server/worker.js'
import { metadataFetch, withMetadataCache } from '../server/lib/metadataFetch.js'
import { compressFilms, gunzipToText } from '../server/lib/backup.js'
import { filmDelta } from '../server/lib/filmDelta.js'
import { syncArchive } from '../src/utils/readArchive.js'
import { summarizeArchive } from '../src/utils/archiveSummary.js'
import { sessionCookieHeader, getSessionUser, revokeAndUpdate } from '../server/auth.js'

test('شمارنده‌ها رکوردها را بدون شمردن نسخه‌های اضافه تفکیک می‌کنند', () => {
  const make = (n, mediaType, itemType) => Array(n).fill({ mediaType, itemType, copies: 2, poster: 'p' })
  const s = summarizeArchive([...make(7171, 'physical', 'movie'), ...make(5, 'physical', 'series'),
    ...make(10976, 'digital', 'movie'), ...make(667, 'digital', 'series')])
  assert.deepEqual(s.counts, { physical: 7171, physicalSeries: 5, digital: 11643, digitalMovies: 10976, digitalSeries: 667 })
  assert.equal(s.homePosters.length, 18819)
  assert.equal(s.digitalMoviePosters.length, 10976)
})

test('پنجره تغییرات، درخواست کامل را در ویرایش و حذف تکرار نمی‌کند', async () => {
  const previous = { revision: 2, films: [{ id: '1', title: 'old' }, { id: '2', title: 'removed' }] }
  const calls = []
  const result = await syncArchive(previous, new AbortController().signal, async url => {
    calls.push(url)
    return Response.json(calls.length === 1
      ? { revision: 4, changed: [{ id: '1', title: 'New' }], removed: ['2'], more: true }
      : { revision: 5, changed: [{ id: '3', title: 'Add' }], removed: [] })
  })
  assert.deepEqual(calls, ['/api/films/delta?since=2', '/api/films/delta?since=4'])
  assert.deepEqual(result.films.map(f => f.title), ['Add', 'New'])
  const unchanged = await syncArchive(result, new AbortController().signal, async () =>
    Response.json({ revision: 5, changed: [], removed: [] }))
  assert.equal(unchanged.films, result.films)
})

test('دسترسی به تغییرات و مدیریت حساب نیاز به نقش مناسب دارد', async () => {
  const ctx = { waitUntil: () => {} }
  const get = (path, role) => worker.fetch(new Request('https://example.test/api/' + path, {
    headers: role ? { Cookie: 'cf_session=demo' } : {}
  }), { DB: { prepare: () => ({ bind: () => ({ first: async () => ({ id: '1', username: 'demo', role, expiresAt: '2099-01-01' }) }) }) } }, ctx)
  assert.equal((await get('films/delta')).status, 401)
  assert.equal((await get('auth/users', 'viewer')).status, 403)
  assert.equal((await get('auth/users', 'user')).status, 403)
  assert.match(sessionCookieHeader('example'), /HttpOnly; Secure; SameSite=Lax/)
})

test('نشست با زمان انقضای نامعتبر رد می‌شود', async () => {
  let deleted = false
  const db = { prepare: () => ({ bind: () => ({ first: () => ({ expiresAt: 'invalid' }), run: () => { deleted = true } }) }) }
  assert.equal(await getSessionUser(db, new Request('https://example.test', { headers: { Cookie: 'cf_session=test' } })), null)
  assert.equal(deleted, true)
})

test('تغییر حساب، نشست‌های اصلی و نسخهٔ حافظهٔ موقت را باطل می‌کند', async () => {
  const removed = []
  const db = { prepare: sql => ({ bind: id => [sql,id] }), batch: async ops => {
    assert.match(ops[1][0], /DELETE FROM sessions/)
    assert.equal(ops[1][1], 'demo')
    assert.equal(ops.length, 3)
    return [{ results: [{ token: 'a' }, { token: 'b' }] }]
  } }
  await revokeAndUpdate(db, { delete: async key => removed.push(key) }, 'demo', ['update'])
  assert.deepEqual(removed, ['sess:a', 'sess:b'])
})

test('درخواست مشابه متادیتا در هر فراخوانی فقط یک بار فرستاده می‌شود', async t => {
  const stub = t.mock.method(globalThis, 'fetch', async () => Response.json({ ok: true }))
  for (let i = 0; i < 2; i++) await withMetadataCache(async () => {
    const responses = await Promise.all([metadataFetch('https://example.test/1'), metadataFetch('https://example.test/1')])
    for (const response of responses) assert.equal((await response.json()).ok, true)
  })
  assert.equal(stub.mock.calls.length, 2)
})

test('ثبت تغییرات در SQLite و اعتبار بکاپ چندبخشی', async t => {
  if (Number(process.versions.node.split('.')[0]) < 22) return t.skip('SQLite needs Node 22+')
  const { DatabaseSync } = await import('node:sqlite')
  const sql = new DatabaseSync(':memory:')
  t.after(() => sql.close())
  sql.exec("CREATE TABLE films (id TEXT PRIMARY KEY, title TEXT, closet TEXT, row TEXT, shelf TEXT, copies INTEGER); INSERT INTO films VALUES ('one','A',null,null,null,1)")
  const migration = readFileSync('migrations/0015_archive_changes.sql','utf8')
  sql.exec(migration)
  sql.exec(migration)
  const db = { prepare: query => {
    const stmt = sql.prepare(query)
    return { first: () => stmt.get(), bind: (...args) => ({ all: () => ({ results: stmt.all(...args) }) }) }
  } }
  assert.equal((await filmDelta(db, null)).revision, 0)
  sql.exec("UPDATE films SET title='B'; INSERT INTO films(id,title) VALUES ('two','C'),('three','D'); DELETE FROM films WHERE id='three'; UPDATE films SET title='E' WHERE id='one'")
  const page = await filmDelta(db, 0, f => f)
  assert.equal(page.revision, 5)
  assert.deepEqual(page.removed, ['three'])
  assert.deepEqual(page.changed.map(f => f.title), ['C','E'])
  const { compressed } = await compressFilms(db, 1)
  const restored = JSON.parse(await gunzipToText(compressed))
  assert.equal(restored.count, 2)
  assert.deepEqual(restored.films.map(f => f.title), ['E','C'])
  assert.ok(!('_rid' in restored.films[0]))
})

test('پیش‌نمایش عمومی فقط شش فیلم آینده و نام متولدین امروز را می‌خواند', async () => {
  const queries = []
  const DB = { prepare: sql => ({ bind: key => ({ first: () => {
    queries.push(key)
    const data = key === 'born_today' ? [{ name: 'Someone', photo: 'x', age: 50 }] : { movies: Array(12).fill({ title: 'show' }), series: [1] }
    return { fetchedAt: new Date().toISOString(), data: JSON.stringify(data) }
  } }) }) }
  const res = await worker.fetch(new Request('https://example.test/api/cinema-news?preview=1'), { DB, TMDB_API_KEY: 'test' }, { waitUntil: () => {} })
  assert.equal(res.status, 200)
  assert.deepEqual(queries.sort(), ['born_today', 'general_upcoming'])
  assert.deepEqual(await res.json(), { generalUpcoming: { movies: Array(6).fill({ title: 'show' }) }, bornTodayGeneral: [{ name: 'Someone' }] })
})

test('پیش‌نمایش عمومی منتظر فهرست کند متولدین نمی‌ماند', async () => {
  const DB = { prepare: sql => ({ bind: key => ({ first: () =>
    key === 'born_today' ? new Promise(() => {}) : { fetchedAt: new Date().toISOString(), data: JSON.stringify({ movies: [{ title: 'show' }] }) }
  }) }) }
  const started = Date.now()
  const res = await worker.fetch(new Request('https://example.test/api/cinema-news?preview=1'), { DB, TMDB_API_KEY: 'test' }, { waitUntil: () => {} })
  assert.deepEqual((await res.json()).bornTodayGeneral, [])
  assert.ok(Date.now() - started < 4000)
})
