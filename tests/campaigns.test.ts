import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  campaignsEnabled,
  initialCampaign,
  validTerms,
  remainingDuration,
} from "../lib/campaigns/contracts";
const local = {
  RETAIL_ENTITLEMENTS_PREVIEW_ENABLED: "true",
  RETAIL_PREVIEW_MODE: "synthetic",
  NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:59321",
  NEXT_PUBLIC_SITE_URL: "http://127.0.0.1:4340",
  CAMPAIGN_PREVIEW_ENABLED: "true",
  CAMPAIGN_PREVIEW_MODE: "synthetic",
};
test("campaigns default closed, each local switch required", () => {
  assert.equal(campaignsEnabled({}), false);
  assert.equal(campaignsEnabled(local), true);
  for (const key of Object.keys(local))
    assert.equal(campaignsEnabled({ ...local, [key]: "" }), false, key);
});
for (const key of [
  "VERCEL_ENV",
  "VERCEL_URL",
  "NETLIFY",
  "DEPLOY_URL",
  "CONTEXT",
  "RENDER",
  "RAILWAY_ENVIRONMENT",
  "FLY_APP_NAME",
])
  test(`hosted ${key} cannot open campaigns`, () =>
    assert.equal(campaignsEnabled({ ...local, [key]: "preview" }), false));
for (const url of [
  "https://production.example",
  "http://localhost.evil.test",
  "file:///tmp/test",
  "https://127.0.0.1",
  "http://127.0.0.1@example.com",
])
  test(`reject hosted/site mismatch ${url}`, () =>
    assert.equal(
      campaignsEnabled({ ...local, NEXT_PUBLIC_SITE_URL: url }),
      false,
    ));
test("Student Early Access has exact 30 days, 25 places, batches 5/10/10 and planning ceiling", () => {
  const t = initialCampaign(Date.parse("2026-11-29T12:00:00Z"));
  assert.equal(validTerms(t), true);
  assert.equal(t.duration_days, 30);
  assert.equal(t.cap, 25);
  assert.deepEqual(t.batches, [5, 10, 10]);
  assert.equal(t.budget, 12000);
  assert.equal(t.cap * t.unit_estimate, 12000);
});
for (const patch of [
  { duration_days: 31 },
  { cap: 26, batches: [5, 10, 11] },
  { cap: 24 },
  { batches: [5, -5, 25] },
  { batches: [5, 10.5, 9.5] },
  { batches: [] },
  { budget: 12001 },
  { budget: 11999 },
  { unit_estimate: -1 },
  { unit_estimate: NaN },
  { name: "" },
  { description: "short" },
  { opens_at: "2026-11-29" },
  { closes_at: "bad-date" },
  { opens_at: "2026-12-30T12:00:00Z", closes_at: "2026-12-01T12:00:00Z" },
  { cardRequired: true },
])
  test(`reject invalid campaign terms ${JSON.stringify(patch)}`, () =>
    assert.equal(validTerms({ ...initialCampaign(), ...patch }), false));
test("reusable campaign can use different duration and finite cost controls", () =>
  assert.equal(
    validTerms({
      ...initialCampaign(),
      slug: "synthetic-revision",
      cap: 8,
      batches: [3, 5],
      duration_days: 14,
      unit_estimate: 100,
      budget: 800,
    }),
    true,
  ));
test("remaining duration is calm and never negative", () => {
  const now = Date.parse("2026-11-29T12:00:00Z");
  assert.equal(
    remainingDuration(new Date(now + 30 * 86400000).toISOString(), now),
    "30 days remaining",
  );
  assert.equal(
    remainingDuration(new Date(now + 1000).toISOString(), now),
    "Less than a day remaining",
  );
  assert.equal(remainingDuration(new Date(now).toISOString(), now), "Expired");
});
test("new feature and integration branch deployment disabled", () => {
  const cfg = JSON.parse(readFileSync("vercel.json", "utf8"));
  for (const branch of [
    "feat/p2-c-promotional-campaigns",
    "integration/p0-a-waec-staging",
  ])
    assert.equal(cfg.git.deploymentEnabled[branch], false);
});
