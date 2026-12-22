import { describe, it } from "node:test"
import assert from "node:assert/strict"

import {
  buildGoogleCalendarSlotUrl,
  buildTimetableIcs,
  parseSlotTime,
} from "../lib/timetable-calendar"

describe("timetable calendar export (Apple & Google Calendar)", () => {
  const fixedNow = new Date("2026-12-22T12:00:00Z") // Tuesday 13:00 WAT

  it("parses 12-hour and 24-hour slot labels accurately", () => {
    assert.deepEqual(parseSlotTime("4:00 PM"), { hour: 16, minute: 0 })
    assert.deepEqual(parseSlotTime("9:30 AM"), { hour: 9, minute: 30 })
    assert.deepEqual(parseSlotTime("12:00 PM"), { hour: 12, minute: 0 })
    assert.deepEqual(parseSlotTime("12:00 AM"), { hour: 0, minute: 0 })
    assert.deepEqual(parseSlotTime("18:15"), { hour: 18, minute: 15 })
    assert.equal(parseSlotTime("invalid"), null)
  })

  it("builds a valid RFC 5545 .ics file with Africa/Lagos timezone, weekly RRULE, and 15-min reminder", () => {
    const ics = buildTimetableIcs(
      [
        { subject: "Mathematics", day: "Wednesday", time: "4:00 PM", duration: 1 },
        { subject: "English Language", day: "Monday", time: "5:30 PM", duration: 2 },
      ],
      { now: fixedNow, examDate: "2027-05-15" },
    )

    assert.ok(ics.startsWith("BEGIN:VCALENDAR\r\n"))
    assert.ok(ics.endsWith("END:VCALENDAR\r\n"))
    assert.ok(ics.includes("X-WR-TIMEZONE:Africa/Lagos"))
    assert.ok(ics.includes("DTSTART;TZID=Africa/Lagos:20261223T160000"))
    assert.ok(ics.includes("DTEND;TZID=Africa/Lagos:20261223T170000"))
    assert.ok(ics.includes("RRULE:FREQ=WEEKLY;BYDAY=WE;UNTIL=20270515T225959Z"))
    assert.ok(ics.includes("SUMMARY:Study Mathematics (AeroLearn)"))
    assert.ok(ics.includes("TRIGGER:-PT15M"))
    // Monday after Tuesday Dec 22 is Dec 28
    assert.ok(ics.includes("DTSTART;TZID=Africa/Lagos:20261228T173000"))
    assert.ok(ics.includes("DTEND;TZID=Africa/Lagos:20261228T193000"))
    assert.ok(ics.includes("RRULE:FREQ=WEEKLY;BYDAY=MO;UNTIL=20270515T225959Z"))
  })

  it("builds a recurring Google Calendar link for individual study sessions", () => {
    const url = buildGoogleCalendarSlotUrl(
      { subject: "Physics", day: "Thursday", time: "6:00 PM", duration: 1 },
      { now: fixedNow },
    )
    assert.ok(url)
    const parsed = new URL(url!)
    assert.equal(parsed.origin, "https://calendar.google.com")
    assert.equal(parsed.searchParams.get("action"), "TEMPLATE")
    assert.equal(parsed.searchParams.get("text"), "Study Physics (AeroLearn)")
    assert.equal(parsed.searchParams.get("dates"), "20261224T180000/20261224T190000")
    assert.equal(parsed.searchParams.get("ctz"), "Africa/Lagos")
    assert.equal(parsed.searchParams.get("recur"), "RRULE:FREQ=WEEKLY;BYDAY=TH")
  })
})
