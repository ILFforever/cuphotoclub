<script setup lang="ts">
// Side view of the Day 1 climb: steep 5.5 km to Lang Pae, then flat to the
// lodging. The pink dot is where the schedule puts the group (time mapped to
// distance along the route), not GPS.
import { CAMP_ROUTES, toMinutes } from '~~/shared/camp2026'

const props = defineProps<{ nowMin: number }>()
const { t } = useI18n()

// x on the drawing for a distance in km (0 → 8, 5.5 → 217, 9 → 350).
function xOf(km: number) {
  return km <= 5.5 ? 8 + (km / 5.5) * 209 : 217 + ((km - 5.5) / 3.5) * 133
}
// The curve's height at x, sampled from the path below.
const CURVE: [number, number][] = [
  [8, 80], [19, 79.4], [30, 78.3], [41, 76.7], [52, 75.1], [63, 72.4], [74, 69.6], [85, 66.6], [96, 63.2],
  [107, 59.8], [118, 55.4], [129, 51.6], [140, 47], [151, 42.5], [162, 37.4], [173, 33.1], [184, 28.5],
  [195, 24.1], [206, 20.4], [217, 18], [350, 16]
]
function yOf(x: number) {
  for (let i = 1; i < CURVE.length; i++) {
    const [x1, y1] = CURVE[i]!
    const [x0, y0] = CURVE[i - 1]!
    if (x <= x1) return y0 + ((x - x0) / (x1 - x0 || 1)) * (y1 - y0)
  }
  return 16
}

// Schedule stops with a time and a distance: 06:30 → 0, 14:00 → 5.5, 16:00 → 9.
const marks = (CAMP_ROUTES.d1?.[0]?.stops ?? [])
  .filter(s => s.time && s.km != null)
  .map(s => ({ min: toMinutes(s.time!), km: s.km! }))

const dot = computed(() => {
  const m = props.nowMin
  if (!marks.length) return null
  let km = 0
  if (m <= marks[0]!.min) km = 0
  else if (m >= marks[marks.length - 1]!.min) km = marks[marks.length - 1]!.km
  else {
    for (let i = 1; i < marks.length; i++) {
      const a = marks[i - 1]!
      const b = marks[i]!
      if (m <= b.min) { km = a.km + ((m - a.min) / (b.min - a.min)) * (b.km - a.km); break }
    }
  }
  const x = xOf(km)
  return { x, y: yOf(x) }
})
// A climbing mascot stands on the trail just ahead of the dot (33×58).
const STICKER_W = 33
const STICKER_H = 58
const sticker = computed(() => {
  if (!dot.value) return null
  const x = Math.min(dot.value.x + 12, 358 - STICKER_W)
  return { x, y: yOf(x + STICKER_W / 2) + 2 - STICKER_H }
})
const id = useId()
const PATH = 'M8 80 C40 79 70 72 100 62 C135 50 165 36 190 26 C202 21 210 19 217 18 L350 16'
</script>

<template>
  <figure class="climb">
    <svg role="img" :aria-label="t('camp.app.profileAria')" viewBox="0 0 358 112" preserveAspectRatio="xMidYMid meet">
      <defs><clipPath :id="id"><rect x="0" y="0" :width="dot?.x ?? 0" height="112" /></clipPath></defs>
      <path :d="`${PATH} L350 84 L8 84 Z`" class="climb__fill" />
      <line x1="8" y1="84" x2="350" y2="84" class="climb__base" />
      <path :d="PATH" class="climb__track" />
      <path :d="PATH" class="climb__done" :clip-path="`url(#${id})`" />
      <circle cx="8" cy="80" r="4" class="climb__stop" />
      <circle cx="217" cy="18" r="4" class="climb__stop" />
      <circle cx="350" cy="16" r="4" class="climb__end" />
      <text x="112" y="76" class="climb__t">{{ t('camp.app.profileSteep') }}</text>
      <text x="300" y="40" class="climb__t" text-anchor="middle">{{ t('camp.app.profileFlat') }}</text>
      <image
        v-if="sticker"
        class="mascot"
        href="/events/phukradueng-2026/mascot-climb.webp"
        :x="sticker.x"
        :y="sticker.y"
        :width="STICKER_W"
        :height="STICKER_H"
        aria-hidden="true"
      />
      <circle v-if="dot" :cx="dot.x" :cy="dot.y" r="6" class="climb__dot" />
      <text x="0" y="104" class="climb__t climb__t--lbl">{{ t('camp.app.profileFoot') }}</text>
      <text x="217" y="104" class="climb__t climb__t--lbl" text-anchor="middle">{{ t('camp.app.profileTop') }}</text>
      <text x="358" y="104" class="climb__t climb__t--lbl climb__t--end" text-anchor="end">{{ t('camp.app.profileEnd') }}</text>
    </svg>
    <figcaption class="r-sub">{{ t('camp.app.profileNote') }}</figcaption>
  </figure>
</template>

<style scoped>
.climb { margin: 14px 0 0; }
.climb svg { display: block; width: 100%; height: auto; max-width: 420px; overflow: visible; }
/* Room above the drawing for the mascot when the dot is near the top. */
.climb { padding-top: 34px; }
:global(.camp--nostick) .climb, :global(.camp--red) .climb { padding-top: 0; }
.climb__fill { fill: var(--trail-bg); }
.climb__base { stroke: var(--trail-line); stroke-width: 1; }
.climb__track { fill: none; stroke: var(--trail-line); stroke-width: 3; stroke-linecap: round; }
.climb__done { fill: none; stroke: var(--trail); stroke-width: 3; stroke-linecap: round; }
.climb__stop { fill: var(--trail); }
.climb__end { fill: var(--bg); stroke: var(--trail); stroke-width: 2; }
.climb__dot { fill: var(--bg); stroke: var(--fill); stroke-width: 3; }
.climb__t { font-family: var(--text); font-size: 12px; fill: var(--sub); }
.climb__t--lbl { font-size: 13px; }
.climb__t--end { fill: var(--ink); font-weight: 600; }
figcaption { margin-top: 6px; }
</style>
