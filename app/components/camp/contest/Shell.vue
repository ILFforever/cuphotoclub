<script setup lang="ts">
// Colours and type for the camp photo contest pages, the same as the camp
// app's (components/camp/App.vue): day, dusk and dark follow the light on the
// plateau. The room screen and the results reveal pass `dusk`, the club's own
// dark and pink, because a projector washes out a white page.
const props = defineProps<{ theme: 'day' | 'dusk' | 'dark' }>()

const BG = { day: '#FFFFFF', dusk: '#1A1918', dark: '#111315' } as const
const bgStyle = computed(() => `background:${BG[props.theme]}`)
useHead({
  htmlAttrs: { style: bgStyle },
  bodyAttrs: { style: bgStyle },
  meta: [{ name: 'theme-color', content: computed(() => BG[props.theme]) }]
})

const stickers = useCampStickers()
</script>

<template>
  <div class="cc" :class="[`cc--${props.theme}`, { 'cc--nostick': !stickers.on.value }]">
    <slot />
  </div>
</template>

<style scoped>
.cc {
  --text: 'IBM Plex Sans Thai Looped', 'Inter', sans-serif;
  --serif: 'Spectral', 'Noto Serif Thai', serif;
  --bg: #FFFFFF;
  --ink: #1A1A1A;
  --sec: #3C4043;
  --sub: #5F6368;
  --line: #E6E6E3;
  --band: #F4F4F2;
  --accent: #C2125B;
  --fill: #E8186E;
  --on-fill: #FFFFFF;
  --chip-on: #1A1A1A;
  --chip-on-ink: #FFFFFF;
  --now-bg: #FDF0F5;
  --warn-bg: #FFF4E0;
  --warn-ink: #6B4100;
  min-height: 100dvh;
  background: var(--bg);
  color: var(--ink);
  font-family: var(--text);
  font-size: 16px;
  font-weight: 400;
  line-height: 1.5;
  font-variant-numeric: tabular-nums;
}
.cc--dusk {
  --bg: #1A1918;
  --ink: #F5F4F0;
  --sec: #E4E1D8;
  --sub: #A9A69C;
  --line: #34312D;
  --band: #24221F;
  --accent: #FF5C9A;
  --chip-on: #F5F4F0;
  --chip-on-ink: #1A1918;
  --now-bg: #2A1D22;
  --warn-bg: #3A2C17;
  --warn-ink: #F4D9A6;
}
.cc--dark {
  --bg: #111315;
  --ink: #ECECEC;
  --sec: #C9CCD0;
  --sub: #A0A4A8;
  --line: #2A2D31;
  --band: #1A1D20;
  --accent: #FF5C9A;
  --chip-on: #ECECEC;
  --chip-on-ink: #111315;
  --now-bg: #24171D;
  --warn-bg: #2E2618;
  --warn-ink: #F2D7A0;
}
.cc--nostick :deep(.mascot) { display: none; }
</style>
