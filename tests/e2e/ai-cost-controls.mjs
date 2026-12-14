/** Real local Auth/PostgREST ledger and Next boundary; provider is an in-process stub. */
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { seedSyntheticAiCosts } from "../../scripts/local-staging/seed-ai-costs.mjs";
export async function verifyAiCostControls({
  pool,
  admin,
  actors,
  cfg,
  request,
  browser,
  base,
  ok,
}) {
  const evidence = "docs/evidence/ai-costs";
  mkdirSync(evidence, { recursive: true });
  const endpoint = "/api/institutional/ai-costs";
  const sample = {
    question: "Synthetic software fixture: choose the labelled answer.",
    correctAnswer: "A",
    selectedAnswer: "B",
    options: { A: "Correct", B: "Other", C: "Other", D: "Other" },
    subject: "Economics",
    provider: "aether",
    model: "UNAPPROVED_CLIENT_OVERRIDE",
  };
  assert.equal((await request("retail", endpoint)).status, 403);
  let dashboard = await request("operator", endpoint);
  assert.equal(dashboard.status, 200);
  assert.equal(dashboard.body.controls.enabled, false);
  assert.equal(dashboard.body.policies.length, 0);
  assert.notEqual(
    (await request("retail", "/api/ai-tutor", sample)).status,
    200,
  );
  const pageFor = async (name, width) => {
    const ctx = await browser.newContext({
      viewport: { width, height: 900 },
      timezoneId: "America/Los_Angeles",
    });
    await ctx.addCookies([
      {
        name: "sb-127-auth-token",
        value:
          "base64-" +
          Buffer.from(JSON.stringify(actors[name].session)).toString(
            "base64url",
          ),
        domain: "127.0.0.1",
        path: "/",
      },
    ]);
    const page = await ctx.newPage();
    page.setDefaultTimeout(60000);
    page.on("dialog", (d) => d.accept());
    await page.goto(base + "/app/institutional/ai-costs");
    return { ctx, page };
  };
  const capture = async (page, file) => {
    const dismiss = page.getByRole("button", {
      name: "Dismiss streak message",
      exact: true,
    });
    if (await dismiss.count()) await dismiss.click();
    await page.evaluate(() => scrollTo(0, 0));
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await page.screenshot({ path: evidence + "/" + file, fullPage: true });
  };
  const empty = await pageFor("operator", 360);
  await empty.page
    .getByText(
      "No approved budgets are configured. Provider execution fails closed.",
      { exact: true },
    )
    .waitFor();
  await capture(empty.page, "empty-360.png");
  await empty.ctx.close();
  const { policy, price } = await seedSyntheticAiCosts(
    pool,
    actors.operator.id,
    cfg,
  );
  const first = await request("retail", "/api/ai-tutor", sample);
  assert.equal(first.status, 200);
  assert.match(first.body.explanation, /Synthetic provider response/);
  let counters = (
    await pool.query(
      "select * from ai_finance.term_counters where policy_id=$1",
      [policy],
    )
  ).rows[0];
  assert.equal(counters.settled, "120");
  assert.equal(counters.reserved, "0");
  const events = (
    await pool.query(
      "select e.*,p.provider,p.model from ai_finance.events e join ai_finance.prices p on p.id=e.price_id where policy_id=$1",
      [policy],
    )
  ).rows;
  assert.equal(events.length, 1);
  assert.equal(events[0].provider, "stub");
  assert.equal(events[0].model, "stub-ok");
  assert.equal(events[0].reserved_micros, "22048");
  assert.equal(events[0].model_verified,true);
  assert.equal(events[0].provider_ref,events[0].provider_refs['x-coarena-request-id']);
  assert.ok(events[0].provider_ref);
  assert.ok(!JSON.stringify(first.body).includes(events[0].provider_ref),'Learner response must not expose provider correlation');
  // Even if the winner settles immediately, the loser cannot reserve its ceiling.
  await pool.query(
    "update ai_finance.policies set daily_micros=22168 where id=$1",
    [policy],
  );
  const boundary = await Promise.all([
    request("retail", "/api/ai-tutor", sample),
    request("retail", "/api/ai-tutor", sample),
  ]);
  assert.deepEqual(boundary.map((x) => x.status).sort(), [200, 429]);
  counters = (
    await pool.query(
      "select * from ai_finance.term_counters where policy_id=$1",
      [policy],
    )
  ).rows[0];
  assert.equal(counters.settled, "240");
  assert.equal(counters.reserved, "0");
  await pool.query(
    "update ai_finance.policies set daily_micros=1000000 where id=$1",
    [policy],
  );
  const before = +(await pool.query("select count(*) from ai_finance.events"))
    .rows[0].count;
  for (const route of [
    "ai-chat",
    "ai-quiz",
    "ai-flashcards",
    "ai-tutor",
    "ai-essay-grader",
  ])
    assert.equal(
      (await request("learner", "/api/" + route, sample)).status,
      403,
    );
  assert.equal(
    (await request("adminA", "/api/ai-tutor", sample)).status,
    403,
    "Omitted school context cannot become retail AI",
  );
  assert.equal(
    (
      await request(
        "adminB",
        "/api/ai-tutor",
        sample,
        "ffffffff-ffff-4fff-8fff-ffffffffffff",
      )
    ).status,
    400,
    "School requires explicit matching term",
  );
  await pool.query(
    "update ai_finance.approved_models set enabled=false where policy_id=$1",
    [policy],
  );
  assert.equal((await request("retail", "/api/ai-tutor", sample)).status, 403);
  await pool.query(
    "update ai_finance.approved_models set enabled=true where policy_id=$1",
    [policy],
  );
  assert.equal(
    +(await pool.query("select count(*) from ai_finance.events")).rows[0].count,
    before,
  );
  const args = {
    p_actor: actors.retail.id,
    p_org: null,
    p_term: null,
    p_system: false,
    p_event: crypto.randomUUID(),
    p_feature: "tutor",
    p_provider: "stub",
    p_model: "stub-ok",
    p_modality: "chat",
    p_input_bytes: 100,
    p_input_bound: 200,
    p_images: 0,
    p_output_cap: 1024,
  };
  assert.ok(
    (await actors.retail.client.rpc("ai_cost_reserve", args)).error,
    "Direct client reserve must fail",
  );
  assert.ok(
    (await actors.retail.client.schema("ai_finance").from("events").select("*"))
      .error,
  );
  const uncertain = crypto.randomUUID();
  ok(await admin.rpc("ai_cost_reserve", { ...args, p_event: uncertain }));
  const transition = async (id, action, units = {}) => {
    const result = ok(
      await admin.rpc("ai_cost_transition", {
        p_actor: actors.retail.id,
        p_org: null,
        p_term: null,
        p_system: false,
        p_event: id,
        p_action: action,
        p_units: units,
      }),
    );
    if (action === "dispatch" && result.dispatch)
      await admin.rpc("ai_cost_transition", {
        p_actor: actors.retail.id,
        p_org: null,
        p_term: null,
        p_system: false,
        p_event: id,
        p_action: "observe",
        p_units: { model_evidence: { "body-model": "stub-ok" } },
      });
    return result;
  };
  await transition(uncertain, "dispatch");
  await transition(uncertain, "uncertain", { outcome: "timeout" });
  assert.ok(
    (
      await admin.rpc("ai_cost_transition", {
        p_actor: actors.retail.id,
        p_org: null,
        p_term: null,
        p_system: false,
        p_event: uncertain,
        p_action: "release",
        p_units: {},
      })
    ).error,
    "Timeout is not free",
  );
  // Synthetic school budgets exist, but school AI is still disabled at both boundaries.
  const school = (
    await pool.query(
      "select institution_id,id as term_id from public.institutional_terms where institution_id=(select id from public.institutions where name='Synthetic Reporting A') and state='active' order by created_at limit 1",
    )
  ).rows[0];
  assert.ok(school);
  const schoolPolicy = crypto.randomUUID();
  await pool.query(
    `insert into ai_finance.policies(id,institution_id,term_id,starts_at,ends_at,enabled,currency,learner_daily_calls,learner_daily_micros,daily_micros,term_micros,max_concurrent,warnings_enabled,approved_by,approval_ref) values($1,$2,$3,clock_timestamp()-interval '1 day',clock_timestamp()+interval '1 day',true,'USD',5,100000,100000,500000,3,true,$4,'SYNTHETIC-SCHOOL-BUDGET')`,
    [schoolPolicy, school.institution_id, school.term_id, actors.operator.id],
  );
  await pool.query(
    `insert into ai_finance.approved_models(policy_id,provider,model,modality,price_id,features,enabled) values($1,'stub','stub-ok','chat',$2,array['tutor'],true)`,
    [schoolPolicy, price],
  );
  await pool.query(
    "insert into ai_finance.school_limits(institution_id,currency,enabled,daily_micros,learner_daily_micros,learner_daily_calls,approved_by,approval_ref) values($1,'USD',true,100000,100000,5,$2,'SYNTHETIC-SHARED-SCHOOL-LIMIT')",
    [school.institution_id, actors.operator.id],
  );
  const schoolEvent = crypto.randomUUID(),
    schoolArgs = {
      ...args,
      p_actor: actors.reportAdminA.id,
      p_org: school.institution_id,
      p_term: school.term_id,
      p_event: schoolEvent,
    };
  assert.ok((await admin.rpc("ai_cost_reserve", schoolArgs)).error);
  // Deliberate DB-only fixture opt-in, still no school HTTP inference or real transport.
  await pool.query("update ai_finance.controls set school_enabled=true");
  ok(await admin.rpc("ai_cost_reserve", schoolArgs));
  ok(
    await admin.rpc("ai_cost_transition", {
      p_actor: actors.reportAdminA.id,
      p_org: school.institution_id,
      p_term: school.term_id,
      p_system: false,
      p_event: schoolEvent,
      p_action: "dispatch",
      p_units: {},
    }),
  );
  ok(
    await admin.rpc("ai_cost_transition", {
      p_actor: actors.reportAdminA.id,
      p_org: school.institution_id,
      p_term: school.term_id,
      p_system: false,
      p_event: schoolEvent,
      p_action: "observe",
      p_units: { model_evidence: { "body-model": "stub-ok" } },
    }),
  );
  ok(
    await admin.rpc("ai_cost_transition", {
      p_actor: actors.reportAdminA.id,
      p_org: school.institution_id,
      p_term: school.term_id,
      p_system: false,
      p_event: schoolEvent,
      p_action: "uncertain",
      p_units: { outcome: "missing_usage" },
    }),
  );
  await pool.query("update ai_finance.controls set school_enabled=false");
  const schoolHttp = await fetch(base + "/api/ai-tutor", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${actors.reportAdminA.session.access_token}`,
      "Content-Type": "application/json",
      "X-Institution-Id": school.institution_id,
      "X-Institution-Term-Id": school.term_id,
    },
    body: JSON.stringify(sample),
  });
  assert.equal(schoolHttp.status, 403);
  dashboard = await request("operator", endpoint);
  assert.equal(dashboard.status, 200);
  assert.equal(
    dashboard.body.policies.find((p) => p.id === policy).term_settled,
    "240",
  );
  assert.equal(
    dashboard.body.policies.find((p) => p.id === schoolPolicy)
      .uncertain_reserved,
    "22048",
  );
  for (const forbidden of [
    "prompt_tokens_details",
    "Synthetic software fixture: choose",
    "UNAPPROVED_CLIENT_OVERRIDE",
    "explanation",
    actors.retail.id,
    actors.learner.id,
    actors.retail.session.user.email,
  ])
    assert.ok(!JSON.stringify(dashboard.body).includes(forbidden));
  assert.ok(dashboard.body.events.some(e=>e.provider_refs?.['x-coarena-request-id']===events[0].provider_ref),'Authorized operator alone receives correlation');
  const reconciliation = {
    action: "reconcile",
    event_id: uncertain,
    units: { input: 80, output: 20, cached: 0 },
    evidence_ref: crypto.randomUUID(),
  };
  assert.equal(
    (await request("reportAdminA", endpoint, reconciliation)).status,
    403,
  );
  for (const width of [360, 1280]) {
    const op = await pageFor("operator", width);
    await op.page
      .getByRole("heading", { name: "Execution controls", exact: true })
      .waitFor();
    await op.page.getByText("Synthetic Reporting A", { exact: true }).waitFor();
    await capture(op.page, `operator-${width}.png`);
    if (width === 360) {
      await op.page
        .getByLabel("Cost event reference", { exact: true })
        .fill(uncertain);
      await op.page.getByLabel("Input units", { exact: true }).fill("80");
      await op.page.getByLabel("Output units", { exact: true }).fill("20");
      await op.page.getByLabel("Cached units", { exact: true }).fill("0");
      await op.page
        .getByLabel("Billing evidence UUID", { exact: true })
        .fill(reconciliation.evidence_ref);
      await op.page
        .getByRole("button", {
          name: "Record final billable usage",
          exact: true,
        })
        .click();
      await op.page
        .getByText(
          "Financial state updated. Original reservation and pricing version retained.",
          { exact: true },
        )
        .waitFor();
    }
    await op.ctx.close();
  }
  assert.equal(
    (await request("operator", endpoint, reconciliation)).status,
    200,
  );
  assert.equal(
    (
      await request("operator", endpoint, {
        ...reconciliation,
        units: { input: 81, output: 20, cached: 0 },
      })
    ).status,
    409,
  );
  const restricted = await pageFor("reportAdminA", 360);
  await restricted.page.getByRole("alert").waitFor();
  await capture(restricted.page, "restricted-360.png");
  await restricted.ctx.close();
  // A usage bound breach pauses the policy; evidence records actual liability,
  // even above the reservation, without re-enabling or silently clamping the bill.
  const breach = crypto.randomUUID();
  ok(await admin.rpc("ai_cost_reserve", { ...args, p_event: breach }));
  await transition(breach, "dispatch");
  const bad = await transition(breach, "settle", {
    input: 100000,
    output: 20,
    cached: 0,
  });
  assert.equal(bad.usage_rejected, true);
  assert.equal((await request("retail", "/api/ai-tutor", sample)).status, 403);
  assert.equal(
    (
      await request("operator", endpoint, {
        action: "reconcile",
        event_id: breach,
        units: { input: 100000, output: 20, cached: 0 },
        evidence_ref: crypto.randomUUID(),
      })
    ).status,
    200,
  );
  const snapshot = async () =>
    (
      await pool.query(
        "select p.enabled,p.starts_at,p.ends_at,t.reserved,t.settled,t.in_flight from ai_finance.policies p join ai_finance.term_counters t on t.policy_id=p.id where p.id=$1",
        [policy],
      )
    ).rows[0];
  const beforeSeed = await snapshot();
  await seedSyntheticAiCosts(pool, actors.operator.id, cfg);
  assert.deepEqual(
    await snapshot(),
    beforeSeed,
    "Repeated local Setup must not reset counters, extend periods or approve paused policies",
  );
  const settlements = (
    await pool.query(
      "select event_id,count(*)::int from ai_finance.settlements group by event_id",
    )
  ).rows;
  assert.ok(settlements.every((r) => r.count === 1));
  const summary =
    "PASS: real local GoTrue/PostgREST/Next; retail stub response, 22048-micro full reservation -> 120 actual, concurrent budget winner/429 loser, no client model override, school default-off/missing-context/protected learner/direct-RPC denials, school and global counters, held timeout/missing usage, operator-only once-only evidence settlement, contract-bound breach pauses then records actual liability; responsive 360px/1280px financial dashboard and restricted/empty states. Stub-only, zero external provider requests, synthetic prices/accounts only.\n";
  writeFileSync(evidence + "/summary.txt", summary);
  writeFileSync(
    evidence + "/reconciled.json",
    JSON.stringify(
      {
        first_reserve_micros: 22048,
        first_settled_micros: 120,
        boundary_statuses: boundary.map((r) => r.status).sort(),
        school_uncertain_micros: 22048,
        all_settlements_unique: true,
        external_provider_calls: 0,
      },
      null,
      2,
    ),
  );
  console.log(summary);
}
