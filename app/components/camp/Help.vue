<script setup lang="ts">
// Who to turn to and how to stay safe. No staff phone numbers in the code:
// guests get their group leader's number in the group's LINE chat. With
// `signin` on, a phone signed in on the camp list gets the staff numbers from
// the server (useCampContacts); everyone else sees only public numbers.
import { CAMP_ON_TOP, CAMP_PARK_HOURS } from '~~/shared/camp2026'
import type { CampContact, CampLang, CampMe } from '~/composables/useCamp'

const props = defineProps<{
  red: boolean
  staff?: boolean
  me: CampMe | null
  lang: CampLang
  stickers: boolean
  signin?: boolean
  contacts?: CampContact[] | null
  contactsLoading?: boolean
}>()
const emit = defineEmits<{ 'toggle-red': [], 'toggle-stickers': [], 'change-name': [], 'sign-out': [] }>()
const signed = computed(() => !!props.signin && !!props.me?.signed)
// Staff by group, in group order, then anyone with no group (like the camp
// book's own emergency contact). Your own group opens by itself.
const GROUP_COLORS: Record<number, string> = { 1: '#E5484D', 2: '#E93D82', 3: '#2F6FEB', 4: '#2E9E5B', 5: '#F2B705' }
const staffGroups = computed(() => {
  const list = props.contacts ?? []
  const nums = [...new Set(list.map(c => c.group).filter((n): n is number => typeof n === 'number'))].sort((a, b) => a - b)
  const out = nums.map(n => ({
    key: `g${n}`,
    label: t('camp.app.welcome.groupN', { n }),
    short: String(n),
    color: GROUP_COLORS[n] ?? 'var(--sub)',
    mine: group.value === n,
    people: list.filter(c => c.group === n)
  }))
  const rest = list.filter(c => typeof c.group !== 'number')
  if (rest.length) out.push({ key: 'other', label: t('camp.app.otherContacts'), short: t('camp.app.otherShort'), color: 'var(--sub)', mine: false, people: rest })
  return out
})
// One group at a time: your own group first, then whichever tab you tap.
const pickedGroup = ref<string | null>(null)
const openGroup = computed(() => {
  const list = staffGroups.value
  return list.find(g => g.key === pickedGroup.value) ?? list.find(g => g.mine) ?? list[0] ?? null
})
const isNurse = (c: CampContact) => /พยาบาล|nurse|first aid/i.test(c.role ?? '')
const { t, tm, rt } = useI18n()
const localePath = useLocalePath()

const rules = computed(() => (tm('camp.app.rules') as unknown[]).map(m => rt(m as Parameters<typeof rt>[0])))
const safety = computed(() => (tm('camp.app.safety') as unknown[]).map(m => rt(m as Parameters<typeof rt>[0])))
const group = computed(() => (typeof props.me?.group === 'number' ? props.me.group : null))
const meText = computed(() => {
  const me = props.me
  if (!me?.name) return t('camp.app.youNone')
  const line = me.group ? t('camp.app.meLine', { name: me.name, group: me.group }) : me.name
  return signed.value ? `${line} · ${t('camp.app.signedIn')}` : line
})
const chev = 'm6 9 6 6 6-6'
</script>

<template>
  <div>
    <section class="sec hs" aria-labelledby="help-sos">
      <h2 id="help-sos" class="r-lbl">{{ t('camp.app.sosTitle') }}</h2>
      <a class="sos" href="tel:1669">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z" /></svg>
        <span><b>{{ t('camp.app.call1669') }}</b><span class="sos__sub">{{ t('camp.app.sosSub') }}</span></span>
      </a>
      <p class="r-sub sos__note">{{ t('camp.app.emergencyLead') }} {{ t('camp.app.sosNote') }}</p>
    </section>

    <section class="sec hs" aria-labelledby="help-team">
      <h2 id="help-team" class="r-lbl">{{ t('camp.app.teamTitle') }}</h2>
      <ul class="rows">
        <template v-if="signed">
          <li v-if="!contacts?.length" class="team">
            <span>{{ t('camp.app.staffNums') }}</span>
            <span class="r-sec">{{ contactsLoading ? t('camp.app.contactsLoading') : t('camp.app.contactsEmpty') }}</span>
          </li>
          <li v-if="staffGroups.length" class="grp">
            <div class="grp__tabs" role="tablist" :aria-label="t('camp.app.teamTitle')">
              <button
                v-for="g in staffGroups"
                :id="`grp-tab-${g.key}`"
                :key="g.key"
                type="button"
                role="tab"
                class="grp__tab"
                :aria-selected="g.key === openGroup?.key"
                :aria-controls="`grp-panel-${g.key}`"
                @click="pickedGroup = g.key"
              >
                <span class="grp__sw" :style="red ? undefined : { background: g.color }" aria-hidden="true" />
                {{ g.short }}
              </button>
            </div>
            <div v-if="openGroup" :id="`grp-panel-${openGroup.key}`" role="tabpanel" :aria-labelledby="`grp-tab-${openGroup.key}`">
              <p class="grp__head r-sub">
                {{ openGroup.label }} · {{ t('camp.app.staffCount', { n: openGroup.people.length }) }}
                <span v-if="openGroup.mine" class="team__tag">{{ t('camp.app.yourGroup') }}</span>
              </p>
              <ul class="grp__list">
                <li v-for="(c, i) in openGroup.people" :key="i" class="grp__row">
                  <a class="team__tel" :href="`tel:${c.phone}`">{{ c.name }}</a>
                  <span class="r-sec grp__line">
                    <svg v-if="isNurse(c)" class="grp__nurse" viewBox="0 0 24 24" role="img" :aria-label="t('camp.app.nurseIcon')"><rect x="3" y="3" width="18" height="18" rx="5" /><path d="M12 8v8M8 12h8" /></svg>
                    {{ [c.role, campPhoneText(c.phone)].filter(Boolean).join(' · ') }}
                  </span>
                </li>
              </ul>
            </div>
          </li>
        </template>
        <template v-else>
          <li class="team">
            <span>{{ group ? t('camp.app.leaderYours') : t('camp.app.leaderTitle') }}</span>
            <span class="r-sec">{{ group ? t('camp.app.leaderGroup', { group }) : t('camp.app.leaderNoGroup') }}</span>
          </li>
          <li v-if="signin" class="team team--sign">
            <span>{{ t('camp.app.signInFor') }}<span class="r-sub">{{ t('camp.app.signInForSub') }}</span></span>
            <button type="button" class="pill" @click="emit('change-name')">{{ t('camp.app.signInBtn') }}</button>
          </li>
        </template>
        <li class="team">
          <span>{{ t('camp.app.rangersTitle') }}</span>
          <span class="r-sec">{{ t('camp.app.rangersSub') }}</span>
        </li>
        <li class="team team--new">
          <a class="team__tel" href="tel:042810833">{{ t('camp.app.parkOfficeTitle') }}</a>
          <span class="r-sec">{{ t('camp.app.parkOfficeSub') }}</span>
        </li>
        <li class="team team--new">
          <a class="team__tel" href="tel:042871016">{{ t('camp.app.hospitalTitle') }}</a>
          <span class="r-sec">{{ t('camp.app.hospitalSub') }}</span>
        </li>
        <li class="team team--new">
          <span>{{ t('camp.app.touristAidTitle') }}</span>
          <span class="r-sec"><a class="team__num" href="tel:0838731031">{{ t('camp.app.touristAidTop') }} 083-873-1031</a> · <a class="team__num" href="tel:0838937473">{{ t('camp.app.touristAidBase') }} 083-893-7473</a></span>
        </li>
        <li class="team team--new">
          <span>{{ t('camp.app.otherNumsTitle') }}</span>
          <span class="r-sec"><a class="team__num" href="tel:191">{{ t('camp.app.police') }} 191</a> · <a class="team__num" href="tel:1155">{{ t('camp.app.touristPolice') }} 1155</a></span>
        </li>
      </ul>
    </section>

    <section class="sec hs" aria-labelledby="help-rules">
      <h2 id="help-rules" class="r-lbl">{{ t('camp.app.rulesTitle') }}</h2>
      <ol class="rules">
        <li v-for="(r, i) in rules" :key="i" class="rule">
          <span class="rule__n num" aria-hidden="true">{{ String(i + 1).padStart(2, '0') }}</span>
          <span class="rule__t">{{ r }}</span>
        </li>
      </ol>
    </section>

    <section class="sec hs">
      <h2 class="r-lbl sec-new">{{ t('camp.app.secKnow') }}</h2>
      <details class="fold">
        <summary>
          <span>{{ t('camp.app.trailSafety') }}<span class="r-sub fold__sum">{{ t('camp.app.trailSafetySummary') }}</span></span>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="chev" /></svg>
        </summary>
        <ul class="fold__body bullets">
          <li v-for="(s, i) in safety" :key="i" class="r-sec">{{ s }}</li>
        </ul>
      </details>
      <details class="fold">
        <summary>
          <span>{{ t('camp.app.onTopTitle') }}<span class="r-sub fold__sum">{{ t('camp.app.onTopHelpSummary') }}</span></span>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="chev" /></svg>
        </summary>
        <div class="fold__body">
          <p v-for="r in CAMP_ON_TOP" :key="r.label.en" class="kv"><span>{{ r.label[lang] }}</span><span>{{ r.value[lang] }}</span></p>
        </div>
      </details>
      <details class="fold">
        <summary>
          <span>{{ t('camp.app.hoursTitle') }}<span class="r-sub fold__sum">{{ t('camp.app.hoursSummary') }}</span></span>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="chev" /></svg>
        </summary>
        <div class="fold__body">
          <p v-for="h in CAMP_PARK_HOURS" :key="h.name.en" class="kv"><span>{{ h.name[lang] }}</span><span class="num">{{ h.hours }}</span></p>
          <p class="r-sub">{{ t('camp.app.hoursNote') }}</p>
        </div>
      </details>
    </section>

    <section class="sec hs">
      <h2 class="r-lbl sec-new">{{ t('camp.app.secSettings') }}</h2>
      <div class="setting">
        <span>{{ t('camp.app.redMode') }}<span class="r-sub">{{ t('camp.app.redModeHint') }}</span></span>
        <button type="button" class="pill" :aria-pressed="red" @click="emit('toggle-red')">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" /></svg>
          {{ red ? t('camp.app.redModeOn') : t('camp.app.redMode') }}
        </button>
      </div>
      <div v-if="!staff" class="setting">
        <span>{{ t('camp.app.youTitle') }}<span class="r-sub">{{ meText }}</span></span>
        <button v-if="signed" type="button" class="pill" @click="emit('sign-out')">{{ t('camp.app.signOut') }}</button>
        <button v-else type="button" class="pill" @click="emit('change-name')">{{ t('camp.app.changeName') }}</button>
      </div>
      <div class="setting">
        <span><span id="help-stk">{{ t('camp.app.stickers') }}</span><span class="r-sub">{{ t('camp.app.stickersHint') }}</span></span>
        <button
          type="button"
          role="switch"
          class="toggle"
          :aria-checked="stickers"
          aria-labelledby="help-stk"
          @click="emit('toggle-stickers')"
        >
          <span aria-hidden="true" />
        </button>
      </div>
      <p v-if="staff" class="links">
        <NuxtLink :to="localePath('/events/phukradueng-2026/staff/help')">{{ t('camp.app.staffHelp') }}</NuxtLink>
        <NuxtLink :to="localePath('/events/phukradueng-2026/staff/sync')">{{ t('camp.app.staffSync') }}</NuxtLink>
      </p>
    </section>
  </div>
</template>

<style scoped>
.sec .r-lbl { margin-bottom: 8px; }
.rules { list-style: none; margin: 0; padding: 0; }
.rule { display: flex; align-items: baseline; gap: 14px; padding: 11px 0; border-top: 1px solid var(--line); }
.rule:first-child { border-top: 0; padding-top: 4px; }
.rule__n { flex: none; width: 24px; font-size: 15px; font-weight: 600; color: var(--accent); letter-spacing: 0.02em; }
.rule__t { color: var(--ink); line-height: 1.5; }
.sos {
  display: flex;
  align-items: center;
  gap: 14px;
  min-height: 64px;
  padding: 12px 16px;
  border-radius: 12px;
  background: var(--emerg-bg);
  color: var(--emerg-ink) !important;
  text-decoration: none;
}
.sos svg { width: 24px; height: 24px; flex: none; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.sos b { display: block; font-size: 18px; font-weight: 600; }
.sos__sub { display: block; font-size: 13px; }
.sos__note { margin-top: 8px; }
.team { display: flex; flex-direction: column; padding: 12px 0; }
.team--new { display: none; }
.team__top { display: flex; align-items: baseline; gap: 8px; }
.team__tag { font-size: 12px; color: var(--accent); }
.team--sign { flex-direction: row; align-items: center; justify-content: space-between; gap: 12px; }
.team--sign > span .r-sub { display: block; }
.team--sign .pill { flex: none; }
.grp { padding: 12px 0 4px; }
.grp__tabs { display: flex; flex-wrap: wrap; gap: 8px; }
.grp__tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 36px;
  padding: 0 14px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: transparent;
  color: var(--sec);
  font: inherit;
  font-size: 15px;
  cursor: pointer;
}
.grp__tab[aria-selected='true'] { border-color: var(--ink); color: var(--ink); font-weight: 500; }
.grp__tab:focus-visible { outline: 2px solid var(--ink); outline-offset: 2px; }
.grp__sw { width: 10px; height: 10px; flex: none; border-radius: 3px; background: var(--sub); }
.grp__head { display: flex; align-items: baseline; gap: 8px; margin: 14px 0 0; }
.grp__list { list-style: none; margin: 0; padding: 0 0 8px; }
.grp__row { display: flex; flex-direction: column; padding: 8px 0; }
.grp__line { display: flex; align-items: center; gap: 6px; }
.grp__nurse { width: 16px; height: 16px; flex: none; fill: none; stroke: var(--emerg-ink); stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
.team__tel, .team__num { color: inherit; text-decoration: underline; text-decoration-color: var(--line); text-underline-offset: 3px; }
.fold__sum { display: block; }
.bullets { margin: 0; padding: 0 0 12px 18px; }
.bullets li { padding: 3px 0; }
.setting { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 12px 0; border-bottom: 1px solid var(--line); }
.setting > span .r-sub { display: block; }
.setting .pill { flex: none; }
.links { display: flex; gap: 20px; padding: 16px 0; }
.toggle {
  flex: none;
  position: relative;
  width: 52px;
  height: 32px;
  padding: 0;
  border: 0;
  border-radius: 16px;
  background: var(--tool-line);
  cursor: pointer;
  transition: background-color 0.15s ease;
}
.toggle span {
  position: absolute;
  top: 4px;
  left: 4px;
  width: 24px;
  height: 24px;
  border-radius: 12px;
  background: var(--on-fill);
  transition: transform 0.15s ease;
}
.toggle[aria-checked='true'] { background: var(--accent); }
.toggle[aria-checked='true'] span { transform: translateX(20px); }
.toggle:focus-visible { outline: 2px solid var(--ink); outline-offset: 2px; }
@media (prefers-reduced-motion: reduce) {
  .toggle, .toggle span { transition: none; }
}
</style>
