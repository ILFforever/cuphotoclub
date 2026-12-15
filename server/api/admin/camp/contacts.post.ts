import { eq } from 'drizzle-orm'
import { z } from 'zod'

const bodySchema = z.object({ text: z.string().max(100_000) })

// Replaces the emergency contacts signed-in campers see, in the pasted order.
export default defineEventHandler(async (event) => {
  const actor = await requireAdmin(event)
  const result = await readValidatedBody(event, bodySchema.safeParse)
  if (!result.success) throw createError({ statusCode: 400, message: 'ข้อมูลไม่ถูกต้อง' })
  const { rows, skipped } = parseCampContacts(result.data.text)
  if (rows.length > 300) throw createError({ statusCode: 400, message: 'Too many rows (max 300).' })

  await db.delete(schema.campContacts).where(eq(schema.campContacts.event, CAMP_EVENT))
  // 8 values per row → 12 rows per statement under D1's 100-parameter cap.
  const BATCH = 12
  for (let i = 0; i < rows.length; i += BATCH) {
    await db.insert(schema.campContacts).values(rows.slice(i, i + BATCH).map((row, j) => ({
      id: crypto.randomUUID(),
      event: CAMP_EVENT,
      name: row.name,
      role: row.role,
      phone: row.phone,
      groupName: row.groupName,
      sortOrder: i + j
    })))
  }
  await recordAdminAudit(actor, {
    action: 'import-camp-contacts',
    entityType: 'camp',
    entityId: CAMP_EVENT,
    metadata: { imported: rows.length, skipped: skipped.length }
  })
  return { imported: rows.length, skipped: skipped.slice(0, 50), skippedCount: skipped.length }
})
