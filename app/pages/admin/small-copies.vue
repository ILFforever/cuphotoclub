<script setup lang="ts">
// One-time run that makes small copies (app/utils/smallCopies.ts) for photos
// uploaded before copies existed. It runs in this browser tab: each photo is
// downloaded, resized here and the two copies sent back. New uploads make their
// own copies, so after one full run this page should show nothing left to do.
definePageMeta({ layout: 'admin', middleware: 'admin' })

const { t } = useI18n()
const localePath = useLocalePath()

interface CopyStatus {
  indexReady: boolean
  total: number
  done: number
  missing: number
  copyBytes: number
  copyCount: number
}
interface MissingPage {
  items: Array<{ key: string, contentType: string, size: number }>
  next: string | null
}

const CONCURRENCY = 3
const PAGE_SIZE = 40

const { data: status, pending, error, refresh } = await useFetch<CopyStatus>('/api/admin/small-copies/status', { lazy: true })

type RunState = 'idle' | 'running' | 'pausing' | 'paused' | 'finished'
const state = ref<RunState>('idle')
const made = ref(0)
const failed = ref(0)
const bytesAdded = ref(0)
const lastError = ref('')
// Keys that failed in this run are skipped by moving the cursor past them, so
// one broken file can't stall the run. A new run starts from the top again.
let cursor = ''
let abort: AbortController | null = null

const doneNow = computed(() => Math.min(status.value?.total ?? 0, (status.value?.done ?? 0) + made.value))
const percent = computed(() => {
  const total = status.value?.total ?? 0
  return total ? Math.min(100, Math.round((doneNow.value / total) * 100)) : 100
})
const running = computed(() => state.value === 'running' || state.value === 'pausing')

function imageUrl(key: string) {
  return `/images/${key.split('/').map(part => encodeURIComponent(part)).join('/')}`
}

async function copyOne(key: string, signal: AbortSignal) {
  try {
    const response = await fetch(imageUrl(key), { signal })
    if (!response.ok) throw new Error(`${response.status}`)
    bytesAdded.value += await storeSmallCopies(key, await response.blob(), signal)
    made.value++
  }
  catch (err) {
    if (signal.aborted) return
    failed.value++
    lastError.value = err instanceof Error ? err.message : String(err)
  }
}

async function run() {
  if (running.value) return
  if (state.value !== 'paused') {
    cursor = ''
    made.value = 0
    failed.value = 0
    bytesAdded.value = 0
    lastError.value = ''
  }
  state.value = 'running'
  abort = new AbortController()
  const signal = abort.signal
  try {
    while (state.value === 'running') {
      const page = await $fetch<MissingPage>('/api/admin/small-copies/missing', {
        query: { after: cursor, limit: PAGE_SIZE },
        signal
      })
      if (!page.items.length) {
        state.value = 'finished'
        break
      }
      const queue = [...page.items]
      await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
        while (queue.length && state.value === 'running') {
          await copyOne(queue.shift()!.key, signal)
        }
      }))
      if (state.value !== 'running') break
      cursor = page.items[page.items.length - 1]!.key
      if (!page.next) {
        state.value = 'finished'
        break
      }
    }
  }
  catch (err) {
    if (!signal.aborted) {
      lastError.value = err instanceof Error ? err.message : String(err)
      state.value = 'paused'
    }
  }
  if ((state.value as RunState) === 'pausing') state.value = 'paused'
  abort = null
  if (state.value === 'finished') {
    await refresh()
    made.value = 0
  }
}

function pause() {
  if (state.value === 'running') state.value = 'pausing'
}

function onBeforeUnload(event: BeforeUnloadEvent) {
  if (!running.value) return
  event.preventDefault()
  event.returnValue = ''
}
onMounted(() => window.addEventListener('beforeunload', onBeforeUnload))
onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', onBeforeUnload)
  abort?.abort()
})

function fmtNum(n: number) {
  return (n ?? 0).toLocaleString('en-US')
}
function fmtBytes(bytes: number) {
  if (!bytes) return '0 MB'
  if (bytes < 1e9) return `${(bytes / 1e6).toFixed(bytes < 1e7 ? 1 : 0)} MB`
  return `${(bytes / 1e9).toFixed(2)} GB`
}

useHead({ title: () => `${t('adminSmallCopies.title')} - Admin` })
</script>

<template>
  <div class="admin-wrap">
    <div class="page-head">
      <div>
        <NuxtLink :to="localePath('/admin/cost')" class="back">{{ t('adminSmallCopies.back') }}</NuxtLink>
        <h1>{{ t('adminSmallCopies.title') }}</h1>
        <p class="sub">{{ t('adminSmallCopies.lead') }}</p>
      </div>
    </div>

    <p v-if="error" class="empty">{{ t('adminSmallCopies.error') }}</p>
    <p v-else-if="pending && !status" class="empty">{{ t('adminSmallCopies.loading') }}</p>
    <p v-else-if="status && !status.indexReady" class="empty">
      {{ t('adminSmallCopies.indexNotReady') }}
      <NuxtLink :to="localePath('/admin/cost')">{{ t('adminSmallCopies.openStorage') }}</NuxtLink>
    </p>

    <template v-else-if="status">
      <section class="stats">
        <div class="stat stat--wide">
          <p class="stat__label">{{ t('adminSmallCopies.progress') }}</p>
          <p class="stat__value">{{ percent }}%</p>
          <div class="meter" role="progressbar" :aria-valuenow="percent" aria-valuemin="0" aria-valuemax="100">
            <div class="meter__fill" :style="{ width: `${percent}%` }" />
          </div>
          <p class="stat__foot">{{ t('adminSmallCopies.doneOf', { done: fmtNum(doneNow), total: fmtNum(status.total) }) }}</p>
        </div>
        <div class="stat">
          <p class="stat__label">{{ t('adminSmallCopies.storage') }}</p>
          <p class="stat__value">{{ fmtBytes(status.copyBytes + bytesAdded) }}</p>
          <p class="stat__foot">{{ t('adminSmallCopies.storageFoot') }}</p>
        </div>
      </section>

      <section class="panel">
        <div class="panel__head">
          <h2>{{ t('adminSmallCopies.runTitle') }}</h2>
          <p>{{ t('adminSmallCopies.runLead') }}</p>
        </div>

        <p v-if="status.missing === 0 && state !== 'running'" class="run__done">{{ t('adminSmallCopies.allDone') }}</p>
        <div v-else class="run">
          <button v-if="!running" type="button" class="run__btn run__btn--primary" @click="run">
            {{ state === 'paused' ? t('adminSmallCopies.resume') : t('adminSmallCopies.start') }}
          </button>
          <button v-else type="button" class="run__btn" :disabled="state === 'pausing'" @click="pause">
            {{ state === 'pausing' ? t('adminSmallCopies.pausing') : t('adminSmallCopies.pause') }}
          </button>
          <p class="run__note">
            <template v-if="running">{{ t('adminSmallCopies.keepOpen') }}</template>
            <template v-else-if="state === 'paused'">{{ t('adminSmallCopies.paused') }}</template>
            <template v-else>{{ t('adminSmallCopies.left', { count: fmtNum(status.missing) }) }}</template>
          </p>
        </div>

        <dl v-if="made || failed" class="tally">
          <div><dt>{{ t('adminSmallCopies.made') }}</dt><dd>{{ fmtNum(made) }}</dd></div>
          <div><dt>{{ t('adminSmallCopies.failed') }}</dt><dd>{{ fmtNum(failed) }}</dd></div>
        </dl>
        <p v-if="failed && !running" class="run__warn">{{ t('adminSmallCopies.failedNote') }}</p>
        <p v-if="lastError" class="run__err">{{ t('adminSmallCopies.lastError', { error: lastError }) }}</p>
      </section>
    </template>
  </div>
</template>

<style scoped>
.admin-wrap { max-width: 1120px; margin: 0 auto; padding: 3rem 2rem 5rem; }
.page-head { display: flex; align-items: flex-end; justify-content: space-between; margin-bottom: 2.5rem; gap: 1.5rem; flex-wrap: wrap; }
.page-head h1 { font-family: var(--font-serif); font-size: 2.5rem; font-weight: 200; margin-top: 0.5rem; }
.back { display: inline-block; font-size: 0.58rem; letter-spacing: 0.18em; text-transform: uppercase; color: var(--muted); text-decoration: none; }
.back:hover { color: var(--accent); }
.sub { font-size: 0.78rem; line-height: 1.7; color: var(--muted); margin-top: 0.35rem; max-width: 60ch; }
.empty { color: var(--muted); font-size: 0.9rem; padding: 2rem 0; }
.empty a { color: var(--dark); }

.stats { display: grid; grid-template-columns: 1.6fr 1fr; gap: 1px; background: var(--subtle); border: 1px solid var(--subtle); margin-bottom: 2rem; }
.stat { background: var(--body-bg); padding: 1.6rem 1.5rem; display: flex; flex-direction: column; gap: 0.5rem; }
.stat__label { font-size: 0.5rem; letter-spacing: 0.2em; text-transform: uppercase; color: var(--muted); }
.stat__value { font-family: var(--font-serif); font-size: 2.8rem; line-height: 0.9; font-weight: 200; }
.stat__foot { font-size: 0.62rem; color: var(--muted); margin-top: auto; }
.meter { height: 6px; background: var(--subtle); overflow: hidden; margin-top: 0.4rem; }
.meter__fill { height: 100%; background: var(--accent); transition: width 0.4s ease; }

.panel { border: 1px solid var(--subtle); padding: 1.5rem; margin-bottom: 1.5rem; }
.panel__head { margin-bottom: 1.1rem; }
.panel__head h2 { font-family: var(--font-serif); font-size: 1.4rem; font-weight: 300; }
.panel__head p { color: var(--muted); font-size: 0.72rem; line-height: 1.6; margin-top: 0.25rem; max-width: 70ch; }

.run { display: flex; align-items: center; gap: 1.2rem; flex-wrap: wrap; }
.run__btn { border: 1px solid var(--subtle); background: none; color: var(--dark); cursor: pointer; font-size: 0.6rem; letter-spacing: 0.16em; text-transform: uppercase; padding: 0.7rem 1.4rem; transition: border-color 0.2s, color 0.2s, background 0.2s; }
.run__btn:hover:not(:disabled) { border-color: var(--accent); color: var(--accent); }
.run__btn:disabled { opacity: 0.5; cursor: default; }
.run__btn--primary { background: var(--dark); border-color: var(--dark); color: var(--paper); }
.run__btn--primary:hover:not(:disabled) { background: var(--accent); border-color: var(--accent); color: var(--paper); }
.run__note { font-size: 0.72rem; color: var(--muted); line-height: 1.6; }
.run__done { font-size: 0.8rem; color: #17684f; }
.run__warn { margin-top: 1rem; font-size: 0.7rem; color: var(--muted); line-height: 1.6; }
.run__err { margin-top: 0.4rem; font-family: ui-monospace, monospace; font-size: 0.64rem; color: var(--accent); word-break: break-word; }

.tally { display: flex; gap: 2.5rem; margin-top: 1.4rem; }
.tally dt { font-size: 0.5rem; letter-spacing: 0.2em; text-transform: uppercase; color: var(--muted); }
.tally dd { font-family: var(--font-serif); font-size: 1.6rem; font-weight: 300; font-variant-numeric: tabular-nums; }

@media (max-width: 720px) {
  .admin-wrap { padding: 2rem 1rem 4rem; }
  .stats { grid-template-columns: 1fr; }
}
</style>
