import { eq } from 'drizzle-orm'
import { z } from 'zod'

const bodySchema = z.object({ text: z.string().max(500_000) })

// Replaces the camp list with a pasted sheet (the camp's "Group" tab works
// as is: columns are picked by header, see parseCampPeople). Only the
// nicknames (Thai and English, when both are there), phone and group are kept.
export default defineEventHandler(async (event) => {
  const actor = await requireAdmin(event)
  const result = await readValidatedBody(event, bodySchema.safeParse)
  if (!result.success) throw createError({ statusCode: 400, message: 'ข้อมูลไม่ถูกต้อง' })
  const { rows, skipped } = parseCampPeople(result.data.text)
  if (!rows.length) throw createError({ statusCode: 400, message: 'ไม่พบรายชื่อที่มีเบอร์โทร' })
  if (rows.length > 3000) throw createError({ statusCode: 400, message: 'Too many rows (max 3000).' })

  await db.delete(schema.campPeople).where(eq(schema.campPeople.event, CAMP_EVENT))
  // D1 caps a statement at 100 bound parameters; 6 per row → 16 rows.
  const BATCH = 16
  for (let i = 0; i < rows.length; i += BATCH) {
    await db.insert(schema.campPeople).values(rows.slice(i, i + BATCH).map(row => ({
      id: crypto.randomUUID(),
      event: CAMP_EVENT,
      name: row.name,
      altName: row.altName,
      phone: row.phone,
      groupName: row.groupName
    })))
  }
  await recordAdminAudit(actor, {
    action: 'import-camp-people',
    entityType: 'camp',
    entityId: CAMP_EVENT,
    metadata: { imported: rows.length, skipped: skipped.length }
  })
  return { imported: rows.length, skipped: skipped.slice(0, 50), skippedCount: skipped.length }
})
