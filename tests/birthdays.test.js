import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fetchTodaysBirthdays, findPeopleInCollection } from '../server/lib/tmdbFeeds.js'

async function setup(t) {
  const { DatabaseSync } = await import('node:sqlite')
  const sql = new DatabaseSync(':memory:')
  t.after(() => sql.close())
  const schema = readFileSync('schema.sql', 'utf8')
  for (const name of ['people_photos', 'cinema_news_cache']) {
    const start = schema.indexOf('CREATE TABLE IF NOT EXISTS ' + name + ' (')
    sql.exec(schema.slice(start, schema.indexOf('\n);', start) + 3))
  }
  sql.exec('CREATE TABLE films (id TEXT, title TEXT, director TEXT, "cast" TEXT)')
  const add = sql.prepare('INSERT INTO films VALUES (?,?,?,?)')
  add.run('1', 'Heat', 'Michael Mann', JSON.stringify([{ name: 'Al Pacino' }, { name: 'Val Kilmer' }]))
  add.run('2', 'Serpico', 'Sidney Lumet', JSON.stringify(['Al Pacino']))
  add.run('3', 'Fargo', 'Joel Coen, Ethan Coen', null)
  add.run('4', 'Empty', null, null)
  const db = {
    scans: 0,
    prepare(query) {
      if (/FROM films/.test(query)) db.scans++
      const stmt = sql.prepare(query)
      const wrap = (...args) => ({
        bind: wrap, first: () => stmt.get(...args), all: () => ({ results: stmt.all(...args) }),
        run: () => ({ meta: stmt.run(...args) }),
      })
      return wrap()
    },
  }
  return { sql, db }
}

test('تولدها با یک اسکن پیدا و بعد از کش خوانده می‌شوند', async (t) => {
  const { sql, db } = await setup(t)
  const birth = `1940-${new Date().toISOString().slice(5, 10)}`
  for (const n of ['al pacino', 'ethan coen', 'nobody here']) {
    sql.prepare('INSERT INTO people_photos (name, photo, birthDate) VALUES (?,?,?)').run(n, 'p.jpg', birth)
  }
  const first = await fetchTodaysBirthdays(db)
  assert.deepEqual(first.map((p) => [p.name, p.films]).sort(), [['Al Pacino', ['Heat', 'Serpico']], ['Ethan Coen', ['Fargo']]])
  assert.equal(db.scans, 1)
  assert.deepEqual(await fetchTodaysBirthdays(db), first)
  assert.equal(db.scans, 1)
})

test('فقط اسم تازه دوباره جست‌وجو می‌شود و کش روز قبل کنار می‌رود', async (t) => {
  const { sql, db } = await setup(t)
  await findPeopleInCollection(db, ['Al Pacino', "O'Nobody"])
  const both = await findPeopleInCollection(db, ['AL PACINO', 'Val Kilmer'])
  assert.equal(db.scans, 2)
  assert.deepEqual(both['val kilmer'], { name: 'Val Kilmer', films: ['Heat'] })
  sql.exec(`UPDATE cinema_news_cache SET data = '{"day":"2000-01-01","people":{"al pacino":null}}'`)
  assert.equal((await findPeopleInCollection(db, ['al pacino']))['al pacino'].name, 'Al Pacino')
  assert.equal(db.scans, 3)
})

test('تعداد زیاد اسم دسته‌دسته جست‌وجو می‌شود', async (t) => {
  const { db } = await setup(t)
  const names = Array.from({ length: 60 }, (_, i) => `person ${i}`)
  const res = await findPeopleInCollection(db, [...names, 'Michael Mann'])
  assert.equal(db.scans, 3)
  assert.deepEqual(res['michael mann'].films, ['Heat'])
})
