<script setup lang="ts">
// During camp: what's on now, the next few things, and two reminders
// (lights off at 22:00, tomorrow's first call). What shows under "now"
// follows the light: the climb on Day 1, sunset at dusk, tomorrow's first
// light after dark.
import type { CampAp, CampTheme } from '~~/shared/camp2026'
import { CAMP_DAYS, CAMP_LIGHTS_OUT, campSun, fromMinutes, toMinutes } from '~~/shared/camp2026'
import type { CampLang, CampMe, CampView } from '~/composables/useCamp'

const props = defineProps<{ ap: CampAp, now: number, lang: CampLang, staff?: boolean, theme: CampTheme | 'red', me: CampMe | null }>()
const emit = defineEmits<{ 'full-day': [], 'toggle-red': [] }>()
const { t } = useI18n()

const day = computed(() => defaultCampDay(props.now))
const view = computed(() => buildCampDay(props.ap, day.value, { at: props.now, lang: props.lang, staff: !!props.staff }))
const date = computed(() => CAMP_DAYS[day.value].date)
const sun = computed(() => campSun(date.value))

// The big line: what's on now, or else what starts next.
const lead = computed<{ label: string, item: CampView } | null>(() => {
  const v = view.value
  if (v.current) return { label: t('camp.app.now'), item: v.current }
  if (v.next && v.relation === 'today') return { label: campIn(t, v.next.startMin - v.nowMin), item: v.next }
  return null
})
const upNext = computed(() => {
  const v = view.value
  const from = lead.value ? v.items.indexOf(lead.value.item) + 1 : 0
  return v.items.slice(from).filter(i => i.status === 'upcoming' && i !== lead.value?.item).slice(0, 3)
})

const meLine = computed(() => {
  const parts: string[] = []
  const me = props.me
  if (me?.name) {
    parts.push(me.group === 'staff'
      ? t('camp.app.meStaff', { name: me.name })
      : me.group ? t('camp.app.meLine', { name: me.name, group: me.group }) : me.name)
  }
  parts.push(t('camp.app.day', { n: CAMP_DAYS[day.value].n }))
  parts.push(campDateLabel(date.value, props.lang, { weekday: 'long', day: 'numeric', month: 'short' }))
  return parts.join(' · ')
})

const nowMin = computed(() => view.value.nowMin)
// Day 1: the climb, from the foot of the trail at 06:30 to the lodging.
const showClimb = computed(() => day.value === 'd1' && view.value.relation === 'today' && nowMin.value >= toMinutes('06:00') && nowMin.value <= toMinutes('16:30'))
const showSunset = computed(() => props.theme === 'dusk' && nowMin.value < sun.value.lastLight && nowMin.value > toMinutes('12:00'))
const sunsetLine = computed(() => {
  const left = sun.value.sunset - nowMin.value
  const at = t('camp.app.sunset', { time: fromMinutes(sun.value.sunset) })
  return left > 0 ? `${at} · ${campIn(t, left)}` : at
})
const tomorrowSun = computed(() => {
  const d = nextCampDay(day.value)
  return d ? campSun(CAMP_DAYS[d].date) : null
})
const showTomorrowLight = computed(() => (props.theme === 'dark' || props.theme === 'red') && nowMin.value > toMinutes('12:00') && !!tomorrowSun.value)

// A night shoot gets a shortcut to red mode.
const isNightShoot = (i: CampView) => i.kind === 'shoot' && i.startMin >= sun.value.lastLight

// Power on the plateau goes off at 22:00 (Day 1 to Day 4 nights).
const lights = computed(() => {
  const v = view.value
  if (v.relation !== 'today' || !['d1', 'd2', 'd3', 'd4'].includes(v.day)) return null
  const left = toMinutes(CAMP_LIGHTS_OUT) - v.nowMin
  return { time: CAMP_LIGHTS_OUT, left: left > 0 ? campIn(t, left) : t('camp.app.lightsOutDone') }
})
const tomorrow = computed(() => {
  const d = nextCampDay(day.value)
  if (!d) return null
  const first = buildCampDay(props.ap, d, { at: props.now, lang: props.lang, staff: false }).items[0]
  return first ?? null
})
</script>

<template>
  <div>
    <p v-if="view.delayMinutes" class="late" role="status">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" /><path d="M12 9v4M12 17h.01" /></svg>
      <span>{{ t(view.delayMinutes > 0 ? 'camp.app.late' : 'camp.app.early', { n: Math.abs(view.delayMinutes) }) }}</span>
      <CampSticker name="flex" :h="52" class="stk-flex" />
    </p>

    <section class="now" aria-labelledby="today-now">
      <p class="r-meta">{{ meLine }}</p>
      <template v-if="lead">
        <h2 id="today-now" class="now__k">{{ lead.label }}</h2>
        <p class="now__title">{{ lead.item.text.title }}</p>
        <p class="now__time num">
          {{ lead.item.shownStart }}<template v-if="lead.item.shownEnd">–{{ lead.item.shownEnd }}</template>
        </p>
        <p v-if="lead.item.text.place" class="r-sec">{{ lead.item.text.place }}</p>
        <p v-if="lead.item.text.detail" class="r-sub now__detail">{{ lead.item.text.detail }}</p>
        <p v-if="lead.item.text.warning" class="warnline">{{ lead.item.text.warning }}</p>
      </template>
      <h2 v-else id="today-now" class="now__k">{{ t('camp.app.dayDone') }}</h2>

      <CampClimb v-if="showClimb" :now-min="nowMin" />

      <template v-if="showSunset">
        <p class="now__sun">{{ sunsetLine }}</p>
        <p class="r-flv">{{ t('camp.app.skyUntil', { time: fromMinutes(sun.lastLight) }) }}</p>
      </template>
      <p v-else-if="showTomorrowLight && tomorrowSun" class="r-flv now__flv">
        {{ t('camp.app.tomorrowLight', { first: fromMinutes(tomorrowSun.firstLight), rise: fromMinutes(tomorrowSun.sunrise) }) }}
      </p>
    </section>

    <section v-if="upNext.length" class="sec" aria-labelledby="today-next">
      <h2 id="today-next" class="r-lbl">{{ t('camp.app.next') }}</h2>
      <ul class="rows">
        <li v-for="i in upNext" :key="i.key" class="nx">
          <span class="nx__time num">
            {{ i.shownStart }}
            <s v-if="i.delayed" class="nx__was">{{ i.start }}</s>
          </span>
          <span>
            <span class="nx__title">{{ i.text.title }}</span>
            <span v-if="i.text.place || i.shownEnd" class="r-sec nx__sub">
              {{ [i.text.place, i.shownEnd ? t('camp.app.until', { time: i.shownEnd }) : ''].filter(Boolean).join(' · ') }}
            </span>
            <span v-if="i.text.warning" class="warnline">{{ i.text.warning }}</span>
            <button v-if="isNightShoot(i) && theme !== 'red'" type="button" class="pill nx__pill" @click="emit('toggle-red')">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" /></svg>
              {{ t('camp.app.redForShoot') }}
            </button>
          </span>
        </li>
      </ul>
      <button type="button" class="link" @click="emit('full-day')">
        <span>{{ t('camp.app.fullDay') }}</span>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 18 6-6-6-6" /></svg>
      </button>
    </section>

    <section v-if="lights || tomorrow" class="remind" :aria-label="t('camp.app.tomorrow')">
      <div v-if="lights" class="remind__row">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" /></svg>
        <span class="remind__t">{{ t('camp.app.lightsOutRow', { time: lights.time }) }}</span>
        <span class="r-sec num">{{ lights.left }}</span>
        <CampSticker v-if="theme === 'dusk' || theme === 'dark'" name="sleep" :h="71" class="stk-sleep" />
      </div>
      <div v-if="tomorrow" class="remind__row">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2v8M4.93 10.93l1.41 1.41M2 18h2M20 18h2M19.07 10.93l-1.41 1.41M22 22H2M8 6l4-4 4 4M16 18a4 4 0 0 0-8 0" /></svg>
        <span class="remind__t">
          {{ t('camp.app.tomorrowStart', { time: tomorrow.shownStart, title: tomorrow.text.title }) }}
          <span v-if="tomorrowSun && tomorrow.startMin < tomorrowSun.sunrise" class="r-flv remind__flv">
            {{ t('camp.app.tomorrowLight', { first: fromMinutes(tomorrowSun.firstLight), rise: fromMinutes(tomorrowSun.sunrise) }) }}
          </span>
        </span>
      </div>
    </section>
  </div>
</template>

<style scoped>
.late {
  position: relative;
  display: flex;
  gap: 12px;
  margin: 16px 16px 0;
  padding: 12px 14px;
  border-radius: 12px;
  background: var(--warn-bg);
  color: var(--warn-ink);
  font-size: 14px;
  font-weight: 500;
}
.late svg { width: 20px; height: 20px; flex: none; fill: none; stroke: var(--warn-icon); stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.now { padding: 20px 16px 4px; }
.now__k { margin-top: 10px; font-size: 13px; font-weight: 500; color: var(--accent); }
.now__title { margin-top: 2px; font-family: var(--serif); font-size: 26px; font-weight: 400; line-height: 1.3; }
.now__time { margin-top: 2px; font-size: 20px; font-weight: 500; }
.now__detail { margin-top: 6px; }
.now__sun { margin-top: 14px; font-family: var(--serif); font-size: 24px; font-weight: 400; line-height: 1.3; }
.now__flv { margin-top: 10px; }
.sec { padding-top: 16px; }
.sec .r-lbl { margin-bottom: 4px; }
.nx { display: grid; grid-template-columns: 64px minmax(0, 1fr); gap: 12px; padding: 12px 0; }
.nx__time { font-weight: 500; display: flex; flex-direction: column; line-height: 1.4; }
.nx__was { font-size: 13px; font-weight: 400; color: var(--sub); }
.nx__title { display: block; font-weight: 500; }
.nx__sub { display: block; }
.nx__pill { margin-top: 8px; }
.remind { margin-top: 16px; border-top: 8px solid var(--band); }
/* Stickers stand on the top edge of the running-late notice and of the
   lights-out row (clear of the full-day link's arrow above it). */
.stk-flex { position: absolute; right: 10px; bottom: calc(100% - 7px); }
.stk-sleep { position: absolute; right: 52px; bottom: calc(100% + 4px); }
.remind__row { position: relative; display: flex; align-items: flex-start; gap: 12px; padding: 14px 16px; border-bottom: 1px solid var(--line); }
.remind__row svg { width: 20px; height: 20px; flex: none; margin-top: 2px; fill: none; stroke: var(--sub); stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.remind__t { flex: 1; font-weight: 500; }
.remind__flv { display: block; font-weight: 400; }
</style>
