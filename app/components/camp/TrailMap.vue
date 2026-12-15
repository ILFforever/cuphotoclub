<script setup lang="ts">
// The day's routes on an offline map of the plateau: the route lines along
// the real paths, the stops, and, after a tap, where the camper is (GPS works
// without signal). Client only, loaded lazily by Trails.vue; shown only in
// the ?sep=1 preview for now (App.vue). Map data: scripts/camp-map.mjs.
import type { Map as MlMap, Marker } from 'maplibre-gl'
import type { CampRoute } from '~~/shared/camp2026'
import type { CampLang } from '~/composables/useCamp'
import type { CampMapData, CampMapTheme } from '~/utils/campMap'
import { CAMP_MAP_PALETTES, accuracyCircle, campMapLayers, campMapStyle, loadCampMap } from '~/utils/campMap'

type LngLat = [number, number]
type Bounds = [number, number, number, number]

const props = defineProps<{ routes: CampRoute[], lang: CampLang, theme: CampMapTheme }>()
const { t } = useI18n()

const el = ref<HTMLElement | null>(null)
const state = ref<'loading' | 'ready' | 'none' | 'failed'>('loading')
const gps = ref<'off' | 'waiting' | 'on'>('off')
const msg = ref('')
const moved = ref(false)
const partial = ref<string[]>([])
const palette = computed(() => CAMP_MAP_PALETTES[props.theme])
const vars = computed(() => ({
  '--cmap-land': palette.value.land,
  '--cmap-route': palette.value.route,
  '--cmap-case': palette.value.routeCase,
  '--cmap-me': palette.value.me
}))
const legend = computed(() => (props.routes.length > 1 ? props.routes.map(r => r.title[props.lang]) : []))

let ml: typeof import('maplibre-gl') | null = null
let data: CampMapData | null = null
let map: MlMap | null = null
let stops: Marker[] = []
let meMarker: Marker | null = null
let me: LngLat | null = null
let watchId: number | null = null
const PAD = { top: 36, bottom: 72, left: 32, right: 32 }
const motion = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 600)

const near = (a: LngLat, b: LngLat) => Math.abs(a[0] - b[0]) < 3e-4 && Math.abs(a[1] - b[1]) < 3e-4

function point(routeId: string, stop: number): LngLat | null {
  const f = data?.features.find(f => f.properties.route === routeId && f.properties.stop === stop)
  return f?.geometry.type === 'Point' ? f.geometry.coordinates : null
}

// Stops of the day, once each (two routes can start at the lodging).
function dayStops() {
  const out: { at: LngLat, name: string, kind: 'start' | 'mid' | 'end' }[] = []
  for (const r of props.routes) {
    r.stops.forEach((s, i) => {
      const at = point(r.id, i)
      if (!at || out.some(o => near(o.at, at))) return
      out.push({ at, name: s.name[props.lang], kind: i === 0 ? 'start' : i === r.stops.length - 1 ? 'end' : 'mid' })
    })
  }
  return out
}

// Route lines that matched the OSM paths; the rest show their stops only.
function dayLines() {
  const lines = props.routes.flatMap((r, i) => (data?.features ?? [])
    .filter(f => f.properties.route === r.id && f.geometry.type === 'LineString' && f.properties.ok)
    .map(f => ({ ...f, properties: { i } })))
  partial.value = props.routes.filter(r => !lines.some(l => props.routes[l.properties.i] === r)).map(r => r.title[props.lang])
  return { type: 'FeatureCollection' as const, features: lines }
}

function boundsOf(points: LngLat[]): Bounds | null {
  if (!points.length) return null
  const b: Bounds = [Infinity, Infinity, -Infinity, -Infinity]
  for (const [x, y] of points) {
    b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y)
    b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y)
  }
  return b
}

function dayBounds(): Bounds {
  const pts: LngLat[] = dayStops().map(s => s.at)
  for (const f of dayLines().features) if (f.geometry.type === 'LineString') pts.push(...f.geometry.coordinates)
  return boundsOf(pts) ?? data!.bounds!
}

// Stop markers: a dot on the point, the name beside it in the page's fonts.
function drawStops() {
  if (!map || !ml) return
  stops.forEach(m => m.remove())
  stops = dayStops().map((s) => {
    const node = document.createElement('div')
    node.className = `cmap-stop cmap-stop--${s.kind}`
    node.setAttribute('aria-hidden', 'true')
    const dot = document.createElement('span')
    dot.className = 'cmap-stop__dot'
    const name = document.createElement('span')
    name.className = 'cmap-stop__name'
    name.textContent = s.name
    node.append(dot, name)
    return new ml!.Marker({ element: node, anchor: 'center' }).setLngLat(s.at).addTo(map!)
  })
  declutter()
}

// Names don't overlap: the end, the start, then the stops in between get a
// place; a name flips to the left of its dot, or hides, when there's no room.
function declutter() {
  if (!el.value) return
  const box = el.value.getBoundingClientRect()
  const rank = (n: HTMLElement) => (n.classList.contains('cmap-stop--end') ? 0 : n.classList.contains('cmap-stop--start') ? 1 : 2)
  const nodes = stops.map(m => m.getElement()).sort((a, b) => rank(a) - rank(b))
  const taken = nodes.map(n => n.firstElementChild!.getBoundingClientRect())
  const hits = (r: DOMRect) => taken.some(o => r.left < o.right && r.right > o.left && r.top < o.bottom && r.bottom > o.top)
  const inside = (r: DOMRect) => r.left > box.left + 4 && r.right < box.right - 4 && r.top > box.top && r.bottom < box.bottom
  for (const n of nodes) {
    n.classList.remove('is-left', 'is-hidden')
    const label = n.lastElementChild!
    let r = label.getBoundingClientRect()
    if (!inside(r) || hits(r)) {
      n.classList.add('is-left')
      r = label.getBoundingClientRect()
      if (!inside(r) || hits(r)) {
        n.classList.remove('is-left')
        n.classList.add('is-hidden')
        continue
      }
    }
    taken.push(r)
  }
}

function fitDay(animate: boolean) {
  if (!map) return
  map.fitBounds(dayBounds(), { padding: PAD, maxZoom: 15.5, duration: animate ? motion() : 0 })
  moved.value = false
}

function drawDay(animate: boolean) {
  if (!map) return
  const src = map.getSource('routes') as { setData?: (d: unknown) => void } | undefined
  src?.setData?.(dayLines())
  drawStops()
  fitDay(animate)
}

function inArea([x, y]: LngLat) {
  const b = data?.bounds
  return !!b && x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3]
}

function showMe(accuracy: number) {
  if (!map || !ml || !me) return
  if (!meMarker) {
    const node = document.createElement('div')
    node.className = 'cmap-me'
    node.setAttribute('aria-hidden', 'true')
    meMarker = new ml.Marker({ element: node, anchor: 'center' })
  }
  meMarker.setLngLat(me).addTo(map)
  const src = map.getSource('me') as { setData?: (d: unknown) => void } | undefined
  src?.setData?.({ type: 'FeatureCollection', features: [accuracyCircle(me, Math.min(accuracy, 500))] })
}

function stopWatch() {
  if (watchId != null) navigator.geolocation.clearWatch(watchId)
  watchId = null
}

// First tap asks for the location and keeps following it; later taps bring
// the map back to the camper.
function locate() {
  msg.value = ''
  if (!map) return
  if (me && gps.value === 'on') {
    if (inArea(me)) map.easeTo({ center: me, zoom: Math.max(map.getZoom(), 15), duration: motion() })
    else msg.value = t('camp.app.map.outside')
    return
  }
  if (!('geolocation' in navigator)) {
    msg.value = t('camp.app.map.noGps')
    return
  }
  if (watchId != null) return
  gps.value = 'waiting'
  let first = true
  watchId = navigator.geolocation.watchPosition((pos) => {
    me = [pos.coords.longitude, pos.coords.latitude]
    gps.value = 'on'
    showMe(pos.coords.accuracy)
    if (!first) return
    first = false
    msg.value = ''
    if (inArea(me)) {
      map?.easeTo({ center: me, zoom: Math.max(map.getZoom(), 15), duration: motion() })
      moved.value = true
    } else {
      msg.value = t('camp.app.map.outside')
    }
  }, (err) => {
    if (err.code === err.PERMISSION_DENIED) {
      stopWatch()
      gps.value = 'off'
      msg.value = t('camp.app.map.denied')
    } else if (!me) {
      msg.value = t('camp.app.map.noFix')
    }
  }, { enableHighAccuracy: true, maximumAge: 15_000, timeout: 30_000 })
}

onMounted(async () => {
  try {
    const loaded = await loadCampMap()
    ml = loaded.ml
    data = loaded.data
    if (!data.tiles || !data.bounds || !el.value) {
      state.value = 'none'
      return
    }
    const b = data.bounds
    const m = 0.01
    map = new ml.Map({
      container: el.value,
      style: campMapStyle(palette.value, data.tiles),
      bounds: dayBounds(),
      fitBoundsOptions: { padding: PAD, maxZoom: 15.5 },
      maxBounds: [b[0] - m, b[1] - m, b[2] + m, b[3] + m],
      minZoom: 10,
      maxZoom: 17.5,
      attributionControl: false,
      cooperativeGestures: true,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      locale: {
        'CooperativeGesturesHandler.MobileHelpText': t('camp.app.map.twoFingers'),
        'CooperativeGesturesHandler.WindowsHelpText': t('camp.app.map.ctrlScroll'),
        'CooperativeGesturesHandler.MacHelpText': t('camp.app.map.cmdScroll')
      }
    })
    map.touchZoomRotate.disableRotation()
    map.keyboard.disableRotation()
    map.on('load', () => {
      state.value = 'ready'
      drawDay(false)
    })
    map.on('moveend', declutter)
    map.on('dragstart', () => { moved.value = true })
    map.on('zoomstart', (e) => { if (e.originalEvent) moved.value = true })
  } catch {
    state.value = 'failed'
  }
})

onBeforeUnmount(() => {
  stopWatch()
  map?.remove()
  map = null
})

watch(() => props.routes, () => drawDay(true))
watch(() => props.lang, () => drawStops())
watch(palette, (p) => {
  if (!map || state.value !== 'ready') return
  for (const layer of campMapLayers(p)) {
    for (const [k, v] of Object.entries(('paint' in layer && layer.paint) || {})) map.setPaintProperty(layer.id, k as never, v as never)
  }
})
</script>

<template>
  <section v-if="state !== 'none'" class="cmap" :style="vars" :aria-label="t('camp.app.map.label')">
    <p v-if="state === 'failed'" class="cmap__fail r-sub">{{ t('camp.app.map.failed') }}</p>
    <div v-else class="cmap__frame">
      <div ref="el" class="cmap__canvas" />
      <p v-if="state === 'loading'" class="cmap__loading r-sub">{{ t('camp.app.map.loading') }}</p>
      <div v-if="state === 'ready'" class="cmap__bar">
        <button v-if="moved" type="button" class="cmap__btn" @click="fitDay(true)">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3" /></svg>
          {{ t('camp.app.map.whole') }}
        </button>
        <button type="button" class="cmap__btn cmap__btn--me" :aria-busy="gps === 'waiting'" @click="locate">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3" /><circle cx="12" cy="12" r="7" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3" /></svg>
          {{ gps === 'on' ? t('camp.app.map.center') : gps === 'waiting' ? t('camp.app.map.finding') : t('camp.app.map.locate') }}
        </button>
      </div>
    </div>
    <p v-if="msg" class="cmap__msg" role="status">{{ msg }}</p>
    <ul v-if="legend.length && state === 'ready'" class="cmap__legend">
      <li v-for="(name, i) in legend" :key="name">
        <svg viewBox="0 0 28 8" aria-hidden="true"><path d="M2 4h24" :stroke-dasharray="i ? '5 4' : undefined" /></svg>
        {{ name }}
      </li>
    </ul>
    <p v-for="name in (state === 'ready' ? partial : [])" :key="name" class="r-sub cmap__note">{{ t('camp.app.map.stopsOnly', { name }) }}</p>
    <p class="cmap__attr">
      <span>{{ t('camp.app.map.offline') }}</span>
      <span>
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">{{ t('camp.app.map.osm') }}</a>
        ·
        <a href="https://protomaps.com" target="_blank" rel="noopener">{{ t('camp.app.map.protomaps') }}</a>
      </span>
    </p>
  </section>
</template>

<style scoped>
.cmap { border-bottom: 1px solid var(--line); padding-bottom: 8px; }
.cmap__frame { position: relative; height: clamp(300px, 58vh, 480px); background: var(--cmap-land); }
.cmap__canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
.cmap__loading { position: absolute; inset: 0; display: grid; place-items: center; margin: 0; }
.cmap__fail { padding: 16px; }
.cmap__bar {
  position: absolute;
  left: 12px;
  right: 12px;
  bottom: 12px;
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  pointer-events: none;
}
.cmap__btn {
  pointer-events: auto;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 40px;
  padding: 0 14px 0 12px;
  border: 1px solid var(--line);
  border-radius: 20px;
  background: var(--bg);
  color: var(--ink);
  font: inherit;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  box-shadow: 0 1px 3px rgb(0 0 0 / 0.16);
}
.cmap__btn svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.cmap__btn--me svg { color: var(--cmap-me); }
.cmap__btn[aria-busy='true'] svg { animation: cmap-pulse 1.2s ease-in-out infinite; }
.cmap__btn:focus-visible { outline: 2px solid var(--ink); outline-offset: 2px; }
.cmap__msg { margin: 8px 16px 0; font-size: 14px; color: var(--warn-ink); background: var(--warn-bg); padding: 8px 12px; border-radius: 8px; }
.cmap__legend { list-style: none; margin: 10px 16px 0; padding: 0; display: flex; flex-wrap: wrap; gap: 4px 16px; font-size: 13px; color: var(--sec); }
.cmap__legend li { display: inline-flex; align-items: center; gap: 6px; }
.cmap__legend svg { width: 28px; height: 8px; fill: none; stroke: var(--cmap-route); stroke-width: 3; stroke-linecap: round; }
.cmap__note { margin: 6px 16px 0; }
.cmap__attr { display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin: 8px 16px 0; font-size: 12px; color: var(--sub); }
.camp .cmap__attr a { color: var(--sub); }
/* No shadows on the black of red mode. */
.camp--red .cmap__btn { box-shadow: none; }
@keyframes cmap-pulse { 50% { opacity: 0.35; } }
@media (prefers-reduced-motion: reduce) {
  .cmap__btn[aria-busy='true'] svg { animation: none; }
}
</style>

<!-- Markers are made by MapLibre outside Vue's scope, so these rules are global (cmap- prefix). -->
<style>
.cmap-stop { width: 0; height: 0; }
.cmap-stop__dot {
  position: absolute;
  left: -6px;
  top: -6px;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: var(--cmap-route);
  box-shadow: 0 0 0 2px var(--cmap-case);
}
.cmap-stop--start .cmap-stop__dot, .cmap-stop--end .cmap-stop__dot { left: -8px; top: -8px; width: 16px; height: 16px; }
.cmap-stop--end .cmap-stop__dot { background: var(--cmap-case); border: 4px solid var(--cmap-route); box-sizing: border-box; }
.cmap-stop__name {
  position: absolute;
  left: 12px;
  top: 0;
  transform: translateY(-50%);
  white-space: nowrap;
  font-size: 13px;
  font-weight: 500;
  line-height: 1.2;
  color: var(--ink);
  text-shadow: 0 0 2px var(--cmap-land), 0 0 2px var(--cmap-land), 0 0 3px var(--cmap-land), 0 0 4px var(--cmap-land);
}
.cmap-stop--start .cmap-stop__name, .cmap-stop--end .cmap-stop__name { left: 14px; font-weight: 600; }
.cmap-stop.is-left .cmap-stop__name { left: auto; right: 12px; }
.cmap-stop.is-hidden .cmap-stop__name { visibility: hidden; }
.cmap .maplibregl-cooperative-gesture-screen { font: inherit; font-size: 15px; padding: 16px; }
.camp--red .cmap .maplibregl-cooperative-gesture-screen { color: #E05A4B; background: rgb(0 0 0 / 0.75); }
.cmap-me {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: var(--cmap-me);
  box-shadow: 0 0 0 3px var(--cmap-case);
}
</style>
