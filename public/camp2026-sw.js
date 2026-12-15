// Offline copy of the Phu Kradueng camp pages (temporary, 15–21 Dec 2026).
//
// Registered by components/camp/App.vue with a scope of the camp page itself
// (/events/phukradueng-2026 and /th/events/phukradueng-2026), so it controls
// only those pages, never the rest of the site. Signal on the plateau is weak,
// so once a camper has opened the page with signal (Day 0 at Chula) it keeps
// working from this cache:
//   • the page and the live schedule: network first, cache when offline
//   • scripts, styles and fonts: cache first, refreshed in the background
// To take it down, delete this file; browsers drop a worker whose script 404s.

const CACHE = 'camp2026-v4'
const AP = '/api/events/phukradueng-2026/ap'
const NETWORK_TIMEOUT_MS = 4000
// Cover photos change with the time of day, so keep all of them for the plateau.
const COVERS = [1, 2, 3, 4].map(n => `/events/phukradueng-2026/camp-cover-${n}.jpg`)
// The mascot stickers too, so the pages look the same without signal.
const STICKERS = ['camera', 'climb', 'determined', 'flex', 'ok', 'peek', 'seeya', 'sleep', 'stars', 'susu', 'thanks', 'thumbs']
  .map(n => `/events/phukradueng-2026/mascot-${n}.webp`)
// The trail map's data (scripts/camp-map-data.mjs). Its library is fetched by App.vue and kept like any script.
const PARK_MAP = '/events/phukradueng-2026/park-map.json'

self.addEventListener('install', (event) => {
  const page = new URL(self.registration.scope).pathname
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll([page, AP]).then(() => cache.addAll([PARK_MAP, ...COVERS, ...STICKERS]).catch(() => {})))
      .catch(() => {})
      .then(() => self.skipWaiting())
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('camp2026-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  )
})

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms)
    promise.then(
      (res) => { clearTimeout(timer); resolve(res) },
      (err) => { clearTimeout(timer); reject(err) }
    )
  })
}

// Network first, for anything that changes: the page and the schedule.
// The page is cached under its path alone, so ?tab=… links all share it.
async function networkFirst(request, key) {
  const cache = await caches.open(CACHE)
  try {
    const res = await withTimeout(fetch(request), NETWORK_TIMEOUT_MS)
    if (res.ok) cache.put(key, res.clone())
    return res
  } catch (err) {
    const hit = await cache.match(key)
    if (hit) return hit
    throw err
  }
}

// Cache first, for files whose names change when their content does.
async function cacheFirst(request, event) {
  const cache = await caches.open(CACHE)
  const hit = await cache.match(request)
  const refresh = fetch(request).then((res) => {
    if (res.ok) cache.put(request, res.clone())
    return res
  })
  if (hit) {
    event.waitUntil(refresh.catch(() => {}))
    return hit
  }
  return refresh
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request, url.pathname))
    return
  }
  if (url.pathname === AP) {
    event.respondWith(networkFirst(request, AP))
    return
  }
  // Other API calls (like the staff sync page) always go to the network.
  if (url.pathname.startsWith('/api/')) return
  event.respondWith(cacheFirst(request, event))
})
