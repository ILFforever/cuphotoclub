<script setup lang="ts">
// After camp: one page to look back on, with the schedule a tap away.
import type { CampAp } from '~~/shared/camp2026'
import type { CampLang } from '~/composables/useCamp'

defineProps<{ ap: CampAp, now: number, lang: CampLang, staff?: boolean }>()
const { t, tm, rt } = useI18n()

const stats = computed(() => (tm('camp.app.recapStats') as unknown[]).map(m => rt(m as Parameters<typeof rt>[0])))
const showSchedule = ref(false)
</script>

<template>
  <div>
    <section class="band">
      <p class="k">{{ t('camp.app.dates') }} · {{ t('camp.app.place') }}</p>
      <h1 class="title">{{ t('camp.app.recapTitle') }}</h1>
      <p>{{ t('camp.app.recapLead') }}</p>
      <ul class="stats">
        <li v-for="s in stats" :key="s">{{ s }}</li>
      </ul>
      <button v-if="!showSchedule" type="button" class="btn btn--line" @click="showSchedule = true">
        {{ t('camp.app.recapSchedule') }}
      </button>
    </section>
    <CampSchedule v-if="showSchedule" :ap="ap" :now="now" :lang="lang" :staff="staff" />
  </div>
</template>

<style scoped>
.title { font-size: 1.7rem; font-weight: 600; line-height: 1.25; margin: 0.2rem 0 0.5rem; }
.stats { list-style: none; padding: 0; margin: 1rem 0; display: flex; flex-wrap: wrap; gap: 0.5rem; }
.stats li { padding: 0.3rem 0.8rem; border: 1px solid var(--line); border-radius: 999px; font-size: 0.9rem; }
</style>
