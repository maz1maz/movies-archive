import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const source = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8')

for (const failure of ['open', 'put', 'keys']) {
  test('تحویل تصویر شبکه با وجود خطای کش در ' + failure, async () => {
    const handlers = {}
    const fail = async () => { throw new Error('Quota') }
    const cache = { match: async () => null, put: async () => {}, keys: async () => [], [failure]: fail }
    const response = new Response('poster')
    runInNewContext(source, {
      self: { addEventListener: (name, handler) => { handlers[name] = handler } },
      caches: { open: failure === 'open' ? fail : async () => cache },
      URL, Response, setTimeout, fetch: async () => response
    })
    let result, background
    handlers.fetch({
      request: { method: 'GET', destination: 'image', url: 'https://example.test/poster.jpg' },
      waitUntil: task => { background = task },
      respondWith: promise => { result = promise }
    })
    assert.equal(await result, response)
    await background
  })
}

test('ذخیره چند تصویر هم‌زمان فقط یک بار فهرست کش را می‌خواند', async () => {
  const handlers = {}
  let reads = 0
  const writes = []
  const cache = { match: async () => null, put: async () => {}, keys: async () => { reads++; return [] } }
  runInNewContext(source, {
    self: { addEventListener: (name, handler) => { handlers[name] = handler } },
    caches: { open: async () => cache }, URL, Response, setTimeout, fetch: async () => new Response('ok')
  })
  const responses = []
  for (let i = 0; i < 5; i++) handlers.fetch({
    request: { method: 'GET', destination: 'image', url: 'https://example.test/' + i },
    waitUntil: task => writes.push(task),
    respondWith: promise => responses.push(promise)
  })
  await Promise.all(responses)
  assert.equal(reads, 0)
  await Promise.all(writes)
  assert.equal(reads, 1)
})
