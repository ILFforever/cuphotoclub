<script setup lang="ts">
import { albumFontClass } from '~~/shared/albumFonts'

interface AlbumCell { type: string, span: number, src?: string, caption?: string, content?: string }
interface AlbumRow { cells: AlbumCell[] }
interface Album {
  title: string
  category: string
  date: string
  dateEnd?: string
  excerpt: string
  coverSrc: string
  dark?: boolean
  rows: AlbumRow[]
  textDefaults?: { align?: 'left' | 'center' | 'right', font?: string }
}
const props = defineProps<{ album: Album, disableNavigation?: boolean, selectedRow?: number, selectedCell?: number }>()
const { t } = useI18n()
const localePath = useLocalePath()
const cover = computed(() => props.album.coverSrc)
const dateDisplay = computed(() => formatAlbumDateRange(props.album.date, props.album.dateEnd))
const { coverOrientation } = useCoverOrientation(() => cover.value)

// This style drops text cells (they become row breaks in the filmstrip), so the
// album face applies to its editorial text only — title and excerpt. Metadata
// chrome and frame captions stay on the site's UI type. The face arrives as a
// class, not an inline style, because the rules in album-fonts.css are what
// tell @nuxt/fonts which families to self-host.
const albumFace = computed(() => albumFontClass(props.album.textDefaults?.font))

// Flat list of image cells with their row/cell coordinates for admin selection
const imageCells = computed(() => {
  const result: { src: string, caption?: string, row: number, cell: number }[] = []
  for (let ri = 0; ri < props.album.rows.length; ri++) {
    const row = props.album.rows[ri]!
    for (let ci = 0; ci < row.cells.length; ci++) {
      const cell = row.cells[ci]!
      if (cell.type === 'image') result.push({ src: cell.src ?? '', caption: cell.caption, row: ri, cell: ci })
    }
  }
  return result
})

// Render sequence: images keep their lightbox index, spacer/text cells become
// full-row breaks so the filmstrip cuts and the next image starts a fresh row.
interface SeqImage { kind: 'image', i: number, src: string, caption?: string, row: number, cell: number }
interface SeqBreak { kind: 'break', row: number, cell: number }
const sequence = computed<(SeqImage | SeqBreak)[]>(() => {
  const result: (SeqImage | SeqBreak)[] = []
  let i = 0
  for (let ri = 0; ri < props.album.rows.length; ri++) {
    const row = props.album.rows[ri]!
    for (let ci = 0; ci < row.cells.length; ci++) {
      const cell = row.cells[ci]!
      if (cell.type === 'image') result.push({ kind: 'image', i: i++, src: cell.src ?? '', caption: cell.caption, row: ri, cell: ci })
      else if (cell.type === 'pad' || cell.type === 'text') result.push({ kind: 'break', row: ri, cell: ci })
    }
  }
  return result
})

const pad = (n: number) => String(n).padStart(2, '0')

// Lightbox
const open = ref(false)
const idx = ref(0)
const lightboxRef = ref<HTMLElement | null>(null)
const current = computed(() => imageCells.value[idx.value])
useFocusTrap(lightboxRef, open)

function show(i: number) {
  if (props.disableNavigation) return
  idx.value = (i + imageCells.value.length) % imageCells.value.length
  open.value = true
}
function close() { open.value = false }
function prev() { show(idx.value - 1) }
function next() { show(idx.value + 1) }

function onKey(e: KeyboardEvent) {
  if (!open.value) return
  if (e.key === 'Escape') close()
  if (e.key === 'ArrowLeft') prev()
  if (e.key === 'ArrowRight') next()
}

watch(open, (v) => {
  if (import.meta.client) document.body.style.overflow = v ? 'hidden' : ''
})
onMounted(() => window.addEventListener('keydown', onKey))
onUnmounted(() => {
  window.removeEventListener('keydown', onKey)
  if (import.meta.client) document.body.style.overflow = ''
})
</script>

<template>
  <!-- data-chrome-header normally lives on just the header (dark), since the
       sheet below is light and the nav should hand off once it's scrolled past.
       When `dark`, the whole page stays dark, so the marker moves to the root
       article instead — same handoff AlbumEssay/AlbumDarkroom use. -->
  <article :class="{ 'is-dark': album.dark }" :data-chrome-header="album.dark ? true : undefined">
    <!-- COMPACT HEADER -->
    <header class="head" :class="`head--${coverOrientation}`" :data-chrome-header="album.dark ? undefined : true">
      <div class="head__bg" data-parallax data-hero-dim>
        <AppImg :src="cover" :alt="album.title" sizes="sm:100vw md:100vw lg:100vw xl:100vw xxl:100vw 3xl:100vw" class="head__img" eager optimize />
      </div>
      <div v-if="coverOrientation !== 'landscape'" class="head__subject" aria-hidden="true">
        <AppImg :src="cover" alt="" sizes="sm:70vw md:38vw lg:420px" class="head__subject-img" eager optimize />
      </div>
      <span v-if="disableNavigation" class="head__back is-disabled" aria-disabled="true">{{ t('albums.coverBack') }}</span>
      <NuxtLink v-else :to="localePath('/albums')" class="head__back">{{ t('albums.coverBack') }}</NuxtLink>
      <div class="head__body">
        <p class="head__kicker"><span class="head__kicker-category" :lang="textLang(album.category)">{{ t('albums.albumKicker', { category: album.category }) }}</span> · <span class="head__kicker-date">{{ dateDisplay }}</span></p>
        <h1 class="head__title" :class="albumFace" :lang="textLang(album.title)">{{ album.title }}</h1>
        <p class="head__sub" :class="albumFace" :lang="textLang(album.excerpt)">{{ album.excerpt }}</p>
      </div>
    </header>
    <div class="cut-line" />

    <section class="sheet">
      <div class="sheet__bar">
        <div class="eyebrow"><span class="num">{{ pad(imageCells.length) }}</span> {{ t('albums.framesInThisSetLabel') }}</div>
        <div class="sheet__hint">{{ t('albums.clickToEnlarge') }}</div>
      </div>
      <div class="grid">
        <template v-for="item in sequence" :key="`${item.row}-${item.cell}`">
          <button
            v-if="item.kind === 'image'"
            type="button"
            class="cell"
            :data-row-n="item.row"
            :data-cell-n="item.cell"
            :class="{ 'is-admin-selected': selectedRow === item.row && (selectedCell === item.cell || selectedCell === undefined) }"
            @click="show(item.i)"
          >
            <AppImg :src="item.src" :alt="item.caption || album.title" sizes="180px" small />
            <span v-if="item.caption" class="cell__cap" :lang="textLang(item.caption)">{{ item.caption }}</span>
          </button>
          <div
            v-else
            class="cell cell--break"
            :data-row-n="item.row"
            :data-cell-n="item.cell"
            :class="{ 'is-admin-selected': selectedRow === item.row && (selectedCell === item.cell || selectedCell === undefined) }"
          />
        </template>
      </div>
    </section>

    <!-- LIGHTBOX -->
    <div v-if="open" ref="lightboxRef" class="lb" role="dialog" aria-modal="true" @click.self="close">
      <div class="lb__top">
        <div class="lb__identity">
          <span class="lb__counter"><b>{{ pad(idx + 1) }}</b> / {{ pad(imageCells.length) }}</span>
          <span class="lb__title" :lang="textLang(album.title)">{{ album.title }}</span>
        </div>
        <button class="lb__close" :aria-label="t('albums.close')" @click="close">
          <span>{{ t('albums.close') }}</span>
        </button>
      </div>

      <div class="lb__stage">
        <button class="lb__nav lb__nav--prev" aria-label="Previous image" @click="prev">
          <Icon name="heroicons:chevron-left" />
        </button>
        <figure class="lb__figure">
          <AppImg :src="current!.src" :alt="current!.caption || album.title" class="lb__img" sizes="sm:88vw md:84vw lg:1120px xl:1280px" />
          <figcaption v-if="current!.caption" class="lb__cap" :lang="textLang(current!.caption)">
            <span>{{ pad(idx + 1) }}</span>{{ current!.caption }}
          </figcaption>
        </figure>
        <button class="lb__nav lb__nav--next" aria-label="Next image" @click="next">
          <Icon name="heroicons:chevron-right" />
        </button>
      </div>

      <div class="lb__rail" aria-label="Contact sheet thumbnails">
        <button
          v-for="(img, i) in imageCells"
          :key="`rail-${i}`"
          type="button"
          class="lb__thumb"
          :class="{ 'is-active': i === idx }"
          :aria-label="`Open image ${i + 1}`"
          @click="show(i)"
        >
          <AppImg :src="img.src" :alt="img.caption || album.title" sizes="72px" small />
        </button>
      </div>
    </div>
  </article>
</template>

<style scoped>
/* min-height (not height) so a tall two-line title grows the hero instead of
   climbing into the absolutely-positioned back link. */
.head { min-height: 58svh; background: var(--hero-bg); position: relative; display: flex; flex-direction: column; justify-content: flex-end; overflow: hidden; }
.head__bg { position: absolute; inset: 0; will-change: transform; }
.head__bg::after { content: ''; position: absolute; inset: 0; background: linear-gradient(to bottom, rgba(12, 12, 10, 0.5), rgba(12, 12, 10, 0.9)); }
:deep(.head__img) { width: 100%; height: 100%; object-fit: cover; opacity: 0.4; display: block; }
.head__subject {
  position: absolute;
  z-index: 1;
  top: 5rem;
  right: 3rem;
  bottom: 3rem;
  width: min(34vw, 420px);
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
}
.head__subject :deep(img) {
  width: auto;
  height: auto;
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
  display: block;
  box-shadow: 0 1.5rem 4rem rgba(0, 0, 0, 0.3);
}
.head--portrait :deep(.head__img),
.head--square :deep(.head__img) {
  opacity: 0.24;
  filter: blur(20px);
  transform: scale(1.08);
}
.head--portrait .head__bg::after,
.head--square .head__bg::after {
  background:
    linear-gradient(to right, rgba(12, 12, 10, 0.88) 0%, rgba(12, 12, 10, 0.7) 48%, rgba(12, 12, 10, 0.42) 100%),
    linear-gradient(to bottom, rgba(12, 12, 10, 0.5), rgba(12, 12, 10, 0.9));
}
.head__back { position: absolute; top: 6rem; left: 3rem; z-index: 3; font-size: 0.56rem; letter-spacing: 0.22em; text-transform: uppercase; color: rgba(245, 244, 240, 0.7); text-decoration: none; }
.head__back:hover { color: var(--accent); }
.head__back.is-disabled { cursor: default; pointer-events: none; }
.head__back.is-disabled:hover { color: rgba(245, 244, 240, 0.7); }
/* padding-top keeps the title block clear of the back link (top: 6rem). */
.head__body { position: relative; z-index: 2; padding: 8.5rem 3rem 3rem; max-width: 1380px; margin: 0 auto; width: 100%; }
.head--portrait .head__body,
.head--square .head__body {
  padding-right: min(42vw, 520px);
}
.head__kicker { font-size: 0.56rem; letter-spacing: 0.3em; text-transform: uppercase; color: rgba(245, 244, 240, 0.6); margin-bottom: 1.25rem; }
.head__kicker-category, .head__kicker-date { display: inline; }
/* No font-family — the face arrives as an `afont--*` class (album-fonts.css). */
.head__title { font-size: clamp(3rem, 7vw, 7rem); font-weight: 200; line-height: 0.92; letter-spacing: -0.03em; color: #F5F4F0; white-space: pre-line; overflow-wrap: break-word; }
.head__sub { margin-top: 1.5rem; max-width: 520px; font-size: 0.82rem; color: rgba(245, 244, 240, 0.5); line-height: 1.8; white-space: pre-line; }

/* narrower side gutters (1.5rem vs 3rem) widen the content area to ~1332px so
   four 3:2 frames (4×315px + gaps ≈ 1291px) fit per row at the 210px height. */
.sheet { padding: 4rem 1.5rem 6rem; max-width: 1380px; margin: 0 auto; }
.sheet__bar { display: flex; justify-content: space-between; align-items: center; margin-bottom: 1.5rem; flex-wrap: wrap; gap: 1rem; }
.eyebrow { font-size: 0.54rem; letter-spacing: 0.28em; text-transform: uppercase; color: var(--muted); display: flex; align-items: center; gap: 1rem; }
.eyebrow .num { color: var(--accent); font-weight: 500; }
.sheet__hint { font-size: 0.54rem; letter-spacing: 0.16em; text-transform: uppercase; color: var(--muted); }

.grid { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 0.65rem; }
.cell { position: relative; overflow: hidden; cursor: zoom-in; background: var(--hero-bg); display: block; border: 1px solid var(--subtle); padding: 0; height: 210px; }
/* spacer/text cut: full-width flex item with no height forces the filmstrip
   to wrap here, leaving the row before it ragged instead of edge-to-edge. */
.cell--break { flex-basis: 100%; width: 100%; height: 0; border: 0; background: none; cursor: default; }
.cell :deep(img) { position: relative; height: 100%; width: auto; max-width: 70vw; display: block; object-fit: contain; transition: opacity 0.18s, transform 0.18s; }
.cell:hover :deep(img) { opacity: 0.82; transform: scale(1.025); }
.cell__cap { position: absolute; left: 0; right: 0; bottom: 0; padding: 1.4rem 0.45rem 0.4rem; background: linear-gradient(transparent, rgba(12, 12, 10, 0.84)); font-size: 0.48rem; letter-spacing: 0.08em; color: rgba(245, 244, 240, 0.85); text-align: left; opacity: 0; transition: opacity 0.18s; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cell:hover .cell__cap { opacity: 1; }

/* ── Dark variant — same filmstrip sheet, Darkroom's black-wall palette ──
   Locally-scoped vars (not the global theme), so only this article's subtree
   goes dark; the rest of the site stays on its normal light theme. The
   lightbox is already dark, so it needs no overrides. */
.is-dark {
  --dk-bg: #0C0C0A;
  --dk-ink: #F5F4F0;
  --dk-dim: rgba(245, 244, 240, 0.55);
  --dk-line: rgba(245, 244, 240, 0.14);
  background: var(--dk-bg);
  color: var(--dk-ink);
}
.is-dark .eyebrow,
.is-dark .sheet__hint { color: var(--dk-dim); }
.is-dark .cell { border-color: var(--dk-line); background: rgba(245, 244, 240, 0.04); }

.lb {
  position: fixed;
  inset: 0;
  z-index: 300;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto;
  background: color-mix(in srgb, var(--hero-bg) 94%, #000);
  color: #F5F4F0;
}
.lb__top {
  position: relative;
  z-index: 3;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 1.5rem;
  padding: 1.05rem 1.4rem;
  border-bottom: 1px solid rgba(245, 244, 240, 0.08);
  background: linear-gradient(to bottom, rgba(12, 12, 10, 0.96), rgba(12, 12, 10, 0.72));
}
.lb__identity {
  min-width: 0;
  display: flex;
  align-items: baseline;
  gap: 0.8rem;
}
.lb__counter {
  flex-shrink: 0;
  color: rgba(245, 244, 240, 0.62);
  font-size: 0.56rem;
  letter-spacing: 0.18em;
  text-transform: uppercase;
}
.lb__counter b { color: var(--accent); font-weight: 500; }
.lb__title {
  min-width: 0;
  color: rgba(245, 244, 240, 0.86);
  font-size: 0.62rem;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.lb__close {
  display: inline-flex;
  align-items: center;
  min-height: 1.8rem;
  border: 0;
  background: transparent;
  color: rgba(245, 244, 240, 0.62);
  padding: 0;
  font-family: var(--font-sans);
  font-size: 0.52rem;
  letter-spacing: 0.2em;
  text-transform: uppercase;
  cursor: pointer;
  transition: color 0.18s;
}
.lb__close:hover {
  color: var(--accent);
}
.lb__stage {
  position: relative;
  min-height: 0;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 1rem;
  padding: 1.25rem;
}
.lb__figure {
  min-width: 0;
  min-height: 0;
  height: 100%;
  margin: 0;
  display: grid;
  grid-template-rows: minmax(0, 1fr) auto;
  place-items: center;
}
:deep(.lb__img) {
  max-width: 100%;
  max-height: calc(100svh - 12rem);
  width: auto;
  height: auto;
  object-fit: contain;
  box-shadow: 0 2.2rem 6rem rgba(0, 0, 0, 0.42);
}
.lb__nav {
  display: grid;
  place-items: center;
  width: 2.6rem;
  height: 2.6rem;
  border: 1px solid rgba(245, 244, 240, 0.2);
  background: transparent;
  color: rgba(245, 244, 240, 0.7);
  cursor: pointer;
  transition: color 0.18s, border-color 0.18s;
}
.lb__nav:hover {
  border-color: var(--accent);
  color: var(--accent);
}
.lb__nav svg { width: 1.2rem; height: 1.2rem; }
.lb__cap {
  width: min(860px, 100%);
  margin-top: 0.9rem;
  color: rgba(245, 244, 240, 0.64);
  font-size: 0.68rem;
  letter-spacing: 0.08em;
  line-height: 1.6;
  text-align: center;
}
.lb__cap span {
  color: var(--accent);
  margin-right: 0.65rem;
  font-size: 0.56rem;
  letter-spacing: 0.16em;
}
.lb__rail {
  display: flex;
  gap: 0.28rem;
  overflow-x: auto;
  padding: 0.62rem 1rem 0.82rem;
  border-top: 1px solid rgba(245, 244, 240, 0.08);
  background: linear-gradient(to top, rgba(12, 12, 10, 0.96), rgba(12, 12, 10, 0.72));
  scrollbar-width: thin;
  scrollbar-color: rgba(245, 244, 240, 0.3) transparent;
}
.lb__thumb {
  position: relative;
  flex: 0 0 4rem;
  aspect-ratio: 1;
  overflow: hidden;
  border: 1px solid rgba(245, 244, 240, 0.1);
  background: rgba(245, 244, 240, 0.04);
  padding: 0;
  cursor: pointer;
}
.lb__thumb :deep(img) {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
  opacity: 0.62;
  transition: opacity 0.16s;
}
.lb__thumb:hover :deep(img),
.lb__thumb.is-active :deep(img) {
  opacity: 1;
}
.lb__thumb.is-active {
  border-color: var(--accent);
}
.lb__thumb.is-active::after {
  content: '';
  position: absolute;
  inset: 0;
  border: 2px solid var(--accent);
  pointer-events: none;
}

@media (max-width: 720px) {
  .head__back { left: 1.5rem; }
  .head__body, .sheet { padding-left: 1.5rem; padding-right: 1.5rem; }
  .head--portrait,
  .head--square {
    height: auto;
    min-height: 58svh;
    justify-content: flex-start;
  }
  /* Flow-stack the print above the title on phones. Absolutely positioning the
     subject while the body stays bottom-anchored made the two sizes independent,
     so a tall cover left a dead gap in the middle of the header. */
  .head__subject {
    position: relative;
    inset: auto;
    width: auto;
    height: auto;
    min-height: 0;
    flex: 0 1 auto;
    margin: 8rem 1.5rem 0;
  }
  .head__subject :deep(img) {
    max-height: 30svh;
    max-width: 80%;
  }
  .head--portrait .head__body,
  .head--square .head__body {
    padding-right: 1.5rem;
    padding-top: 1.75rem;
  }
  /* The variable-width flex filmstrip only reads as a contact sheet when many
     frames fit per row. On phones just 1–2 fit, leaving big ragged gaps, so
     switch to a uniform 2-column grid. Frames stay letterboxed (contain) on
     the dark cell so the whole frame is still visible, like mounted slides. */
  .grid {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 0.5rem;
    align-items: stretch;
  }
  .cell {
    height: auto;
    aspect-ratio: 1 / 1;
  }
  .cell--break {
    grid-column: 1 / -1;
    aspect-ratio: unset;
    height: 0;
  }
  .cell :deep(img) {
    width: 100%;
    height: 100%;
    max-width: none;
  }
  .lb__top {
    align-items: flex-start;
    padding: 0.85rem;
  }
  .lb__identity {
    display: grid;
    gap: 0.25rem;
  }
  .lb__stage {
    grid-template-columns: 1fr;
    padding: 0.75rem;
  }
  .lb__nav {
    position: absolute;
    z-index: 4;
    top: 50%;
    transform: translateY(-50%);
    width: 2.35rem;
    height: 3.8rem;
    background: rgba(12, 12, 10, 0.56);
  }
  .lb__nav--prev { left: 0.75rem; }
  .lb__nav--next { right: 0.75rem; }
  :deep(.lb__img) {
    max-height: calc(100svh - 11rem);
  }
  .lb__thumb {
    flex-basis: 3.45rem;
  }
}
</style>

<!-- The `afont--*` faces the album can be set in. Loaded here rather than
     globally so the @font-face declarations ship with album pages only. -->
<style scoped src="~/assets/css/album-fonts.css"></style>
