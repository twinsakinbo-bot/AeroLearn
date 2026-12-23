import assert from "node:assert/strict"
import { test } from "node:test"
import { calendarHeaders, calendarProfileIcs, hashCalendarKey, mintCalendarKey, verifiedCalendarOrigin } from "../lib/timetable-calendar-link"

const calendar_id = "12345678-abcd-4567-8901-123456789abc"
const saved = {
  calendar_id,
  created_at: "2026-12-21T08:00:00Z",
  updated_at: "2026-12-22T09:00:00Z",
  timetable: [{ subject: "Mathematics", day: "Monday", time: "3:00 PM", duration: 1 }],
  exam_date: "2027-03-15",
}
const subjects = ["Mathematics", "Physics"]

test("calendar capabilities are independent and only fingerprints are stored", () => {
  const key = mintCalendarKey()
  const newer = mintCalendarKey()
  assert.match(key, /^[A-Za-z0-9_-]{43}$/)
  assert.notEqual(key, newer)
  assert.match(hashCalendarKey(key)!, /^[a-f0-9]{64}$/)
  assert.notEqual(hashCalendarKey(key), hashCalendarKey(newer))
  assert.equal(hashCalendarKey("arbitrary-text"), null)
})

test("the feed reflects fresh data without resetting recurrence or exposing profile fields", () => {
  const raw = { ...saved, email: "learner@example.test", user_id: "fixture-user-id", name: "Fixture Name" }
  const first = calendarProfileIcs(raw, subjects)!
  const changed = calendarProfileIcs({
    ...raw, updated_at: "2027-01-03T09:00:00Z",
    timetable: [{ ...raw.timetable[0], time: "4:00 PM" }],
  }, subjects)!
  assert.match(first, /DTSTART:20261221T140000Z\r\n/)
  assert.match(changed, /DTSTART:20261221T150000Z\r\n/)
  assert.equal(first.match(/^UID:.+$/m)?.[0], changed.match(/^UID:.+$/m)?.[0])
  assert.match(changed, /Study Mathematics/)
  assert.match(changed, /RRULE:FREQ=WEEKLY;UNTIL=20270315T225959Z/)
  assert.doesNotMatch(changed, /learner@example.test|fixture-user-id|Fixture Name/)
})

test("empty schedules are valid but malformed schedules are distinct", () => {
  const empty = calendarProfileIcs({ ...saved, timetable: null }, subjects)
  assert.match(empty!, /^BEGIN:VCALENDAR/)
  assert.doesNotMatch(empty!, /BEGIN:VEVENT/)
  assert.doesNotMatch(calendarProfileIcs({ ...saved, exam_date: "2026-12-20" }, subjects)!, /BEGIN:VEVENT/)
  assert.equal(calendarProfileIcs({ ...saved, timetable: "unknown" }, subjects), null)
  assert.equal(calendarProfileIcs({ ...saved, timetable: [{ subject: "Fixture Name", day: "Monday", time: "3:00 PM", duration: 1 }] }, subjects), null)
  assert.match(calendarHeaders["Cache-Control"], /no-store/)
  assert.equal(calendarHeaders["Referrer-Policy"], "no-referrer")
})

test("the direct browser origin stays valid when Next rewrites the URL hostname to localhost", () => {
  const req = new Request("http://localhost:3583/api/timetable-calendar", {
    headers: { host: "127.0.0.1:3583", origin: "http://127.0.0.1:3583", "x-forwarded-proto": "https" },
  })
  assert.equal(verifiedCalendarOrigin(req, false), "http://127.0.0.1:3583")
})

test("Vercel uses the visible HTTPS host and rejects cross-origin or mismatched HTTPS port", () => {
  const request = (origin: string, protocol = "https") => new Request("http://localhost:3000/api/timetable-calendar", {
    headers: { host: "aerolearn.name.ng", origin, "x-forwarded-proto": protocol, "x-forwarded-host": "different.example" },
  })
  assert.equal(verifiedCalendarOrigin(request("https://aerolearn.name.ng"), true), "https://aerolearn.name.ng")
  assert.equal(verifiedCalendarOrigin(request("https://different.example"), true), null)
  assert.equal(verifiedCalendarOrigin(request("https://aerolearn.name.ng:8443"), true), null)
  assert.equal(verifiedCalendarOrigin(request("http://aerolearn.name.ng", "http"), true), null)
  assert.equal(verifiedCalendarOrigin(new Request("https://aerolearn.name.ng"), true), null)
})
