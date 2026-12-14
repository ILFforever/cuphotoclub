<script setup lang="ts">
// The two buttons at the top of every screen: switch language, and red mode
// for night shooting. `on-photo` draws them for a cover photo.
const props = defineProps<{ red: boolean, onPhoto?: boolean }>()
const emit = defineEmits<{ 'toggle-red': [] }>()
const { t, locale } = useI18n()
const switchLocalePath = useSwitchLocalePath()
const other = computed(() => (locale.value === 'th' ? 'en' : 'th'))
</script>

<template>
  <div class="tools" :class="{ 'tools--photo': props.onPhoto, 'tools--red': props.red }">
    <NuxtLink class="tool tool--lang" :to="switchLocalePath(other)" :lang="other" :aria-label="t('camp.app.language')">
      {{ other.toUpperCase() }}
    </NuxtLink>
    <button
      type="button"
      class="tool"
      :class="{ 'tool--pill': props.red }"
      :aria-pressed="props.red"
      :aria-label="props.red ? t('camp.app.redModeOn') : t('camp.app.redMode')"
      :title="t('camp.app.redModeHint')"
      @click="emit('toggle-red')"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" /></svg>
      <span v-if="props.red">{{ t('camp.app.redOnLabel') }}</span>
    </button>
  </div>
</template>

<style scoped>
.tools { display: flex; align-items: center; gap: 4px; }
.tool {
  min-width: 44px;
  height: 44px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 0 12px;
  border: 1px solid var(--tool-line);
  border-radius: 22px;
  background: var(--bg);
  color: var(--ink);
  font-family: var(--text);
  font-size: 14px;
  font-weight: 500;
  text-decoration: none;
  cursor: pointer;
}
.tool svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.tools--photo .tool { border: 0; background: rgba(0, 0, 0, 0.35); color: #FFFFFF; backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px); }
.tools--red .tool { background: #1F0A08; border: 1px solid #5A1F18; color: var(--ink); backdrop-filter: none; }
.tool--pill { padding: 0 14px; }
.tool--pill svg { width: 18px; height: 18px; }
</style>
