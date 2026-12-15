// The offline route map on the camp Trails tab (temporary, Dec 2026).
//
// MapLibre and the PMTiles reader load only when a map is shown (or warmed up
// by App.vue while there is signal). The tile file is small, so it is fetched
// whole and read from memory: one plain GET that the camp service worker keeps,
// no range requests. MapLibre draws no text, so the map needs no glyph or
// sprite files; stop names are HTML markers in the page's own fonts.
// Map data and the build: scripts/camp-map.mjs → shared/camp2026-map.json.
import type { MapOptions } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'

export type CampMapTheme = 'day' | 'dusk' | 'dark' | 'red'
type LngLat = [number, number]
type Style = Exclude<MapOptions['style'], string | undefined>
type Layer = Style['layers'][number]

export interface CampMapFeature {
  type: 'Feature'
  properties: { route: string, stop?: number, ok?: boolean, km?: number }
  geometry: { type: 'Point', coordinates: LngLat } | { type: 'LineString', coordinates: LngLat[] }
}
export interface CampMapData {
  tiles: string | null
  bounds: [number, number, number, number] | null
  features: CampMapFeature[]
}

let libs: Promise<{ ml: typeof import('maplibre-gl'), data: CampMapData }> | null = null
let tiles: Promise<ArrayBuffer> | null = null

export function loadCampMap() {
  libs ??= Promise.all([
    import('maplibre-gl'),
    import('pmtiles'),
    import('~~/shared/camp2026-map.json'),
    import('maplibre-gl/dist/maplibre-gl.css')
  ]).then(([ml, pm, json]) => {
    const data = json.default as unknown as CampMapData
    ml.setWorkerUrl(workerUrl)
    if (data.tiles) {
      const protocol = new pm.Protocol()
      const url = new URL(data.tiles, location.origin).href
      protocol.add(new pm.PMTiles({
        getKey: () => url,
        getBytes: async (offset, length) => ({ data: (await loadTiles(url)).slice(offset, offset + length) })
      }))
      ml.addProtocol('pmtiles', protocol.tile)
    }
    return { ml, data }
  })
  libs.catch(() => { libs = null })
  return libs
}

function loadTiles(url: string) {
  tiles ??= fetch(url).then((res) => {
    if (!res.ok) throw new Error(`tiles ${res.status}`)
    return res.arrayBuffer()
  })
  tiles.catch(() => { tiles = null })
  return tiles
}

// With signal, fetch everything the map needs so the service worker has it
// for the plateau, even if the camper never opened the map in town.
export async function warmCampMap() {
  if (!navigator.onLine) return
  const { data } = await loadCampMap()
  if (!data.tiles) return
  await Promise.all([loadTiles(new URL(data.tiles, location.origin).href), fetch(workerUrl)])
}

// ── Colours ─────────────────────────────────────────────────────────────────
// Quiet ground so the route reads first. Route colours match --trail of each
// camp theme; red mode is dim red on black, nothing bright.
interface Palette {
  land: string
  park: string
  wood: string
  water: string
  stream: string
  road: string
  roadCase: string
  path: string
  building: string
  route: string
  routeCase: string
  me: string
}
export const CAMP_MAP_PALETTES: Record<CampMapTheme, Palette> = {
  day: {
    land: '#F3F2EE', park: '#EBF0E6', wood: '#E1EADB', water: '#CBDDE8', stream: '#9FC0D3',
    road: '#FFFFFF', roadCase: '#D6D3CB', path: '#8F897D', building: '#E0DCD3',
    route: '#2F6B4F', routeCase: '#FFFFFF', me: '#1A73E8'
  },
  dusk: {
    land: '#1E1C1A', park: '#21241F', wood: '#232A23', water: '#1C2A31', stream: '#2E4A59',
    road: '#3A3632', roadCase: '#2A2724', path: '#6F695F', building: '#2B2825',
    route: '#8CC4A4', routeCase: '#1A1918', me: '#8AB4F8'
  },
  dark: {
    land: '#15171A', park: '#171C19', wood: '#18201B', water: '#14202A', stream: '#24394A',
    road: '#2E3236', roadCase: '#202326', path: '#5D6166', building: '#222528',
    route: '#7DBF9A', routeCase: '#111315', me: '#8AB4F8'
  },
  red: {
    land: '#000000', park: '#050101', wood: '#080202', water: '#120403', stream: '#2A0C09',
    road: '#2A0C09', roadCase: '#000000', path: '#4A1712', building: '#140504',
    route: '#E05A4B', routeCase: '#000000', me: '#E05A4B'
  }
}

const POLY = ['match', ['geometry-type'], ['Polygon', 'MultiPolygon'], true, false]
const LINE = ['match', ['geometry-type'], ['LineString', 'MultiLineString'], true, false]
const zoomed = (a: number, b: number) => ['interpolate', ['linear'], ['zoom'], 12, a, 17, b]

// Layers over the Protomaps basemap (v4 tile schema), then the routes and
// the camper's position. Same ids in every theme, so a theme change only
// swaps paint values.
export function campMapLayers(p: Palette): Layer[] {
  return [
    { id: 'bg', type: 'background', paint: { 'background-color': p.land } },
    {
      id: 'park', type: 'fill', source: 'base', 'source-layer': 'landuse',
      filter: ['all', POLY, ['in', ['get', 'kind'], ['literal', ['national_park', 'park', 'nature_reserve', 'protected_area']]]],
      paint: { 'fill-color': p.park }
    },
    {
      id: 'wood', type: 'fill', source: 'base', 'source-layer': 'landuse',
      filter: ['all', POLY, ['in', ['get', 'kind'], ['literal', ['forest', 'wood', 'scrub', 'grassland', 'meadow', 'heath']]]],
      paint: { 'fill-color': p.wood }
    },
    { id: 'water', type: 'fill', source: 'base', 'source-layer': 'water', filter: POLY, paint: { 'fill-color': p.water } },
    {
      id: 'stream', type: 'line', source: 'base', 'source-layer': 'water', filter: LINE,
      paint: { 'line-color': p.stream, 'line-width': zoomed(0.6, 2) }
    },
    { id: 'building', type: 'fill', source: 'base', 'source-layer': 'buildings', filter: POLY, paint: { 'fill-color': p.building } },
    {
      id: 'road-case', type: 'line', source: 'base', 'source-layer': 'roads',
      filter: ['!=', ['get', 'kind'], 'path'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': p.roadCase, 'line-width': zoomed(2.5, 9) }
    },
    {
      id: 'road', type: 'line', source: 'base', 'source-layer': 'roads',
      filter: ['!=', ['get', 'kind'], 'path'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': p.road, 'line-width': zoomed(1.5, 7) }
    },
    {
      id: 'path', type: 'line', source: 'base', 'source-layer': 'roads',
      filter: ['==', ['get', 'kind'], 'path'],
      paint: { 'line-color': p.path, 'line-width': zoomed(0.8, 1.8), 'line-dasharray': [2, 1.5] }
    },
    {
      id: 'route-case', type: 'line', source: 'routes',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': p.routeCase, 'line-width': zoomed(6, 10) }
    },
    {
      id: 'route', type: 'line', source: 'routes', filter: ['==', ['get', 'i'], 0],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': p.route, 'line-width': zoomed(3.5, 6) }
    },
    // A second route on the same day is dashed.
    {
      id: 'route-2', type: 'line', source: 'routes', filter: ['>', ['get', 'i'], 0],
      paint: { 'line-color': p.route, 'line-width': zoomed(3.5, 6), 'line-dasharray': [1.6, 1.2] }
    },
    {
      id: 'me-acc', type: 'fill', source: 'me',
      paint: { 'fill-color': p.me, 'fill-opacity': 0.14, 'fill-outline-color': p.me }
    }
  ] as Layer[]
}

const EMPTY = { type: 'FeatureCollection', features: [] } as const

export function campMapStyle(p: Palette, tilesUrl: string): Style {
  return {
    version: 8,
    sources: {
      base: { type: 'vector', url: `pmtiles://${new URL(tilesUrl, location.origin).href}` },
      routes: { type: 'geojson', data: EMPTY },
      me: { type: 'geojson', data: EMPTY }
    },
    layers: campMapLayers(p)
  } as Style
}

// The GPS accuracy as a circle (metres), for the me-acc layer.
export function accuracyCircle([lng, lat]: LngLat, metres: number) {
  const n = 48
  const dLat = metres / 111_320
  const dLng = dLat / Math.cos((lat * Math.PI) / 180)
  const ring: LngLat[] = []
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * 2 * Math.PI
    ring.push([lng + dLng * Math.cos(a), lat + dLat * Math.sin(a)])
  }
  return { type: 'Feature' as const, properties: {}, geometry: { type: 'Polygon' as const, coordinates: [ring] } }
}
