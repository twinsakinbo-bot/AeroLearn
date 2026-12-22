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
  "Up to 2 per week",
  "Up to 2 timed mocks per week",
  "up to 2 timed mocks per week",
  "2 timed mocks each week",
  "2 / week",
  "thousands more!",
]

describe("public marketing copy honesty", () => {
  it("contains no unsupported volume, fake user counts, or unshipped 2-mock claims", () => {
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

  it("keeps pricing aligned to 1 per week and ₦2,500", () => {
    const pricing = readFileSync(resolve(ROOT, "app/pricing/page.tsx"), "utf8")
    assert.ok(pricing.includes('free: "1 per week"'), "pricing page should state 1 per week until 2/week is live")
    assert.ok(pricing.includes("₦2,500"), "pricing page should preserve ₦2,500 Pro price")
    assert.ok(pricing.includes("Your chosen subjects"), "pricing page should align free subject row")
  })

  it("keeps the removed calculator route deleted", () => {
    assert.equal(
      existsSync(resolve(ROOT, "app/app/calculator")),
      false,
      "app/app/calculator must remain removed",
    )
  })
})
