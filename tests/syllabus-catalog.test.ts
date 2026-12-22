import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  getCurriculumDocument,
  listCurriculumSubjects,
  researchCurriculum,
} from "../lib/curriculum-research"
import { getStructuredSyllabusPlan, listStructuredSyllabusSubjects } from "../lib/syllabus-catalog"

describe("NERDC JSS 3, SS 1-3, JAMB UTME, and WAEC WASSCE syllabus tracks", () => {
  it("exposes full subject coverage for JSS 3, SS 3, JAMB, and WAEC without network calls", async () => {
    for (const track of ["JSS 3", "SS 3", "JAMB", "WAEC"] as const) {
      const subjects = await listCurriculumSubjects(track)
      assert.ok(subjects.length >= 10, `${track} should have at least 10 subjects`)
      assert.ok(subjects.includes("Mathematics"), `${track} should include Mathematics`)
      assert.ok(subjects.includes("English Language"), `${track} should include English Language`)
    }
  })

  it("provides official JAMB and WAEC syllabus plans and searchable excerpts", async () => {
    const jambPhysics = getStructuredSyllabusPlan("Physics", "JAMB")
    assert.ok(jambPhysics)
    assert.match(jambPhysics.sourceTitle, /JAMB UTME/i)
    assert.ok(jambPhysics.topics.length >= 5)

    const waecChem = getStructuredSyllabusPlan("Chemistry", "WAEC")
    assert.ok(waecChem)
    assert.match(waecChem.sourceTitle, /WAEC WASSCE/i)
    assert.ok(waecChem.topics.length >= 4)

    const doc = await getCurriculumDocument("Physics", "JAMB")
    assert.ok(doc)
    assert.equal(doc.structured, true)

    const sources = await researchCurriculum("Physics", "JAMB", jambPhysics.topics[0].title)
    assert.equal(sources.length, 1)
    assert.match(sources[0].excerpt, new RegExp(jambPhysics.topics[0].title.slice(0, 12), "i"))
  })

  it("covers missing SS 1 and SS 2 senior subjects as structured NERDC fallbacks", () => {
    const ss1 = listStructuredSyllabusSubjects("SS 1")
    const ss2 = listStructuredSyllabusSubjects("SS 2")
    assert.ok(ss1.includes("Chemistry") && ss1.includes("Biology") && ss1.includes("Economics"))
    assert.ok(ss2.includes("Physics") && ss2.includes("Chemistry") && ss2.includes("English Language"))
  })
})
