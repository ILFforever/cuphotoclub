<script setup lang="ts">
// Chrome for the temporary Phu Kradueng camp app: none. The camp pages own the
// whole screen, with their own header and a bottom tab bar, so the site nav
// and footer are left out. Only the locale head tags are kept.
const localeHead = useLocaleHead()
useHead(localeHead)
</script>

<template>
  <slot />
</template>
