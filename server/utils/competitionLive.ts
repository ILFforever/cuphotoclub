import { eq } from 'drizzle-orm'

// Step-by-step voting, run from the room screen. During the voting phase one
// question is live at a time, in one of three stages:
//   show   — the room looks at the photos on the screen; phones wait
//   open   — phones show this question's photos and take one confirmed vote
//   closed — votes for this question are frozen; phones wait for the next
// Before staff start (questionId null) phones wait too. Kept in the settings
// table, one row per competition, so no migration is needed.
export type LiveStage = 'show' | 'open' | 'closed'
export interface CompetitionLive {
  questionId: string | null
  stage: LiveStage
}

const liveKey = (competitionId: string) => `competition-live:${competitionId}`

export async function getCompetitionLive(competitionId: string): Promise<CompetitionLive> {
  const [row] = await db
    .select({ value: schema.settings.value })
    .from(schema.settings)
    .where(eq(schema.settings.key, liveKey(competitionId)))
    .limit(1)
  const value = (row?.value ?? null) as Partial<CompetitionLive> | null
  if (!value || typeof value !== 'object') return { questionId: null, stage: 'show' }
  return {
    questionId: typeof value.questionId === 'string' ? value.questionId : null,
    stage: value.stage === 'open' || value.stage === 'closed' ? value.stage : 'show'
  }
}

export async function setCompetitionLive(competitionId: string, live: CompetitionLive) {
  const value = { questionId: live.questionId, stage: live.stage }
  await db
    .insert(schema.settings)
    .values({ key: liveKey(competitionId), value })
    .onConflictDoUpdate({ target: schema.settings.key, set: { value, updatedAt: new Date() } })
  return value
}
