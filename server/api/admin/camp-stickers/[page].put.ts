import { z } from 'zod'
import { CAMP_STICKER_MAX, CAMP_STICKER_NAMES, CAMP_STICKER_PAGES } from '~~/shared/campStickers'
import type { CampStickerPage } from '~~/shared/campStickers'

// Save (or, with `placements: null`, clear back to the defaults) the sticker
// layout for one camp page. Admins only.
const placement = z.object({
  id: z.string().min(1).max(40),
  name: z.enum(CAMP_STICKER_NAMES as [string, ...string[]]),
  edge: z.string().regex(/^[a-z0-9-]{1,40}:(top|bottom)$/),
  x: z.number().min(0).max(1),
  h: z.number().min(24).max(240),
  flip: z.boolean()
})
const bodySchema = z.object({ placements: z.array(placement).max(CAMP_STICKER_MAX).nullable() })

export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const page = getRouterParam(event, 'page') || ''
  if (!(CAMP_STICKER_PAGES as readonly string[]).includes(page)) {
    throw createError({ statusCode: 404, message: 'Not found' })
  }
  const result = await readValidatedBody(event, bodySchema.safeParse)
  if (!result.success) throw createError({ statusCode: 400, message: 'Invalid layout' })
  const key = campStickerKey(page as CampStickerPage)
  if (result.data.placements === null) await kv.del(key)
  else await kv.set(key, result.data.placements)
  return { ok: true, placements: result.data.placements }
})
