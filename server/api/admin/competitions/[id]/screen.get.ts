import { and, asc, eq, sql } from 'drizzle-orm'

// The room screen during voting: every photo with its number and who took it,
// and how many people have voted in each question. Admin only, because it
// shows every entry before the voting phase too (so the screen can be set up
// early). Names are sent only for the staff and alumni contest, which reads
// them out in the room; the campers' contest never gets them here. No tallies: the room should vote on the photo, not on a
// lead, and winners are announced from the reveal page.
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const competition = await requireAdminCompetition(getRouterParam(event, 'id') || '')

  const [entries, voters, attendees, questions] = await Promise.all([
    db
      .select({
        id: schema.competitionEntries.id,
        title: schema.competitionEntries.title,
        questionId: schema.competitionEntries.questionId,
        createdAt: schema.competitionEntries.createdAt,
        name: schema.competitionParticipants.name
      })
      .from(schema.competitionEntries)
      .leftJoin(schema.competitionParticipants, eq(schema.competitionParticipants.id, schema.competitionEntries.participantId))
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
  // The campers' contest never shows who took a photo during the showcase;
  // names come out only on the results reveal.
  const showNames = competition.accessMode === 'open'
  const live = await getCompetitionLive(competition.id)
  const votersBy = new Map(voters.map(row => [row.questionId ?? '', Number(row.total)]))
  setHeader(event, 'Cache-Control', 'private, no-store')
  return {
    competition: { id: competition.id, title: competition.title, status: competition.status, accessMode: competition.accessMode },
    live,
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
        name: showNames ? entry.name ?? null : null,
        imageUrl: `/api/compete/${competition.id}/entries/${entry.id}/image`
      }))
      .sort((a, b) => a.number - b.number)
  }
})
