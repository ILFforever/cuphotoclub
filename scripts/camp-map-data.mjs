// Builds the offline map data for the Phu Kradueng camp pages (temporary, 15–21 Dec 2026).
//
//   node scripts/camp-map-data.mjs <overpass.json>
//
// Input: an Overpass API export of the park (OpenStreetMap data, © OpenStreetMap contributors, ODbL),
// made with the query in CAMP_MAP_QUERY below. Output: public/events/phukradueng-2026/park-map.json,
// a small file the Trails tab draws with MapLibre and the camp service worker keeps for the plateau.
//
// The routes are not drawn by hand: each camp route is walked along OpenStreetMap's own paths, between
// the places named in STOPS. A leg with no path between its two places is drawn straight and marked
// approximate, and the script says so.
import { readFileSync, writeFileSync } from 'node:fs'

export const CAMP_MAP_QUERY = '[out:json][timeout:180][bbox:16.76,101.66,16.94,101.92];(way[highway];way[waterway];way[natural];way[landuse];way[leisure];way[tourism];way[amenity];way[building];relation[natural=water];node[natural];node[tourism];node[amenity];node[waterway];node[place];node[name];);out geom;'

const OUT = 'public/events/phukradueng-2026/park-map.json'

// Each camp route (ids from CAMP_ROUTES in shared/camp2026.ts), one entry per stop in the same order.
// A stop is found by its OpenStreetMap name. `loop` walks back to the first stop at the end.
// A stop is an OpenStreetMap element ('node/123') where the name alone is ambiguous, or name patterns.
// Pha Cham Sin has no point in OpenStreetMap yet: it is placed along the walked path at the survey's
// distance and shown as approximate.
const S = {
  // The park's fee point at the foot, where the climb starts ("ค่าธรรมเนียมอุทยาน").
  trailhead: 'node/4505172891',
  kokDon: 'node/2377483621',
  // Tagged name:th หลังแป, name ภูกระดึง (ele 1288).
  langPae: 'node/2377478132',
  // Phu Kradueng Visitor Center - Wang Kwang, beside the lodging and the plateau park office.
  wangKwang: 'node/2082758439',
  nokAen: [/นกแอ่น/, /Nok ?Aen/i, /Nok ?An\b/i],
  phenPhopMai: [/เพ็ญพบใหม่/, /Phen ?Phop ?Mai/i],
  phonPhop: [/โผนพบ/, /Phon ?Phop/i],
  phenPhop: [/เพ็ญพบ(?!ใหม่)/, /Phen ?Phop(?! ?Mai)/i],
  thamYai: [/ถ้ำใหญ่/, /Tham ?Yai/i],
  makDuk: [/หมากดูก/, /Mak ?Duk/i],
  // 3.0 km in the survey, between Pha Mak Duk (2.3) and Pha Na Noi (3.5): 0.58 of the way along that leg.
  chamSin: { along: 0.58 },
  naNoi: [/นาน้อย/, /Na ?Noi/i],
  yiapMek: [/เหยียบเมฆ/, /Yiap ?Mek/i],
  daeng: [/^ผาแดง/, /Pha ?Daeng/i],
  lomSak: [/หล่มสัก/, /Lom ?Sak/i]
}

const STOPS = {
  climb: { stops: ['trailhead', 'kokDon', 'langPae', 'wangKwang'] },
  sunrise: { stops: ['wangKwang', 'nokAen'] },
  falls: { stops: ['wangKwang', 'phenPhopMai', 'phonPhop', 'phenPhop', 'thamYai'], loop: true },
  cliffs: { stops: ['wangKwang', 'makDuk', 'chamSin', 'naNoi', 'yiapMek', 'daeng', 'lomSak'] },
  down: { stops: ['wangKwang', 'langPae', 'trailhead'] }
}

// ── Read ──────────────────────────────────────────────────────────────────────

const file = process.argv[2]
if (!file) {
  console.error('usage: node scripts/camp-map-data.mjs <overpass.json>')
  process.exit(1)
}
const els = JSON.parse(readFileSync(file, 'utf8')).elements ?? []
const r5 = n => Math.round(n * 1e5) / 1e5
const pt = g => [r5(g.lon), r5(g.lat)]

function haversine(a, b) {
  const R = 6371000, rad = Math.PI / 180
  const dLat = (b[1] - a[1]) * rad, dLon = (b[0] - a[0]) * rad
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

// ── Base map ──────────────────────────────────────────────────────────────────

const PATHS = new Set(['path', 'footway', 'steps', 'bridleway', 'pedestrian', 'track'])
const ROADS = new Set(['primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'service', 'living_street', 'road', 'trunk'])

function kindOf(tags, closed) {
  if (tags.highway) {
    if (tags.highway === 'steps') return 'path'
    if (PATHS.has(tags.highway)) return tags.highway === 'track' ? 'track' : 'path'
    if (ROADS.has(tags.highway)) return 'road'
    return null
  }
  if (tags.building) return closed ? 'building' : null
  if (tags.waterway === 'riverbank' || tags.natural === 'water' || tags.landuse === 'reservoir') return closed ? 'water' : null
  if (['stream', 'river', 'canal', 'drain'].includes(tags.waterway)) return 'stream'
  if (tags.natural === 'cliff') return 'cliff'
  if (tags.natural === 'wood' || tags.landuse === 'forest') return closed ? 'wood' : null
  if (['grassland', 'heath', 'scrub', 'meadow', 'bare_rock', 'shrubbery'].includes(tags.natural) || ['meadow', 'grass'].includes(tags.landuse)) return closed ? 'open' : null
  return null
}

const features = []
const ways = new Map()
for (const e of els) {
  if (e.type !== 'way' || !e.geometry?.length) continue
  ways.set(e.id, e)
  const tags = e.tags ?? {}
  const closed = e.nodes?.length > 3 && e.nodes[0] === e.nodes[e.nodes.length - 1]
  const k = kindOf(tags, closed)
  if (!k) continue
  const coords = e.geometry.map(pt)
  const geometry = ['building', 'water', 'wood', 'open'].includes(k)
    ? { type: 'Polygon', coordinates: [coords] }
    : { type: 'LineString', coordinates: coords }
  features.push({ type: 'Feature', properties: { k }, geometry })
}
// Lakes drawn as multipolygon relations: their outer rings.
for (const e of els) {
  if (e.type !== 'relation' || e.tags?.natural !== 'water') continue
  for (const m of e.members ?? []) {
    if (m.role !== 'outer' || !m.geometry?.length) continue
    features.push({ type: 'Feature', properties: { k: 'water' }, geometry: { type: 'Polygon', coordinates: [m.geometry.map(pt)] } })
  }
}

// ── Places with names ────────────────────────────────────────────────────────

function poiKind(t) {
  if (t.waterway === 'waterfall') return 'fall'
  if (t.tourism === 'viewpoint') return 'view'
  if (t.natural === 'peak' || t.natural === 'cliff') return 'view'
  if (t.amenity === 'toilets') return 'wc'
  if (t.tourism === 'camp_site' || t.tourism === 'information' || t.tourism === 'attraction' || t.tourism === 'alpine_hut') return 'place'
  if (t.amenity === 'restaurant' || t.amenity === 'cafe' || t.shop) return 'food'
  if (t.natural === 'water' || t.water) return 'place'
  if (t.amenity || t.tourism || t.natural || t.place) return 'place'
  return null
}

function centre(e) {
  if (e.type === 'node') return pt(e)
  const g = e.geometry ?? []
  if (!g.length) return null
  return [r5(g.reduce((s, p) => s + p.lon, 0) / g.length), r5(g.reduce((s, p) => s + p.lat, 0) / g.length)]
}

const named = []
for (const e of els) {
  const t = e.tags ?? {}
  const name = t['name:th'] || t.name
  if (!name) continue
  const at = centre(e)
  if (!at) continue
  named.push({ e, t, at, names: [t.name, t['name:th'], t['name:en'], t.alt_name, t.old_name].filter(Boolean) })
}

const pois = []
const seen = new Set()
for (const n of named) {
  const k = poiKind(n.t)
  if (!k || n.t.highway) continue
  const th = n.t['name:th'] || n.t.name
  const key = `${th}|${k}`
  if (seen.has(key)) continue
  seen.add(key)
  pois.push({ k, th, en: n.t['name:en'] || '', at: n.at })
}

// ── Find the stops ───────────────────────────────────────────────────────────

// Prefer a place over a path or a building of the same name, and a node over a way.
function rank(n) {
  const t = n.t
  if (t.waterway === 'waterfall' || t.tourism === 'viewpoint' || t.natural === 'peak') return 0
  if (t.tourism || t.amenity || t.natural) return 1
  if (t.highway) return 3
  return 2
}

const found = {}
for (const [key, res] of Object.entries(S)) {
  if (res.along != null) { found[key] = null; console.log(`${key.padEnd(12)} placed along the path`); continue }
  const hits = typeof res === 'string'
    ? named.filter(n => `${n.e.type}/${n.e.id}` === res)
    : named.filter(n => res.some(re => n.names.some(s => re.test(s))))
    .sort((a, b) => rank(a) - rank(b) || (a.e.type === 'node' ? -1 : 1))
  found[key] = hits[0]?.at ?? null
  console.log(`${key.padEnd(12)} ${hits.length ? hits.slice(0, 4).map(h => `${h.names[0]} [${Object.entries(h.t).filter(([k]) => !k.startsWith('name')).map(([k, v]) => `${k}=${v}`).slice(0, 3).join(' ')}] ${h.at}`).join(' | ') : 'NOT FOUND'}`)
}

// ── Walk the routes along the paths ──────────────────────────────────────────

const WALK = new Set([...PATHS, ...ROADS])
const coord = new Map()
const adj = new Map()
for (const w of ways.values()) {
  if (!WALK.has(w.tags?.highway) || !w.nodes) continue
  w.nodes.forEach((id, i) => coord.set(id, pt(w.geometry[i])))
  for (let i = 1; i < w.nodes.length; i++) {
    const a = w.nodes[i - 1], b = w.nodes[i]
    const d = haversine(coord.get(a), coord.get(b))
    if (!adj.has(a)) adj.set(a, [])
    if (!adj.has(b)) adj.set(b, [])
    adj.get(a).push([b, d])
    adj.get(b).push([a, d])
  }
}

function nearest(p) {
  let best = null, bd = Infinity
  for (const id of adj.keys()) {
    const d = haversine(p, coord.get(id))
    if (d < bd) { bd = d; best = id }
  }
  return { id: best, d: bd }
}

// Dijkstra with a simple binary heap.
function shortest(from, to) {
  const dist = new Map([[from, 0]]), prev = new Map(), heap = [[0, from]]
  const push = (x) => { heap.push(x); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p } }
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m } } return top }
  while (heap.length) {
    const [d, u] = pop()
    if (u === to) break
    if (d > (dist.get(u) ?? Infinity)) continue
    for (const [v, w] of adj.get(u) ?? []) {
      const nd = d + w
      if (nd < (dist.get(v) ?? Infinity)) { dist.set(v, nd); prev.set(v, u); push([nd, v]) }
    }
  }
  if (!dist.has(to)) return null
  const ids = [to]
  while (ids[0] !== from) ids.unshift(prev.get(ids[0]))
  return { coords: ids.map(id => coord.get(id)), m: dist.get(to) }
}

function pointAlong(line, f) {
  const seg = line.slice(1).map((p, i) => haversine(line[i], p))
  let left = seg.reduce((a, b) => a + b, 0) * f
  for (let i = 0; i < seg.length; i++) {
    if (left <= seg[i]) {
      const t = seg[i] ? left / seg[i] : 0
      return [r5(line[i][0] + (line[i + 1][0] - line[i][0]) * t), r5(line[i][1] + (line[i + 1][1] - line[i][1]) * t)]
    }
    left -= seg[i]
  }
  return line[line.length - 1]
}

const SNAP_M = 400
const routes = {}
for (const [id, r] of Object.entries(STOPS)) {
  const at = r.stops.map(k => found[k])
  const seq = at.filter(Boolean)
  if (r.loop && seq.length > 1) seq.push(seq[0])
  const legs = []
  const approx = []
  let total = 0
  for (let i = 1; i < seq.length; i++) {
    const a = nearest(seq[i - 1]), b = nearest(seq[i])
    const leg = a.d < SNAP_M && b.d < SNAP_M ? shortest(a.id, b.id) : null
    if (process.env.DEBUG) console.log(`  leg ${i - 1}: snap ${a.d.toFixed(0)} m / ${b.d.toFixed(0)} m, ${leg ? (leg.m / 1000).toFixed(2) + ' km' : 'no path'}`)
    if (leg) {
      // Join the stop to the path it snapped to, so the line starts and ends at the place itself.
      legs.push([seq[i - 1], ...leg.coords, seq[i]])
      total += leg.m
    } else {
      approx.push(i - 1)
      legs.push([seq[i - 1], seq[i]])
      total += haversine(seq[i - 1], seq[i])
    }
  }
  // A stop with no point of its own goes on the leg between its neighbours.
  const placed = []
  r.stops.forEach((k, i) => {
    if (at[i] || S[k]?.along == null) return
    const before = at.slice(0, i).filter(Boolean).length
    const leg = legs[before - 1]
    if (!leg) return
    at[i] = pointAlong(leg, S[k].along)
    placed.push(i)
  })
  routes[id] = { legs, approx, stops: at, placed, km: Math.round(total / 100) / 10 }
  const missing = r.stops.filter((k, i) => !at[i])
  console.log(`route ${id.padEnd(8)} ${(total / 1000).toFixed(1)} km${approx.length ? `, straight legs: ${approx.join(',')}` : ''}${missing.length ? `, stops not found: ${missing.join(',')}` : ''}`)
}

// ── Write ────────────────────────────────────────────────────────────────────

let w = 180, s = 90, e = -180, n = -90
for (const r of Object.values(routes)) for (const leg of r.legs) for (const [x, y] of leg) { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y) }
// Keep what lies near the routes: the town at the foot and the far plateau only add weight.
const M = 0.02
const near = ([x, y]) => x > w - M && x < e + M && y > s - M && y < n + M
const ring = f => f.geometry.type === 'Polygon' ? f.geometry.coordinates[0] : f.geometry.coordinates
features.splice(0, features.length, ...features.filter(f => ring(f).some(near)))
pois.splice(0, pois.length, ...pois.filter(p => near(p.at)))

const out = {
  source: 'OpenStreetMap',
  attribution: '© OpenStreetMap contributors',
  made: new Date().toISOString().slice(0, 10),
  bounds: [r5(w), r5(s), r5(e), r5(n)],
  base: { type: 'FeatureCollection', features },
  pois,
  routes
}
writeFileSync(OUT, JSON.stringify(out))
console.log(`wrote ${OUT}: ${features.length} shapes, ${pois.length} places, ${(JSON.stringify(out).length / 1024).toFixed(0)} KB`)
