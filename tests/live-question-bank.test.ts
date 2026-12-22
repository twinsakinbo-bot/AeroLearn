import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  assembleSittingQuestionsWithLiveBank,
  buildLiveBankCatalogResult,
  normalizeBankRowToMockQuestion,
  type RawBankQuestionRow,
} from "../lib/live-question-bank"

function makeBankRow(input: {
  id: string
  exam: string
  subject: string
  year: number
  question?: string
  answer?: string
}): RawBankQuestionRow {
  return {
    id: input.id,
    data: {
      exam: input.exam,
      subject: input.subject,
      year: input.year,
      topic: "Stoichiometry",
      question: input.question ?? `<p>Sample real bank question ${input.id}?</p>`,
      options: {
        A: "Option alpha",
        B: "Option beta",
        C: "Option gamma",
        D: "Option delta",
      },
      correctAnswer: input.answer ?? "B",
      explanation: "Because B follows directly from the law.",
    },
  }
}

describe("live Supabase question bank adapter", () => {
  it("normalizes clean ALOC rows and rejects unrendered diagrams or bad answer keys", () => {
    const clean = normalizeBankRowToMockQuestion({
      row: makeBankRow({
        id: "q-1",
        exam: "JAMB",
        subject: "Chemistry",
        year: 2023,
        question: "<p>Calculate the molar mass of H<sub>2</sub>O.</p>",
      }),
      expectedExamType: "jamb",
      maxYear: 2026,
    })
    assert.ok(clean)
    assert.equal(clean.subject, "chemistry")
    assert.equal(clean.year, 2023)
    assert.equal(clean.text, "Calculate the molar mass of H2O.")
    assert.equal(clean.correctOption, "b")
    assert.equal(clean.contentIdentity, "live_bank")

    const withDiagram = normalizeBankRowToMockQuestion({
      row: makeBankRow({
        id: "q-img",
        exam: "JAMB",
        subject: "Physics",
        year: 2024,
        question: 'Find the force from <img src="https://example.com/fig1.png" />.',
      }),
      expectedExamType: "jamb",
      maxYear: 2026,
    })
    assert.equal(withDiagram, null)

    const badAnswer = normalizeBankRowToMockQuestion({
      row: makeBankRow({
        id: "q-bad",
        exam: "JAMB",
        subject: "Mathematics",
        year: 2024,
        answer: "E",
      }),
      expectedExamType: "jamb",
      maxYear: 2026,
    })
    assert.equal(badAnswer, null)
  })

  it("builds live availability catalog with real counts and available years per subject", () => {
    const rows: RawBankQuestionRow[] = [
      makeBankRow({ id: "c1", exam: "JAMB", subject: "Chemistry", year: 2024 }),
      makeBankRow({ id: "c2", exam: "JAMB", subject: "Chemistry", year: 2022 }),
      makeBankRow({ id: "c3", exam: "JAMB", subject: "Chemistry", year: 2024 }),
      makeBankRow({ id: "m1", exam: "JAMB", subject: "Mathematics", year: 2023 }),
      makeBankRow({ id: "w1", exam: "WAEC", subject: "Chemistry", year: 2021 }),
    ]

    const catalog = buildLiveBankCatalogResult({
      rows,
      board: "JAMB",
      nowMs: Date.parse("2026-12-22T12:00:00Z"),
    })
    assert.equal(catalog.ok, true)
    assert.equal(catalog.source, "live_bank")
    const chem = catalog.entries.find((e) => e.subjectSlug === "chemistry")
    assert.ok(chem)
    assert.equal(chem.questionCount, 3)
    assert.deepEqual(chem.yearsAvailable, [2022, 2024])
  })

  it("assembles sitting prioritizing requested subject years from live bank before any fallback", () => {
    const liveRows = [
      ...Array.from({ length: 50 }, (_, i) =>
        normalizeBankRowToMockQuestion({
          row: makeBankRow({ id: `w23-${i}`, exam: "WAEC", subject: "Chemistry", year: 2023 }),
          expectedExamType: "waec",
          maxYear: 2026,
        })!,
      ),
      ...Array.from({ length: 50 }, (_, i) =>
        normalizeBankRowToMockQuestion({
          row: makeBankRow({ id: `w24-${i}`, exam: "WAEC", subject: "Chemistry", year: 2024 }),
          expectedExamType: "waec",
          maxYear: 2026,
        })!,
      ),
    ]

    const assembled = assembleSittingQuestionsWithLiveBank({
      board: "WAEC",
      waecSubject: "chemistry",
      mode: "full",
      sessionId: "live-waec-1",
      subjectYears: { chemistry: 2023 },
      liveQuestions: liveRows,
    })

    assert.equal(assembled.contentIdentity, "live_bank")
    assert.equal(assembled.liveQuestionCount, 50)
    assert.equal(assembled.questions.length, 50)
    assert.equal(assembled.questions.every((q) => q.year === 2023 && q.contentIdentity === "live_bank"), true)
  })
})
