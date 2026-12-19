import { z } from 'zod'

// The room screen moves step-by-step voting along: which question is live and
// whether the room is looking at it, voting on it, or done with it.
const bodySchema = z.object({
  questionId: z.string().min(1).max(64).nullable(),
  stage: z.enum(['show', 'open', 'closed'])
})

export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const competition = await requireAdminCompetition(getRouterParam(event, 'id') || '')
  const result = await readValidatedBody(event, bodySchema.safeParse)
  if (!result.success) throw createError({ statusCode: 400, message: 'ข้อมูลไม่ถูกต้อง' })
  if (result.data.questionId) await requireQuestion(competition, result.data.questionId)
  return { live: await setCompetitionLive(competition.id, result.data) }
})
