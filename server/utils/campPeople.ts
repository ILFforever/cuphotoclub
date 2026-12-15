import type { H3Event } from 'h3'
import { and, asc, eq } from 'drizzle-orm'

// Phu Kradueng camp 2026 (temporary): sign-in for the camp app, so emergency
// contacts reach only people on the camp list. Anyone else uses the app as a
// guest and sees no staff numbers.
//
// The lists live in the camp_people and camp_contacts tables, pasted by an
// admin (/admin/camp). Nothing here is ever committed or prerendered. The
// signed-in person is kept in a sealed cookie of its own (cu_camp), never the
// admin session, and is checked against the tables on every read, so taking
// someone off the list signs them out.

export const CAMP_EVENT = 'phukradueng-2026'
const CAMP_COOKIE = 'cu_camp'
const LOCK_ID = `camp-${CAMP_EVENT}`

interface CampSessionData { id?: string, kind?: 'person' | 'contact' }

function campSession(event: H3Event) {
  return useSession<CampSessionData>(event, {
    name: CAMP_COOKIE,
    password: useRuntimeConfig(event).session.password,
    maxAge: 60 * 60 * 24 * 30,
    cookie: {
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/'
    }
  })
}

// Nicknames are typed by hand, in Thai or English. Ignore case, spaces,
// dots and dashes, a leading น้อง/พี่, Thai tone marks, and a silent letter
// with its ์, so มิ้นท์, มิ้น and มิน are one name, as are "Mint" and "mint".
export function nickKey(input: string) {
  return String(input || '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[\s.\-_'"()]/g, '')
    .replace(/^(น้อง|พี่)/, '')
    .replace(/.\u0E4C/g, '')
    .replace(/[\u0E48-\u0E4B]/g, '')
}

function nickMatches(typed: string, ...stored: Array<string | null>) {
  const a = nickKey(typed)
  if (a.length < 2) return false
  return stored.some((s) => {
    const b = nickKey(s ?? '')
    return !!b && (a === b || b.includes(a) || (b.length >= 2 && a.includes(b)) || soundsAlike(typed, s))
  })
}

export interface CampPerson { name: string, groupName: string | null, kind: 'person' | 'contact' }

// The group number from a group cell like "กลุ่ม 3" or "3".
export function campGroupNumber(groupName: string | null) {
  const m = groupName?.match(/\d+/)
  return m ? Number(m[0]) : null
}

async function findPerson(phone: string) {
  const [row] = await db.select().from(schema.campPeople)
    .where(and(eq(schema.campPeople.event, CAMP_EVENT), eq(schema.campPeople.phone, phone)))
    .limit(1)
  return row ?? null
}

async function findContact(phone: string) {
  const [row] = await db.select().from(schema.campContacts)
    .where(and(eq(schema.campContacts.event, CAMP_EVENT), eq(schema.campContacts.phone, phone)))
    .limit(1)
  return row ?? null
}

// Campers are matched on the camp list; staff whose own number is on the
// contacts list pass too. A miss counts toward the per-IP lock and gets the
// same answer whichever part was wrong.
export async function campSignIn(event: H3Event, nickname: string, phoneInput: string): Promise<CampPerson | null> {
  await assertJoinNotLocked(event, LOCK_ID)
  const phone = normalizePhone(phoneInput)
  const person = phone ? await findPerson(phone) : null
  const contact = phone && !person ? await findContact(phone) : null
  const match = person && nickMatches(nickname, person.name, person.altName)
    ? { id: person.id, kind: 'person' as const, name: person.name, groupName: person.groupName }
    : contact && nickMatches(nickname, contact.name)
      ? { id: contact.id, kind: 'contact' as const, name: contact.name, groupName: contact.groupName }
      : null
  if (!match) {
    await recordJoinFailure(event, LOCK_ID)
    return null
  }
  const session = await campSession(event)
  await session.update({ id: match.id, kind: match.kind })
  return { name: match.name, groupName: match.groupName, kind: match.kind }
}

export async function currentCampPerson(event: H3Event): Promise<CampPerson | null> {
  const session = await campSession(event)
  const { id, kind } = session.data
  if (!id || !kind) return null
  const table = kind === 'person' ? schema.campPeople : schema.campContacts
  const [row] = await db.select({ name: table.name, groupName: table.groupName }).from(table)
    .where(and(eq(table.id, id), eq(table.event, CAMP_EVENT)))
    .limit(1)
  if (!row) {
    await session.clear()
    return null
  }
  return { ...row, kind }
}

export async function campSignOut(event: H3Event) {
  const session = await campSession(event)
  await session.clear()
}

export async function campContactList() {
  return db.select({
    name: schema.campContacts.name,
    role: schema.campContacts.role,
    phone: schema.campContacts.phone,
    groupName: schema.campContacts.groupName
  }).from(schema.campContacts)
    .where(eq(schema.campContacts.event, CAMP_EVENT))
    .orderBy(asc(schema.campContacts.sortOrder))
}

// Contacts pasted one per line: name, role, phone, group (role and group
// optional, any order after the name; the phone is whichever field reads as
// one). A header row, or any line with no phone, is skipped and reported.
export function parseCampContacts(text: string) {
  const rows: Array<{ name: string, role: string | null, phone: string, groupName: string | null }> = []
  const skipped: string[] = []
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line) continue
    const fields = (line.includes('\t') ? line.split('\t') : line.split(','))
      .map(f => f.trim().replace(/^"|"$/g, '').trim())
    const phoneIndex = fields.findIndex(f => normalizePhone(f))
    const rest = fields.filter((f, i) => i !== phoneIndex && f)
    if (phoneIndex === -1 || !rest[0]) {
      skipped.push(line)
      continue
    }
    const groupIndex = rest.findIndex((f, i) => i > 0 && /^(กลุ่ม|group)?\s*\d+$/i.test(f))
    const groupName = groupIndex === -1 ? null : rest[groupIndex]!
    const role = rest.find((f, i) => i > 0 && i !== groupIndex) ?? null
    rows.push({
      name: rest[0].slice(0, 120),
      role: role?.slice(0, 120) ?? null,
      phone: normalizePhone(fields[phoneIndex]!),
      groupName: groupName ? (/^\d+$/.test(groupName) ? `กลุ่ม ${groupName}` : groupName).slice(0, 80) : null
    })
  }
  return { rows, skipped }
}

// The camp list from a pasted sheet. With a header row, the camper's own
// phone, group and every nickname column are picked by header (staff columns
// skipped), so a sheet with a Thai and an English nickname keeps both. Other
// columns are ignored and never stored. Without a header, parseRoster's
// one-person-per-line reading is used.
export function parseCampPeople(text: string) {
  const lines = text.split(/\r?\n/)
  const first = lines.findIndex(line => line.trim())
  const split = (line: string) => (line.includes('\t') ? line.split('\t') : line.split(','))
    .map(f => f.trim().replace(/^"|"$/g, '').trim())
  const header = first === -1 ? [] : split(lines[first]!).map(c => c.toLowerCase().replace(/\s+/g, ' ').trim())
  const isStaff = (c: string) => /พี่|staff/.test(c)
  const find = (test: (c: string) => boolean) => header.findIndex(c => c && test(c))
  let phoneCol = find(c => /เบอร์ลูกค่าย|camper.*(phone|tel)/.test(c))
  if (phoneCol === -1) phoneCol = find(c => /phone|เบอร์|โทร|tel/.test(c) && !isStaff(c))
  const nickCols = header.map((c, i) => (c && /ชื่อเล่น|nick/.test(c) && !isStaff(c) ? i : -1)).filter(i => i !== -1)
  const nameCol = find(c => /ชื่อ|name/.test(c) && !/ชื่อเล่น|nick/.test(c) && !isStaff(c))
  const groupCol = find(c => /^(กลุ่ม|group|กรุ๊ป)$/.test(c))

  if (phoneCol === -1 || (!nickCols.length && nameCol === -1)) {
    const { rows, skipped } = parseRoster(text)
    return { rows: rows.map(r => ({ ...r, altName: null as string | null })), skipped }
  }

  const rows: Array<{ name: string, altName: string | null, phone: string, groupName: string | null }> = []
  const skipped: string[] = []
  const seen = new Set<string>()
  let group: string | null = null
  for (const raw of lines.slice(first + 1)) {
    if (!raw.trim()) continue
    const fields = split(raw)
    const cell = (i: number) => (i === -1 ? '' : fields[i] || '')
    const g = cell(groupCol)
    if (g) group = /^\d+$/.test(g) ? `กลุ่ม ${g}` : g
    const phone = normalizePhone(cell(phoneCol))
    const nicks = nickCols.map(cell).filter(Boolean)
    const name = nicks[0] || cell(nameCol)
    if (!fields.some(Boolean)) continue
    if (!phone || !name || seen.has(phone)) {
      skipped.push(raw.trim())
      continue
    }
    seen.add(phone)
    rows.push({
      name: name.slice(0, 120),
      altName: nicks[1]?.slice(0, 120) || null,
      phone,
      groupName: group?.slice(0, 80) || null
    })
  }
  return { rows, skipped }
}

// English nicknames are spelled many ways ("Pordee", "Porde", "Pordy").
// Two Latin spellings match when their rough sound skeletons start alike and
// differ by at most one letter. Thai nicknames match through nickKey, and a
// camper's English form comes from the sheet or Admin > Other spellings.
function latinSound(input: string) {
  return String(input || '').toLowerCase().replace(/[^a-z]/g, '')
    .replace(/c(?=[eiy])/g, 's')
    .replace(/([^aeiouy])e$/, '$1')
    .replace(/ph/g, 'p').replace(/th/g, 't').replace(/kh/g, 'k').replace(/ck/g, 'k')
    .replace(/ch|sh|j|c/g, (m: string) => (m === 'c' ? 'k' : 'c'))
    .replace(/g/g, 'k').replace(/q/g, 'k').replace(/x/g, 'ks').replace(/z/g, 's').replace(/v/g, 'w')
}

// Vowels and w/y to one "a", doubles once, an ending h dropped, and an
// ending d/b said as t/p the Thai way.
export function soundKey(input: string | null | undefined) {
  return latinSound(String(input || '')).replace(/[aeiouyw]+/g, 'a').replace(/(.)\1+/g, '$1').replace(/h$/, '')
    .replace(/d$/, 't').replace(/b$/, 'p')
}

function editDistance(a: string, b: string) {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]!
    row[0] = i
    for (let j = 1; j <= b.length; j++) {
      const cur = row[j]!
      row[j] = Math.min(row[j]! + 1, row[j - 1]! + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1))
      prev = cur
    }
  }
  return row[b.length]!
}

export function soundsAlike(a: string | null | undefined, b: string | null | undefined) {
  if (!/^[\x20-\x7E]+$/.test(a || '') || !/^[\x20-\x7E]+$/.test(b || '')) return false
  const x = soundKey(a)
  const y = soundKey(b)
  if (x.length < 2 || y.length < 2) return false
  if (x === y) return true
  // Allow one letter off once the names are long enough to tell apart.
  return x[0] === y[0] && Math.min(x.length, y.length) >= 4 && editDistance(x, y) <= 1
}

// Admin > Other spellings: lines like "ไอซ์ = Ice" (or tab-separated). Each
// line gives the camper with either name their other spelling.
export function parseSpellings(text: string) {
  const pairs: Array<[string, string]> = []
  const skipped: string[] = []
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line) continue
    const parts = line.split(/\s*(?:=|\t|,|→|->)\s*/).map(x => x.trim()).filter(Boolean)
    if (parts.length !== 2) {
      skipped.push(line)
      continue
    }
    pairs.push([parts[0]!.slice(0, 120), parts[1]!.slice(0, 120)])
  }
  return { pairs, skipped }
}
