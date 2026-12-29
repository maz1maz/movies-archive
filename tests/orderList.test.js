import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import worker from '../server/worker.js'

// دیتابیس درون‌حافظه با همان schema.sql واقعی
async function setup(t) {
  const { DatabaseSync } = await import('node:sqlite')
  const sql = new DatabaseSync(':memory:')
  t.after(() => sql.close())
  const schema = readFileSync('schema.sql', 'utf8')
  for (const name of ['order_list', 'users', 'sessions']) {
    const start = schema.indexOf('CREATE TABLE IF NOT EXISTS ' + name + ' (')
    sql.exec(schema.slice(start, schema.indexOf('\n);', start) + 3))
  }
  const far = '2099-01-01T00:00:00.000Z'
  sql.exec(`INSERT INTO users(id,username,passwordHash,passwordSalt,role) VALUES
    ('a','admin','x','x','admin'),('u1','one','x','x','user'),('u2','two','x','x','user'),('v','view','x','x','viewer');
    INSERT INTO sessions(token,userId,createdAt,expiresAt) VALUES
    ('ta','a','now','${far}'),('t1','u1','now','${far}'),('t2','u2','now','${far}'),('tv','v','now','${far}');
    INSERT INTO order_list(id,title,userId) VALUES ('old','Legacy film',NULL)`)
  const db = {
    prepare(query) {
      const stmt = sql.prepare(query)
      const wrap = (...args) => ({
        bind: wrap, first: () => stmt.get(...args), all: () => ({ results: stmt.all(...args) }),
        run: () => ({ meta: stmt.run(...args) }),
      })
      return wrap()
    },
  }
  const call = async (token, method, path, body) => {
    const headers = { 'Content-Type': 'application/json', ...(token ? { Cookie: 'cf_session=' + token } : {}) }
    const res = await worker.fetch(new Request('https://example.test' + path, { method, headers, body: body ? JSON.stringify(body) : undefined }), { DB: db }, { waitUntil() {} })
    return { status: res.status, body: await res.json().catch(() => null) }
  }
  return { call, sql }
}

test('هر کاربر فقط فهرست سفارش خودش را می‌بیند و می‌سازد', async t => {
  const { call } = await setup(t)
  assert.equal((await call(null, 'GET', '/api/order-list')).status, 401)
  const add = await call('t1', 'POST', '/api/order-list', { title: 'Heat' })
  assert.equal(add.status, 200)
  assert.equal((await call('t1', 'POST', '/api/order-list', { title: 'heat' })).body.alreadyExists, true)
  await call('t2', 'POST', '/api/order-list', { title: 'Heat' }) // همان عنوان برای کاربر دیگر مستقل است
  const one = (await call('t1', 'GET', '/api/order-list')).body
  const two = (await call('t2', 'GET', '/api/order-list')).body
  assert.deepEqual(one.map(r => r.title), ['Heat'])
  assert.deepEqual(two.map(r => r.title), ['Heat'])
  assert.notEqual(one[0].id, two[0].id)
  // کاربر دوم نمی‌تواند ردیف کاربر اول را پاک کند
  await call('t2', 'DELETE', '/api/order-list/' + one[0].id)
  assert.equal((await call('t1', 'GET', '/api/order-list')).body.length, 1)
  await call('t1', 'DELETE', '/api/order-list/' + one[0].id)
  assert.equal((await call('t1', 'GET', '/api/order-list')).body.length, 0)
  assert.equal((await call('t2', 'GET', '/api/order-list')).body.length, 1)
})

test('فهرست قدیمی جدا و فقط برای مدیر است و در فهرست شخصی دیده نمی‌شود', async t => {
  const { call } = await setup(t)
  assert.deepEqual((await call('ta', 'GET', '/api/order-list')).body, [])
  const legacy = await call('ta', 'GET', '/api/order-list?scope=legacy')
  assert.deepEqual(legacy.body.map(r => r.title), ['Legacy film'])
  for (const token of ['t1', 'tv']) {
    assert.equal((await call(token, 'GET', '/api/order-list?scope=legacy')).status, 403)
    assert.equal((await call(token, 'DELETE', '/api/order-list/old?scope=legacy')).status, 403)
  }
  assert.equal((await call('t1', 'DELETE', '/api/order-list/old')).status, 200) // فهرست شخصی؛ ردیف قدیمی را لمس نمی‌کند
  assert.equal((await call('ta', 'GET', '/api/order-list?scope=legacy')).body.length, 1)
  assert.equal((await call('ta', 'POST', '/api/order-list?scope=legacy', { title: 'x' })).status, 405)
})
