<script setup lang="ts">
// The whole camp, one day at a time. Opens on today, or the nearest day.
import type { CampAp, CampDay } from '~~/shared/camp2026'
import { CAMP_DAYS, CAMP_DAY_KEYS } from '~~/shared/camp2026'
import type { CampLang } from '~/composables/useCamp'

const props = defineProps<{ ap: CampAp, now: number, lang: CampLang, staff?: boolean }>()
const { t, locale } = useI18n()

const day = ref<CampDay>(defaultCampDay(props.now))
const view = computed(() => buildCampDay(props.ap, day.value, { at: props.now, lang: props.lang, staff: !!props.staff }))

function dateLabel(d: CampDay) {
  return new Intl.DateTimeFormat(locale.value === 'th' ? 'th-TH' : 'en-GB', {
    weekday: 'short', day: 'numeric', timeZone: 'UTC'
  }).format(new Date(`${CAMP_DAYS[d].date}T00:00:00Z`))
}
</script>

<template>
  <div>
    <div class="chips" role="tablist">
      <button
        v-for="d in CAMP_DAY_KEYS"
        :key="d"
        type="button"
        role="tab"
        class="chip"
        :class="{ 'is-on': day === d }"
        :aria-selected="day === d"
        @click="day = d"
      >
        {{ t('camp.app.day', { n: CAMP_DAYS[d].n }) }}
        <small>{{ dateLabel(d) }}</small>
      </button>
    </div>
    <p v-if="view.delayMinutes" class="late">
      {{ t(view.delayMinutes > 0 ? 'camp.app.late' : 'camp.app.early', { n: Math.abs(view.delayMinutes) }) }}
    </p>
    <ol class="list">
      <CampRow v-for="i in view.items" :key="i.key" :item="i" :staff="staff" />
    </ol>
  </div>
</template>

<style scoped>
.late { margin: 0 1.1rem 0.4rem; padding: 0.5rem 0.75rem; background: var(--warn-bg); color: var(--warn-ink); font-size: 0.9rem; }
</style>
