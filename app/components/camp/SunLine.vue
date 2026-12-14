<script setup lang="ts">
// Sunrise and sunset on the plateau for one day (worked out, rounded).
import type { CampDay } from '~~/shared/camp2026'
import { CAMP_DAYS, campSun, fromMinutes } from '~~/shared/camp2026'

const props = defineProps<{ day: CampDay }>()
const { t } = useI18n()
const sun = computed(() => campSun(CAMP_DAYS[props.day].date))
</script>

<template>
  <p class="r-flv sunline">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2v3M4.9 6.9l1.4 1.4M2 14h3M19 14h3M17.7 8.3l1.4-1.4M7 18a5 5 0 0 1 10 0M2 21h20" /></svg>
    {{ t('camp.app.sunLine', { rise: fromMinutes(sun.sunrise), set: fromMinutes(sun.sunset) }) }}
  </p>
</template>

<style scoped>
.sunline { display: flex; align-items: center; gap: 8px; padding: 10px 16px; border-bottom: 1px solid var(--line); }
.sunline svg { width: 16px; height: 16px; flex: none; fill: none; stroke: var(--flv); stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round; }
</style>
