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

// Nicknames are typed by hand: ignore case, spaces and a leading น้อง/พี่.
export function nickKey(input: string) {
  return String(input || '').normalize('NFC').toLowerCase().replace(/\s+/g, '').replace(/^(น้อง|พี่)/, '')
}

function nickMatches(typed: string, stored: string) {
  const a = nickKey(typed)
  const b = nickKey(stored)
  if (a.length < 2 || !b) return false
  return a === b || b.includes(a)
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
  const match = person && nickMatches(nickname, person.name)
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
