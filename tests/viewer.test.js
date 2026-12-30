import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import worker from '../server/worker.js'

function site(role) {
  const sql = new DatabaseSync(':memory:')
  sql.exec(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'))
  sql.prepare('INSERT INTO users (id, username, passwordHash, passwordSalt, role, createdAt) VALUES (?,?,?,?,?,?)').run('u1', 'demo', 'x', 'x', role, '2026-01-01')
  sql.prepare('INSERT INTO sessions (token, userId, createdAt, expiresAt) VALUES (?,?,?,?)').run('demo', 'u1', '2026-01-01', '2099-01-01')
  sql.prepare(`INSERT INTO films (id, title, mediaType, itemType, closet, row, shelf, synopsis, borrowedTo, borrowedDate, myNotes, myRating) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run('f1', 'Alien', 'physical', 'movie', '5', '1', '1', 'He said "borrowedTo":"nobody"', 'Secret "Friend"', '2026-01-02', 'secret \\ note', 4)
  const make = (q, args = []) => ({ bind: (...a) => make(q, a), all: async () => ({ results: sql.prepare(q).all(...args) }), first: async () => sql.prepare(q).get(...args) ?? null, run: async () => sql.prepare(q).run(...args) })
  const DB = { prepare: (q) => make(q), batch: async (list) => Promise.all(list.map((x) => x.all())) }
  const call = async (path, init = {}) => {
    const res = await worker.fetch(new Request('https://example.test' + path, { ...init, headers: { Cookie: 'cf_session=demo', ...init.headers } }), { DB }, { waitUntil: () => {} })
    return { status: res.status, text: await res.text(), headers: res.headers }
  }
  return { call, sql }
}

test('حساب فقط تماشا آرشیو را می‌بیند ولی امانت و یادداشت را نه', async () => {
  const { call } = site('viewer')
  for (const path of ['/api/films/chunk?after=0', '/api/films', '/api/shelf/films?closet=5&row=1&shelf=1', '/api/films/f1']) {
    const { status, text, headers } = await call(path)
    assert.equal(status, 200, path)
    assert.doesNotMatch(text, /Secret|secret|2026-01-02/, path)
    const film = [JSON.parse(text)].flat()[0]
    assert.deepEqual([film.title, film.closet, film.borrowedTo, film.myNotes, film.synopsis], ['Alien', '5', null, null, 'He said "borrowedTo":"nobody"'], path)
    assert.equal(headers.get('ETag'), null)
  }
})

test('حساب فقط تماشا هیچ‌چیز را عوض نمی‌کند، حتی امتیاز', async () => {
  const { call, sql } = site('viewer')
  const body = JSON.stringify({ myRating: 1 })
  for (const [method, path] of [['PATCH', '/api/films/f1'], ['DELETE', '/api/films/f1'], ['POST', '/api/films'], ['POST', '/api/import'], ['POST', '/api/shelf/fill'], ['POST', '/api/watchlists'], ['POST', '/api/auth/users'], ['GET', '/api/backups'], ['GET', '/api/export/json'], ['GET', '/api/export/excel'], ['GET', '/api/audit-log']])
    assert.equal((await call(path, { method, body: method === 'GET' ? undefined : body })).status, 403, method + ' ' + path)
  assert.equal(sql.prepare('SELECT myRating FROM films').get().myRating, 4)
})

test('کاربر عادی مثل قبل همه‌چیز را می‌بیند', async () => {
  const { call } = site('user')
  assert.equal(JSON.parse((await call('/api/films/chunk?after=0')).text)[0].borrowedTo, 'Secret "Friend"')
})
