// Offline copy of the Phu Kradueng camp pages (temporary, 15–21 Dec 2026).
//
// Registered by components/camp/App.vue with a scope of the camp page itself
// (/events/phukradueng-2026 and /th/events/phukradueng-2026), so it controls
// only those pages, never the rest of the site. Signal on the plateau is weak,
// so once a camper has opened the page with signal (Day 0 at Chula) it keeps
// working from this cache:
//   • the page and the live schedule: network first, cache when offline
//   • scripts, styles and fonts: cache first, refreshed in the background
//   • the route map's tile file (map/plateau-<date>.pmtiles, a few MB): kept
//     once and never refreshed, since its name changes with its content. It
//     is fetched whole (no range requests) by app/utils/campMap.ts, which also
//     warms the map's code and tiles while there is signal. The map style is
//     built in code and draws no text, so there are no glyph or sprite files.
// To take it down, delete this file; browsers drop a worker whose script 404s.

const CACHE = 'camp2026-v3'
const AP = '/api/events/phukradueng-2026/ap'
const NETWORK_TIMEOUT_MS = 4000
const MAP = '/events/phukradueng-2026/map/'
// Cover photos change with the time of day, so keep all of them for the plateau.
const COVERS = [1, 2, 3, 4].map(n => `/events/phukradueng-2026/camp-cover-${n}.jpg`)
// The mascot stickers too, so the pages look the same without signal.
const STICKERS = ['camera', 'climb', 'determined', 'flex', 'ok', 'peek', 'seeya', 'sleep', 'stars', 'susu', 'thanks', 'thumbs']
  .map(n => `/events/phukradueng-2026/mascot-${n}.webp`)

self.addEventListener('install', (event) => {
  const page = new URL(self.registration.scope).pathname
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll([page, AP]).then(() => cache.addAll([...COVERS, ...STICKERS]).catch(() => {})))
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

// Cache once, for the map tiles: a hit is never fetched again, and keeping a
// new tile file drops the old one.
async function cacheOnce(request) {
  const cache = await caches.open(CACHE)
  const hit = await cache.match(request)
  if (hit) return hit
  const res = await fetch(request)
  if (res.ok && res.status === 200) {
    await cache.put(request, res.clone())
    const keys = await cache.keys()
    await Promise.all(keys
      .filter(k => new URL(k.url).pathname.startsWith(MAP) && k.url !== request.url)
      .map(k => cache.delete(k)))
  }
  return res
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
  if (url.pathname.startsWith(MAP)) {
    event.respondWith(cacheOnce(request))
    return
  }
  // Other API calls (like the staff sync page) always go to the network.
  if (url.pathname.startsWith('/api/')) return
  event.respondWith(cacheFirst(request, event))
})
