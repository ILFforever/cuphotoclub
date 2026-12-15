import { and, count, eq } from 'drizzle-orm'

// Admin view of the camp sign-in lists: how many people, and the contacts.
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  setHeader(event, 'cache-control', 'private, no-store')
  const [people] = await db.select({ total: count() }).from(schema.campPeople)
    .where(and(eq(schema.campPeople.event, CAMP_EVENT)))
  return { people: Number(people?.total ?? 0), contacts: await campContactList() }
})
