<script setup lang="ts">
// After camp: one page to look back on, with the schedule a tap away. The
// cover and the thank-you are in the header (App). Album and contest links
// get added here once they exist.
import type { CampAp } from '~~/shared/camp2026'
import type { CampLang } from '~/composables/useCamp'

defineProps<{ ap: CampAp, now: number, lang: CampLang, staff?: boolean }>()
const { t, tm, rt } = useI18n()

const stats = computed(() => (tm('camp.app.recapStats') as unknown[]).map(m => rt(m as Parameters<typeof rt>[0])))
const showSchedule = ref(false)
</script>

<template>
  <div>
    <section class="sec recap">
      <p class="lead">{{ t('camp.app.recapLead') }}</p>
      <ul class="stats">
        <li v-for="s in stats" :key="s">{{ s }}</li>
      </ul>
    </section>
    <section class="sec">
      <h2 class="r-lbl">{{ t('camp.app.recapAfter') }}</h2>
      <button type="button" class="link" :aria-expanded="showSchedule" @click="showSchedule = !showSchedule">
        <span>{{ t('camp.app.recapSchedule') }}<span class="r-sub recap__sub">{{ t('camp.app.recapScheduleSub') }}</span></span>
        <svg viewBox="0 0 24 24" aria-hidden="true" :style="{ transform: showSchedule ? 'rotate(180deg)' : '' }"><path d="m6 9 6 6 6-6" /></svg>
      </button>
    </section>
    <CampSchedule v-if="showSchedule" :ap="ap" :now="now" :lang="lang" :staff="staff" />
  </div>
</template>

<style scoped>
.lead { font-family: var(--serif); font-size: 19px; font-weight: 300; line-height: 1.5; }
.stats { list-style: none; padding: 0; margin: 14px 0 4px; display: flex; flex-wrap: wrap; gap: 8px; }
.stats li { padding: 4px 12px; border: 1px solid var(--line); border-radius: 999px; font-size: 14px; color: var(--sec); }
.recap__sub { display: block; }
</style>
