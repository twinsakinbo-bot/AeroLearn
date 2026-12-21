import assert from "node:assert/strict"
import test from "node:test"
import { describeAlocAutomation } from "../lib/automation-status"

test("labels saved result with its timestamp instead of assuming a fresh run", () => {
  assert.equal(describeAlocAutomation({
    status: "done", at: "2026-12-18T23:04:00+01:00",
    examType: "utme", subject: "mathematics", year: 2024, imported: 7, removedByReview: 2,
  }), "Last saved attempt (2026-12-18T22:04:00.000Z) for utme mathematics 2024: completed; 7 imported, 2 removed by review.")
})

test("failed result omits raw diagnostic and does not claim invalid values", () => {
  assert.equal(describeAlocAutomation({
    status: "failed", at: "invalid", error: "private diagnostic", imported: -2,
  }), "Last saved attempt (time unavailable): failed; 0 imported, 0 removed by review.")
})

test("no saved result does not infer job state", () => {
  assert.equal(describeAlocAutomation({}), "No saved ALOC refresh result.")
})
