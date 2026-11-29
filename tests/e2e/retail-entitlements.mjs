/** Disposable local Supabase + optimized Next + real Chromium. No providers. */
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { chromium } from "@playwright/test";
import pg from "pg";
import { verifyTrustPassLifecycle } from "./retail-trust-pass-lifecycle.mjs";
import { verifyMockIdentityPrivacy } from "./mock-identity-privacy.mjs";
assert.ok(!existsSync("supabase/.temp/project-ref"), "No hosted project link");
const cfg = JSON.parse(
  execFileSync("npx", ["--yes", "supabase@3.4.0", "status", "-o", "json"], {
    encoding: "utf8",
  }),
);
assert.equal(cfg.API_URL, "http://127.0.0.1:59321");
assert.match(cfg.DB_URL, /@127\.0\.0\.1:59322\//);
const pool = new pg.Pool({ connectionString: cfg.DB_URL }),
  admin = createClient(cfg.API_URL, cfg.SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
const base = "http://127.0.0.1:4334",
  evidence = "docs/evidence/retail";
mkdirSync(evidence, { recursive: true });
const env = {
  PATH: process.env.PATH,
  HOME: process.env.HOME,
  NEXT_TELEMETRY_DISABLED: "1",
  NEXT_PUBLIC_SUPABASE_URL: cfg.API_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: cfg.ANON_KEY,
  SUPABASE_SERVICE_ROLE_KEY: cfg.SERVICE_ROLE_KEY,
  NEXT_PUBLIC_SITE_URL: base,
  RETAIL_ENTITLEMENTS_PREVIEW_ENABLED: "true",
  RETAIL_PREVIEW_MODE: "synthetic",
  AI_COST_CONTROLS_ENABLED: "false",
  INSTITUTIONAL_AI_ENABLED: "false",
  AI_EXTERNAL_EXECUTION_ENABLED: "false",
};
const actors = {},
  checks = [],
  latencies = [],
  external = [],
  pageErrors = [];
let app,
  browser,
  logs = "";
const ok = (r) => {
  assert.equal(r.error, null, JSON.stringify(r.error));
  return r.data;
};
const q = (sql, args) => pool.query(sql, args);
async function check(name, run) {
  await run();
  checks.push(name);
  console.log("PASS: " + name);
}
async function request(name, path, body) {
  const response = await fetch(base + path, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      ...(name
        ? { Authorization: `Bearer ${actors[name].session.access_token}` }
        : {}),
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const raw = await response.text();
  return {
    status: response.status,
    headers: response.headers,
    body: JSON.parse(raw),
    bytes: Buffer.byteLength(raw),
  };
}
const start = (name, mode = "revision", id = crypto.randomUUID(), extra = {}) =>
  request(name, "/api/retail-learning", {
    requestId: id,
    exam: "WAEC",
    subjects: ["Accounting"],
    mode,
    ...extra,
  });
async function context(name) {
  const r = await request(name, "/api/retail-learning");
  assert.equal(r.status, 200);
  return r.body.context;
}
async function startApp(overrides = {}) {
  app = spawn(
    process.execPath,
    [
      "node_modules/next/dist/bin/next",
      "start",
      "--hostname",
      "127.0.0.1",
      "--port",
      "4334",
    ],
    { env: { ...env, ...overrides }, stdio: ["ignore", "pipe", "pipe"] },
  );
  for (const s of [app.stdout, app.stderr])
    s.on("data", (v) => (logs = (logs + v).slice(-12000)));
  for (let i = 0; i < 120; i++) {
    if (app.exitCode !== null) throw Error(logs);
    try {
      if ((await fetch(base + "/pricing")).status === 200) return;
    } catch {}
    await delay(250);
  }
  throw Error("App readiness: " + logs);
}
async function stopApp() {
  if (app && app.exitCode === null) {
    const done = new Promise((r) => app.once("exit", r));
    app.kill("SIGTERM");
    await done;
  }
  app = undefined;
}
async function browserContext(name, width = 360) {
  const c = await browser.newContext({
    viewport: { width, height: 900 },
    reducedMotion: "reduce",
  });
  if (name)
    await c.addCookies([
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
  await c.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if ([base, cfg.API_URL].includes(url.origin) || url.protocol === "data:")
      return route.continue();
    external.push(url.origin);
    return route.abort();
  });
  c.on("request", (r) => {
    if (
      /^https?:/.test(r.url()) &&
      ![base, cfg.API_URL].includes(new URL(r.url()).origin)
    )
      external.push(new URL(r.url()).origin);
  });
  c.on("page", (p) => p.on("pageerror", (e) => pageErrors.push(e.message)));
  return c;
}
async function capture(p, options) {
  const dismiss = p.getByRole("button", {
    name: "Dismiss streak message",
    exact: true,
  });
  if (await dismiss.count()) await dismiss.click();
  await p.evaluate(() => scrollTo(0, 0));
  await p.screenshot(options);
}
const originalDraft = createHash("sha256")
  .update(readFileSync("content/drafts/ss3-waec-mathematics-v1.json"))
  .digest("hex");
try {
  for (const name of ["basic", "pro", "legacy", "other", "expiry", "code"]) {
    const email = `p2-a-${name}@example.invalid`,
      password = crypto.randomUUID() + "!aA9";
    const existing = ok(await admin.auth.admin.listUsers()).users.find(
      (u) => u.email === email,
    );
    const user = ok(
      existing
        ? await admin.auth.admin.updateUserById(existing.id, { password })
        : await admin.auth.admin.createUser({
            email,
            password,
            email_confirm: true,
          }),
    ).user;
    await q("update public.users set data=data||$2::jsonb where id=$1", [
      user.id,
      JSON.stringify({
        role: "student",
        onboardingCompleted: true,
        learningMode: "exam",
        examType: "WAEC",
        subjects: ["Accounting"],
        classLevel: "SS 3",
        subscription: name === "legacy" ? "lifetime" : "free",
        proExpiresAt: null,
        displayName: "Synthetic " + name,
      }),
    ]);
    await q(
      "insert into retail_private.accounts(user_id,enabled) values($1,true) on conflict(user_id) do update set enabled=true",
      [user.id],
    );
    const client = createClient(cfg.API_URL, cfg.ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const session = ok(
      await client.auth.signInWithPassword({ email, password }),
    ).session;
    actors[name] = { id: user.id, client, session };
  }
  await q("update retail_private.controls set enabled=true");
  // Replayable fixture reset is scoped to these disposable synthetic users only.
  const ids = Object.values(actors).map((a) => a.id);
  await q("delete from mock_private.attempts where user_id=any($1::uuid[])", [
    ids,
  ]);
  await q(
    "delete from retail_private.daily_usage where user_id=any($1::uuid[])",
    [ids],
  );
  await q(
    "delete from retail_private.weekly_usage where user_id=any($1::uuid[])",
    [ids],
  );
  await q(
    "delete from retail_private.core_grants where user_id=any($1::uuid[])",
    [ids],
  );
  await q(
    "insert into retail_private.core_grants(user_id,plan_id,starts_at,expires_at,source) select unnest($1::uuid[]),'monthly',now()-interval '1 day',now()+interval '30 days','synthetic_preview'",
    [[actors.pro.id, actors.expiry.id]],
  );
  for (let n = 1; n <= 230; n++)
    await q(
      "insert into public.practice_questions(id,data) values($1,$2) on conflict(id) do update set data=excluded.data",
      [
        `p2-a-${String(n).padStart(3, "0")}`,
        {
          exam: "WAEC",
          subject: "Accounting",
          year: 2026,
          question: `Synthetic accounting practice ${n}: select the value of one plus one.`,
          options: { A: "2", B: "3", C: "4", D: "5" },
          correctAnswer: "A",
          explanation: "Synthetic fixture: one plus one equals two.",
          publicationStatus: "approved",
          source: "Synthetic integration fixture only",
        },
      ],
    );
  for (const subject of ["Commerce", "Government", "Economics"])
    for (let n = 1; n <= 40; n++) {
      await q(
        "insert into public.practice_questions(id,data) values($1,$2) on conflict(id) do update set data=excluded.data",
        [
          `p2-a-extra-${subject}-${n}`,
          {
            exam: "WAEC",
            subject,
            year: 2026,
            question: `Synthetic ${subject} item ${n}: choose two.`,
            options: { A: "2", B: "3", C: "4", D: "5" },
            correctAnswer: "A",
            explanation: "Synthetic fixture: one plus one equals two.",
            publicationStatus: "approved",
            source: "Synthetic maximum-size mock fixture only",
          },
        ],
      );
    }
  await q(
    "insert into public.lessons(id,data) values('p2-a-sample',$1),('p2-a-full',$2) on conflict(id) do update set data=excluded.data",
    [
      {
        subject: "Accounting",
        classLevel: "SS 3",
        topicTitle: "Synthetic approved accounting sample",
        content: "Synthetic sample teaching content.",
        publicationStatus: "approved",
      },
      {
        subject: "Accounting",
        classLevel: "SS 3",
        topicTitle: "Synthetic full accounting lesson",
        content: "Synthetic full teaching content.",
        publicationStatus: "approved",
      },
    ],
  );
  await q(
    "insert into retail_private.lesson_publications values('p2-a-sample',true,now()),('p2-a-full',false,now()) on conflict(lesson_id) do update set sample=excluded.sample",
  );
  // Build client public env into this disposable optimized application, never use
  // a parent .env or a hosted backend. Only public/loopback credentials supplied.
  console.log("Building optimized local retail preview");
  const build = spawn(
    process.execPath,
    ["node_modules/next/dist/bin/next", "build"],
    {
      // Existing next/font downloads public brand fonts during compilation.
      // Preserve transport/proxy/CA settings only; no parent provider credentials
      // or feature flags enter the application environment.
      env: {
        ...env,
        ...Object.fromEntries(
          [
            "HTTP_PROXY",
            "HTTPS_PROXY",
            "ALL_PROXY",
            "NO_PROXY",
            "http_proxy",
            "https_proxy",
            "all_proxy",
            "no_proxy",
            "NODE_EXTRA_CA_CERTS",
          ]
            .filter((k) => process.env[k])
            .map((k) => [k, process.env[k]]),
        ),
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  let buildLog = "";
  for (const s of [build.stdout, build.stderr])
    s.on("data", (v) => (buildLog += v));
  const code = await new Promise((r) => build.on("exit", r));
  writeFileSync(`${evidence}/build.txt`, buildLog);
  assert.equal(code, 0, buildLog.slice(-5000));
  await startApp();
  browser = await chromium.launch();
  await check(
    "real JWT authorization, no-store responses and direct-RPC denial",
    async () => {
      assert.equal((await request(null, "/api/retail-learning")).status, 401);
      const r = await request("basic", "/api/retail-learning");
      assert.match(r.headers.get("cache-control"), /no-store/);
      assert.equal(r.body.context.entitlement.tier, "basic");
      assert.ok(
        (
          await actors.basic.client.rpc("start_retail_attempt", {
            p_uid: actors.pro.id,
            p_request_id: crypto.randomUUID(),
            p_exam: "WAEC",
            p_subjects: ["Accounting"],
            p_mode: "full",
          })
        ).error,
      );
    },
  );
  await check(
    "raw bank, generic document RPC and full-lesson RLS cannot bypass Basic",
    async () => {
      assert.deepEqual(
        ok(
          await actors.basic.client
            .from("practice_questions")
            .select("id,data")
            .like("id", "p2-a-%"),
        ),
        [],
      );
      assert.deepEqual(
        ok(
          await actors.basic.client.rpc("doc_query", {
            p_table: "practice_questions",
          }),
        ),
        [],
      );
      assert.equal(
        ok(
          await actors.basic.client
            .from("lessons")
            .select("id")
            .like("id", "p2-a-%"),
        ).length,
        1,
      );
      assert.equal(
        ok(
          await actors.pro.client
            .from("lessons")
            .select("id")
            .like("id", "p2-a-%"),
        ).length,
        2,
      );
    },
  );
  await check(
    "server rejects price, plan, quota and school context tampering",
    async () => {
      for (const extra of [
        { price: 1 },
        { pro: true },
        { plan: "annual" },
        { questions: [] },
        { institutionId: crypto.randomUUID() },
      ])
        assert.equal(
          (await start("basic", "revision", crypto.randomUUID(), extra)).status,
          400,
        );
    },
  );
  let first;
  await check(
    "20th/21st bank item, idempotent replay and zero partial starts",
    async () => {
      first = await start("basic");
      assert.equal(first.status, 200);
      assert.equal(first.body.questions.length, 8);
      assert.ok(
        first.body.questions.every(
          (q) => !("correctAnswer" in q) && !("explanation" in q),
        ),
      );
      const retry = await start("basic", "revision", first.body.id);
      assert.deepEqual(retry.body, first.body);
      assert.equal((await start("basic")).body.questions.length, 8);
      assert.equal((await start("basic")).body.questions.length, 4);
      assert.equal((await start("basic")).status, 429);
      assert.equal((await context("basic")).questionsUsed, 20);
      assert.equal(
        (
          await request("basic", "/api/mock-exams", {
            action: "start",
            requestId: crypto.randomUUID(),
            exam: "WAEC",
            subjects: ["Accounting"],
            mode: "revision",
          })
        ).status,
        429,
        "Alternate mock route uses the same bank counter",
      );
    },
  );
  await check(
    "submission, immutable scoring, worked explanation release and saved retry",
    async () => {
      const r = await request("basic", "/api/mock-exams", {
        action: "submit",
        attemptId: first.body.id,
        answers: Object.fromEntries(
          first.body.questions.map((q) => [q.id, "A"]),
        ),
      });
      assert.equal(r.status, 200);
      assert.equal(r.body.result.score, 8);
      assert.ok(r.body.result.questions.every((q) => q.explanation));
      const duplicate = await request("basic", "/api/mock-exams", {
        action: "submit",
        attemptId: first.body.id,
        answers: {},
      });
      assert.deepEqual(duplicate.body, r.body);
      const foreign = await request(
        "other",
        `/api/retail-learning?attempt=${first.body.id}`,
      );
      assert.equal(foreign.status, 403);
      assert.equal((await context("basic")).questionsUsed, 20);
    },
  );
  await check(
    "Basic full mock is separate, weekly and idempotent",
    async () => {
      const full = await start("basic", "full");
      assert.equal(full.status, 200);
      assert.equal(full.body.questions.length, 40);
      assert.equal((await start("basic", "full", full.body.id)).status, 200);
      assert.equal((await start("basic", "full")).status, 429);
      assert.equal((await context("basic")).questionsUsed, 20);
    },
  );
  await check(
    "core Pro 200 questions and three full mocks with synthetic performance evidence",
    async () => {
      let bytes = 0;
      for (let i = 0; i < 25; i++) {
        const t = performance.now();
        const r = await start("pro");
        latencies.push(performance.now() - t);
        assert.equal(r.status, 200);
        bytes += r.bytes;
        assert.equal(r.body.questions.length, 8);
      }
      assert.equal((await start("pro")).status, 429);
      let fullBytes = 0;
      for (let i = 0; i < 3; i++) {
        const full = await start("pro", "full", crypto.randomUUID(), {
          subjects: ["Accounting", "Commerce", "Government", "Economics"],
        });
        assert.equal(full.status, 200);
        assert.equal(full.body.questions.length, 160);
        fullBytes += full.bytes;
      }
      assert.equal((await start("pro", "full")).status, 429);
      assert.equal((await context("pro")).questionsUsed, 200);
      writeFileSync(
        `${evidence}/synthetic-capacity.json`,
        JSON.stringify(
          {
            disclaimer:
              "Synthetic local measurements, not observed vendor prices or profitability evidence. Ceilings remain unreleased.",
            newBankItems: 200,
            fullMockStarts: 3,
            fullMockItems: 480,
            fullMockDeliveryBytes: fullBytes,
            combinedDailyDeliveryBytes: bytes + fullBytes,
            bankDeliveryBytes: bytes,
            sequentialStartMilliseconds: {
              p50: [...latencies].sort((a, b) => a - b)[12],
              max: Math.max(...latencies),
            },
            monthlyBankBytesAtCeiling: bytes * 30,
            syntheticEgressPriceNairaPerGiB: 1000,
            syntheticMonthlyEgressNaira:
              (((bytes + fullBytes) * 30) / 1024 ** 3) * 1000,
            excludes: [
              "database/storage/CPU costs",
              "support",
              "real content sizes",
              "additional saved review and lesson/media traffic",
              "taxes/overhead",
            ],
            releaseGate:
              "Owner-approved real serving-cost and capacity review still required; no production measurement or spending authorized.",
          },
          null,
          2,
        ),
      );
    },
  );
  await check(
    "legacy Lifetime remains permanent and unrestricted",
    async () => {
      for (let i = 0; i < 4; i++)
        assert.equal((await start("legacy", "full")).status, 200);
      assert.equal((await context("legacy")).entitlement.grandfathered, true);
      assert.equal((await context("legacy")).entitlement.questionLimit, null);
    },
  );
  let expiryAttempt;
  await check(
    "expiry preserves old attempts, scores and eligible history without resetting counters",
    async () => {
      expiryAttempt = await start("expiry");
      await q(
        "update retail_private.core_grants set expires_at=now()-interval '1 second',starts_at=now()-interval '2 days' where user_id=$1",
        [actors.expiry.id],
      );
      assert.equal((await context("expiry")).entitlement.tier, "basic");
      assert.equal((await context("expiry")).questionsUsed, 8);
      assert.equal(
        (await start("expiry", "revision", expiryAttempt.body.id)).status,
        200,
      );
      assert.equal(
        (
          await request(
            "expiry",
            `/api/retail-learning?attempt=${expiryAttempt.body.id}`,
          )
        ).status,
        200,
      );
    },
  );
  await check(
    "concurrent HTTP requests across both start routes share the final question",
    async () => {
      await q(
        "insert into retail_private.daily_usage(user_id,day,questions) values($1,retail_private.wat_day(now()),19)",
        [actors.other.id],
      );
      const rows = await Promise.all([
        start("other"),
        request("other", "/api/mock-exams", {
          action: "start",
          requestId: crypto.randomUUID(),
          exam: "WAEC",
          subjects: ["Accounting"],
          mode: "revision",
        }),
      ]);
      assert.deepEqual(rows.map((r) => r.status).sort(), [200, 429]);
      assert.equal((await context("other")).questionsUsed, 20);
    },
  );
  await check(
    "WAT counters independent of device timezone and prior buckets",
    async () => {
      const r = await q(
        "select retail_private.wat_day('2026-11-29T22:59:59Z')::text before,retail_private.wat_day('2026-11-29T23:00:00Z')::text after,retail_private.wat_week('2026-11-29T23:00:00Z')::text week",
      );
      assert.deepEqual(r.rows[0], {
        before: "2026-11-29",
        after: "2026-11-30",
        week: "2026-11-30",
      });
      await q(
        "insert into retail_private.daily_usage values($1,retail_private.wat_day(now())-1,999,999)",
        [actors.other.id],
      );
      assert.equal(
        (await context("other")).questionsUsed,
        20,
        "Prior-day bucket does not alter today's count",
      );
    },
  );
  for (const width of [360, 1280])
    await check(
      `responsive pricing, keyboard scroll, selection and private status ${width}px`,
      async () => {
        const c = await browserContext("basic", width),
          p = await c.newPage();
        p.setDefaultTimeout(60000);
        await p.goto(base + "/pricing");
        await p
          .getByRole("heading", { name: "Keep learning. Choose your pace." })
          .waitFor();
        assert.equal(
          await p.locator('[data-testid="retail-pricing"] article').count(),
          5,
        );
        assert.equal(
          await p.getByRole("table").count(),
          1,
          "Detailed comparison belongs on the main website",
        );
        for (const name of [
          "Basic",
          "Pro Weekly",
          "Pro Monthly",
          "Pro Term",
          "Pro Annual",
        ])
          await p.getByRole("heading", { name, exact: true }).waitFor();
        assert.equal(
          await p
            .locator("body")
            .evaluate((el) => el.scrollWidth <= innerWidth),
          true,
        );
        const scroller = p.getByRole("region", {
          name: "Personal pricing options",
        });
        await scroller.focus();
        for (let n = 0; n < 7; n++) await p.keyboard.press("ArrowRight");
        await p.waitForFunction(
          () =>
            document.querySelector('[aria-label="Personal pricing options"]')
              .scrollLeft > 0,
        );
        await p
          .getByRole("button", { name: "Preview Pro Term", exact: true })
          .click();
        await p
          .getByRole("status")
          .filter({ hasText: "Checkout is not available" })
          .waitFor();
        await capture(p, {
          path: `${evidence}/pricing-light-${width}.png`,
          fullPage: true,
        });
        await p.evaluate(() => document.documentElement.classList.add("dark"));
        await capture(p, {
          path: `${evidence}/pricing-dark-${width}.png`,
          fullPage: true,
        });
        await p.goto(base + "/app/upgrade");
        await p.getByText("0 of 20 remaining", { exact: true }).waitFor();
        assert.equal(
          await p.locator('[data-testid="retail-pricing"] article').count(),
          5,
          "App pricing cards are rendered before asserting matrix absence",
        );
        assert.equal(
          await p.getByRole("table").count(),
          0,
          "No detailed comparison matrix in the app",
        );
        assert.equal(
          await p
            .getByRole("heading", {
              name: "Every plan, clearly compared",
              exact: true,
            })
            .count(),
          0,
        );
        await p
          .getByText("Have an existing access code?", { exact: true })
          .click();
        await p
          .getByLabel("Access code", { exact: true })
          .fill("AL-SYNTHETIC-INVALID");
        await p
          .getByRole("button", { name: "Redeem code", exact: true })
          .click();
        await p
          .getByRole("alert")
          .filter({ hasText: /code|Code/ })
          .waitFor();
        await p.getByLabel("Access code", { exact: true }).fill("");
        await capture(p, {
          path: `${evidence}/upgrade-${width}.png`,
          fullPage: true,
        });
        assert.equal(
          await p
            .locator("body")
            .evaluate((el) => el.scrollWidth <= innerWidth),
          true,
        );
        await p.goto(base + `/app/mock-exams?resume=${first.body.id}`);
        await p.getByText("8 of 8 correct", { exact: true }).waitFor();
        await p
          .getByText("Synthetic fixture: one plus one equals two.", {
            exact: false,
          })
          .first()
          .waitFor();
        await capture(p, {
          path: `${evidence}/saved-review-${width}.png`,
          fullPage: true,
        });
        await p.reload();
        await p.getByText("8 of 8 correct", { exact: true }).waitFor();
        await c.close();
      },
    );
  await check(
    "core Pro current plan, remaining allowance and accessible retry state",
    async () => {
      const c = await browserContext("pro", 1280),
        p = await c.newPage();
      p.setDefaultTimeout(60000);
      let fail = true;
      await p.route("**/api/retail-learning", (route) =>
        fail
          ? route.fulfill({
              status: 503,
              contentType: "application/json",
              body: JSON.stringify({
                error: "Synthetic temporary counter outage",
              }),
            })
          : route.continue(),
      );
      await p.goto(base + "/app/upgrade");
      await p
        .getByRole("alert")
        .filter({ hasText: "Synthetic temporary counter outage" })
        .waitFor();
      fail = false;
      await p
        .getByRole("button", { name: "Retry allowances", exact: true })
        .click();
      await p
        .getByRole("region", { name: "Current plan and allowances" })
        .getByRole("heading", { name: "Pro Monthly", exact: true })
        .waitFor();
      await p.getByText("0 of 200 remaining", { exact: true }).waitFor();
      await p.getByText("0 of 3 remaining", { exact: true }).waitFor();
      await capture(p, {
        path: `${evidence}/pro-upgrade-1280.png`,
        fullPage: true,
      });
      await c.close();
    },
  );
  await check(
    "responsive pathways use actual approved availability, not invented coverage",
    async () => {
      const c = await browserContext("other"),
        p = await c.newPage();
      await p.goto(base + "/app/pathways");
      await p.getByRole("heading", { name: "WAEC", exact: true }).waitFor();
      await p.getByText(/Accounting \(230\)/).waitFor();
      assert.ok(
        (await p
          .getByText(
            "No approved bank content is available yet. No allowance is used.",
            { exact: true },
          )
          .count()) >= 1,
      );
      await capture(p, {
        path: `${evidence}/pathways-360.png`,
        fullPage: true,
      });
      await c.close();
    },
  );
  await check(
    "existing access-code redemption retains secure single-use behavior",
    async () => {
      const code = "AL-P2AA-T3ST-C0D3",
        hash = createHash("sha256")
          .update(code.replace(/[^A-Z0-9]/g, ""))
          .digest("hex");
      await q(
        "insert into public.licence_codes(id,plan_id,status) values($1,'jamb_sprint','available') on conflict(id) do update set status='available',redeemed_by=null,expires_granted=null",
        [hash],
      );
      const r = await request("code", "/api/licences/redeem", { code });
      assert.equal(r.status, 200);
      assert.equal(r.body.planId, "jamb_sprint");
      assert.equal((await context("code")).entitlement.grandfathered, true);
      assert.equal(
        (await request("other", "/api/licences/redeem", { code })).status,
        409,
      );
    },
  );
  await check("missing counters and live revocation fail closed", async () => {
    await q(
      "alter table retail_private.daily_usage rename to daily_usage_unavailable",
    );
    try {
      assert.equal((await start("other")).status, 503);
    } finally {
      await q(
        "alter table retail_private.daily_usage_unavailable rename to daily_usage",
      );
    }
    await q(
      "update retail_private.accounts set enabled=false where user_id=$1",
      [actors.other.id],
    );
    assert.equal((await start("other")).status, 403);
  });
  await check(
    "non-enrolled accounts retain the accepted legacy practice screen",
    async () => {
      // The preceding revocation check explicitly unenrolls this actor.
      const c = await browserContext("other"),
        p = await c.newPage();
      await p.goto(base + "/app/practice");
      await p
        .getByRole("heading", { name: "AI-generated quizzes", exact: true })
        .waitFor();
      await c.close();
    },
  );
  await verifyTrustPassLifecycle({ cfg, pool, base, check, stopApp, startApp });
  await check("R38 direct mock account-switch privacy and same-account refresh", async () => {
    const histories = await Promise.all(["basic", "pro"].map(name => request(name, "/api/retail-learning")));
    const refreshed = ok(await actors.basic.client.auth.refreshSession()).session;
    await verifyMockIdentityPrivacy({ browser, base, apiUrl: cfg.API_URL,
      sessions: [actors.basic.session, actors.pro.session], refreshedSession: refreshed,
      retailPreview: true, evidence });
    assert.deepEqual(await Promise.all(["basic", "pro"].map(name => request(name, "/api/retail-learning").then(r => r.body.history))), histories.map(r => r.body.history), "Account switching cannot alter legitimate server-saved history");
  });
  await check(
    "no external execution, contacts, payments or draft content publication",
    async () => {
      assert.deepEqual(external, []);
      assert.deepEqual(pageErrors, []);
      assert.equal(
        createHash("sha256")
          .update(readFileSync("content/drafts/ss3-waec-mathematics-v1.json"))
          .digest("hex"),
        originalDraft,
      );
      assert.equal(
        (
          await q(
            "select count(*)::int n from retail_private.core_grants where source<>'synthetic_preview'",
          )
        ).rows[0].n,
        0,
      );
    },
  );
  await check(
    "server flag off and production hosting override close new API",
    async () => {
      await stopApp();
      await startApp({ RETAIL_ENTITLEMENTS_PREVIEW_ENABLED: "false" });
      assert.equal((await start("basic")).status, 404);
      await stopApp();
      await startApp({ VERCEL_ENV: "production" });
      assert.equal((await start("basic")).status, 404);
    },
  );
  writeFileSync(
    `${evidence}/checks.json`,
    JSON.stringify(
      {
        checks,
        passed: checks.length,
        externalRequests: external,
        pageErrors,
        mathDraftSha256: originalDraft,
      },
      null,
      2,
    ),
  );
  console.log(
    "PASS: optimized local retail preview, real Auth/PostgREST/RLS, bank quotas and exact retries, expiry/history, legacy rights, private code redemption, responsive pricing and pathways. Synthetic only; zero provider calls or payments.",
  );
} finally {
  if (browser) await browser.close();
  await stopApp();
  await q("update retail_private.controls set enabled=false").catch(() => {});
  await pool.end();
}
