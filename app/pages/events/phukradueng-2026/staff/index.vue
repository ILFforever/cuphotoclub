<script setup lang="ts">
// Staff view of the camp app: adds staff-only rows, owners, kit and notes.
// Unlisted: shared with staff only, never linked from the public pages.
definePageMeta({ layout: 'camp' })

const { t } = useI18n()
useSeoMeta({
  title: () => `${t('camp.live.staffView')} · ${t('camp.title')}`,
  robots: 'noindex, nofollow'
})
</script>

<template>
  <CampApp staff />
</template>
