<script setup lang="ts">
// The room screen for voting night. Staff run voting step by step from here,
// one challenge at a time, and every phone follows:
//   1 show   — the challenge's photos on the screen, phones wait
//   2 open   — phones show this challenge's photos and take one confirmed vote;
//              staff step through the photos by hand; the screen shows how
//              many have voted so far, never a per-photo tally
//   3 closed — votes frozen, no winner shown; then the next challenge
// Admin only (the laptop on the projector is signed in to the club admin).
//
// No contest shows who took a photo here; the server does not even send
// names. They come out only on the results reveal.
//
// Keys: ← → photo · G all photos · Enter next step · F full screen
import { renderSVG } from 'uqr'
import type { CampStickerPlacement } from '~~/shared/campStickers'

definePageMeta({ layout: 'camp' })

const { t } = useI18n()
const route = useRoute()
const id = computed(() => String(route.params.id || ''))

type LiveStage = 'show' | 'open' | 'closed'
interface ScreenState {
  competition: { id: string, title: string, status: string, accessMode: 'roster' | 'open' }
  live: { questionId: string | null, stage: LiveStage }
  attendees: number
  questions: Array<{ id: string, title: string, voters: number }>
  entries: Array<{ id: string, number: number, questionId: string | null, title: string | null, name: string | null, imageUrl: string }>
}

const { data, error, refresh } = await useFetch<ScreenState>(
  () => `/api/admin/competitions/${encodeURIComponent(id.value)}/screen`,
  { key: () => `camp-contest-screen-${id.value}`, server: false }
)

useSeoMeta({ title: () => data.value?.competition.title || t('camp.contest.title'), robots: 'noindex, nofollow' })

const voting = computed(() => data.value?.competition.status === 'voting')
const live = computed(() => data.value?.live ?? { questionId: null, stage: 'show' as LiveStage })

// Outside voting, staff browse with ↑ ↓; during voting the live challenge rules.
const browseIndex = ref(0)
const qIndex = computed(() => {
  const qs = data.value?.questions ?? []
  if (voting.value) {
    const i = qs.findIndex(q => q.id === live.value.questionId)
    return i
  }
  return Math.min(browseIndex.value, Math.max(0, qs.length - 1))
})
const question = computed(() => (qIndex.value >= 0 ? data.value?.questions[qIndex.value] ?? null : null))
const nextQuestion = computed(() => (qIndex.value >= 0 ? data.value?.questions[qIndex.value + 1] ?? null : null))
const photos = computed(() => (data.value?.entries ?? []).filter(e => e.questionId === question.value?.id))
const slide = ref(0)
const photo = computed(() => {
  const n = photos.value.length
  return n ? photos.value[((slide.value % n) + n) % n] ?? null : null
})
const grid = ref(false)
const autoplay = ref(true)

// Staff step through the photos by hand (← →); space still starts a slideshow.
autoplay.value = false

// A new challenge starts from its first photo.
watch(() => question.value?.id, () => { slide.value = 0; grid.value = false })

function step(by: number) {
  slide.value += by
  autoplay.value = false
}

function browse(by: number) {
  const n = data.value?.questions.length ?? 0
  if (!n || voting.value) return
  browseIndex.value = (qIndex.value + by + n) % n
  slide.value = 0
}

// ── Step-by-step voting controls ──
const busy = ref(false)
const liveError = ref('')
async function setLive(questionId: string | null, stage: LiveStage) {
  if (busy.value) return
  busy.value = true
  liveError.value = ''
  try {
    await $fetch(`/api/admin/competitions/${encodeURIComponent(id.value)}/live`, {
      method: 'POST',
      body: { questionId, stage }
    })
    await refresh()
  } catch (err) {
    liveError.value = (err as { data?: { message?: string } })?.data?.message || 'ทำรายการไม่สำเร็จ ลองอีกครั้ง'
  } finally {
    busy.value = false
  }
}
interface Action { label: string, run: () => void, disabled?: boolean }
const primary = computed<Action | null>(() => {
  if (!voting.value || !data.value) return null
  const first = data.value.questions[0]
  const q = question.value
  if (!q) return first ? { label: t('camp.contest.screenStart'), run: () => setLive(first.id, 'show') } : null
  if (live.value.stage === 'show') return { label: t('camp.contest.screenOpen'), run: () => setLive(q.id, 'open') }
  if (live.value.stage === 'open') return { label: t('camp.contest.screenClose'), run: () => setLive(q.id, 'closed') }
  const next = nextQuestion.value
  return next
    ? { label: t('camp.contest.screenNext'), run: () => setLive(next.id, 'show') }
    : { label: t('camp.contest.screenDone'), run: () => {}, disabled: true }
})
const secondary = computed<Action | null>(() => {
  const q = question.value
  if (!voting.value || !q || live.value.stage !== 'closed') return null
  return { label: t('camp.contest.screenReopen'), run: () => setLive(q.id, 'open') }
})
const STAGES: LiveStage[] = ['show', 'open', 'closed']
const stageIndex = computed(() => STAGES.indexOf(live.value.stage))

const STICKERS: CampStickerPlacement[] = [
  { id: 'how', name: 'stars', edge: 'how:top', x: 0.75, h: 120, flip: false },
  { id: 'done', name: 'thanks', edge: 'done:top', x: 0.5, h: 150, flip: false }
]

const pad = (n?: number) => String(n ?? 0).padStart(2, '0')
const contestUrl = ref('')
// A QR code of the contest link, big enough to scan from the back of the room.
const qrSvg = computed(() => (contestUrl.value ? renderSVG(`https://${contestUrl.value}`, { border: 1 }) : ''))

let slideTimer: ReturnType<typeof setInterval> | undefined
let pollTimer: ReturnType<typeof setInterval> | undefined
function onKey(event: KeyboardEvent) {
  if ((event.target as HTMLElement | null)?.closest('button, input, textarea')) return
  if (event.key === 'ArrowRight') step(1)
  else if (event.key === 'ArrowLeft') step(-1)
  else if (event.key === 'ArrowDown') { browse(1); event.preventDefault() }
  else if (event.key === 'ArrowUp') { browse(-1); event.preventDefault() }
  else if (event.key === 'Enter') { if (primary.value && !primary.value.disabled) primary.value.run(); event.preventDefault() }
  else if (event.key === ' ') { autoplay.value = !autoplay.value; event.preventDefault() }
  else if (event.key.toLowerCase() === 'g') grid.value = !grid.value
  else if (event.key.toLowerCase() === 'f') {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
    else document.documentElement.requestFullscreen().catch(() => {})
  }
}
onMounted(() => {
  contestUrl.value = `${location.host}${location.pathname.replace(/\/screen\/?$/, '')}`
  window.addEventListener('keydown', onKey)
  slideTimer = setInterval(() => { if (autoplay.value && !grid.value) slide.value++ }, 7000)
  pollTimer = setInterval(() => { if (!busy.value) refresh() }, 4000)
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey)
  clearInterval(slideTimer)
  clearInterval(pollTimer)
})
</script>

<template>
  <CampContestShell theme="dusk">
    <CampStickerLayer page="contest-screen" :defaults="STICKERS" class="scr">
      <p v-if="error" class="scr__msg">{{ t('camp.contest.screenAdminOnly') }}</p>
      <p v-else-if="!data" class="scr__msg">{{ t('camp.contest.loading') }}</p>

      <template v-else>
        <main class="stage">
          <!-- Voting not started yet -->
          <div v-if="voting && !question" class="big">
            <p class="r-meta">{{ data.competition.title }}</p>
            <h2 class="big__t">{{ t('camp.contest.liveIdleK') }}</h2>
            <p class="big__s">{{ t('camp.contest.screenIdle') }}</p>
          </div>

          <!-- The last challenge closed: every challenge is done -->
          <div v-else-if="voting && live.stage === 'closed' && !nextQuestion" class="big big--done" data-edge="done">
            <p class="r-meta side__cat">{{ data.competition.title }}</p>
            <h2 class="big__t">{{ t('camp.contest.allDoneTitle') }}</h2>
            <p class="big__s">{{ t('camp.contest.allDoneSub') }}</p>
          </div>

          <!-- Step 3: closed, no winner shown -->
          <div v-else-if="voting && live.stage === 'closed'" class="big">
            <p class="r-meta side__cat">{{ t('camp.contest.questionN', { n: qIndex + 1 }) }}</p>
            <h2 class="big__t">{{ t('camp.contest.screenClosedTitle', { q: question?.title }) }}</h2>
          </div>

          <p v-else-if="!photos.length" class="scr__msg">{{ t('compete.noEntries') }}</p>

          <!-- G shows every number at once -->
          <ul v-else-if="grid" class="all">
            <li v-for="p in photos" :key="p.id" class="all__cell">
              <img :src="p.imageUrl" alt="">
              <span class="all__num">{{ pad(p.number) }}</span>
            </li>
          </ul>

          <figure v-else-if="photo" class="one">
            <img :key="photo.id" class="one__img" data-edge="photo" :src="photo.imageUrl" alt="">
            <span class="one__num">{{ pad(photo.number) }}</span>
            <figcaption v-if="photo.title" class="one__cap">
              <span class="one__title">{{ photo.title }}</span>
            </figcaption>
          </figure>
        </main>

        <aside class="side">
          <p class="r-meta">{{ data.competition.title }}</p>
          <template v-if="question">
            <p class="side__cat r-meta">{{ t('camp.contest.questionN', { n: qIndex + 1 }) }}</p>
            <h1 class="side__q">{{ question.title }}</h1>
          </template>

          <div v-if="voting && question" class="steps">
            <span v-for="(st, i) in STAGES" :key="st" :class="{ 'is-done': i < stageIndex, 'is-now': i === stageIndex }">
              {{ t(`camp.contest.stage${st.charAt(0).toUpperCase()}${st.slice(1)}`) }}
            </span>
          </div>

          <p v-if="question && (!voting || live.stage !== 'closed')" class="r-sec">
            {{ t('camp.contest.photoCount', { n: photos.length }, photos.length) }}<template v-if="photo && !grid"> · {{ t('camp.contest.nowShowing', { n: pad(photo.number) }) }}</template>
          </p>
          <p v-if="voting && question && live.stage === 'show'" class="r-sub">{{ t('camp.contest.screenPhonesWait') }}</p>

          <!-- How many have voted in this challenge, never which photo leads -->
          <div v-if="voting && question && live.stage !== 'show'" class="voters" data-edge="voters">
            <b class="voters__n">{{ question.voters }}<span class="voters__of"> / {{ data.attendees }}</span></b>
            <span class="r-sec">{{ t('camp.contest.votedSoFar') }}</span>
          </div>
          <p v-if="voting && question && live.stage === 'closed'" class="r-sub">{{ t('camp.contest.screenPhonesNext') }}</p>

          <div v-if="!voting || live.stage === 'open'" class="how" data-edge="how">
            <p class="how__k">{{ t('camp.contest.howTitle') }}</p>
            <p class="how__t">{{ voting ? t('camp.contest.howBodyLive') : t('camp.contest.howBody') }}</p>
            <!-- eslint-disable-next-line vue/no-v-html -- built from our own link by uqr -->
            <div v-if="qrSvg" class="how__qr" role="img" :aria-label="contestUrl" v-html="qrSvg" />
          </div>

          <div v-if="primary" class="ctl">
            <p v-if="liveError" class="ctl__err">{{ liveError }}</p>
            <button class="btn" type="button" :disabled="busy || primary.disabled" @click="primary.run()">{{ primary.label }}</button>
            <button v-if="secondary" class="btn btn--line" type="button" :disabled="busy" @click="secondary.run()">{{ secondary.label }}</button>
          </div>

          <p class="keys r-meta">
            <template v-if="voting">{{ t('camp.contest.screenKeysLive') }}</template>
            <template v-else>{{ t('camp.contest.screenKeys') }}</template>
            <template v-if="voting && live.stage === 'open'"> · {{ t('camp.contest.screenNoTally') }}</template>
            <template v-else-if="autoplay"> · {{ t('camp.contest.autoplayOn') }}</template>
          </p>
        </aside>
      </template>
    </CampStickerLayer>
  </CampContestShell>
</template>

<style scoped>
.scr {
  height: 100dvh;
  display: grid;
  grid-template-columns: minmax(0, 1fr) 360px;
  /* One row exactly the screen's height: a tall photo used to grow the row,
     which pushed the side panel's buttons below the screen. */
  grid-template-rows: minmax(0, 100dvh);
  overflow: hidden;
  background: var(--hero);
}
.scr__msg { grid-column: 1 / -1; align-self: center; justify-self: center; font-size: 22px; color: var(--sub); }
.r-meta { font-family: var(--label); font-size: 12px; font-weight: 500; letter-spacing: 0.16em; text-transform: uppercase; color: var(--sub); }
.r-sec { font-size: 17px; line-height: 1.45; color: var(--sec); }

.stage { position: relative; display: flex; align-items: center; justify-content: center; padding: 28px; min-width: 0; min-height: 0; overflow: hidden; }
.one { position: relative; margin: 0; width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; }
/* Out of the flow and contain-fit: a tall portrait can't grow the row and get
   clipped, and every photo keeps its own shape, uncropped and unstretched. */
.one__img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; animation: fade 0.6s ease; }
@keyframes fade { from { opacity: 0; } }
.one__num {
  position: absolute;
  left: 0;
  top: 0;
  padding: 6px 18px;
  border-radius: 0;
  background: rgba(12, 12, 10, 0.82);
  color: #F5F4F0;
  font-family: var(--serif);
  font-size: 64px;
  font-weight: 300;
  line-height: 1.1;
}

.one__cap {
  position: absolute;
  left: 0;
  bottom: 0;
  max-width: 80%;
  padding: 12px 20px;
  border-radius: 0;
  background: rgba(12, 12, 10, 0.82);
  color: #fff;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.one__name { font-family: var(--serif); font-size: 36px; font-weight: 400; line-height: 1.2; }
.one__title { font-size: 20px; line-height: 1.4; color: rgba(255, 255, 255, 0.78); }

.all {
  list-style: none;
  margin: 0;
  padding: 0;
  width: 100%;
  max-height: 100%;
  overflow: auto;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
  gap: 12px;
}
.all__cell { position: relative; aspect-ratio: 1; border-radius: 0; overflow: hidden; background: var(--band); }
.all__cell img { width: 100%; height: 100%; object-fit: contain; display: block; }
.all__num {
  position: absolute;
  left: 6px;
  top: 6px;
  padding: 2px 10px;
  border-radius: 0;
  background: rgba(12, 12, 10, 0.82);
  color: #fff;
  font-size: 26px;
  font-weight: 500;
}

.all__name {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  padding: 18px 8px 6px;
  background: linear-gradient(transparent, rgba(12, 12, 10, 0.85));
  color: #fff;
  font-size: 15px;
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.side {
  min-height: 0;
  overflow-y: auto;
  border-left: 1px solid var(--line);
  padding: 36px 28px 24px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.side__cat { color: var(--accent); margin-top: 18px; }
.side__q { font-family: var(--serif); font-size: 38px; font-weight: 300; line-height: 1.2; }

/* The white card on the dark screen, the stars mascot standing on its top edge. */
.how {
  position: relative;
  margin-top: auto;
  padding: 18px 20px;
  border-radius: 0;
  border-top: 2px solid var(--fill);
  background: #F5F4F0;
  color: #1A1918;
}
.how__k { font-family: var(--label); font-size: 12px; font-weight: 500; letter-spacing: 0.12em; text-transform: uppercase; color: #E8186E; }
.how__t { font-size: 16px; line-height: 1.45; margin-top: 4px; }
.how__qr { width: 154px; max-width: 100%; margin-top: 12px; line-height: 0; }
.how__qr :deep(svg) { width: 100%; height: auto; display: block; }
.keys { margin-top: 12px; font-size: 12px; }

/* Step-by-step voting */
.voters { display: flex; align-items: baseline; gap: 10px; margin-top: 20px; padding-top: 20px; border-top: 1px solid var(--line); }
.voters__n { font-family: var(--serif); font-size: 60px; font-weight: 300; line-height: 1; color: var(--accent); }
.voters__of { font-size: 30px; color: var(--sub); }
.r-sub { font-size: 15px; line-height: 1.5; color: var(--sub); }
.big { display: flex; flex-direction: column; align-items: center; gap: 14px; text-align: center; max-width: 760px; }
.big__t { font-family: var(--serif); font-size: 64px; font-weight: 300; line-height: 1.15; }
.big__s { font-size: 22px; line-height: 1.45; color: var(--sec); }
.big--done { padding-top: 32px; border-top: 2px solid var(--fill); }
.big--done .big__t { font-size: 76px; }
.steps { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-top: 14px; }
.steps span { display: flex; flex-direction: column; gap: 8px; font-family: var(--label); font-size: 12px; font-weight: 500; letter-spacing: 0.06em; color: var(--sub); }
.steps span::before { content: ''; height: 3px; background: var(--line); }
.steps .is-done { color: var(--hero-ink); }
.steps .is-done::before { background: var(--hero-ink); }
.steps .is-now { color: var(--accent); }
.steps .is-now::before { background: var(--fill); }
.ctl { display: flex; flex-direction: column; gap: 10px; margin-top: auto; }
.how + .ctl { margin-top: 18px; }
.ctl__err { font-size: 14px; color: var(--accent); }
.btn {
  display: flex;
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
  cursor: pointer;
}
.btn:disabled { opacity: 0.5; cursor: default; }
.btn--line { background: transparent; color: var(--hero-ink); border-color: var(--hero-ink); }
</style>
