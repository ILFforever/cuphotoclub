<script setup lang="ts">
// The room screen for voting night: each photo big with its number, so the
// room looks at the projector and votes on phones by number. Admin only (the
// laptop on the projector is signed in to the club admin).
//
// Keys: ← → category · space pause · G all photos / one photo · F full screen
import type { CampStickerPlacement } from '~~/shared/campStickers'

definePageMeta({ layout: 'camp' })

const { t } = useI18n()
const route = useRoute()
const id = computed(() => String(route.params.id || ''))

interface ScreenState {
  competition: { id: string, title: string, status: string }
  attendees: number
  questions: Array<{ id: string, title: string, voters: number }>
  entries: Array<{ id: string, number: number, questionId: string | null, title: string | null, imageUrl: string }>
}

const { data, error, refresh } = await useFetch<ScreenState>(
  () => `/api/admin/competitions/${encodeURIComponent(id.value)}/screen`,
  { key: () => `camp-contest-screen-${id.value}`, server: false }
)

useSeoMeta({ title: () => data.value?.competition.title || t('camp.contest.title'), robots: 'noindex, nofollow' })

const qIndex = ref(0)
const question = computed(() => data.value?.questions[qIndex.value] ?? null)
const photos = computed(() => (data.value?.entries ?? []).filter(e => e.questionId === question.value?.id))
const slide = ref(0)
const photo = computed(() => photos.value[slide.value % Math.max(1, photos.value.length)] ?? null)
const grid = ref(false)
const paused = ref(false)

function setQuestion(step: number) {
  const n = data.value?.questions.length ?? 0
  if (!n) return
  qIndex.value = (qIndex.value + step + n) % n
  slide.value = 0
}

const STICKERS: CampStickerPlacement[] = [
  { id: 'how', name: 'stars', edge: 'how:top', x: 0.75, h: 120, flip: false }
]

const pad = (n?: number) => String(n ?? 0).padStart(2, '0')
const contestUrl = ref('')

let slideTimer: ReturnType<typeof setInterval> | undefined
let pollTimer: ReturnType<typeof setInterval> | undefined
function onKey(event: KeyboardEvent) {
  if (event.key === 'ArrowRight') setQuestion(1)
  else if (event.key === 'ArrowLeft') setQuestion(-1)
  else if (event.key === ' ') { paused.value = !paused.value; event.preventDefault() }
  else if (event.key.toLowerCase() === 'g') grid.value = !grid.value
  else if (event.key.toLowerCase() === 'f') {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
    else document.documentElement.requestFullscreen().catch(() => {})
  }
}
onMounted(() => {
  contestUrl.value = `${location.host}${location.pathname.replace(/\/screen\/?$/, '')}`
  window.addEventListener('keydown', onKey)
  slideTimer = setInterval(() => { if (!paused.value && !grid.value) slide.value++ }, 7000)
  pollTimer = setInterval(() => { refresh() }, 8000)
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
          <p v-if="!photos.length" class="scr__msg">{{ t('compete.noEntries') }}</p>

          <ul v-else-if="grid" class="all">
            <li v-for="p in photos" :key="p.id" class="all__cell">
              <img :src="p.imageUrl" alt="">
              <span class="all__num">{{ pad(p.number) }}</span>
            </li>
          </ul>

          <figure v-else-if="photo" class="one">
            <img :key="photo.id" class="one__img" data-edge="photo" :src="photo.imageUrl" alt="">
            <figcaption class="one__num">{{ pad(photo.number) }}</figcaption>
          </figure>
        </main>

        <aside class="side">
          <p class="r-meta">{{ data.competition.title }}</p>
          <p class="side__cat r-meta">{{ t('camp.contest.categoryN', { n: qIndex + 1, total: data.questions.length }) }}</p>
          <h1 class="side__q">{{ question?.title }}</h1>
          <p class="r-sec">{{ t('camp.contest.photoCount', { n: photos.length }, photos.length) }}<template v-if="photo && !grid"> · {{ t('camp.contest.nowShowing', { n: pad(photo.number) }) }}</template></p>

          <div class="voters" data-edge="voters">
            <b class="voters__n">{{ question?.voters ?? 0 }}</b>
            <span class="r-sec">{{ t('camp.contest.votersOf', { n: data.attendees }) }}</span>
          </div>

          <div class="how" data-edge="how">
            <p class="how__k">{{ t('camp.contest.howTitle') }}</p>
            <p class="how__t">{{ t('camp.contest.howBody') }}</p>
            <p class="how__url">{{ contestUrl }}</p>
          </div>

          <p class="keys r-meta">{{ t('camp.contest.screenKeys') }}<template v-if="paused"> · {{ t('camp.contest.paused') }}</template></p>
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
  overflow: hidden;
}
.scr__msg { grid-column: 1 / -1; align-self: center; justify-self: center; font-size: 22px; color: var(--sub); }
.r-meta { font-size: 14px; font-weight: 500; letter-spacing: 0.02em; color: var(--sub); }
.r-sec { font-size: 17px; line-height: 1.45; color: var(--sec); }

.stage { position: relative; display: flex; align-items: center; justify-content: center; padding: 28px; min-width: 0; }
.one { position: relative; margin: 0; width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; }
.one__img { max-width: 100%; max-height: 100%; object-fit: contain; animation: fade 0.6s ease; }
@keyframes fade { from { opacity: 0; } }
.one__num {
  position: absolute;
  left: 0;
  top: 0;
  padding: 6px 18px;
  border-radius: 10px;
  background: rgba(17, 17, 17, 0.82);
  color: #fff;
  font-size: 64px;
  font-weight: 600;
  line-height: 1.1;
}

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
.all__cell { position: relative; aspect-ratio: 1; border-radius: 6px; overflow: hidden; background: var(--band); }
.all__cell img { width: 100%; height: 100%; object-fit: cover; display: block; }
.all__num {
  position: absolute;
  left: 6px;
  top: 6px;
  padding: 2px 10px;
  border-radius: 6px;
  background: rgba(17, 17, 17, 0.82);
  color: #fff;
  font-size: 26px;
  font-weight: 600;
}

.side {
  border-left: 1px solid var(--line);
  padding: 36px 28px 24px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.side__cat { color: var(--accent); margin-top: 18px; }
.side__q { font-family: var(--serif); font-size: 38px; font-weight: 300; line-height: 1.2; }
.voters { display: flex; align-items: baseline; gap: 10px; margin-top: 20px; padding-top: 20px; border-top: 1px solid var(--line); }
.voters__n { font-size: 56px; font-weight: 600; line-height: 1; color: var(--accent); }

/* The white card on the dark screen, the stars mascot standing on its top edge. */
.how {
  position: relative;
  margin-top: auto;
  padding: 18px 20px;
  border-radius: 14px;
  background: #F5F4F0;
  color: #1A1918;
}
.how__k { font-size: 15px; font-weight: 600; }
.how__t { font-size: 16px; line-height: 1.45; margin-top: 4px; }
.how__url { font-size: 14px; margin-top: 10px; color: #5F5C55; overflow-wrap: anywhere; }
.keys { margin-top: 12px; font-size: 12px; }
</style>
