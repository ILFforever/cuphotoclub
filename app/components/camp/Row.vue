<script setup lang="ts">
// One schedule row: time, title, place, and any warning. Staff see the owner,
// kit and staff note too.
import type { CampView } from '~/composables/useCamp'

defineProps<{ item: CampView, staff?: boolean }>()
const { t } = useI18n()
</script>

<template>
  <li class="row" :class="[`row--${item.status}`, `row--${item.kind}`]">
    <p class="row__time num">
      <span>{{ item.shownStart }}</span>
      <span v-if="item.shownEnd" class="row__end">{{ item.shownEnd }}</span>
    </p>
    <div class="row__body">
      <p class="row__title">
        {{ item.text.title }}
        <span v-if="item.staffOnly" class="row__tag">{{ t('camp.app.staffOnly') }}</span>
      </p>
      <p v-if="item.text.place" class="row__place">{{ item.text.place }}</p>
      <p v-if="item.text.detail" class="row__detail">{{ item.text.detail }}</p>
      <p v-if="item.text.warning" class="warnline">{{ item.text.warning }}</p>
      <p v-if="staff && (item.owner || item.kit)" class="row__staff">
        <span v-if="item.owner">{{ t('camp.app.owner') }}: {{ item.owner }}</span>
        <span v-if="item.kit">{{ t('camp.app.kit') }}: {{ item.kit }}</span>
      </p>
      <p v-if="staff && item.staffNote" class="row__staff">{{ item.staffNote }}</p>
    </div>
  </li>
</template>

<style scoped>
.row {
  display: grid;
  grid-template-columns: 3.6rem 1fr;
  gap: 0.9rem;
  padding: 0.85rem 1.1rem;
  border-top: 1px solid var(--line);
}
.row:first-child { border-top: 0; }
.row__time { display: flex; flex-direction: column; font-size: 0.92rem; font-weight: 500; line-height: 1.35; }
.row__end { color: var(--sub); font-weight: 400; font-size: 0.82rem; }
.row__title { font-weight: 500; line-height: 1.4; }
.row__tag {
  margin-left: 0.35rem;
  padding: 0 0.4rem;
  border: 1px solid var(--line);
  border-radius: 4px;
  font-size: 0.7rem;
  font-weight: 400;
  color: var(--sub);
  vertical-align: 0.1em;
}
.row__place, .row__detail, .row__staff { font-size: 0.88rem; color: var(--sub); }
.row__staff { display: flex; flex-wrap: wrap; gap: 0 0.8rem; font-style: italic; }
.row--done { opacity: 0.5; }
.row--now { background: var(--band); box-shadow: inset 3px 0 0 var(--accent); }
.row--now .row__time { color: var(--accent); }
.row--climb .row__title, .row--walk .row__title { color: var(--trail); }
.row--staff { opacity: 0.85; }
</style>
