<script setup lang="ts">
// The camp photo contest on a camper's phone. One link for the whole contest:
// it shows what the phase allows (see /compete/[id] for the same flow in the
// club's general look). Not linked from anywhere yet: staff share the link.
//
//   not signed in → phone (camper contest, roster) or a name (staff and alumni, open)
//   submissions   → send a photo per category, change it until the cut-off
//   voting        → numbered photos, the same numbers as the room screen
//   closed        → votes frozen, results soon
//   results       → link to the reveal
//
// Two contests run on this page, each its own competition in admin: campers
// (roster, campers vote) and staff and alumni (open, anyone votes).
import type { CampStickerPlacement } from '~~/shared/campStickers'

definePageMeta({ layout: 'camp' })

const { t } = useI18n()
const localePath = useLocalePath()
const route = useRoute()
const id = computed(() => String(route.params.id || ''))
const api = computed(() => `/api/compete/${encodeURIComponent(id.value)}`)

type Status = 'draft' | 'submissions' | 'voting' | 'closed' | 'results'

interface Question {
  id: string
  title: string
  description: string | null
  maxEntriesPerPerson: number
  votesPerPerson: number
  votesPerJudge: number
  mine: { entries: number, remainingEntries: number, votesAllowed: number, votesUsed: number } | null
}

interface CompetitionState {
  competition: {
    id: string
    title: string
    description: string | null
    status: Status
    accessMode: 'roster' | 'open'
    needsAccessCode: boolean
    scoring: 'public' | 'judges' | 'both'
    maxBytesPerPhoto: number
  }
  questions: Question[]
  me: {
    name: string
    groupName: string | null
    role: 'attendee' | 'judge'
    code: string | null
    votedEntryIds: string[]
  } | null
}

interface EntryItem {
  id: string
  number?: number
  questionId: string | null
  title: string | null
  mine?: boolean
  imageUrl: string
}

const now = useCampClock()
const { theme: campThemeNow } = useCampTheme(now)
const theme = computed(() => (campThemeNow.value === 'red' ? 'dark' : campThemeNow.value))
const { me: campMe } = useCampMe()

const { data: state, refresh } = await useFetch<CompetitionState>(api, {
  key: () => `camp-contest-${id.value}`
})
if (import.meta.server && !state.value) {
  const event = useRequestEvent()
  if (event) setResponseStatus(event, 404)
}

const comp = computed(() => state.value?.competition ?? null)
const me = computed(() => state.value?.me ?? null)
const status = computed<Status>(() => comp.value?.status ?? 'draft')
const questions = computed(() => state.value?.questions ?? [])

useSeoMeta({
  title: () => comp.value?.title || t('camp.contest.title'),
  robots: 'noindex, nofollow'
})

const selectedId = ref<string | null>(null)
const active = computed(() => questions.value.find(q => q.id === selectedId.value) ?? questions.value[0] ?? null)

const errorMessage = ref('')
function apiMessage(err: unknown, fallback: string) {
  return (err as { data?: { message?: string } })?.data?.message || fallback
}

// ── Join ──
type JoinMode = 'phone' | 'open' | 'claim' | 'judge'
const joinMode = ref<JoinMode>(comp.value?.accessMode === 'open' ? 'open' : 'phone')
const phone = ref('')
const accessCode = ref('')
const nameInput = ref('')
const codeInput = ref('')
const match = ref<{ name: string, groupName: string | null } | null>(null)
const joining = ref(false)

// Staff and alumni join by name: start from the nickname this phone gave the
// camp app, so most people only tap Join.
watch(campMe, (value) => {
  if (value?.name && !nameInput.value) nameInput.value = value.name
}, { immediate: true })

function setJoinMode(mode: JoinMode) {
  joinMode.value = mode
  match.value = null
  errorMessage.value = ''
}

async function join(body: Record<string, unknown>) {
  joining.value = true
  errorMessage.value = ''
  try {
    const res = await $fetch<{ match?: { name: string, groupName: string | null }, signedIn?: boolean }>(
      `${api.value}/join`, { method: 'POST', body }
    )
    if (res.match) match.value = res.match
    if (res.signedIn) {
      match.value = null
      await refresh()
    }
  } catch (err) {
    errorMessage.value = apiMessage(err, t('compete.joinFailed'))
  } finally {
    joining.value = false
  }
}
const phoneBody = () => ({ mode: 'phone', phone: phone.value, code: accessCode.value || undefined })

async function leave() {
  await $fetch(`${api.value}/leave`, { method: 'POST' }).catch(() => {})
  mine.value = []
  gallery.value = []
  phone.value = ''
  codeInput.value = ''
  await refresh()
}

// ── Entries ──
const mine = ref<EntryItem[]>([])
const gallery = ref<EntryItem[]>([])
const votedIds = ref<string[]>([])
watch(me, (value) => { votedIds.value = value?.votedEntryIds ?? [] }, { immediate: true })

const showGallery = computed(() => status.value === 'voting' || status.value === 'closed')
const mineIn = (questionId: string) => mine.value.filter(entry => entry.questionId === questionId)
const mineHere = computed(() => (active.value ? mineIn(active.value.id) : []))
const remainingHere = computed(() =>
  active.value?.mine ? Math.max(0, active.value.maxEntriesPerPerson - mineHere.value.length) : 0)

// Numbered in the order photos arrived, the same for everyone and the same as
// the room screen, so "vote for 23" means one photo.
const galleryHere = computed(() =>
  gallery.value
    .filter(entry => entry.questionId === active.value?.id)
    .sort((a, b) => (a.number ?? 0) - (b.number ?? 0)))

function allowanceFor(questionId: string | null) {
  return questions.value.find(q => q.id === questionId)?.mine?.votesAllowed ?? 0
}
function votesUsedIn(questionId: string | null) {
  const inQuestion = new Set(gallery.value.filter(e => e.questionId === questionId).map(e => e.id))
  return votedIds.value.filter(entryId => inQuestion.has(entryId)).length
}
const allowedHere = computed(() => allowanceFor(active.value?.id ?? null))
const canVote = computed(() => status.value === 'voting' && allowedHere.value > 0)
const leftHere = computed(() => Math.max(0, allowedHere.value - votesUsedIn(active.value?.id ?? null)))

async function loadMine() {
  if (!me.value || me.value.role !== 'attendee') return
  try {
    mine.value = (await $fetch<{ entries: EntryItem[] }>(`${api.value}/mine`)).entries
  } catch (err) {
    errorMessage.value = apiMessage(err, t('compete.loadFailed'))
  }
}
async function loadGallery() {
  if (!me.value || !showGallery.value) return
  try {
    gallery.value = (await $fetch<{ entries: EntryItem[] }>(`${api.value}/entries`)).entries
  } catch (err) {
    errorMessage.value = apiMessage(err, t('compete.loadFailed'))
  }
}
onMounted(() => {
  watch([me, status], () => {
    loadMine()
    loadGallery()
  }, { immediate: true })
})

const uploadedKeys = ref<string[]>([])
async function onUploaded() {
  uploadedKeys.value = []
  await refresh()
  await loadMine()
}

async function saveTitle(entry: EntryItem) {
  try {
    await $fetch(`${api.value}/mine/${encodeURIComponent(entry.id)}`, {
      method: 'PATCH',
      body: { title: entry.title?.trim() || null }
    })
  } catch (err) {
    errorMessage.value = apiMessage(err, t('compete.saveFailed'))
  }
}
async function removeEntry(entry: EntryItem) {
  if (!confirm(t('camp.contest.removeConfirm'))) return
  try {
    await $fetch(`${api.value}/mine/${encodeURIComponent(entry.id)}`, { method: 'DELETE' })
    mine.value = mine.value.filter(item => item.id !== entry.id)
    await refresh()
  } catch (err) {
    errorMessage.value = apiMessage(err, t('compete.saveFailed'))
  }
}

// ── Voting ──
const busy = ref<string | null>(null)
async function toggleVote(entry: EntryItem) {
  if (!canVote.value || entry.mine || busy.value) return
  const voted = votedIds.value.includes(entry.id)
  const allowance = allowanceFor(entry.questionId)
  if (!voted && votesUsedIn(entry.questionId) >= allowance) {
    errorMessage.value = t('camp.contest.noVotesLeft', { n: allowance }, allowance)
    return
  }
  busy.value = entry.id
  errorMessage.value = ''
  try {
    const res = voted
      ? await $fetch<{ votedEntryIds: string[] }>(`${api.value}/votes/${encodeURIComponent(entry.id)}`, { method: 'DELETE' })
      : await $fetch<{ votedEntryIds: string[] }>(`${api.value}/votes`, { method: 'POST', body: { entryId: entry.id } })
    votedIds.value = res.votedEntryIds
  } catch (err) {
    errorMessage.value = apiMessage(err, t('compete.voteFailed'))
  } finally {
    busy.value = null
  }
}

// Jump to a number read off the room screen.
const jumpInput = ref('')
const flashId = ref<string | null>(null)
function jump() {
  const n = Number(jumpInput.value)
  const entry = galleryHere.value.find(e => e.number === n)
  if (!entry) {
    errorMessage.value = t('camp.contest.noSuchNumber', { n: jumpInput.value })
    return
  }
  errorMessage.value = ''
  viewer.value = entry
  flashId.value = entry.id
  jumpInput.value = ''
  setTimeout(() => { if (flashId.value === entry.id) flashId.value = null }, 2400)
}

const viewer = ref<EntryItem | null>(null)
function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape') viewer.value = null
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))

// Where the mascots stand until an admin arranges them (Arrange stickers).
const STICKERS: CampStickerPlacement[] = [
  { id: 'head', name: 'camera', edge: 'head:bottom', x: 0.92, h: 64, flip: false },
  { id: 'rules', name: 'ok', edge: 'rules:top', x: 0.9, h: 52, flip: false }
]

const pad = (n?: number) => String(n ?? 0).padStart(2, '0')
const resultsPath = computed(() => localePath(`/events/phukradueng-2026/contest/${id.value}/results`))
</script>

<template>
  <CampContestShell :theme="theme">
    <CampStickerLayer page="contest" :defaults="STICKERS" class="pg">
      <!-- Missing or still a draft -->
      <section v-if="!comp" class="solo">
        <p class="r-meta">{{ t('camp.contest.kicker') }}</p>
        <h1 class="ttl">{{ t('compete.notFoundTitle') }}</h1>
        <p class="r-sec">{{ t('compete.notFoundLead') }}</p>
        <NuxtLink :to="localePath('/events/phukradueng-2026')" class="btn btn--line">{{ t('camp.contest.backToCamp') }}</NuxtLink>
      </section>

      <template v-else>
        <header class="head" data-edge="head">
          <p class="r-meta head__k">{{ t('camp.contest.kicker') }} · <span class="head__phase">{{ t(`camp.contest.phase.${status}`) }}</span></p>
          <h1 class="ttl">{{ comp.title }}</h1>
          <p v-if="comp.description" class="r-sec head__lead">{{ comp.description }}</p>
        </header>

        <p v-if="errorMessage" class="alert" role="alert">{{ errorMessage }}</p>

        <!-- Results are public: no sign-in needed. -->
        <section v-if="status === 'results'" class="card">
          <h2 class="sec">{{ t('compete.resultsOut') }}</h2>
          <NuxtLink class="btn" :to="resultsPath">{{ t('compete.seeResults') }}</NuxtLink>
        </section>

        <!-- ── Not signed in ── -->
        <section v-else-if="!me" class="card">
          <template v-if="joinMode === 'phone'">
            <template v-if="!match">
              <h2 class="sec">{{ t('camp.contest.phoneTitle') }}</h2>
              <p class="r-sub">{{ t('camp.contest.phoneLead') }}</p>
              <form class="form" @submit.prevent="join(phoneBody())">
                <label class="field">
                  <span class="r-lbl">{{ t('compete.phoneLabel') }}</span>
                  <input v-model="phone" class="input" type="tel" inputmode="tel" autocomplete="tel" required placeholder="08x-xxx-xxxx">
                </label>
                <label v-if="comp.needsAccessCode" class="field">
                  <span class="r-lbl">{{ t('compete.accessCodeLabel') }}</span>
                  <input v-model="accessCode" class="input" type="text" autocomplete="off" autocapitalize="characters" required>
                </label>
                <button class="btn" type="submit" :disabled="joining || !phone">{{ joining ? t('compete.checking') : t('compete.continue') }}</button>
              </form>
            </template>
            <template v-else>
              <h2 class="sec">{{ t('compete.isThisYou') }}</h2>
              <p class="match">{{ match.name }}<span v-if="match.groupName" class="match__grp"> · {{ match.groupName }}</span></p>
              <div class="actions">
                <button class="btn" type="button" :disabled="joining" @click="join({ ...phoneBody(), confirm: true })">{{ t('compete.yesThatsMe') }}</button>
                <button class="btn btn--line" type="button" :disabled="joining" @click="match = null; phone = ''">{{ t('compete.notMe') }}</button>
              </div>
            </template>
          </template>

          <template v-else-if="joinMode === 'open'">
            <h2 class="sec">{{ t('camp.contest.openTitle') }}</h2>
            <p class="r-sub">{{ status === 'submissions' || status === 'voting' ? t('camp.contest.openLead') : t('camp.contest.openClosed') }}</p>
            <form class="form" @submit.prevent="join({ mode: 'open', name: nameInput, phone })">
              <label class="field">
                <span class="r-lbl">{{ t('camp.contest.nameLabel') }}</span>
                <input v-model="nameInput" class="input" type="text" maxlength="80" required autocomplete="nickname">
              </label>
              <label class="field">
                <span class="r-lbl">{{ t('compete.phoneLabel') }}</span>
                <input v-model="phone" class="input" type="tel" inputmode="tel" autocomplete="tel" required placeholder="08x-xxx-xxxx">
              </label>
              <button class="btn" type="submit" :disabled="joining || !nameInput.trim() || !phone">{{ joining ? t('compete.checking') : t('compete.join') }}</button>
            </form>
          </template>

          <template v-else>
            <h2 class="sec">{{ joinMode === 'judge' ? t('compete.judgeTitle') : t('compete.claimTitle') }}</h2>
            <form class="form" @submit.prevent="join({ mode: joinMode, code: codeInput })">
              <label class="field">
                <span class="r-lbl">{{ t('compete.codeLabel') }}</span>
                <input v-model="codeInput" class="input input--code" type="text" autocomplete="off" autocapitalize="characters" placeholder="CUPC-XXXXX-XXXXX" required>
              </label>
              <button class="btn" type="submit" :disabled="joining || !codeInput">{{ t('compete.signIn') }}</button>
            </form>
            <button class="link" type="button" @click="setJoinMode(comp.accessMode === 'open' ? 'open' : 'phone')">{{ t('compete.back') }}</button>
          </template>

          <button v-if="joinMode !== 'judge' && comp.scoring !== 'public'" class="link link--quiet" type="button" @click="setJoinMode('judge')">
            {{ t('compete.imJudge') }}
          </button>
        </section>

        <!-- ── Signed in ── -->
        <template v-else>
          <div class="who" data-edge="who">
            <p class="r-sec">
              {{ me.role === 'judge' ? t('compete.signedInJudge') : t('camp.contest.signedIn') }}
              <strong>{{ me.name }}</strong><span v-if="me.groupName"> · {{ me.groupName }}</span>
            </p>
            <button class="mini" type="button" @click="leave">{{ t('compete.notYou') }}</button>
          </div>

          <!-- Categories -->
          <nav v-if="questions.length > 1" class="cats" :aria-label="t('camp.contest.categories')">
            <button
              v-for="(q, i) in questions"
              :key="q.id"
              type="button"
              class="cat"
              :class="{ 'is-on': q.id === active?.id }"
              :aria-pressed="q.id === active?.id"
              @click="selectedId = q.id"
            >
              <small>{{ i + 1 }}</small>
              <span>{{ q.title }}</span>
              <i v-if="status === 'submissions' && me.role === 'attendee'" class="cat__dot" :class="{ 'is-sent': mineIn(q.id).length }" />
            </button>
          </nav>

          <div v-if="active" class="qhead">
            <h2 class="sec">{{ active.title }}</h2>
            <p v-if="active.description" class="r-sec">{{ active.description }}</p>
          </div>

          <!-- Submissions -->
          <template v-if="status === 'submissions'">
            <template v-if="me.role === 'attendee' && active">
              <ul v-if="mineHere.length" class="mine">
                <li v-for="entry in mineHere" :key="entry.id" class="mine__item">
                  <img class="mine__img" :src="entry.imageUrl" alt="" loading="lazy">
                  <div class="mine__body">
                    <p class="r-meta">{{ t('camp.contest.sent') }}</p>
                    <input
                      v-model="entry.title"
                      class="input input--slim"
                      type="text"
                      maxlength="120"
                      :placeholder="t('compete.titlePlaceholder')"
                      :aria-label="t('compete.titlePlaceholder')"
                      @change="saveTitle(entry)"
                    >
                    <button class="mini" type="button" @click="removeEntry(entry)">{{ t('camp.contest.remove') }}</button>
                  </div>
                </li>
              </ul>

              <div v-if="remainingHere > 0" class="zone">
                <p class="r-lbl">{{ mineHere.length ? t('camp.contest.addAnother') : t('camp.contest.sendOne') }}</p>
                <AdminR2ImageUploader
                  :key="active.id"
                  v-model="uploadedKeys"
                  :endpoint-base="`${api}/questions/${encodeURIComponent(active.id)}/sessions`"
                  :remember-signatures="false"
                  :handoff-to-dock="false"
                  :show-compress-control="false"
                  :max-bytes="comp.maxBytesPerPhoto"
                  :show-previews="false"
                  :max-files="remainingHere"
                  @uploaded="onUploaded"
                />
                <p class="r-sub">{{ t('camp.contest.resizeNote') }}</p>
              </div>
              <p v-else class="alert alert--quiet">{{ t('camp.contest.limitReached') }}</p>
            </template>
            <p v-else class="alert alert--quiet">{{ t('compete.judgeWait') }}</p>
          </template>

          <!-- Voting / closed -->
          <template v-else-if="showGallery">
            <p v-if="status === 'closed'" class="alert alert--quiet">{{ t('compete.closedNotice') }}</p>
            <template v-else-if="canVote">
              <p class="count"><b>{{ t('camp.contest.votesLeft', { left: leftHere, max: allowedHere }) }}</b> <span class="r-sub">· {{ t('camp.contest.voteHint') }}</span></p>
              <form class="jump" @submit.prevent="jump">
                <label class="r-lbl" for="jump-n">{{ t('camp.contest.jumpLabel') }}</label>
                <input id="jump-n" v-model="jumpInput" class="input input--num" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="3" :placeholder="t('camp.contest.jumpPlaceholder')">
                <button class="btn btn--line btn--slim" type="submit" :disabled="!jumpInput">{{ t('camp.contest.jumpGo') }}</button>
              </form>
            </template>
            <p v-else class="alert alert--quiet">
              {{ comp.scoring === 'judges' && me.role === 'attendee' ? t('compete.cannotVoteJudges') : t('compete.cannotVote') }}
            </p>

            <p v-if="!galleryHere.length" class="alert alert--quiet">{{ t('compete.noEntries') }}</p>
            <ul v-else class="grid" data-edge="photos">
              <li
                v-for="entry in galleryHere"
                :key="entry.id"
                class="tile"
                :class="{ 'is-voted': votedIds.includes(entry.id), 'is-mine': entry.mine, 'is-flash': flashId === entry.id }"
              >
                <button class="tile__view" type="button" :aria-label="t('camp.contest.viewNumber', { n: pad(entry.number) })" @click="viewer = entry">
                  <img class="tile__img" :src="entry.imageUrl" alt="" loading="lazy">
                  <span class="tile__num">{{ pad(entry.number) }}</span>
                </button>
                <p v-if="entry.mine" class="tile__foot r-meta">{{ t('camp.contest.yours') }}</p>
                <button
                  v-else-if="canVote"
                  class="tile__vote"
                  type="button"
                  :aria-pressed="votedIds.includes(entry.id)"
                  :disabled="busy === entry.id"
                  @click="toggleVote(entry)"
                >
                  {{ votedIds.includes(entry.id) ? t('camp.contest.voted') : t('compete.vote') }}
                </button>
              </li>
            </ul>
          </template>
        </template>

        <!-- Rules: the ones the site enforces, nothing it can't check. -->
        <details v-if="active && status !== 'results'" class="rules" data-edge="rules">
          <summary class="rules__sum">
            <span class="r-lbl">{{ t('camp.contest.rules') }}</span>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
          </summary>
          <ul class="rules__list r-sec">
            <li>{{ t('camp.contest.ruleEntries', { n: active.maxEntriesPerPerson }, active.maxEntriesPerPerson) }}</li>
            <li v-if="comp.scoring !== 'judges'">{{ t('camp.contest.ruleVotes', { n: active.votesPerPerson }, active.votesPerPerson) }}</li>
            <li>{{ comp.accessMode === 'roster' ? t('camp.contest.ruleWhoRoster') : t('camp.contest.ruleWhoOpen') }}</li>
            <li>{{ t('camp.contest.ruleNumbers') }}</li>
            <li>{{ t('camp.contest.ruleChange') }}</li>
          </ul>
        </details>
      </template>
    </CampStickerLayer>

    <div v-if="viewer" class="viewer" role="dialog" aria-modal="true" @click="viewer = null">
      <p class="viewer__num">{{ t('camp.contest.photoNumber', { n: pad(viewer.number) }) }}</p>
      <button class="viewer__close" type="button" :aria-label="t('compete.close')" @click="viewer = null">✕</button>
      <img class="viewer__img" :src="viewer.imageUrl" alt="" @click.stop>
      <p v-if="viewer.title" class="viewer__title">{{ viewer.title }}</p>
      <div v-if="canVote && !viewer.mine" class="viewer__bar" @click.stop>
        <button
          class="btn viewer__vote"
          type="button"
          :aria-pressed="votedIds.includes(viewer.id)"
          :disabled="busy === viewer.id"
          @click="toggleVote(viewer)"
        >
          {{ votedIds.includes(viewer.id) ? t('camp.contest.voted') : t('camp.contest.voteFor', { n: pad(viewer.number) }) }}
        </button>
      </div>
    </div>
  </CampContestShell>
</template>

<style scoped>
.pg {
  max-width: 560px;
  margin: 0 auto;
  padding: 0 18px calc(40px + env(safe-area-inset-bottom, 0px));
}
.solo { min-height: 80dvh; display: flex; flex-direction: column; justify-content: center; gap: 12px; }

.r-lbl { font-family: var(--label); font-size: 12px; font-weight: 500; line-height: 1.4; letter-spacing: 0.08em; text-transform: uppercase; color: var(--sub); }
.r-sec { font-size: 14px; line-height: 1.6; color: var(--sec); }
.r-sub { font-size: 13px; line-height: 1.65; color: var(--sub); }
.r-meta { font-family: var(--label); font-size: 12px; font-weight: 400; line-height: 1.5; letter-spacing: 0.06em; text-transform: uppercase; color: var(--sub); }
.ttl { font-family: var(--serif); font-size: 32px; font-weight: 300; line-height: 1.12; letter-spacing: -0.02em; }
.sec { font-family: var(--serif); font-size: 26px; font-weight: 300; line-height: 1.2; letter-spacing: -0.01em; }
strong, b { font-weight: 500; }
li::marker { color: var(--fill); }

/* Header: the club's dark band with a pink rule along its foot, full width,
   the camera mascot standing on the rule. */
.head {
  position: relative;
  margin: 0 -18px;
  padding: calc(30px + env(safe-area-inset-top, 0px)) 90px 22px 18px;
  background: var(--hero);
  color: var(--hero-ink);
  border-bottom: 2px solid var(--fill);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.head .r-meta { color: var(--hero-sub); }
.head .r-sec { color: var(--hero-sub); }
.head__phase { color: var(--hero-accent); }
.head__lead { margin-top: 2px; }


.card { padding: 22px 0 8px; display: flex; flex-direction: column; gap: 12px; align-items: flex-start; }
.form { width: 100%; display: flex; flex-direction: column; gap: 14px; margin-top: 4px; }
.field { display: flex; flex-direction: column; gap: 6px; }
.input {
  width: 100%;
  min-height: 48px;
  padding: 10px 14px;
  border: 1px solid var(--line);
  border-bottom-color: var(--ink);
  border-radius: 0;
  background: var(--field);
  color: var(--ink);
  font: inherit;
  font-size: 16px;
}
.input:focus { outline: 2px solid var(--accent); outline-offset: 1px; border-color: transparent; }
.input--code { letter-spacing: 0.08em; text-transform: uppercase; }
.input--slim { min-height: 40px; padding: 6px 10px; font-size: 14px; }
.input--num { width: 88px; text-align: center; font-size: 18px; }

.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 48px;
  padding: 0 20px;
  border: 1px solid var(--fill);
  border-radius: 0;
  background: var(--fill);
  color: var(--on-fill);
  font: inherit;
  font-size: 15px;
  font-weight: 500;
  text-decoration: none;
  cursor: pointer;
}
.btn:disabled { opacity: 0.5; cursor: default; }
.btn--line { background: transparent; color: var(--ink); border-color: var(--ink); }
.btn--slim { min-height: 44px; padding: 0 16px; }
.mini {
  flex: none;
  min-height: 32px;
  padding: 0 12px;
  border: 1px solid var(--line);
  border-radius: 0;
  background: transparent;
  color: var(--sec);
  font: inherit;
  font-size: 12px;
  letter-spacing: 0.02em;
  cursor: pointer;
}
.link {
  background: none;
  border: 0;
  padding: 6px 0;
  color: var(--accent);
  font: inherit;
  font-size: 14px;
  cursor: pointer;
  text-decoration: underline;
  text-underline-offset: 3px;
}
.link { text-decoration-color: var(--fill); }
.link--quiet { color: var(--sub); }
.match { font-family: var(--serif); font-size: 24px; font-weight: 400; }
.match__grp { color: var(--sub); font-weight: 400; }
.actions { display: flex; gap: 10px; flex-wrap: wrap; }

.alert {
  margin: 16px 0 0;
  padding: 12px 14px;
  border-radius: 0;
  border-left: 2px solid var(--warn-ink);
  background: var(--warn-bg);
  color: var(--warn-ink);
  font-size: 14px;
  line-height: 1.6;
}
.alert--quiet { background: var(--band); color: var(--sec); border-left-color: var(--fill); }
.code { font-family: ui-monospace, monospace; letter-spacing: 0.05em; color: var(--ink); }

.who {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 0;
  border-bottom: 1px solid var(--line);
}

/* Categories: tabs like the day tabs on the club's event pages, a pink
   bar under the one that's open. Scrolls sideways when they don't fit. */
.cats {
  display: flex;
  gap: 20px;
  overflow-x: auto;
  margin: 0 -18px;
  padding: 0 18px;
  border-bottom: 1px solid var(--line);
  scrollbar-width: none;
}
.cats::-webkit-scrollbar { display: none; }
.cat {
  position: relative;
  flex: none;
  display: flex;
  align-items: baseline;
  gap: 6px;
  min-height: 50px;
  padding: 16px 0 0;
  border: 0;
  border-bottom: 3px solid transparent;
  border-radius: 0;
  background: transparent;
  color: var(--sub);
  font-family: var(--serif);
  font-size: 17px;
  font-weight: 300;
  cursor: pointer;
}
.cat small { font-family: var(--label); font-size: 11px; font-weight: 500; color: var(--sub); }
.cat.is-on { border-bottom-color: var(--fill); color: var(--ink); }
.cat.is-on small { color: var(--fill); }
.cat__dot { align-self: center; width: 6px; height: 6px; border-radius: 50%; border: 1px solid currentColor; opacity: 0.5; }
.cat__dot.is-sent { background: var(--fill); border-color: var(--fill); opacity: 1; }

.qhead { padding: 18px 0 6px; display: flex; flex-direction: column; gap: 4px; }

.mine { list-style: none; margin: 8px 0 0; padding: 0; display: flex; flex-direction: column; }
.mine__item { display: flex; gap: 14px; padding: 12px 0; border-bottom: 1px solid var(--line); }
.mine__img { width: 96px; height: 96px; object-fit: cover; border-radius: 0; flex: none; background: var(--band); }
.mine__body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 8px; align-items: flex-start; }
.zone { margin-top: 16px; display: flex; flex-direction: column; gap: 10px; }

.count { margin: 12px 0 0; font-size: 15px; }
.count b { font-weight: 500; }
.jump { display: flex; align-items: center; gap: 10px; margin: 12px 0 4px; flex-wrap: wrap; }

.grid {
  list-style: none;
  margin: 14px 0 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px 10px;
}
.tile { display: flex; flex-direction: column; gap: 8px; }
.tile__view {
  position: relative;
  display: block;
  padding: 0;
  border: 0;
  border-radius: 0;
  overflow: hidden;
  background: var(--band);
  aspect-ratio: 1;
  cursor: zoom-in;
}
.tile__img { width: 100%; height: 100%; object-fit: cover; display: block; }
.tile__num {
  position: absolute;
  left: 0;
  top: 0;
  min-width: 38px;
  padding: 3px 9px;
  border-radius: 0;
  background: rgba(12, 12, 10, 0.84);
  color: #F5F4F0;
  font-family: var(--label);
  font-size: 14px;
  font-weight: 500;
  letter-spacing: 0.04em;
  text-align: center;
}
.tile.is-voted .tile__view { outline: 3px solid var(--accent); outline-offset: -3px; }
.tile.is-voted .tile__num { background: var(--fill); }
.tile.is-flash .tile__view { animation: flash 1.2s ease 2; }
@keyframes flash { 50% { box-shadow: 0 0 0 4px var(--accent); } }
.tile__foot { margin: 0; text-align: center; min-height: 40px; display: flex; align-items: center; justify-content: center; }
.tile__vote {
  min-height: 40px;
  border: 1px solid var(--line);
  border-radius: 0;
  background: transparent;
  color: var(--ink);
  font: inherit;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
}
.tile__vote[aria-pressed='true'] { background: var(--fill); border-color: var(--fill); color: var(--on-fill); }
.tile__vote:disabled { opacity: 0.6; }

/* Rules: under a 2px ink rule like the club's stop lists, the ok mascot
   standing on it. */
.rules { position: relative; margin-top: 64px; border-top: 2px solid var(--ink); }
.rules__sum { list-style: none; display: flex; align-items: center; justify-content: space-between; min-height: 52px; cursor: pointer; }
.rules__sum::-webkit-details-marker { display: none; }
.rules__sum svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2; transition: transform 0.2s; }
.rules[open] .rules__sum svg { transform: rotate(180deg); }
.rules__list { margin: 0 0 12px; padding-left: 18px; display: flex; flex-direction: column; gap: 6px; }

.viewer {
  position: fixed;
  inset: 0;
  z-index: 50;
  background: rgba(10, 10, 10, 0.94);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: calc(56px + env(safe-area-inset-top, 0px)) 12px calc(96px + env(safe-area-inset-bottom, 0px));
  color: #F5F4F0;
}
.viewer__num { position: absolute; top: calc(16px + env(safe-area-inset-top, 0px)); left: 18px; font-family: var(--label); font-size: 13px; font-weight: 500; letter-spacing: 0.12em; text-transform: uppercase; }
.viewer__close {
  position: absolute;
  top: calc(8px + env(safe-area-inset-top, 0px));
  right: 8px;
  width: 44px;
  height: 44px;
  border: 0;
  background: none;
  color: inherit;
  font-size: 20px;
  cursor: pointer;
}
.viewer__img { max-width: 100%; max-height: 100%; object-fit: contain; }
.viewer__title { font-size: 14px; color: #C9C6BE; text-align: center; }
.viewer__bar { position: absolute; left: 0; right: 0; bottom: calc(20px + env(safe-area-inset-bottom, 0px)); display: flex; justify-content: center; }
.viewer__vote { min-width: 200px; }
.viewer__vote[aria-pressed='true'] { background: #F5F4F0; border-color: #F5F4F0; color: #1A1918; }
</style>
