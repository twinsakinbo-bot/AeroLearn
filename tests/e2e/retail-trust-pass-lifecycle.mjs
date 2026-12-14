/** Real Auth/HTTP/PostgREST lifecycle; fresh synthetic accounts, local only. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { createClient } from "@supabase/supabase-js";

export async function verifyTrustPassLifecycle({ cfg, pool, base, check, stopApp, startApp }) {
  assert.equal(cfg.API_URL, "http://127.0.0.1:59321");
  assert.match(cfg.DB_URL, /@127\.0\.0\.1:59322\//);
  assert.equal(base, "http://127.0.0.1:4334");
  const admin = createClient(cfg.API_URL, cfg.SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const fixtures = [], checks = [];
  const ok = ({ data, error }) => { assert.equal(error, null, JSON.stringify(error)); return data; };
  const q = (sql, args) => pool.query(sql, args);
  const verify = async (name, run) => { await check(name, run); checks.push(name); };
  async function actor(name, enrolled = false, role = "student") {
    const password = crypto.randomUUID() + "!aA9";
    const user = ok(await admin.auth.admin.createUser({ email: `trust-${name}-${crypto.randomUUID()}@example.invalid`, password, email_confirm: true })).user;
    await q("update public.users set data=data||$2::jsonb where id=$1", [user.id, JSON.stringify({ role, subscription: "free", proExpiresAt: null, onboardingCompleted: true, learningMode: "exam", examType: "WAEC", subjects: ["Accounting"], coins: 17, xp: 23, inventory: ["synthetic-keepsake"] })]);
    const client = createClient(cfg.API_URL, cfg.ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    const session = ok(await client.auth.signInWithPassword({ email: user.email, password })).session;
    assert.equal(ok(await client.auth.getUser()).user.id, user.id);
    const a = { id: user.id, client, token: session.access_token };
    fixtures.push(a);
    if (enrolled) await enroll(a);
    return a;
  }
  const enroll = (a) => q("insert into retail_private.accounts(user_id,enabled) values($1,true) on conflict(user_id) do update set enabled=true", [a.id]);
  async function request(a, path, body) {
    const r = await fetch(base + path, { method: body === undefined ? "GET" : "POST", headers: { ...(a ? { Authorization: `Bearer ${a.token}` } : {}), ...(body === undefined ? {} : { "Content-Type": "application/json" }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { status: r.status, body: await r.json() };
  }
  const pass = (a, requestId, extra = {}) => request(a, "/api/subscription/trust-pass", { ...(requestId ? { requestId } : {}), ...extra });
  const profile = (a) => a.client.from("users").select("id,data,version").eq("id", a.id).single().then(ok);
  const receipt = (a, id) => a.client.from("verification_requests").select("id,data,version").eq("id", id).single().then(ok);
  async function pending(a, planId = "monthly") {
    const id = "trust_" + crypto.randomUUID().replaceAll("-", "");
    ok(await a.client.from("verification_requests").insert({ id, data: { userId: a.id, status: "pending", planId, amount: planId === "monthly" ? 2500 : 1, receiptUrl: `synthetic://receipt/${id}`, createdAt: { __ts: { s: Math.floor(Date.now() / 1000), n: 0 } } } }));
    return id;
  }
  async function context(a) {
    const r = await request(a, "/api/retail-learning");
    assert.equal(r.status, 200);
    return r.body.context;
  }
  const start = (a, mode = "revision", requestId = crypto.randomUUID()) => request(a, "/api/retail-learning", { exam: "WAEC", subjects: ["Accounting"], mode, requestId });
  async function saved(a, id) {
    const r = await request(a, `/api/retail-learning?attempt=${id}`);
    assert.equal(r.status, 200);
    return r.body.attempt;
  }
  async function learn(a) {
    const s = await start(a);
    assert.equal(s.status, 200);
    const result = await request(a, "/api/mock-exams", { action: "submit", attemptId: s.body.id, answers: Object.fromEntries(s.body.questions.map(q => [q.id, "A"])) });
    assert.equal(result.status, 200);
    assert.equal(result.body.result.score, 8);
    return { attempt: s.body, saved: await saved(a, s.body.id), context: await context(a) };
  }
  async function unchanged(a, work, run) {
    const before = await profile(a), c = await context(a), history = await saved(a, work.attempt.id);
    await run();
    assert.deepEqual(await profile(a), before, "No profile/version/expiry/balance mutation");
    assert.deepEqual(await context(a), c, "No usage, reset or entitlement mutation");
    assert.deepEqual(await saved(a, work.attempt.id), history, "Saved answers, explanations and score retained");
  }
  async function code(planId = "monthly") {
    const raw = "AL" + crypto.randomUUID().replaceAll("-", "").slice(0, 12).toUpperCase();
    const hash = createHash("sha256").update(raw).digest("hex");
    await q("insert into public.licence_codes(id,plan_id,status) values($1,$2,'available')", [hash, planId]);
    return { text: `AL-${raw.slice(2, 6)}-${raw.slice(6, 10)}-${raw.slice(10)}`, hash };
  }
  const expire = (a) => q("update public.users set data=data||'{\"proExpiresAt\":{\"__ts\":{\"s\":0,\"n\":0}}}'::jsonb where id=$1", [a.id]);
  const operator = await actor("operator", false, "admin");
  const newcomer = await actor("enrolled", true), newcomerReceipt = await pending(newcomer);
  const legacy = await actor("legacy"), legacyReceipt = await pending(legacy);
  const existing = await actor("existing"), existingReceipt = await pending(existing);
  const expired = await actor("expired"), expiredReceipt = await pending(expired);
  let basicWork, existingWork, expiredWork;
  try {
    await verify("Trust Pass lifecycle: authenticated enrollment denial, identity isolation and RPC/RLS closure", async () => {
      assert.equal((await pass(null, newcomerReceipt)).status, 401);
      assert.equal((await pass({ token: "invalid-synthetic-token" }, newcomerReceipt)).status, 401);
      assert.ok((await newcomer.client.rpc("request_trust_pass", { p_uid: legacy.id, p_request_id: legacyReceipt })).error);
      assert.ok((await newcomer.client.rpc("retail_preview_enrolled", { p_uid: legacy.id })).error);
      const before = await profile(newcomer), pendingBefore = await receipt(newcomer, newcomerReceipt);
      assert.equal((await pass(newcomer, legacyReceipt)).status, 404);
      for (const r of await Promise.all([pass(newcomer, newcomerReceipt), pass(newcomer, newcomerReceipt, { userId: legacy.id, previewEnrolled: false }), pass(newcomer)])) {
        assert.equal(r.status, 200);
        assert.deepEqual(r.body, { granted: false, reason: "preview-enrolled" });
      }
      assert.deepEqual(await profile(newcomer), before);
      assert.deepEqual(await receipt(newcomer, newcomerReceipt), pendingBefore, "Unverified receipt stays pending with original amount/plan");
      basicWork = await learn(newcomer);
    });
    await verify("Trust Pass lifecycle: non-enrolled legacy grants, disabled enrollment, 24-hour expiry and single use", async () => {
      await q("insert into retail_private.accounts(user_id,enabled) values($1,false)", [legacy.id]);
      const r = await pass(legacy, legacyReceipt);
      assert.equal(r.status, 200); assert.equal(r.body.granted, true);
      assert.ok(Date.parse(r.body.expiresAt) > Date.now() + 23 * 3600000 && Date.parse(r.body.expiresAt) <= Date.now() + 24 * 3600000);
      assert.deepEqual((await pass(legacy, legacyReceipt)).body, { granted: false, reason: "already-pro" });
      for (let i = 0; i < 2; i++) assert.equal((await request(legacy, "/api/mock-exams", { action: "start", exam: "WAEC", subjects: ["Accounting"], mode: "full", requestId: crypto.randomUUID() })).status, 200, "Legacy temporary full-mock rights preserved");
      await expire(legacy);
      assert.deepEqual((await pass(legacy, legacyReceipt)).body, { granted: false, reason: "already-used" });
      assert.equal((await receipt(legacy, legacyReceipt)).data.status, "pending");
    });
    await verify("Trust Pass lifecycle: pre-enrollment temporary access remains historical and uses Basic broker decisions", async () => {
      assert.equal((await pass(existing, existingReceipt)).body.granted, true);
      const before = await profile(existing);
      await enroll(existing);
      assert.deepEqual(await profile(existing), before, "Enrollment does not erase or extend a historical pass");
      const c = await context(existing);
      assert.equal(c.entitlement.tier, "basic"); assert.equal(c.entitlement.grandfathered, false);
      assert.deepEqual(ok(await existing.client.from("practice_questions").select("id").like("id", "p2-a-%")), []);
      existingWork = await learn(existing);
      assert.equal((await start(existing, "full")).status, 200);
      assert.equal((await start(existing, "full")).status, 429);
      await unchanged(existing, existingWork, async () => {
        assert.deepEqual((await pass(existing, existingReceipt)).body, { granted: false, reason: "preview-enrolled" });
        assert.equal((await start(existing, "revision", existingWork.attempt.id)).body.id, existingWork.attempt.id);
      });
    });
    await verify("Trust Pass lifecycle: expiry does not reset usage, erase saved learning or permit another pass", async () => {
      assert.equal((await pass(expired, expiredReceipt)).body.granted, true);
      await enroll(expired);
      expiredWork = await learn(expired);
      await expire(expired);
      await unchanged(expired, expiredWork, async () => {
        assert.deepEqual((await pass(expired, expiredReceipt)).body, { granted: false, reason: "preview-enrolled" });
        assert.equal((await start(expired, "revision", expiredWork.attempt.id)).status, 200);
      });
    });
    await verify("Trust Pass lifecycle: authenticated approved subscription preserves receipt, saved results and allowances", async () => {
      const before = await context(newcomer), history = await saved(newcomer, basicWork.attempt.id);
      const approval = { action: "approve", userId: newcomer.id, requestId: newcomerReceipt };
      assert.equal((await request(newcomer, "/api/admin/subscriptions", approval)).status, 403);
      assert.equal((await receipt(newcomer, newcomerReceipt)).data.status, "pending");
      const r = await request(operator, "/api/admin/subscriptions", approval);
      assert.equal(r.status, 200); assert.equal(r.body.ok, true); assert.equal(r.body.emailSent, false);
      const c = await context(newcomer), paidReceipt = await receipt(newcomer, newcomerReceipt);
      assert.equal(c.entitlement.planId, "monthly"); assert.equal(c.entitlement.grandfathered, true);
      assert.equal(c.entitlement.questionLimit, null); assert.equal(c.questionsUsed, before.questionsUsed);
      assert.equal(c.mocksUsed, before.mocksUsed); assert.deepEqual(await saved(newcomer, basicWork.attempt.id), history);
      assert.equal(paidReceipt.data.status, "approved"); assert.equal(paidReceipt.data.amount, 2500); assert.equal(paidReceipt.data.planId, "monthly");
      await unchanged(newcomer, basicWork, async () => assert.equal((await pass(newcomer, newcomerReceipt)).status, 404));
      assert.equal((await request(operator, "/api/admin/subscriptions", approval)).status, 409);
    });
    await verify("Trust Pass lifecycle: valid licence redemption from active, expired and missing-expiry passes preserves purchased rights", async () => {
      const missing = await actor("missing-expiry"), missingReceipt = await pending(missing);
      assert.equal((await pass(missing, missingReceipt)).body.granted, true);
      await enroll(missing);
      await q("update public.users set data=data||'{\"proExpiresAt\":null}'::jsonb where id=$1", [missing.id]);
      for (const [a, work] of [[existing, existingWork], [expired, expiredWork], [missing, await learn(missing)]]) {
        const before = await context(a), history = await saved(a, work.attempt.id), marker = (await profile(a)).data.trustPassRequestId;
        const licence = await code();
        const r = await request(a, "/api/licences/redeem", { code: licence.text });
        assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.planId, "monthly");
        const c = await context(a);
        assert.equal(c.entitlement.grandfathered, true); assert.equal(c.entitlement.questionLimit, null);
        assert.equal(c.questionsUsed, before.questionsUsed); assert.equal(c.mocksUsed, before.mocksUsed);
        assert.equal((await profile(a)).data.trustPassRequestId, marker, "Historical marker remains intact on purchased plan");
        assert.deepEqual(await saved(a, work.attempt.id), history);
        await unchanged(a, work, async () => {
          assert.equal((await request(a, "/api/licences/redeem", { code: licence.text })).status, 409);
          assert.deepEqual((await pass(a, await pending(a))).body, { granted: false, reason: "preview-enrolled" });
        });
        assert.equal((await q("select redeemed_by from public.licence_codes where id=$1", [licence.hash])).rows[0].redeemed_by, a.id);
      }
    });
    await verify("Trust Pass lifecycle: purchased permanent and legacy grants are never replaced or consume a finite code", async () => {
      const permanent = await actor("permanent", true), id = await pending(permanent, "lifetime");
      assert.equal((await request(operator, "/api/admin/subscriptions", { action: "approve", userId: permanent.id, requestId: id })).status, 200);
      for (const subscription of ["lifetime", "pro"]) {
        if (subscription === "pro") await q("update public.users set data=data||'{\"subscription\":\"pro\",\"proExpiresAt\":null}'::jsonb where id=$1", [permanent.id]);
        const before = await profile(permanent), licence = await code();
        assert.equal((await context(permanent)).entitlement.grandfathered, true);
        assert.equal((await request(permanent, "/api/licences/redeem", { code: licence.text })).status, 409);
        assert.deepEqual(await profile(permanent), before);
        assert.equal((await q("select status from public.licence_codes where id=$1", [licence.hash])).rows[0].status, "available");
      }
    });
    await verify("Trust Pass lifecycle: purchased expiry and renewals retain history, consumed allowances and prior approved receipts", async () => {
      const history = await saved(existing, existingWork.attempt.id), before = await context(existing);
      await expire(existing); // Simulate time passage only on this synthetic fixture.
      const basic = await context(existing);
      assert.equal(basic.entitlement.tier, "basic"); assert.equal(basic.entitlement.grandfathered, false);
      assert.equal(basic.questionsUsed, before.questionsUsed); assert.equal(basic.mocksUsed, before.mocksUsed);
      assert.deepEqual(await saved(existing, existingWork.attempt.id), history);
      assert.equal((await start(existing, "revision", existingWork.attempt.id)).status, 200);
      assert.equal((await start(existing, "full")).status, 429, "Expiry does not restore an already-used weekly mock");
      const renewal = await code("annual");
      assert.equal((await request(existing, "/api/licences/redeem", { code: renewal.text })).status, 200);
      const renewed = await context(existing);
      assert.equal(renewed.entitlement.planId, "annual"); assert.equal(renewed.entitlement.grandfathered, true);
      assert.equal(renewed.questionsUsed, before.questionsUsed); assert.equal(renewed.mocksUsed, before.mocksUsed);
      assert.deepEqual(await saved(existing, existingWork.attempt.id), history);
      const paid = await profile(newcomer), c = await context(newcomer), priorReceipt = await receipt(newcomer, newcomerReceipt);
      const nextReceipt = await pending(newcomer);
      const approval = await request(operator, "/api/admin/subscriptions", { action: "approve", userId: newcomer.id, requestId: nextReceipt });
      assert.equal(approval.status, 200);
      assert.ok(Date.parse(approval.body.expiresAt) >= paid.data.proExpiresAt.__ts.s * 1000 + 29 * 86400000, "A paid renewal extends remaining purchased time");
      assert.deepEqual(await receipt(newcomer, newcomerReceipt), priorReceipt, "Original approved receipt remains immutable");
      assert.equal((await context(newcomer)).questionsUsed, c.questionsUsed);
      assert.equal((await context(newcomer)).mocksUsed, c.mocksUsed);
      assert.deepEqual(await saved(newcomer, basicWork.attempt.id), basicWork.saved);
    });
    await verify("Trust Pass lifecycle: enrollment racing issuance is observed at a real profile-lock barrier", async () => {
      for (const reenable of [false, true]) {
        const a = await actor("race-enroll"), id = await pending(a), before = await profile(a), holder = await pool.connect();
        if (reenable) await q("insert into retail_private.accounts(user_id,enabled) values($1,false)", [a.id]);
        let inFlight;
        try {
          await holder.query("begin");
          const pid = (await holder.query("select pg_backend_pid() pid")).rows[0].pid;
          await holder.query(reenable ? "update retail_private.accounts set enabled=true where user_id=$1" : "insert into retail_private.accounts(user_id,enabled) values($1,true)", [a.id]);
          inFlight = pass(a, id);
          let observed = false;
          for (let n = 0; n < 400; n++) {
            if ((await q("select count(*)::int n from pg_stat_activity where $1=any(pg_blocking_pids(pid)) and query like '%request_trust_pass%'", [pid])).rows[0].n > 0) { observed = true; break; }
            await delay(20);
          }
          assert.equal(observed, true, "Actual authenticated grant waits for the enrollment profile lock");
          await holder.query("commit");
          assert.deepEqual((await inFlight).body, { granted: false, reason: "preview-enrolled" });
          assert.deepEqual(await profile(a), before);
        } finally { await holder.query("rollback"); holder.release(); if (inFlight) await inFlight; }
      }
      const b = await actor("race-grants"), ids = [await pending(b), await pending(b)];
      const replies = await Promise.all(ids.map(id => pass(b, id)));
      assert.equal(replies.filter(r => r.body.granted === true).length, 1);
      assert.equal(replies.filter(r => r.body.reason === "already-pro").length, 1);
      const beforeEnrollment = await profile(b);
      await enroll(b);
      assert.deepEqual(await profile(b), beforeEnrollment, "A grant committed before enrollment is preserved historically");
      assert.equal((await context(b)).entitlement.tier, "basic");
    });
    await verify("Trust Pass lifecycle: concurrent approved receipt and licence activation cannot be replaced by unverified issuance", async () => {
      const a = await actor("race-approval", true), id = await pending(a);
      const [grant, approval] = await Promise.all([pass(a, id), request(operator, "/api/admin/subscriptions", { action: "approve", userId: a.id, requestId: id })]);
      assert.equal(approval.status, 200);
      assert.ok(grant.status === 404 || (grant.status === 200 && grant.body.granted === false));
      assert.equal((await receipt(a, id)).data.status, "approved");
      assert.equal((await context(a)).entitlement.planId, "monthly");
      assert.equal((await context(a)).entitlement.grandfathered, true);
      const b = await actor("race-redemption", true), otherId = await pending(b), licence = await code("term");
      const [blocked, redeemed] = await Promise.all([pass(b, otherId), request(b, "/api/licences/redeem", { code: licence.text })]);
      assert.deepEqual(blocked.body, { granted: false, reason: "preview-enrolled" });
      assert.equal(redeemed.status, 200); assert.equal((await context(b)).entitlement.planId, "term");
      assert.equal((await context(b)).entitlement.grandfathered, true);
      assert.equal((await receipt(b, otherId)).data.status, "pending");
    });
    await verify("Trust Pass lifecycle: enrollment remains authoritative with disabled display controls and outages fail closed", async () => {
      const a = await actor("disabled-control", true), id = await pending(a), before = await profile(a);
      const temporary = await actor("disabled-control-pass"), temporaryId = await pending(temporary);
      assert.equal((await pass(temporary, temporaryId)).body.granted, true);
      await enroll(temporary);
      await q("update retail_private.controls set enabled=false");
      try {
        assert.deepEqual((await pass(a, id)).body, { granted: false, reason: "preview-enrolled" });
        for (const expected of [200, 429]) assert.equal((await request(temporary, "/api/mock-exams", { action: "start", exam: "WAEC", subjects: ["Accounting"], mode: "full", requestId: crypto.randomUUID() })).status, expected, "Enrolled historical pass cannot claim legacy unlimited starts");
        await stopApp(); await startApp({ RETAIL_ENTITLEMENTS_PREVIEW_ENABLED: "false" });
        assert.deepEqual((await pass(a, id)).body, { granted: false, reason: "preview-enrolled" });
        assert.equal((await request(temporary, "/api/mock-exams", { action: "start", exam: "WAEC", subjects: ["Accounting"], mode: "full", requestId: crypto.randomUUID() })).status, 429);
      } finally { await q("update retail_private.controls set enabled=true"); await stopApp(); await startApp(); }
      await q("alter table retail_private.accounts rename to accounts_unavailable");
      try { assert.equal((await pass(a, id)).status, 503); }
      finally { await q("alter table retail_private.accounts_unavailable rename to accounts"); }
      assert.deepEqual(await profile(a), before);
      assert.equal((await receipt(a, id)).data.status, "pending");
    });
    writeFileSync("docs/evidence/retail/trust-pass-lifecycle.json", JSON.stringify({ passed: checks.length, checks, authentication: "Real local GoTrue password sign-in, getUser, bearer HTTP and PostgREST RLS", isolation: "Fresh example.invalid synthetic accounts; no provider/mail credentials or real transactions" }, null, 2));
  } finally {
    // Preserve fixture history; close new preview work when this isolated run ends.
    await q("update retail_private.accounts set enabled=false where user_id=any($1::uuid[])", [fixtures.map(a => a.id)]);
  }
}
