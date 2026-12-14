<script setup lang="ts">
// The row of dates at the top of the schedule and the trails.
import type { CampDay } from '~~/shared/camp2026'
import { CAMP_DAYS } from '~~/shared/camp2026'
import type { CampLang } from '~/composables/useCamp'

const props = defineProps<{ days: CampDay[], lang: CampLang, label: string }>()
const model = defineModel<CampDay>({ required: true })
const { t } = useI18n()
const weekday = (d: CampDay) => campDateLabel(CAMP_DAYS[d].date, props.lang, { weekday: 'short' })
const num = (d: CampDay) => Number(CAMP_DAYS[d].date.slice(8))
</script>

<template>
  <div class="chips daychips" role="tablist" :aria-label="props.label">
    <button
      v-for="d in props.days"
      :key="d"
      type="button"
      role="tab"
      class="chip"
      :class="{ 'is-on': model === d }"
      :aria-selected="model === d"
      :aria-label="`${t('camp.app.day', { n: CAMP_DAYS[d].n })}, ${campDateLabel(CAMP_DAYS[d].date, props.lang)}`"
      @click="model = d"
    >
      <small>{{ weekday(d) }}</small>
      <b class="num">{{ num(d) }}</b>
    </button>
  </div>
</template>

<style scoped>
.daychips { padding: 4px 16px 12px; gap: 6px; border-bottom: 1px solid var(--line); }
.daychips .chip { border-color: transparent; min-height: 52px; }
.daychips .chip small { font-size: 12px; }
.daychips .chip b { font-size: 18px; }
</style>
