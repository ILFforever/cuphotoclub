// Builds the offline map data for the Phu Kradueng camp Trails tab (temporary, 15–21 Dec 2026).
//
//   1. Route lines. OpenStreetMap footpaths from the Overpass API; each stop of
//      CAMP_ROUTES (shared/camp2026.ts) is found by its OSM name, and the line is
//      the shortest path along the paths between one stop and the next.
//   2. Basemap. A small PMTiles extract of the area around the routes, read
//      tile by tile from the Protomaps daily build (HTTP range requests, no
//      bulk download of the whole planet, nothing from tile.openstreetmap.org).
//
// Writes shared/camp2026-map.json (GeoJSON, imported by the map component)
// and public/events/phukradueng-2026/map/plateau-<build date>.pmtiles.
//
// A route whose stops can't all be found, or whose path length is far from
// the club survey's distances, is written with ok: false and the map draws
// only its stops. Read the table this prints before committing.
//
// Run from the repo root (Node 22.18+; the proxy flag only matters behind one):
//   NODE_USE_ENV_PROXY=1 node scripts/camp-map.mjs
//   options: --routes-only  --tiles-only  --date=YYYYMMDD  --maxzoom=15
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { PMTiles, zxyToTileId } from 'pmtiles'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const OUT_JSON = resolve(root, 'shared/camp2026-map.json')
const TILE_DIR = resolve(root, 'public/events/phukradueng-2026/map')
const TILE_URL_BASE = '/events/phukradueng-2026/map'
const OVERPASS = 'https://overpass-api.de/api/interpreter'
const PROTOMAPS = d => `https://build.protomaps.com/${d}.pmtiles`

// Phu Kradueng National Park with room to spare (west, south, east, north).
// Only the Overpass search uses it; tiles cover the routes plus PAD.
const SEARCH_BBOX = [101.66, 16.74, 101.92, 16.98]
const PAD = 0.02 // degrees around the routes (~2 km)
const MIN_ZOOM = 10

const args = Object.fromEntries(process.argv.slice(2).map((a) => {
  const [k, v] = a.replace(/^--/, '').split('=')
  return [k, v ?? true]
}))
const MAX_ZOOM = Number(args.maxzoom ?? 15)

const { CAMP_ROUTES } = await import(resolve(root, 'shared/camp2026.ts'))

// How each stop is named in OSM, by the stop's Thai name in CAMP_ROUTES.
// The lodging is the Wang Kwang visitor area on the plateau; the Day 2
// sunrise walk starts from the park office there too.
const LODGE = { re: /วังกวาง|wang ?kwang|wang ?kwan/i, not: /น้ำตก|falls?|waterfall/i }
const NAMES = {
  'ตีนภู': { re: /ศรีฐาน|si ?than|sri ?than|ตีนภู|ที่ทำการอุทยานแห่งชาติภูกระดึง|phu kradueng national park (hq|headquarters|office)/i },
  'ซำกกโดน': { re: /กกโดน|kok ?don/i },
  'หลังแป': { re: /หลังแป|lang ?pae|lang ?pea/i },
  'ที่พัก วังกวาง': LODGE,
  'ที่พัก': LODGE,
  'ที่ทำการอุทยาน': LODGE,
  'ผานกแอ่น': { re: /นกแอ่น|nok ?aen/i },
  'น้ำตกเพ็ญพบใหม่': { re: /เพ็ญพบใหม่|phen ?phop ?mai|pen ?pob ?mai/i },
  'น้ำตกโผนพบ': { re: /โผนพบ|phon ?phop|pon ?pob/i },
  'น้ำตกเพ็ญพบ': { re: /เพ็ญพบ|phen ?phop|pen ?pob/i, not: /ใหม่|mai/i },
  'น้ำตกถ้ำใหญ่': { re: /ถ้ำใหญ่|tham ?yai/i },
  'ผาหมากดูก': { re: /หมากดูก|mak ?duk/i },
  'ผาจำศีล': { re: /จำศีล|cham ?s(i|ee)n?l?/i },
  'ผานาน้อย': { re: /นาน้อย|na ?noi/i },
  'ผาเหยียบเมฆ': { re: /เหยียบเมฆ|yiap ?mek|yeab ?mek/i },
  'ผาแดง': { re: /ผาแดง|pha ?daeng/i },
  'ผาหล่มสัก': { re: /หล่มสัก|lom ?sak/i }
}
// Routes that come back to where they started.
const LOOPS = new Set(['falls'])

// ── Geometry ────────────────────────────────────────────────────────────────

const R = 6371.0088
function km(a, b) {
  const toRad = Math.PI / 180
  const dLat = (b[1] - a[1]) * toRad
  const dLon = (b[0] - a[0]) * toRad
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * toRad) * Math.cos(b[1] * toRad) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(s))
}
const round5 = n => Math.round(n * 1e5) / 1e5
const lineKm = pts => pts.reduce((s, p, i) => (i ? s + km(pts[i - 1], p) : 0), 0)

// ── 1. Routes ───────────────────────────────────────────────────────────────

async function overpass(query) {
  const res = await fetch(OVERPASS, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'camp-map-build/1.0' },
    body: new URLSearchParams({ data: query })
  })
  if (!res.ok) throw new Error(`Overpass ${res.status}: ${(await res.text()).slice(0, 300)}`)
  return res.json()
}

class Heap {
  constructor() { this.a = [] }
  push(item) {
    const a = this.a
    a.push(item)
    let i = a.length - 1
    while (i > 0) {
      const p = (i - 1) >> 1
      if (a[p][0] <= a[i][0]) break
      ;[a[p], a[i]] = [a[i], a[p]]
      i = p
    }
  }

  pop() {
    const a = this.a
    const top = a[0]
    const last = a.pop()
    if (a.length) {
      a[0] = last
      let i = 0
      for (;;) {
        const l = 2 * i + 1
        const r = l + 1
        let m = i
        if (l < a.length && a[l][0] < a[m][0]) m = l
        if (r < a.length && a[r][0] < a[m][0]) m = r
        if (m === i) break
        ;[a[m], a[i]] = [a[i], a[m]]
        i = m
      }
    }
    return top
  }

  get size() { return this.a.length }
}

function shortestPath(graph, coords, from, to) {
  const dist = new Map([[from, 0]])
  const prev = new Map()
  const heap = new Heap()
  heap.push([0, from])
  while (heap.size) {
    const [d, n] = heap.pop()
    if (n === to) break
    if (d > dist.get(n)) continue
    for (const m of graph.get(n) ?? []) {
      const nd = d + km(coords.get(n), coords.get(m))
      if (nd < (dist.get(m) ?? Infinity)) {
        dist.set(m, nd)
        prev.set(m, n)
        heap.push([nd, m])
      }
    }
  }
  if (!dist.has(to)) return null
  const path = [to]
  while (path[0] !== from) path.unshift(prev.get(path[0]))
  return path.map(id => coords.get(id))
}

export async function buildRoutes() {
  const [w, s, e, n] = SEARCH_BBOX
  const bb = `${s},${w},${n},${e}`
  console.log('Overpass: paths and named places…')
  const paths = await overpass(`[out:json][timeout:120];
    way["highway"~"^(path|footway|track|steps|bridleway|pedestrian|unclassified|service|residential|living_street|tertiary)$"](${bb});
    out body; >; out skel qt;`)
  const named = await overpass(`[out:json][timeout:120];
    (node["name"](${bb}); way["name"][!"highway"](${bb}););
    out center tags;`)

  const coords = new Map()
  for (const el of paths.elements) if (el.type === 'node') coords.set(el.id, [el.lon, el.lat])
  const graph = new Map()
  const link = (a, b) => {
    if (!graph.has(a)) graph.set(a, [])
    graph.get(a).push(b)
  }
  for (const el of paths.elements) {
    if (el.type !== 'way') continue
    for (let i = 1; i < el.nodes.length; i++) {
      const a = el.nodes[i - 1]
      const b = el.nodes[i]
      if (!coords.has(a) || !coords.has(b)) continue
      link(a, b)
      link(b, a)
    }
  }
  const graphNodes = [...graph.keys()]
  console.log(`  ${graphNodes.length} path nodes, ${named.elements.length} named places`)

  const places = named.elements.map((el) => {
    const t = el.tags ?? {}
    const names = ['name', 'name:th', 'name:en', 'alt_name', 'official_name', 'old_name', 'short_name']
      .map(k => t[k]).filter(Boolean)
    const at = el.type === 'node' ? [el.lon, el.lat] : el.center ? [el.center.lon, el.center.lat] : null
    return { names, at, label: t.name ?? names[0], id: `${el.type}/${el.id}` }
  }).filter(p => p.at)

  const nearestNode = (pt) => {
    let best = null
    let bestD = Infinity
    for (const id of graphNodes) {
      const d = km(pt, coords.get(id))
      if (d < bestD) { bestD = d; best = id }
    }
    return { id: best, d: bestD }
  }

  const features = []
  const report = []
  for (const routes of Object.values(CAMP_ROUTES)) {
    for (const r of routes) {
      // Find each stop, nearest to the stop before it (or after it, for the first).
      const found = r.stops.map((st) => {
        const rule = NAMES[st.name.th]
        if (!rule) return []
        return places.filter(p => p.names.some(nm => rule.re.test(nm) && !(rule.not && rule.not.test(nm))))
      })
      const at = new Array(r.stops.length).fill(null)
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < r.stops.length; i++) {
          if (at[i] || !found[i].length) continue
          const ref = at[i - 1] ?? at[i + 1]
          if (!ref && pass === 0) continue
          const pick = ref ? [...found[i]].sort((a, b) => km(a.at, ref.at) - km(b.at, ref.at))[0] : found[i][0]
          at[i] = pick
        }
      }

      const line = []
      let ok = true
      const rows = []
      const snapped = at.map(p => (p ? nearestNode(p.at) : null))
      let cum = 0
      for (let i = 0; i < r.stops.length; i++) {
        const st = r.stops[i]
        const p = at[i]
        if (!p) {
          rows.push({ stop: st.name.en, osm: '—', snapM: '', km: '', survey: st.km ?? '', check: 'not in OSM' })
          if (st.km != null || i === 0 || i === r.stops.length - 1) ok = false
          continue
        }
        features.push({
          type: 'Feature',
          properties: { route: r.id, stop: i },
          geometry: { type: 'Point', coordinates: [round5(p.at[0]), round5(p.at[1])] }
        })
        let check = snapped[i].d > 0.3 ? `far from paths (${Math.round(snapped[i].d * 1000)} m)` : ''
        if (check) ok = false
        // Path from the previous found stop.
        const prevI = at.slice(0, i).findLastIndex(Boolean)
        if (prevI >= 0 && !check) {
          const seg = shortestPath(graph, coords, snapped[prevI].id, snapped[i].id)
          if (!seg) { check = 'no path'; ok = false }
          else {
            cum += lineKm(seg)
            line.push(...(line.length ? seg.slice(1) : seg))
          }
        }
        if (st.km != null && i > 0 && !check) {
          const tol = Math.max(0.6, 0.25 * st.km)
          if (Math.abs(cum - st.km) > tol) { check = `length off (${cum.toFixed(2)} vs ${st.km})`; ok = false }
        }
        rows.push({ stop: st.name.en, osm: `${p.label} (${p.id})`, snapM: Math.round(snapped[i].d * 1000), km: cum.toFixed(2), survey: st.km ?? '', check })
      }
      if (LOOPS.has(r.id) && ok && snapped[0] && snapped.at(-1)) {
        const back = shortestPath(graph, coords, snapped.at(-1).id, snapped[0].id)
        if (back) { line.push(...back.slice(1)); cum += lineKm(back) }
      }
      if (line.length > 1) {
        features.push({
          type: 'Feature',
          properties: { route: r.id, ok, km: Math.round(cum * 100) / 100 },
          geometry: { type: 'LineString', coordinates: line.map(([x, y]) => [round5(x), round5(y)]) }
        })
      }
      report.push({ route: r.id, ok, km: cum.toFixed(2), rows })
    }
  }

  for (const r of report) {
    console.log(`\n${r.route}: ${r.ok ? 'OK' : 'CHECK'} (${r.km} km on OSM paths)`)
    console.table(r.rows)
  }
  return features
}

// ── 2. Tiles ────────────────────────────────────────────────────────────────

function bboxOf(features) {
  const b = [Infinity, Infinity, -Infinity, -Infinity]
  for (const f of features) {
    const cs = f.geometry.type === 'Point' ? [f.geometry.coordinates] : f.geometry.coordinates
    for (const [x, y] of cs) {
      b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y)
      b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y)
    }
  }
  return b
}

function lonToX(lon, z) { return Math.floor(((lon + 180) / 360) * 2 ** z) }
function latToY(lat, z) {
  const r = (lat * Math.PI) / 180
  return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z)
}

function varints(nums) {
  const out = []
  for (let v of nums) {
    while (v >= 0x80) { out.push((v % 0x80) | 0x80); v = Math.floor(v / 0x80) }
    out.push(v)
  }
  return out
}

// One PMTiles v3 directory, entries sorted by tile id.
function serializeDirectory(entries) {
  const nums = [entries.length]
  let last = 0
  for (const e of entries) { nums.push(e.tileId - last); last = e.tileId }
  for (const e of entries) nums.push(e.runLength)
  for (const e of entries) nums.push(e.length)
  entries.forEach((e, i) => {
    const prev = entries[i - 1]
    nums.push(i > 0 && e.offset === prev.offset + prev.length ? 0 : e.offset + 1)
  })
  return Buffer.from(varints(nums))
}

// Writes a PMTiles v3 archive: header, root directory, metadata, tile data.
// tiles: [{ z, x, y, data (uncompressed) }]. Tiles are gzipped, identical ones stored once.
export function writePmtiles(tiles, { bounds, minZoom, maxZoom, tileType, metadata }) {
  const sorted = tiles.map(t => ({ ...t, tileId: zxyToTileId(t.z, t.x, t.y) })).sort((a, b) => a.tileId - b.tileId)
  const blobs = []
  const seen = new Map()
  let offset = 0
  const entries = []
  for (const t of sorted) {
    const gz = gzipSync(t.data, { level: 9 })
    const hash = createHash('sha256').update(gz).digest('hex')
    let at = seen.get(hash)
    if (!at) {
      at = { offset, length: gz.length }
      seen.set(hash, at)
      blobs.push(gz)
      offset += gz.length
    }
    const prev = entries.at(-1)
    if (prev && prev.offset === at.offset && prev.tileId + prev.runLength === t.tileId) prev.runLength++
    else entries.push({ tileId: t.tileId, offset: at.offset, length: at.length, runLength: 1 })
  }
  const root = gzipSync(serializeDirectory(entries), { level: 9 })
  if (127 + root.length > 16384) throw new Error('Root directory too big; add leaf directories or fewer tiles')
  const meta = gzipSync(Buffer.from(JSON.stringify(metadata)), { level: 9 })
  const data = Buffer.concat(blobs)

  const h = Buffer.alloc(127)
  h.write('PMTiles', 0, 'ascii')
  h.writeUInt8(3, 7)
  const u64 = (pos, v) => h.writeBigUInt64LE(BigInt(v), pos)
  const rootOff = 127
  const metaOff = rootOff + root.length
  const dataOff = metaOff + meta.length
  u64(8, rootOff); u64(16, root.length)
  u64(24, metaOff); u64(32, meta.length)
  u64(40, dataOff); u64(48, 0) // no leaf directories
  u64(56, dataOff); u64(64, data.length)
  u64(72, sorted.length); u64(80, entries.length); u64(88, blobs.length)
  h.writeUInt8(1, 96) // clustered
  h.writeUInt8(2, 97) // internal compression: gzip
  h.writeUInt8(2, 98) // tile compression: gzip
  h.writeUInt8(tileType, 99)
  h.writeUInt8(minZoom, 100)
  h.writeUInt8(maxZoom, 101)
  const e7 = v => Math.round(v * 1e7)
  h.writeInt32LE(e7(bounds[0]), 102); h.writeInt32LE(e7(bounds[1]), 106)
  h.writeInt32LE(e7(bounds[2]), 110); h.writeInt32LE(e7(bounds[3]), 114)
  h.writeUInt8(Math.min(maxZoom, 13), 118)
  h.writeInt32LE(e7((bounds[0] + bounds[2]) / 2), 119)
  h.writeInt32LE(e7((bounds[1] + bounds[3]) / 2), 123)
  return Buffer.concat([h, root, meta, data])
}

async function openBuild() {
  if (args.date) return { date: args.date, archive: new PMTiles(PROTOMAPS(args.date)) }
  for (let back = 1; back <= 7; back++) {
    const date = new Date(Date.now() - back * 86_400_000).toISOString().slice(0, 10).replaceAll('-', '')
    const archive = new PMTiles(PROTOMAPS(date))
    try {
      await archive.getHeader()
      return { date, archive }
    } catch {
      console.log(`  no build for ${date}`)
    }
  }
  throw new Error('No Protomaps build found in the last 7 days')
}

async function buildTiles(routeBounds) {
  const bounds = [routeBounds[0] - PAD, routeBounds[1] - PAD, routeBounds[2] + PAD, routeBounds[3] + PAD]
  console.log('\nProtomaps build…')
  const { date, archive } = await openBuild()
  const header = await archive.getHeader()
  const metadata = await archive.getMetadata()
  const maxZoom = Math.min(MAX_ZOOM, header.maxZoom)
  const jobs = []
  for (let z = MIN_ZOOM; z <= maxZoom; z++) {
    for (let x = lonToX(bounds[0], z); x <= lonToX(bounds[2], z); x++) {
      for (let y = latToY(bounds[3], z); y <= latToY(bounds[1], z); y++) jobs.push({ z, x, y })
    }
  }
  console.log(`  ${date}: ${jobs.length} tiles, z${MIN_ZOOM}–${maxZoom}`)
  const tiles = []
  let i = 0
  async function worker() {
    while (i < jobs.length) {
      const j = jobs[i++]
      const res = await archive.getZxy(j.z, j.x, j.y)
      if (res?.data?.byteLength) tiles.push({ ...j, data: Buffer.from(res.data) })
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker))

  const file = writePmtiles(tiles, {
    bounds,
    minZoom: MIN_ZOOM,
    maxZoom,
    tileType: header.tileType,
    metadata: {
      ...metadata,
      description: 'Phu Kradueng camp 2026 extract',
      attribution: '© OpenStreetMap contributors, Protomaps'
    }
  })
  mkdirSync(TILE_DIR, { recursive: true })
  for (const f of readdirSync(TILE_DIR)) if (f.endsWith('.pmtiles')) rmSync(resolve(TILE_DIR, f))
  const name = `plateau-${date}.pmtiles`
  writeFileSync(resolve(TILE_DIR, name), file)
  console.log(`  wrote ${name}: ${tiles.length} tiles, ${(file.length / 1024 / 1024).toFixed(2)} MB`)
  return { url: `${TILE_URL_BASE}/${name}`, bytes: file.length, bounds: bounds.map(round5) }
}

// ── Main ────────────────────────────────────────────────────────────────────

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const old = (() => {
    try { return JSON.parse(readFileSync(OUT_JSON, 'utf8')) } catch { return null }
  })()
  const features = args['tiles-only'] ? (old?.features ?? []) : await buildRoutes()
  if (!features.length) throw new Error('No route features; run without --tiles-only first')
  const tiles = args['routes-only'] && old?.tiles
    ? { url: old.tiles, bytes: old.tilesBytes, bounds: old.bounds }
    : await buildTiles(bboxOf(features))
  const out = {
    type: 'FeatureCollection',
    generated: new Date().toISOString().slice(0, 10),
    attribution: '© OpenStreetMap contributors (ODbL)',
    tiles: tiles.url,
    tilesBytes: tiles.bytes,
    bounds: tiles.bounds,
    features
  }
  writeFileSync(OUT_JSON, `${JSON.stringify(out)}\n`)
  console.log(`\nwrote shared/camp2026-map.json (${(JSON.stringify(out).length / 1024).toFixed(1)} KB)`)
}
