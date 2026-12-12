<script setup lang="ts">
// During camp: each hiking day's route as a list of stops, the map slot, and
// what's near the lodging. The offline map (MapLibre with an OpenStreetMap
// extract) goes in the slot once its packages are approved.
import type { CampDay } from '~~/shared/camp2026'
import { CAMP_DAYS, CAMP_NEARBY, CAMP_PARK_HOURS, CAMP_ROUTES } from '~~/shared/camp2026'
import type { CampLang } from '~/composables/useCamp'

const props = defineProps<{ now: number, lang: CampLang }>()
const { t } = useI18n()

const DAYS = (Object.keys(CAMP_ROUTES) as CampDay[])
const today = defaultCampDay(props.now)
const day = ref<CampDay>(DAYS.includes(today) ? today : DAYS[0]!)
const mapsUrl = CAMP_MAPS_URL
const routes = computed(() => CAMP_ROUTES[day.value] ?? [])
</script>

<template>
  <div>
    <div class="chips" role="tablist">
      <button
        v-for="d in DAYS"
        :key="d"
        type="button"
        role="tab"
        class="chip"
        :class="{ 'is-on': day === d }"
        :aria-selected="day === d"
        @click="day = d"
      >
        {{ t('camp.app.day', { n: CAMP_DAYS[d].n }) }}
        <small v-if="d === today">{{ t('camp.app.tabs.today') }}</small>
      </button>
    </div>

    <section class="band map">
      <p class="k">{{ t('camp.app.mapTitle') }}</p>
      <p class="sub">{{ t('camp.app.mapLead') }}</p>
      <a class="btn btn--line" :href="mapsUrl" target="_blank" rel="noopener">{{ t('camp.app.mapOpen') }}</a>
    </section>

    <section v-for="r in routes" :key="r.id" class="band">
      <h2 class="h">{{ r.title[lang] }}</h2>
      <dl class="stats">
        <div v-for="s in r.stats" :key="s.label.en">
          <dt class="k">{{ s.label[lang] }}</dt>
          <dd class="num">{{ s.value[lang] }}</dd>
        </div>
      </dl>
      <ol class="steps">
        <li v-for="(s, i) in r.stops" :key="i" class="step">
          <span class="step__dot" aria-hidden="true" />
          <div class="step__body">
            <p class="step__name">
              {{ s.name[lang] }}
              <span v-if="s.km != null" class="step__km num">{{ t('camp.app.km', { n: s.km }) }}</span>
            </p>
            <p v-if="s.time || s.note[lang]" class="sub">
              <span v-if="s.time" class="num">{{ s.time }}</span><template v-if="s.time && s.note[lang]"> · </template>{{ s.note[lang] }}
            </p>
          </div>
        </li>
      </ol>
      <p v-if="r.note[lang]" class="sub">{{ r.note[lang] }}</p>
    </section>

    <section class="band">
      <h2 class="h">{{ t('camp.app.nearbyTitle') }}</h2>
      <ul class="list">
        <li v-for="n in CAMP_NEARBY" :key="n.name.en" class="pair">
          <span>{{ n.name[lang] }}</span>
          <span class="num">{{ n.dist[lang] }}</span>
        </li>
      </ul>
    </section>

    <section class="band">
      <h2 class="h">{{ t('camp.app.hoursTitle') }}</h2>
      <ul class="list">
        <li v-for="h in CAMP_PARK_HOURS" :key="h.name.en" class="pair">
          <span>{{ h.name[lang] }}</span>
          <span class="num">{{ h.hours }}</span>
        </li>
      </ul>
      <p class="sub">{{ t('camp.app.hoursNote') }}</p>
    </section>
  </div>
</template>

<style scoped>
.map {
  margin: 0 1.1rem;
  border: 1px dashed var(--line);
  border-radius: 12px;
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  align-items: flex-start;
}
.map + .band { margin-top: 1rem; }
.stats { display: flex; flex-wrap: wrap; gap: 0.4rem 1.4rem; margin-bottom: 0.9rem; }
.stats dd { font-weight: 500; }
.steps { list-style: none; margin: 0 0 0.6rem; padding: 0; }
.step { position: relative; display: grid; grid-template-columns: 1.2rem 1fr; gap: 0.6rem; padding-bottom: 0.8rem; }
.step::before {
  content: '';
  position: absolute;
  left: calc(0.6rem - 1px);
  top: 0.9rem;
  bottom: -0.2rem;
  width: 2px;
  background: var(--trail);
  opacity: 0.4;
}
.step:last-child::before { display: none; }
.step__dot { width: 12px; height: 12px; margin: 0.45rem auto 0; border-radius: 50%; border: 2px solid var(--trail); background: var(--bg); position: relative; }
.step:first-child .step__dot, .step:last-child .step__dot { background: var(--trail); }
.step__name { font-weight: 500; }
.step__km { margin-left: 0.4rem; font-weight: 400; font-size: 0.85rem; color: var(--sub); }
</style>
