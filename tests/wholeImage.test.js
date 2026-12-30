import test from 'node:test'
import assert from 'node:assert/strict'
import { isWhole, wholeImage } from '../src/utils/wholeImage.js'

const webp = (size) => {
  const b = new Uint8Array(size)
  b.set([82, 73, 70, 70])
  new DataView(b.buffer).setUint32(4, size - 8, true)
  return b
}
const reply = (send) => new Response(new ReadableStream({ start: send }), { headers: { 'content-type': 'image/webp' } })
const good = () => reply((c) => { c.enqueue(webp(100)); c.close() })
const withFetch = async (t, make) => {
  const real = globalThis.fetch
  const calls = []
  globalThis.fetch = async (url) => { calls.push(url); return make(calls.length) }
  t.after(() => { globalThis.fetch = real })
  return calls
}

test('عکس نصفه کامل حساب نمی‌شود', () => {
  assert.equal(isWhole(webp(100), 100), true)
  assert.equal(isWhole(webp(100).subarray(0, 50), 0), false)
  assert.equal(isWhole(webp(100), 200), false)
  assert.equal(isWhole(new Uint8Array(0), 0), false)
})

test('اگر وسط عکس گیر کند یا بی‌خطا بریده شود، دوباره گرفته می‌شود', async (t) => {
  const calls = await withFetch(t, (n) => n === 1
    ? reply((c) => c.enqueue(webp(100).subarray(0, 40)))
    : n === 2 ? reply((c) => { c.enqueue(webp(100).subarray(0, 60)); c.close() }) : good())
  const blob = await wholeImage('/a.webp', { stallMs: 20 }).result
  assert.equal(blob.size, 100)
  assert.deepEqual(calls, ['/a.webp', '/a.webp?again=1', '/a.webp?again=2'])
})

test('اگر هیچ تلاشی کامل نشد خطا می‌دهد', async (t) => {
  const calls = await withFetch(t, () => new Response('', { status: 502 }))
  await assert.rejects(wholeImage('/a.webp', { stallMs: 20 }).result)
  assert.equal(calls.length, 5)
})

test('اگر همه‌ی تلاش‌ها گیر کنند تا ابد منتظر نمی‌ماند', async (t) => {
  const calls = await withFetch(t, () => reply((c) => c.enqueue(webp(100).subarray(0, 40))))
  await assert.rejects(wholeImage('/a.webp', { stallMs: 10 }).result, /stalled/)
  assert.equal(calls.length, 5)
})
