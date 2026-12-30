import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import worker from '../server/worker.js'

async function setup(t) {
  const { DatabaseSync } = await import('node:sqlite')
  const sql = new DatabaseSync(':memory:')
  t.after(() => sql.close())
  const schema = readFileSync('schema.sql', 'utf8')
  const start = schema.indexOf('CREATE TABLE IF NOT EXISTS films (')
  sql.exec(schema.slice(start, schema.indexOf('\n);', start) + 3))
  sql.exec("CREATE VIRTUAL TABLE films_fts USING fts5(title, originalTitle, director, producer, \"cast\", content='films', content_rowid='rowid', tokenize='trigram')")
  const add = sql.prepare(`INSERT INTO films(id,title,year,imdbId,mediaType,itemType,closet,shelf,row,driveNumber,myNotes,borrowedTo,genre,rating)
    VALUES(?,?,?,?,?,'movie','77','88','99','Drive 55','secret-note','secret-person','["Drama"]',?)`)
  add.run('secret-id-1', 'Memento', 2000, 'tt1', 'physical', 8.4)
  sql.exec(`UPDATE films SET "cast"='[{"name":"Guy Pearce","photo":"secret-photo"}]', wikidata='{"subjects":["memory"],"faTitle":"یادگاری","faWiki":"secret-link"}', seasonDrives='secret-drive', personalReview='secret-review', myRating=5`)
  add.run('secret-id-2', 'Memento (Nolan)', 2000, 'tt1', 'digital', 8.4)
  for (let i = 0; i < 12; i++) add.run('secret-id-a' + i, 'Alien Story ' + 'x'.repeat(i + 1), 1980 + i, null, 'physical', 9)
  add.run('secret-id-c', 'Cosmos: A Spacetime Odyssey', 2014, 'tt3', 'digital', 8)
  add.run('secret-id-b', 'Alien', 1979, 'tt2', 'physical', 8)
  sql.exec("INSERT INTO films_fts(films_fts) VALUES('rebuild')")
  const DB = {
    prepare(q) {
      const make = (args) => ({ bind: (...a) => make(a), all: async () => ({ results: sql.prepare(q).all(...args) }), first: async () => sql.prepare(q).get(...args) ?? null, run: async () => sql.prepare(q).run(...args) })
      return make([])
    },
  }
  return async (path, init) => {
    const r = await worker.fetch(new Request('https://x.test' + path, init), { DB }, { waitUntil() {} })
    return { status: r.status, text: await r.text() }
  }
}

test('مهمان کارت عمومی را می‌بیند ولی جای فیلم و اطلاعات شخصی نشت نمی‌کند', async (t) => {
  const get = await setup(t)
  const r = await get('/api/public/search?q=memento')
  assert.equal(r.status, 200)
  const { films, suggested } = JSON.parse(r.text)
  assert.equal(suggested, false)
  assert.equal(films.length, 1)
  assert.deepEqual(Object.keys(films[0]).sort(), ['cast', 'companies', 'country', 'director', 'faTitle', 'formats', 'genre', 'itemType', 'language', 'metascore', 'originalTitle', 'poster', 'rating', 'releaseDate', 'rottenTomatoes', 'runtime', 'synopsis', 'tagline', 'themes', 'title', 'year'])
  assert.deepEqual([films[0].cast, films[0].themes, films[0].faTitle], [['Guy Pearce'], ['memory'], 'یادگاری'])
  assert.deepEqual(films[0].formats, ['Blu-ray', 'Digital'])
  assert.doesNotMatch(r.text, /secret|77|88|99|55/)
})

test('عنوان دقیق اول است، نتیجه‌ها محدودند و املای غلط پیشنهاد می‌گیرد', async (t) => {
  const get = await setup(t)
  const alien = JSON.parse((await get('/api/public/search?q=alien')).text).films
  assert.equal(alien.length, 6)
  assert.equal(alien[0].title, 'Alien')
  for (const q of ['cosmos%20a%20space', 'odyssey%20cosmos']) {
    const hit = JSON.parse((await get('/api/public/search?q=' + q)).text)
    assert.deepEqual([hit.films.map((f) => f.title), hit.suggested], [['Cosmos: A Spacetime Odyssey'], false], q)
  }
  const typo = JSON.parse((await get('/api/public/search?q=Momento')).text)
  assert.equal(typo.suggested, true)
  assert.equal(typo.films[0].title, 'Memento')
  for (const q of ['', 'me', '%22%22%22', '*%20OR%20title', '%D9%81%DB%8C%D9%84%D9%85']) assert.equal((await get('/api/public/search?q=' + q)).status, 200, q)
})

test('فقط خواندن: بقیه‌ی مسیرها و هر نوشتن برای مهمان بسته می‌ماند', async (t) => {
  const get = await setup(t)
  assert.equal((await get('/api/films?q=memento')).status, 401)
  assert.equal((await get('/api/shelf/films?closet=77&row=99&shelf=88')).status, 401)
  assert.equal((await get('/api/films/secret-id-1', { method: 'DELETE' })).status, 401)
  assert.equal((await get('/api/films/secret-id-1', { method: 'PATCH', body: '{}' })).status, 401)
  assert.notEqual((await get('/api/public/search?q=memento', { method: 'POST', body: '{}' })).status, 200)
})
