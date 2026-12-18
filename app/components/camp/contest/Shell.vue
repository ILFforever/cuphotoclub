<script setup lang="ts">
// Colours and type for the camp photo contest pages, in the club site's own
// look (assets/css/main.css): warm off-white, a dark header band with a pink
// rule, Spectral and Noto Serif Thai headings, Inter labels. Day, dusk and
// dark still follow the light on the plateau. The room screen and the results reveal pass `dusk`, the club's own
// dark and pink, because a projector washes out a white page.
const props = defineProps<{ theme: 'day' | 'dusk' | 'dark' }>()

const BG = { day: '#F5F4F0', dusk: '#1A1918', dark: '#111315' } as const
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
  --text: 'Inter', 'Noto Serif Thai', sans-serif;
  --label: 'Inter', 'Noto Serif Thai', sans-serif;
  --serif: 'Spectral', 'Noto Serif Thai', serif;
  --bg: #F5F4F0;
  --ink: #1A1918;
  --sec: #4A4842;
  --sub: #7C7A72;
  --line: #E2DED8;
  --band: #EEEAE2;
  --accent: #E8186E;
  --fill: #E8186E;
  --on-fill: #FFFFFF;
  --hero: #0C0C0A;
  --hero-ink: #F5F4F0;
  --hero-sub: rgba(245, 244, 240, 0.6);
  --hero-accent: #FF5C9A;
  --field: #FBFAF7;
  --chip-on: #1A1918;
  --chip-on-ink: #FFFFFF;
  --now-bg: #FDF0F5;
  --warn-bg: #FFF4E0;
  --warn-ink: #6B4100;
  min-height: 100dvh;
  background: var(--bg);
  color: var(--ink);
  font-family: var(--text);
  font-size: 16px;
  font-weight: 300;
  line-height: 1.55;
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
  --field: #1A1918;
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
  --hero: #08090A;
  --field: #111315;
  --chip-on: #ECECEC;
  --chip-on-ink: #111315;
  --now-bg: #24171D;
  --warn-bg: #2E2618;
  --warn-ink: #F2D7A0;
}
.cc--nostick :deep(.mascot) { display: none; }
</style>
