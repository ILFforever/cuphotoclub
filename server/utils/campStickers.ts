import type { CampStickerPage } from '~~/shared/campStickers'

export function campStickerKey(page: CampStickerPage) {
  return `camp-stickers:${page}`
}
