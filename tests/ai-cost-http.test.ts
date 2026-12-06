import test from "node:test";
import assert from "node:assert/strict";
import { aiCostHttp } from "../lib/institutional/ai-cost-http";
const uid = "00000000-0000-4000-8000-000000000001";
const config = {
  enabled: true,
  url: "http://synthetic.invalid",
  key: "synthetic",
};
function fixture(code?: string) {
  const calls: any[] = [];
  const factory: any = () => ({
    auth: {
      getUser: async () => ({ data: { user: { id: uid } }, error: null }),
    },
    rpc: async (name: string, args: any) => {
      calls.push({ name, args });
      return {
        data: { ok: true },
        error: code ? { code, message: "PRIVATE_DATABASE_DETAIL" } : null,
      };
    },
  });
  return { factory, calls };
}
const get = (q = "") =>
  new Request("http://local/api/institutional/ai-costs" + q, {
    headers: { Authorization: "Bearer synthetic" },
  });
const post = (body: unknown) =>
  new Request("http://local/api/institutional/ai-costs", {
    method: "POST",
    headers: {
      Authorization: "Bearer synthetic",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
test("finance report switch and missing token reject without backend connection", async () => {
  const f = fixture();
  assert.equal(
    (await aiCostHttp(get(), { enabled: false }, f.factory)).status,
    404,
  );
  assert.equal(
    (await aiCostHttp(new Request("http://local"), config, f.factory)).status,
    401,
  );
  assert.equal(f.calls.length, 0);
});
test("finance queries are bounded, date-valid and no-store; no arbitrary exports or caller identity", async () => {
  const f = fixture();
  for (const q of [
    "?day=2026-02-31",
    "?offset=5001",
    "?offset=0&offset=1",
    "?user_id=" + uid,
    "?export=all",
    "?prompt=private",
  ])
    assert.equal((await aiCostHttp(get(q), config, f.factory)).status, 400);
  assert.equal(f.calls.length, 0);
  const r = await aiCostHttp(
    get("?day=2026-11-28&offset=50"),
    config,
    f.factory,
  );
  assert.equal(r.status, 200);
  assert.match(r.headers.get("cache-control") || "", /no-store/);
  assert.deepEqual(f.calls[0], {
    name: "ai_cost_report",
    args: { p_org: null, p_day: "2026-11-28", p_offset: 50 },
  });
});
test("reconciliation accepts only final integer categories and opaque evidence; rejects forged cost/config", async () => {
  const f = fixture(),
    body = {
      action: "reconcile",
      event_id: uid,
      units: { input: 80, output: 20, cached: 0 },
      evidence_ref: uid,
    };
  for (const b of [
    { ...body, amount: 0 },
    { ...body, actor_id: uid },
    { ...body, evidence_ref: "a student name" },
    { ...body, units: { input: 0, output: 0, cached: 0, prompt: "private" } },
    { ...body, units: { input: 0.1, output: 0, cached: 0 } },
    { action: "enable_school_ai", event_id: uid },
  ])
    assert.equal((await aiCostHttp(post(b), config, f.factory)).status, 400);
  assert.equal(f.calls.length, 0);
  assert.equal((await aiCostHttp(post(body), config, f.factory)).status, 200);
  assert.equal(f.calls[0].name, "ai_cost_reconcile");
  assert.equal(JSON.stringify(f.calls).includes("actor_id"), false);
});
test("finance errors are sanitized, with authorization and settlement conflicts distinguished", async () => {
  for (const [code, status] of [
    ["42501", 403],
    ["23505", 409],
    ["55000", 503],
    ["54000", 409],
  ] as const) {
    const f = fixture(code),
      r = await aiCostHttp(get(), config, f.factory);
    assert.equal(r.status, status);
    assert.ok(!(await r.text()).includes("PRIVATE_DATABASE_DETAIL"));
  }
});
