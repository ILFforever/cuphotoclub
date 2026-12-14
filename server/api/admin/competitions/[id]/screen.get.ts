import { and, asc, eq, sql } from 'drizzle-orm'

// The room screen during voting: every photo with its number, and how many
// people have voted in each question. Admin only, because it shows every
// entry before the voting phase too (so the screen can be set up early). No
// names and no tallies: the room should vote on the photo, not on a lead.
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const competition = await requireAdminCompetition(getRouterParam(event, 'id') || '')

  const [entries, voters, attendees, questions] = await Promise.all([
    db
      .select({
        id: schema.competitionEntries.id,
        title: schema.competitionEntries.title,
        questionId: schema.competitionEntries.questionId,
        createdAt: schema.competitionEntries.createdAt
      })
      .from(schema.competitionEntries)
      .where(eq(schema.competitionEntries.competitionId, competition.id))
      .orderBy(asc(schema.competitionEntries.createdAt)),
    db
      .select({
        questionId: schema.competitionVotes.questionId,
        total: sql<number>`count(distinct ${schema.competitionVotes.participantId})`
      })
      .from(schema.competitionVotes)
      .where(and(
        eq(schema.competitionVotes.competitionId, competition.id),
        eq(schema.competitionVotes.role, 'attendee')
      ))
      .groupBy(schema.competitionVotes.questionId),
    db
      .select({ total: sql<number>`count(*)` })
      .from(schema.competitionParticipants)
      .where(and(
        eq(schema.competitionParticipants.competitionId, competition.id),
        eq(schema.competitionParticipants.role, 'attendee')
      )),
    listQuestions(competition.id)
  ])

  const numbers = entryNumbers(entries)
  const votersBy = new Map(voters.map(row => [row.questionId ?? '', Number(row.total)]))
  setHeader(event, 'Cache-Control', 'private, no-store')
  return {
    competition: { id: competition.id, title: competition.title, status: competition.status },
    attendees: Number(attendees[0]?.total ?? 0),
    questions: questions.map(question => ({
      id: question.id,
      title: question.title,
      voters: votersBy.get(question.id) ?? 0
    })),
    entries: entries
      .map(entry => ({
        id: entry.id,
        number: numbers.get(entry.id) ?? 0,
        questionId: entry.questionId,
        title: entry.title,
        imageUrl: `/api/compete/${competition.id}/entries/${entry.id}/image`
      }))
      .sort((a, b) => a.number - b.number)
  }
})
