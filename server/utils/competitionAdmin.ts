import { z } from 'zod'

// Shared by the admin create + update routes so the two can't drift apart.
export const competitionSettingsSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).nullable(),
  status: z.enum(['draft', 'submissions', 'voting', 'closed', 'results']),
  accessMode: z.enum(['roster', 'open']),
  // Blank = phone only. See the column comment in server/db/schema.ts.
  accessCode: z.string().trim().max(32).nullable(),
  scoring: z.enum(['public', 'judges', 'both']),
  publicWeight: z.number().int().min(0).max(100),
  judgeWeight: z.number().int().min(0).max(100),
  maxBytesPerPhoto: z.number().int().min(256 * 1024).max(MAX_UPLOAD_BYTES),
  // Off: the public results show only the podium (see the column comment).
  showFullRanking: z.boolean().default(true),
  podiumPlaces: z.number().int().min(1).max(3).default(3)
})

export type CompetitionSettings = z.infer<typeof competitionSettingsSchema>

// One question: its own title, photo limit and vote allowances. All counted
// within the question only.
export const competitionQuestionSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(1000).nullable(),
  maxEntriesPerPerson: z.number().int().min(1).max(50),
  votesPerPerson: z.number().int().min(1).max(50),
  votesPerJudge: z.number().int().min(1).max(200),
  sortOrder: z.number().int().min(0).max(10_000)
})

export interface RosterRow {
  name: string
  phone: string
  groupName: string | null
}

// Paste-friendly roster parsing, two ways.
//
// 1. A sheet pasted with its header row (e.g. a camp's whole "Group" tab):
//    columns are picked by header, so other columns (staff, faculty, health
//    notes) are ignored and never stored. The person's own phone column wins
//    over a staff one ("เบอร์ลูกค่าย" over "เบอร์พี่กลุ่ม"), the nickname is
//    used as the name when there is one, and a group written only on its first
//    row carries down to the rows under it.
// 2. Otherwise one person per line in the order name, phone, group (group
//    optional); the phone is whichever field normalises to a phone number.
//
// Lines with no usable phone are skipped and reported back rather than
// failing the whole import.
function splitRosterLine(line: string) {
  const parts = line.includes('\t') ? line.split('\t') : line.split(',')
  return parts.map(field => field.trim().replace(/^"|"$/g, '').trim())
}

interface RosterColumns { phone: number, nickname: number, name: number, group: number }

function findRosterColumns(header: string[]): RosterColumns | null {
  const cells = header.map(cell => cell.toLowerCase().replace(/\s+/g, ' ').trim())
  const isStaff = (cell: string) => /พี่|staff/.test(cell)
  const find = (test: (cell: string) => boolean) => cells.findIndex(cell => cell && test(cell))
  let phone = find(cell => /เบอร์ลูกค่าย|camper.*(phone|tel)/.test(cell))
  if (phone === -1) phone = find(cell => /phone|เบอร์|โทร|tel/.test(cell) && !isStaff(cell))
  const nickname = find(cell => /ชื่อเล่น|nick/.test(cell) && !isStaff(cell))
  const name = find(cell => /ชื่อ|name/.test(cell) && !/ชื่อเล่น|nick/.test(cell) && !isStaff(cell))
  const group = find(cell => /^(กลุ่ม|group|กรุ๊ป)$/.test(cell))
  if (phone === -1 || (nickname === -1 && name === -1)) return null
  return { phone, nickname, name, group }
}

export function parseRoster(text: string) {
  const rows: RosterRow[] = []
  const skipped: string[] = []
  const seen = new Set<string>()
  const lines = text.split(/\r?\n/)
  const firstIndex = lines.findIndex(line => line.trim())
  const columns = firstIndex === -1 ? null : findRosterColumns(splitRosterLine(lines[firstIndex]!))

  if (columns) {
    let group: string | null = null
    for (const rawLine of lines.slice(firstIndex + 1)) {
      if (!rawLine.trim()) continue
      const fields = splitRosterLine(rawLine)
      const cell = (index: number) => (index === -1 ? '' : fields[index] || '')
      const groupCell = cell(columns.group)
      if (groupCell) group = /^\d+$/.test(groupCell) ? `กลุ่ม ${groupCell}` : groupCell
      const phone = normalizePhone(cell(columns.phone))
      const name = cell(columns.nickname) || cell(columns.name)
      if (!fields.some(Boolean)) continue
      if (!phone || !name || seen.has(phone)) {
        skipped.push(rawLine.trim())
        continue
      }
      seen.add(phone)
      rows.push({ name: name.slice(0, 120), phone, groupName: group?.slice(0, 80) || null })
    }
    return { rows, skipped }
  }

  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line) continue
    const fields = splitRosterLine(line)
    const phoneIndex = fields.findIndex(field => normalizePhone(field))
    if (phoneIndex === -1) {
      skipped.push(line)
      continue
    }
    const phone = normalizePhone(fields[phoneIndex]!)
    const rest = fields.filter((_, index) => index !== phoneIndex)
    const name = rest[0] || ''
    if (!name || seen.has(phone)) {
      skipped.push(line)
      continue
    }
    seen.add(phone)
    rows.push({ name: name.slice(0, 120), phone, groupName: rest[1]?.slice(0, 80) || null })
  }

  return { rows, skipped }
}
