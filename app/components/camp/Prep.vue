<script setup lang="ts">
// Before the bus leaves: how long to go, what to pack, what the mountain is
// like and what campers pay for. Packing ticks stay on this phone.
import type { CampAp } from '~~/shared/camp2026'
import { CAMP_COSTS, CAMP_DEPART, CAMP_ON_TOP, CAMP_PACKING, bangkokNow } from '~~/shared/camp2026'
import type { CampLang } from '~/composables/useCamp'

const props = defineProps<{ ap: CampAp, now: number, lang: CampLang }>()
const { t } = useI18n()

const PACK_KEY = 'camp2026-packed'

const countdown = computed(() => {
  const today = bangkokNow(props.now).date
  const days = Math.round((Date.parse(`${CAMP_DEPART.date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000)
  if (days <= 0) return t('camp.app.countdownToday', { time: CAMP_DEPART.time })
  if (days === 1) return t('camp.app.countdownOne')
  return t('camp.app.countdownDays', { n: days })
})

// Registration time comes from the live AP, so a change in the sheet shows here.
const registration = computed(() => {
  const d0 = buildCampDay(props.ap, 'd0', { at: props.now, lang: props.lang, staff: false })
  return d0.items.find(i => i.kind === 'meet') ?? d0.items[0] ?? null
})

const packed = ref<string[]>([])
onMounted(() => {
  try { packed.value = JSON.parse(localStorage.getItem(PACK_KEY) || '[]') } catch { packed.value = [] }
})
function toggle(id: string) {
  packed.value = packed.value.includes(id) ? packed.value.filter(x => x !== id) : [...packed.value, id]
  try { localStorage.setItem(PACK_KEY, JSON.stringify(packed.value)) } catch { /* this visit only */ }
}
const packedCount = computed(() => CAMP_PACKING.filter(p => packed.value.includes(p.id)).length)
</script>

<template>
  <div>
    <section class="band">
      <p class="k">{{ t('camp.app.dates') }} · {{ t('camp.app.place') }}</p>
      <h1 class="count">{{ countdown }}</h1>
      <p v-if="registration">{{ t('camp.app.meet', { time: registration.shownStart }) }}</p>
      <p class="sub note">{{ t('camp.app.install') }}</p>
    </section>

    <section class="band">
      <div class="pair">
        <h2 class="h">{{ t('camp.app.packTitle') }}</h2>
        <p class="sub num">{{ t('camp.app.packCount', { n: packedCount, total: CAMP_PACKING.length }) }}</p>
      </div>
      <ul class="list">
        <li v-for="p in CAMP_PACKING" :key="p.id">
          <label class="pack">
            <input type="checkbox" :checked="packed.includes(p.id)" @change="toggle(p.id)">
            <span>
              <span class="pack__label">{{ p.label[lang] }}</span>
              <span class="sub pack__hint">{{ p.hint[lang] }}</span>
            </span>
          </label>
        </li>
      </ul>
      <p class="sub">{{ t('camp.app.packNote') }}</p>
    </section>

    <section class="band">
      <h2 class="h">{{ t('camp.app.onTopTitle') }}</h2>
      <ul class="list">
        <li v-for="r in CAMP_ON_TOP" :key="r.label.en" class="pair">
          <span>{{ r.label[lang] }}</span>
          <span>{{ r.value[lang] }}</span>
        </li>
      </ul>
    </section>

    <section class="band">
      <h2 class="h">{{ t('camp.app.costsTitle') }}</h2>
      <ul class="list">
        <li v-for="r in CAMP_COSTS" :key="r.label.en" class="pair">
          <span>{{ r.label[lang] }}</span>
          <span>{{ r.value[lang] }}</span>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.count { font-size: 1.7rem; font-weight: 600; line-height: 1.25; margin: 0.2rem 0 0.4rem; }
.note { margin-top: 0.6rem; }
.pack { display: flex; gap: 0.8rem; align-items: flex-start; min-height: 44px; cursor: pointer; }
.pack input { width: 22px; height: 22px; margin-top: 0.15rem; accent-color: var(--fill); flex: none; }
.pack__label { display: block; font-weight: 500; }
.pack__hint { display: block; }
.pack:has(input:checked) .pack__label { text-decoration: line-through; color: var(--sub); }
</style>
