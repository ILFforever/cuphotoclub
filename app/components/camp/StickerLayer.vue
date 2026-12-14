<script setup lang="ts">
// Mascot stickers that stand on the edges of things on a camp page, placed by
// hand. Wrap the page in this layer and mark each edge a sticker may stand on
// with `data-edge="name"`; a placement names `name:top` or `name:bottom` and
// where along that edge it stands (shared/campStickers.ts). The layer turns
// that into pixels on every screen, so a sticker stays on its edge whatever
// the phone's width.
//
// Admins can arrange them on the page itself: the "Arrange stickers" button
// opens an editor where a sticker is dragged and snaps to the nearest edge,
// then saved for everyone. Without a saved layout the page's defaults show.
import { CAMP_STICKER_MAX, CAMP_STICKER_NAMES, CAMP_STICKER_SIZES, campStickerGap } from '~~/shared/campStickers'
import type { CampStickerName, CampStickerPage, CampStickerPlacement } from '~~/shared/campStickers'

const props = defineProps<{ page: CampStickerPage, defaults: CampStickerPlacement[] }>()

const { t } = useI18n()
const { loggedIn, user } = useUserSession()
const isAdmin = computed(() => loggedIn.value && !!user.value?.role)

const saved = ref<CampStickerPlacement[] | null>(null)
const loaded = ref(false)
const placements = ref<CampStickerPlacement[]>([])

async function load() {
  try {
    const res = await $fetch<{ placements: CampStickerPlacement[] | null }>(`/api/camp-stickers/${props.page}`)
    saved.value = res.placements
  } catch { saved.value = null }
  placements.value = clone(saved.value ?? props.defaults)
  loaded.value = true
}
const clone = (list: CampStickerPlacement[]) => list.map(p => ({ ...p }))

// ── Measuring edges ──
interface Edge { key: string, left: number, width: number, y: number }
const root = ref<HTMLElement>()
const edges = ref<Edge[]>([])

function measure() {
  const box = root.value
  if (!box) return
  const origin = box.getBoundingClientRect()
  const list: Edge[] = []
  box.querySelectorAll<HTMLElement>('[data-edge]').forEach((el) => {
    const r = el.getBoundingClientRect()
    if (!r.width && !r.height) return
    const name = el.dataset.edge!
    const style = getComputedStyle(el)
    // A sticker stands on top of a border line, not under it.
    const bottomLine = r.bottom - (parseFloat(style.borderBottomWidth) || 0)
    list.push({ key: `${name}:top`, left: r.left - origin.left, width: r.width, y: r.top - origin.top })
    list.push({ key: `${name}:bottom`, left: r.left - origin.left, width: r.width, y: bottomLine - origin.top })
  })
  edges.value = list
  width.value = origin.width
}
const width = ref(0)

let frame = 0
function schedule() {
  cancelAnimationFrame(frame)
  frame = requestAnimationFrame(measure)
}
let resize: ResizeObserver | undefined
let mutate: MutationObserver | undefined
onMounted(async () => {
  await load()
  await nextTick()
  measure()
  resize = new ResizeObserver(schedule)
  if (root.value) {
    resize.observe(root.value)
    mutate = new MutationObserver(schedule)
    mutate.observe(root.value, { childList: true, subtree: true, attributes: true, attributeFilter: ['open', 'class'] })
    // A photo that finishes loading moves the edges around it.
    root.value.addEventListener('load', schedule, true)
  }
  window.addEventListener('resize', schedule)
  // Fonts and photos change heights after the first paint.
  document.fonts?.ready.then(schedule).catch(() => {})
})
onBeforeUnmount(() => {
  resize?.disconnect()
  mutate?.disconnect()
  window.removeEventListener('resize', schedule)
  cancelAnimationFrame(frame)
})

function sizeOf(p: CampStickerPlacement) {
  const [w, h] = CAMP_STICKER_SIZES[p.name]
  return { w: Math.round(p.h * w / h), h: p.h }
}
// Where each sticker sits, in px from the layer's top left. Placements whose
// edge is not on the page right now (a closed panel, another phase) hide.
const shown = computed(() => placements.value.flatMap((p) => {
  const edge = edges.value.find(e => e.key === p.edge)
  if (!edge) return []
  const { w, h } = sizeOf(p)
  const cx = edge.left + p.x * edge.width
  const left = Math.min(Math.max(cx - w / 2, 0), Math.max(0, width.value - w))
  const top = edge.y - h * (1 - campStickerGap(p.name))
  return [{ p, w, h, left, top }]
}))

// ── Editing ──
const editing = ref(false)
const selectedId = ref<string | null>(null)
const selected = computed(() => placements.value.find(p => p.id === selectedId.value) ?? null)
const dirty = ref(false)
const saving = ref(false)
const message = ref('')

function startEdit() {
  editing.value = true
  message.value = ''
  schedule()
}
function cancelEdit() {
  placements.value = clone(saved.value ?? props.defaults)
  editing.value = false
  selectedId.value = null
  dirty.value = false
}

// The edge nearest a point: vertical distance, plus how far the point lies
// past either end of the edge.
function nearestEdge(x: number, y: number) {
  let best: Edge | null = null
  let bestD = Infinity
  for (const e of edges.value) {
    const dx = x < e.left ? e.left - x : x > e.left + e.width ? x - (e.left + e.width) : 0
    const d = Math.abs(y - e.y) + dx
    if (d < bestD) { bestD = d; best = e }
  }
  return best
}
function moveTo(p: CampStickerPlacement, x: number, y: number) {
  const edge = nearestEdge(x, y)
  if (!edge) return
  p.edge = edge.key
  p.x = Math.min(1, Math.max(0, (x - edge.left) / Math.max(1, edge.width)))
  dirty.value = true
}

let drag: { id: string, dx: number, dy: number } | null = null
function local(event: PointerEvent) {
  const r = root.value!.getBoundingClientRect()
  return { x: event.clientX - r.left, y: event.clientY - r.top }
}
function onDown(event: PointerEvent, s: { p: CampStickerPlacement, w: number, h: number, left: number, top: number }) {
  if (!editing.value) return
  selectedId.value = s.p.id
  const at = local(event)
  // Grab offset from the sticker's feet, so it doesn't jump under the finger.
  drag = { id: s.p.id, dx: at.x - (s.left + s.w / 2), dy: at.y - (s.top + s.h * (1 - campStickerGap(s.p.name))) }
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
  event.preventDefault()
}
function onMove(event: PointerEvent) {
  if (!drag) return
  const p = placements.value.find(item => item.id === drag!.id)
  if (!p) return
  const at = local(event)
  moveTo(p, at.x - drag.dx, at.y - drag.dy)
}
function onUp() { drag = null }

function add(name: CampStickerName) {
  if (placements.value.length >= CAMP_STICKER_MAX) {
    message.value = t('camp.stickers.tooMany', { n: CAMP_STICKER_MAX })
    return
  }
  // Start on the edge nearest the middle of the screen.
  const r = root.value!.getBoundingClientRect()
  const p: CampStickerPlacement = { id: Math.random().toString(36).slice(2, 10), name, edge: '', x: 0.8, h: 64, flip: false }
  const edge = nearestEdge(r.width * 0.8, window.innerHeight / 2 - r.top)
  if (!edge) {
    message.value = t('camp.stickers.noEdges')
    return
  }
  p.edge = edge.key
  placements.value.push(p)
  selectedId.value = p.id
  dirty.value = true
}
function resize1(step: number) {
  if (!selected.value) return
  selected.value.h = Math.min(240, Math.max(24, selected.value.h + step))
  dirty.value = true
}
function flip() {
  if (!selected.value) return
  selected.value.flip = !selected.value.flip
  dirty.value = true
}
function remove() {
  placements.value = placements.value.filter(p => p.id !== selectedId.value)
  selectedId.value = null
  dirty.value = true
}
async function put(list: CampStickerPlacement[] | null) {
  saving.value = true
  message.value = ''
  try {
    const res = await $fetch<{ placements: CampStickerPlacement[] | null }>(`/api/admin/camp-stickers/${props.page}`, {
      method: 'PUT',
      body: { placements: list?.map(p => ({ ...p, h: Math.round(p.h), x: Math.round(p.x * 1000) / 1000 })) ?? null }
    })
    saved.value = res.placements
    placements.value = clone(saved.value ?? props.defaults)
    dirty.value = false
    message.value = t('camp.stickers.saved')
  } catch {
    message.value = t('camp.stickers.saveFailed')
  } finally {
    saving.value = false
  }
}
function resetToDefault() {
  if (!confirm(t('camp.stickers.resetConfirm'))) return
  put(null)
}
function onKey(event: KeyboardEvent) {
  if (!editing.value || !selected.value) return
  const tag = (event.target as HTMLElement | null)?.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA') return
  if (event.key === 'Delete' || event.key === 'Backspace') { remove(); event.preventDefault() }
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <div ref="root" class="sl" :class="{ 'sl--edit': editing }" @pointermove="onMove" @pointerup="onUp" @pointercancel="onUp">
    <slot />

    <!-- The edges a sticker can stand on, while arranging. -->
    <template v-if="editing">
      <i
        v-for="e in edges"
        :key="e.key"
        class="sl__edge"
        :style="{ left: `${e.left}px`, top: `${e.y - 1}px`, width: `${e.width}px` }"
      />
    </template>

    <template v-if="loaded">
      <img
        v-for="s in shown"
        :key="s.p.id"
        class="mascot sl__stk"
        :class="{ 'is-sel': editing && s.p.id === selectedId }"
        :src="`/events/phukradueng-2026/mascot-${s.p.name}.webp`"
        alt=""
        aria-hidden="true"
        draggable="false"
        :width="s.w"
        :height="s.h"
        :style="{ left: `${s.left}px`, top: `${s.top}px`, transform: s.p.flip ? 'scaleX(-1)' : undefined }"
        @pointerdown="onDown($event, s)"
        @click.stop
      >
    </template>

    <button v-if="isAdmin && !editing" type="button" class="sl__open" @click.stop="startEdit">{{ t('camp.stickers.arrange') }}</button>

    <div v-if="editing" class="sl__bar" role="toolbar" :aria-label="t('camp.stickers.arrange')" @click.stop>
      <p class="sl__hint">{{ message || t('camp.stickers.hint') }}</p>
      <div class="sl__palette">
        <button v-for="name in CAMP_STICKER_NAMES" :key="name" type="button" class="sl__pick" :aria-label="t('camp.stickers.add', { name })" @click="add(name)">
          <img :src="`/events/phukradueng-2026/mascot-${name}.webp`" alt="" draggable="false">
        </button>
      </div>
      <div class="sl__row">
        <template v-if="selected">
          <button type="button" class="sl__btn" :aria-label="t('camp.stickers.smaller')" @click="resize1(-8)">−</button>
          <span class="sl__size">{{ selected.h }}px</span>
          <button type="button" class="sl__btn" :aria-label="t('camp.stickers.bigger')" @click="resize1(8)">+</button>
          <button type="button" class="sl__btn" @click="flip">{{ t('camp.stickers.flip') }}</button>
          <button type="button" class="sl__btn" @click="remove">{{ t('camp.stickers.remove') }}</button>
        </template>
        <span class="sl__spacer" />
        <button type="button" class="sl__btn" :disabled="saving" @click="resetToDefault">{{ t('camp.stickers.reset') }}</button>
        <button type="button" class="sl__btn" :disabled="saving" @click="cancelEdit">{{ dirty ? t('camp.stickers.discard') : t('camp.stickers.done') }}</button>
        <button type="button" class="sl__btn sl__btn--save" :disabled="saving || !dirty" @click="put(placements)">{{ t('camp.stickers.save') }}</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.sl { position: relative; }
.sl--edit { padding-bottom: 200px; }

.sl__stk { position: absolute; z-index: 3; pointer-events: none; user-select: none; }
.sl--edit .sl__stk { pointer-events: auto; cursor: grab; touch-action: none; }
.sl--edit .sl__stk.is-sel { outline: 2px dashed #FF5C9A; outline-offset: 2px; }
.sl__edge { position: absolute; z-index: 2; height: 2px; background: repeating-linear-gradient(90deg, #FF5C9A 0 6px, transparent 6px 10px); pointer-events: none; opacity: 0.7; }

.sl__open {
  position: fixed;
  right: 12px;
  bottom: calc(12px + env(safe-area-inset-bottom, 0px));
  z-index: 40;
  min-height: 36px;
  padding: 0 14px;
  border: 1px solid rgba(127, 127, 127, 0.4);
  border-radius: 999px;
  background: rgba(26, 25, 24, 0.85);
  color: #F5F4F0;
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}

.sl__bar {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 60;
  padding: 10px 12px calc(10px + env(safe-area-inset-bottom, 0px));
  background: #1A1918;
  color: #F5F4F0;
  border-top: 1px solid #34312D;
  display: flex;
  flex-direction: column;
  gap: 8px;
  font-family: 'IBM Plex Sans Thai Looped', 'Inter', sans-serif;
  font-size: 13px;
}
.sl__hint { color: #A9A69C; }
.sl__palette { display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none; }
.sl__palette::-webkit-scrollbar { display: none; }
.sl__pick { flex: none; width: 48px; height: 48px; padding: 4px; border: 1px solid #34312D; border-radius: 10px; background: #24221F; cursor: pointer; }
.sl__pick img { width: 100%; height: 100%; object-fit: contain; }
.sl__row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.sl__spacer { flex: 1; }
.sl__size { min-width: 48px; text-align: center; font-variant-numeric: tabular-nums; }
.sl__btn {
  min-height: 36px;
  min-width: 36px;
  padding: 0 12px;
  border: 1px solid #3C3833;
  border-radius: 999px;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
}
.sl__btn:disabled { opacity: 0.45; cursor: default; }
.sl__btn--save { background: #E8186E; border-color: #E8186E; color: #fff; }
@media (min-width: 900px) {
  /* Wide screens (the projector pages): a floating panel, top left. */
  .sl--edit { padding-bottom: 0; }
  .sl__bar { left: 16px; right: auto; top: 16px; bottom: auto; width: 400px; border: 1px solid #34312D; border-radius: 14px; }
}
</style>
