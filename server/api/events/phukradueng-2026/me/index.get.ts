// The signed-in person and the camp's emergency contacts. Guests get a 401
// and never see a number. Never cached anywhere: see the route rule.
export default defineEventHandler(async (event) => {
  setHeader(event, 'cache-control', 'private, no-store')
  const person = await currentCampPerson(event)
  if (!person) throw createError({ statusCode: 401, message: 'signed-out' })
  const contacts = await campContactList()
  return {
    me: { name: person.name, group: campGroupNumber(person.groupName), kind: person.kind },
    contacts: contacts.map(c => ({ ...c, group: campGroupNumber(c.groupName) }))
  }
})
