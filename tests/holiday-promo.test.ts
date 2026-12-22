import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { describe, it } from "node:test"

import { canonicalizeEmail, isDisposableEmailDomain } from "../lib/email-canonical"
import {
  evaluateHolidayTrialClaim,
  getEffectivePlanPricing,
  HOLIDAY_TRIAL_MAX_SEATS,
  isHolidayPromoActive,
} from "../lib/holiday-promo"
import { planById } from "../lib/plans"

const ROOT = resolve(__dirname, "..")
const PROMO_NOW = Date.parse("2026-12-23T12:00:00Z")
const AFTER_PROMO = Date.parse("2027-01-16T12:00:00Z")

describe("canonical email one-account enforcement & disposable blocking", () => {
  it("normalizes Gmail dot/plus aliases and googlemail.com to one canonical email", () => {
    assert.equal(canonicalizeEmail("Tunde.Ade+free2@gmail.com"), "tundeade@gmail.com")
    assert.equal(canonicalizeEmail("tundeade@googlemail.com"), "tundeade@gmail.com")
    assert.equal(canonicalizeEmail("  t.u.n.d.e.a.d.e@gmail.com  "), "tundeade@gmail.com")
    assert.equal(canonicalizeEmail("student+promo@outlook.com"), "student@outlook.com")
    assert.equal(canonicalizeEmail("student-tag@yahoo.com"), "student@yahoo.com")
  })

  it("blocks disposable throwaway email domains while allowing personal domains", () => {
    assert.equal(isDisposableEmailDomain("cheat@mailinator.com"), true)
    assert.equal(isDisposableEmailDomain("fake@sub.yopmail.com"), true)
    assert.equal(isDisposableEmailDomain("temp@10minutemail.com"), true)
    assert.equal(isDisposableEmailDomain("student@gmail.com"), false)
    assert.equal(isDisposableEmailDomain("student@yahoo.com"), false)
  })
})

describe("Holiday Study Promo pricing & hidden 50-student Pro trial anti-abuse", () => {
  it("applies 20% Holiday Promo discounts during promo window and reverts automatically after Jan 15 2027", () => {
    assert.equal(isHolidayPromoActive(PROMO_NOW), true)
    assert.equal(isHolidayPromoActive(AFTER_PROMO), false)

    const monthly = planById("monthly")!
    const promo = getEffectivePlanPricing(monthly, PROMO_NOW)
    assert.equal(promo.isPromo, true)
    assert.equal(promo.amount, 2000)
    assert.equal(promo.price, "₦2,000")
    assert.equal(promo.regularPrice, "₦2,500")
    assert.equal(promo.discountPercent, 20)

    const regular = getEffectivePlanPricing(monthly, AFTER_PROMO)
    assert.equal(regular.isPromo, false)
    assert.equal(regular.amount, 2500)
    assert.equal(regular.price, "₦2,500")
  })

  it("blocks unverified emails, disposable emails, duplicate accounts/emails, same device/cookie, same IP, and enforces hidden 50-seat hard cap", () => {
    const emptyState = {
      claimedCount: 0,
      claimedUids: [],
      emailHashes: [],
      deviceHashes: [],
      ipHashes: [],
    }
    const base = {
      nowMs: PROMO_NOW,
      uid: "student-1",
      authEmail: "ada@gmail.com",
      emailVerified: true,
      emailHash: "email-hash-1",
      deviceHash: "device-hash-1",
      ipHash: "ip-hash-1",
      hasClaimedCookie: false,
      profile: { subscription: "free" },
      state: emptyState,
    }

    assert.equal(evaluateHolidayTrialClaim(base).ok, true)

    const unverified = evaluateHolidayTrialClaim({ ...base, emailVerified: false })
    assert.equal(unverified.ok, false)
    if (!unverified.ok) assert.equal(unverified.code, "email_unverified")

    const disposable = evaluateHolidayTrialClaim({ ...base, authEmail: "x@yopmail.com" })
    assert.equal(disposable.ok, false)
    if (!disposable.ok) assert.equal(disposable.code, "disposable_email")

    const dupEmail = evaluateHolidayTrialClaim({
      ...base,
      uid: "student-2",
      state: { ...emptyState, emailHashes: ["email-hash-1"] },
    })
    assert.equal(dupEmail.ok, false)
    if (!dupEmail.ok) assert.equal(dupEmail.code, "already_claimed")

    const dupDevice = evaluateHolidayTrialClaim({
      ...base,
      uid: "student-2",
      emailHash: "email-hash-2",
      state: { ...emptyState, deviceHashes: ["device-hash-1"] },
    })
    assert.equal(dupDevice.ok, false)
    if (!dupDevice.ok) assert.equal(dupDevice.code, "device_already_used")

    const dupCookie = evaluateHolidayTrialClaim({
      ...base,
      uid: "student-2",
      emailHash: "email-hash-2",
      deviceHash: "device-hash-2",
      hasClaimedCookie: true,
    })
    assert.equal(dupCookie.ok, false)
    if (!dupCookie.ok) assert.equal(dupCookie.code, "device_already_used")

    const dupIp = evaluateHolidayTrialClaim({
      ...base,
      uid: "student-2",
      emailHash: "email-hash-2",
      deviceHash: "device-hash-2",
      state: { ...emptyState, ipHashes: ["ip-hash-1"] },
    })
    assert.equal(dupIp.ok, false)
    if (!dupIp.ok) assert.equal(dupIp.code, "network_already_used")

    const capReached = evaluateHolidayTrialClaim({
      ...base,
      state: { ...emptyState, claimedCount: HOLIDAY_TRIAL_MAX_SEATS },
    })
    assert.equal(capReached.ok, false)
    if (!capReached.ok) {
      assert.equal(capReached.code, "seat_cap_reached")
      assert.equal(/\b50\b|seat|spot/i.test(capReached.message), false, "Must never expose 50-student limit to students")
    }
  })

  it("never exposes the 50-student trial limit in student pricing or upgrade pages", () => {
    for (const rel of ["app/pricing/page.tsx", "app/app/upgrade/page.tsx"]) {
      const src = readFileSync(resolve(ROOT, rel), "utf8")
      assert.equal(/\b50\s+(?:student|seat|spot|slot|user|people)/i.test(src), false, `${rel} must not display 50-student cap`)
    }
  })
})
