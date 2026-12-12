<script setup lang="ts">
// During camp: what's on now, what's next, and what's left today.
import type { CampAp } from '~~/shared/camp2026'
import { CAMP_DAYS, CAMP_LIGHTS_OUT, toMinutes } from '~~/shared/camp2026'
import type { CampLang } from '~/composables/useCamp'

const props = defineProps<{ ap: CampAp, now: number, lang: CampLang, staff?: boolean }>()
const { t } = useI18n()

const day = computed(() => defaultCampDay(props.now))
const inLabel = (minutes: number) => campIn(t, minutes)
const view = computed(() => buildCampDay(props.ap, day.value, { at: props.now, lang: props.lang, staff: !!props.staff }))

const later = computed(() => {
  const v = view.value
  const after = v.next ? v.items.indexOf(v.next) + 1 : v.items.length
  return v.items.slice(after).filter(i => i.status === 'upcoming')
})

const tomorrow = computed(() => {
  const d = nextCampDay(day.value)
  if (!d) return null
  const first = buildCampDay(props.ap, d, { at: props.now, lang: props.lang, staff: false }).items[0]
  return first ? { n: CAMP_DAYS[d].n, item: first } : null
})

// Power on the plateau goes off at 22:00 (Day 1 to Day 4 nights).
const lights = computed(() => {
  const v = view.value
  if (v.relation !== 'today' || !['d1', 'd2', 'd3', 'd4'].includes(v.day)) return null
  const left = toMinutes(CAMP_LIGHTS_OUT) - v.nowMin
  if (left <= 0) return t('camp.app.lightsOutDone')
  if (left <= 60) return t('camp.app.lightsOut', { n: left })
  return null
})
</script>

<template>
  <div>
    <section class="band">
      <p class="k">{{ t('camp.app.day', { n: CAMP_DAYS[day].n }) }}</p>
      <p v-if="view.delayMinutes" class="late">
        {{ t(view.delayMinutes > 0 ? 'camp.app.late' : 'camp.app.early', { n: Math.abs(view.delayMinutes) }) }}
      </p>

      <article v-if="view.current" class="card card--now">
        <p class="card__k">
          {{ t('camp.app.now') }}
          <span class="num">· {{ t('camp.app.minLeft', { n: view.current.endMin - view.nowMin }) }}</span>
        </p>
        <h2 class="card__title">{{ view.current.text.title }}</h2>
        <p class="card__meta num">
          {{ view.current.shownStart }}–{{ view.current.shownEnd }}
          <template v-if="view.current.text.place"> · {{ view.current.text.place }}</template>
        </p>
        <p v-if="view.current.text.detail" class="card__detail">{{ view.current.text.detail }}</p>
        <p v-if="view.current.text.warning" class="warnline">{{ view.current.text.warning }}</p>
      </article>
      <p v-else-if="!view.ended && view.next" class="between">{{ t('camp.app.between') }}</p>

      <article v-if="view.next" class="card">
        <p class="card__k">
          {{ t('camp.app.next') }}
          <span class="num">· {{ inLabel(view.next.startMin - view.nowMin) }}</span>
        </p>
        <h2 class="card__title">{{ view.next.text.title }}</h2>
        <p class="card__meta num">
          {{ view.next.shownStart }}<template v-if="view.next.shownEnd">–{{ view.next.shownEnd }}</template>
          <template v-if="view.next.text.place"> · {{ view.next.text.place }}</template>
        </p>
        <p v-if="view.next.text.warning" class="warnline">{{ view.next.text.warning }}</p>
      </article>

      <p v-if="view.ended || (!view.current && !view.next)" class="done">{{ t('camp.app.dayDone') }}</p>
      <p v-if="lights" class="lights">{{ lights }}</p>
    </section>

    <section v-if="later.length" class="band band--flush">
      <ol class="list">
        <CampRow v-for="i in later" :key="i.key" :item="i" :staff="staff" />
      </ol>
    </section>

    <section v-if="tomorrow" class="band">
      <p class="k">{{ t('camp.app.tomorrow') }} · {{ t('camp.app.day', { n: tomorrow.n }) }}</p>
      <p>{{ t('camp.app.tomorrowFirst', { time: tomorrow.item.shownStart, title: tomorrow.item.text.title }) }}</p>
    </section>
  </div>
</template>

<style scoped>
.band--flush { padding: 0; }
.late { margin: 0.5rem 0; padding: 0.5rem 0.75rem; background: var(--warn-bg); color: var(--warn-ink); font-size: 0.9rem; }
.card { margin-top: 0.9rem; padding: 1rem 1.1rem; border: 1px solid var(--line); border-radius: 12px; }
.card--now { border-color: var(--accent); box-shadow: inset 4px 0 0 var(--accent); }
.card__k { font-size: 0.8rem; font-weight: 600; color: var(--accent); }
.card__k .num { font-weight: 400; color: var(--sub); }
.card__title { font-size: 1.35rem; font-weight: 600; line-height: 1.3; margin: 0.15rem 0 0.25rem; }
.card__meta { color: var(--sub); font-size: 0.92rem; }
.card__detail { margin-top: 0.4rem; font-size: 0.95rem; }
.between, .done { margin-top: 0.9rem; color: var(--sub); }
.lights { margin-top: 0.9rem; padding: 0.55rem 0.8rem; background: var(--band); font-size: 0.92rem; }
</style>
