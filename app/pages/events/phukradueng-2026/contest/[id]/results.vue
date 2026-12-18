<script setup lang="ts">
// The results reveal for the camp contest, made for the projector: one
// category at a time, from the lowest podium place up to first. Public once
// the contest is in its results phase; admins can open it earlier to rehearse.
//
// Keys: → next · ← back
import type { CampStickerPlacement } from '~~/shared/campStickers'

definePageMeta({ layout: 'camp' })

const { t } = useI18n()
const route = useRoute()
const localePath = useLocalePath()
const id = computed(() => String(route.params.id || ''))

interface Row {
  id: string
  number: number
  questionId: string
  title: string | null
  name: string
  groupName: string | null
  attendeeVotes: number
  judgeVotes: number
  score: number
  rank: number
  imageUrl: string
}
interface ResultsState {
  competition: { id: string, title: string, scoring: 'public' | 'judges' | 'both', podiumPlaces: number }
  preview: boolean
  questions: Array<{ id: string, title: string }>
  results: Row[]
}

const { data, error } = await useFetch<ResultsState>(
  () => `/api/compete/${encodeURIComponent(id.value)}/results`,
  { key: () => `camp-contest-results-${id.value}` }
)
useSeoMeta({ title: () => data.value?.competition.title || t('camp.contest.title'), robots: 'noindex, nofollow' })

// Each category's podium, lowest place first, one step per place. Photos tied
// on a place share its step.
interface Place { rank: number, rows: Row[] }
const podiums = computed(() => {
  const d = data.value
  if (!d) return []
  return d.questions.map((question) => {
    const byRank = new Map<number, Row[]>()
    for (const row of d.results) {
      if (row.questionId !== question.id || row.score <= 0 || row.rank > d.competition.podiumPlaces) continue
      byRank.set(row.rank, [...(byRank.get(row.rank) ?? []), row])
    }
    const places: Place[] = [...byRank.entries()].map(([rank, rows]) => ({ rank, rows })).sort((a, b) => b.rank - a.rank)
    return { question, places }
  })
})

// Position in the show: category, and how many of its places are out (0 is
// the category's title card).
const qi = ref(0)
const step = ref(0)
const current = computed(() => podiums.value[qi.value] ?? null)
const revealed = computed(() => current.value?.places.slice(0, step.value) ?? [])
const top = computed(() => revealed.value[revealed.value.length - 1] ?? null)
const below = computed(() => revealed.value.slice(0, -1).reverse())
const done = computed(() => qi.value >= podiums.value.length)

function next() {
  if (done.value) return
  const places = current.value?.places.length ?? 0
  if (step.value < places) step.value++
  else { qi.value++; step.value = 0 }
}
function back() {
  if (step.value > 0) step.value--
  else if (qi.value > 0) {
    qi.value--
    step.value = podiums.value[qi.value]?.places.length ?? 0
  }
}
function onKey(event: KeyboardEvent) {
  if (event.key === 'ArrowRight' || event.key === ' ' || event.key === 'Enter') { next(); event.preventDefault() }
  else if (event.key === 'ArrowLeft') back()
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))

const STICKERS: CampStickerPlacement[] = [
  { id: 'below', name: 'thanks', edge: 'below:top', x: 0.85, h: 130, flip: false }
]

const pad = (n?: number) => String(n ?? 0).padStart(2, '0')
function score(row: Row) {
  const s = data.value?.competition.scoring
  if (s === 'judges') return t('compete.scoreJudges', { n: row.judgeVotes })
  if (s === 'both') return t('compete.scoreBoth', { score: row.score, votes: row.attendeeVotes, judges: row.judgeVotes })
  return t('camp.contest.votes', { n: row.attendeeVotes }, row.attendeeVotes)
}
function byline(row: Row) {
  return [t('camp.contest.photoNumber', { n: pad(row.number) }), row.name, row.groupName].filter(Boolean).join(' · ')
}
</script>

<template>
  <CampContestShell theme="dusk">
    <CampStickerLayer page="contest-results" :defaults="STICKERS" class="res" @click="next">
      <section v-if="error || !data" class="msg">
        <p class="r-meta">{{ t('camp.contest.kicker') }}</p>
        <h1 class="ttl">{{ t('compete.resultsNotYet') }}</h1>
        <NuxtLink :to="localePath(`/events/phukradueng-2026/contest/${id}`)" class="r-sec back" @click.stop>{{ t('compete.back') }}</NuxtLink>
      </section>

      <template v-else>
        <p v-if="data.preview" class="preview">{{ t('compete.previewBanner') }}</p>

        <!-- The end -->
        <section v-if="done" class="msg">
          <CampSticker name="thanks" :h="160" />
          <h1 class="ttl">{{ t('compete.congrats') }}</h1>
          <p class="r-sec">{{ t('compete.thanks') }}</p>
        </section>

        <!-- A category's title card -->
        <section v-else-if="current && !top" class="msg">
          <p class="r-meta acc">{{ t('camp.contest.categoryN', { n: qi + 1, total: podiums.length }) }}</p>
          <h1 class="ttl ttl--big">{{ current.question.title }}</h1>
          <p v-if="!current.places.length" class="r-sec">{{ t('compete.noResults') }}</p>
          <p class="r-meta">{{ data.competition.title }}</p>
        </section>

        <!-- Places, lowest first; the newest one big -->
        <section v-else-if="current && top" class="show">
          <figure class="show__ph">
            <img :key="top.rows[0]!.id" data-edge="photo" :src="top.rows[0]!.imageUrl" alt="">
          </figure>
          <div class="show__side">
            <p class="r-meta">{{ current.question.title }}</p>
            <p class="place" :class="{ 'place--first': top.rank === 1 }">
              {{ t('camp.contest.place', { n: top.rank }) }}<span v-if="top.rows.length > 1" class="r-sec"> · {{ t('camp.contest.tied') }}</span>
            </p>
            <template v-for="row in top.rows" :key="row.id">
              <h1 class="ttl">{{ row.title || t('compete.untitled') }}</h1>
              <p class="r-sec">{{ byline(row) }}</p>
              <p class="r-meta">{{ score(row) }}</p>
            </template>

            <div v-if="below.length" class="below" data-edge="below">
              <p v-for="place in below" :key="place.rank" class="below__row r-sec">
                <b>{{ t('camp.contest.place', { n: place.rank }) }}</b>
                · {{ place.rows.map(r => t('camp.contest.photoNumber', { n: pad(r.number) })).join(', ') }}
                · {{ place.rows.map(r => r.name).join(', ') }}
              </p>
            </div>
          </div>
        </section>

        <p class="keys r-meta">{{ t('camp.contest.revealKeys') }}</p>
      </template>
    </CampStickerLayer>
  </CampContestShell>
</template>

<style scoped>
.res { position: relative; height: 100dvh; overflow: hidden; cursor: pointer; user-select: none; background: var(--hero); }
.r-meta { font-family: var(--label); font-size: 13px; font-weight: 500; letter-spacing: 0.16em; text-transform: uppercase; color: var(--sub); }
.r-sec { font-size: 19px; line-height: 1.45; color: var(--sec); }
.acc { color: var(--accent); }
.ttl { font-family: var(--serif); font-size: 44px; font-weight: 300; line-height: 1.15; letter-spacing: -0.02em; }
.ttl--big { font-size: 64px; }

.msg {
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14px;
  padding: 40px;
  text-align: center;
}
.back { color: var(--accent); margin-top: 8px; }
.preview {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  z-index: 2;
  padding: 6px;
  text-align: center;
  font-size: 13px;
  background: var(--warn-bg);
  color: var(--warn-ink);
}

.show { height: 100%; display: grid; grid-template-columns: minmax(0, 1fr) 420px; }
.show__ph { margin: 0; padding: 32px; display: flex; align-items: center; justify-content: center; min-width: 0; }
.show__ph img { max-width: 100%; max-height: 100%; object-fit: contain; animation: rise 0.8s ease; }
@keyframes rise { from { opacity: 0; transform: translateY(12px); } }
.show__side {
  border-left: 1px solid var(--line);
  padding: 48px 32px 56px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.place { font-family: var(--label); font-size: 14px; font-weight: 500; letter-spacing: 0.16em; text-transform: uppercase; color: var(--sec); margin-top: 8px; }
.place--first { color: var(--accent); font-size: 16px; }

/* Places already shown sit under a line, the thanks mascot standing on it. */
.below { position: relative; margin-top: auto; padding-top: 16px; border-top: 1px solid var(--line); display: flex; flex-direction: column; gap: 8px; }
.below__row { font-size: 16px; }
.below__row b { font-weight: 500; color: var(--ink); }

.keys { position: absolute; right: 16px; bottom: 10px; font-size: 12px; opacity: 0.6; }
</style>
