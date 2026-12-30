import test from 'node:test'
import assert from 'node:assert/strict'
import { syncArchive } from '../src/utils/readArchive.js'

const signal = new AbortController().signal
const film = (n, title = 'F' + String(n).padStart(5, '0')) => ({ id: String(n), title, _rid: n })
const all = Array.from({ length: 2300 }, (_, i) => film(i + 1))

// همون رفتار archiveStore ولی در حافظه (Node ایندکس‌دی‌بی نداره)
function memoryStore() {
  let meta = null, parts = [], patch = null
  return {
    load: async () => meta && { ...meta, parts: [...parts], patch },
    begin: async (revision) => { meta = { revision, after: 0, complete: false }; parts = []; patch = null },
    addPart: async (i, rows, after, complete) => { assert.equal(i, parts.length); parts.push(rows); meta = { ...meta, after, complete } },
    addChanges: async (revision, changes) => { patch = { revision, changes: new Map([...(patch?.changes || []), ...changes]) } },
    clear: async () => { meta = null },
    has: () => !!meta,
  }
}

function server({ failAt } = {}) {
  const calls = []
  const s = { revision: 5, delta: [], calls, failAt }
  s.fetch = async (path) => {
    calls.push(path)
    const url = new URL(path, 'https://x')
    if (url.pathname === '/api/films/chunk') {
      const after = Number(url.searchParams.get('after')), limit = Number(url.searchParams.get('limit'))
      if (after === s.failAt) return new Response('{}', { status: 401 })
      return Response.json(all.filter((f) => f._rid > after).slice(0, limit))
    }
    if (!url.searchParams.has('since')) return Response.json({ revision: s.revision })
    const since = Number(url.searchParams.get('since'))
    return Response.json({ revision: s.revision, changed: s.delta.filter((d) => d.rev > since).map((d) => d.film), removed: [] })
  }
  return s
}
const chunks = (s) => s.calls.filter((c) => c.includes('chunk')).length

test('بار دوم آرشیو از دستگاه می‌آید و فقط تغییرها دانلود می‌شود', async () => {
  const store = memoryStore(), s = server()
  assert.equal((await syncArchive(null, signal, s.fetch, { store })).films.length, 2300)
  for (const [rev, title] of [[6, 'Zed'], [7, 'Zulu']]) {
    s.calls.length = 0
    s.revision = rev
    s.delta.push({ rev, film: film(rev, title) })
    let shown
    const next = await syncArchive(null, signal, s.fetch, { store, onSaved: (saved) => { shown = saved.films.length } })
    assert.deepEqual([shown, next.films.length, next.films.at(-1).title, s.calls], [2300, 2300, title, ['/api/films/delta?since=' + (rev - 1)]])
  }
})

test('دانلود نیمه‌کاره از همان‌جا ادامه پیدا می‌کند و تغییرهای بین راه جا نمی‌ماند', async () => {
  const store = memoryStore(), s = server({ failAt: 2000 })
  await assert.rejects(syncArchive(null, signal, s.fetch, { store }))
  Object.assign(s, { failAt: null, revision: 6, delta: [{ rev: 6, film: film(1, 'Zed') }] })
  s.calls.length = 0
  const { films } = await syncArchive(null, signal, s.fetch, { store })
  assert.deepEqual([films.length, films.at(-1).title, chunks(s)], [2300, 'Zed', 1])
})

test('قطعی شبکه آرشیو موجود را نگه می‌دارد؛ شماره‌ی نامعتبر همه را از نو می‌گیرد', async () => {
  const store = memoryStore(), s = server()
  const first = await syncArchive(null, signal, s.fetch, { store })
  assert.equal(await syncArchive(first, signal, async () => { throw new TypeError('Failed to fetch') }, { store }), first)
  assert.equal(store.has(), true)
  s.revision = 2
  assert.equal((await syncArchive(null, signal, s.fetch, { store })).films.length, 2300)
  assert.equal(store.has(), false)
})
