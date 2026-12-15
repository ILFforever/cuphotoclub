<script setup lang="ts">
// During camp: each hiking day's route on a map that works offline (TrailMap.vue, OpenStreetMap data of the park),
// then as a list of stops, plus what's near the lodging.
import type { CampDay } from '~~/shared/camp2026'
import { CAMP_DAY_KEYS, CAMP_DAYS, CAMP_NEARBY, CAMP_PARK_HOURS, CAMP_ROUTES } from '~~/shared/camp2026'
import type { CampLang } from '~/composables/useCamp'

const props = defineProps<{ now: number, lang: CampLang }>()
const { t } = useI18n()

// Every day from the first hike to the last, so a day with no hike (Day 4) shows as one, not as a gap.
const HIKES = CAMP_DAY_KEYS.filter(d => CAMP_ROUTES[d]?.length)
const DAYS = CAMP_DAY_KEYS.slice(CAMP_DAY_KEYS.indexOf(HIKES[0]!), CAMP_DAY_KEYS.indexOf(HIKES[HIKES.length - 1]!) + 1)
const today = defaultCampDay(props.now)
const day = ref<CampDay>(DAYS.includes(today) ? today : (DAYS.find(d => CAMP_DAYS[d].date > CAMP_DAYS[today].date) ?? DAYS[0]!))
const mapsUrl = CAMP_MAPS_URL
const routes = computed(() => CAMP_ROUTES[day.value] ?? [])
const n = computed(() => CAMP_DAYS[day.value].n)
const kmText = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1))

const nearby = computed(() => {
  const nums = CAMP_NEARBY.map(p => p.dist[props.lang])
  return t('camp.app.nearbySummary', { n: CAMP_NEARBY.length, min: nums[0], max: nums[nums.length - 1] })
})
</script>

<template>
  <div>
    <CampDayChips v-model="day" :days="DAYS" :lang="lang" :label="t('camp.app.tabs.trails')" />
    <CampSunLine :day="day" />

    <p v-if="!routes.length" class="none">{{ t('camp.app.noRoute', { n }) }}</p>
    <ClientOnly v-else>
      <CampTrailMap :routes="routes" :lang="lang" />
    </ClientOnly>

    <section v-if="routes.length" class="side">
      <a class="maps" :href="mapsUrl" target="_blank" rel="noopener">
        <span>{{ t('camp.app.mapOpen') }}<span class="r-sub">{{ t('camp.app.mapsOnline') }}</span></span>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17 17 7M9 7h8v8" /></svg>
      </a>
    </section>

    <section v-for="(r, ri) in routes" :key="r.id" class="route" :aria-labelledby="`trail-${r.id}`">
      <p class="r-lbl">{{ t('camp.app.day', { n }) }}</p>
      <h2 :id="`trail-${r.id}`" class="route__title">{{ r.title[lang] }}</h2>
      <dl class="stats">
        <CampSticker v-if="ri === 0" name="thumbs" :h="52" class="stats__stk" />
        <div v-for="s in r.stats" :key="s.label.en">
          <dt>{{ s.label[lang] }}</dt>
          <dd>{{ s.value[lang] }}</dd>
        </div>
      </dl>
      <ol class="stops">
        <li v-for="(s, i) in r.stops" :key="i" class="stop" :class="{ 'stop--end': i === r.stops.length - 1 }">
          <span class="stop__time num">{{ s.time }}</span>
          <span class="stop__dot" aria-hidden="true" />
          <span class="stop__body">
            <span class="stop__name">{{ s.name[lang] }}</span>
            <span v-if="s.note[lang]" class="r-sec">{{ s.note[lang] }}</span>
          </span>
          <span v-if="s.km != null" class="r-sec num">{{ t('camp.app.km', { n: kmText(s.km) }) }}</span>
        </li>
      </ol>
      <p v-if="r.note[lang]" class="r-sub">{{ r.note[lang] }}</p>
    </section>

    <section class="more">
      <h2 class="r-lbl sec-new more__h">{{ t('camp.app.secMore') }}</h2>
      <details class="fold">
        <summary>
          <span>{{ t('camp.app.nearbyTitle') }}<span class="r-sub">{{ nearby }}</span></span>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
        </summary>
        <div class="fold__body">
          <p v-for="p in CAMP_NEARBY" :key="p.name.en" class="kv"><span>{{ p.name[lang] }}</span><span class="num">{{ p.dist[lang] }}</span></p>
        </div>
      </details>
      <details class="fold">
        <summary>
          <span>{{ t('camp.app.hoursTitle') }}<span class="r-sub">{{ t('camp.app.hoursSummary') }}</span></span>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
        </summary>
        <div class="fold__body">
          <p v-for="h in CAMP_PARK_HOURS" :key="h.name.en" class="kv"><span>{{ h.name[lang] }}</span><span class="num">{{ h.hours }}</span></p>
          <p class="r-sub">{{ t('camp.app.hoursNote') }}</p>
        </div>
      </details>
    </section>
  </div>
</template>

<style scoped>
.side { padding: 4px 16px; }
.none { margin: 0; padding: 40px 16px 44px; color: var(--sub); text-align: center; border-top: 1px solid var(--line); }
.maps {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 0;
  text-decoration: none;
  font-weight: 500;
}
.maps .r-sub { display: block; font-weight: 400; }
.maps svg { width: 20px; height: 20px; flex: none; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.route { padding: 20px 16px 12px; border-top: 8px solid var(--band); }
.route__title { font-family: var(--serif); font-size: 24px; font-weight: 400; line-height: 1.3; }
.stats { position: relative; margin: 12px 0 8px; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
/* A sticker stands on the first route's stats. */
.stats__stk { position: absolute; right: 6px; bottom: calc(100% - 4px); }
.stats dt { font-size: 13px; color: var(--sub); }
.stats dd { margin: 0; font-weight: 500; }
.stops { list-style: none; margin: 8px 0 12px; padding: 0; }
.stop { position: relative; display: grid; grid-template-columns: 52px 28px minmax(0, 1fr) auto; align-items: start; padding: 8px 0; }
.stop::before { content: ''; position: absolute; left: 65px; top: 22px; bottom: -16px; width: 2px; background: var(--trail); }
.stop--end::before { display: none; }
.stop__time { font-weight: 500; }
.stop__dot { width: 12px; height: 12px; margin: 6px 0 0 8px; border-radius: 50%; background: var(--trail); position: relative; }
.stop--end .stop__dot { background: var(--bg); border: 3px solid var(--fill); }
.stop__body { display: flex; flex-direction: column; padding-left: 6px; }
.stop__name { font-weight: 500; }
.more { margin-top: 4px; padding: 0 16px; border-top: 8px solid var(--band); }
.fold summary > span > .r-sub { display: block; }
</style>
