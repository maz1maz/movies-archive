import { mergeFilmChanges, sortArchiveByTitle } from './archiveSort.js'

// فقط خواندن‌های موقتاً ناموفق را یک بار تکرار می‌کنیم.
export async function readPage(url, signal, request = fetch) {
  for (let attempt = 0; ; attempt++) {
    const controller = new AbortController()
    const abort = () => controller.abort()
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError')
    signal.addEventListener('abort', abort, { once: true })
    const timer = setTimeout(abort, 30000)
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

export async function readArchive(signal, request = fetch, limit = 2500) {
  const films = []
  let after = 0
  for (;;) {
    let page
    try {
      page = await readPage(`/api/films/chunk?after=${after}&limit=${limit}`, signal, request)
    } catch (error) {
      // در سرور محلی یا پس از شکست مجدد صفحه‌بندی، مسیر قبلی را امتحان می‌کنیم.
      if (signal.aborted || (error.status < 500 && ![404, 405].includes(error.status))) throw error
      return sortArchiveByTitle(await readPage('/api/films?order=none', signal, request))
    }
    films.push(...page)
    if (page.length < limit) return sortArchiveByTitle(films)
    const next = page[page.length - 1]._rid
    if (!Number.isSafeInteger(next) || next <= after) throw new Error('Invalid archive cursor')
    after = next
  }
}

async function getDelta(signal, since, request) {
  const suffix = since == null ? '' : '?since=' + since
  const response = await request('/api/films/delta' + suffix, { signal, cache: 'no-store' })
  if (!response.ok) throw Object.assign(new Error('Delta unavailable'), { status: response.status })
  const delta = await response.json()
  if (!Number.isSafeInteger(delta.revision) || delta.revision < 0) throw new Error('Invalid revision')
  return delta
}

// نسخه‌ی معتبر فقط در حافظه‌ی همین حساب و تا زمان خروج نگهداری می‌شود.
export async function syncArchive(previous, signal, request = fetch) {
  try {
    let { revision, films } = previous || await getDelta(signal, null, request)
    if (!films) films = await readArchive(signal, request)
    const changes = new Map()
    for (;;) {
      const page = await getDelta(signal, revision, request)
      if (page.revision < revision || (page.more && page.revision === revision)) throw new Error('Invalid cursor')
      for (const film of page.changed) changes.set(film.id, film)
      for (const id of page.removed) changes.set(id, null)
      revision = page.revision
      if (!page.more) break
    }
    return { revision, films: mergeFilmChanges(films, changes) }
  } catch (error) {
    if (signal.aborted || [401, 403].includes(error.status)) throw error
    // سرور محلی و نسخه‌های قدیمی مسیر تغییرات را ندارند.
    return { revision: null, films: await readArchive(signal, request) }
  }
}
