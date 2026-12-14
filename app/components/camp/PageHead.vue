<script setup lang="ts">
// The plain header for screens without a cover photo: a serif title and the tools.
const props = defineProps<{ title: string, red: boolean }>()
const emit = defineEmits<{ 'toggle-red': [] }>()
</script>

<template>
  <header class="head">
    <h1 class="head__title">{{ props.title }}</h1>
    <CampTools :red="props.red" @toggle-red="emit('toggle-red')" />
  </header>
</template>

<style scoped>
.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: calc(16px + env(safe-area-inset-top, 0px)) 12px 8px 16px;
}
.head__title { font-family: var(--serif); font-size: 32px; font-weight: 300; line-height: 1.2; letter-spacing: -0.01em; }
</style>
