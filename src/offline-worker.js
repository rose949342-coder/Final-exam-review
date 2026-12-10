// cacheVersion and assets are injected by Vite after it has named every build asset.
const prefix = 'review-demo:' + self.registration.scope + ':'
const cacheName = prefix + cacheVersion

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(assets)))
})

async function activate() {
  const keys = await caches.keys()
  const previous = keys.filter(key => key.startsWith(prefix) && key !== cacheName)
  await Promise.all(previous.map(key => caches.delete(key)))
  await self.clients.claim()
}
self.addEventListener('activate', event => event.waitUntil(activate()))

async function cachedResponse(request) {
  const cache = await caches.open(cacheName)
  const key = request.mode === 'navigate'
    ? new URL('index.html', self.registration.scope).href : request
  return await cache.match(key) || fetch(request)
}
self.addEventListener('fetch', event => {
  const request = event.request
  if (request.method === 'GET' && request.url.startsWith(self.registration.scope)) {
    event.respondWith(cachedResponse(request))
  }
})
