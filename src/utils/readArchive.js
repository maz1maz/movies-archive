import { mergeFilmChanges, sortArchiveByTitle } from './archiveSort.js'

// فقط خواندن‌های موقتاً ناموفق را یک بار تکرار می‌کنیم.
export async function readPage(url, signal, request = fetch, timeout = 60000) {
  for (let attempt = 0; ; attempt++) {
    const controller = new AbortController()
    const abort = () => controller.abort()
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError')
    signal.addEventListener('abort', abort, { once: true })
    const timer = setTimeout(abort, timeout)
    try {
      const response = await request(url, { signal: controller.signal })
      if (!response.ok) throw Object.assign(new Error(String(response.status)), { status: response.status })
      const rows = await response.json()
      if (!Array.isArray(rows)) throw new Error('Invalid archive response')
      return rows
    } catch (error) {
      if (signal.aborted || attempt || (error.status && error.status < 500)) throw error
    } finally {
      clearTimeout(timer)
      signal.removeEventListener('abort', abort)
    }
    await new Promise(resolve => setTimeout(resolve, 500))
  }
}

// تکه‌ها کوچک‌ان تا روی اینترنت کند هم تموم بشن و وسطشون درخواست‌های دیگه گیر نکنن
const PAGE = 1000

// saved = تکه‌هایی که از قبل روی دستگاه هست؛ onPart = ذخیره‌ی هر تکه‌ی تازه
export async function readArchive(signal, request = fetch, limit = PAGE, { saved = null, onPart } = {}) {
  const parts = saved ? [...saved.parts] : []
  let after = saved?.after || 0
  for (;;) {
    let page
    try {
      page = await readPage(`/api/films/chunk?after=${after}&limit=${limit}`, signal, request)
    } catch (error) {
      // در سرور محلی یا پس از شکست مجدد صفحه‌بندی، مسیر قبلی را امتحان می‌کنیم.
      if (signal.aborted || (error.status < 500 && ![404, 405].includes(error.status))) throw error
      return sortArchiveByTitle(await readPage('/api/films?order=none', signal, request))
    }
    const last = page.length < limit
    const next = last ? after : page[page.length - 1]._rid
    if (!last && (!Number.isSafeInteger(next) || next <= after)) throw new Error('Invalid archive cursor')
    await onPart?.(parts.length, page, next, last)
    parts.push(page)
    if (last) return sortArchiveByTitle(parts.flat())
    after = next
  }
}

async function getDelta(signal, since, request) {
  const suffix = since == null ? '' : '?since=' + since
  const load = () => request('/api/films/delta' + suffix, { signal, cache: 'no-store' })
  const response = await load().catch(async (error) => {
    if (signal.aborted) throw error
    await new Promise((resolve) => setTimeout(resolve, 500))
    return load()
  })
  if (!response.ok) throw Object.assign(new Error('Delta unavailable'), { status: response.status })
  const delta = await response.json()
  if (!Number.isSafeInteger(delta.revision) || delta.revision < 0) throw new Error('Invalid revision')
  return delta
}

// previous = نسخه‌ی همین صفحه؛ store = نسخه‌ی ذخیره‌شده روی دستگاه (archiveStore.js).
// onSaved: آرشیو ذخیره‌شده فوری نشون داده می‌شه و تغییرها بعدش میان.
export async function syncArchive(previous, signal, request = fetch, { store = null, onSaved } = {}) {
  let base = previous
  try {
    if (!base && store) {
      const saved = await store.load()
      if (signal.aborted) throw new DOMException('Aborted', 'AbortError')
      if (saved?.complete) {
        const films = mergeFilmChanges(sortArchiveByTitle(saved.parts.flat()), saved.patch?.changes || new Map())
        base = { revision: saved.patch?.revision ?? saved.revision, films }
        onSaved?.(base)
      } else {
        const revision = saved ? saved.revision : (await getDelta(signal, null, request)).revision
        if (!saved) await store.begin(revision)
        base = { revision, films: await readArchive(signal, request, PAGE, { saved, onPart: store.addPart }) }
      }
    }
    let { revision, films } = base || await getDelta(signal, null, request)
    if (!films) films = await readArchive(signal, request)
    const changes = new Map()
    const from = revision
    for (;;) {
      const page = await getDelta(signal, revision, request)
      if (page.revision < revision || (page.more && page.revision === revision)) throw new Error('Invalid cursor')
      for (const film of page.changed) changes.set(film.id, film)
      for (const id of page.removed) changes.set(id, null)
      revision = page.revision
      if (!page.more) break
    }
    if (revision > from) await store?.addChanges(revision, changes)
    return { revision, films: mergeFilmChanges(films, changes) }
  } catch (error) {
    if (signal.aborted || [401, 403].includes(error.status)) throw error
    // آرشیو رو داریم و فقط شبکه قطع بوده: همون می‌مونه، نه دانلود دوباره‌ی همه‌چیز
    if (base?.films && (error.name === 'TypeError' || error.name === 'AbortError' || error.status >= 500)) return base
    await store?.clear()
    // سرور محلی و نسخه‌های قدیمی مسیر تغییرات را ندارند.
    return { revision: null, films: await readArchive(signal, request) }
  }
}
