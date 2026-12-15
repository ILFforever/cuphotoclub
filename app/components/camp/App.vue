<script setup lang="ts">
// The camp app: one page that changes with the camp's phase.
//   before the bus leaves (15 Dec 21:00): Prepare · Today · Schedule · Trails · Help
//   during camp:                          Today · Schedule · Trails · Help
//   after camp (21 Dec 06:00):            one recap page, no tabs
// The tab lives in `?tab=`, so a link can open a tab and Back works.
// Colours follow the light on the plateau (day, dusk, dark); red mode is for
// night shooting. Temporary: see shared/camp2026.ts for how to take it down.
import type { CampDay, CampPhase } from '~~/shared/camp2026'
import { CAMP_DEPART, bangkokNow, campDayOf, campSun, fromMinutes, CAMP_DAYS } from '~~/shared/camp2026'
import type { CampLang, CampMe } from '~/composables/useCamp'

const props = defineProps<{ staff?: boolean }>()

type Tab = 'prep' | 'today' | 'schedule' | 'trails' | 'help'
const TABS: Record<Exclude<CampPhase, 'after'>, Tab[]> = {
  before: ['prep', 'today', 'schedule', 'trails', 'help'],
  during: ['today', 'schedule', 'trails', 'help']
}

const { t, locale } = useI18n()
const localePath = useLocalePath()
const route = useRoute()
const router = useRouter()

const now = useCampClock()
const phase = useCampPhase(now)
const { theme, red, toggleRed } = useCampTheme(now)
const { data: ap, error } = await useCampAp()
const lang = computed<CampLang>(() => (locale.value === 'th' ? 'th' : 'en'))
const { me, ready, save } = useCampMe()
const stickers = useCampStickers()

const tabs = computed<Tab[]>(() => (phase.value === 'after' ? [] : TABS[phase.value]))
const tab = computed<Tab | null>(() => {
  const q = route.query.tab
  const list = tabs.value
  if (!list.length) return null
  return typeof q === 'string' && (list as string[]).includes(q) ? q as Tab : list[0]!
})

// Today's "tomorrow's full schedule" link opens Schedule on that day.
const schedDay = ref<CampDay | undefined>()
function openDay(d?: CampDay) {
  go('schedule', d)
}

function go(next: Tab, day?: CampDay) {
  schedDay.value = day
  if (next === tab.value || !tabs.value.includes(next)) return
  router.replace({ query: { ...route.query, tab: next } })
  if (import.meta.client) window.scrollTo({ top: 0 })
}

// ── Who this phone belongs to ──
// The welcome shows once, on the first visit; staff pages skip it. With
// sign-in on, a phone that picked a name before sign-in existed (signed never
// set) sees it once more; a guest who chose to skip it is not asked again.
const editing = ref(false)
const showWelcome = computed(() => !props.staff && ready.value
  && (!me.value || editing.value || (signin.value && me.value.signed === undefined)))
function onWelcome(next: CampMe, showStickers: boolean) {
  save(next)
  stickers.set(showStickers)
  editing.value = false
}

const announcement = computed(() => {
  const a = ap.value?.control.announcement
  return a ? (a[lang.value] || a.th) : ''
})
const announcementLevel = computed(() => ap.value?.control.announcementLevel ?? 'info')

// Offline: the browser says so, or the last poll failed while we still hold
// a copy (the service worker or the last good response).
const online = ref(true)
const updatedAt = ref<string | null>(null)
if (import.meta.client) {
  const set = () => { online.value = navigator.onLine }
  onMounted(() => {
    set()
    window.addEventListener('online', set)
    window.addEventListener('offline', set)
  })
  onBeforeUnmount(() => {
    window.removeEventListener('online', set)
    window.removeEventListener('offline', set)
  })
  watch(ap, (v) => { if (v && !error.value) updatedAt.value = fromMinutes(bangkokNow().minutes) }, { immediate: true })
}
const offline = computed(() => !online.value || !!error.value)

// ── Headers ──
const today = computed(() => bangkokNow(now.value))
const clock = computed(() => fromMinutes(today.value.minutes))
const dayLine = computed(() => {
  const d = campDayOf(today.value.date)
  const date = campDateLabel(today.value.date, lang.value)
  return d ? `${t('camp.app.day', { n: CAMP_DAYS[d].n })} · ${date}` : date
})
const prepSoon = computed(() => {
  const days = Math.round((Date.parse(`${CAMP_DEPART.date}T00:00:00Z`) - Date.parse(`${today.value.date}T00:00:00Z`)) / 86_400_000)
  if (days <= 0) return t('camp.app.soonToday')
  if (days === 1) return t('camp.app.soonOne')
  return t('camp.app.soonDays', { n: days })
})
const departs = computed(() => t('camp.app.departs', { date: campDateLabel(CAMP_DEPART.date, lang.value), time: CAMP_DEPART.time }))
// In daylight the Today cover counts down to sunset.
const sunsetLine = computed(() => {
  if (theme.value !== 'day') return null
  const sun = campSun(today.value.date)
  const left = sun.sunset - today.value.minutes
  if (left <= 0) return null
  return `${t('camp.app.sunset', { time: fromMinutes(sun.sunset) })} · ${campIn(t, left)}`
})
// Tablet and desktop layout. Preview with ?wide=1 until it is switched on for
// everyone (WIDE_LAYOUT).
const WIDE_LAYOUT = true
const wide = computed(() => WIDE_LAYOUT || route.query.wide === '1')
// Clearer section breaks (bigger section names, stronger bands). Preview with
// ?sep=1 until Dean says yes, then set SECTION_BREAKS to true.
const SECTION_BREAKS = true
const sep = computed(() => SECTION_BREAKS || route.query.sep === '1')

// Camper sign-in (nickname + phone against the camp list) and the staff
// numbers behind it. Rides on the same preview until Dean says yes, then set
// CAMP_SIGNIN to true.
const CAMP_SIGNIN = true
const signin = computed(() => !props.staff && (CAMP_SIGNIN || sep.value))
const { contacts, loading: contactsLoading } = useCampContacts(me, () => {
  if (me.value) save({ ...me.value, signed: false })
})
async function signOut() {
  try { await $fetch('/api/events/phukradueng-2026/me/signout', { method: 'POST' }) } catch { /* cookie expires anyway */ }
  forgetCampContacts()
  if (me.value) save({ ...me.value, signed: false })
}
const pageTitle = computed(() => (tab.value ? t(`camp.app.tabs.${tab.value}`) : ''))

// Background of the page behind the app, and the phone's status bar colour.
const BG: Record<string, string> = { day: '#FFFFFF', dusk: '#1E1611', dark: '#111315', red: '#000000' }
const bg = computed(() => BG[theme.value]!)
const bgStyle = computed(() => `background:${bg.value}`)
useHead({
  htmlAttrs: { style: bgStyle },
  bodyAttrs: { style: bgStyle },
  meta: [{ name: 'theme-color', content: bg }]
})

// The offline copy: register the camp service worker once the page is up.
// One registration per language, each scoped to that language's camp pages,
// so the rest of the site is never controlled by it.
onMounted(() => {
  if (!('serviceWorker' in navigator) || import.meta.dev) return
  for (const scope of ['/events/phukradueng-2026', '/th/events/phukradueng-2026']) {
    navigator.serviceWorker.register('/camp2026-sw.js', { scope }).catch(() => {})
  }
  // The trail map's library, loaded while there is signal so the worker keeps it for the plateau.
  if (navigator.onLine) setTimeout(() => { import('maplibre-gl').catch(() => {}); import('maplibre-gl/dist/maplibre-gl.css').catch(() => {}) }, 6000)
})

const TAB_ICON: Record<Tab, string> = {
  prep: '<path d="M4 10a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><path d="M8 10h8M8 18h8M8 22v-6a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v6M9 6V4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2"/>',
  today: '<path d="M2 18h20"/><path d="M17 18a5 5 0 0 0-10 0"/><path d="M12 9V6"/><path d="m5.6 12.6-1.4-1.4"/><path d="m18.4 12.6 1.4-1.4"/>',
  schedule: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  trails: '<path d="M14.106 5.553a2 2 0 0 0 1.788 0l3.659-1.83A1 1 0 0 1 21 4.619v12.764a1 1 0 0 1-.553.894l-4.553 2.277a2 2 0 0 1-1.788 0l-4.212-2.106a2 2 0 0 0-1.788 0l-3.659 1.83A1 1 0 0 1 3 19.381V6.618a1 1 0 0 1 .553-.894l4.553-2.277a2 2 0 0 1 1.788 0z"/><path d="M15 5.764v15M9 3.236v15"/>',
  help: '<circle cx="12" cy="12" r="10"/><path d="m4.93 4.93 4.24 4.24M14.83 9.17l4.24-4.24M14.83 14.83l4.24 4.24M9.17 14.83l-4.24 4.24"/><circle cx="12" cy="12" r="4"/>'
}
</script>

<template>
  <div class="camp" :class="[`camp--${theme}`, { 'camp--nostick': !stickers.on.value, 'camp--rail': tabs.length > 0, 'camp--wide': wide, 'camp--sep': sep }]">
    <!-- Wide screens: the camp's name, the tabs and the tools in a side rail,
         in place of the bottom tab bar and the tools on the cover. -->
    <aside v-if="tabs.length" class="rail" :aria-label="t('camp.app.nav')">
      <div class="rail__brand">
        <p class="r-meta">{{ t('camp.app.club') }}</p>
        <p class="rail__name">{{ t('camp.app.placeName') }}</p>
        <p class="r-sub">{{ red ? dayLine : t('camp.app.campLine') }}</p>
      </div>
      <nav class="rail__nav">
        <button
          v-for="k in tabs"
          :key="k"
          type="button"
          class="rail__tab"
          :class="{ 'is-on': tab === k }"
          :aria-current="tab === k ? 'page' : undefined"
          @click="go(k)"
        >
          <!-- eslint-disable-next-line vue/no-v-html -->
          <svg viewBox="0 0 24 24" aria-hidden="true" v-html="TAB_ICON[k]" />
          <span>{{ t(`camp.app.tabs.${k}`) }}</span>
        </button>
      </nav>
      <CampTools class="rail__tools" :red="red" />
    </aside>

    <div class="body">
    <!-- Header: compact in red mode; a cover photo on Prepare, Today and the
         recap; a plain serif title elsewhere. -->
    <header v-if="red" class="night">
      <div>
        <p class="night__name">{{ t('camp.app.placeName') }}</p>
        <p class="r-meta">{{ dayLine }} · <span class="num">{{ clock }}</span></p>
      </div>
      <CampTools :red="red" />
    </header>
    <CampHero v-else-if="phase === 'after'" set="dusk" :label="t('camp.app.club')" :height="260" :lang="lang" :red="red">
      <h1 class="hero-t">{{ t('camp.app.recapHeading') }}</h1>
      <p class="hero-s">{{ t('camp.app.recapLine') }}</p>
      <template #edge><CampSticker name="thanks" :h="91" class="edge-stk edge-stk--thanks" /></template>
    </CampHero>
    <CampHero v-else-if="tab === 'prep'" set="prep" :label="t('camp.app.club')" :height="300" :lang="lang" :red="red">
      <p class="hero-k">{{ t('camp.app.campLine') }}</p>
      <h1 class="hero-t hero-t--big">{{ t('camp.app.placeName') }}</h1>
      <p class="hero-soon"><span>{{ prepSoon }}</span><span class="hero-s">{{ departs }}</span></p>
    </CampHero>
    <CampHero v-else-if="tab === 'today'" :set="theme === 'red' ? 'dark' : theme" :label="''" :height="176" :lang="lang" :red="red">
      <h1 class="hero-t">{{ t('camp.app.placeName') }}</h1>
      <p v-if="sunsetLine" class="hero-s hero-s--strong">{{ sunsetLine }}</p>
      <p v-else class="hero-s">{{ dayLine }} · <span class="num">{{ clock }}</span></p>
      <template v-if="theme === 'dusk' || theme === 'dark'" #edge>
        <CampSticker v-if="theme === 'dusk'" name="determined" :h="58" class="edge-stk" />
        <CampSticker v-else name="stars" :h="72" class="edge-stk" />
      </template>
    </CampHero>
    <CampPageHead v-else :title="pageTitle" :red="red" />

    <p v-if="staff" class="staffbar r-sub">
      {{ t('camp.app.staffBanner') }}
      <NuxtLink :to="localePath('/events/phukradueng-2026/staff/help')">{{ t('camp.app.staffHelp') }}</NuxtLink>
      <NuxtLink :to="localePath('/events/phukradueng-2026/staff/sync')">{{ t('camp.app.staffSync') }}</NuxtLink>
    </p>

    <main class="main">
      <p v-if="tab === 'today' || offline" class="status r-meta" :class="{ 'status--off': offline }" role="status">
        <svg v-if="!offline" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>
        <template v-if="offline">{{ t('camp.app.offline') }}</template>
        <template v-else>{{ t('camp.app.offlineOk') }}<template v-if="updatedAt"> · {{ t('camp.app.updated', { time: updatedAt }) }}</template></template>
      </p>

      <div v-if="announcement && tab !== 'help'" class="notice" :class="`notice--${announcementLevel}`" role="status">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" /><path d="M12 9v4M12 17h.01" /></svg>
        <div>
          <p class="notice__k">{{ t(`camp.announce.${announcementLevel}`) }}</p>
          <p class="notice__text">{{ announcement }}</p>
        </div>
      </div>

      <template v-if="ap">
        <CampRecap v-if="phase === 'after'" :ap="ap" :now="now" :lang="lang" :staff="!!props.staff" />
        <CampPrep v-else-if="tab === 'prep'" :ap="ap" :now="now" :lang="lang" />
        <CampToday
          v-else-if="tab === 'today'"
          :ap="ap"
          :now="now"
          :lang="lang"
          :staff="!!props.staff"
          :theme="theme"
          :me="me"
          @full-day="openDay"
          @toggle-red="toggleRed"
          @trails="go('trails')"
          @help="go('help')"
        />
        <CampSchedule
          v-else-if="tab === 'schedule'"
          :ap="ap"
          :now="now"
          :lang="lang"
          :staff="!!props.staff"
          :link-trails="tabs.includes('trails')"
          :start-day="schedDay"
          @trails="go('trails')"
        />
        <CampTrails v-else-if="tab === 'trails'" :now="now" :lang="lang" />
        <CampHelp
          v-else-if="tab === 'help'"
          :red="red"
          :staff="!!props.staff"
          :me="me"
          :lang="lang"
          :stickers="stickers.on.value"
          :signin="signin"
          :contacts="contacts"
          :contacts-loading="contactsLoading"
          @toggle-red="toggleRed"
          @toggle-stickers="stickers.set(!stickers.on.value)"
          @change-name="editing = true"
          @sign-out="signOut"
        />
      </template>
    </main>
    </div>

    <nav v-if="tabs.length" class="nav" :aria-label="t('camp.app.nav')">
      <div class="nav__inner" :style="{ '--n': tabs.length }">
        <button
          v-for="k in tabs"
          :key="k"
          type="button"
          class="nav__tab"
          :class="{ 'is-on': tab === k }"
          :aria-current="tab === k ? 'page' : undefined"
          @click="go(k)"
        >
          <!-- eslint-disable-next-line vue/no-v-html -->
          <svg viewBox="0 0 24 24" aria-hidden="true" v-html="TAB_ICON[k]" />
          <span>{{ t(`camp.app.tabs.${k}`) }}</span>
        </button>
      </div>
    </nav>

    <CampAnnouncement v-if="announcement" :text="announcement" :level="announcementLevel" />
    <CampWelcome v-if="showWelcome" :lang="lang" :initial="me" :stickers="stickers.on.value" :signin="signin" @done="onWelcome" />
  </div>
</template>

<style scoped>
.camp {
  --text: 'IBM Plex Sans Thai Looped', 'Inter', sans-serif;
  --serif: 'Spectral', 'Noto Serif Thai', serif;
  --bg: #FFFFFF;
  --ink: #1A1A1A;
  --sec: #3C4043;
  --sub: #5F6368;
  --flv: #6B5E52;
  --line: #E6E6E3;
  --band: #F4F4F2;
  --accent: #C2125B;
  --fill: #E8186E;
  --on-fill: #FFFFFF;
  --chip-on: #1A1A1A;
  --chip-on-ink: #FFFFFF;
  --now-bg: #FDF0F5;
  --tool-line: #DADCE0;
  --trail: #2F6B4F;
  --trail-bg: #EEF3EF;
  --trail-line: #C9D3CC;
  --warn-bg: #FFF4E0;
  --warn-ink: #6B4100;
  --warn-icon: #8A5300;
  --emerg-bg: #FDECEC;
  --emerg-ink: #8A1C1C;
  min-height: 100dvh;
  background: var(--bg);
  color: var(--ink);
  font-family: var(--text);
  font-weight: 400;
  font-size: 16px;
  line-height: 1.5;
  font-variant-numeric: tabular-nums;
  padding-bottom: calc(64px + env(safe-area-inset-bottom, 0px));
  transition: background-color 0.6s ease, color 0.6s ease;
}
/* Dusk is golden hour: warm brown with an orange accent. */
.camp--dusk {
  --bg: #1E1611;
  --ink: #FBF0E4;
  --sec: #EFD9C3;
  --sub: #BC9F86;
  --flv: #F5C894;
  --line: #3E2D22;
  --band: #2A1F18;
  --accent: #FF9B45;
  --fill: #FF9B45;
  --on-fill: #1E1611;
  --chip-on: #FBF0E4;
  --chip-on-ink: #1E1611;
  --now-bg: #3A2517;
  --tool-line: #4A3628;
  --trail: #B5CF94;
  --trail-bg: #262A1C;
  --trail-line: #444A36;
  --warn-bg: #45301A;
  --warn-ink: #F8DDB0;
  --warn-icon: #F2B85C;
  --emerg-bg: #45211B;
  --emerg-ink: #F8BBA8;
  --hero-shade: rgba(52, 22, 4, 0.78);
}
.camp--dark {
  --bg: #111315;
  --ink: #ECECEC;
  --sec: #C9CCD0;
  --sub: #A0A4A8;
  --flv: #D9CFC2;
  --line: #2A2D31;
  --band: #1A1D20;
  --accent: #FF5C9A;
  --fill: #E8186E;
  --chip-on: #ECECEC;
  --chip-on-ink: #111315;
  --now-bg: #24171D;
  --tool-line: #33373C;
  --trail: #7DBF9A;
  --trail-bg: #18241E;
  --trail-line: #2F3D35;
  --warn-bg: #2E2618;
  --warn-ink: #F2D7A0;
  --warn-icon: #F2B85C;
  --emerg-bg: #33181B;
  --emerg-ink: #F5AEB0;
}
/* Night shooting: every colour is a dim red, nothing bright or blue. */
.camp--red {
  --bg: #000000;
  --ink: #E05A4B;
  --sec: #E05A4B;
  --sub: #A8402F;
  --flv: #E05A4B;
  --line: #3A1410;
  --band: #0C0302;
  --accent: #E05A4B;
  --fill: #7A1F16;
  --on-fill: #F07A6A;
  --chip-on: #1F0A08;
  --chip-on-ink: #E05A4B;
  --now-bg: #1A0504;
  --tool-line: #5A1F18;
  --trail: #E05A4B;
  --trail-bg: #120403;
  --trail-line: #3A1410;
  --warn-bg: #1A0504;
  --warn-ink: #E05A4B;
  --warn-icon: #E05A4B;
  --emerg-bg: #1A0504;
  --emerg-ink: #E05A4B;
}
.camp :deep(a) { color: var(--accent); }

/* ── Headers ── */
.night {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: calc(12px + env(safe-area-inset-top, 0px)) 12px 12px 16px;
  border-bottom: 1px solid var(--line);
}
.night__name { font-size: 20px; font-weight: 500; line-height: 1.35; }
.hero-k { font-size: 13px; font-weight: 500; letter-spacing: 0.04em; }
.hero-t { font-family: var(--serif); font-size: 34px; font-weight: 300; line-height: 1.25; }
.hero-t--big { font-size: 44px; margin-top: 2px; }
.hero-s { font-size: 14px; margin-top: 2px; }
.hero-s--strong { font-size: 15px; font-weight: 500; }
.hero-soon { margin-top: 10px; display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; }
.hero-soon > span:first-child { font-family: var(--serif); font-size: 30px; font-weight: 300; line-height: 1.25; }
.hero-soon .hero-s { margin: 0; }
/* Stickers on the cover photo's bottom edge, half on the photo. */
.edge-stk { position: absolute; right: 18px; bottom: -22px; z-index: 1; }
.edge-stk--thanks { right: 16px; bottom: -44px; }
.staffbar { max-width: 40rem; margin: 0 auto; padding: 8px 16px; border-bottom: 1px solid var(--line); }
.staffbar a { margin-left: 10px; }

/* ── Content ── */
.main { max-width: 40rem; margin: 0 auto; }
.status {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 10px 16px;
  border-bottom: 1px solid var(--line);
}
.status svg { width: 14px; height: 14px; flex: none; fill: none; stroke: var(--trail); stroke-width: 2.5; stroke-linecap: round; stroke-linejoin: round; }
.status--off { background: var(--warn-bg); color: var(--warn-ink); }
.notice {
  display: flex;
  gap: 12px;
  margin: 16px 16px 0;
  padding: 12px 14px;
  border-radius: 12px;
  background: var(--warn-bg);
  color: var(--warn-ink);
}
.notice svg { width: 20px; height: 20px; flex: none; margin-top: 2px; fill: none; stroke: var(--warn-icon); stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.notice--info { background: var(--band); color: var(--ink); }
.notice--info svg { stroke: var(--sub); }
.notice--crit { background: var(--emerg-bg); color: var(--emerg-ink); }
.notice--crit svg { stroke: var(--emerg-ink); }
.notice__k { font-size: 13px; font-weight: 500; }
.notice__text { font-size: 14px; line-height: 1.45; white-space: pre-line; overflow-wrap: anywhere; }

/* ── Bottom tab bar ── */
.nav {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 20;
  background: var(--bg);
  border-top: 1px solid var(--line);
  padding-bottom: env(safe-area-inset-bottom, 0px);
  transition: background-color 0.6s ease;
}
.nav__inner { max-width: 40rem; margin: 0 auto; display: grid; grid-template-columns: repeat(var(--n), 1fr); }
.nav__tab {
  min-height: 58px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  border: 0;
  background: transparent;
  color: var(--sub);
  font: inherit;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
}
.nav__tab svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round; }
.nav__tab.is-on { color: var(--accent); }

/* ── Side rail (wide screens only) ── */
.rail { display: none; }

/* Tablets: the cover photo and page title line up with the content column. */
@media (min-width: 720px) {
  .camp--wide :deep(.hero-wrap) { max-width: calc(40rem - 32px); margin: 16px auto 0; }
  .camp--wide :deep(.hero) { border-radius: 16px; }
  .camp--wide :deep(.head) { max-width: 40rem; margin: 0 auto; padding-top: calc(28px + env(safe-area-inset-top, 0px)); }
  .camp--wide .nav__inner { max-width: 28rem; }
}

/* Laptops and up: a side rail with the tabs; the content column sits beside
   it, and the pair is centred on the screen. */
@media (min-width: 1024px) {
  .camp--wide.camp--rail {
    display: grid;
    grid-template-columns: 220px minmax(0, 720px);
    column-gap: 56px;
    justify-content: center;
    align-items: start;
    padding: 0 32px 64px;
  }
  .camp--wide.camp--rail .nav { display: none; }
  .camp--wide.camp--rail .rail {
    position: sticky;
    top: 0;
    height: 100dvh;
    display: flex;
    flex-direction: column;
    gap: 28px;
    padding: 40px 0 28px;
  }
  .rail__brand { display: flex; flex-direction: column; gap: 2px; }
  .rail__name { font-family: var(--serif); font-size: 30px; font-weight: 300; line-height: 1.25; }
  .rail__nav { display: flex; flex-direction: column; gap: 2px; }
  .rail__tab {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 44px;
    padding: 0 12px;
    border: 0;
    border-radius: 10px;
    background: none;
    color: var(--sec);
    font: inherit;
    font-size: 15px;
    font-weight: 500;
    text-align: left;
    cursor: pointer;
  }
  .rail__tab svg { width: 20px; height: 20px; flex: none; fill: none; stroke: currentColor; stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round; }
  .rail__tab:hover { background: var(--band); color: var(--ink); }
  .rail__tab.is-on { background: var(--now-bg); color: var(--accent); }
  .rail__tools { margin-top: auto; }
  .camp--wide.camp--rail .body { min-width: 0; }
  .camp--wide.camp--rail .main { max-width: none; }
  .camp--wide.camp--rail .staffbar { max-width: none; }
  /* The rail carries the club line and the tools, so the cover and the page
     head drop theirs. */
  .camp--wide.camp--rail :deep(.hero__top), .camp--wide.camp--rail .night :deep(.tools), .camp--wide.camp--rail :deep(.head .tools) { display: none; }
  .camp--wide.camp--rail :deep(.hero-wrap) { max-width: none; margin: 40px 0 0; }
  .camp--wide.camp--rail :deep(.hero) { min-height: 280px; }
  .camp--wide.camp--rail :deep(.head) { max-width: none; padding: 48px 16px 8px; }
  .camp--wide.camp--rail :deep(.head__title) { font-size: 40px; }
  .camp--wide.camp--rail .night { padding-top: 40px; }
}

@media (prefers-reduced-motion: reduce) {
  .camp, .nav { transition: none; }
}
</style>

<style>
/* Mascot stickers (CampSticker): off when the camper turned them off, and in
   red mode so nothing bright breaks night vision. */
.camp .mascot { pointer-events: none; user-select: none; -webkit-user-drag: none; }
.camp--nostick .mascot, .camp--red .mascot { display: none !important; }

/* Section breaks (camp--sep). Every section starts with a real heading and
   sits on its own between bands, so sections no longer run together. */
.camp .sec-new { display: none; }
.camp--sep .sec-new { display: block; }
.camp--sep { --band-w: 12px; }
.camp--sep.camp--day { --band: #ECEBE7; }
.camp--sep.camp--dusk { --band: #2E2219; }
.camp--sep.camp--dark { --band: #1F2226; }
.camp--sep.camp--red { --band: #170605; }
.camp.camp--sep h2.r-lbl, .camp.camp--sep h3.r-lbl {
  font-family: var(--serif); font-size: 21px; font-weight: 400; line-height: 1.3; letter-spacing: 0; color: var(--ink); margin: 0 0 12px;
}
.camp.camp--sep .route > p.r-lbl { font-size: 12px; color: var(--sub); margin-bottom: 4px; }
.camp.camp--sep .d0,
.camp.camp--sep .route,
.camp.camp--sep .more,
.camp.camp--sep .remind,
.camp.camp--sep .prep-fold { border-top-width: var(--band-w); }
.camp.camp--sep .d0 { padding-top: 20px; }
.camp.camp--sep .pack__note { padding-bottom: 20px; }
.camp.camp--sep .prep-know { border-top: var(--band-w) solid var(--band); padding: 20px 16px 0; margin: 0; }
.camp.camp--sep .prep-know + .prep-fold { border-top: 0; }
.camp.camp--sep .team--new { display: flex; }
.camp.camp--sep .prep-fold--next { border-top-width: 1px; }
.camp.camp--sep .routecard { border-bottom-width: var(--band-w); }
.camp.camp--sep .more__h { padding-top: 20px; margin-bottom: 4px; }
.camp.camp--sep .today-next { border-top: var(--band-w) solid var(--band); margin-top: 16px; padding-top: 20px; }
.camp.camp--sep .hs { padding-top: 20px; padding-bottom: 20px; }
.camp.camp--sep .hs + .hs { border-top: var(--band-w) solid var(--band); }
.camp.camp--sep .hs .rows > li:last-child,
.camp.camp--sep .hs .fold:last-of-type { border-bottom: 0; }

/* Type roles and small parts shared by the camp tab components. */
.camp .r-lbl { font-size: 13px; font-weight: 500; line-height: 1.4; letter-spacing: 0.02em; color: var(--ink); }
.camp .r-sec { font-size: 14px; font-weight: 400; line-height: 1.45; color: var(--sec); }
.camp .r-sub { font-size: 13px; font-weight: 400; line-height: 1.55; color: var(--sub); }
.camp .r-flv { font-family: var(--serif); font-size: 15px; font-weight: 400; line-height: 1.5; font-style: italic; font-variant-numeric: lining-nums; color: var(--flv); }
.camp:lang(th) .r-flv, .camp :lang(th) .r-flv { font-style: normal; }
.camp .r-meta { font-size: 12px; font-weight: 500; line-height: 1.4; letter-spacing: 0.01em; color: var(--sub); }
.camp .num { font-variant-numeric: tabular-nums; }
.camp .serif { font-family: var(--serif); font-weight: 300; }
.camp .sec { padding: 16px 16px 0; }
.camp .sec-h { font-family: var(--serif); font-size: 26px; font-weight: 300; line-height: 1.25; }
.camp .rows { list-style: none; margin: 0; padding: 0; }
.camp .rows > li { border-bottom: 1px solid var(--line); }
.camp .chips { display: flex; gap: 8px; overflow-x: auto; padding: 8px 16px 12px; scrollbar-width: none; }
.camp .chips::-webkit-scrollbar { display: none; }
.camp .chip {
  flex: none;
  width: 52px;
  min-height: 56px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: transparent;
  color: var(--ink);
  font: inherit;
  line-height: 1.2;
  cursor: pointer;
}
.camp .chip small { font-size: 11px; color: var(--sub); }
.camp .chip b { font-size: 17px; font-weight: 600; }
.camp .chip.is-on { background: var(--chip-on); border-color: var(--chip-on); color: var(--chip-on-ink); }
.camp .chip.is-on small { color: inherit; opacity: 0.8; }
.camp .fold { border-bottom: 1px solid var(--line); }
.camp .fold > summary {
  list-style: none;
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 56px;
  padding: 8px 0;
  cursor: pointer;
}
.camp .fold > summary::-webkit-details-marker { display: none; }
.camp .fold > summary > span { flex: 1; }
.camp .fold > summary svg { width: 20px; height: 20px; flex: none; fill: none; stroke: var(--sub); stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; transition: transform 0.2s ease; }
.camp .fold[open] > summary svg { transform: rotate(180deg); }
.camp .fold > summary:focus-visible { outline: 2px solid var(--ink); outline-offset: -2px; }
.camp .fold__body { padding: 0 0 12px; }
.camp .kv { display: flex; justify-content: space-between; gap: 16px; padding: 10px 0; border-top: 1px solid var(--line); }
.camp .kv:first-child { border-top: 0; }
.camp .kv > :last-child { text-align: right; color: var(--sec); }
.camp .link {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 56px;
  padding: 8px 0;
  color: var(--ink) !important;
  text-decoration: none;
  border: 0;
  background: none;
  font: inherit;
  width: 100%;
  text-align: left;
  cursor: pointer;
}
.camp .link > span { flex: 1; }
.camp .link svg { width: 20px; height: 20px; flex: none; fill: none; stroke: var(--sub); stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.camp .pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 36px;
  padding: 0 14px;
  border: 1px solid var(--accent);
  border-radius: 18px;
  background: transparent;
  color: var(--accent) !important;
  font: inherit;
  font-size: 14px;
  font-weight: 500;
  text-decoration: none;
  cursor: pointer;
}
.camp .pill svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.camp .warnline { color: var(--warn-ink); background: var(--warn-bg); padding: 2px 8px; border-radius: 6px; font-size: 13px; display: inline-block; margin-top: 4px; }
@media (prefers-reduced-motion: reduce) {
  .camp .fold > summary svg { transition: none; }
}
</style>
