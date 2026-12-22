/**
 * Generates RFC 5545 `.ics` calendar files (for Apple Calendar, Google Calendar,
 * and Outlook) and one-click Google Calendar template URLs for AeroLearn study
 * timetables. Everything runs locally in the browser — no calendar OAuth access
 * to read or modify the student's calendar is requested.
 */

export interface TimetableCalendarSlot {
  readonly subject: string
  readonly day: string
  readonly time: string
  readonly duration?: number
}

export interface CalendarExportOptions {
  /** Optional YYYY-MM-DD exam date; weekly recurrence ends on this date when valid. */
  readonly examDate?: string | null
  /** Reference "now" date for deterministic testing and computing the first occurrence. */
  readonly now?: Date
  readonly subscriptionModifiedAt?: Date
  readonly subscriptionId?: string
  /** Optional IANA timezone identifier; defaults to Africa/Lagos (WAT). */
  readonly timeZone?: string
}

const DAY_INDEX: Record<string, { jsDay: number; byDay: string }> = {
  sunday: { jsDay: 0, byDay: "SU" },
  monday: { jsDay: 1, byDay: "MO" },
  tuesday: { jsDay: 2, byDay: "TU" },
  wednesday: { jsDay: 3, byDay: "WE" },
  thursday: { jsDay: 4, byDay: "TH" },
  friday: { jsDay: 5, byDay: "FR" },
  saturday: { jsDay: 6, byDay: "SA" },
}

const WAT_TIMEZONE = "Africa/Lagos"

export function parseSlotTime(label: string): { hour: number; minute: number } | null {
  const trimmed = label.trim()
  const ampm = /^(\d{1,2}):(\d{2})\s*(am|pm)$/i.exec(trimmed)
  if (ampm) {
    const rawHour = Number(ampm[1])
    const minute = Number(ampm[2])
    if (rawHour < 1 || rawHour > 12 || minute < 0 || minute > 59) return null
    const baseHour = rawHour % 12
    const hour = ampm[3].toLowerCase() === "pm" ? baseHour + 12 : baseHour
    return { hour, minute }
  }

  const twentyFour = /^(\d{1,2}):(\d{2})$/.exec(trimmed)
  if (twentyFour) {
    const hour = Number(twentyFour[1])
    const minute = Number(twentyFour[2])
    if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null
    return { hour, minute }
  }

  return null
}

function pad2(n: number): string {
  return String(n).padStart(2, "0")
}

function formatLocalStamp(year: number, month: number, day: number, hour: number, minute: number): string {
  return `${year}${pad2(month)}${pad2(day)}T${pad2(hour)}${pad2(minute)}00`
}

function formatUtcStamp(date: Date): string {
  return (
    `${date.getUTCFullYear()}${pad2(date.getUTCMonth() + 1)}${pad2(date.getUTCDate())}` +
    `T${pad2(date.getUTCHours())}${pad2(date.getUTCMinutes())}${pad2(date.getUTCSeconds())}Z`
  )
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;")
}

function nextOccurrenceYmd(targetJsDay: number, now: Date): { year: number; month: number; day: number } {
  // Anchor date math to WAT (UTC+1, no DST) so Nigerian learners get exact local weekdays.
  const watNow = new Date(now.getTime() + 60 * 60 * 1000)
  const currentJsDay = watNow.getUTCDay()
  const deltaDays = (targetJsDay - currentJsDay + 7) % 7
  const first = new Date(
    Date.UTC(watNow.getUTCFullYear(), watNow.getUTCMonth(), watNow.getUTCDate() + deltaDays),
  )
  return {
    year: first.getUTCFullYear(),
    month: first.getUTCMonth() + 1,
    day: first.getUTCDate(),
  }
}

function parseUntilUtc(examDate: string | null | undefined): string | null {
  if (!examDate) return null
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(examDate.trim())
  if (!match) return null
  return `${match[1]}${match[2]}${match[3]}T225959Z`
}

function computeEndTime(
  ymd: { year: number; month: number; day: number },
  start: { hour: number; minute: number },
  durationHours: number,
): { year: number; month: number; day: number; hour: number; minute: number } {
  const safeHours = Number.isFinite(durationHours) && durationHours > 0 ? Math.min(durationHours, 8) : 1
  const totalMinutes = Math.round(safeHours * 60)
  const endDate = new Date(
    Date.UTC(ymd.year, ymd.month - 1, ymd.day, start.hour, start.minute + totalMinutes),
  )
  return {
    year: endDate.getUTCFullYear(),
    month: endDate.getUTCMonth() + 1,
    day: endDate.getUTCDate(),
    hour: endDate.getUTCHours(),
    minute: endDate.getUTCMinutes(),
  }
}

/**
 * Builds a complete RFC 5545 `.ics` file containing all weekly study sessions.
 * Compatible with Apple Calendar (iOS/macOS), Google Calendar import, and Outlook.
 */
export function buildTimetableIcs(
  slots: readonly TimetableCalendarSlot[],
  options: CalendarExportOptions = {},
): string {
  const now = options.now ?? new Date()
  const tz = options.timeZone ?? WAT_TIMEZONE
  const dtStamp = formatUtcStamp(options.subscriptionModifiedAt ?? now)
  const untilUtc = parseUntilUtc(options.examDate)

  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//AeroLearn//Study Timetable//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:AeroLearn Study Timetable",
    `X-WR-TIMEZONE:${tz}`,
  ]

  const seen = new Map<string, number>()
  slots.forEach((slot, index) => {
    const dayMeta = DAY_INDEX[slot.day.trim().toLowerCase()]
    const parsedTime = parseSlotTime(slot.time)
    if (!dayMeta || !parsedTime) return

    const startYmd = nextOccurrenceYmd(dayMeta.jsDay, now)
    const end = computeEndTime(startYmd, parsedTime, slot.duration ?? 1)
    const dtStart = formatLocalStamp(startYmd.year, startYmd.month, startYmd.day, parsedTime.hour, parsedTime.minute)
    const dtEnd = formatLocalStamp(end.year, end.month, end.day, end.hour, end.minute)
    const rrule = `RRULE:FREQ=WEEKLY${options.subscriptionId ? "" : `;BYDAY=${dayMeta.byDay}`}${untilUtc ? `;UNTIL=${untilUtc}` : ""}`
    const slug = slot.subject.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "study"

    const key = slug
    const occurrence = seen.get(key) ?? 0
    seen.set(key, occurrence + 1)
    const subscription = options.subscriptionId
    const uid = subscription
      ? `aerolearn-${subscription}-${key}-${occurrence}@aerolearn.name.ng`
      : `aerolearn-${slug}-${dayMeta.byDay.toLowerCase()}-${parsedTime.hour}${pad2(parsedTime.minute)}-${index}@aerolearn.name.ng`
    const asUtc = (stamp: string) => formatUtcStamp(new Date(
      Date.UTC(+stamp.slice(0, 4), +stamp.slice(4, 6) - 1, +stamp.slice(6, 8), +stamp.slice(9, 11) - 1, +stamp.slice(11, 13)),
    ))

    if (subscription && untilUtc && asUtc(dtStart) > untilUtc) return

    lines.push(
      "BEGIN:VEVENT",
      `UID:${uid}`,
      `DTSTAMP:${dtStamp}`,
      ...(subscription ? [`LAST-MODIFIED:${dtStamp}`] : []),
      subscription ? `DTSTART:${asUtc(dtStart)}` : `DTSTART;TZID=${tz}:${dtStart}`,
      subscription ? `DTEND:${asUtc(dtEnd)}` : `DTEND;TZID=${tz}:${dtEnd}`,
      rrule,
      `SUMMARY:${escapeIcsText(`Study ${slot.subject} (AeroLearn)`)}`,
      `DESCRIPTION:${escapeIcsText(`Scheduled AeroLearn weekly study session for ${slot.subject}. Open https://aerolearn.name.ng/app to study and practice.`)}`,
      "BEGIN:VALARM",
      "TRIGGER:-PT15M",
      "ACTION:DISPLAY",
      `DESCRIPTION:${escapeIcsText(`Time to study ${slot.subject} on AeroLearn`)}`,
      "END:VALARM",
      "END:VEVENT",
    )
  })

  lines.push("END:VCALENDAR")
  return `${lines.join("\r\n")}\r\n`
}

/**
 * Builds a one-click Google Calendar template link for a recurring weekly session.
 */
export function buildGoogleCalendarSlotUrl(
  slot: TimetableCalendarSlot,
  options: CalendarExportOptions = {},
): string | null {
  const dayMeta = DAY_INDEX[slot.day.trim().toLowerCase()]
  const parsedTime = parseSlotTime(slot.time)
  if (!dayMeta || !parsedTime) return null

  const now = options.now ?? new Date()
  const tz = options.timeZone ?? WAT_TIMEZONE
  const startYmd = nextOccurrenceYmd(dayMeta.jsDay, now)
  const end = computeEndTime(startYmd, parsedTime, slot.duration ?? 1)
  const dtStart = formatLocalStamp(startYmd.year, startYmd.month, startYmd.day, parsedTime.hour, parsedTime.minute)
  const dtEnd = formatLocalStamp(end.year, end.month, end.day, end.hour, end.minute)
  const untilUtc = parseUntilUtc(options.examDate)
  const recur = untilUtc
    ? `RRULE:FREQ=WEEKLY;BYDAY=${dayMeta.byDay};UNTIL=${untilUtc}`
    : `RRULE:FREQ=WEEKLY;BYDAY=${dayMeta.byDay}`

  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: `Study ${slot.subject} (AeroLearn)`,
    dates: `${dtStart}/${dtEnd}`,
    ctz: tz,
    recur,
    details: `Weekly AeroLearn study session for ${slot.subject}. Open https://aerolearn.name.ng/app to learn and practice.`,
  })

  return `https://calendar.google.com/calendar/render?${params.toString()}`
}
