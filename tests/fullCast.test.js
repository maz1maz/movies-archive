import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { backfillFullCast, mergeCast, parseListRow } from '../server/lib/filmsDb.js'
import worker from '../server/worker.js'

const nodeMajor = Number(process.versions.node.split('.')[0])

async function setup(t) {
  const { DatabaseSync } = await import('node:sqlite')
  const sql = new DatabaseSync(':memory:')
  t.after(() => sql.close())
  const schema = readFileSync('schema.sql', 'utf8')
  const start = schema.indexOf('CREATE TABLE IF NOT EXISTS films (')
  sql.exec(schema.slice(start, schema.indexOf('\n);', start) + 3))
  sql.exec('CREATE TABLE cinema_news_cache (key TEXT PRIMARY KEY, data TEXT, fetchedAt TEXT)')
  const add = sql.prepare('INSERT INTO films(id,title,year,imdbId,itemType,"cast") VALUES(?,?,1989,?,\'movie\',?)')
  add.run('a', 'Empty', 'tt1', null)
  add.run('b', 'Three', 'tt2', '["A","B","C"]')
  add.run('c', 'Full', 'tt3', '[{"name":"X","photo":"p"}]')
  const prepare = (q) => {
    const make = (args) => ({ bind: (...a) => make(a), all: async () => ({ results: sql.prepare(q).all(...args) }), first: async () => sql.prepare(q).get(...args) ?? null, run: async () => sql.prepare(q).run(...args) })
    return make([])
  }
  t.mock.method(globalThis, 'fetch', async (url) => {
    const body = String(url).includes('/find/') ? { movie_results: [{ id: 7 }] } : { cast: Array.from({ length: 14 }, (_, i) => ({ name: 'Actor ' + i, character: 'C' + i, profile_path: '/x.jpg' })) }
    return new Response(JSON.stringify(body), { status: 200 })
  })
  const cast = (id) => JSON.parse(sql.prepare('SELECT "cast" AS c FROM films WHERE id=?').get(id).c)
  return { DB: { prepare }, cast }
}

test('کار پشت‌صحنه فقط فیلم‌های بی‌بازیگر را پر می‌کند', { skip: nodeMajor < 22 }, async (t) => {
  const { DB, cast } = await setup(t)
  const r = await backfillFullCast(DB, { TMDB_API_KEY: 'k' })
  assert.equal(r.tried, 1)
  assert.equal(r.filled, 1)
  assert.equal(cast('a').length, 12)
  assert.deepEqual(cast('b'), ['A', 'B', 'C'])
})

test('full-cast فیلم بازشده را کامل می‌کند و فهرست ذخیره‌شده را دوباره می‌دهد', { skip: nodeMajor < 22 }, async (t) => {
  const { DB } = await setup(t)
  const { fetchFullCast } = await import('../server/lib/filmsDb.js')
  const env = { TMDB_API_KEY: 'k' }
  const got = await fetchFullCast(DB, env, { id: 'b', title: 'Three', year: 1989, imdbId: 'tt2', itemType: 'movie', cast: ['A', 'B', 'C'] })
  assert.equal(got.length, 12)
  assert.equal((await fetchFullCast(DB, env, { id: 'b', cast: got })).length, 12)
  assert.equal(await fetchFullCast(DB, env, { id: 'z', title: 'Hand typed', cast: ['A', 'B', 'C', 'D'] }), null)
  // مسیر واقعی: همین SELECT بدون گیومه‌ی cast خطا می‌داد
  const src = readFileSync('server/worker.js', 'utf8')
  assert.doesNotMatch(src, /SELECT [^'`]*[ ,]cast FROM films/)
  assert.ok(worker.fetch)
})

test('فهرست فقط اسم‌ها را می‌فرستد و ویرایش، عکس بازیگرها را پاک نمی‌کند', () => {
  const stored = [{ name: 'Harrison Ford', photo: 'p' }, { name: 'Sean Connery', photo: 'q' }]
  assert.deepEqual(parseListRow({ id: 1, cast: JSON.stringify(stored) }).cast, ['Harrison Ford', 'Sean Connery'])
  assert.deepEqual(mergeCast(['harrison ford', 'New Person'], stored), [stored[0], 'New Person'])
  assert.deepEqual(mergeCast(['A'], null), ['A'])
})
