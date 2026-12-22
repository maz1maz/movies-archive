import test from 'node:test'
import assert from 'node:assert/strict'
import { readArchive } from '../src/utils/readArchive.js'

const signal = new AbortController().signal
const first = [{ _rid: 2, title: 'The Zoo' }, { _rid: 9, title: 'Beta' }]

test('صفحه‌ها با شناسه‌ی آخر خوانده و با هم مرتب می‌شوند', async () => {
  const urls = []
  const films = await readArchive(signal, async url => {
    urls.push(url)
    return Response.json(urls.length === 1 ? first : [{ _rid: 12, title: 'Alpha' }])
  }, 2)
  assert.deepEqual(urls, ['/api/films/chunk?after=0&limit=2', '/api/films/chunk?after=9&limit=2'])
  assert.deepEqual(films.map(f => f.title), ['Alpha', 'Beta', 'The Zoo'])
})

test('سرور محلی بدون مسیر صفحه‌بندی هم پشتیبانی می‌شود', async () => {
  const films = await readArchive(signal, async url => url === '/api/films?order=none'
    ? Response.json(first) : new Response(null, { status: 404 }))
  assert.equal(films.length, 2)
})

test('موقع خطای دسترسی درخواست اضافه فرستاده نمی‌شود', async () => {
  let calls = 0
  await assert.rejects(readArchive(signal, async () => {
    calls++
    return new Response(null, { status: 403 })
  }), /403/)
  assert.equal(calls, 1)
})

test('لغو درخواست باعث دانلود مجدد نمی‌شود', async () => {
  const controller = new AbortController()
  let calls = 0
  await assert.rejects(readArchive(controller.signal, async () => {
    calls++
    controller.abort()
    throw new DOMException('Aborted', 'AbortError')
  }), { name: 'AbortError' })
  assert.equal(calls, 1)
})

test('شناسه تکراری باعث حلقه بی‌پایان نمی‌شود', async () => {
  await assert.rejects(readArchive(signal, async () => Response.json(first), 2), /cursor/)
})

test('خطای موقت فقط یک بار تکرار می‌شود', async () => {
  let calls = 0
  const rows = await readArchive(signal, async () => ++calls === 1
    ? new Response(null, { status: 503 }) : Response.json(first))
  assert.equal(rows.length, 2)
  assert.equal(calls, 2)
})
