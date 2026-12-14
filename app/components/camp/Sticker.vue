<script setup lang="ts">
// One of the club's mascot stickers (drawn by a club member), set on the edge
// of a card, row or photo. Decoration only: hidden from screen readers, never
// takes a tap, and hidden by App.vue when stickers are off or in red mode.
// Place it with a class from the parent; `h` is its height in px.
const SIZES = {
  camera: [331, 360],
  climb: [208, 360],
  determined: [360, 261],
  flex: [360, 298],
  ok: [338, 360],
  peek: [271, 360],
  seeya: [319, 360],
  sleep: [360, 345],
  stars: [302, 360],
  susu: [239, 360],
  thanks: [317, 360],
  thumbs: [360, 322]
} as const

const props = defineProps<{ name: keyof typeof SIZES, h: number }>()
const w = computed(() => Math.round(props.h * SIZES[props.name][0] / SIZES[props.name][1]))
</script>

<template>
  <img
    class="mascot"
    :src="`/events/phukradueng-2026/mascot-${props.name}.webp`"
    alt=""
    aria-hidden="true"
    :width="w"
    :height="props.h"
    loading="lazy"
    decoding="async"
    draggable="false"
  >
</template>
