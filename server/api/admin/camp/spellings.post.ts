import { and, eq } from 'drizzle-orm'
import { z } from 'zod'

const bodySchema = z.object({ text: z.string().max(100_000) })

// Other spellings for camp nicknames ("ไอซ์ = Ice", one per line), so a
// camper can sign in with their Thai or English nickname. Each line sets the
// other spelling on every camper whose nickname is either side of it.
export default defineEventHandler(async (event) => {
  const actor = await requireAdmin(event)
  const result = await readValidatedBody(event, bodySchema.safeParse)
  if (!result.success) throw createError({ statusCode: 400, message: 'ข้อมูลไม่ถูกต้อง' })
  const { pairs, skipped } = parseSpellings(result.data.text)
  if (!pairs.length) throw createError({ statusCode: 400, message: 'ไม่พบคู่ชื่อ' })

  let updated = 0
  const unmatched: string[] = []
  for (const [left, right] of pairs) {
    let hit = 0
    for (const [name, other] of [[left, right], [right, left]] as const) {
      const rows = await db.update(schema.campPeople).set({ altName: other })
        .where(and(eq(schema.campPeople.event, CAMP_EVENT), eq(schema.campPeople.name, name)))
        .returning({ id: schema.campPeople.id })
      hit += rows.length
    }
    if (hit) updated += hit
    else unmatched.push(`${left} = ${right}`)
  }
  await recordAdminAudit(actor, {
    action: 'camp-spellings',
    entityType: 'camp',
    entityId: CAMP_EVENT,
    metadata: { pairs: pairs.length, updated }
  })
  return { updated, unmatched: unmatched.slice(0, 50), skipped: skipped.slice(0, 50) }
})
