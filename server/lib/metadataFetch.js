// فقط در طول همان درخواست یا کار زمان‌بندی‌شده؛ پاسخ بین حساب‌ها مشترک نیست.
import { AsyncLocalStorage } from 'node:async_hooks'

const scope = new AsyncLocalStorage()
export const withMetadataCache = task => scope.run(new Map(), task)

export async function metadataFetch(url, options, onApiCall) {
  const cache = scope.getStore()
  const key = JSON.stringify([String(url), options?.headers])
  const load = async () => {
    const response = await fetch(url, options)
    if (onApiCall) {
      try { await onApiCall() } catch {}
    }
    const bytes = await response.arrayBuffer()
    return { bytes, status: response.status, headers: response.headers }
  }
  let pending = cache?.get(key)
  if (!pending) {
    pending = load()
    if (cache) {
      if (cache.size >= 24) cache.delete(cache.keys().next().value)
      cache.set(key, pending)
      const discard = () => { if (cache.get(key) === pending) cache.delete(key) }
      pending.then(r => { if (r.status !== 200 || r.bytes.byteLength > 128000) discard() }, discard)
    }
  }
  const { bytes, status, headers } = await pending
  return new Response([204, 205, 304].includes(status) ? null : bytes, { status, headers })
}
