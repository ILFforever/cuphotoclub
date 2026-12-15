<script setup lang="ts">
// First visit: a welcome over the cover photo, then a nickname and a group 1–5 (staff pick their group too),
// kept on this phone only (no camper list is published). Skip keeps it empty.
// With `signin` on, it asks for nickname + phone instead and checks them against
// the camp list on the server (server/utils/campPeople.ts); the group comes from
// the list. Anyone can continue as a guest, who sees no staff numbers.
// It also asks whether to show the mascot stickers (on unless turned off).
import { CAMP_COVERS, CAMP_DEPART, CAMP_GROUPS } from '~~/shared/camp2026'
import type { CampMe, CampLang } from '~/composables/useCamp'

const props = defineProps<{ lang: CampLang, initial?: CampMe | null, stickers: boolean, signin?: boolean }>()
const emit = defineEmits<{ done: [me: CampMe, stickers: boolean] }>()
const { t, locale } = useI18n()
const switchLocalePath = useSwitchLocalePath()
const other = computed(() => (locale.value === 'th' ? 'en' : 'th'))

const cover = CAMP_COVERS.prep[0]!
const name = ref(props.initial?.name ?? '')
const group = ref<number | null>(props.initial?.group ?? null)
const showStickers = ref(props.stickers)
const trimmed = computed(() => name.value.trim().slice(0, 40))
const departs = computed(() => t('camp.app.departs', {
  date: campDateLabel(CAMP_DEPART.date, props.lang),
  time: CAMP_DEPART.time
}))

const phone = ref('')
const checking = ref(false)
const signError = ref<'notFound' | 'locked' | 'offline' | null>(null)
const phoneOk = computed(() => phone.value.replace(/\D/g, '').length >= 9)

async function submit() {
  if (!trimmed.value) return
  if (!props.signin) {
    emit('done', { name: trimmed.value, group: group.value }, showStickers.value)
    return
  }
  if (!phoneOk.value || checking.value) return
  checking.value = true
  signError.value = null
  try {
    const res = await $fetch<{ name: string, group: number | null }>('/api/events/phukradueng-2026/me/signin', {
      method: 'POST',
      body: { nickname: trimmed.value, phone: phone.value }
    })
    emit('done', { name: trimmed.value, group: res.group, signed: true }, showStickers.value)
  } catch (err) {
    const code = (err as { statusCode?: number })?.statusCode
    signError.value = code === 404 ? 'notFound' : code === 429 ? 'locked' : 'offline'
  } finally {
    checking.value = false
  }
}
function guest() { emit('done', { name: trimmed.value, group: null, signed: false }, showStickers.value) }
function skip() { emit('done', { name: '', group: null }, showStickers.value) }

const dialog = ref<HTMLElement | null>(null)
onMounted(() => {
  document.documentElement.style.overflow = 'hidden'
  dialog.value?.focus()
})
onBeforeUnmount(() => { document.documentElement.style.overflow = '' })
</script>

<template>
  <div ref="dialog" class="wel" role="dialog" aria-modal="true" aria-labelledby="wel-title" tabindex="-1" @keydown.esc="skip">
    <div class="wel__inner">
      <CampSticker v-if="showStickers" name="camera" :h="94" class="wel__stk" />
      <div class="wel__photo">
        <img :src="cover.src" :alt="cover.alt[lang]" :style="{ objectPosition: cover.position }" decoding="async">
        <div class="wel__fade" aria-hidden="true" />
        <p class="wel__club" aria-hidden="true"><span>CU</span>PHOTOCLUB</p>
        <div class="wel__tools">
          <NuxtLink class="wel__btn wel__btn--lang" :to="switchLocalePath(other)" :lang="other" :aria-label="t('camp.app.language')">
            {{ other.toUpperCase() }}
          </NuxtLink>
          <button type="button" class="wel__btn" :aria-label="t('camp.app.welcome.skip')" @click="skip">×</button>
        </div>
      </div>

      <form class="wel__body" @submit.prevent="submit">
        <p class="wel__eyebrow">{{ t('camp.app.welcome.eyebrow') }}</p>
        <h1 id="wel-title" class="wel__title">{{ t('camp.app.welcome.title') }}</h1>
        <p class="wel__dates">{{ t('camp.app.welcome.dates') }}<span> · </span>{{ departs }}</p>
        <p class="wel__lead">{{ t('camp.app.welcome.lead') }}</p>
        <p class="wel__lead2">{{ t('camp.app.welcome.lead2') }}</p>
        <div class="wel__rule" aria-hidden="true" />

        <label v-if="!signin" for="wel-name" class="wel__ask">{{ t('camp.app.welcome.ask') }}</label>
        <p v-else class="wel__ask">{{ t('camp.app.welcome.signAsk') }}</p>
        <div class="wel__field">
          <label for="wel-name" class="wel__k">{{ t('camp.app.welcome.nickname') }}</label>
          <input id="wel-name" v-model="name" type="text" autocomplete="nickname" maxlength="40" enterkeyhint="done">
        </div>

        <div v-if="signin" class="wel__field">
          <label for="wel-phone" class="wel__k">{{ t('camp.app.welcome.phone') }}</label>
          <input id="wel-phone" v-model="phone" type="tel" inputmode="tel" autocomplete="tel" maxlength="20" enterkeyhint="go">
        </div>
        <p v-if="signin && signError" class="wel__err" role="alert">{{ t(`camp.app.welcome.${signError}`) }}</p>

        <fieldset v-if="!signin" class="wel__field wel__groups">
          <legend class="wel__k">{{ t('camp.app.welcome.group') }}</legend>
          <div class="wel__chips">
            <button
              v-for="g in CAMP_GROUPS"
              :key="g"
              type="button"
              class="wel__chip"
              :class="{ 'is-on': group === g }"
              :aria-pressed="group === g"
              @click="group = group === g ? null : g"
            >
              {{ g }}
            </button>
          </div>
        </fieldset>

        <div class="wel__switch">
          <span>
            <span id="wel-stk" class="wel__switch-t">{{ t('camp.app.welcome.stickers') }}</span>
            <span class="wel__switch-s">{{ t('camp.app.welcome.stickersSub') }}</span>
          </span>
          <button
            type="button"
            role="switch"
            class="wel__toggle"
            :aria-checked="showStickers"
            aria-labelledby="wel-stk"
            @click="showStickers = !showStickers"
          >
            <span aria-hidden="true" />
          </button>
        </div>

        <template v-if="signin">
          <button type="submit" class="wel__go" :disabled="!trimmed || !phoneOk || checking">
            {{ checking ? t('camp.app.welcome.signingIn') : t('camp.app.welcome.signIn') }}
          </button>
          <button type="button" class="wel__guest" @click="guest">{{ t('camp.app.welcome.guest') }}</button>
          <p class="wel__note">{{ t('camp.app.welcome.signNote') }}</p>
        </template>
        <template v-else>
          <button type="submit" class="wel__go" :disabled="!trimmed">
            {{ trimmed ? t('camp.app.welcome.enter', { name: trimmed }) : t('camp.app.welcome.enterEmpty') }}
          </button>
          <p class="wel__note">{{ t('camp.app.welcome.note') }}</p>
        </template>
      </form>
    </div>
  </div>
</template>

<style scoped>
.wel {
  position: fixed;
  inset: 0;
  z-index: 60;
  overflow-y: auto;
  background: #0C0C0A;
  color: #F5F4F0;
  font-family: 'Noto Serif Thai', 'Spectral', serif;
  font-size: 16px;
  font-weight: 300;
  line-height: 1.5;
  outline: none;
}
.wel__inner { position: relative; max-width: 30rem; margin: 0 auto; }
/* The camera mascot sits on the photo's bottom edge, beside the title. */
.wel__stk { position: absolute; top: calc(290px + env(safe-area-inset-top, 0px)); right: 22px; z-index: 1; transform: rotate(4deg); }
.wel__photo { position: relative; height: calc(354px + env(safe-area-inset-top, 0px)); overflow: hidden; }
.wel__photo img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.wel__fade { position: absolute; inset: 0; background: linear-gradient(to bottom, rgba(12, 12, 10, 0.35) 0%, rgba(12, 12, 10, 0.05) 38%, #0C0C0A 100%); }
.wel__club {
  position: absolute;
  top: calc(18px + env(safe-area-inset-top, 0px));
  left: 24px;
  font-family: 'Inter', sans-serif;
  font-size: 10px;
  font-weight: 500;
  letter-spacing: 0.22em;
  color: rgba(245, 244, 240, 0.85);
}
.wel__club span { color: #E8186E; }
.wel__tools { position: absolute; top: calc(10px + env(safe-area-inset-top, 0px)); right: 10px; display: flex; gap: 4px; }
.wel__btn {
  min-width: 44px;
  height: 44px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 0;
  background: rgba(12, 12, 10, 0.45);
  color: #F5F4F0;
  font-size: 22px;
  line-height: 1;
  text-decoration: none;
  cursor: pointer;
}
.wel__btn--lang { font-family: 'Inter', sans-serif; font-size: 12px; font-weight: 500; letter-spacing: 0.08em; }
.wel__body { position: relative; margin-top: -52px; padding: 0 24px calc(32px + env(safe-area-inset-bottom, 0px)); display: flex; flex-direction: column; gap: 12px; }
.wel__eyebrow { font-size: 12px; letter-spacing: 0.035em; color: #E8186E; }
.wel__title { font-size: 40px; font-weight: 200; line-height: 1.25; }
.wel__dates { font-size: 12px; letter-spacing: 0.06em; color: rgba(245, 244, 240, 0.68); }
.wel__dates span { color: #E8186E; }
.wel__lead { font-size: 15px; line-height: 1.7; color: rgba(245, 244, 240, 0.82); }
.wel__lead2 { font-size: 13px; color: rgba(245, 244, 240, 0.55); }
.wel__rule { height: 2px; background: #E8186E; margin: 12px 0 4px; }
.wel__ask { font-size: 19px; }
.wel__field { display: flex; flex-direction: column; gap: 6px; border: 0; margin: 0; padding: 0; min-width: 0; }
.wel__k { font-family: 'Inter', var(--text), sans-serif; font-size: 11px; letter-spacing: 0.06em; color: rgba(245, 244, 240, 0.6); padding: 0; margin-bottom: 6px; }
.wel__field input {
  box-sizing: border-box;
  width: 100%;
  height: 48px;
  padding: 0 13px;
  font: inherit;
  font-size: 16px;
  color: #F5F4F0;
  border: 1px solid rgba(245, 244, 240, 0.35);
  border-radius: 0;
  background: rgba(12, 12, 10, 0.72);
}
.wel__field input:focus { outline: none; border-color: #E8186E; }
.wel__chips { display: grid; grid-template-columns: repeat(5, 1fr); gap: 6px; }
.wel__chip {
  min-height: 48px;
  border: 1px solid rgba(245, 244, 240, 0.2);
  background: rgba(245, 244, 240, 0.05);
  color: #F5F4F0;
  font-family: 'Inter', var(--text), sans-serif;
  font-size: 15px;
  cursor: pointer;
}
.wel__chip:last-child { font-family: inherit; font-size: 13px; }
.wel__chip.is-on { border-color: #E8186E; background: rgba(232, 24, 110, 0.16); }
.wel__switch {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 6px;
  padding: 12px 0;
  border-top: 1px solid rgba(245, 244, 240, 0.16);
  border-bottom: 1px solid rgba(245, 244, 240, 0.16);
}
.wel__switch > span { flex: 1; }
.wel__switch-t { display: block; font-size: 16px; }
.wel__switch-s { display: block; font-size: 13px; line-height: 1.55; color: rgba(245, 244, 240, 0.55); }
.wel__toggle {
  flex: none;
  position: relative;
  width: 52px;
  height: 32px;
  padding: 0;
  border: 0;
  border-radius: 16px;
  background: rgba(245, 244, 240, 0.22);
  cursor: pointer;
  transition: background-color 0.15s ease;
}
.wel__toggle span {
  position: absolute;
  top: 4px;
  left: 4px;
  width: 24px;
  height: 24px;
  border-radius: 12px;
  background: #F5F4F0;
  transition: transform 0.15s ease;
}
.wel__toggle[aria-checked='true'] { background: #E8186E; }
.wel__toggle[aria-checked='true'] span { transform: translateX(20px); }
.wel__go {
  margin-top: 6px;
  min-height: 52px;
  border: 1px solid #E8186E;
  border-radius: 0;
  background: #E8186E;
  color: #F5F4F0;
  font: inherit;
  font-size: 15px;
  font-weight: 500;
  letter-spacing: 0.04em;
  cursor: pointer;
}
.wel__go:disabled { background: transparent; border-color: rgba(245, 244, 240, 0.35); color: rgba(245, 244, 240, 0.6); font-weight: 300; cursor: default; }
.wel__note { font-size: 12px; color: rgba(245, 244, 240, 0.5); }
.wel__guest {
  min-height: 48px;
  border: 1px solid rgba(245, 244, 240, 0.35);
  border-radius: 0;
  background: transparent;
  color: #F5F4F0;
  font: inherit;
  font-size: 15px;
  cursor: pointer;
}
.wel__err { font-size: 14px; line-height: 1.55; color: #FF8FB8; }
.wel :focus-visible { outline: 2px solid #E8186E; outline-offset: 2px; }
@media (prefers-reduced-motion: reduce) {
  .wel__toggle, .wel__toggle span { transition: none; }
}
</style>
