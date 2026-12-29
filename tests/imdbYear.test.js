import test from 'node:test'
import assert from 'node:assert/strict'
import { imdbYear } from '../server/lib/imdbYear.js'

const reply = (body, ok = true) => async () => ({ ok, json: async () => body })

test('سال از پاسخ IMDb خوانده می‌شود و فقط برای همان شناسه', async () => {
  const body = { d: [{ id: 'tt9999999', y: 1999 }, { id: 'tt0253474', y: 2002 }] }
  assert.equal(await imdbYear('tt0253474', reply(body)), 2002)
  assert.equal(await imdbYear('tt0000001', reply(body)), null)
})

test('شناسه نامعتبر، خطا یا سال نامعقول → null و بدون تماس شبکه', async () => {
  let calls = 0
  const spy = async () => { calls++; return { ok: true, json: async () => ({}) } }
  assert.equal(await imdbYear('abc', spy), null)
  assert.equal(calls, 0)
  assert.equal(await imdbYear('tt0253474', reply({}, false)), null)
  assert.equal(await imdbYear('tt0253474', reply({ d: [{ id: 'tt0253474', y: 12 }] })), null)
  assert.equal(await imdbYear('tt0253474', async () => { throw new Error('net') }), null)
})
