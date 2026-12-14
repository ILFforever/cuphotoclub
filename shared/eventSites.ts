// Event websites listed on the public /events gallery.
//
// One entry per event site. Every text field is an i18n key (resolved with t()
// in app/pages/events/index.vue), so copy lives in i18n/locales/*.json.
// Add a new event by adding an entry here plus its keys in both locales.
//
// status drives the badge on the card: 'upcoming' | 'ongoing' | 'past'.
// Give an event startsAt/endsAt (ISO with offset) and the badge follows the
// date by itself: ongoing from startsAt, past from endsAt. Without them,
// status is used as written. The site itself is not changed.

export type EventSiteStatus = 'upcoming' | 'ongoing' | 'past'

export interface EventSite {
  slug: string
  path: string // site path, without the locale prefix
  title: string // i18n key
  description: string // i18n key
  dateLabel: string // i18n key
  location: string // i18n key
  coverSrc: string // path under public/
  status: EventSiteStatus
  startsAt?: string
  endsAt?: string
}

export const EVENT_SITES: EventSite[] = [
  {
    slug: 'phukradueng-2026',
    path: '/events/phukradueng-2026',
    title: 'camp.title',
    description: 'events.phukradueng.lead',
    dateLabel: 'events.phukradueng.dates',
    location: 'events.phukradueng.location',
    coverSrc: '/events/phukradueng-2026/cover.jpg',
    status: 'upcoming',
    // Day 0 at Chula on 15 Dec; past once 21 Dec is over (Bangkok time).
    startsAt: '2026-12-15T00:00:00+07:00',
    endsAt: '2026-12-22T00:00:00+07:00'
  },
  {
    slug: 'oneday-2026',
    path: '/events/oneday-2026',
    title: 'oneday.info.pageTitle',
    description: 'oneday.info.lead',
    dateLabel: 'events.oneday.dates',
    location: 'events.oneday.location',
    coverSrc: '/events/oneday-2026/bushbuck.jpg',
    status: 'ongoing'
  }
]

// The badge for an event at a moment (epoch ms).
export function eventSiteStatus(event: EventSite, at: number): EventSiteStatus {
  if (event.endsAt && at >= Date.parse(event.endsAt)) return 'past'
  if (event.startsAt && at >= Date.parse(event.startsAt)) return 'ongoing'
  if (event.startsAt) return 'upcoming'
  return event.status
}
