// Network first for the page, cache first for hashed /assets/ (they never
// change). One cache per deploy: the build id comes in on the script URL.
const CACHE = `simpleencode-${new URL(self.location.href).searchParams.get('v') || 'dev'}`

self.addEventListener('install', () => self.skipWaiting())

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key)
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return

  if (url.pathname.startsWith('/assets/')) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE)
      const hit = await cache.match(req)
      if (hit) return hit
      const res = await fetch(req)
      if (res.ok) cache.put(req, res.clone())
      return res
    })())
    return
  }

  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const res = await fetch(req)
        if (res.ok) {
          const copy = res.clone()
          caches.open(CACHE).then((c) => c.put('/index.html', copy))
        }
        return res
      } catch {
        return (await caches.match('/index.html')) || Response.error()
      }
    })())
  }
})
