import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { describe, it } from "node:test"

import { buildChristmasPromoEmail, CHRISTMAS_EMAIL_SUBJECT } from "../lib/christmas-email"

const ROOT = resolve(__dirname, "..")

describe("Christmas theme & Holiday Promo email campaign", () => {
  it("builds an escaped Christmas & Holiday Promo email without leaking the 50-student limit", () => {
    const { subject, html } = buildChristmasPromoEmail({
      name: "<script>alert(1)</script>Tunde",
      unsubscribeUrl: "https://www.aerolearn.name.ng/api/email/unsubscribe?token=abc",
    })

    assert.equal(subject, CHRISTMAS_EMAIL_SUBJECT)
    assert.match(subject, /Merry Christmas/i)
    assert.match(html, /Holiday Study Promo/i)
    assert.match(html, /₦2,000/)
    assert.match(html, /15 January 2027/)
    assert.match(html, /1-month free Pro trial/i)
    assert.match(html, /Unsubscribe from these emails/i)
    assert.equal(html.includes("<script>"), false, "Student names must be HTML-escaped")
    assert.equal(
      /\b50\s+(?:student|seat|spot|slot|user|people)/i.test(html),
      false,
      "Christmas email must never expose the internal 50-student cap",
    )
  })

  it("mounts ChristmasTheme in root layout while excluding mock exams and admin dashboards", () => {
    const layout = readFileSync(resolve(ROOT, "app/layout.tsx"), "utf8")
    const component = readFileSync(resolve(ROOT, "components/ui/christmas-theme.tsx"), "utf8")
    assert.match(layout, /<ChristmasTheme\s*\/>/)
    assert.match(component, /\/app\/mock-exams/)
    assert.match(component, /\/admin/)
  })
})
