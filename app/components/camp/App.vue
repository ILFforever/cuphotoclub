<script setup lang="ts">
// The camp app: one page that changes with the camp's phase.
//   before the bus leaves (15 Dec 21:00): Prepare · Schedule · Help
//   during camp:                          Today · Schedule · Trails · Help
//   after camp (21 Dec 06:00):            one recap page, no tabs
// The tab lives in `?tab=`, so a link can open a tab and Back works.
// Colours follow the time of day on the plateau; red mode is for night
// shooting. Temporary: see shared/camp2026.ts for how to take it down.
import type { CampPhase } from '~~/shared/camp2026'
import type { CampLang } from '~/composables/useCamp'

const props = defineProps<{ staff?: boolean }>()

type Tab = 'prep' | 'today' | 'schedule' | 'trails' | 'help'
const TABS: Record<Exclude<CampPhase, 'after'>, Tab[]> = {
  before: ['prep', 'schedule', 'help'],
  during: ['today', 'schedule', 'trails', 'help']
}

const { t, locale } = useI18n()
const switchLocalePath = useSwitchLocalePath()
const localePath = useLocalePath()
const route = useRoute()
const router = useRouter()

const now = useCampClock()
const phase = useCampPhase(now)
const { theme, red, toggleRed } = useCampTheme(now)
const { data: ap, error } = await useCampAp()
const lang = computed<CampLang>(() => (locale.value === 'th' ? 'th' : 'en'))

const tabs = computed<Tab[]>(() => (phase.value === 'after' ? [] : TABS[phase.value]))
const tab = computed<Tab | null>(() => {
  const q = route.query.tab
  const list = tabs.value
  if (!list.length) return null
  return typeof q === 'string' && (list as string[]).includes(q) ? q as Tab : list[0]!
})

function go(next: Tab) {
  if (next === tab.value) return
  router.replace({ query: { ...route.query, tab: next } })
  if (import.meta.client) window.scrollTo({ top: 0 })
}

const announcement = computed(() => {
  const a = ap.value?.control.announcement
  return a ? (a[lang.value] || a.th) : ''
})

// Offline: the browser says so, or the last poll failed while we still hold
// a copy (the service worker or the last good response).
const online = ref(true)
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
}
const offline = computed(() => !online.value || !!error.value)

// Background of the page behind the app, and the phone's status bar colour.
const BG: Record<string, string> = { day: '#FFFFFF', dusk: '#241B26', dark: '#111315', red: '#000000' }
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
})

const TAB_ICON: Record<Tab, string> = {
  prep: 'M5 4h14v16H5z M9 9h6 M9 13h6 M9 17h3',
  today: 'M12 3v2 M12 19v2 M3 12h2 M19 12h2 M12 8a4 4 0 1 1 0 8a4 4 0 1 1 0-8',
  schedule: 'M4 6h16 M4 12h16 M4 18h10',
  trails: 'M4 20l5-14 4 8 3-5 4 11',
  help: 'M12 3a9 9 0 1 1 0 18a9 9 0 1 1 0-18 M12 8v5 M12 16.5v.5'
}
</script>

<template>
  <div class="camp" :class="`camp--${theme}`">
    <header class="top">
      <div class="top__inner">
        <div class="top__brand">
          <p class="top__club">CU PHOTO</p>
          <p class="top__name">{{ t('camp.title') }}</p>
        </div>
        <div class="top__tools">
          <button
            type="button"
            class="tool"
            :class="{ 'is-on': red }"
            :aria-pressed="red"
            :aria-label="t('camp.app.redMode')"
            :title="t('camp.app.redModeHint')"
            @click="toggleRed"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a9 9 0 1 0 9 9a7 7 0 0 1-9-9z" /></svg>
          </button>
          <NuxtLink
            class="tool tool--lang"
            :to="switchLocalePath(locale === 'th' ? 'en' : 'th')"
            :lang="locale === 'th' ? 'en' : 'th'"
          >
            {{ t('camp.app.language') }}
          </NuxtLink>
        </div>
      </div>
      <p v-if="staff" class="top__staff">
        {{ t('camp.app.staffBanner') }}
        <NuxtLink :to="localePath('/events/phukradueng-2026/staff/help')">{{ t('camp.app.staffHelp') }}</NuxtLink>
        <NuxtLink :to="localePath('/events/phukradueng-2026/staff/sync')">{{ t('camp.app.staffSync') }}</NuxtLink>
      </p>
      <p v-if="offline" class="top__offline" role="status">{{ t('camp.app.offline') }}</p>
    </header>

    <main class="main">
      <section
        v-if="announcement && tab !== 'help'"
        class="ann"
        :class="`ann--${ap?.control.announcementLevel ?? 'info'}`"
        role="status"
      >
        <p class="ann__k">{{ t(`camp.announce.${ap?.control.announcementLevel ?? 'info'}`) }}</p>
        <p class="ann__text">{{ announcement }}</p>
      </section>

      <template v-if="ap">
        <CampRecap v-if="phase === 'after'" :ap="ap" :now="now" :lang="lang" :staff="!!props.staff" />
        <CampPrep v-else-if="tab === 'prep'" :ap="ap" :now="now" :lang="lang" />
        <CampToday v-else-if="tab === 'today'" :ap="ap" :now="now" :lang="lang" :staff="!!props.staff" />
        <CampSchedule v-else-if="tab === 'schedule'" :ap="ap" :now="now" :lang="lang" :staff="!!props.staff" />
        <CampTrails v-else-if="tab === 'trails'" :now="now" :lang="lang" />
        <CampHelp v-else-if="tab === 'help'" :red="red" :staff="!!props.staff" @toggle-red="toggleRed" />
      </template>
    </main>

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
          <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="TAB_ICON[k]" /></svg>
          <span>{{ t(`camp.app.tabs.${k}`) }}</span>
        </button>
      </div>
    </nav>

    <CampAnnouncement v-if="announcement" :text="announcement" :level="ap?.control.announcementLevel ?? 'info'" />
  </div>
</template>

<style scoped>
.camp {
  --bg: #FFFFFF;
  --ink: #1A1A1A;
  --sub: #5F6368;
  --line: #E6E6E3;
  --band: #F4F4F2;
  --accent: #C2125B;
  --fill: #E8186E;
  --on-fill: #FFFFFF;
  --trail: #2F6B4F;
  --warn-bg: #FFF4D6;
  --warn-ink: #7A5200;
  --emerg-bg: #FDECEC;
  --emerg-ink: #8A1C1C;
  min-height: 100dvh;
  background: var(--bg);
  color: var(--ink);
  font-family: 'Noto Sans Thai', 'Inter', sans-serif;
  font-weight: 400;
  font-size: 16px;
  line-height: 1.55;
  padding-bottom: calc(64px + env(safe-area-inset-bottom, 0px));
  transition: background-color 0.6s ease, color 0.6s ease;
}
.camp--dusk {
  --bg: #241B26;
  --ink: #F6EDE6;
  --sub: #CBB3A6;
  --line: #3E3040;
  --band: #2C222E;
  --accent: #F4A259;
  --fill: #F4A259;
  --on-fill: #241B26;
  --trail: #9ACBAE;
  --warn-bg: #3D2C1E;
  --warn-ink: #F4C989;
  --emerg-bg: #3E1F24;
  --emerg-ink: #F7B9B9;
}
.camp--dark {
  --bg: #111315;
  --ink: #ECEDEE;
  --sub: #A0A4A8;
  --line: #2A2D31;
  --band: #181B1E;
  --accent: #FF5C9A;
  --fill: #FF5C9A;
  --on-fill: #111315;
  --trail: #7DBF9A;
  --warn-bg: #2E2618;
  --warn-ink: #F2CB7C;
  --emerg-bg: #33181B;
  --emerg-ink: #F5AEB0;
}
/* Night shooting: every colour is a dim red, nothing bright or blue. */
.camp--red {
  --bg: #000000;
  --ink: #D9503F;
  --sub: #A8402F;
  --line: #3A1410;
  --band: #0C0302;
  --accent: #E05A4B;
  --fill: #7A1F16;
  --on-fill: #F07A6A;
  --trail: #E05A4B;
  --warn-bg: #1A0504;
  --warn-ink: #E05A4B;
  --emerg-bg: #1A0504;
  --emerg-ink: #E05A4B;
}
.camp :deep(a) { color: var(--accent); }

/* ── Header ── */
.top {
  position: sticky;
  top: 0;
  z-index: 20;
  background: var(--bg);
  border-bottom: 1px solid var(--line);
  padding-top: env(safe-area-inset-top, 0px);
  transition: background-color 0.6s ease;
}
.top__inner {
  max-width: 40rem;
  margin: 0 auto;
  padding: 0.7rem 1.1rem;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
}
.top__club {
  font-family: 'Inter', sans-serif;
  font-size: 0.68rem;
  font-weight: 500;
  letter-spacing: 0.14em;
  color: var(--accent);
}
.top__name { font-size: 1rem; font-weight: 500; line-height: 1.3; }
.top__tools { display: flex; align-items: center; gap: 0.4rem; }
.tool {
  min-width: 44px;
  min-height: 44px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: transparent;
  color: var(--ink);
  font: inherit;
  font-size: 0.85rem;
  text-decoration: none;
  cursor: pointer;
}
.camp :deep(.tool--lang) { color: var(--ink); padding: 0 0.9rem; }
.tool svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.6; }
.tool.is-on { background: var(--fill); border-color: var(--fill); color: var(--on-fill); }
.top__staff, .top__offline {
  max-width: 40rem;
  margin: 0 auto;
  padding: 0.45rem 1.1rem;
  font-size: 0.82rem;
  color: var(--sub);
  border-top: 1px solid var(--line);
}
.top__staff a { margin-left: 0.6rem; }
.top__offline { color: var(--warn-ink); background: var(--warn-bg); max-width: none; text-align: center; }

/* ── Content ── */
.main { max-width: 40rem; margin: 0 auto; }

.ann {
  margin: 1rem 1.1rem 0;
  padding: 0.85rem 1rem;
  border-left: 4px solid var(--accent);
  background: var(--band);
}
.ann--warn { border-left-color: #C58A00; background: var(--warn-bg); }
.ann--crit { border-left-color: #C81E3A; background: var(--emerg-bg); }
.camp--red .ann--warn, .camp--red .ann--crit { border-left-color: var(--accent); }
.ann__k { font-size: 0.75rem; font-weight: 600; letter-spacing: 0.06em; color: var(--sub); }
.ann__text { white-space: pre-line; overflow-wrap: anywhere; }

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
.nav__inner {
  max-width: 40rem;
  margin: 0 auto;
  display: grid;
  grid-template-columns: repeat(var(--n), 1fr);
}
.nav__tab {
  min-height: 56px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  border: 0;
  background: transparent;
  color: var(--sub);
  font: inherit;
  font-size: 0.75rem;
  cursor: pointer;
}
.nav__tab svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
.nav__tab.is-on { color: var(--accent); font-weight: 500; }

@media (prefers-reduced-motion: reduce) {
  .camp, .top, .nav { transition: none; }
}
</style>

<style>
/* Shared by the camp tab components (all rendered inside .camp). */
.camp .band { border-top: 8px solid var(--band); padding: 1.2rem 1.1rem; }
.camp .band:first-child { border-top: 0; }
.camp .h { font-size: 1.15rem; font-weight: 600; line-height: 1.35; margin-bottom: 0.6rem; }
.camp .k { font-size: 0.78rem; font-weight: 500; color: var(--sub); }
.camp .sub { color: var(--sub); font-size: 0.9rem; }
.camp .num { font-family: 'Inter', sans-serif; font-variant-numeric: tabular-nums; }
.camp .list { list-style: none; margin: 0; padding: 0; }
.camp .list > li:not(.row) { padding: 0.7rem 0; border-top: 1px solid var(--line); }
.camp .list > li:first-child { border-top: 0; }
.camp .pair { display: flex; justify-content: space-between; gap: 1rem; }
.camp .pair > :last-child { text-align: right; color: var(--sub); }
.camp .chips { display: flex; gap: 0.4rem; overflow-x: auto; padding: 0.9rem 1.1rem; scrollbar-width: none; }
.camp .chips::-webkit-scrollbar { display: none; }
.camp .chip {
  flex: none;
  min-height: 44px;
  padding: 0.35rem 0.85rem;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: transparent;
  color: var(--ink);
  font: inherit;
  font-size: 0.85rem;
  line-height: 1.25;
  text-align: center;
  cursor: pointer;
}
.camp .chip small { display: block; font-size: 0.72rem; color: var(--sub); }
.camp .chip.is-on { background: var(--fill); border-color: var(--fill); color: var(--on-fill); }
.camp .chip.is-on small { color: inherit; opacity: 0.85; }
.camp .warnline { color: var(--warn-ink); background: var(--warn-bg); padding: 0.2rem 0.5rem; font-size: 0.85rem; display: inline-block; margin-top: 0.3rem; }
.camp .btn {
  min-height: 48px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0 1.2rem;
  border: 0;
  border-radius: 999px;
  background: var(--fill);
  color: var(--on-fill);
  font: inherit;
  font-weight: 500;
  text-decoration: none;
  cursor: pointer;
}
.camp a.btn { color: var(--on-fill); }
.camp .btn--line { background: transparent; color: var(--ink); border: 1px solid var(--line); }
.camp a.btn--line { color: var(--ink); }
</style>
