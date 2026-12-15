<script setup lang="ts">
// The whole camp, one day at a time. Opens on today, or the nearest day.
import type { CampAp, CampDay } from '~~/shared/camp2026'
import { CAMP_DAY_KEYS, CAMP_LIGHTS_OUT, CAMP_ROUTES, toMinutes } from '~~/shared/camp2026'
import type { CampLang } from '~/composables/useCamp'

const props = defineProps<{ ap: CampAp, now: number, lang: CampLang, staff?: boolean, linkTrails?: boolean, startDay?: CampDay }>()
const emit = defineEmits<{ trails: [] }>()
const { t } = useI18n()

const day = ref<CampDay>(props.startDay ?? defaultCampDay(props.now))
const view = computed(() => buildCampDay(props.ap, day.value, { at: props.now, lang: props.lang, staff: !!props.staff }))
// Every trail of the day gets its own card, so Thu 17 shows both the sunrise walk and the waterfall trail.
const routes = computed(() => (CAMP_ROUTES[day.value] ?? []).map(r => ({
  id: r.id,
  title: r.title[props.lang],
  sub: r.stats.map((s, i) => (i ? `${s.label[props.lang]} ${s.value[props.lang]}` : s.value[props.lang])).join(' · ')
})))
const lightsOut = computed(() => ['d1', 'd2', 'd3', 'd4'].includes(day.value))
// Where the 22:00 lights-out row sits among the day's rows.
const beforeLights = computed(() => view.value.items.filter(i => i.startMin <= toMinutes(CAMP_LIGHTS_OUT)))
const afterLights = computed(() => view.value.items.filter(i => i.startMin > toMinutes(CAMP_LIGHTS_OUT)))
const lightsDone = computed(() => view.value.nowMin >= toMinutes(CAMP_LIGHTS_OUT))
</script>

<template>
  <div>
    <CampDayChips v-model="day" :days="CAMP_DAY_KEYS" :lang="lang" :label="t('camp.app.tabs.schedule')" />
    <CampSunLine :day="day" />
    <div v-if="routes.length" class="routes">
    <component :is="linkTrails ? 'button' : 'div'" v-for="r in routes" :key="r.id" :type="linkTrails ? 'button' : undefined" class="routecard" :class="{ 'routecard--link': linkTrails }" @click="linkTrails && emit('trails')">
      <svg class="routecard__icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M14.106 5.553a2 2 0 0 0 1.788 0l3.659-1.83A1 1 0 0 1 21 4.619v12.764a1 1 0 0 1-.553.894l-4.553 2.277a2 2 0 0 1-1.788 0l-4.212-2.106a2 2 0 0 0-1.788 0l-3.659 1.83A1 1 0 0 1 3 19.381V6.618a1 1 0 0 1 .553-.894l4.553-2.277a2 2 0 0 1 1.788 0z" /><path d="M15 5.764v15M9 3.236v15" /></svg>
      <span class="routecard__t">
        {{ t('camp.app.routeToday', { title: r.title }) }}
        <span class="r-sec">{{ r.sub }}</span>
      </span>
      <svg v-if="linkTrails" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 18 6-6-6-6" /></svg>
    </component>
    </div>
    <p v-if="view.delayMinutes" class="late">
      {{ t(view.delayMinutes > 0 ? 'camp.app.late' : 'camp.app.early', { n: Math.abs(view.delayMinutes) }) }}
    </p>
    <ol class="list">
      <CampRow v-for="i in beforeLights" :key="i.key" :item="i" :staff="staff" />
      <li v-if="lightsOut" class="lights" :class="{ 'lights--done': lightsDone }">
        <span class="num">{{ CAMP_LIGHTS_OUT }}</span>
        <span class="lights__t">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" /></svg>
          {{ t('camp.app.lightsOutTitle') }}
        </span>
      </li>
      <CampRow v-for="i in afterLights" :key="i.key" :item="i" :staff="staff" />
    </ol>
  </div>
</template>

<style scoped>
.list { list-style: none; margin: 0; padding: 0; }
.routecard {
  display: flex;
  gap: 12px;
  align-items: center;
  width: 100%;
  padding: 14px 16px;
  border: 0;
  background: transparent;
  color: var(--ink);
  font: inherit;
  text-align: left;
}
.routes { border-bottom: 8px solid var(--band); }
.routecard + .routecard { border-top: 1px solid var(--line); }
.routecard--link { cursor: pointer; }
.routecard svg { width: 20px; height: 20px; flex: none; fill: none; stroke: var(--sub); stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.routecard .routecard__icon { stroke: var(--trail); width: 22px; height: 22px; }
.routecard__t { flex: 1; }
.routecard__t .r-sec { display: block; }
.late { margin: 12px 16px 4px; padding: 8px 12px; border-radius: 10px; background: var(--warn-bg); color: var(--warn-ink); font-size: 14px; }
.lights { display: grid; grid-template-columns: 64px minmax(0, 1fr); gap: 12px; padding: 12px 16px; border-bottom: 1px solid var(--line); font-weight: 500; }
.lights__t { display: flex; align-items: center; gap: 8px; }
.lights svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.lights--done { color: var(--sub); font-weight: 400; }
</style>
