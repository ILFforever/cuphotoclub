import { z } from 'zod'

const bodySchema = z.object({
  nickname: z.string().trim().min(1).max(60),
  phone: z.string().trim().min(1).max(40)
})

// Camp app sign-in: nickname + phone, checked against the camp list.
export default defineEventHandler(async (event) => {
  setHeader(event, 'cache-control', 'private, no-store')
  const body = await readValidatedBody(event, bodySchema.safeParse)
  if (!body.success) throw createError({ statusCode: 400, message: 'bad-input' })
  const person = await campSignIn(event, body.data.nickname, body.data.phone)
  if (!person) throw createError({ statusCode: 404, message: 'not-found' })
  return { name: person.name, group: campGroupNumber(person.groupName), kind: person.kind }
})
