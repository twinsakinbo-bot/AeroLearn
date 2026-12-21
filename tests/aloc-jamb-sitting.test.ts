import assert from "node:assert/strict"
import { test } from "node:test"
import { admitAlocJambSitting, ALOC_JAMB_PRESET } from "../lib/aloc-jamb-sitting"

const nowMs = Date.parse("2026-12-21T09:00:00Z")
function sitting() {
  const electives = ["mathematics", "physics", "chemistry"]
  const rows = ["english", ...electives].flatMap((subject, index) =>
    Array.from({ length: index === 0 ? 60 : 40 }, (_, n) => ({
      id: `fixture-${subject}-${n}`,
      text: `Invented fixture for ${subject} ${n + 1}`,
      examType: "jamb",
      subject, year: 2026,
      options: { a: "Option A", b: "Option B", c: "Option C", d: "Option D" } as Record<string, string>,
      provenance: { contentSource: "historical", reviewStatus: "approved" },
      hasPassage: false,
      category: null as string | null,
      section: null as string | null,
    })),
  )
  // These strings are test protocol labels; no question is real provider content.
  const session = { data: {
    preset: ALOC_JAMB_PRESET, sessionId: "invented-session", totalQuestions: 180,
    expiresAt: "2026-12-21T11:30:00Z",
  } }
  const input = { electives, session, questions: { data: rows }, nowMs }
  return { input, rows, session: session.data }
}

test("admits the full 60+40×3 JAMB shape, uses 120 minutes and emits no licensed content", () => {
  const { input } = sitting()
  const expected = [60, 40, 40, 40]
  const actual = admitAlocJambSitting(input)
  assert.equal(actual.ok, true)
  if (!actual.ok) return
  assert.equal(actual.assessmentSeconds, 7200)
  assert.deepEqual(actual.sections.map(section => section.count), expected)
  assert.deepEqual(actual.sections.map(section => section.startIndex), [0, 60, 100, 140])
  assert.deepEqual(actual.sections.map(section => section.endIndexExclusive), [60, 100, 140, 180])
  assert.doesNotMatch(JSON.stringify(actual), /invented-session|Option A|Invented fixture/)
})

test("incomplete provider inventory rejects the whole sitting", () => {
  const { input, rows } = sitting()
  rows.pop()
  assert.deepEqual(admitAlocJambSitting(input), { ok: false, reason: "bad-total" })
})

test("expired or almost expired provider sessions cannot start a full exam", () => {
  const { input, session } = sitting()
  for (const expiresAt of ["2026-12-21T08:59:00Z", "2026-12-21T10:59:59Z"]) {
    session.expiresAt = expiresAt
    assert.deepEqual(admitAlocJambSitting(input), { ok: false, reason: "insufficient-session-time" })
  }
  session.expiresAt = "2026-12-21T11:00:00Z"
  assert.equal(admitAlocJambSitting(input).ok, true)
})

test("requires a proper JAMB preset envelope and reported count", () => {
  const { input, session } = sitting()
  session.preset = "jamb_standard_40"
  assert.deepEqual(admitAlocJambSitting(input), { ok: false, reason: "bad-session" })
  session.preset = ALOC_JAMB_PRESET
  session.totalQuestions = 179
  assert.deepEqual(admitAlocJambSitting(input), { ok: false, reason: "bad-total" })
})

test("cross-board data, another elective or a misordered section never substitute", () => {
  const { input, rows } = sitting()
  rows[0].examType = "waec"
  assert.deepEqual(admitAlocJambSitting(input), { ok: false, reason: "bad-question" })
  rows[0].examType = "jamb"
  ;[rows[59], rows[60]] = [rows[60], rows[59]]
  assert.deepEqual(admitAlocJambSitting(input), { ok: false, reason: "wrong-subject-section" })
})

test("three unique canonical elective slugs are required", () => {
  const { input } = sitting()
  for (const electives of [["maths", "physics"], ["maths", "maths", "physics"], ["english", "physics", "chemistry"]]) {
    assert.deepEqual(admitAlocJambSitting({ ...input, electives }), { ok: false, reason: "bad-subject-selection" })
  }
})

test("unapproved, synthetic or duplicate rows are not silently retained", () => {
  const { input, rows } = sitting()
  rows[71].provenance.contentSource = "synthetic"
  assert.deepEqual(admitAlocJambSitting(input), { ok: false, reason: "unverified-provenance" })
  rows[71].provenance.contentSource = "historical"
  rows[71].id = rows[70].id
  assert.deepEqual(admitAlocJambSitting(input), { ok: false, reason: "duplicate-question" })
})

test("does not discard additional options or accept unsupported embedded media", () => {
  const { input, rows } = sitting()
  rows[70].options.e = "Option E"
  assert.deepEqual(admitAlocJambSitting(input), { ok: false, reason: "unsupported-options" })
  delete rows[70].options.e
  rows[71].text = "<p>Read the diagram <img></p>"
  assert.deepEqual(admitAlocJambSitting(input), { ok: false, reason: "unsupported-media" })
})

test("preserves consecutive passage groups and rejects missing, divergent or broken groups", () => {
  const { input, rows } = sitting()
  Object.assign(rows[2], { hasPassage: true, category: "passage-a", section: "Invented reading paragraph." })
  Object.assign(rows[3], { hasPassage: true, category: "passage-a", section: null })
  assert.deepEqual(admitAlocJambSitting(input), { ok: false, reason: "incomplete-passage" })
  rows[3].section = "Invented reading paragraph."
  assert.equal(admitAlocJambSitting(input).ok, true)
  rows[3].section = "Different paragraph in the same group."
  assert.deepEqual(admitAlocJambSitting(input), { ok: false, reason: "incomplete-passage" })
  Object.assign(rows[3], { hasPassage: false, category: null, section: null })
  Object.assign(rows[4], { hasPassage: true, category: "passage-a", section: "Invented reading paragraph." })
  assert.deepEqual(admitAlocJambSitting(input), { ok: false, reason: "incomplete-passage" })
})
