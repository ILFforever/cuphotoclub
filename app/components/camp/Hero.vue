<script setup lang="ts">
// A cover photo with the club line and the tools on top, and whatever the
// screen puts at the bottom (title, countdown, sunset). The `edge` slot sits
// outside the photo's clipping, for a sticker on its bottom edge.
import type { CampTheme } from '~~/shared/camp2026'
import type { CampLang } from '~/composables/useCamp'

const props = defineProps<{ set: 'prep' | CampTheme, label: string, height: number, lang: CampLang, red: boolean }>()
const emit = defineEmits<{ 'toggle-red': [] }>()
const cover = useCampCover(toRef(props, 'set'))
</script>

<template>
  <div class="hero-wrap">
    <header class="hero" :style="{ height: `calc(${props.height}px + env(safe-area-inset-top, 0px))` }">
      <img
        class="hero__img"
        :src="cover.src"
        :alt="cover.alt[props.lang]"
        :style="{ objectPosition: cover.position }"
        fetchpriority="high"
        decoding="async"
      >
      <div class="hero__shade" aria-hidden="true" />
      <div class="hero__top">
        <p class="hero__label">{{ props.label }}</p>
        <CampTools :red="props.red" on-photo @toggle-red="emit('toggle-red')" />
      </div>
      <div class="hero__bottom"><slot /></div>
    </header>
    <slot name="edge" />
  </div>
</template>

<style scoped>
.hero-wrap { position: relative; }
.hero { position: relative; overflow: hidden; color: #FFFFFF; background: #1A1918; }
.hero__img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.hero__shade { position: absolute; inset: 0; background: linear-gradient(180deg, rgba(0, 0, 0, 0.22) 0%, rgba(0, 0, 0, 0) 28%, rgba(0, 0, 0, 0) 40%, rgba(0, 0, 0, 0.7) 100%); }
.hero__top {
  position: absolute;
  top: env(safe-area-inset-top, 0px);
  left: 0;
  right: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 12px 0 16px;
}
.hero__label { font-size: 13px; font-weight: 500; text-shadow: 0 1px 2px rgba(0, 0, 0, 0.4); }
.hero__bottom { position: absolute; left: 0; right: 0; bottom: 0; padding: 0 16px 14px; }
</style>
