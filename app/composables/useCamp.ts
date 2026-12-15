import type { CampAp, CampDay, CampItem, CampPhase, CampTheme } from '~~/shared/camp2026'
import {
  CAMP_COVERS, CAMP_DAYS, CAMP_DAY_KEYS, bangkokNow, campDayOf, campPhase, campTheme, fromMinutes, toMinutes
} from '~~/shared/camp2026'

// Shared by the temporary /events/phukradueng-2026 pages.

const POLL_MS = 30_000
const CLOCK_MS = 15_000
const RED_KEY = 'camp2026-red'
const MODE_KEY = 'camp2026-mode'

// The live AP, refreshed on mount, every 30 s and whenever the tab comes back
// into view. The mount refresh matters: the pages are edge-cached (swr in
// nuxt.config.ts), so the AP baked into the HTML can be a little old. On the
// mountain the fetch often fails; useFetch then keeps the last data it had,
// and the service worker answers from its cache.
export function useCampAp() {
  // The server render reads the stored copy only (see the ap route).
  const res = useFetch<CampAp>('/api/events/phukradueng-2026/ap', {
    key: 'camp-ap',
    query: import.meta.server ? { ssr: '1' } : undefined
  })
  if (import.meta.client) {
    let timer: ReturnType<typeof setInterval> | undefined
    const onVisible = () => { if (document.visibilityState === 'visible') res.refresh() }
    onMounted(() => {
      res.refresh()
      timer = setInterval(() => res.refresh(), POLL_MS)
      document.addEventListener('visibilitychange', onVisible)
    })
    onBeforeUnmount(() => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    })
  }
  return res
}

// Dev only: `?at=2026-12-17T05:10` starts the clock at that Bangkok time, so
// any moment of any phase can be previewed. Ignored in production builds.
function devStartAt(): number | null {
  if (!import.meta.dev) return null
  const raw = useRoute().query.at
  const m = typeof raw === 'string' ? raw.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/) : null
  if (!m) return null
  return Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!) - 7 * 3600_000
}

// Epoch ms, seeded from the server render so hydration matches, then ticking.
export function useCampClock() {
  const startAt = devStartAt()
  const offset = startAt == null ? 0 : startAt - Date.now()
  const now = useState('camp-now', () => Date.now() + offset)
  if (import.meta.client) {
    let timer: ReturnType<typeof setInterval> | undefined
    onMounted(() => {
      now.value = Date.now() + offset
      timer = setInterval(() => { now.value = Date.now() + offset }, CLOCK_MS)
    })
    onBeforeUnmount(() => clearInterval(timer))
  }
  return now
}

// Colours follow the light on the plateau (day, dusk, dark) unless the camper
// picks one from the moon menu. Red is for night shooting. The pick stays on
// this phone only.
export type CampMode = 'auto' | CampTheme | 'red'
export const CAMP_MODES: CampMode[] = ['auto', 'day', 'dusk', 'dark', 'red']

export function useCampTheme(now: Ref<number>) {
  const mode = useState<CampMode>('camp-mode', () => 'auto')
  if (import.meta.client) {
    onMounted(() => {
      try {
        const saved = localStorage.getItem(MODE_KEY) as CampMode | null
        if (saved && CAMP_MODES.includes(saved)) mode.value = saved
        else if (localStorage.getItem(RED_KEY) === '1') mode.value = 'red'
      } catch { /* auto */ }
    })
  }
  function setMode(m: CampMode) {
    mode.value = m
    try { localStorage.setItem(MODE_KEY, m) } catch { /* this visit only */ }
  }
  function toggleRed() { setMode(mode.value === 'red' ? 'auto' : 'red') }
  const time = computed<CampTheme>(() => campTheme(bangkokNow(now.value).minutes))
  const theme = computed<CampTheme | 'red'>(() => (mode.value === 'auto' ? time.value : mode.value))
  const red = computed(() => mode.value === 'red')
  return { theme, red, toggleRed, mode, setMode, time }
}

export function useCampPhase(now: Ref<number>) {
  return computed<CampPhase>(() => campPhase(now.value))
}

export type CampLang = 'th' | 'en'
export type CampStatus = 'done' | 'now' | 'upcoming'

export interface CampView extends CampItem {
  key: string
  startMin: number
  endMin: number
  shownStart: string
  shownEnd: string | null
  delayed: boolean
  text: { title: string, detail: string, place: string, warning: string }
  status: CampStatus
}

export interface CampDayView {
  day: CampDay
  relation: 'past' | 'today' | 'future'
  nowMin: number
  delayMinutes: number
  items: CampView[]
  current: CampView | null
  next: CampView | null
  ended: boolean
}

// Which day the schedule opens on: today if it's a camp day, else the
// nearest one.
export function defaultCampDay(at: number): CampDay {
  const today = bangkokNow(at).date
  const day = campDayOf(today)
  if (day) return day
  return today < CAMP_DAYS.d0.date ? 'd0' : 'd5'
}

export function nextCampDay(day: CampDay): CampDay | null {
  return CAMP_DAY_KEYS[CAMP_DAY_KEYS.indexOf(day) + 1] ?? null
}

export function buildCampDay(
  ap: CampAp,
  day: CampDay,
  opts: { at: number, lang: CampLang, staff: boolean }
): CampDayView {
  const { lang, staff } = opts
  const now = bangkokNow(opts.at)
  const date = CAMP_DAYS[day].date
  const relation = date < now.date ? 'past' : date > now.date ? 'future' : 'today'
  const nowMin = relation === 'past' ? 24 * 60 : relation === 'future' ? -1 : now.minutes

  // A delay set in the sheet only applies on the day it's set for: today.
  const ctl = ap.control
  const delay = relation === 'today' ? ctl.delayMinutes : 0
  const delayFrom = ctl.delayFrom ? toMinutes(ctl.delayFrom) : -1

  const pick = (b: { th: string, en: string }) => b[lang] || b.th

  const items: CampView[] = ap.items
    .filter(i => i.day === day && (staff || !i.staffOnly))
    .map((i, idx) => {
      const rawStart = toMinutes(i.start)
      const rawEnd = i.end ? toMinutes(i.end) : rawStart
      const shift = delay && rawStart >= delayFrom ? delay : 0
      return {
        ...i,
        key: `${day}-${idx}`,
        startMin: rawStart + shift,
        endMin: rawEnd + shift,
        shownStart: fromMinutes(rawStart + shift),
        shownEnd: i.end ? fromMinutes(rawEnd + shift) : null,
        delayed: shift !== 0,
        text: { title: pick(i.title), detail: pick(i.detail), place: pick(i.place), warning: pick(i.warning) },
        status: 'upcoming' as CampStatus
      }
    })
    .sort((a, b) => a.startMin - b.startMin)

  // Rows can overlap (a lecture inside a longer block); the latest one to
  // start is the one happening now.
  let current: CampView | null = null
  for (const i of items) if (i.end && i.startMin <= nowMin && nowMin < i.endMin) current = i
  const next = items.find(i => i.startMin > nowMin) ?? null
  for (const i of items) {
    if (i === current) i.status = 'now'
    else if ((i.end ? i.endMin : i.startMin + 1) <= nowMin) i.status = 'done'
  }
  const ended = !current && !next && items.length > 0 && relation !== 'future'

  return { day, relation, nowMin, delayMinutes: delay, items, current, next, ended }
}

// Minutes as "in 12 min" or "in 2 h 5 min".
export function campIn(t: (k: string, p?: Record<string, unknown>) => string, minutes: number): string {
  if (minutes < 60) return t('camp.app.inMin', { n: minutes })
  return t('camp.app.inHours', { h: Math.floor(minutes / 60), m: minutes % 60 })
}

// Google Maps search for the park. A search, not coordinates, so it can't
// point at the wrong spot.
export const CAMP_MAPS_URL = 'https://www.google.com/maps/search/?api=1&query='
  + encodeURIComponent('อุทยานแห่งชาติภูกระดึง')

// Who this phone belongs to: a nickname and a group, picked on the welcome
// screen and kept on this phone. With sign-in on, the nickname and phone are
// checked once against the camp list and the server keeps a cookie; the phone
// number itself is never stored here.
const ME_KEY = 'camp2026-me'
// signed: the camp list knows this phone (see server/utils/campPeople.ts).
export interface CampMe { name: string, group: number | null, signed?: boolean }

export function useCampMe() {
  const me = useState<CampMe | null>('camp-me', () => null)
  const ready = useState('camp-me-ready', () => false)
  if (import.meta.client) {
    onMounted(() => {
      if (ready.value) return
      try {
        const raw = JSON.parse(localStorage.getItem(ME_KEY) || 'null')
        if (raw && typeof raw.name === 'string') me.value = { name: raw.name.slice(0, 40), group: typeof raw.group === 'number' ? raw.group : null, signed: raw.signed === true }
      } catch { /* none yet */ }
      ready.value = true
    })
  }
  function save(next: CampMe | null) {
    me.value = next
    try {
      if (next) localStorage.setItem(ME_KEY, JSON.stringify(next))
      else localStorage.removeItem(ME_KEY)
    } catch { /* this visit only */ }
  }
  return { me, ready, save }
}

// A cover photo for the time of day. The server render takes the first of the
// set; the phone then picks one at random, so each visit can differ.
export function useCampCover(set: Ref<keyof typeof CAMP_COVERS>) {
  const seed = useState('camp-cover-seed', () => 0)
  if (import.meta.client) onMounted(() => { if (!seed.value) seed.value = 1 + Math.floor(Math.random() * 1000) })
  return computed(() => {
    const list = CAMP_COVERS[set.value]
    return list[seed.value % list.length]!
  })
}

// "Tue 15 Dec" in the page's language.
export function campDateLabel(date: string, lang: CampLang, opts: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' }) {
  return new Intl.DateTimeFormat(lang === 'th' ? 'th-TH' : 'en-GB', { ...opts, timeZone: 'UTC' })
    .format(new Date(`${date}T00:00:00Z`))
}

// The club's mascot stickers along card and photo edges. On unless the camper
// turns them off (welcome or Help), kept on this phone only. Red mode hides
// them whatever this says (see .camp--red in components/camp/App.vue).
const STICKERS_KEY = 'camp2026-stickers'

export function useCampStickers() {
  const on = useState('camp-stickers', () => true)
  const ready = useState('camp-stickers-ready', () => false)
  if (import.meta.client) {
    onMounted(() => {
      if (ready.value) return
      try { on.value = localStorage.getItem(STICKERS_KEY) !== '0' } catch { /* on */ }
      ready.value = true
    })
  }
  function set(next: boolean) {
    on.value = next
    try { localStorage.setItem(STICKERS_KEY, next ? '1' : '0') } catch { /* this visit only */ }
  }
  return { on, set }
}

// The camp's emergency contacts, for a signed-in phone only. The last copy is
// kept on this phone so it opens without signal on the plateau, and dropped
// on sign-out or when the server says the phone isn't signed in any more.
const CONTACTS_KEY = 'camp2026-contacts'
export interface CampContact { name: string, role: string | null, phone: string, group: number | null }

export function useCampContacts(me: Ref<CampMe | null>, onSignedOut: () => void) {
  const contacts = ref<CampContact[] | null>(null)
  const loading = ref(false)
  async function load() {
    if (!me.value?.signed) {
      contacts.value = null
      return
    }
    try {
      const raw = JSON.parse(localStorage.getItem(CONTACTS_KEY) || 'null')
      if (Array.isArray(raw)) contacts.value = raw
    } catch { /* none yet */ }
    loading.value = true
    try {
      const res = await $fetch<{ contacts: CampContact[] }>('/api/events/phukradueng-2026/me')
      contacts.value = res.contacts
      try { localStorage.setItem(CONTACTS_KEY, JSON.stringify(res.contacts)) } catch { /* this visit only */ }
    } catch (err) {
      if ((err as { statusCode?: number })?.statusCode === 401) {
        forgetCampContacts()
        contacts.value = null
        onSignedOut()
      }
      // Offline: keep the copy on this phone.
    } finally {
      loading.value = false
    }
  }
  if (import.meta.client) onMounted(load)
  watch(() => me.value?.signed, load)
  return { contacts, loading }
}

export function forgetCampContacts() {
  try { localStorage.removeItem(CONTACTS_KEY) } catch { /* nothing kept */ }
}

export function campPhoneText(p: string) {
  return p.length === 10 ? `${p.slice(0, 3)}-${p.slice(3, 6)}-${p.slice(6)}` : p
}
