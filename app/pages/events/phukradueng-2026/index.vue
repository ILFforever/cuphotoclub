<script setup lang="ts">
// CU Photo Camp 2026 at Phu Kradueng: the link shared in the LINE group.
// One page whose tabs change with the camp's phase (see components/camp/App).
// Temporary: see shared/camp2026.ts for how to take the event down.
definePageMeta({ layout: 'camp' })

const { t } = useI18n()
useSeoMeta({
  title: () => t('camp.title'),
  description: () => `${t('camp.app.dates')} · ${t('camp.app.place')}`,
  robots: 'noindex, nofollow'
})
</script>

<template>
  <CampApp />
</template>
