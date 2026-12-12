import { eq } from 'drizzle-orm'
import type {
  Bi, CampAp, CampControl, CampDay, CampItem, CampKind, CampLevel, CampSyncStatus, CampSyncWarning
} from '~~/shared/camp2026'
import {
  CAMP_DAY_KEYS, CAMP_DEFAULT_CONTROL, CAMP_FALLBACK_ITEMS, CAMP_KINDS, CAMP_STAFF_COLUMNS, CAMP_STAFF_NAMES, CAMP_TABS,
  toMinutes
} from '~~/shared/camp2026'

// Live AP for CU Photo Camp 2026 (Phu Kradueng), read from the planning sheet.
// Same shape as the One Day Trip sheet: `day` is d0–d5, `round` is left blank.
//
// The workbook is shared "anyone with the link", and it also holds participant
// contact and medical tabs. So:
//   • the sheet ID only ever comes from the server-only `campSheetId` runtime
//     config (NUXT_CAMP_SHEET_ID). It is never sent to the browser, never put
//     in an error message, and must never be committed (the repo is public).
//   • only the tabs in CAMP_TABS are requested, and only whitelisted
//     columns are copied out. Nothing else from the workbook leaves this file.
//   • from `จัดกลุ่ม` only the leader-name and leader-phone columns are read
//     (never the participant phone or medical columns), and a number is kept
//     only for a nickname already in CAMP_STAFF_NAMES.
//
// Google's gviz endpoint silently returns the FIRST tab when the named tab
// doesn't exist, so every fetch checks the header row before trusting it.
//
// The last good parse is kept in the `settings` table (D1, not KV — KV writes
// are capped at 1,000/day on the free plan). Pages read through getCampAp(),
// which re-syncs at most once a minute.

const SETTINGS_KEY = 'camp2026.ap'
const AUTO_SYNC_MS = 60_000
const MANUAL_SYNC_MIN_MS = 10_000
const FETCH_TIMEOUT_MS = 8_000

interface Stored {
  items: CampItem[] | null
  control: CampControl | null
  // Staff phone numbers by nickname, from the จัดกลุ่ม tab.
  phones: Record<string, string> | null
  syncedAt: string | null
  lastAttemptAt: string | null
  error: string | null
  errorTab: string | null
  warnings: CampSyncWarning[]
}

const EMPTY: Stored = {
  items: null, control: null, phones: null, syncedAt: null, lastAttemptAt: null, error: null, errorTab: null, warnings: []
}

class SheetError extends Error {
  constructor(public code: string, public tab: string | null = null) {
    super(code)
  }
}

// ── CSV ──────────────────────────────────────────────────────────────────────

function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++ }
      else if (c === '"') quoted = false
      else cell += c
    } else if (c === '"') {
      quoted = true
    } else if (c === ',') {
      row.push(cell); cell = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(cell); rows.push(row); row = []; cell = ''
    } else {
      cell += c
    }
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row) }
  return rows
}

// Sheets may turn "07:30" into a time value, which gviz then prints as
// "7:30:00" or "7:30:00 AM". Accept all of those.
function parseTime(raw: string): string | null {
  const m = raw.trim().match(/^(\d{1,2})[:.](\d{2})(?::\d{2})?\s*(am|pm)?$/i)
  if (!m) return null
  let h = Number(m[1])
  const min = Number(m[2])
  const ampm = m[3]?.toLowerCase()
  if (ampm === 'pm' && h < 12) h += 12
  if (ampm === 'am' && h === 12) h = 0
  if (h > 23 || min > 59) return null
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`
}

function truthy(raw: string): boolean {
  return /^(true|yes|y|1|x|✓|ใช่)$/i.test(raw.trim())
}

function headerIndex(header: string[]): Map<string, number> {
  const map = new Map<string, number>()
  header.forEach((h, i) => map.set(h.trim().toLowerCase(), i))
  return map
}

// ── Tabs ─────────────────────────────────────────────────────────────────────

function parseApRows(rows: string[][]) {
  const [header = [], ...body] = rows
  const col = headerIndex(header)
  for (const required of ['day', 'start', 'type', 'title_th']) {
    if (!col.has(required)) throw new SheetError('tab-missing', CAMP_TABS.ap)
  }
  const get = (r: string[], name: string) => {
    const i = col.get(name)
    return i == null ? '' : (r[i] ?? '').trim()
  }
  const bi = (r: string[], base: string): Bi => {
    const th = get(r, `${base}_th`)
    return { th, en: get(r, `${base}_en`) || th }
  }

  const items: CampItem[] = []
  const warnings: CampSyncWarning[] = []
  body.forEach((r, i) => {
    const rowNo = i + 2 // 1-based, after the header
    if (r.every(c => !c.trim())) return
    const warn = (code: string, value = '') => warnings.push({ tab: CAMP_TABS.ap, row: rowNo, code, value })

    const day = get(r, 'day').toLowerCase()
    if (!CAMP_DAY_KEYS.includes(day as CampDay)) return warn('day', get(r, 'day'))
    const start = parseTime(get(r, 'start'))
    if (!start) return warn('start', get(r, 'start'))
    const endRaw = get(r, 'end')
    const end = endRaw ? parseTime(endRaw) : null
    if (endRaw && !end) return warn('end', endRaw)
    if (end && toMinutes(end) < toMinutes(start)) return warn('endBeforeStart', `${start}–${end}`)
    const kind = get(r, 'type').toLowerCase() as CampKind
    if (!CAMP_KINDS.includes(kind)) return warn('type', get(r, 'type'))
    const round = null // camp has no rotation rounds; the column is ignored
    const title = bi(r, 'title')
    if (!title.th) return warn('title')

    items.push({
      day: day as CampDay,
      start,
      end,
      kind,
      round,
      staffOnly: truthy(get(r, 'staff_only')),
      title,
      detail: bi(r, 'detail'),
      place: bi(r, 'place'),
      warning: bi(r, 'warning'),
      owner: get(r, 'owner'),
      kit: get(r, 'kit'),
      staffNote: get(r, 'staff_note')
    })
  })
  items.sort((a, b) => a.day.localeCompare(b.day) || toMinutes(a.start) - toMinutes(b.start))
  return { items, warnings }
}

// The Live Control tab is one column per setting with the values in row 2.
// (A key/value layout also parses, but gviz types each column by its majority,
// so a value column mixing "0" and "info" can come back with cells blanked.)
function parseControlRows(rows: string[][]) {
  const [header = [], ...body] = rows
  const col = headerIndex(header)
  const values = new Map<string, string>()
  if (col.has('delay_minutes')) {
    const r = body[0] ?? []
    for (const [name, i] of col) values.set(name, (r[i] ?? '').trim())
  } else if (col.has('key') && col.has('value')) {
    for (const r of body) {
      const k = (r[col.get('key')!] ?? '').trim().toLowerCase()
      if (k) values.set(k, (r[col.get('value')!] ?? '').trim())
    }
  } else {
    throw new SheetError('tab-missing', CAMP_TABS.control)
  }
  const warnings: CampSyncWarning[] = []
  const warn = (code: string, value = '') => warnings.push({ tab: CAMP_TABS.control, row: 0, code, value })

  const delayRaw = values.get('delay_minutes') ?? ''
  let delayMinutes = delayRaw ? Number(delayRaw) : 0
  if (!Number.isFinite(delayMinutes) || Math.abs(delayMinutes) > 240) {
    warn('delay', delayRaw)
    delayMinutes = 0
  }
  const fromRaw = values.get('delay_from') ?? ''
  const delayFrom = fromRaw ? parseTime(fromRaw) : null
  if (fromRaw && !delayFrom) warn('delayFrom', fromRaw)
  const levelRaw = (values.get('announcement_level') ?? '').toLowerCase()
  const level: CampLevel = levelRaw === 'warn' || levelRaw === 'crit' ? levelRaw : 'info'
  if (levelRaw && level === 'info' && levelRaw !== 'info') warn('level', levelRaw)
  const th = values.get('announcement_th') ?? ''

  const control: CampControl = {
    delayMinutes: Math.round(delayMinutes),
    delayFrom,
    announcement: { th, en: values.get('announcement_en') || th },
    announcementLevel: level
  }
  return { control, warnings }
}

// Sheets drops the leading 0 when a phone number is typed into a number cell
// ("0812345678" → "812345678"), so a 9-digit mobile gets it back.
function parsePhone(raw: string): string | null {
  const trimmed = raw.trim()
  const digits = trimmed.replace(/\D/g, '')
  if (trimmed.startsWith('+')) return digits.length >= 10 && digits.length <= 13 ? `+${digits}` : null
  if (digits.length === 9 && /^[689]/.test(digits)) return `0${digits}`
  return /^0\d{8,9}$/.test(digits) ? digits : null
}

// The `จัดกลุ่ม` tab: group leaders in `พี่กลุ่ม`, their phones in
// `เบอร์พี่กลุ่ม`; participant rows leave both empty and are skipped.
function parseStaffRows(rows: string[][]) {
  const [nameCol, phoneCol] = CAMP_STAFF_COLUMNS
  const [header = [], ...body] = rows
  const col = headerIndex(header)
  for (const required of CAMP_STAFF_COLUMNS) {
    if (!col.has(required)) throw new SheetError('tab-missing', CAMP_TABS.staff)
  }
  const known = new Set(CAMP_STAFF_NAMES)
  const phones: Record<string, string> = {}
  const warnings: CampSyncWarning[] = []
  body.forEach((r, i) => {
    const rowNo = i + 2
    const warn = (code: string, value = '') => warnings.push({ tab: CAMP_TABS.staff, row: rowNo, code, value })
    const name = (r[col.get(nameCol)!] ?? '').trim()
    const phoneRaw = (r[col.get(phoneCol)!] ?? '').trim()
    if (!name && !phoneRaw) return
    if (!known.has(name)) return warn('staffUnknown', name)
    if (!phoneRaw) return
    const phone = parsePhone(phoneRaw)
    if (!phone) return warn('staffPhone', phoneRaw)
    phones[name] = phone
  })
  const missing = CAMP_STAFF_NAMES.filter(n => !phones[n])
  if (missing.length) warnings.push({ tab: CAMP_TABS.staff, row: 0, code: 'staffNoPhone', value: missing.join(', ') })
  return { phones, warnings }
}

async function fetchTab(sheetId: string, tab: string): Promise<string[][]> {
  const url = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(sheetId)}/gviz/tq?tqx=out:csv&headers=1&sheet=${encodeURIComponent(tab)}`
  let res: Response
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS), redirect: 'follow' })
  } catch {
    throw new SheetError('unreachable', tab)
  }
  const type = res.headers.get('content-type') || ''
  // A workbook that isn't link-shared answers with a sign-in page (HTML).
  if (res.status === 401 || res.status === 403 || type.includes('text/html')) throw new SheetError('not-shared', tab)
  if (!res.ok) throw new SheetError('unreachable', tab)
  return parseCsv(await res.text())
}

// ── Store ────────────────────────────────────────────────────────────────────

async function readStored(): Promise<Stored> {
  const [row] = await db.select().from(schema.settings).where(eq(schema.settings.key, SETTINGS_KEY)).limit(1)
  const value = row?.value as Partial<Stored> | undefined
  return { ...EMPTY, ...(value && typeof value === 'object' ? value : {}) }
}

async function writeStored(value: Stored) {
  await db
    .insert(schema.settings)
    .values({ key: SETTINGS_KEY, value })
    .onConflictDoUpdate({ target: schema.settings.key, set: { value, updatedAt: new Date() } })
}

function statusOf(s: Stored, configured: boolean): CampSyncStatus {
  return {
    configured,
    ok: !s.error && !!s.items,
    error: s.error,
    errorTab: s.errorTab,
    warnings: s.warnings,
    itemCount: s.items?.length ?? 0,
    staffPhoneCount: Object.keys(s.phones ?? {}).length,
    syncedAt: s.syncedAt,
    lastAttemptAt: s.lastAttemptAt
  }
}

function sheetId(): string {
  return String(useRuntimeConfig().campSheetId || '').trim()
}

// One sync per isolate at a time; concurrent callers share it.
let inflight: Promise<Stored> | null = null

async function runSync(): Promise<Stored> {
  const prev = await readStored()
  const id = sheetId()
  const now = new Date().toISOString()
  // Claim this minute before fetching, so other isolates that read the row
  // while the sheet is loading skip their own sync instead of piling on.
  await writeStored({ ...prev, lastAttemptAt: now })
  if (!id) {
    const next = { ...prev, lastAttemptAt: now, error: 'not-configured', errorTab: null, warnings: [] }
    await writeStored(next)
    return next
  }
  try {
    // The staff tab is optional: if it fails, the schedule still syncs and
    // the last good numbers are kept.
    const [apRows, controlRows, staff] = await Promise.all([
      fetchTab(id, CAMP_TABS.ap),
      fetchTab(id, CAMP_TABS.control),
      fetchTab(id, CAMP_TABS.staff).then(parseStaffRows).catch((err: unknown) => ({
        phones: null,
        warnings: [{
          tab: CAMP_TABS.staff,
          row: 0,
          code: 'staffTab',
          value: err instanceof SheetError ? err.code : 'unreachable'
        }]
      }))
    ])
    const ap = parseApRows(apRows)
    const ctl = parseControlRows(controlRows)
    if (!ap.items.length) throw new SheetError('no-rows', CAMP_TABS.ap)
    const next: Stored = {
      items: ap.items,
      control: ctl.control,
      phones: staff.phones ?? prev.phones,
      syncedAt: now,
      lastAttemptAt: now,
      error: null,
      errorTab: null,
      warnings: [...ap.warnings, ...ctl.warnings, ...staff.warnings]
    }
    await writeStored(next)
    return next
  } catch (err) {
    // Keep the last good copy; record why this attempt failed.
    const code = err instanceof SheetError ? err.code : 'unreachable'
    const tab = err instanceof SheetError ? err.tab : null
    const next = { ...prev, lastAttemptAt: now, error: code, errorTab: tab, warnings: [] }
    await writeStored(next)
    return next
  }
}

// Every open tab polls the AP every 30 s, and each read parses the stored
// copy out of D1. Under a burst that adds up against the free plan's CPU
// limit (Error 1102), so a warm isolate reuses its last answer for a few
// seconds. A sync on this isolate clears it so "Sync now" shows at once.
const AP_MEMO_MS = 10_000
let apMemo: { at: number, ap: CampAp } | null = null

function sync(): Promise<Stored> {
  if (!inflight) inflight = runSync().finally(() => { inflight = null; apMemo = null })
  return inflight
}

function ageMs(iso: string | null): number {
  return iso ? Date.now() - new Date(iso).getTime() : Infinity
}

export async function getCampAp({ sync: allowSync = true } = {}): Promise<CampAp> {
  if (apMemo && Date.now() - apMemo.at < AP_MEMO_MS) return apMemo.ap
  let stored = await readStored()
  if (allowSync && ageMs(stored.lastAttemptAt) > AUTO_SYNC_MS) {
    try { stored = await sync() } catch { /* serve what we have */ }
  }
  const ap: CampAp = {
    items: stored.items ?? CAMP_FALLBACK_ITEMS,
    control: stored.control ?? CAMP_DEFAULT_CONTROL,
    source: stored.items ? 'sheet' : 'bundled',
    syncedAt: stored.syncedAt
  }
  apMemo = { at: Date.now(), ap }
  return ap
}

export async function getCampSyncStatus(): Promise<CampSyncStatus> {
  return statusOf(await readStored(), !!sheetId())
}

// "Sync now". Open to anyone with the link: it can only re-read the sheet, so
// the only guard needed is a floor between real fetches.
export async function syncCampNow(): Promise<CampSyncStatus> {
  const stored = await readStored()
  if (ageMs(stored.lastAttemptAt) < MANUAL_SYNC_MIN_MS) {
    return { ...statusOf(stored, !!sheetId()), throttled: true }
  }
  return statusOf(await sync(), !!sheetId())
}
