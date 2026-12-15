<script setup lang="ts">
// Side view of one route, drawn from its stops (distances from the schedule,
// not GPS). The climb and the way down slope; the rest are flat.
import type { CampRoute } from '~~/shared/camp2026'
import type { CampLang } from '~/composables/useCamp'

const props = defineProps<{ route: CampRoute, lang: CampLang }>()
const { t } = useI18n()

const stops = computed(() => props.route.stops.filter(s => s.km != null))
const total = computed(() => Math.max(...stops.value.map(s => s.km!), 0.1))
const xOf = (km: number) => 8 + (km / total.value) * 338
const shape = computed(() => (props.route.id === 'climb' ? 'up' : props.route.id === 'down' ? 'down' : 'flat'))

// Height of the line at x: the climb rises over its first 5.5 km, the way down
// falls over its last 5.5 km.
function yOf(x: number) {
  if (shape.value === 'flat') return 30
  const km = ((x - 8) / 338) * total.value
  const steep = 5.5
  if (shape.value === 'up') return km >= steep ? 16 : 60 - (km / steep) * 44
  const from = total.value - steep
  return km <= from ? 16 : 16 + ((km - from) / steep) * 44
}
const line = computed(() => {
  const pts: string[] = []
  for (let x = 8; x <= 346; x += 6) pts.push(`${x},${yOf(x).toFixed(1)}`)
  pts.push(`346,${yOf(346).toFixed(1)}`)
  return pts.join(' ')
})
const area = computed(() => `8,64 ${line.value} 346,64`)

// Label the start, the end, and one stop with a time near the middle.
const mid = computed(() => {
  const list = stops.value.slice(1, -1)
  if (!list.length) return null
  const half = total.value / 2
  return list.reduce((a, s) => (Math.abs(s.km! - half) < Math.abs(a.km! - half) ? s : a))
})
// On a slope the middle label sits under its dot, inside the hill, so it never
// runs into the end label on the bottom line.
const midX = computed(() => (mid.value ? Math.min(Math.max(xOf(mid.value.km!), 70), 270) : 0))
const midY = computed(() => (!mid.value ? 0 : shape.value === 'flat' ? 82 : yOf(xOf(mid.value.km!)) + 20))
const kmText = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1))
const flatLabel = computed(() => (props.lang === 'th' ? 'ราบเกือบตลอดทาง' : 'Flat most of the way'))
</script>

<template>
  <svg
    role="img"
    class="side"
    :aria-label="t('camp.app.routeAria', { title: route.title[lang], km: kmText(total) })"
    viewBox="0 0 358 88"
  >
    <polygon :points="area" class="side__fill" />
    <line x1="8" y1="64" x2="346" y2="64" class="side__base" />
    <polyline :points="line" class="side__line" />
    <text v-if="shape === 'flat'" x="177" y="52" text-anchor="middle" class="side__t">{{ flatLabel }}</text>
    <template v-for="(s, i) in stops" :key="i">
      <circle
        :cx="xOf(s.km!)"
        :cy="yOf(xOf(s.km!))"
        :r="i === 0 || i === stops.length - 1 || s === mid ? 4 : 3"
        :class="i === stops.length - 1 ? 'side__end' : 'side__stop'"
      />
    </template>
    <text x="0" y="82" class="side__t side__t--lbl">{{ stops[0]?.name[lang] }}</text>
    <text v-if="mid" :x="midX" :y="midY" text-anchor="middle" class="side__t side__t--lbl">
      {{ mid.name[lang] }} {{ t('camp.app.km', { n: kmText(mid.km!) }) }}
    </text>
    <text x="358" y="82" text-anchor="end" class="side__t side__t--lbl side__t--end">
      {{ stops[stops.length - 1]?.name[lang] }} {{ t('camp.app.km', { n: kmText(total) }) }}
    </text>
  </svg>
</template>

<style scoped>
.side { display: block; width: 100%; height: auto; max-width: 420px; }
.side__fill { fill: var(--trail-bg); }
.side__base { stroke: var(--trail-line); stroke-width: 1; }
.side__line { fill: none; stroke: var(--trail); stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; }
.side__stop { fill: var(--trail); }
.side__end { fill: var(--bg); stroke: var(--trail); stroke-width: 2; }
.side__t { font-family: var(--text); font-size: 12px; fill: var(--sub); }
.side__t--lbl { font-size: 13px; }
.side__t--end { fill: var(--ink); font-weight: 600; }
</style>
