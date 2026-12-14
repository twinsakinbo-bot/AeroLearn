import assert from "node:assert/strict";
import { test } from "node:test";
import {
  retailPreviewEnabled,
  naira,
  expiryText,
} from "../lib/retail/contracts";
import { planById, isPaidPlan, planDays } from "../lib/plans";
const local = {
  RETAIL_ENTITLEMENTS_PREVIEW_ENABLED: "true",
  RETAIL_PREVIEW_MODE: "synthetic",
  NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:59321",
};
test("retail preview requires explicit local synthetic scope and rejects hosting/production", () => {
  assert.equal(retailPreviewEnabled(local), true);
  for (const change of [
    { RETAIL_ENTITLEMENTS_PREVIEW_ENABLED: undefined },
    { RETAIL_PREVIEW_MODE: "live" },
    { VERCEL_ENV: "preview" },
    { VERCEL_ENV: "production" },
    { VERCEL_URL: "example.invalid" },
    { NEXT_PUBLIC_SUPABASE_URL: "https://production.supabase.co" },
  ])
    assert.equal(retailPreviewEnabled({ ...local, ...change }), false);
});
test("approved prices and durations agree with legacy activation definitions", () => {
  for (const [id, amount, days] of [
    ["weekly", 800, 7],
    ["monthly", 2500, 30],
    ["term", 4000, 90],
    ["annual", 15000, 365],
  ] as const) {
    assert.equal(planById(id)?.amount, amount);
    assert.equal(planDays(id), days);
  }
  for (const id of [
    "lifetime",
    "jamb_sprint",
    "waec_final",
    "jamb_waec",
    "pro",
  ])
    assert.equal(isPaidPlan(id), true);
  assert.equal(planDays("lifetime"), null);
});
test("pricing and expiry text are explicit and time-zone pinned", () => {
  assert.equal(naira(0), "Free");
  assert.equal(naira(4000), "₦4,000");
  assert.match(expiryText("2026-11-29T23:00:00Z"), /30 Nov 2026.*WAT/);
  assert.equal(expiryText(null), "No expiry");
});
