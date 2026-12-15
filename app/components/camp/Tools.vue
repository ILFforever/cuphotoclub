<script setup lang="ts">
// The two buttons at the top of every screen: switch language, and the moon,
// which opens a small menu of screen colours (Auto follows the time of day;
// Red is for night shooting). `on-photo` draws them for a cover photo.
import type { CampMode } from '~/composables/useCamp'
import { CAMP_MODES } from '~/composables/useCamp'

const props = defineProps<{ red: boolean, onPhoto?: boolean }>()
const { t, locale } = useI18n()
const switchLocalePath = useSwitchLocalePath()
const other = computed(() => (locale.value === 'th' ? 'en' : 'th'))

const now = useState<number>('camp-now', () => Date.now())
const { mode, setMode, time } = useCampTheme(now)

const open = ref(false)
const moon = ref<HTMLElement | null>(null)
const btn = ref<HTMLButtonElement | null>(null)
// Fixed to the screen so the cover photo's edge never clips it. It opens
// below the button, or above it when the button sits low (the side rail).
const pos = ref<Record<string, string>>({})
const MENU_W = 264
const MENU_H = 340

function toggle() {
  if (!open.value && btn.value) {
    const r = btn.value.getBoundingClientRect()
    const p: Record<string, string> = {}
    if (r.bottom + 8 + MENU_H > window.innerHeight && r.top - 8 - MENU_H > 0) p.bottom = `${Math.round(window.innerHeight - r.top + 8)}px`
    else p.top = `${Math.round(r.bottom + 8)}px`
    const rail = btn.value.closest('.rail__tools')
    if (rail) p.left = `${Math.round(rail.getBoundingClientRect().left)}px`
    else if (r.right - MENU_W < 8) p.left = `${Math.round(r.left)}px`
    else p.right = `${Math.round(window.innerWidth - r.right)}px`
    pos.value = p
  }
  open.value = !open.value
}
function close() { open.value = false }

function pick(m: CampMode) {
  setMode(m)
  open.value = false
  btn.value?.focus()
}
function onDown(e: PointerEvent) {
  if (moon.value && !moon.value.contains(e.target as Node)) open.value = false
}
function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape' && open.value) {
    open.value = false
    btn.value?.focus()
  }
}
watch(open, (v) => {
  if (!import.meta.client) return
  if (v) {
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    window.addEventListener('scroll', close, { passive: true })
    window.addEventListener('resize', close)
  } else {
    document.removeEventListener('pointerdown', onDown)
    document.removeEventListener('keydown', onKey)
    window.removeEventListener('scroll', close)
    window.removeEventListener('resize', close)
  }
})
onBeforeUnmount(() => { open.value = false })
</script>

<template>
  <div class="tools" :class="{ 'tools--photo': props.onPhoto, 'tools--red': props.red }">
    <NuxtLink class="tool tool--lang" :to="switchLocalePath(other)" :lang="other" :aria-label="t('camp.app.language')">
      {{ other.toUpperCase() }}
    </NuxtLink>
    <div ref="moon" class="moon">
      <button
        ref="btn"
        type="button"
        class="tool"
        :class="{ 'tool--pill': props.red }"
        aria-haspopup="true"
        :aria-expanded="open"
        :aria-label="t('camp.app.themeMenu')"
        @click="toggle"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" /></svg>
        <span v-if="props.red">{{ t('camp.app.redOnLabel') }}</span>
      </button>
      <Transition name="menu">
        <div v-if="open" class="menu" role="menu" :style="pos" :aria-label="t('camp.app.themeMenu')">
          <p class="menu__h">{{ t('camp.app.themeMenu') }}</p>
          <button
            v-for="m in CAMP_MODES"
            :key="m"
            type="button"
            role="menuitemradio"
            class="menu__i"
            :aria-checked="mode === m"
            @click="pick(m)"
          >
            <svg class="menu__ic" viewBox="0 0 24 24" aria-hidden="true">
              <template v-if="m === 'auto'"><circle cx="12" cy="12" r="8" /><path d="M12 4a8 8 0 0 1 0 16Z" class="fill" /></template>
              <template v-else-if="m === 'day'"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></template>
              <template v-else-if="m === 'dusk'"><path d="M7 17a5 5 0 0 1 10 0M3 17h18M12 5v3M5.6 10.6l1.4 1.4M18.4 10.6 17 12M3 21h18" /></template>
              <template v-else-if="m === 'dark'"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" /></template>
              <template v-else><circle cx="12" cy="12" r="6" class="dot" /></template>
            </svg>
            <span class="menu__t">
              {{ t(`camp.app.mode.${m}`) }}
              <span v-if="m === 'auto'" class="menu__s">{{ t('camp.app.modeAutoNow', { theme: t(`camp.app.mode.${time}`) }) }}</span>
              <span v-else-if="m === 'red'" class="menu__s">{{ t('camp.app.modeRedHint') }}</span>
            </span>
            <svg v-if="mode === m" class="menu__on" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>
          </button>
        </div>
      </Transition>
    </div>
  </div>
</template>

<style scoped>
.tools { display: flex; align-items: center; gap: 4px; }
.tool {
  min-width: 44px;
  height: 44px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 0 12px;
  border: 1px solid var(--tool-line);
  border-radius: 22px;
  background: var(--bg);
  color: var(--ink);
  font-family: var(--text);
  font-size: 14px;
  font-weight: 500;
  text-decoration: none;
  cursor: pointer;
}
.tool svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.tools--photo .tool { border: 0; background: rgba(0, 0, 0, 0.35); color: #FFFFFF; backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px); }
.tools--red .tool { background: #1F0A08; border: 1px solid #5A1F18; color: var(--ink); backdrop-filter: none; }
.tool--pill { padding: 0 14px; }
.tool--pill svg { width: 18px; height: 18px; }

.moon { position: relative; }
.menu {
  position: fixed;
  z-index: 60;
  width: 264px;
  padding: 6px;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: var(--bg);
  color: var(--ink);
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.22);
  text-align: left;
}
.menu__h { padding: 8px 10px 6px; font-size: 12px; font-weight: 500; letter-spacing: 0.04em; color: var(--sub); }
.menu__i {
  width: 100%;
  min-height: 44px;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 10px;
  border: 0;
  border-radius: 10px;
  background: none;
  color: inherit;
  font: inherit;
  font-size: 15px;
  text-align: left;
  cursor: pointer;
}
.menu__i:hover, .menu__i:focus-visible { background: var(--band); outline: none; }
.menu__i[aria-checked='true'] { font-weight: 500; }
.menu__ic, .menu__on { flex: none; width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.menu__ic .fill { fill: currentColor; stroke: none; }
.menu__ic .dot { fill: #E05A4B; stroke: none; }
.menu__on { margin-left: auto; color: var(--accent); stroke-width: 2.2; }
.menu__t { display: flex; flex-direction: column; line-height: 1.35; }
.menu__s { font-size: 12px; font-weight: 400; color: var(--sub); }
.menu-enter-active, .menu-leave-active { transition: opacity 0.14s ease, transform 0.14s ease; transform-origin: top right; }
.menu-enter-from, .menu-leave-to { opacity: 0; transform: scale(0.96) translateY(-4px); }
@media (prefers-reduced-motion: reduce) {
  .menu-enter-active, .menu-leave-active { transition: none; }
}
</style>
