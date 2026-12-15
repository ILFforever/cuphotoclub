import { asc, eq } from 'drizzle-orm'

// Admin view of the camp sign-in lists: everyone who can sign in (with both
// nicknames, so an admin can see what each camper may type), and the contacts.
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  setHeader(event, 'cache-control', 'private, no-store')
  const peopleList = await db.select({
    name: schema.campPeople.name,
    altName: schema.campPeople.altName,
    phone: schema.campPeople.phone,
    groupName: schema.campPeople.groupName
  }).from(schema.campPeople)
    .where(eq(schema.campPeople.event, CAMP_EVENT))
    .orderBy(asc(schema.campPeople.id))
  return { people: peopleList.length, peopleList, contacts: await campContactList() }
})
