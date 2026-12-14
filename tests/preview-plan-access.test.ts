import assert from "node:assert/strict"
import { test } from "node:test"
import { hasPermanentPaidAccess, isUnverifiedTrustPass } from "../lib/plan-access"

test("a marked temporary pass with missing expiry cannot prevent purchased code redemption", () => {
  assert.equal(isUnverifiedTrustPass({ subscription: "pro", trustPassRequestId: "synthetic-receipt" }), true)
  assert.equal(hasPermanentPaidAccess({ subscription: "pro", trustPassRequestId: "synthetic-receipt", proExpiresAt: null }), false)
})

test("historical request markers preserve permanent purchased and unmarked legacy rights", () => {
  for (const subscription of ["monthly", "annual", "lifetime"]) {
    const profile = { subscription, trustPassRequestId: "synthetic-old-receipt", proExpiresAt: null }
    assert.equal(isUnverifiedTrustPass(profile), false)
    assert.equal(hasPermanentPaidAccess(profile), true)
  }
  assert.equal(hasPermanentPaidAccess({ subscription: "pro", proExpiresAt: null }), true)
})
