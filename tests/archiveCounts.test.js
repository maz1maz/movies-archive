import test from 'node:test'
import assert from 'node:assert/strict'
import { watchCounts } from '../src/utils/archiveCounts.js'

const ok = { ok: true, json: async () => ({ physical: 7 }) }
const hang = (signal) => new Promise((_, no) => signal.addEventListener('abort', () => no(new Error('aborted'))))

test('شمارش بعد از قطعی، خطای سرور و گیر کردن دوباره گرفته می‌شود', async () => {
  let calls = 0
  const got = await new Promise((resolve) =>
    watchCounts(resolve, {
      waits: [1],
      timeout: 20,
      fetcher: (_, { signal }) => {
        calls++
        if (calls === 1) return Promise.reject(new Error('network'))
        if (calls === 2) return Promise.resolve({ ok: false })
        if (calls === 3) return hang(signal)
        return Promise.resolve(ok)
      },
    })
  )
  assert.deepEqual([got, calls], [{ physical: 7 }, 4])
})

test('بعد از توقف، نه درخواست تازه می‌رود نه جواب می‌آید', async () => {
  let calls = 0
  const stop = watchCounts(() => assert.fail(), { waits: [1], timeout: 50, fetcher: (_, { signal }) => (calls++, hang(signal)) })
  stop()
  await new Promise((r) => setTimeout(r, 20))
  assert.equal(calls, 1)
})
