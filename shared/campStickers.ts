// Mascot stickers that an admin places by hand on the camp pages. A sticker
// always stands on an edge of something (a card, a band, a frame line), never
// in empty space: a placement names that edge and where along it the sticker
// stands, and the page works out the pixels on each screen.

export const CAMP_STICKER_SIZES = {
  camera: [331, 360],
  climb: [208, 360],
  determined: [360, 261],
  flex: [360, 298],
  ok: [338, 360],
  peek: [271, 360],
  seeya: [319, 360],
  sleep: [360, 345],
  stars: [302, 360],
  susu: [239, 360],
  thanks: [317, 360],
  thumbs: [360, 322]
} as const

export type CampStickerName = keyof typeof CAMP_STICKER_SIZES
export const CAMP_STICKER_NAMES = Object.keys(CAMP_STICKER_SIZES) as CampStickerName[]

// Empty space under each drawing, in px of the image's own height, so the
// drawn feet (not the image box) touch the edge.
const GAP_PX: Partial<Record<CampStickerName, number>> = { stars: 17, susu: 19 }
export function campStickerGap(name: CampStickerName) {
  return (GAP_PX[name] ?? 13.5) / CAMP_STICKER_SIZES[name][1]
}

// Pages whose stickers can be arranged, so the store holds nothing else.
export const CAMP_STICKER_PAGES = ['contest', 'contest-screen', 'contest-results'] as const
export type CampStickerPage = typeof CAMP_STICKER_PAGES[number]

export interface CampStickerPlacement {
  id: string
  name: CampStickerName
  // `<anchor>:top` or `<anchor>:bottom`, where the anchor is an element's
  // data-edge attribute on that page.
  edge: string
  // Centre of the sticker along the edge, 0 (left end) to 1 (right end).
  x: number
  // Height in CSS px.
  h: number
  // Mirrored, so it faces the other way.
  flip: boolean
}

export const CAMP_STICKER_MAX = 24
