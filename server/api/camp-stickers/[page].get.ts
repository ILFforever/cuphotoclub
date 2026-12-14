import { CAMP_STICKER_PAGES } from '~~/shared/campStickers'
import type { CampStickerPage, CampStickerPlacement } from '~~/shared/campStickers'

// The sticker layout an admin saved for one camp page, or null when none has
// been saved and the page should use its own defaults.
export default defineEventHandler(async (event) => {
  const page = getRouterParam(event, 'page') || ''
  if (!(CAMP_STICKER_PAGES as readonly string[]).includes(page)) {
    throw createError({ statusCode: 404, message: 'Not found' })
  }
  const saved = await kv.get<CampStickerPlacement[]>(campStickerKey(page as CampStickerPage))
  setHeader(event, 'Cache-Control', 'no-store')
  return { placements: saved ?? null }
})
