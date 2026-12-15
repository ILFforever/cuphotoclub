<script setup lang="ts">
// The Trails tab's map: each route of the chosen day drawn on OpenStreetMap data of the park, with its stops
// and the camper's own position from the phone's GPS. Everything it needs (MapLibre and
// /events/phukradueng-2026/park-map.json, made by scripts/camp-map-data.mjs) is kept by the camp service
// worker, so it keeps working on the plateau with no signal. No map tiles are fetched: the map is drawn
// from that one file. Client only (wrapped in <ClientOnly> by Trails.vue).
import type { Map as MlMap, Marker, GeolocateControl, GeoJSONSource, LngLatBoundsLike } from 'maplibre-gl'
import type { CampRoute } from '~~/shared/camp2026'
import type { CampLang } from '~/composables/useCamp'

// GeoJSON types as maplibre declares them, so the build needs no separate types package.
type FeatureCollection = Extract<Parameters<GeoJSONSource['setData']>[0], { type: 'FeatureCollection' }>
type Feature = FeatureCollection['features'][number]

type Pt = [number, number]
interface ParkMap {
  attribution: string
  bounds: [number, number, number, number]
  base: FeatureCollection
  pois: { k: string, th: string, en: string, at: Pt }[]
  routes: Record<string, { legs: Pt[][], approx: number[], stops: (Pt | null)[], placed: number[], km: number }>
}

const CAMP_PARK_MAP_URL = '/events/phukradueng-2026/park-map.json'

const props = defineProps<{ routes: CampRoute[], lang: CampLang }>()
const { t } = useI18n()

const box = ref<HTMLElement | null>(null)
const el = ref<HTMLElement | null>(null)
const state = ref<'loading' | 'ready' | 'failed'>('loading')
const full = ref(false)
const locating = ref<'off' | 'wait' | 'on' | 'denied'>('off')
// Satellite photos: an online extra over the offline map. 'lost' when there's no signal or the photos fail.
const sat = ref<'off' | 'wait' | 'on' | 'lost'>('off')
const redMode = ref(false)
const anyPlaced = computed(() => props.routes.some(r => data?.routes[r.id]?.placed.length))

let ml: typeof import('maplibre-gl') | null = null
let map: MlMap | null = null
let data: ParkMap | null = null
let geo: GeolocateControl | null = null
let markers: { m: Marker, label: HTMLElement, rank: number, poi: boolean }[] = []
let observer: MutationObserver | null = null
let touch = false

// ── Satellite photos ──
// Sentinel-2 cloudless by EOX: free for non-commercial use (CC BY-NC-SA 4.0) with this credit. About 10 m a
// pixel, so it shows forest, meadows and cliff edges, not single paths. Never cached: it needs signal.
const SAT_TILES = 'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2021_3857/default/g/{z}/{y}/{x}.jpg'
const SAT_CREDIT = 'https://s2maps.eu'
// Layers the photos replace; paths, routes and stops stay on top.
const BASE_FILLS = ['wood', 'water', 'stream', 'building', 'road', 'track']
let satTimer: ReturnType<typeof setTimeout> | null = null
let satErrors = 0

function satLook(theme: string) {
  // Dimmer photos at dusk and night so the page doesn't glare.
  return theme === 'day' ? { 'raster-brightness-max': 1, 'raster-saturation': 0 } : { 'raster-brightness-max': theme === 'dusk' ? 0.75 : 0.55, 'raster-saturation': -0.3 }
}

function showSat(on: boolean) {
  if (!map?.isStyleLoaded()) return
  if (on && !map.getSource('sat')) {
    map.addSource('sat', { type: 'raster', tiles: [SAT_TILES], tileSize: 256, maxzoom: 16 })
    map.addLayer({ id: 'sat', type: 'raster', source: 'sat', paint: satLook(palette().theme) }, 'path')
  }
  if (map.getLayer('sat')) map.setLayoutProperty('sat', 'visibility', on ? 'visible' : 'none')
  for (const id of BASE_FILLS) map.setLayoutProperty(id, 'visibility', on ? 'none' : 'visible')
  restyle()
}

function setSat(on: boolean) {
  if (satTimer) clearTimeout(satTimer)
  if (!on) { sat.value = 'off'; showSat(false); return }
  if (!navigator.onLine) { sat.value = 'lost'; return }
  sat.value = 'wait'
  satErrors = 0
  showSat(true)
  // No photo in 12 s: treat it as no signal and stay on the offline map.
  satTimer = setTimeout(() => { if (sat.value === 'wait') loseSat() }, 12000)
}

function loseSat() {
  if (satTimer) clearTimeout(satTimer)
  sat.value = 'lost'
  showSat(false)
}

function onOffline() { if (sat.value === 'on' || sat.value === 'wait') loseSat() }

// ── Colours: from the camp page's own palette, so day, dusk, dark and red all follow. ──

const WATER: Record<string, [string, string]> = {
  day: ['#D4E4EE', '#8FB6D0'],
  dusk: ['#29343C', '#4A6272'],
  dark: ['#1A262E', '#3A5060'],
  red: ['#160403', '#4A1812']
}

function palette() {
  const root = box.value!.closest('.camp') ?? box.value!
  const cs = getComputedStyle(root)
  const v = (n: string) => cs.getPropertyValue(n).trim()
  const theme = (['red', 'dark', 'dusk'].find(x => root.classList.contains(`camp--${x}`)) ?? 'day')
  const [water, stream] = WATER[theme]!
  return {
    bg: v('--bg'), ink: v('--ink'), sub: v('--sub'), line: v('--line'), band: v('--band'),
    wood: v('--trail-bg'), trail: v('--trail'), road: v('--tool-line'), other: v('--trail-line'),
    route: v('--accent'), water, stream, red: theme === 'red', theme
  }
}

function style(c: ReturnType<typeof palette>) {
  return {
    version: 8 as const,
    sources: {
      base: { type: 'geojson' as const, data: data!.base },
      other: { type: 'geojson' as const, data: routeData(false) },
      route: { type: 'geojson' as const, data: routeData(true) }
    },
    layers: [
      { id: 'bg', type: 'background' as const, paint: { 'background-color': c.bg } },
      { id: 'wood', type: 'fill' as const, source: 'base', filter: ['==', ['get', 'k'], 'wood'], paint: { 'fill-color': c.wood } },
      { id: 'water', type: 'fill' as const, source: 'base', filter: ['==', ['get', 'k'], 'water'], paint: { 'fill-color': c.water } },
      { id: 'stream', type: 'line' as const, source: 'base', filter: ['==', ['get', 'k'], 'stream'], paint: { 'line-color': c.stream, 'line-width': 1.2 } },
      { id: 'building', type: 'fill' as const, source: 'base', filter: ['==', ['get', 'k'], 'building'], minzoom: 14, paint: { 'fill-color': c.line } },
      { id: 'road', type: 'line' as const, source: 'base', filter: ['==', ['get', 'k'], 'road'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': c.road, 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 1.5, 16, 5] } },
      { id: 'track', type: 'line' as const, source: 'base', filter: ['==', ['get', 'k'], 'track'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': c.road, 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 1, 16, 3] } },
      { id: 'path', type: 'line' as const, source: 'base', filter: ['==', ['get', 'k'], 'path'], paint: { 'line-color': c.sub, 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 0.8, 16, 1.6], 'line-dasharray': [2, 1.5], 'line-opacity': 0.7 } },
      { id: 'other', type: 'line' as const, source: 'other', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': c.other, 'line-width': 3 } },
      { id: 'route-case', type: 'line' as const, source: 'route', filter: ['!', ['get', 'approx']], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': c.bg, 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 6, 16, 10] } },
      { id: 'route', type: 'line' as const, source: 'route', filter: ['!', ['get', 'approx']], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': c.route, 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 3, 16, 6] } },
      { id: 'route-approx', type: 'line' as const, source: 'route', filter: ['get', 'approx'], paint: { 'line-color': c.route, 'line-width': 3, 'line-dasharray': [1.5, 1.5] } },
    ]
  }
}

function restyle() {
  if (!map?.isStyleLoaded()) return
  const c = palette()
  redMode.value = c.red
  // Red mode keeps night vision: no photos.
  if (c.red && sat.value !== 'off') { setSat(false); return }
  const photo = sat.value === 'on' || sat.value === 'wait'
  for (const l of style(c).layers) {
    const paint = l.paint as Record<string, unknown>
    for (const [k, v] of Object.entries(paint)) map.setPaintProperty(l.id, k, v)
  }
  if (photo) {
    // Over photos: light paths and a dark edge on the route, so both read on forest and rock.
    map.setPaintProperty('path', 'line-color', '#FFFFFF')
    map.setPaintProperty('path', 'line-opacity', 0.75)
    map.setPaintProperty('other', 'line-color', 'rgba(255,255,255,0.7)')
    map.setPaintProperty('route-case', 'line-color', 'rgba(0,0,0,0.55)')
  }
  if (map.getLayer('sat')) for (const [k, v] of Object.entries(satLook(c.theme))) map.setPaintProperty('sat', k, v)
}

// ── Data for the chosen day ──

const name = (p: { th: string, en: string }) => (props.lang === 'en' && p.en) ? p.en : p.th


function routeData(chosen: boolean): FeatureCollection {
  const ids = new Set(props.routes.map(r => r.id))
  const features: Feature[] = []
  for (const [id, r] of Object.entries(data!.routes)) {
    if (ids.has(id) !== chosen) continue
    r.legs.forEach((leg, i) => features.push({ type: 'Feature', properties: { approx: r.approx.includes(i) }, geometry: { type: 'LineString', coordinates: leg } }))
  }
  return { type: 'FeatureCollection', features }
}

function dayBounds(): LngLatBoundsLike {
  let w = 180, s = 90, e = -180, n = -90
  for (const r of props.routes) {
    for (const leg of data!.routes[r.id]?.legs ?? []) {
      for (const [x, y] of leg) { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y) }
    }
  }
  if (w > e) [w, s, e, n] = data!.bounds
  return [[w, s], [e, n]]
}

const PAD = { top: 48, bottom: 32, left: 32, right: 64 }

function drawStops() {
  for (const x of markers) x.m.remove()
  markers = []
  const seen = new Set<string>()
  props.routes.forEach((r, ri) => {
    const d = data!.routes[r.id]
    if (!d) return
    r.stops.forEach((s, i) => {
      const at = d.stops[i]
      if (!at) return
      const key = at.join()
      if (seen.has(key)) return
      seen.add(key)
      const end = i === 0 || i === r.stops.length - 1
      const node = document.createElement('div')
      node.className = `tmk${end ? ' tmk--end' : ''}`
      const dot = document.createElement('span')
      dot.className = 'tmk__dot'
      const label = document.createElement('span')
      label.className = 'tmk__lbl'
      label.textContent = `${d.placed.includes(i) ? '~ ' : ''}${s.name[props.lang]}`
      node.append(dot, label)
      const m = new ml!.Marker({ element: node, anchor: 'center' }).setLngLat(at).addTo(map!)
      // Start and end of each route keep their label first; the first route of the day before the second.
      markers.push({ m, label, rank: (end ? 0 : 10) + ri, poi: false })
    })
  })
  // Named places from OpenStreetMap (falls, viewpoints, ponds), shown when zoomed in, never over a stop.
  const near = (a: Pt, b: Pt) => Math.abs(a[0] - b[0]) < 0.0004 && Math.abs(a[1] - b[1]) < 0.0004
  const stopsAt = [...seen].map(k => k.split(',').map(Number) as Pt)
  for (const p of data!.pois) {
    if (p.k === 'food' || stopsAt.some(a => near(a, p.at))) continue
    const node = document.createElement('div')
    node.className = `tpoi tpoi--${p.k}`
    const dot = document.createElement('span')
    dot.className = 'tpoi__dot'
    const label = document.createElement('span')
    label.className = 'tmk__lbl tpoi__lbl'
    label.textContent = name(p)
    node.append(dot, label)
    const m = new ml!.Marker({ element: node, anchor: 'center' }).setLngLat(p.at).addTo(map!)
    markers.push({ m, label, rank: p.k === 'fall' || p.k === 'view' ? 100 : 110, poi: true })
  }
  placeLabels()
}

// Each name goes right of its dot, or left when that side is taken or off the map; failing both it hides,
// so the map never stacks text or runs it under the buttons.
const SIDES = ['is-left', 'is-up', 'is-down', 'is-start', 'is-end']

function placeLabels() {
  if (!el.value) return
  const frame = el.value.getBoundingClientRect()
  const tools = box.value?.querySelector('.tmap__tools')?.getBoundingClientRect()
  const taken: { r: DOMRect, own?: Marker }[] = tools ? [{ r: tools }] : []
  const showPois = map!.getZoom() >= 14
  box.value?.classList.toggle('tmap--pois', showPois)
  // A label may sit next to its own dot, never over another dot, label or the buttons.
  const free = (r: DOMRect, self: Marker) => r.left >= frame.left + 4 && r.right <= frame.right - 4 && r.top >= frame.top && r.bottom <= frame.bottom
    && !taken.some(({ r: o, own }) => own !== self && r.left < o.right + 4 && r.right + 4 > o.left && r.top < o.bottom + 2 && r.bottom + 2 > o.top)
  // Stop dots first, so a place's name never covers one.
  for (const x of markers) if (!x.poi) taken.push({ r: x.m.getElement().getBoundingClientRect(), own: x.m })
  for (const x of [...markers].sort((a, b) => a.rank - b.rank)) {
    x.label.classList.remove('is-hidden', ...SIDES)
    if (x.poi && !showPois) { x.label.classList.add('is-hidden'); continue }
    let r = x.label.getBoundingClientRect()
    // Right, then left, then above or below: centred, then running right or left from the dot (near the map's edges).
    for (const side of ['is-left', 'is-up', 'is-down', 'is-up is-start', 'is-down is-start', 'is-up is-end', 'is-down is-end']) {
      if (free(r, x.m)) break
      x.label.classList.remove(...SIDES)
      x.label.classList.add(...side.split(' '))
      r = x.label.getBoundingClientRect()
    }
    if (!free(r, x.m)) { x.label.classList.remove(...SIDES); x.label.classList.add('is-hidden'); continue }
    taken.push({ r })
  }
}

function showDay(animate: boolean) {
  if (!map) return
  ;(map.getSource('route') as GeoJSONSource | undefined)?.setData(routeData(true))
  ;(map.getSource('other') as GeoJSONSource | undefined)?.setData(routeData(false))
  drawStops()
  map.fitBounds(dayBounds(), { padding: PAD, animate, maxZoom: 15.5 })
}

// ── Controls ──

function zoom(by: number) { map?.easeTo({ zoom: map.getZoom() + by }) }
function fit() { map?.fitBounds(dayBounds(), { padding: PAD, maxZoom: 15.5 }) }
function locate() {
  if (!geo) return
  if (locating.value === 'off' || locating.value === 'denied') locating.value = 'wait'
  geo.trigger()
}

function setFull(on: boolean) {
  full.value = on
  document.documentElement.classList.toggle('tmap-open', on)
  if (on || touch) map?.cooperativeGestures.disable()
  else map?.cooperativeGestures.enable()
  nextTick(() => { map?.resize(); placeLabels() })
}
const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && full.value) setFull(false) }

// ── Set up ──

onMounted(async () => {
  touch = window.matchMedia('(pointer: coarse)').matches
  try {
    const [lib, res] = await Promise.all([
      import('maplibre-gl'),
      fetch(CAMP_PARK_MAP_URL),
      import('maplibre-gl/dist/maplibre-gl.css')
    ])
    if (!res.ok) throw new Error(String(res.status))
    ml = lib
    data = await res.json() as ParkMap
  } catch {
    state.value = 'failed'
    return
  }
  if (!el.value) return
  const [w, s, e, n] = data.bounds
  const M = 0.06
  map = new ml.Map({
    container: el.value,
    style: style(palette()) as never,
    bounds: dayBounds(),
    fitBoundsOptions: { padding: PAD, maxZoom: 15.5 },
    maxBounds: [[w - M, s - M], [e + M, n + M]],
    minZoom: 11,
    maxZoom: 18,
    attributionControl: false,
    // Phones: one finger moves the map, two fingers zoom. Computers: the wheel zooms only with Ctrl or ⌘,
    // so scrolling the page doesn't catch on the map.
    cooperativeGestures: !touch,
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
    locale: {
      'CooperativeGesturesHandler.WindowsHelpText': t('camp.app.mapGestureDesktop', { key: 'Ctrl' }),
      'CooperativeGesturesHandler.MacHelpText': t('camp.app.mapGestureDesktop', { key: '⌘' }),
      'CooperativeGesturesHandler.MobileHelpText': t('camp.app.mapGestureMobile')
    }
  })
  map.touchZoomRotate.disableRotation()
  map.keyboard.disableRotation()

  // The phone's own GPS: works with no signal. The control's button is ours (below), its dot is styled here.
  geo = new ml.GeolocateControl({ positionOptions: { enableHighAccuracy: true }, trackUserLocation: true, showAccuracyCircle: true, fitBoundsOptions: { maxZoom: 16 } })
  map.addControl(geo)
  geo.on('geolocate', () => { locating.value = 'on' })
  geo.on('trackuserlocationend', () => { if (locating.value === 'on') locating.value = 'off' })
  geo.on('error', (err: { code?: number }) => { locating.value = err?.code === 1 ? 'denied' : 'off' })

  map.on('load', () => {
    state.value = 'ready'
    // After the buttons are on the page, so names keep clear of them.
    nextTick(drawStops)
  })
  map.on('moveend', placeLabels)
  map.on('resize', placeLabels)
  map.on('sourcedata', (e) => {
    if (e.sourceId === 'sat' && e.tile && sat.value === 'wait') { if (satTimer) clearTimeout(satTimer); sat.value = 'on' }
  })
  map.on('error', (e: { sourceId?: string }) => {
    if (e.sourceId === 'sat' && sat.value !== 'off' && ++satErrors >= 4 && sat.value === 'wait') loseSat()
  })
  window.addEventListener('offline', onOffline)
  // Follow the page's colour changes (time of day, the colour menu, red mode).
  const root = box.value?.closest('.camp')
  if (root) {
    observer = new MutationObserver(() => requestAnimationFrame(restyle))
    observer.observe(root, { attributes: true, attributeFilter: ['class'] })
  }
  window.addEventListener('keydown', onKey)
})

watch(() => props.routes.map(r => r.id).join(), () => showDay(true))
watch(() => props.lang, () => drawStops())

onBeforeUnmount(() => {
  observer?.disconnect()
  window.removeEventListener('keydown', onKey)
  window.removeEventListener('offline', onOffline)
  if (satTimer) clearTimeout(satTimer)
  document.documentElement.classList.remove('tmap-open')
  map?.remove()
  map = null
})
</script>

<template>
  <section ref="box" class="tmap" :class="{ 'tmap--full': full, 'tmap--failed': state === 'failed' }" :aria-label="t('camp.app.mapTitle')">
    <div class="tmap__frame">
      <div ref="el" class="tmap__map" />
      <p v-if="state === 'loading'" class="tmap__wait r-sub">{{ t('camp.app.mapLoading') }}</p>
      <div v-if="state === 'ready'" class="tmap__tools">
        <button type="button" class="tbtn" :aria-label="full ? t('camp.app.mapClose') : t('camp.app.mapExpand')" :aria-pressed="full" @click="setFull(!full)">
          <svg v-if="!full" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" /></svg>
          <svg v-else viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
        </button>
        <div class="tgrp">
          <button type="button" class="tbtn" :aria-label="t('camp.app.mapZoomIn')" @click="zoom(1)">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
          </button>
          <button type="button" class="tbtn" :aria-label="t('camp.app.mapZoomOut')" @click="zoom(-1)">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14" /></svg>
          </button>
        </div>
        <div class="tgrp">
          <button type="button" class="tbtn" :class="{ 'is-on': locating === 'on', 'is-wait': locating === 'wait' }" :aria-label="t('camp.app.mapLocate')" @click="locate">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 11 19-9-9 19-2-8-8-2z" /></svg>
          </button>
          <button type="button" class="tbtn" :aria-label="t('camp.app.mapFit')" @click="fit">
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="19" r="2.5" /><circle cx="18" cy="5" r="2.5" /><path d="M8.5 19H15a3.5 3.5 0 0 0 0-7H9a3.5 3.5 0 0 1 0-7h6.5" /></svg>
          </button>
        </div>
        <button v-if="!redMode" type="button" class="tbtn tbtn--sat" :class="{ 'is-on': sat === 'on', 'is-wait': sat === 'wait' }" :aria-label="t('camp.app.mapSat')" :aria-pressed="sat === 'on' || sat === 'wait'" :title="t('camp.app.mapSat')" @click="setSat(sat === 'off' || sat === 'lost')">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 9 5-9 5-9-5 9-5z" /><path d="m3 13 9 5 9-5" /></svg>
        </button>
      </div>
      <p v-if="locating === 'denied'" class="tmap__note" role="status">{{ t('camp.app.mapLocDenied') }}</p>
      <p v-else-if="sat === 'lost'" class="tmap__note" role="status">{{ t('camp.app.mapSatLost') }}</p>
    </div>
    <p class="tmap__foot r-sub">
      <span v-if="anyPlaced">{{ t('camp.app.mapApprox') }} · </span>
      <a class="tmap__credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">{{ t('camp.app.mapCredit') }}</a>
      <template v-if="sat === 'on' || sat === 'wait'">
        · <a class="tmap__credit" :href="SAT_CREDIT" target="_blank" rel="noopener">{{ t('camp.app.mapSatCredit') }}</a>
      </template>
    </p>
  </section>
</template>

<style scoped>
.tmap { padding: 0 0 4px; }
.tmap--failed { display: none; }
/* Shorter on phones so the route below peeks above the tab bar and reads as scrollable. */
.tmap__frame { position: relative; height: min(40vh, 400px); min-height: 280px; background: var(--band); overflow: hidden; }
@media (min-width: 720px) { .tmap__frame { height: min(56vh, 460px); min-height: 320px; } }
.tmap__map { position: absolute; inset: 0; }
.tmap__wait { position: absolute; inset: 0; display: grid; place-items: center; margin: 0; }
.tmap__foot { margin: 0; padding: 8px 16px 0; font-size: 13px; }
.tmap__foot .tmap__credit { color: var(--sub); text-decoration: underline; text-decoration-color: var(--line); text-underline-offset: 3px; }
.tmap__note {
  position: absolute; left: 12px; right: 64px; bottom: 12px; margin: 0; padding: 8px 12px;
  background: var(--bg); color: var(--ink); border: 1px solid var(--line); border-radius: 8px; font-size: 13px;
}

/* Buttons: the page's own, not the map library's, so they follow every colour scheme. */
.tmap__tools { position: absolute; top: 12px; right: 12px; display: flex; flex-direction: column; gap: 8px; }
.tgrp { display: flex; flex-direction: column; border-radius: 10px; overflow: hidden; box-shadow: 0 0 0 1px var(--line), 0 1px 3px rgb(0 0 0 / 0.12); }
.tbtn {
  width: 40px; height: 40px; display: grid; place-items: center; padding: 0; border: 0;
  background: var(--bg); color: var(--ink); cursor: pointer;
}
.tmap__tools > .tbtn { border-radius: 10px; box-shadow: 0 0 0 1px var(--line), 0 1px 3px rgb(0 0 0 / 0.12); }
.tgrp .tbtn + .tbtn { border-top: 1px solid var(--line); }
.tbtn:hover { background: var(--band); }
.tbtn:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
.tbtn svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.tbtn.is-on { color: var(--accent); }
.tbtn.is-on svg { fill: currentColor; }
.tbtn--sat { border-radius: 10px; box-shadow: 0 0 0 1px var(--line), 0 1px 3px rgb(0 0 0 / 0.12); }
.tbtn--sat.is-on svg { fill: none; }
.tbtn--sat.is-on { box-shadow: 0 0 0 1.5px var(--accent), 0 1px 3px rgb(0 0 0 / 0.12); }
.tbtn.is-wait svg { animation: tmap-pulse 1s ease-in-out infinite; }
@keyframes tmap-pulse { 50% { opacity: 0.35; } }

/* Full screen: over the page, with normal one-finger panning. */
.tmap--full { position: fixed; inset: 0; z-index: 80; padding: 0; background: var(--bg); display: flex; flex-direction: column; }
.tmap--full .tmap__frame { flex: 1; height: auto; min-height: 0; }
.tmap--full .tmap__tools { top: calc(12px + env(safe-area-inset-top, 0px)); }
.tmap--full .tmap__foot { padding: 6px 16px calc(6px + env(safe-area-inset-bottom, 0px)); }

/* Stops: a dot on the route and its name. */
.tmap :deep(.tmk) { width: 14px; height: 14px; pointer-events: none; }
.tmap :deep(.tmk__dot) { position: absolute; inset: 0; border-radius: 50%; background: var(--accent); box-shadow: 0 0 0 2px var(--bg); }
.tmap :deep(.tmk--end .tmk__dot) { background: var(--bg); box-shadow: inset 0 0 0 4px var(--accent), 0 0 0 2px var(--bg); }
.tmap :deep(.tmk__lbl) {
  padding: 2px 8px; border-radius: 6px; background: var(--bg); color: var(--ink);
  font: 500 13px/1.4 var(--text); white-space: nowrap; box-shadow: 0 0 0 1px var(--line), 0 1px 2px rgb(0 0 0 / 0.1);
  position: absolute; top: 50%; left: 22px; transform: translateY(-50%);
}
.tmap :deep(.tmk__lbl.is-left) { left: auto; right: 22px; }
.tmap :deep(.tmk__lbl.is-up), .tmap :deep(.tmk__lbl.is-down) { left: 50%; right: auto; transform: translateX(-50%); }
.tmap :deep(.tmk__lbl.is-up) { top: auto; bottom: 20px; }
.tmap :deep(.tmk__lbl.is-down) { top: 20px; }
.tmap :deep(.tmk__lbl.is-start) { left: -4px; right: auto; transform: none; }
.tmap :deep(.tmk__lbl.is-end) { left: auto; right: 0; transform: none; }
.tmap :deep(.tmk__lbl.is-hidden) { visibility: hidden; }

/* Named places: a small ring, shown only when zoomed in. */
.tmap :deep(.tpoi) { width: 10px; height: 10px; pointer-events: none; display: none; }
.tmap--pois :deep(.tpoi) { display: block; }
.tmap :deep(.tpoi__dot) { position: absolute; inset: 0; border-radius: 50%; background: var(--bg); box-shadow: inset 0 0 0 2px var(--trail); }
.tmap :deep(.tpoi__lbl) { left: 16px; font-weight: 400; font-size: 12px; color: var(--sec); box-shadow: none; background: color-mix(in srgb, var(--bg) 85%, transparent); padding: 0 4px; }
.tmap :deep(.tpoi__lbl.is-left) { left: auto; right: 16px; }
.tmap :deep(.tpoi__lbl.is-up) { bottom: 14px; }
.tmap :deep(.tpoi__lbl.is-down) { top: 14px; }

/* The library's own pieces: the location dot and the two-finger hint. */
.tmap :deep(.maplibregl-ctrl-top-right), .tmap :deep(.maplibregl-ctrl-bottom-right) { display: none; }
.tmap :deep(.maplibregl-user-location-dot), .tmap :deep(.maplibregl-user-location-dot::before) { background-color: var(--accent); }
.tmap :deep(.maplibregl-user-location-dot::after) { border-color: var(--bg); }
.tmap :deep(.maplibregl-user-location-accuracy-circle) { background-color: color-mix(in srgb, var(--accent) 18%, transparent); }
.tmap :deep(.maplibregl-cooperative-gesture-screen) { background: rgb(0 0 0 / 0.55); color: #fff; font: 500 16px/1.4 var(--text); padding: 24px; text-align: center; }
.camp--red .tmap :deep(.maplibregl-cooperative-gesture-screen) { color: var(--ink); background: rgb(0 0 0 / 0.8); }

@media (min-width: 720px) {
  .tmap { padding: 4px 16px; }
  .tmap__frame { border-radius: 12px; box-shadow: 0 0 0 1px var(--line); }
  .tmap__foot { padding: 8px 0 0; }
  .tmap--full { padding: 0; }
  .tmap--full .tmap__frame { border-radius: 0; box-shadow: none; }
  .tmap--full .tmap__foot { padding: 6px 16px; }
}
</style>

<style>
html.tmap-open { overflow: hidden; }
</style>
