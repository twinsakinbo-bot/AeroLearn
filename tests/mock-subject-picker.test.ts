import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { runInNewContext } from "node:vm"
import ts from "typescript"

import {
  ALOC_CATALOG_SCENARIOS,
  AlocMetadataCache,
  fetchSimulatedAlocCatalog,
} from "../lib/aloc-catalog-adapter"
import { normalizeLearnerProfile } from "../lib/learner-profile"
import { BOARD_SPECS, MOCK_EXAM_BOARDS, mapSavedSubjectToAlocSlug } from "../lib/mock-subject-catalog"
import {
  PREVIEW_PERSONAS,
  defaultSelectedForBoard,
  evaluateSittingSelection,
  isMockPickerPreviewEnabled,
  matchSavedSubjectsForBoard,
  resolveMockEligibility,
  type SavedLearnerProfile,
} from "../lib/mock-subject-matcher"

test("subject mapping handles canonical ALOC slugs, aliases, ambiguous CRS / IRK, and unmapped subjects", () => {
  const expected: Record<string, string> = {
    "English Language": "english",
    "Use of English": "english",
    Mathematics: "mathematics",
    Maths: "mathematics",
    Biology: "biology",
    Chemistry: "chemistry",
    Physics: "physics",
    Economics: "economics",
    Commerce: "commerce",
    Accounting: "accounting",
    "Financial Accounting": "accounting",
    Government: "government",
    History: "history",
    Geography: "geography",
    "Literature-in-English": "literature",
    "Literature in English": "literature",
    CRS: "crk",
    CRK: "crk",
    IRS: "irk",
    IRK: "irk",
    "Civic Education": "civiceducation",
  }

  for (const [saved, slug] of Object.entries(expected)) {
    const result = mapSavedSubjectToAlocSlug(saved)
    assert.equal(result.kind, "mapped", `Expected ${saved} to map`)
    if (result.kind === "mapped") assert.equal(result.slug, slug)
  }

  for (const ambiguous of ["CRS / IRK", "CRK/IRK", "crs / irs"]) {
    const result = mapSavedSubjectToAlocSlug(ambiguous)
    assert.equal(result.kind, "ambiguous", `Expected ${ambiguous} to be ambiguous`)
  }

  for (const unmapped of ["Further Mathematics", "Computer Science", "Agricultural Science", "Yoruba", "Igbo", "Hausa", "Basic Science"]) {
    assert.deepEqual(mapSavedSubjectToAlocSlug(unmapped), { kind: "unmapped" })
  }
})

test("JAMB jamb_utme_180 matches 60 English + 40x3 electives, 120 mins, without mutating saved subjects", () => {
  const saved = Object.freeze([
    "English Language",
    "Mathematics",
    "Physics",
    "Chemistry",
    "Further Mathematics",
    "Computer Science",
  ])
  const snapshotBefore = [...saved]
  const catalog = fetchSimulatedAlocCatalog({ scenario: "default", nowMs: Date.parse("2026-12-21T10:00:00Z") })
  assert.equal(catalog.ok, true)
  assert.equal(catalog.providerCreditsUsed, 0)

  const match = matchSavedSubjectsForBoard({ board: "JAMB", savedSubjects: saved, catalog })
  assert.deepEqual([...saved], snapshotBefore)
  assert.equal(match.presetId, "jamb_utme_180")
  assert.equal(match.savedChoicesMutated, false)
  assert.equal(match.mockAttemptsConsumed, 0)
  assert.equal(match.providerCreditsUsed, 0)
  assert.deepEqual(match.counts, { totalSaved: 6, available: 4, unavailable: 2, unverified: 0 })

  const selected = defaultSelectedForBoard(match)
  assert.deepEqual(selected, ["English Language", "Mathematics", "Physics", "Chemistry"])

  const sitting = evaluateSittingSelection({ match, selectedSavedNames: selected })
  assert.equal(sitting.ready, true)
  if (!sitting.ready) return
  assert.equal(sitting.presetId, "jamb_utme_180")
  assert.equal(sitting.totalQuestions, 180)
  assert.equal(sitting.durationMinutes, 120)
  assert.deepEqual(
    sitting.sections.map((section) => ({ slug: section.alocSlug, count: section.count })),
    [
      { slug: "english", count: 60 },
      { slug: "mathematics", count: 40 },
      { slug: "physics", count: 40 },
      { slug: "chemistry", count: 40 },
    ],
  )
  assert.equal(sitting.mockAttemptsConsumed, 0)
})

test("JAMB shortfall and missing English never substitute or inject subjects", () => {
  const catalog = fetchSimulatedAlocCatalog({ scenario: "default" })

  const commercialSaved = Object.freeze([
    "English Language",
    "Economics",
    "Commerce",
    "Accounting",
    "CRS / IRK",
  ])
  const commercialMatch = matchSavedSubjectsForBoard({ board: "JAMB", savedSubjects: commercialSaved, catalog })
  assert.equal(commercialMatch.counts.available, 3)
  assert.equal(commercialMatch.counts.unavailable, 2)
  assert.equal(commercialMatch.items.find((i) => i.savedName === "Accounting")?.unavailableReason, "insufficient_inventory")
  assert.equal(commercialMatch.items.find((i) => i.savedName === "CRS / IRK")?.unavailableReason, "ambiguous_subject")

  const commercialSitting = evaluateSittingSelection({
    match: commercialMatch,
    selectedSavedNames: defaultSelectedForBoard(commercialMatch),
  })
  assert.equal(commercialSitting.ready, false)
  assert.equal(commercialSitting.mockAttemptsConsumed, 0)
  assert.match(commercialSitting.blockingReason ?? "", /won't swap/i)

  const noEnglishSaved = Object.freeze(["Mathematics", "Physics", "Chemistry"])
  const noEnglishMatch = matchSavedSubjectsForBoard({ board: "JAMB", savedSubjects: noEnglishSaved, catalog })
  assert.equal(noEnglishMatch.hasSavedCompulsoryEnglish, false)
  const noEnglishSitting = evaluateSittingSelection({
    match: noEnglishMatch,
    selectedSavedNames: defaultSelectedForBoard(noEnglishMatch),
  })
  assert.equal(noEnglishSitting.ready, false)
  assert.match(noEnglishSitting.blockingReason ?? "", /won't add it without asking/i)
})

test("WAEC waec_standard_50 flags 41-item Mathematics as unavailable and supports single-paper selection", () => {
  const saved = Object.freeze(["English Language", "Mathematics", "Biology", "Civic Education", "Agricultural Science"])
  const catalog = fetchSimulatedAlocCatalog({ scenario: "default" })
  const match = matchSavedSubjectsForBoard({ board: "WAEC", savedSubjects: saved, catalog })

  assert.equal(match.presetId, "waec_standard_50")
  const maths = match.items.find((item) => item.savedName === "Mathematics")
  assert.equal(maths?.status, "unavailable")
  assert.equal(maths?.unavailableReason, "insufficient_inventory")
  assert.equal(maths?.questionCount, 41)
  assert.equal(maths?.requiredQuestions, 50)
  assert.equal(maths?.selectableForMock, false)

  const agri = match.items.find((item) => item.savedName === "Agricultural Science")
  assert.equal(agri?.unavailableReason, "unmapped_subject")

  const selected = defaultSelectedForBoard(match)
  assert.deepEqual(selected, ["English Language"])
  const sitting = evaluateSittingSelection({ match, selectedSavedNames: selected })
  assert.equal(sitting.ready, true)
  if (!sitting.ready) return
  assert.equal(sitting.presetId, "waec_standard_50")
  assert.equal(sitting.totalQuestions, 50)
  assert.equal(sitting.durationMinutes, 60)
  assert.equal(sitting.objectiveOnly, true)

  const allVerifiedCatalog = fetchSimulatedAlocCatalog({ scenario: "all_verified" })
  const allVerifiedMatch = matchSavedSubjectsForBoard({ board: "WAEC", savedSubjects: saved, catalog: allVerifiedCatalog })
  assert.equal(allVerifiedMatch.items.find((item) => item.savedName === "Mathematics")?.status, "available")
})

test("NECO keeps bank metadata internally while showing plain unavailable copy without a verified preset", () => {
  const saved = Object.freeze(["Civic Education", "Commerce", "Government", "English Language"])
  const catalog = fetchSimulatedAlocCatalog({ scenario: "all_verified" })
  const match = matchSavedSubjectsForBoard({ board: "NECO", savedSubjects: saved, catalog })

  assert.equal(match.presetId, null)
  assert.equal(match.counts.available, 0)
  assert.equal(match.counts.unavailable, 4)
  assert.equal(match.items[0].questionCount, 72)
  assert.equal(match.items[0].unavailableReason, "no_board_preset")
  assert.match(match.items[0].detail, /working to add/i)
  assert.equal(evaluateSittingSelection({ match, selectedSavedNames: ["Civic Education"] }).ready, false)
})

test("student-facing copy never mentions provider name or internal technical identifiers", () => {
  const forbidden = /\b(aloc|jamb_utme_180|waec_standard_50|slug|503|429)\b/i
  const sampleSubjects = Object.freeze([
    "English Language",
    "Mathematics",
    "Physics",
    "Chemistry",
    "Accounting",
    "CRS / IRK",
    "Agricultural Science",
    "Civic Education",
  ])

  for (const board of MOCK_EXAM_BOARDS) {
    assert.doesNotMatch(BOARD_SPECS[board].formatSummary, forbidden, `formatSummary leaked for ${board}`)
    for (const scenario of ALOC_CATALOG_SCENARIOS) {
      const catalog = fetchSimulatedAlocCatalog({ scenario })
      if (!catalog.ok) {
        assert.doesNotMatch(catalog.message, forbidden, `catalog error leaked for ${scenario}`)
      }
      const match = matchSavedSubjectsForBoard({ board, savedSubjects: sampleSubjects, catalog })
      if (match.catalogError) {
        assert.doesNotMatch(match.catalogError, forbidden, `catalogError leaked for ${board}/${scenario}`)
      }
      for (const item of match.items) {
        assert.doesNotMatch(item.statusLabel, forbidden, `statusLabel leaked for ${item.savedName}`)
        assert.doesNotMatch(item.detail, forbidden, `detail leaked for ${board}/${scenario}/${item.savedName}`)
      }
      const sitting = evaluateSittingSelection({
        match,
        selectedSavedNames: defaultSelectedForBoard(match),
      })
      if (sitting.blockingReason) {
        assert.doesNotMatch(sitting.blockingReason, forbidden, `blockingReason leaked for ${board}/${scenario}`)
      }
    }
  }

  for (const persona of PREVIEW_PERSONAS) {
    assert.doesNotMatch(persona.label, forbidden, `persona label leaked for ${persona.id}`)
    assert.doesNotMatch(persona.summary, forbidden, `persona summary leaked for ${persona.id}`)
  }
})

test("lookup failures mark all saved subjects couldn't check and retry recovers cleanly", () => {
  const saved = Object.freeze(["English Language", "Mathematics", "Physics"])
  for (const scenario of ["lookup_timeout", "lookup_server_error", "lookup_rate_limited"] as const) {
    const failedCatalog = fetchSimulatedAlocCatalog({ scenario })
    assert.equal(failedCatalog.ok, false)
    assert.equal(failedCatalog.providerCreditsUsed, 0)

    const failedMatch = matchSavedSubjectsForBoard({ board: "JAMB", savedSubjects: saved, catalog: failedCatalog })
    assert.equal(failedMatch.catalogState, "lookup_failed")
    assert.equal(failedMatch.counts.unverified, 3)
    assert.equal(failedMatch.counts.available, 0)
    assert.equal(failedMatch.counts.unavailable, 0)
    assert.equal(failedMatch.mockAttemptsConsumed, 0)
    assert.equal(failedMatch.savedChoicesMutated, false)
    assert.ok(failedMatch.items.every((item) => item.statusLabel === "Couldn't check" && !item.selectableForMock))
    assert.equal(evaluateSittingSelection({ match: failedMatch, selectedSavedNames: saved }).ready, false)
  }

  const recoveredCatalog = fetchSimulatedAlocCatalog({ scenario: "default" })
  const recoveredMatch = matchSavedSubjectsForBoard({ board: "JAMB", savedSubjects: saved, catalog: recoveredCatalog })
  assert.equal(recoveredMatch.catalogState, "checked")
  assert.equal(recoveredMatch.counts.available, 3)
  assert.equal(recoveredMatch.counts.unverified, 0)
  assert.equal(recoveredMatch.mockAttemptsConsumed, 0)
})

test("AlocMetadataCache enforces TTL and strips non-metadata fields", () => {
  const cache = new AlocMetadataCache(300)
  const start = Date.parse("2026-12-21T10:00:00Z")
  const dirtyEntry = {
    examType: "jamb" as const,
    subjectSlug: "mathematics",
    questionCount: 180,
    yearsAvailable: [2023, 2024],
    updatedAt: "2026-12-21T09:00:00Z",
    questionText: "MUST NOT BE CACHED",
    correctAnswer: "A",
    userId: "student-123",
  }

  cache.set("default", [dirtyEntry], start)
  const hit = cache.get("default", start + 100_000)
  assert.ok(hit)
  assert.deepEqual(Object.keys(hit!.entries[0]).sort(), ["examType", "questionCount", "subjectSlug", "updatedAt", "yearsAvailable"])
  assert.doesNotMatch(JSON.stringify(hit), /MUST NOT BE CACHED|student-123|correctAnswer/)

  assert.equal(cache.get("default", start + 300_000), null)

  const firstFetch = fetchSimulatedAlocCatalog({ scenario: "default", cache, nowMs: start })
  const secondFetch = fetchSimulatedAlocCatalog({ scenario: "default", cache, nowMs: start + 5000 })
  const bypassedFetch = fetchSimulatedAlocCatalog({ scenario: "default", cache, nowMs: start + 6000, bypassCache: true })
  assert.equal(firstFetch.ok && firstFetch.fromCache, false)
  assert.equal(secondFetch.ok && secondFetch.fromCache, true)
  assert.equal(bypassedFetch.ok && bypassedFetch.fromCache, false)
})

test("resolveMockEligibility protects junior classes and isolates selected boards", () => {
  for (const level of ["JSS 1", "JSS 2", "SS 1", "SS 2"]) {
    const result = resolveMockEligibility({
      learningMode: "school",
      classLevel: level,
      examType: null,
      subjects: ["Mathematics"],
    })
    assert.equal(result.eligible, false)
    assert.equal(result.eligibleBoards.length, 0)
  }

  const jss3 = resolveMockEligibility({
    learningMode: "school",
    classLevel: "JSS 3",
    examType: null,
    subjects: ["Basic Science"],
  })
  assert.equal(jss3.eligible, false)
  if (!jss3.eligible) assert.equal(jss3.reason, "jss3_bece_pending")

  const ss3 = resolveMockEligibility({
    learningMode: "school",
    classLevel: "SS 3",
    examType: null,
    subjects: ["Mathematics"],
  })
  assert.equal(ss3.eligible, true)
  assert.deepEqual(ss3.eligibleBoards, ["WAEC", "NECO"])

  const waecOnly = resolveMockEligibility({
    learningMode: "exam",
    classLevel: null,
    examType: "WAEC",
    subjects: ["Biology"],
  })
  assert.equal(waecOnly.eligible, true)
  assert.deepEqual(waecOnly.eligibleBoards, ["WAEC"])

  const jambOnly = resolveMockEligibility({
    learningMode: "exam",
    classLevel: null,
    examType: "JAMB",
    subjects: ["English Language"],
  })
  assert.equal(jambOnly.eligible, true)
  assert.deepEqual(jambOnly.eligibleBoards, ["JAMB"])

  const necoOnly = resolveMockEligibility({
    learningMode: "exam",
    classLevel: null,
    examType: "NECO",
    subjects: ["Government"],
  })
  assert.equal(necoOnly.eligible, true)
  assert.deepEqual(necoOnly.eligibleBoards, ["NECO"])
})

test("isMockPickerPreviewEnabled always disables preview in Vercel production", () => {
  assert.equal(
    isMockPickerPreviewEnabled({ NODE_ENV: "production", VERCEL_ENV: "production", AEROLEARN_MOCK_PICKER_PREVIEW: "1" } as unknown as NodeJS.ProcessEnv),
    false,
  )
  assert.equal(
    isMockPickerPreviewEnabled({ NODE_ENV: "production", VERCEL_ENV: "preview" } as unknown as NodeJS.ProcessEnv),
    true,
  )
  assert.equal(
    isMockPickerPreviewEnabled({ NODE_ENV: "development" } as unknown as NodeJS.ProcessEnv),
    true,
  )
  assert.equal(
    isMockPickerPreviewEnabled({ NODE_ENV: "production" } as unknown as NodeJS.ProcessEnv),
    false,
  )
  assert.equal(
    isMockPickerPreviewEnabled({ NODE_ENV: "production", AEROLEARN_MOCK_PICKER_PREVIEW: "1" } as unknown as NodeJS.ProcessEnv),
    true,
  )
})

test("POST /api/mock-exams/availability enforces auth, sends no-store, and performs zero DB writes", async () => {
  const source = readFileSync(new URL("../app/api/mock-exams/availability/route.ts", import.meta.url), "utf8")
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText

  const frozenProfile: SavedLearnerProfile = Object.freeze({
    learningMode: "exam",
    classLevel: null,
    examType: "JAMB",
    subjects: Object.freeze(["English Language", "Mathematics", "Physics", "Chemistry", "Further Mathematics"]),
  })

  const writeCalls: string[] = []
  const route = {} as { POST: (request: Request) => Promise<Response> }
  const catalogAdapter = { fetchSimulatedAlocCatalog }
  const matcher = {
    isMockExamBoard: (value: unknown) => value === "JAMB" || value === "WAEC" || value === "NECO",
    matchSavedSubjectsForBoard,
    resolveMockEligibility,
    savedSubjectsForBoard: (profile: SavedLearnerProfile) => profile.subjects,
  }

  const fakeNextResponse = {
    json: (body: unknown, init?: { status?: number; headers?: Record<string, string> }) =>
      Response.json(body, init),
  }

  runInNewContext(compiled, {
    exports: route,
    Response,
    require(specifier: string) {
      if (specifier === "next/server") return { NextResponse: fakeNextResponse, NextRequest: Request }
      if (specifier === "@/lib/api-auth") {
        return {
          requireUser: async (request: Request) => {
            if (request.headers.get("authorization") === "Bearer valid-synthetic") {
              return { ok: true, uid: "synthetic-student-1" }
            }
            return { ok: false, response: Response.json({ error: "Sign in to continue." }, { status: 401 }) }
          },
        }
      }
      if (specifier === "@/lib/db-admin") {
        return {
          getAdminDb: () => ({
            collection: (name: string) => {
              assert.equal(name, "users")
              return {
                doc: () => ({
                  get: async () => ({ exists: true, data: () => frozenProfile }),
                  set: async () => { writeCalls.push("set"); throw new Error("write forbidden") },
                  update: async () => { writeCalls.push("update"); throw new Error("write forbidden") },
                  delete: async () => { writeCalls.push("delete"); throw new Error("write forbidden") },
                }),
              }
            },
          }),
        }
      }
      if (specifier === "@/lib/aloc-catalog-adapter") return catalogAdapter
      if (specifier === "@/lib/learner-profile") return { normalizeLearnerProfile }
      if (specifier === "@/lib/live-question-bank") return { buildLiveBankCatalogResult: () => ({ ok: true, source: "live_bank", entries: [] }) }
      if (specifier === "@/lib/supabase/admin") return { isSupabaseAdminConfigured: () => false }
      if (specifier === "@/lib/supabase/mock-sitting-repo") return { fetchPracticeQuestionRowsForBoard: async () => [] }
      if (specifier === "@/lib/mock-subject-matcher") return matcher
      throw new Error(`Unexpected import: ${specifier}`)
    },
  })

  const unauth = await route.POST(new Request("http://127.0.0.1/api/mock-exams/availability", { method: "POST", body: "{}" }))
  assert.equal(unauth.status, 401)
  assert.deepEqual(writeCalls, [])

  const ok = await route.POST(
    new Request("http://127.0.0.1/api/mock-exams/availability", {
      method: "POST",
      headers: { authorization: "Bearer valid-synthetic", "content-type": "application/json" },
      body: JSON.stringify({ board: "JAMB" }),
    }),
  )
  assert.equal(ok.status, 200)
  assert.equal(ok.headers.get("cache-control"), "private, no-store, max-age=0")
  const payload = await ok.json() as {
    activeBoard: string
    mockAttemptsConsumed: number
    providerCreditsUsed: number
    savedChoicesMutated: boolean
    match: { counts: { available: number; unavailable: number; unverified: number } }
  }
  assert.equal(payload.activeBoard, "JAMB")
  assert.equal(payload.mockAttemptsConsumed, 0)
  assert.equal(payload.providerCreditsUsed, 0)
  assert.equal(payload.savedChoicesMutated, false)
  assert.deepEqual(payload.match.counts, { totalSaved: 5, available: 4, unavailable: 1, unverified: 0 })
  assert.deepEqual(writeCalls, [])
})
