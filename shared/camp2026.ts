// CU Photo Camp 2026 at Phu Kradueng — a temporary event (15–21 Dec 2026).
//
// The site changes by phase (campPhase): before the bus leaves it shows the
// prep tabs, during camp it shows today / schedule / trails / help, and after
// camp a single recap page. Its colours follow the time of day on the plateau
// (campTheme), with a red mode campers turn on for night shooting.
//
// The live schedule ("AP") can be read from two tabs of a planning Google
// Sheet, `Live AP` and `Live Control` (server/utils/campSheet.ts), so staff
// can post a delay or an announcement from the mountain. Until a sheet is
// set up, CAMP_FALLBACK_ITEMS (AP Camp, 10 Dec) is served, so the pages are
// never empty and work offline.
//
// No staff phone numbers, names or camper details live in this file: the repo
// is public.
//
// To take the event down: delete this file, server/utils/campSheet.ts,
// server/api/events/phukradueng-2026/, app/pages/events/phukradueng-2026/,
// app/components/camp/, app/composables/useCamp.ts, app/layouts/camp.vue,
// public/camp2026-sw.js, the `camp` i18n keys and the `campSheetId`
// runtime config entry.

export type CampDay = 'd0' | 'd1' | 'd2' | 'd3' | 'd4' | 'd5'
export const CAMP_DAY_KEYS: CampDay[] = ['d0', 'd1', 'd2', 'd3', 'd4', 'd5']

export type CampKind =
  | 'meet' | 'travel' | 'climb' | 'walk' | 'shoot' | 'meal'
  | 'rest' | 'activity' | 'talk' | 'staff' | 'end'

export const CAMP_KINDS: CampKind[] = [
  'meet', 'travel', 'climb', 'walk', 'shoot', 'meal', 'rest', 'activity', 'talk', 'staff', 'end'
]

export interface Bi { th: string, en: string }

export interface CampItem {
  day: CampDay
  start: string // HH:MM, Bangkok time
  end: string | null // null → a point in time (a departure, an arrival)
  kind: CampKind
  round: number | null // unused at camp; kept so the sheet format matches One Day Trip
  staffOnly: boolean
  title: Bi
  detail: Bi
  place: Bi
  warning: Bi
  owner: string // team, e.g. MC
  kit: string
  staffNote: string // shown on the staff view only
}

export type CampLevel = 'info' | 'warn' | 'crit'

export interface CampControl {
  delayMinutes: number
  // Items starting at or after this time are pushed back. null → the whole day.
  delayFrom: string | null
  announcement: Bi
  announcementLevel: CampLevel
}

export interface CampAp {
  items: CampItem[]
  control: CampControl
  source: 'sheet' | 'bundled'
  syncedAt: string | null
}

export interface CampSyncWarning {
  tab: string
  row: number // 1-based sheet row; 0 for the Live Control tab
  code: string
  value: string
}

export interface CampSyncStatus {
  configured: boolean
  ok: boolean
  error: string | null // not-configured | unreachable | not-shared | tab-missing | no-rows
  errorTab: string | null
  warnings: CampSyncWarning[]
  itemCount: number
  staffPhoneCount: number
  syncedAt: string | null
  lastAttemptAt: string | null
  throttled?: boolean
}

export const CAMP_TABS = { ap: 'Live AP', control: 'Live Control', staff: 'จัดกลุ่ม' } as const

// Staff phones are not shown at camp yet: the list below is empty, so the
// parser keeps no number. Fill it (nicknames only) once the club agrees which
// numbers go on the help tab.
export const CAMP_STAFF_COLUMNS = ['พี่กลุ่ม', 'เบอร์พี่กลุ่ม'] as const
export const CAMP_STAFF_NAMES: string[] = []

export const CAMP_AP_COLUMNS = [
  'day', 'start', 'end', 'type', 'round', 'staff_only',
  'title_th', 'title_en', 'detail_th', 'detail_en',
  'place_th', 'place_en', 'warning_th', 'warning_en',
  'owner', 'kit', 'staff_note'
] as const

export const CAMP_CONTROL_KEYS = [
  'delay_minutes', 'delay_from', 'announcement_th', 'announcement_en', 'announcement_level'
] as const

export const CAMP_DEFAULT_CONTROL: CampControl = {
  delayMinutes: 0,
  delayFrom: null,
  announcement: { th: '', en: '' },
  announcementLevel: 'info'
}

// ── Dates and phases ────────────────────────────────────────────────────────

export const CAMP_DAYS: Record<CampDay, { date: string, n: number }> = {
  d0: { date: '2026-12-15', n: 0 },
  d1: { date: '2026-12-16', n: 1 },
  d2: { date: '2026-12-17', n: 2 },
  d3: { date: '2026-12-18', n: 3 },
  d4: { date: '2026-12-19', n: 4 },
  d5: { date: '2026-12-20', n: 5 }
}

// The bus leaves Chula at 21:00 on Day 0; that is when prep stops mattering.
export const CAMP_DEPART = { date: '2026-12-15', time: '21:00' }
// The bus is back in Bangkok on the morning of 21 Dec; the recap takes over.
export const CAMP_RECAP_FROM = { date: '2026-12-21', time: '06:00' }
export const CAMP_LIGHTS_OUT = '22:00'

export type CampPhase = 'before' | 'during' | 'after'

function stamp(date: string, time: string): string { return `${date}T${time}` }

export function campPhase(at: number): CampPhase {
  const n = bangkokNow(at)
  const now = stamp(n.date, fromMinutes(n.minutes))
  if (now < stamp(CAMP_DEPART.date, CAMP_DEPART.time)) return 'before'
  if (now < stamp(CAMP_RECAP_FROM.date, CAMP_RECAP_FROM.time)) return 'during'
  return 'after'
}

export function campDayOf(date: string): CampDay | null {
  return CAMP_DAY_KEYS.find(d => CAMP_DAYS[d].date === date) ?? null
}

// Light on the plateau in mid-December: first light ~05:45, sunrise ~06:25,
// sunset ~17:50, dark by ~18:30. Day 0 is in Bangkok, where the times are close
// enough not to matter for a colour scheme.
export type CampTheme = 'day' | 'dusk' | 'dark'

export function campTheme(minutes: number): CampTheme {
  if (minutes >= toMinutes('06:30') && minutes < toMinutes('17:00')) return 'day'
  if (minutes >= toMinutes('05:30') && minutes < toMinutes('06:30')) return 'dusk'
  if (minutes >= toMinutes('17:00') && minutes < toMinutes('18:30')) return 'dusk'
  return 'dark'
}

// ── Time helpers ─────────────────────────────────────────────────────────────

export function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number)
  return (h ?? 0) * 60 + (m ?? 0)
}

export function fromMinutes(min: number): string {
  const m = ((min % 1440) + 1440) % 1440
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

// The event runs on Bangkok time (UTC+7, no DST) whatever the phone's timezone.
export function bangkokNow(at = Date.now()): { date: string, minutes: number, seconds: number } {
  const d = new Date(at + 7 * 3600_000)
  return {
    date: d.toISOString().slice(0, 10),
    minutes: d.getUTCHours() * 60 + d.getUTCMinutes(),
    seconds: d.getUTCSeconds()
  }
}

const NONE: Bi = { th: '', en: '' }
const b = (th: string, en: string): Bi => ({ th, en })

// ── Light on the plateau ─────────────────────────────────────────────────────

// Sunrise, sunset and civil twilight at the top of Phu Kradueng, in Bangkok
// minutes. A standard solar formula from the park's coordinates: close to a
// minute or two, and shown with "~" in the app.
const SUN_LAT = 16.85
const SUN_LON = 101.80

function sunAt(date: string, altitude: number): { rise: number, set: number } {
  const [y, m, d] = date.split('-').map(Number)
  const n = Math.floor((Date.UTC(y!, m! - 1, d!) - Date.UTC(y!, 0, 0)) / 86_400_000)
  const g = 2 * Math.PI / 365 * (n - 1)
  const eqt = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g)
    - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g))
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g)
    + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g)
  const rad = (x: number) => x * Math.PI / 180
  const lat = rad(SUN_LAT)
  const ha = Math.acos((Math.sin(rad(altitude)) - Math.sin(lat) * Math.sin(decl)) / (Math.cos(lat) * Math.cos(decl))) * 180 / Math.PI
  const noon = 720 - 4 * SUN_LON - eqt + 7 * 60
  return { rise: Math.round(noon - 4 * ha), set: Math.round(noon + 4 * ha) }
}

export interface CampSun { firstLight: number, sunrise: number, sunset: number, lastLight: number }

export function campSun(date: string): CampSun {
  const sun = sunAt(date, -0.833)
  const civil = sunAt(date, -6)
  return { firstLight: civil.rise, sunrise: sun.rise, sunset: sun.set, lastLight: civil.set }
}

// ── Covers ──────────────────────────────────────────────────────────────────

// Club photos by time of day. The app picks one from the set on each visit.
export interface CampCover { src: string, alt: Bi, position: string }
const COVER_DIR = '/events/phukradueng-2026'
const cover = (n: number, position: string, th: string, en: string): CampCover =>
  ({ src: `${COVER_DIR}/camp-cover-${n}.jpg`, alt: b(th, en), position })

export const CAMP_COVERS: Record<'prep' | CampTheme, CampCover[]> = {
  prep: [cover(1, '50% 55%', 'กลุ่มเพื่อนยืนดูพระอาทิตย์ตกริมหน้าผา ใต้ต้นสน', 'Friends watching the sunset from a cliff under the pines')],
  day: [cover(2, '50% 40%', 'กวางป่ากินหญ้าบนลานกางเต็นท์', 'Sambar deer grazing on the campground')],
  dusk: [
    cover(3, '50% 45%', 'ผู้คนยืนดูพระอาทิตย์ตกริมหน้าผา มีต้นสนแห้งตัดกับฟ้าสีชมพู', 'People watching the sunset at the cliff edge, a bare pine against a pink sky'),
    cover(1, '50% 55%', 'กลุ่มเพื่อนยืนดูพระอาทิตย์ตกริมหน้าผา ใต้ต้นสน', 'Friends watching the sunset from a cliff under the pines')
  ],
  dark: [cover(4, '50% 52%', 'จันทร์เสี้ยวผ่านกิ่งสน', 'A crescent moon through pine branches')]
}

// Day 0 meeting point, as the club shared it.
export const CAMP_D0_MAP = 'https://maps.app.goo.gl/hu7fALX3KZUyTCw26'
// Google's keyless embed of the same point (Mahamakut Building, Chula).
export const CAMP_D0_EMBED = 'https://maps.google.com/maps?q=13.7359345,100.5307224&z=17&output=embed'

// Groups at camp (Walk Rally rotates five groups through five stations).
export const CAMP_GROUPS = [1, 2, 3, 4, 5]

// ── Places ──────────────────────────────────────────────────────────────────


const P = {
  maha: b('ใต้ตึกมหามกุฏ จุฬาฯ', 'Under Mahamakut Building, Chula'),
  busChula: b('ถนนข้างคณะบัญชีฯ', 'Road beside the Accountancy faculty'),
  foot: b('ศูนย์บริการศรีฐาน (ตีนภู)', 'Si Than visitor centre (trailhead)'),
  samKok: b('ซำกกโดน', 'Sam Kok Don'),
  langPae: b('หลังแป', 'Lang Pae'),
  lodge: b('ที่พัก วังกวาง', 'Wang Kwang lodging'),
  hall: b('ห้องประชุมวังกวาง', 'Wang Kwang meeting hall'),
  shop: b('ร้านพี่ธรรม', 'P\'Tham\'s shop'),
  house: b('หน้าบ้านเทียนน้ำ', 'Outside Thian Nam house'),
  hq: b('ที่ทำการอุทยาน วังกวาง', 'Park office, Wang Kwang'),
  nokAen: b('ผานกแอ่น', 'Pha Nok Aen'),
  falls: b('เส้นทางน้ำตก', 'Waterfall trail'),
  viewpoint: b('จุดชมวิว (แจ้งหน้างาน)', 'Viewpoint (told on the day)'),
  mekh: b('ผาเหยียบเมฆ', 'Pha Yiap Mek'),
  lomSak: b('ผาหล่มสัก', 'Pha Lom Sak')
}

// ── Bundled copy of the AP (AP Camp.xlsx, 10 Dec) ────────────────────────────

type Seed = Partial<CampItem> & Pick<CampItem, 'day' | 'start' | 'kind'>

function item(x: Seed): CampItem {
  return {
    end: null, round: null, staffOnly: false,
    title: NONE, detail: NONE, place: NONE, warning: NONE, owner: '', kit: '', staffNote: '',
    ...x
  }
}

export const CAMP_FALLBACK_ITEMS: CampItem[] = [
  // ── Day 0 · Tue 15 Dec · Chula ──
  item({ day: 'd0', start: '15:00', end: '16:00', kind: 'staff', staffOnly: true, title: b('นัดสตาฟ', 'Staff call'), detail: b('เช็คชื่อกับทะเบียน ช่วยยกของจากห้องชมรม', 'Check in with registration, carry gear from the club room'), place: P.maha, owner: 'ทุกฝ่าย' }),
  item({ day: 'd0', start: '16:00', end: '18:30', kind: 'meet', title: b('ลงทะเบียน', 'Registration'), detail: b('รับป้ายชื่อ สมุดค่าย ปากกา และแท็กกระเป๋า', 'Collect your name tag, camp book, pen and bag tags'), place: P.maha, owner: 'ทะเบียน' }),
  item({ day: 'd0', start: '17:00', end: '18:30', kind: 'meal', title: b('ไปกินข้าวเย็นกับกลุ่ม', 'Dinner with your group'), detail: b('จามจุรีสแควร์ หรือสามย่านมิตรทาวน์ กลับมาให้ทัน 18:30', 'Chamchuri Square or Samyan Mitrtown. Be back by 18:30'), owner: 'สตาฟกลุ่ม' }),
  item({ day: 'd0', start: '18:30', end: '20:00', kind: 'activity', title: b('แนะนำค่าย และ Ice Break', 'Camp intro and ice break'), detail: b('แนะนำสตาฟ Ice Break Telling Box จับ Buddy และชี้แจง', 'Meet the staff, ice break, Telling Box, Buddy draw, briefing'), place: P.maha, owner: 'MC, สันทนาการ' }),
  item({ day: 'd0', start: '20:00', end: '20:20', kind: 'rest', title: b('เข้าห้องน้ำ แปรงฟัน เปลี่ยนชุด', 'Bathroom, teeth, change for the bus'), owner: 'MC' }),
  item({ day: 'd0', start: '20:20', end: '20:50', kind: 'meet', title: b('ต่อแถวตามกลุ่มและขึ้นรถ', 'Line up by group and board'), detail: b('หยิบกระเป๋าแล้วนั่งรถเป็นกลุ่ม', 'Take your bags and sit with your group'), place: P.busChula, owner: 'สตาฟ', staffNote: 'คัน 1: 50 ที่ = staff 20 + 30' }),
  item({ day: 'd0', start: '21:00', kind: 'travel', title: b('รถออก', 'Bus leaves'), detail: b('รถทัวร์ถึงศูนย์บริการศรีฐาน แวะปั๊ม 1–2 ครั้ง', 'Overnight coach to Si Than, 1–2 petrol station stops'), place: P.busChula, warning: b('อาหารระหว่างเดินทางจ่ายเอง', 'Meals on the road are on you') }),

  // ── Day 1 · Wed 16 Dec · climb ──
  item({ day: 'd1', start: '05:00', kind: 'travel', title: b('ถึงอุทยานภูกระดึง', 'Arrive at Phu Kradueng'), place: P.foot }),
  item({ day: 'd1', start: '05:00', end: '06:30', kind: 'meal', title: b('ฝากกระเป๋าลูกหาบ และกินข้าวเช้า', 'Porter bags and breakfast'), detail: b('เขียนแท็ก ชั่งน้ำหนักกระเป๋า ลูกหาบ 30 บาท/กก.', 'Tag and weigh your bag. Porters charge 30 baht/kg'), place: P.foot, owner: 'เหรัญญิก' }),
  item({ day: 'd1', start: '06:30', end: '11:30', kind: 'climb', title: b('เดินขึ้น ตีนภู ถึงซำกกโดน', 'Climb: trailhead to Sam Kok Don'), detail: b('ปล่อยกลุ่มห่างกันกลุ่มละ 5 นาที', 'Groups start 5 minutes apart'), place: P.foot, warning: b('ทางขึ้นปิด 12:00', 'The trail up closes at 12:00'), owner: 'สตาฟกลุ่ม' }),
  item({ day: 'd1', start: '11:30', end: '12:30', kind: 'meal', title: b('ข้าวเที่ยง', 'Lunch'), place: P.samKok }),
  item({ day: 'd1', start: '12:30', end: '14:00', kind: 'climb', title: b('เดินขึ้น ซำกกโดน ถึงหลังแป', 'Climb: Sam Kok Don to Lang Pae'), place: P.samKok }),
  item({ day: 'd1', start: '14:00', end: '14:30', kind: 'shoot', title: b('ถ่ายรูปกลุ่มที่ป้ายหลังแป', 'Group photos at the Lang Pae sign'), place: P.langPae, owner: 'ช่างภาพ' }),
  item({ day: 'd1', start: '14:30', end: '16:00', kind: 'walk', title: b('เดินจากหลังแปไปที่พัก', 'Walk from Lang Pae to the lodging'), detail: b('ทางเรียบบนยอดภู ราว 3.5 กม.', 'Flat path across the plateau, about 3.5 km'), place: P.langPae }),
  item({ day: 'd1', start: '16:00', end: '18:00', kind: 'meal', title: b('รับกระเป๋า เข้าที่พัก กินข้าวเย็น', 'Get your bag, check in, dinner'), place: P.shop }),
  item({ day: 'd1', start: '18:00', end: '18:10', kind: 'activity', title: b('รวมตัว และ Telling Box', 'Gather and Telling Box'), place: P.hall, owner: 'MC' }),
  item({ day: 'd1', start: '18:10', end: '19:30', kind: 'talk', title: b('Adv lecture: ใช้กล้องให้คล่อง', 'Advanced lecture: camera handling'), place: P.hall, owner: 'Adv lec' }),
  item({ day: 'd1', start: '19:30', end: '20:30', kind: 'staff', staffOnly: true, title: b('ประชุมสตาฟ', 'Staff meeting'), detail: b('สรุปปัญหา Mood น้อง นัดแนะพรุ่งนี้', 'Issues, camper mood, plan for tomorrow') }),

  // ── Day 2 · Thu 17 Dec · sunrise, waterfalls, light painting ──
  item({ day: 'd2', start: '04:30', end: '04:45', kind: 'meet', title: b('ตื่น และรวมกลุ่มหน้าบ้าน', 'Wake up, gather outside the house'), place: P.house, owner: 'สตาฟกลุ่ม', staffNote: 'ตัวแทนแต่ละกลุ่มไปปลุกน้องตามห้อง' }),
  item({ day: 'd2', start: '04:45', end: '05:45', kind: 'walk', title: b('เดินไปผานกแอ่นกับเจ้าหน้าที่', 'Walk to Pha Nok Aen with the rangers'), detail: b('ไปรวมที่ทำการอุทยานก่อน เดินเป็นกลุ่ม ไม่แวะพัก', 'Meet at the park office first. Walk as a group, no stops'), place: P.hq, warning: b('ไฟฉายคาดหัว และเสื้อกันหนาว', 'Headlamp and a warm jacket') }),
  item({ day: 'd2', start: '05:45', end: '06:30', kind: 'shoot', title: b('แสงเช้าที่ผานกแอ่น', 'Sunrise at Pha Nok Aen'), place: P.nokAen, owner: 'ช่างภาพ' }),
  item({ day: 'd2', start: '06:30', end: '07:15', kind: 'walk', title: b('เดินกลับที่พัก', 'Walk back to the lodging'), place: P.nokAen }),
  item({ day: 'd2', start: '07:15', end: '08:00', kind: 'meal', title: b('ข้าวเช้า และรับข้าวเที่ยง', 'Breakfast, pick up lunch'), detail: b('ออกเดินเส้นทางน้ำตก 08:00', 'The waterfall walk leaves at 08:00'), place: P.shop, owner: 'MC' }),
  item({ day: 'd2', start: '08:00', end: '14:00', kind: 'walk', title: b('เส้นทางน้ำตก', 'Waterfall trail'), detail: b('เพ็ญพบใหม่ โผนพบ เพ็ญพบ ถ้ำใหญ่ เดินเป็นกลุ่ม', 'Phen Phop Mai, Phon Phop, Phen Phop, Tham Yai. Walk in groups'), place: P.falls, owner: 'สตาฟกลุ่ม' }),
  item({ day: 'd2', start: '14:00', end: '14:30', kind: 'walk', title: b('เดินกลับที่พัก', 'Walk back to the lodging'), place: P.falls }),
  item({ day: 'd2', start: '14:30', end: '15:00', kind: 'rest', title: b('พักผ่อน', 'Free time') }),
  item({ day: 'd2', start: '15:00', end: '15:45', kind: 'activity', title: b('ทำเควสกลุ่ม', 'Group quests'), place: P.lodge, owner: 'สตาฟกลุ่ม' }),
  item({ day: 'd2', start: '15:45', end: '16:10', kind: 'meet', title: b('พักผ่อน แล้วรวมตัวเตรียมเดิน', 'Free time, then gather to walk'), place: P.house }),
  item({ day: 'd2', start: '16:10', end: '17:00', kind: 'walk', title: b('เดินไปจุดชมวิว', 'Walk to the viewpoint'), place: P.viewpoint }),
  item({ day: 'd2', start: '17:00', end: '18:10', kind: 'shoot', title: b('แสงเย็น', 'Sunset light'), detail: b('ถ่ายอิสระบริเวณจุดชมวิว', 'Shoot freely around the viewpoint'), place: P.viewpoint }),
  item({ day: 'd2', start: '18:10', end: '18:55', kind: 'walk', title: b('เดินกลับเป็นกลุ่ม', 'Walk back as a group'), warning: b('มืดแล้ว เปิดไฟฉายคาดหัว', 'It\'s dark: headlamp on') }),
  item({ day: 'd2', start: '18:55', end: '19:40', kind: 'meal', title: b('ข้าวเย็น และนัดหมาย', 'Dinner and briefing'), place: P.shop, owner: 'MC' }),
  item({ day: 'd2', start: '20:10', end: '21:10', kind: 'activity', title: b('Light painting', 'Light painting'), owner: 'กิจกรรม', staffNote: 'จัดพื้นที่ 20:00' }),
  item({ day: 'd2', start: '21:10', end: '21:20', kind: 'meet', title: b('นัดเวลาพรุ่งนี้', 'Plan for tomorrow'), owner: 'MC' }),
  item({ day: 'd2', start: '21:20', kind: 'staff', staffOnly: true, title: b('ประชุมสตาฟ', 'Staff meeting') }),
  item({ day: 'd2', start: '22:00', kind: 'shoot', title: b('ถ่ายดาว', 'Astro photography'), detail: b('สำหรับคนที่สนใจ', 'For anyone keen'), owner: 'Astro' }),

  // ── Day 3 · Fri 18 Dec · cliff route ──
  item({ day: 'd3', start: '07:15', kind: 'staff', staffOnly: true, title: b('สตาฟที่เหลือมารวม', 'Rest of staff gather'), detail: b('แจกแท่งไฟเรืองแสง', 'Hand out glow sticks') }),
  item({ day: 'd3', start: '07:30', end: '08:30', kind: 'meal', title: b('ข้าวเช้า', 'Breakfast'), detail: b('เตรียมเสื้อกันหนาวสำหรับขากลับตอนค่ำ', 'Pack a warm layer for the walk back after dark'), place: P.shop, owner: 'MC' }),
  item({ day: 'd3', start: '08:30', end: '09:10', kind: 'rest', title: b('อาบน้ำ แต่งตัว', 'Shower and get ready') }),
  item({ day: 'd3', start: '09:10', end: '09:30', kind: 'meet', title: b('รับข้าวกล่อง และรวมกลุ่ม', 'Pick up packed lunch, gather'), place: P.house }),
  item({ day: 'd3', start: '09:30', end: '12:00', kind: 'walk', title: b('เดินเลียบหน้าผา ถึงผาเหยียบเมฆ', 'Cliff walk to Pha Yiap Mek'), detail: b('ผ่านผาหมากดูก ผาจำศีล ผานาน้อย ปล่อยกลุ่มห่างกัน 5 นาที', 'Via Pha Mak Duk, Pha Cham Sin, Pha Na Noi. Groups 5 minutes apart'), place: P.lodge, owner: 'สตาฟกลุ่ม' }),
  item({ day: 'd3', start: '12:00', end: '13:00', kind: 'meal', title: b('ข้าวเที่ยงแบบห่อ', 'Packed lunch'), place: P.mekh }),
  item({ day: 'd3', start: '13:00', end: '14:30', kind: 'walk', title: b('เดินต่อไปผาหล่มสัก', 'Walk on to Pha Lom Sak'), place: P.mekh }),
  item({ day: 'd3', start: '14:30', end: '17:00', kind: 'shoot', title: b('ถ่ายรูปที่ผาหล่มสัก', 'Shoot at Pha Lom Sak'), detail: b('พักผ่อนและถ่ายรูปอิสระ', 'Rest and shoot freely'), place: P.lomSak, warning: b('อยู่ห่างขอบผา', 'Keep back from the cliff edge') }),
  item({ day: 'd3', start: '17:00', end: '17:10', kind: 'meet', title: b('เช็คชื่อ รับแท่งไฟใส่ข้อมือ', 'Roll call, get a glow band'), detail: b('เตรียมไฟฉายคาดหัว', 'Get your headlamp out'), place: P.lomSak, owner: 'สตาฟ' }),
  item({ day: 'd3', start: '17:10', end: '20:30', kind: 'walk', title: b('Night Walk กลับที่พัก', 'Night walk back to the lodging'), detail: b('เดินเส้นหน้าผา แวะผาเหยียบเมฆและผาหมากดูก', 'Back along the cliffs, stopping at Pha Yiap Mek and Pha Mak Duk'), place: P.lomSak, warning: b('อยู่กับกลุ่มตลอด', 'Stay with your group the whole way'), owner: 'สตาฟกลุ่ม' }),
  item({ day: 'd3', start: '20:30', end: '21:10', kind: 'meal', title: b('ข้าวเย็น และนัดหมาย', 'Dinner and briefing'), detail: b('กินเร็วหน่อย ตัดไฟ 22:00', 'Eat quickly: power goes off at 22:00'), place: P.shop, owner: 'MC' }),
  item({ day: 'd3', start: '21:30', kind: 'staff', staffOnly: true, title: b('ประชุมสตาฟ', 'Staff meeting') }),

  // ── Day 4 · Sat 19 Dec · Walk Rally, contest, closing ──
  item({ day: 'd4', start: '04:30', end: '08:15', kind: 'shoot', title: b('ซ่อมแสงเช้าที่ผานกแอ่น', 'Second try at sunrise, Pha Nok Aen'), detail: b('สำหรับคนที่อยากไป ออกเดิน 05:00', 'Optional. Leaves at 05:00'), place: P.nokAen, owner: 'สตาฟกลุ่ม' }),
  item({ day: 'd4', start: '08:00', end: '09:20', kind: 'meal', title: b('ข้าวเช้า', 'Breakfast'), place: P.shop, owner: 'MC' }),
  item({ day: 'd4', start: '09:30', end: '09:40', kind: 'meet', title: b('รวมหน้าบ้าน แยกเข้าฐาน', 'Gather outside, split to stations'), place: P.house, owner: 'กิจกรรมฐาน', staffNote: 'เตรียมฐาน 09:20' }),
  item({ day: 'd4', start: '09:40', end: '11:40', kind: 'activity', title: b('Walk Rally', 'Walk Rally'), detail: b('ฐานกิจกรรมรอบวังกวาง', 'Activity stations around Wang Kwang'), place: P.lodge, owner: 'กิจกรรมฐาน' }),
  item({ day: 'd4', start: '12:10', end: '13:10', kind: 'meal', title: b('ข้าวเที่ยง', 'Lunch'), place: P.shop }),
  item({ day: 'd4', start: '14:00', end: '16:15', kind: 'rest', title: b('เวลาว่าง และส่งรูปประกวด', 'Free time, hand in contest photos'), owner: 'ประกวดภาพ' }),
  item({ day: 'd4', start: '17:00', end: '18:30', kind: 'meal', title: b('ปาร์ตี้หมูกระทะ', 'Mookata party'), place: P.shop }),
  item({ day: 'd4', start: '19:00', end: '19:10', kind: 'activity', title: b('รวมตัว และ Telling Box', 'Gather and Telling Box'), place: P.hall, owner: 'MC' }),
  item({ day: 'd4', start: '19:10', end: '19:50', kind: 'activity', title: b('โหวตภาพประกวด และ Light painting', 'Vote on contest photos and light painting'), place: P.hall, owner: 'ประกวดภาพ' }),
  item({ day: 'd4', start: '20:20', end: '20:40', kind: 'activity', title: b('ประกาศผลประกวดภาพ', 'Contest results'), place: P.hall, owner: 'MC' }),
  item({ day: 'd4', start: '20:50', end: '22:00', kind: 'activity', title: b('บายศรีสู่ขวัญ และเขียนสมุดค่าย', 'Baisri ceremony and camp books'), owner: 'บายศรี' }),
  item({ day: 'd4', start: '22:30', kind: 'staff', staffOnly: true, title: b('ประชุมสตาฟ', 'Staff meeting') }),

  // ── Day 5 · Sun 20 Dec · descent, bus home ──
  item({ day: 'd5', start: '07:00', end: '07:30', kind: 'meet', title: b('ตื่น เก็บกระเป๋า เช็คเอาท์', 'Wake up, pack, check out'), detail: b('คืนกุญแจ', 'Return your key'), place: P.house, owner: 'สตาฟกลุ่ม' }),
  item({ day: 'd5', start: '07:30', end: '08:00', kind: 'meet', title: b('ฝากกระเป๋าลูกหาบ', 'Porter bags down'), detail: b('ซื้อแท็ก เขียนแท็ก ชั่งน้ำหนัก', 'Buy a tag, write it, weigh the bag'), owner: 'แท็กกระเป๋า' }),
  item({ day: 'd5', start: '08:00', end: '09:00', kind: 'meal', title: b('ข้าวเช้า', 'Breakfast'), place: P.shop, owner: 'MC' }),
  item({ day: 'd5', start: '09:00', end: '10:00', kind: 'rest', title: b('พักผ่อน เขียนสมุดค่าย', 'Free time, camp books') }),
  item({ day: 'd5', start: '10:00', end: '10:10', kind: 'meet', title: b('รวมกลุ่ม เช็คชื่อ', 'Gather, roll call'), place: P.shop, owner: 'สตาฟกลุ่ม' }),
  item({ day: 'd5', start: '10:10', end: '11:20', kind: 'walk', title: b('เดินไปหลังแป', 'Walk to Lang Pae'), place: P.shop }),
  item({ day: 'd5', start: '11:20', end: '11:50', kind: 'shoot', title: b('ถ่ายรูปรวมที่หลังแป', 'Whole-camp photo at Lang Pae'), place: P.langPae, owner: 'ช่างภาพ' }),
  item({ day: 'd5', start: '11:50', end: '17:00', kind: 'climb', title: b('เดินลงภู', 'Walk down'), detail: b('แวะกินข้าวตามซำได้ระหว่างทาง', 'Eat at the rest stops on the way'), place: P.langPae, warning: b('ทางลงปิด 13:00', 'The trail down closes at 13:00') }),
  item({ day: 'd5', start: '17:00', end: '18:30', kind: 'meal', title: b('อาบน้ำ กินข้าวเย็น', 'Shower and dinner'), place: P.foot }),
  item({ day: 'd5', start: '18:30', end: '21:00', kind: 'rest', title: b('รอกระเป๋า เขียนสมุดค่าย ทำเควส', 'Wait for bags, camp books, quests'), place: P.foot }),
  item({ day: 'd5', start: '21:20', end: '21:50', kind: 'meet', title: b('ขึ้นรถเป็นกลุ่ม', 'Board by group'), place: P.foot, owner: 'สตาฟ' }),
  item({ day: 'd5', start: '22:00', kind: 'travel', title: b('รถออกกลับกรุงเทพฯ', 'Bus leaves for Bangkok'), detail: b('ถึงจุฬาฯ เช้า 21 ธ.ค.', 'Back at Chula on the morning of 21 Dec'), place: P.foot })
]

// ── Trails ──────────────────────────────────────────────────────────────────

export interface CampStop { time: string | null, name: Bi, km: number | null, note: Bi }
export interface CampRoute {
  id: string
  title: Bi
  stats: { label: Bi, value: Bi }[]
  stops: CampStop[]
  note: Bi
}

const stop = (time: string | null, th: string, en: string, km: number | null, note: Bi = NONE): CampStop =>
  ({ time, name: b(th, en), km, note })

// Distances are the club survey's (from the start of each route), rounded.
export const CAMP_ROUTES: Partial<Record<CampDay, CampRoute[]>> = {
  d1: [{
    id: 'climb',
    title: b('ขึ้นภู', 'The climb'),
    stats: [
      { label: b('ระยะ', 'Distance'), value: b('~9 กม.', '~9 km') },
      { label: b('ทางชัน', 'Steep part'), value: b('5.5 กม.', '5.5 km') },
      { label: b('ทางขึ้นปิด', 'Trail closes'), value: b('12:00', '12:00') }
    ],
    stops: [
      stop('06:30', 'ตีนภู', 'Trailhead', 0),
      stop('11:30', 'ซำกกโดน', 'Sam Kok Don', null, b('ข้าวเที่ยง', 'Lunch')),
      stop('14:00', 'หลังแป', 'Lang Pae', 5.5, b('ถึงยอดภู ถ่ายรูปกลุ่ม', 'Top of the climb, group photos')),
      stop('16:00', 'ที่พัก วังกวาง', 'Wang Kwang lodging', 9)
    ],
    note: b('ทางชันผ่านซำต่าง ๆ มีร้านค้าทุกซำ ช่วงหลังแปถึงที่พักเป็นทางเรียบ', 'Steep through the rest stops, each with a shop. Flat from Lang Pae to the lodging.')
  }],
  d2: [{
    id: 'sunrise',
    title: b('แสงเช้าผานกแอ่น', 'Sunrise at Pha Nok Aen'),
    stats: [
      { label: b('ระยะ', 'Distance'), value: b('~2 กม.', '~2 km') },
      { label: b('ออกเดิน', 'Leave'), value: b('04:45', '04:45') }
    ],
    stops: [
      stop('04:45', 'ที่ทำการอุทยาน', 'Park office', 0),
      stop('05:45', 'ผานกแอ่น', 'Pha Nok Aen', 2, b('แสงเช้า 05:45–06:30', 'Light 05:45–06:30'))
    ],
    note: b('เดินตามเจ้าหน้าที่ ไม่แวะพัก', 'Walk behind the rangers, no stops.')
  }, {
    id: 'falls',
    title: b('เส้นทางน้ำตก', 'Waterfall trail'),
    stats: [
      { label: b('วนรอบ', 'Loop'), value: b('~6.5 กม.', '~6.5 km') },
      { label: b('ช่วงเวลา', 'Window'), value: b('08:00–14:00', '08:00–14:00') }
    ],
    stops: [
      stop('08:00', 'ที่พัก', 'Lodging', 0),
      stop(null, 'น้ำตกเพ็ญพบใหม่', 'Phen Phop Mai falls', 2.35),
      stop(null, 'น้ำตกโผนพบ', 'Phon Phop falls', 2.9),
      stop(null, 'น้ำตกเพ็ญพบ', 'Phen Phop falls', 3.25),
      stop(null, 'น้ำตกถ้ำใหญ่', 'Tham Yai falls', 4.65)
    ],
    note: b('อุทยานเปิดเส้นทางนี้ 08:30–14:00 พร้อมเจ้าหน้าที่', 'The park opens this trail 08:30–14:00, with rangers.')
  }],
  d3: [{
    id: 'cliffs',
    title: b('เลียบหน้าผาไปผาหล่มสัก', 'Along the cliffs to Pha Lom Sak'),
    stats: [
      { label: b('ขาไป', 'Out'), value: b('~9.4 กม.', '~9.4 km') },
      { label: b('ทาง', 'Path'), value: b('ราบ เลียบผา', 'Flat, cliff edge') },
      { label: b('ผาหล่มสัก', 'Pha Lom Sak'), value: b('ถึง 18:00', 'until 18:00') }
    ],
    stops: [
      stop('09:30', 'ที่พัก', 'Lodging', 0),
      stop('10:00', 'ผาหมากดูก', 'Pha Mak Duk', 2.3),
      stop(null, 'ผาจำศีล', 'Pha Cham Sin', 3.0),
      stop(null, 'ผานาน้อย', 'Pha Na Noi', 3.5, b('มีร้านค้าและห้องน้ำ', 'Shops and toilets')),
      stop('12:00', 'ผาเหยียบเมฆ', 'Pha Yiap Mek', 5.1, b('ข้าวเที่ยง ถึง 13:00', 'Lunch until 13:00')),
      stop(null, 'ผาแดง', 'Pha Daeng', 7.0),
      stop('14:30', 'ผาหล่มสัก', 'Pha Lom Sak', 9.4, b('ถ่ายรูปถึง 17:00', 'Shoot until 17:00'))
    ],
    note: b('ขากลับ Night Walk 17:10–20:30 แวะผาเหยียบเมฆและผาหมากดูก รับแท่งไฟตอนเช็คชื่อ 17:00', 'Night walk back 17:10–20:30, stopping at Pha Yiap Mek and Pha Mak Duk. Glow bands at the 17:00 roll call.')
  }],
  d5: [{
    id: 'down',
    title: b('ลงภู', 'The way down'),
    stats: [
      { label: b('ระยะ', 'Distance'), value: b('~9 กม.', '~9 km') },
      { label: b('ทางลงปิด', 'Trail closes'), value: b('13:00', '13:00') }
    ],
    stops: [
      stop('10:10', 'ที่พัก', 'Lodging', 0),
      stop('11:20', 'หลังแป', 'Lang Pae', 3.5, b('ถ่ายรูปรวมทั้งค่าย', 'Whole-camp photo')),
      stop('17:00', 'ตีนภู', 'Trailhead', 9)
    ],
    note: b('แวะกินข้าวตามซำระหว่างทางได้', 'Stop to eat at the rest stops on the way.')
  }]
}

// Free-time spots near the lodging, with distance from Wang Kwang.
export const CAMP_NEARBY: { name: Bi, dist: Bi }[] = [
  { name: b('ลานพระพุทธเมตตา', 'Phra Phuttha Metta'), dist: b('500 ม.', '500 m') },
  { name: b('น้ำตกวังกวาง', 'Wang Kwang falls'), dist: b('750 ม.', '750 m') },
  { name: b('สระแก้ว', 'Sa Kaew pond'), dist: b('1 กม.', '1 km') },
  { name: b('ผานกแอ่น', 'Pha Nok Aen'), dist: b('~2 กม.', '~2 km') },
  { name: b('สระอโนดาต', 'Sa Anodat pond'), dist: b('3.4 กม.', '3.4 km') }
]

// Park opening hours for 2026–27 (club survey; check the board on site).
export const CAMP_PARK_HOURS: { name: Bi, hours: string }[] = [
  { name: b('เดินขึ้น', 'Walk up'), hours: '06:00–12:00' },
  { name: b('เดินลง', 'Walk down'), hours: '07:00–13:00' },
  { name: b('ผานกแอ่น แสงเช้า', 'Pha Nok Aen sunrise'), hours: '05:00–07:00' },
  { name: b('โซนหน้าผา', 'Cliff zone'), hours: '08:00–18:00' },
  { name: b('เส้นทางน้ำตก', 'Waterfall trail'), hours: '08:30–14:00' }
]

// ── Before camp ─────────────────────────────────────────────────────────────

// The club's packing checklist poster, in its four groups. Starred items on
// the poster are marked must. Ids of the first list are kept so ticks stay.
export interface CampPackItem { id: string, label: Bi, hint?: Bi, must?: boolean }
export const CAMP_PACKING: { id: string, label: Bi, items: CampPackItem[] }[] = [
  {
    id: 'wear',
    label: b('เสื้อผ้า', 'Clothes'),
    items: [
      { id: 'tops', label: b('เสื้อสำหรับ 6 วัน', 'Tops for 6 days') },
      { id: 'pants', label: b('กางเกงสำหรับ 6 วัน', 'Trousers for 6 days'), hint: b('แนะนำขายาว', 'Long ones are best') },
      { id: 'jacket', label: b('เสื้อกันหนาว', 'Warm jacket'), hint: b('กลางคืนราว 10–15°C', 'Nights around 10–15°C'), must: true },
      { id: 'raincoat', label: b('เสื้อกันฝน', 'Raincoat') },
      { id: 'shoes', label: b('รองเท้าเดินป่า', 'Hiking shoes'), hint: b('ใส่สบาย เดินนานได้ พื้นไม่ลื่น', 'Comfortable for long walks, with non-slip soles') },
      { id: 'sandals', label: b('รองเท้าแตะ', 'Sandals') },
      { id: 'socks', label: b('ถุงเท้า', 'Socks'), hint: b('แนะนำแบบยาว กันทาก', 'Long ones keep leeches off') }
    ]
  },
  {
    id: 'hike',
    label: b('เดินป่า', 'Hiking'),
    items: [
      { id: 'bag', label: b('เป้ใส่ของ', 'Backpack') },
      { id: 'hat', label: b('หมวกกันแดด', 'Sun hat') },
      { id: 'umbrella', label: b('ร่ม', 'Umbrella') },
      { id: 'headlamp', label: b('ไฟฉาย', 'Torch'), hint: b('ไฟจากมือถือสว่างไม่พอ', 'A phone light isn\'t bright enough'), must: true },
      { id: 'meds', label: b('ยากันยุงและยาประจำตัว', 'Mosquito repellent and your own medicine') },
      { id: 'leech', label: b('สเปรย์กันทาก', 'Leech spray') },
      { id: 'pole', label: b('ไม้เท้าเดินป่า', 'Walking pole'), hint: b('ไม่จำเป็น ก่อนเดินขึ้นมีไม้ไผ่ให้', 'Optional: bamboo sticks are handed out before the climb') }
    ]
  },
  {
    id: 'wash',
    label: b('อาบน้ำ', 'Washing'),
    items: [
      { id: 'towel', label: b('ผ้าเช็ดตัว ผ้าเช็ดผม', 'Towels') },
      { id: 'soap', label: b('สบู่หรือครีมอาบน้ำ', 'Soap or body wash') },
      { id: 'shampoo', label: b('ยาสระผม', 'Shampoo') },
      { id: 'paste', label: b('ยาสีฟัน', 'Toothpaste') },
      { id: 'brush', label: b('แปรงสีฟัน', 'Toothbrush') },
      { id: 'face', label: b('โฟมล้างหน้า', 'Face wash') },
      { id: 'skin', label: b('สกินแคร์ เครื่องสำอาง', 'Skincare and makeup') },
      { id: 'bags', label: b('ถุงพลาสติกใส่ผ้าชื้น', 'Plastic bags for damp clothes'), hint: b('ข้างบนชื้นมาก ตากผ้ากลางคืนไม่แห้ง', 'It\'s damp up top, and clothes don\'t dry overnight') }
    ]
  },
  {
    id: 'other',
    label: b('อื่น ๆ', 'Other'),
    items: [
      { id: 'power', label: b('พาวเวอร์แบงก์', 'Power bank'), hint: b('ตัดไฟ 22:00 ทุกคืน', 'Power is off from 22:00'), must: true },
      { id: 'cables', label: b('สายชาร์จ', 'Charging cables') },
      { id: 'bottle', label: b('กระติกน้ำหรือขวดน้ำ', 'Water bottle') },
      { id: 'camera', label: b('กล้อง', 'Camera') },
      { id: 'tripod', label: b('ขาตั้งกล้อง', 'Tripod') },
      { id: 'sd', label: b('SD card', 'SD card'), hint: b('สำหรับกล้อง Fujifilm ของกลุ่ม', 'For your group\'s Fujifilm camera') },
      { id: 'cash', label: b('เงินสด', 'Cash'), hint: b('พกติดตัวไว้ราว 1,000 บาท', 'Keep about 1,000 baht on you') },
      { id: 'stamp', label: b('สมุดสะสมแสตมป์อุทยาน', 'National park stamp book'), hint: b('ถ้ามี', 'If you have one') }
    ]
  }
]

export const CAMP_ON_TOP: { label: Bi, value: Bi }[] = [
  { label: b('ที่พัก', 'Lodging'), value: b('บ้านเทียนน้ำ', 'Thian Nam house') },
  { label: b('อากาศ', 'Weather'), value: b('กลางคืนราว 10–15°C หมอกบ่อย', 'Nights around 10–15°C, often foggy') },
  { label: b('ห้องน้ำ', 'Bathrooms'), value: b('ใช้ร่วมกัน น้ำเย็นมาก มีเครื่องทำน้ำอุ่นหยอดเหรียญ', 'Shared, very cold water, coin-operated heaters') },
  { label: b('ไฟฟ้า', 'Power'), value: b('ถึง 22:00 ทุกคืน', 'Until 22:00 every night') },
  { label: b('สัญญาณ', 'Signal'), value: b('ใช้ได้ส่วนใหญ่ อ่อนมากตามเส้นทางผา', 'Fine mostly, very weak on the cliff route') },
  { label: b('ทางเดิน', 'Trails'), value: b('ไม่มีไฟ มีสัตว์ป่า เดินเป็นกลุ่ม', 'No lights, wild animals: walk in groups') }
]

export const CAMP_COSTS: { label: Bi, value: Bi }[] = [
  { label: b('อาหารบนภู', 'Food on the mountain'), value: b('11 มื้อ ชมรมจัดให้', '11 meals, from the club') },
  { label: b('อาหารระหว่างเดินทาง', 'Food on the bus trips'), value: b('จ่ายเอง', 'On you') },
  { label: b('ลูกหาบ', 'Porters'), value: b('30 บาท/กก. จ่ายเอง', '30 baht/kg, on you') },
  { label: b('การจ่ายเงิน', 'Paying'), value: b('โมบายแบงก์กิ้ง และเงินสด', 'Mobile banking and cash') }
]
