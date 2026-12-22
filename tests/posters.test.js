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
      URL, Response, fetch: async () => response
    })
    let result
    handlers.fetch({
      request: { method: 'GET', destination: 'image', url: 'https://example.test/poster.jpg' },
      respondWith: promise => { result = promise }
    })
    assert.equal(await result, response)
  })
}
