import { createHash, randomBytes } from "node:crypto"
import { buildTimetableIcs, parseSlotTime } from "./timetable-calendar"

const weekdays = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
export const calendarHeaders = {
  "Cache-Control": "private, no-store, max-age=0",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
}
export const calendarEnabled = () => process.env.AEROLEARN_TIMETABLE_SUBSCRIPTIONS === "true"
export const mintCalendarKey = () => randomBytes(32).toString("base64url")
export const hashCalendarKey = (key: string) => /^[A-Za-z0-9_-]{43}$/.test(key)
  ? createHash("sha256").update(key).digest("hex")
  : null

/** Verify the browser origin against the client-visible host, not Next's internal URL host. */
export function verifiedCalendarOrigin(req: Request, onVercel = process.env.VERCEL === "1"): string | null {
  const origin = req.headers.get("origin")
  const host = req.headers.get("host")
  if (!origin || !host || !/^(?:[a-z0-9.-]+|\[[a-f0-9:.]+\])(?::[0-9]{1,5})?$/i.test(host)) return null
  try {
    // Vercel's public ingress is HTTPS. Do not allow x-forwarded-host overrides.
    // Ignore forwarded protocol on local or other non-Vercel servers.
    const forwarded = req.headers.get("x-forwarded-proto")
    if (onVercel && forwarded && forwarded !== "https") return null
    const protocol = onVercel ? "https:" : new URL(req.url).protocol
    if (protocol !== "http:" && protocol !== "https:") return null
    const expected = new URL(`${protocol}//${host}`).origin
    return origin === expected ? expected : null
  } catch {
    return null
  }
}

export function calendarProfileIcs(row: {
  calendar_id: string
  created_at: string
  updated_at: string
  timetable: unknown
  exam_date: string | null
}, allowedSubjects: readonly string[]) {
  const anchor = new Date(row.created_at)
  const updated = new Date(row.updated_at)
  if (!/^[a-f0-9-]{36}$/.test(row.calendar_id) || !Number.isFinite(anchor.getTime()) || !Number.isFinite(updated.getTime())) return null
  if (row.timetable != null && !Array.isArray(row.timetable)) return null
  const slots = (row.timetable ?? []).slice(0, 100).flatMap((slot: unknown) => {
    if (!slot || typeof slot !== "object") return []
    const { subject, day, time, duration } = slot as Record<string, unknown>
    if (typeof subject !== "string" || !allowedSubjects.includes(subject) ||
        typeof day !== "string" || !weekdays.includes(day.toLowerCase()) ||
        typeof time !== "string" || !parseSlotTime(time) ||
        typeof duration !== "number" || !Number.isFinite(duration) || duration < 0.25 || duration > 8) return []
    return [{ subject, day, time, duration }]
  })
  if (slots.length === 0 && Array.isArray(row.timetable) && row.timetable.length > 0) return null

  const sortTime = (time: string) => {
    const parts = parseSlotTime(time)!
    return parts.hour * 60 + parts.minute
  }
  slots.sort((a, b) => weekdays.indexOf(a.day.toLowerCase()) - weekdays.indexOf(b.day.toLowerCase()) ||
    sortTime(a.time) - sortTime(b.time) || a.subject.localeCompare(b.subject))
  return buildTimetableIcs(slots, {
    now: anchor,
    examDate: row.exam_date,
    subscriptionModifiedAt: updated,
    subscriptionId: row.calendar_id,
  })
}
