import test from 'node:test'
import assert from 'node:assert/strict'
import { watchAuth } from '../src/utils/authCheck.js'

const reply = (body, ok = true) => Promise.resolve({ ok, json: async () => body })

test('قطعی، ۴۲۹ و صفحه‌ی خطای واسط «مهمان» حساب نمی‌شود', async () => {
  const replies = [() => Promise.reject(new Error('network')), () => reply({ error: 'Too many requests' }, false), () => reply({ error: 'x' }), () => reply({ user: null, stale: true }), () => reply({ user: { id: 1 } })]
  let fails = 0
  const user = await new Promise((resolve) => watchAuth(resolve, () => fails++, { waits: [1], fetcher: () => replies.shift()() }))
  assert.deepEqual([user, fails], [{ id: 1 }, 4])
})

test('جواب قطعی سرور «مهمان» پذیرفته می‌شود و بعد از توقف جوابی نمی‌آید', async () => {
  assert.equal(await new Promise((resolve) => watchAuth(resolve, assert.fail, { fetcher: () => reply({ user: null }) })), null)
  watchAuth(assert.fail, assert.fail, { waits: [1], fetcher: () => reply({ user: null }) })()
  await new Promise((r) => setTimeout(r, 10))
})
