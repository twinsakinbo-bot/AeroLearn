import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { existsSync, readFileSync } from "node:fs"
import { resolve } from "node:path"

const ROOT = resolve(__dirname, "..")

const MARKETING_FILES = [
  "app/page.tsx",
  "app/pricing/page.tsx",
  "components/marketing/public-leaderboard.tsx",
  "components/marketing/enhanced-demo-quiz.tsx",
  "app/product/practice/page.tsx",
  "app/product/learning/page.tsx",
]

const BANNED_CLAIMS = [
  "2,847",
  "10,000+",
  "thousands of real past questions",
  "Join thousands of students",
  "Written by teachers",
  "Access to 2 subjects",
  'free: "1 per week"',
  "1 timed mock per week",
  "1 timed mock each week",
  "1 / week",
  "thousands more!",
]

describe("public marketing copy honesty", () => {
  it("contains no unsupported volume, fake user counts, or stale 2-subject/1-mock claims", () => {
    for (const relPath of MARKETING_FILES) {
      const content = readFileSync(resolve(ROOT, relPath), "utf8")
      for (const banned of BANNED_CLAIMS) {
        assert.equal(
          content.includes(banned),
          false,
          `${relPath} must not contain unsupported claim "${banned}"`,
        )
      }
    }
  })

  it("keeps pricing aligned to the enforced free-tier limits and ₦2,500", () => {
    const pricing = readFileSync(resolve(ROOT, "app/pricing/page.tsx"), "utf8")
    assert.ok(pricing.includes("2 a week"), "pricing page should state the 2 mocks a week limit")
    assert.ok(pricing.includes("₦2,500"), "pricing page should preserve ₦2,500 Pro price")
    assert.ok(pricing.includes("Up to 9"), "pricing page should state the real saved-subject cap")
    assert.ok(pricing.includes("2 AI sets a day"), "pricing page should state the real AI quota")
  })

  it("keeps the exit-intent popup free of fabricated user counts", () => {
    const popup = readFileSync(resolve(ROOT, "components/marketing/exit-intent-popup.tsx"), "utf8")
    assert.equal(popup.includes("2,847"), false, "popup must not invent a student count")
  })

  it("keeps the removed calculator route deleted", () => {
    assert.equal(
      existsSync(resolve(ROOT, "app/app/calculator")),
      false,
      "app/app/calculator must remain removed",
    )
  })
})
