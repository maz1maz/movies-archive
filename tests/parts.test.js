import test from 'node:test'
import assert from 'node:assert/strict'
import { gunzipSync } from 'node:zlib'
import { PART_SIZE, servePart } from '../server/lib/parts.js'
import worker from '../server/worker.js'

const ask = (path, i, load, { z = '', cookie = 'a' } = {}) =>
  servePart(new Request(`https://x.test/api/part?u=${encodeURIComponent(path)}&i=${i}${z}`, { headers: { Cookie: cookie } }), load)
const join = async (path, load, options) => {
  const first = await ask(path, 0, load, options)
  const total = Number(first.headers.get('X-Part-Total'))
  const parts = [Buffer.from(await first.arrayBuffer())]
  for (let i = 1; i * PART_SIZE < total; i++) parts.push(Buffer.from(await (await ask(path, i, load, options)).arrayBuffer()))
  return { body: Buffer.concat(parts), first, total }
}

test('تکه‌ها کنار هم همان پاسخ اصلی را می‌سازند و کار یک بار انجام می‌شود', async () => {
  const data = crypto.getRandomValues(new Uint8Array(60000)).reduce((s, n) => s + n.toString(36), '')
  let runs = 0
  const load = async (r) => { runs++; assert.equal(new URL(r.url).search, '?a=1&b=2'); return new Response(data, { headers: { 'Content-Type': 'text/plain', ETag: '"e"' } }) }
  const plain = await join('/api/films/chunk?a=1&b=2', load)
  assert.equal(plain.body.toString(), data)
  assert.equal(runs, 1)
  assert.ok(JSON.parse(decodeURIComponent(plain.first.headers.get('X-Part-Head'))).some(([k, v]) => k === 'etag' && v === '"e"'))
  const packed = await join('/api/films/chunk?a=1&b=2', load, { z: '&z=1' })
  assert.ok(packed.total < plain.total)
  assert.equal(gunzipSync(packed.body).toString(), data)
})

test('تکهٔ یک حساب به حساب دیگر نمی‌رسد', async () => {
  const load = async (r) => new Response(r.headers.get('Cookie').repeat(PART_SIZE * 2))
  const a = await join('/api/mine', load, { cookie: 'a' })
  const b = Buffer.from(await (await ask('/api/mine', 1, load, { cookie: 'b' })).arrayBuffer())
  assert.ok(!a.body.includes('b') && !b.includes('a'))
})

test('ورود، خروجی کامل و نشانی بیرون از سایت تکه‌ای داده نمی‌شوند', async () => {
  const load = async () => { throw new Error('should not run') }
  for (const path of ['/api/auth/google/callback?code=1', '/api/%61uth/me', '/api/export/json', '/api/backups/1', '/api/part?u=/', 'https://evil.test/', '/%', '']) {
    assert.equal((await ask(path, 0, load)).status, 400, path)
  }
  const seen = []
  await ask('//evil.test/a', 0, async (r) => { seen.push(new URL(r.url).host); return new Response('x') })
  assert.ok(seen.every((h) => h === 'x.test'))
})

test('بدون ورود، تکه‌ها هم قفل‌اند', async () => {
  const make = () => ({ bind: make, all: async () => ({ results: [] }), first: async () => null, run: async () => ({}) })
  const res = await worker.fetch(new Request('https://x.test/api/part?u=' + encodeURIComponent('/api/films/chunk?after=0')), { DB: { prepare: make } }, { waitUntil() {} })
  assert.equal(res.status, 401)
})
