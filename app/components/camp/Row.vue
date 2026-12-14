<script setup lang="ts">
// One schedule row: time, title, place and end time, any warning. The row
// happening now is tinted. Staff see the owner, kit and staff note too.
import type { CampView } from '~/composables/useCamp'

defineProps<{ item: CampView, staff?: boolean }>()
const { t } = useI18n()
</script>

<template>
  <li class="row" :class="[`row--${item.status}`, `row--${item.kind}`]">
    <span class="row__time num">
      {{ item.shownStart }}
      <s v-if="item.delayed" class="row__was">{{ item.start }}</s>
    </span>
    <span class="row__body">
      <span v-if="item.status === 'now'" class="row__now">{{ t('camp.app.now') }}</span>
      <span class="row__title">
        {{ item.text.title }}
        <span v-if="item.staffOnly" class="row__tag">{{ t('camp.app.staffOnly') }}</span>
      </span>
      <span v-if="item.text.place || item.shownEnd" class="r-sec row__line">
        {{ [item.text.place, item.shownEnd ? t('camp.app.until', { time: item.shownEnd }) : ''].filter(Boolean).join(' · ') }}
      </span>
      <span v-if="item.text.detail" class="r-sub row__line">{{ item.text.detail }}</span>
      <span v-if="item.text.warning" class="warnline">{{ item.text.warning }}</span>
      <span v-if="staff && (item.owner || item.kit)" class="r-sub row__staff">
        <span v-if="item.owner">{{ t('camp.app.owner') }}: {{ item.owner }}</span>
        <span v-if="item.kit">{{ t('camp.app.kit') }}: {{ item.kit }}</span>
      </span>
      <span v-if="staff && item.staffNote" class="r-sub row__staff">{{ item.staffNote }}</span>
    </span>
    <CampSticker v-if="item.status === 'now'" name="ok" :h="52" class="row__stk" />
  </li>
</template>

<style scoped>
.row {
  display: grid;
  grid-template-columns: 64px minmax(0, 1fr);
  gap: 12px;
  padding: 12px 16px;
  border-bottom: 1px solid var(--line);
}
.row__time { font-weight: 500; display: flex; flex-direction: column; line-height: 1.5; }
.row__was { font-size: 13px; font-weight: 400; color: var(--sub); }
.row__body { display: flex; flex-direction: column; min-width: 0; }
.row__title { line-height: 1.5; }
.row__line { display: block; }
.row__now { font-size: 13px; font-weight: 500; color: var(--accent); }
.row__tag {
  margin-left: 6px;
  padding: 0 6px;
  border: 1px solid var(--line);
  border-radius: 4px;
  font-size: 11px;
  color: var(--sub);
  vertical-align: 0.1em;
}
.row__staff { display: flex; flex-wrap: wrap; gap: 0 12px; font-style: italic; }
.row--done { color: var(--sub); }
.row--done .row__time { font-weight: 400; }
.row--now { position: relative; background: var(--now-bg); }
/* A sticker stands on the top edge of the row happening now. */
.row__stk { position: absolute; right: 16px; bottom: calc(100% - 6px); }
.row--now .row__time { color: var(--accent); }
.row--now .row__title { font-weight: 500; }
</style>
