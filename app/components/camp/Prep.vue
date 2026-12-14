<script setup lang="ts">
// Before the bus leaves: what to pack, Day 0 at Chula with the meeting point,
// and (folded) what the mountain is like and what campers pay for. The cover,
// countdown and departure time are in the header (App). Packing ticks stay on
// this phone.
import type { CampAp } from '~~/shared/camp2026'
import { CAMP_COSTS, CAMP_D0_EMBED, CAMP_D0_MAP, CAMP_DAYS, CAMP_ON_TOP, CAMP_PACKING } from '~~/shared/camp2026'
import type { CampLang } from '~/composables/useCamp'

const props = defineProps<{ ap: CampAp, now: number, lang: CampLang }>()
const { t } = useI18n()

const PACK_KEY = 'camp2026-packed'
const mapUrl = CAMP_D0_MAP

// With a connection the card shows Google's own map of the meeting point; the
// drawn map stays underneath for offline use and while Google's map loads.
const online = ref(false)
const mapReady = ref(false)
const embed = computed(() => `${CAMP_D0_EMBED}&hl=${props.lang}`)
function onNet() { online.value = navigator.onLine; if (!online.value) mapReady.value = false }
onMounted(() => {
  onNet()
  window.addEventListener('online', onNet)
  window.addEventListener('offline', onNet)
})
onBeforeUnmount(() => {
  window.removeEventListener('online', onNet)
  window.removeEventListener('offline', onNet)
})

// Day 0 rows come from the live AP, so a change in the sheet shows here.
const d0 = computed(() => buildCampDay(props.ap, 'd0', { at: props.now, lang: props.lang, staff: false }).items)
const d0Title = computed(() => t('camp.app.d0Title', { date: campDateLabel(CAMP_DAYS.d0.date, props.lang) }))

const packed = ref<string[]>([])
onMounted(() => {
  try { packed.value = JSON.parse(localStorage.getItem(PACK_KEY) || '[]') } catch { packed.value = [] }
})
function toggle(id: string) {
  packed.value = packed.value.includes(id) ? packed.value.filter(x => x !== id) : [...packed.value, id]
  try { localStorage.setItem(PACK_KEY, JSON.stringify(packed.value)) } catch { /* this visit only */ }
}
const allPack = CAMP_PACKING.flatMap(g => g.items)
const packedCount = computed(() => allPack.filter(p => packed.value.includes(p.id)).length)
const groupDone = (g: typeof CAMP_PACKING[number]) => g.items.filter(p => packed.value.includes(p.id)).length
const packTab = ref(CAMP_PACKING[0]!.id)
const packGroup = computed(() => CAMP_PACKING.find(g => g.id === packTab.value) ?? CAMP_PACKING[0]!)
const chev = 'm6 9 6 6 6-6'
</script>

<template>
  <div>
    <div class="prep-top">
      <h2 class="sec-h prep-h">{{ t('camp.app.tabs.prep') }}</h2>
      <CampSticker name="peek" :h="66" class="stk-peek" />
    </div>

    <section class="pack" aria-labelledby="prep-pack">
      <div class="pack__head">
        <h3 id="prep-pack" class="r-lbl">{{ t('camp.app.packTitle') }}</h3>
        <span class="r-sec num">{{ t('camp.app.packCount', { n: packedCount, total: allPack.length }) }}</span>
      </div>
      <div class="pack__tabs" role="tablist" :aria-label="t('camp.app.packTitle')">
        <button
          v-for="g in CAMP_PACKING"
          :id="`pack-tab-${g.id}`"
          :key="g.id"
          type="button"
          role="tab"
          class="pack__tab"
          :class="{ 'is-on': packTab === g.id, 'is-done': groupDone(g) === g.items.length }"
          :aria-selected="packTab === g.id"
          aria-controls="pack-panel"
          @click="packTab = g.id"
        >
          <span class="pack__tab-t">{{ g.label[lang] }}</span>
          <span class="pack__tab-n num">{{ groupDone(g) }}/{{ g.items.length }}</span>
        </button>
      </div>
      <ul id="pack-panel" class="rows" role="tabpanel" :aria-labelledby="`pack-tab-${packGroup.id}`">
        <li v-for="p in packGroup.items" :key="p.id">
          <label class="pack__item">
            <input type="checkbox" :checked="packed.includes(p.id)" @change="toggle(p.id)">
            <span>
              {{ p.label[lang] }}<span v-if="p.must" class="pack__must">{{ t('camp.app.packMust') }}</span>
              <span v-if="p.hint" class="r-sub pack__hint">{{ p.hint[lang] }}</span>
            </span>
          </label>
        </li>
      </ul>
      <p class="r-sub pack__note">{{ t('camp.app.install') }}</p>
    </section>

    <section class="d0" aria-labelledby="prep-d0">
      <h3 id="prep-d0" class="r-lbl">{{ d0Title }}</h3>
      <div class="stk-shelf"><CampSticker name="susu" :h="64" class="stk-susu" /></div>
      <div class="mapcard">
        <div class="mapcard__map">
        <a class="mapcard__draw" :href="mapUrl" target="_blank" rel="noopener" tabindex="-1" aria-hidden="true">
        <svg class="mapcard__svg" viewBox="0 0 358 132" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <rect x="0" y="0" width="358" height="132" class="m-bg" />
          <rect x="-10" y="40" width="380" height="14" class="m-road" />
          <rect x="232" y="-10" width="12" height="160" class="m-road" />
          <rect x="-10" y="112" width="250" height="8" class="m-road" />
          <rect x="96" y="54" width="7" height="80" class="m-road" />
          <rect x="18" y="6" width="70" height="26" rx="2" class="m-bl" />
          <rect x="104" y="8" width="54" height="24" rx="2" class="m-bl" />
          <rect x="168" y="4" width="54" height="30" rx="2" class="m-bl" />
          <rect x="254" y="8" width="90" height="26" rx="2" class="m-bl" />
          <rect x="14" y="62" width="72" height="42" rx="2" class="m-bl" />
          <rect x="112" y="62" width="44" height="42" rx="2" class="m-bl m-bl--here" />
          <rect x="166" y="66" width="56" height="38" rx="2" class="m-bl" />
          <rect x="254" y="62" width="90" height="56" rx="2" class="m-bl" />
          <ellipse cx="200" cy="56" rx="14" ry="5" class="m-green" />
          <circle cx="70" cy="118" r="10" class="m-green" />
          <circle cx="300" cy="120" r="9" class="m-green" />
          <path d="M134 82c0-8.3 6.3-14 14-14s14 5.7 14 14c0 10-14 22-14 22s-14-12-14-22z" class="m-pin" transform="translate(-14 -22)" />
          <circle cx="134" cy="60" r="4.5" fill="#FFFFFF" />
        </svg>
        </a>
        <iframe
          v-if="online"
          :key="embed"
          class="mapcard__frame"
          :class="{ 'is-ready': mapReady }"
          :src="embed"
          :title="t('camp.app.meetPlaceAria')"
          loading="lazy"
          referrerpolicy="no-referrer-when-downgrade"
          @load="mapReady = true"
        />
        </div>
        <a class="mapcard__foot" :href="mapUrl" target="_blank" rel="noopener" :aria-label="t('camp.app.meetPlaceAria')">
          <span class="mapcard__t">
            <span class="mapcard__name">{{ t('camp.app.meetPlace') }}</span>
            <span class="r-sub">{{ t('camp.app.meetPlaceSub') }}</span>
          </span>
          <span class="mapcard__btn">{{ t('camp.app.openMap') }}</span>
        </a>
      </div>
      <dl class="d0__rows">
        <div v-for="i in d0" :key="i.key" class="d0__row">
          <dt class="num">{{ i.shownStart }}</dt>
          <dd>
            {{ i.text.title }}<template v-if="i.shownEnd"> {{ t('camp.app.until', { time: i.shownEnd }) }}</template>
            <span v-if="i.text.place" class="r-sec d0__sub">{{ i.text.place }}</span>
            <span v-if="i.text.detail" class="r-sec d0__sub">{{ i.text.detail }}</span>
          </dd>
        </div>
      </dl>
    </section>

    <details class="fold prep-fold">
      <summary>
        <span><b>{{ t('camp.app.onTopTitle') }}</b><span class="r-sec">{{ t('camp.app.onTopSummary') }}</span></span>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="chev" /></svg>
      </summary>
      <dl class="fold__body facts">
        <div v-for="r in CAMP_ON_TOP" :key="r.label.en"><dt>{{ r.label[lang] }}</dt><dd>{{ r.value[lang] }}</dd></div>
      </dl>
    </details>
    <details class="fold prep-fold prep-fold--next">
      <summary>
        <span><b>{{ t('camp.app.costsTitle') }}</b><span class="r-sec">{{ t('camp.app.costsSummary') }}</span></span>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="chev" /></svg>
      </summary>
      <dl class="fold__body facts">
        <div v-for="r in CAMP_COSTS" :key="r.label.en"><dt>{{ r.label[lang] }}</dt><dd>{{ r.value[lang] }}</dd></div>
      </dl>
    </details>
  </div>
</template>

<style scoped>
.prep-h { padding: 22px 16px 6px; }
/* Stickers: one peeks in from the screen edge by the heading, one stands on
   the map card's top edge (the card clips, so it sits on a shelf above it). */
.prep-top { position: relative; overflow-x: clip; }
.stk-peek { position: absolute; top: 10px; right: -6px; transform: scaleX(-1); }
.stk-shelf { position: relative; height: 0; }
.stk-susu { position: absolute; right: 14px; top: -50px; z-index: 1; }
.pack { padding: 8px 16px 16px; }
.pack__head { display: flex; justify-content: space-between; align-items: baseline; }
.pack .rows > li:last-child { border-bottom: 0; }
.pack__item { display: flex; gap: 12px; align-items: center; min-height: 52px; padding: 6px 0; cursor: pointer; }
.pack__item input { width: 22px; height: 22px; margin: 0; flex: none; accent-color: var(--ink); }
.pack__hint { display: block; }
.pack__tabs { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; margin: 10px 0 4px; }
.pack__tab {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1px;
  min-height: 52px;
  padding: 6px 4px;
  border: 1px solid var(--tool-line);
  border-radius: 10px;
  background: none;
  color: var(--ink);
  font: inherit;
  cursor: pointer;
}
.pack__tab-t { font-size: 14px; font-weight: 500; line-height: 1.3; }
.pack__tab-n { font-size: 12px; color: var(--sub); }
.pack__tab.is-on { background: var(--ink); border-color: var(--ink); color: var(--bg); }
.pack__tab.is-on .pack__tab-n { color: inherit; opacity: 0.8; }
.pack__tab.is-done:not(.is-on) .pack__tab-n { color: var(--ink); }
.pack__must {
  margin-left: 6px;
  padding: 0 6px;
  border: 1px solid var(--line);
  border-radius: 4px;
  font-size: 11px;
  color: var(--sub);
  vertical-align: 0.1em;
}
.pack__item:has(input:checked) > span { color: var(--sub); }
.pack__note { margin-top: 4px; }
.d0 { padding: 16px; border-top: 8px solid var(--band); }
.mapcard {
  display: block;
  margin: 8px 0 12px;
  border: 1px solid var(--line);
  border-radius: 12px;
  overflow: hidden;
  text-decoration: none;
  color: var(--ink) !important;
}
.mapcard__map { position: relative; height: 180px; }
.mapcard__draw { display: block; height: 100%; }
.mapcard__svg { display: block; width: 100%; height: 100%; }
.mapcard__frame {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  border: 0;
  opacity: 0;
  transition: opacity 0.25s ease;
}
.mapcard__frame.is-ready { opacity: 1; }
/* Red mode keeps the screen dark for night shooting, so Google's bright map stays off. */
:global(.camp--red) .mapcard__frame { display: none; }
.m-bg { fill: color-mix(in srgb, var(--ink) 6%, var(--bg)); }
.m-road { fill: var(--bg); }
.m-bl { fill: color-mix(in srgb, var(--ink) 11%, var(--bg)); }
.m-bl--here { fill: color-mix(in srgb, var(--ink) 16%, var(--bg)); }
.m-green { fill: color-mix(in srgb, var(--trail) 18%, var(--bg)); }
.m-pin { fill: var(--fill); }
.mapcard__foot { color: var(--ink) !important; text-decoration: none; border-top: 1px solid var(--line); display: flex; align-items: center; gap: 12px; padding: 10px 12px 12px; }
.mapcard__t { flex: 1; min-width: 0; }
.mapcard__name { display: block; font-weight: 500; }
.mapcard__t .r-sub { display: block; }
.mapcard__btn {
  flex: none;
  display: inline-flex;
  align-items: center;
  height: 36px;
  padding: 0 14px;
  border: 1px solid var(--tool-line);
  border-radius: 22px;
  font-size: 14px;
  font-weight: 500;
}
.d0__rows { margin: 0; }
.d0__row { display: grid; grid-template-columns: 64px minmax(0, 1fr); gap: 12px; padding: 10px 0; border-bottom: 1px solid var(--line); }
.d0__row:last-child { border-bottom: 0; }
.d0__row dt { font-weight: 500; }
.d0__row dd { margin: 0; }
.d0__sub { display: block; }
.prep-fold { border-top: 8px solid var(--band); border-bottom: 0; }
.prep-fold--next { border-top: 1px solid var(--line); }
.prep-fold.fold > summary { min-height: 64px; padding: 10px 16px; }
.prep-fold > summary b { display: block; font-weight: 500; }
.prep-fold > summary .r-sec { display: block; }
.fold__body.facts { margin: 0; padding: 0 16px 16px; }
.facts > div { display: grid; grid-template-columns: 96px minmax(0, 1fr); gap: 12px; padding: 10px 0; border-bottom: 1px solid var(--line); }
.facts > div:last-child { border-bottom: 0; }
.facts dt { color: var(--sub); }
.facts dd { margin: 0; }
</style>
