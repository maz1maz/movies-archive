const POSTER_CACHE = 'film-archive-posters-v1'
const MAX_POSTERS = 200

self.addEventListener('install', (event) => {
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== POSTER_CACHE)
          .map((key) => caches.delete(key))
      )
    )
  )
  self.clients.claim()
})

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting()
  }
})

// هم‌زمان با دریافت چند پوستر، فقط یک بار فهرست کش را بخوان.
let pendingTrim
function scheduleTrim(cache) {
  if (!pendingTrim) {
    pendingTrim = new Promise(resolve => setTimeout(resolve, 250)).then(() => {
      pendingTrim = null
      return trimPosterCache(cache)
    })
  }
  return pendingTrim
}

async function trimPosterCache(cache) {
  const keys = await cache.keys()
  if (keys.length <= MAX_POSTERS) return
  await Promise.all(keys.slice(0, keys.length - MAX_POSTERS).map((key) => cache.delete(key)))
}

self.addEventListener('fetch', (event) => {
  const request = event.request
  const url = new URL(request.url)

  // Poster URLs are cached separately and served cache-first for offline use.
  if (request.method === 'GET' && request.destination === 'image' && url.protocol.startsWith('http')) {
    event.respondWith((async () => {
      // خطای حافظه‌ی کش نباید تصویر سالم شبکه را از دسترس خارج کند.
      let cache
      try {
        cache = await caches.open(POSTER_CACHE)
        const cached = await cache.match(request)
        if (cached) return cached
      } catch (error) {
        console.warn('Poster cache read failed', error)
      }
      let response
      try {
        response = await fetch(request)
      } catch {
        return new Response('', { status: 503, statusText: 'Offline' })
      }
      if (cache && (response.ok || response.type === 'opaque')) {
        const copy = response.clone()
        const write = Promise.resolve()
          .then(() => cache.put(request, copy))
          .then(() => scheduleTrim(cache))
          .catch(error => console.warn('Poster cache write failed', error))
        event.waitUntil(write)
      }
      return response
    })())
  }
})
