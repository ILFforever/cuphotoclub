import { eq } from 'drizzle-orm'

// The voting gallery. Anonymous on purpose: no photographer names until the
// results are published, so votes go to the photo rather than the friend.
// Signed-in participants only, and only once entries are visible.
export default defineEventHandler(async (event) => {
  const competition = await requirePublicCompetition(getRouterParam(event, 'id') || '')
  const participant = await requireParticipant(event, competition)
  if (!entriesVisible(competition)) return { entries: [] }

  const rows = await db
    .select({
      id: schema.competitionEntries.id,
      title: schema.competitionEntries.title,
      questionId: schema.competitionEntries.questionId,
      participantId: schema.competitionEntries.participantId,
      createdAt: schema.competitionEntries.createdAt
    })
    .from(schema.competitionEntries)
    .where(eq(schema.competitionEntries.competitionId, competition.id))

  const numbers = entryNumbers(rows)
  // Step-by-step voting: phones see only the question the room screen has
  // opened, and nothing while the room is still looking at it. Numbers are
  // counted over every entry first, so they match the screen.
  let visible = rows
  if (competition.status === 'voting') {
    const live = await getCompetitionLive(competition.id)
    visible = live.questionId && live.stage !== 'show'
      ? rows.filter(row => row.questionId === live.questionId)
      : []
  }
  setHeader(event, 'Cache-Control', 'private, no-store')
  return {
    entries: voterOrder(visible, participant.id).map(row => ({
      id: row.id,
      number: numbers.get(row.id) ?? 0,
      title: row.title,
      questionId: row.questionId,
      mine: row.participantId === participant.id,
      imageUrl: `/api/compete/${competition.id}/entries/${row.id}/image`
    }))
  }
})
