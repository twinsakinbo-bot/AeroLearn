/** Real local Auth/JWT/PostgREST/Postgres + optimized Next + Chromium. No hosted connection. */
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { randomUUID, createHash, randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { chromium } from "@playwright/test";
import pg from "pg";
assert.ok(!existsSync("supabase/.temp/project-ref"), "No hosted project link");
const cfg = JSON.parse(
  execFileSync("npx", ["--yes", "supabase@3.4.0", "status", "-o", "json"], {
    encoding: "utf8",
  }),
);
assert.equal(cfg.API_URL, "http://127.0.0.1:59321");
assert.match(cfg.DB_URL, /@127\.0\.0\.1:59322\//);
const pool = new pg.Pool({ connectionString: cfg.DB_URL }),
  q = (sql, args) => pool.query(sql, args);
const admin = createClient(cfg.API_URL, cfg.SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const ok = ({ data, error }) => {
  assert.equal(error, null, JSON.stringify(error));
  return data;
};
const base = "http://127.0.0.1:4340",
  evidence = "qa-evidence/campaigns",
  actors = {},
  checks = [],
  issuedTokens = [],
  external = [],
  pageErrors = [];
const campaignId = randomUUID(),
  extraIds = [];
let app,
  browser,
  logs = "";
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
  CAMPAIGN_PREVIEW_ENABLED: "true",
  CAMPAIGN_PREVIEW_MODE: "synthetic",
  CHECKOUT_PREVIEW_ENABLED: "false",
  AI_COST_CONTROLS_ENABLED: "false",
  AI_EXTERNAL_EXECUTION_ENABLED: "false",
  INSTITUTIONAL_AI_ENABLED: "false",
};
async function check(name, run) {
  await run();
  checks.push(name);
  console.log("PASS: " + name);
}
async function request(name, body, path = "/api/campaigns") {
  const r = await fetch(base + path, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      ...(name
        ? { Authorization: `Bearer ${actors[name].session.access_token}` }
        : {}),
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: r.status, headers: r.headers, body: await r.json() };
}
async function command(action, fields = {}, name = "manager") {
  return request(name, { action, campaignId, ...fields });
}
async function invoke(action, fields = {}, name = "manager") {
  const r = await command(action, fields, name);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body;
}
async function invite(name, id = campaignId) {
  const r = await request("manager", {
    action: "invite",
    campaignId: id,
    userId: actors[name].id,
  });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  issuedTokens.push(r.body.token);
  return r.body;
}
async function claim(name, token) {
  return request(name, { action: "claim", token });
}
const terms = {
  slug: "student-early-access",
  name: "Student Early Access",
  description:
    "Explore core Pro learning for 30 days, completely free. No card, receipt, renewal or charge. Billed AI is excluded.",
  opens_at: new Date(Date.now() - 3600000).toISOString(),
  closes_at: new Date(Date.now() + 2 * 86400000).toISOString(),
  duration_days: 30,
  cap: 25,
  batches: [5, 10, 10],
  unit_estimate: 480,
  budget: 12000,
};
async function actor(
  name,
  {
    role = "student",
    consent = true,
    enrolled = true,
    domain = "example.invalid",
  } = {},
) {
  const email = `campaign-${name}-${randomUUID()}@${domain}`,
    password = randomUUID() + "!aA9";
  const user = ok(
    await admin.auth.admin.createUser({ email, password, email_confirm: true }),
  ).user;
  await q("update public.users set data=data||$2::jsonb where id=$1", [
    user.id,
    JSON.stringify({
      role,
      subscription: "free",
      proExpiresAt: null,
      onboardingCompleted: true,
      learningMode: "exam",
      examType: "WAEC",
      classLevel: "SS 3",
      subjects: ["Economics"],
      displayName: "Synthetic " + name,
      coins: 71,
      xp: 29,
      inventory: ["synthetic-keepsake"],
      completedLessons: ["synthetic-saved-lesson"],
    }),
  ]);
  if (enrolled)
    await q("insert into retail_private.accounts values($1,true)", [user.id]);
  await q("insert into campaign_private.eligibility values($1,true,$2,$3)", [
    user.id,
    consent ? "synthetic-v1" : null,
    consent ? new Date() : null,
  ]);
  const client = createClient(cfg.API_URL, cfg.ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  actors[name] = {
    id: user.id,
    client,
    session: ok(await client.auth.signInWithPassword({ email, password }))
      .session,
  };
  return actors[name];
}
async function start(overrides = {}) {
  app = spawn(
    process.execPath,
    [
      "node_modules/next/dist/bin/next",
      "start",
      "--hostname",
      "127.0.0.1",
      "--port",
      "4340",
    ],
    { env: { ...env, ...overrides }, stdio: ["ignore", "pipe", "pipe"] },
  );
  for (const s of [app.stdout, app.stderr])
    s.on("data", (v) => (logs = (logs + v).slice(-20000)));
  for (let n = 0; n < 120; n++) {
    if (app.exitCode !== null) throw Error(logs);
    try {
      if ((await fetch(base + "/pricing")).status === 200) return;
    } catch {}
    await delay(250);
  }
  throw Error("Local campaign app did not start");
}
async function stop() {
  if (app && app.exitCode === null) {
    app.kill("SIGTERM");
    await new Promise((r) => app.once("exit", r));
  }
}
async function context(name, width = 1280, theme = "light") {
  const c = await browser.newContext({
    viewport: { width, height: 1000 },
    colorScheme: theme,
    reducedMotion: "reduce",
  });
  await c.addCookies([
    {
      name: "sb-127-auth-token",
      value:
        "base64-" +
        Buffer.from(JSON.stringify(actors[name].session)).toString("base64url"),
      domain: "127.0.0.1",
      path: "/",
    },
  ]);
  await c.addInitScript((theme) => {
    try {
      localStorage.setItem("aerolearn-theme", theme);
    } catch {
      /* Opaque sandbox/initial documents cannot persist theme. */
    }
  }, theme);
  await c.route("**/*", (route) => {
    const u = new URL(route.request().url());
    if (
      [base, cfg.API_URL].includes(u.origin) ||
      ["data:", "blob:"].includes(u.protocol)
    )
      return route.continue();
    external.push(u.origin);
    return route.abort();
  });
  c.on("page", (p) => p.on("pageerror", (e) => pageErrors.push(e.message)));
  return c;
}
async function screenshot(p, name) {
  const dismiss = p.getByRole("button", {
    name: "Dismiss streak message",
    exact: true,
  });
  if (await dismiss.count()) await dismiss.click();
  await p.evaluate(() => scrollTo(0, 0));
  await p.screenshot({ path: `${evidence}/${name}.png`, fullPage: true });
}
async function switchSession(p, session, event = "SIGNED_IN") {
  await p.evaluate(
    ({ session, event }) => {
      document.cookie = `sb-127-auth-token=base64-${btoa(JSON.stringify(session)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "")};path=/;SameSite=Lax`;
      const channel = new BroadcastChannel("sb-127-auth-token");
      channel.postMessage({ event, session });
      channel.close();
    },
    { session, event },
  );
}
async function expiredFixture(name) {
  // Local test clock advance only. Immutable trigger is separately tested.
  const client = await pool.connect();
  try {
    await client.query(
      "begin; alter table campaign_private.grants disable trigger campaign_grant_immutable",
    );
    await client.query(
      "update campaign_private.grants set starts_at=starts_at-interval '31 days',expires_at=expires_at-interval '31 days' where user_id=$1",
      [actors[name].id],
    );
    await client.query(
      "alter table campaign_private.grants enable trigger campaign_grant_immutable; commit",
    );
  } catch (e) {
    await client.query("rollback");
    throw e;
  } finally {
    client.release();
  }
}
try {
  for (const file of [
    ".env",
    ".env.local",
    ".env.production",
    ".env.production.local",
  ])
    assert.ok(!existsSync(file), "No inherited app secrets: " + file);
  await actor("manager", { role: "admin" });
  await q("insert into campaign_private.administrators values($1,true)", [
    actors.manager.id,
  ]);
  await actor("allowOnly");
  await q("insert into campaign_private.administrators values($1,true)", [
    actors.allowOnly.id,
  ]);
  await actor("payment", { role: "admin" });
  await q("insert into checkout_private.payment_admins values($1,true)", [
    actors.payment.id,
  ]);
  await actor("schoolOperator", { role: "admin" });
  await q("insert into institutional_private.operators(user_id) values($1)", [
    actors.schoolOperator.id,
  ]);
  for (const name of [
    "learner",
    "other",
    "paid",
    "permanent",
    "school",
    "late",
    "raceA",
    "raceB",
    "renewal",
    "code",
    "receipt",
    "schoolAfter",
    "browser",
    "identity",
  ])
    await actor(name);
  await actor("noConsent", { consent: false });
  await actor("noEnrollment", { enrolled: false });
  await actor("outside", { domain: "outside.invalid" });
  await q("update retail_private.controls set enabled=true");
  await q("update campaign_private.controls set enabled=true");
  await q("update public.users set data=data||$2::jsonb where id=$1", [
    actors.paid.id,
    JSON.stringify({
      subscription: "annual",
      proExpiresAt: new Date(Date.now() + 86400000).toISOString(),
    }),
  ]);
  await q(
    'update public.users set data=data||\'{"subscription":"lifetime","proExpiresAt":null}\' where id=$1',
    [actors.permanent.id],
  );
  const org = randomUUID();
  await q(
    "insert into public.institutions(id,name) values($1,'Synthetic campaign school')",
    [org],
  );
  await q(
    "insert into public.institution_memberships(institution_id,user_id,role,alias) values($1,$2,'learner','Synthetic_campaign_learner')",
    [org, actors.school.id],
  );
  // Build the browser bundle with the same disposable backend used at runtime.
  const transport = Object.fromEntries(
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
  );
  const build = spawn(
    process.execPath,
    ["node_modules/next/dist/bin/next", "build"],
    { env: { ...env, ...transport }, stdio: ["ignore", "pipe", "pipe"] },
  );
  let buildLog = "";
  for (const stream of [build.stdout, build.stderr])
    stream.on("data", (v) => (buildLog += v));
  const code = await new Promise((r) => build.once("exit", r));
  writeFileSync(
    evidence + "/build.txt",
    buildLog.replace(/[ \t\r]+$/gm, "").trimEnd() + "\n",
  );
  assert.equal(code, 0, buildLog.slice(-5000));
  await start();
  browser = await chromium.launch({ headless: true });
  await check(
    "default-off API and all pages reject preview in hosted or disabled configuration",
    async () => {
      for (const overrides of [
        { CAMPAIGN_PREVIEW_ENABLED: "false" },
        { VERCEL_ENV: "preview" },
      ]) {
        await stop();
        await start(overrides);
        assert.equal((await request("learner")).status, 404);
        const c = await context("manager"),
          p = await c.newPage();
        for (const path of ["/app/promotions", "/admin/campaigns"]) {
          const response = await p.goto(base + path);
          assert.ok([200, 404].includes(response.status()));
          await p
            .getByText(/not found|404/i)
            .first()
            .waitFor();
          assert.equal(
            await p.getByRole("button", { name: "Save draft terms" }).count(),
            0,
          );
          assert.equal(
            await p
              .getByRole("button", { name: /Claim free core Pro/ })
              .count(),
            0,
          );
        }
        await c.close();
      }
      await stop();
      await start();
    },
  );
  await check(
    "verified Auth required; payment/school/learner roles lack ordinary campaign administration",
    async () => {
      assert.equal((await request(null)).status, 401);
      for (const name of [
        "learner",
        "payment",
        "schoolOperator",
        "allowOnly",
      ]) {
        assert.equal(
          (await request(name, undefined, "/api/campaigns?admin=true")).status,
          403,
        );
        assert.equal((await command("create", { terms }, name)).status, 403);
      }
      assert.equal(
        (await request("manager", undefined, "/api/campaigns?admin=")).status,
        400,
      );
    },
  );
  await check(
    "create draft, configure terms, enforce budget and initial 30-day/25-cap contract",
    async () => {
      for (const bad of [
        { duration_days: 31 },
        { budget: 12001 },
        { budget: 100 },
        { batches: [5, 10, 11], cap: 26 },
      ])
        assert.equal(
          (await command("create", { terms: { ...terms, ...bad } })).status,
          400,
        );
      const created = await invoke("create", { terms });
      assert.equal(created.state, "draft");
      assert.deepEqual(created.batches, [5, 10, 10]);
      assert.equal(created.maximumEstimate, 12000);
      const { slug, ...configured } = terms;
      assert.equal(
        (await invoke("configure", { terms: configured })).state,
        "draft",
      );
      await invoke("state", { state: "scheduled" });
      assert.equal(
        (await command("invite", { userId: actors.learner.id })).status,
        409,
      );
      assert.equal(
        (await request("manager", undefined, "/api/campaigns?admin=true"))
          .body[0].state,
        "scheduled",
      );
      await invoke("state", { state: "active" });
    },
  );
  await check(
    "paid/permanent/institutional access, absent consent/enrollment, non-synthetic accounts excluded",
    async () => {
      for (const name of [
        "paid",
        "permanent",
        "school",
        "noConsent",
        "noEnrollment",
        "outside",
      ])
        assert.equal(
          (await command("invite", { userId: actors[name].id })).status,
          403,
          name,
        );
    },
  );
  const learnerInvite = await invite("learner"),
    browserInvite = await invite("browser"),
    identityInvite = await invite("identity");
  await check(
    "opaque account-bound invitation: hashed ledger, no raw token, expired/wrong identity denied",
    async () => {
      assert.match(learnerInvite.token, /^[\w-]{43}$/);
      assert.equal((await claim("other", learnerInvite.token)).status, 403);
      const row = (
        await q(
          "select token_hash,expires_at-created_at as ttl from campaign_private.invitations where token_hash=$1",
          [createHash("sha256").update(learnerInvite.token).digest("hex")],
        )
      ).rows[0];
      assert.ok(row);
      assert.ok(!JSON.stringify(row).includes(learnerInvite.token));
      const expired = await invite("late");
      await q(
        "update campaign_private.invitations set created_at=now()-interval '20 minutes',expires_at=now()-interval '5 minutes' where token_hash=$1",
        [createHash("sha256").update(expired.token).digest("hex")],
      );
      assert.equal((await claim("late", expired.token)).status, 409);
    },
  );
  const profileBefore = (
    await q("select data from public.users where id=$1", [actors.learner.id])
  ).rows[0].data;
  let learnerGrant, savedLearningProfile, savedHistory, savedAttempt;
  await check(
    "claim exactly 720 hours core Pro, immutable separate ledger, idempotent retries and history retained",
    async () => {
      const r = await claim("learner", learnerInvite.token);
      assert.equal(r.status, 200, JSON.stringify(r.body));
      learnerGrant = r.body.grant;
      assert.equal(r.body.grantedNew, true);
      assert.equal(
        Date.parse(learnerGrant.expiresAt) - Date.parse(learnerGrant.startsAt),
        30 * 86400000,
      );
      assert.equal(r.body.access.source, "promotion");
      assert.equal(r.body.access.questionLimit, 200);
      assert.equal(r.body.access.mockLimit, 3);
      const retry = await claim("learner", learnerInvite.token);
      assert.equal(retry.body.grantedNew, false);
      assert.deepEqual(retry.body.grant, learnerGrant);
      assert.deepEqual(
        (
          await q("select data from public.users where id=$1", [
            actors.learner.id,
          ])
        ).rows[0].data,
        profileBefore,
      );
      assert.equal(
        (await command("invite", { userId: actors.learner.id })).status,
        409,
      );
      await assert.rejects(
        q("delete from campaign_private.grants where id=$1", [learnerGrant.id]),
        /immutable/,
      );
      assert.equal(
        (
          await q(
            "select count(*)::int n from retail_private.core_grants where user_id=$1",
            [actors.learner.id],
          )
        ).rows[0].n,
        0,
      );
      const ctx = (
        await request("learner", undefined, "/api/retail-learning?summary=true")
      ).body.context;
      assert.equal(ctx.entitlement.source, "promotion");
    },
  );
  await check(
    "promotional core learning saves an examination result; no billed AI or checkout is activated",
    async () => {
      for (let n = 0; n < 8; n++)
        await q(
          "insert into public.practice_questions(id,data) values($1,$2::jsonb)",
          [
            `campaign-${campaignId}-${n}`,
            JSON.stringify({
              exam: "WAEC",
              subject: "Economics",
              question: `Synthetic campaign item ${campaignId} ${n}: choose two.`,
              options: { A: "2", B: "3", C: "4", D: "5" },
              correctAnswer: "A",
              explanation: "Synthetic fixture only: one plus one is two.",
              publicationStatus: "approved",
              source: "Synthetic campaign fixture; no examination material",
            }),
          ],
        );
      const started = await request(
        "learner",
        {
          requestId: randomUUID(),
          exam: "WAEC",
          subjects: ["Economics"],
          mode: "revision",
        },
        "/api/retail-learning",
      );
      assert.equal(started.status, 200, JSON.stringify(started.body));
      savedAttempt = started.body;
      const submitted = await request(
        "learner",
        { action: "submit", attemptId: savedAttempt.id, answers: {} },
        "/api/mock-exams",
      );
      assert.equal(submitted.status, 200, JSON.stringify(submitted.body));
      savedHistory = (
        await request("learner", undefined, "/api/retail-learning")
      ).body.history;
      assert.ok(
        savedHistory.some((x) => x.id === savedAttempt.id && x.submittedAt),
      );
      savedLearningProfile = (
        await q("select data from public.users where id=$1", [
          actors.learner.id,
        ])
      ).rows[0].data;
      assert.equal(savedLearningProfile.subscription, "free");
      assert.equal(
        (await request("learner", undefined, "/api/checkout")).status,
        404,
      );
      const ai = await request(
        "learner",
        { message: "Synthetic campaign fixture; do not call a provider." },
        "/api/ai-tutor",
      );
      assert.ok([403, 503].includes(ai.status), JSON.stringify(ai));
    },
  );
  await check(
    "mobile/desktop light/dark invitation and account views: verified green welcome, WAT expiry, no replay",
    async () => {
      for (const width of [360, 1280])
        for (const theme of ["light", "dark"]) {
          const c = await context("browser", width, theme),
            p = await c.newPage();
          await p.goto(`${base}/app/promotions#invite=${browserInvite.token}`);
          await p
            .getByText("This offer is available to your account.", {
              exact: false,
            })
            .waitFor();
          assert.equal(new URL(p.url()).hash, "");
          assert.equal(
            await p.locator('[data-testid="campaign-welcome"]').count(),
            0,
          );
          assert.ok(
            await p
              .getByRole("button", { name: /Claim free core Pro/ })
              .isDisabled(),
          );
          assert.equal(
            await p.evaluate(
              () => document.documentElement.scrollWidth > innerWidth,
            ),
            false,
          );
          await screenshot(p, `invitation-${width}-${theme}`);
          await c.close();
        }
      const c = await context("browser"),
        p = await c.newPage();
      await p.goto(`${base}/app/promotions#invite=${browserInvite.token}`);
      const consentField = p.getByRole("checkbox");
      await consentField.focus();
      await p.keyboard.press("Space");
      assert.equal(await consentField.isChecked(), true);
      console.log("OBS accessibility: named checkbox toggled with keyboard Space in Chromium reduced-motion context.");
      await p.getByRole("button", { name: /Claim free core Pro/ }).click();
      await p.getByTestId("campaign-welcome").waitFor();
      await p
        .getByRole("region", { name: "Promotional access in your account" })
        .getByText(/days remaining/)
        .waitFor();
      assert.match(
        await p.getByTestId("campaign-welcome").textContent(),
        /WAT/,
      );
      await screenshot(p, "welcome-1280-light");
      await p.reload();
      await p
        .getByRole("region", { name: "Promotional access in your account" })
        .getByText(/days remaining/)
        .waitFor();
      assert.equal(await p.getByTestId("campaign-welcome").count(), 0);
      for (const width of [360, 1280])
        for (const theme of ["light", "dark"]) {
          await p.setViewportSize({ width, height: 1000 });
          await p.evaluate((theme) => {
            localStorage.setItem("aerolearn-theme", theme);
            document.documentElement.classList.toggle("dark", theme === "dark");
          }, theme);
          await screenshot(p, `account-${width}-${theme}`);
        }
      await c.close();
    },
  );
  await check(
    "same-account refresh retains form; account switch clears private token/offer and ignores delayed authorized response",
    async () => {
      const c = await context("identity"),
        p = await c.newPage();
      await p.addInitScript(() => {
        const real = window.fetch.bind(window);
        window.__campaignDelay = { hold: false, started: false, done: false };
        window.fetch = async (input, options) => {
          const response = await real(input, options);
          if (
            String(input) === "/api/campaigns" &&
            options?.method === "POST" &&
            window.__campaignDelay.hold
          ) {
            const body = await response.text();
            window.__campaignDelay.started = true;
            await new Promise((r) => (window.__campaignDelay.release = r));
            window.__campaignDelay.done = true;
            return new Response(body, {
              status: response.status,
              headers: response.headers,
            });
          }
          return response;
        };
      });
      await p.goto(`${base}/app/promotions#invite=${identityInvite.token}`);
      await p.getByRole("checkbox").check();
      const refreshed = ok(
        await actors.identity.client.auth.refreshSession(),
      ).session;
      await switchSession(p, refreshed, "TOKEN_REFRESHED");
      assert.equal(
        await p.getByLabel("Invitation token").inputValue(),
        identityInvite.token,
      );
      assert.equal(await p.getByRole("checkbox").isChecked(), true);
      await p.evaluate(() => (window.__campaignDelay.hold = true));
      await p
        .getByRole("button", { name: "Check invitation", exact: true })
        .click();
      await p.waitForFunction(() => window.__campaignDelay.started);
      await switchSession(p, actors.other.session);
      await p.waitForFunction(
        () => document.querySelector("#campaign-token")?.value === "",
      );
      assert.equal(
        await p.getByRole("button", { name: /Claim free core Pro/ }).count(),
        0,
      );
      await p.evaluate(() => window.__campaignDelay.release());
      await p.waitForFunction(() => window.__campaignDelay.done);
      assert.equal(await p.getByLabel("Invitation token").inputValue(), "");
      assert.equal(
        await p.getByRole("button", { name: /Claim free core Pro/ }).count(),
        0,
      );
      await c.close();
    },
  );
  await check(
    "pause retains earned grants and blocks claims; explicit resume required",
    async () => {
      const inv = await invite("other");
      const earned = (await request("learner")).body;
      await invoke("state", { state: "paused" });
      const blocked = await claim("other", inv.token);
      assert.equal(blocked.status, 409);
      const paused = (await request("learner")).body;
      assert.equal(paused.access.source, "promotion");
      assert.deepEqual(paused.access, earned.access);
      assert.deepEqual(paused.grants, earned.grants);
      console.log("OBS pause: new claim HTTP 409; earned access and all existing grant fields exactly unchanged.");
      await invoke("state", { state: "active" });
      assert.equal((await claim("other", inv.token)).status, 200);
    },
  );
  await check(
    "phased admission: first five claims, then cumulative fifteen and twenty-five; final place atomic under concurrency",
    async () => {
      // Three claims exist. Fill to four, then two genuine authenticated claims compete for fifth.
      assert.equal((await claim("identity", identityInvite.token)).status, 200);
      const ia = await invite("raceA"),
        ib = await invite("raceB");
      const race = await Promise.all([
        claim("raceA", ia.token),
        claim("raceB", ib.token),
      ]);
      assert.deepEqual(race.map((x) => x.status).sort(), [200, 429]);
      assert.equal(
        (
          await q(
            "select count(*)::int n from campaign_private.grants where campaign_id=$1",
            [campaignId],
          )
        ).rows[0].n,
        5,
      );
      await invoke("advance");
      assert.equal(
        (await request("manager", undefined, "/api/campaigns?admin=true"))
          .body[0].admissionLimit,
        15,
      );
      const loser = race[0].status === 429 ? "raceA" : "raceB",
        token = loser === "raceA" ? ia.token : ib.token;
      assert.equal((await claim(loser, token)).status, 200);
      for (let n=0;n<8;n++) {
        const name = "midCapacity"+n;
        await actor(name);
        assert.equal((await claim(name,(await invite(name)).token)).status,200);
      }
      await actor("phaseFinalA");
      await actor("phaseFinalB");
      const ma=await invite("phaseFinalA"), mb=await invite("phaseFinalB");
      const middle=await Promise.all([claim("phaseFinalA",ma.token),claim("phaseFinalB",mb.token)]);
      assert.deepEqual(middle.map(r=>r.status).sort(),[200,429]);
      const midStats=(await request("manager",undefined,"/api/campaigns?admin=true")).body[0];
      assert.equal(midStats.claims,15); assert.equal(midStats.admissionLimit,15);
      assert.equal(midStats.committedEstimate,7200);
      console.log("OBS phase 2: 15/15 claims, HTTP 200 plus 429 at final slot, NGN 7200 committed.");
      await invoke("advance");
      assert.equal(
        (await request("manager", undefined, "/api/campaigns?admin=true"))
          .body[0].admissionLimit,
        25,
      );
      // Fill to 24 through real Auth invitations/claims and race for global place 25.
      for (let n = 0; n < 9; n++) {
        const name = `capacity${n}`;
        await actor(name);
        const inv = await invite(name);
        assert.equal((await claim(name, inv.token)).status, 200);
      }
      await actor("finalA");
      await actor("finalB");
      const a = await invite("finalA"),
        b = await invite("finalB");
      const final = await Promise.all([
        claim("finalA", a.token),
        claim("finalB", b.token),
      ]);
      assert.deepEqual(final.map((r) => r.status).sort(), [200, 429]);
      const stats = (
        await request("manager", undefined, "/api/campaigns?admin=true")
      ).body[0];
      assert.equal(stats.claims, 25);
      assert.equal(stats.remaining, 0);
      assert.equal(stats.committedEstimate, 12000);
      assert.equal(stats.activeGrants, 25);
      console.log("OBS phases 1/3: 5/5 and 25/25 claims, HTTP 200 plus 429 at final slots, NGN 12000 committed, 25 active, 0 remaining.");
    },
  );
  await check(
    "administrator aggregate metrics and responsive theme screenshots contain no student directory",
    async () => {
      for (const width of [360, 1280])
        for (const theme of ["light", "dark"]) {
          const c = await context("manager", width, theme),
            p = await c.newPage();
          await p.goto(base + "/admin/campaigns");
          await p
            .getByRole("heading", { name: "Student Early Access", exact: true })
            .waitFor();
          assert.equal(
            await p.evaluate(
              () => document.documentElement.scrollWidth > innerWidth,
            ),
            false,
          );
          assert.ok(
            !(await p.locator("body").textContent()).includes(
              actors.learner.session.user.email,
            ),
          );
          await screenshot(p, `administrator-${width}-${theme}`);
          await c.close();
        }
    },
  );
  await check(
    "expiry returns Basic; same campaign cannot restart; saved history and usage counters remain",
    async () => {
      await q(
        "insert into retail_private.daily_usage(user_id,day,questions,mocks) values($1,retail_private.wat_day(now()),17,2) on conflict(user_id,day) do update set questions=17,mocks=2",
        [actors.learner.id],
      );
      await expiredFixture("learner");
      const a = (await request("learner")).body;
      assert.equal(a.access.tier, "basic");
      assert.equal(a.grants.length, 1);
      assert.equal(
        (await claim("learner", learnerInvite.token)).body.grantedNew,
        false,
      );
      assert.equal(
        (
          await q(
            "select questions,mocks from retail_private.daily_usage where user_id=$1",
            [actors.learner.id],
          )
        ).rows[0].questions,
        17,
      );
      assert.deepEqual(
        (
          await q("select data from public.users where id=$1", [
            actors.learner.id,
          ])
        ).rows[0].data,
        savedLearningProfile || profileBefore,
      );
      assert.deepEqual(
        (await request("learner", undefined, "/api/retail-learning")).body
          .history,
        savedHistory,
      );
      const review = await request(
        "learner",
        undefined,
        `/api/retail-learning?attempt=${savedAttempt.id}`,
      );
      assert.equal(review.status, 200);
      assert.ok(review.body.attempt.result);
      const c = await context("learner", 360, "dark"),
        p = await c.newPage();
      await p.goto(base + "/app/promotions");
      await p
        .getByRole("region", { name: "Promotional access in your account" })
        .getByRole("heading", { name: "Basic", exact: true })
        .waitFor();
      await p.getByText(/^Expired ·/).waitFor();
      await screenshot(p, "expired-360-dark");
      await c.close();
    },
  );
  await check(
    "purchased renewal, approved receipt and valid licence remain independent from promotional expiry",
    async () => {
      // Separate small reusable campaign for overlap lifecycle.
      const id = randomUUID();
      extraIds.push(id);
      const reusable = {
        ...terms,
        slug: `synthetic-overlap-${id.slice(0, 8)}`,
        cap: 3,
        batches: [3],
      };
      assert.equal(
        (
          await request("manager", {
            action: "create",
            campaignId: id,
            terms: reusable,
          })
        ).status,
        200,
      );
      assert.equal(
        (
          await request("manager", {
            action: "state",
            campaignId: id,
            state: "active",
          })
        ).status,
        200,
      );
      for (const name of ["renewal", "code", "receipt"]) {
        const inv = await invite(name, id);
        assert.equal((await claim(name, inv.token)).status, 200);
      }
      // Owner-provisioned synthetic school licence acquired after a promotion.
      const cohort = randomUUID(),
        member = randomUUID(),
        term = randomUUID(),
        seat = randomUUID();
      await q(
        "update institutional_private.controls set enabled=true; update institutional_private.licensing_controls set enabled=true",
      );
      await q(
        "insert into public.school_cohorts(institution_id,id,name) values($1,$2,'Synthetic promotional overlap')",
        [org, cohort],
      );
      await q(
        "insert into public.institution_memberships(institution_id,id,user_id,role,alias) values($1,$2,$3,'learner','Synthetic_school_overlap')",
        [org, member, actors.schoolAfter.id],
      );
      await q(
        "insert into public.cohort_memberships(institution_id,cohort_id,membership_id) values($1,$2,$3)",
        [org, cohort, member],
      );
      await q(
        "insert into public.institutional_terms(institution_id,id,cohort_id,starts_at,ends_at,seat_cap,quoted_minor,state,approval_ref,approved_by,approved_at,created_by) values($1,$2,$3,now()-interval '1 hour',now()+interval '60 days',1,0,'active',$4,$5,now(),$5)",
        [
          org,
          term,
          cohort,
          "SYNTHETIC-CAMPAIGN-NO-PAYMENT-" + randomUUID(),
          actors.manager.id,
        ],
      );
      await q(
        "insert into public.institutional_seats(institution_id,id,term_id,state) values($1,$2,$3,'assigned')",
        [org, seat, term],
      );
      await q(
        "insert into public.institutional_grants(institution_id,term_id,seat_id,membership_id,user_id) values($1,$2,$3,$4,$5)",
        [org, term, seat, member, actors.schoolAfter.id],
      );
      const schoolsBefore = (await request("schoolAfter")).body.schools;
      assert.equal(schoolsBefore.length, 1);
      await expiredFixture("schoolAfter");
      const schoolAccount = (await request("schoolAfter")).body;
      assert.equal(schoolAccount.access.tier, "basic");
      assert.deepEqual(schoolAccount.schools, schoolsBefore);
      // Synthetic approved receipt through the preserved production-shaped bridge.
      const receiptId = `campaign-synthetic-${randomUUID()}`;
      await q(
        "insert into public.verification_requests(id,data) values($1,$2::jsonb)",
        [
          receiptId,
          JSON.stringify({
            userId: actors.receipt.id,
            status: "pending",
            planId: "monthly",
            receiptUrl: "https://synthetic.invalid/receipt",
          }),
        ],
      );
      const approved = await admin.rpc("approve_pending_receipt", {
        p_request_id: receiptId,
        p_user_id: actors.receipt.id,
        p_reviewer_id: actors.payment.id,
      });
      ok(approved);
      const alphabet = "23456789ABCDEFGHJKMNPQRSTVWXYZ";
      const key =
        "AL" +
        Array.from(randomBytes(12), (n) => alphabet[n % alphabet.length]).join(
          "",
        );
      await q(
        "insert into public.licence_codes(id,plan_id,status) values($1,'monthly','available')",
        [createHash("sha256").update(key).digest("hex")],
      );
      const redeemed = await request(
        "code",
        { code: key },
        "/api/licences/redeem",
      );
      assert.equal(redeemed.status, 200, JSON.stringify(redeemed.body));
      // Two paid renewal-shaped grants use existing synthetic core ledger fixtures;
      // the full checkout suite independently verifies receipt/order activation.
      await q(
        "insert into retail_private.core_grants(user_id,plan_id,starts_at,expires_at,source) values($1,'monthly',now(),now()+interval '60 days','synthetic_preview')",
        [actors.renewal.id],
      );
      const snapshots = {};
      for (const name of ["renewal", "code", "receipt"]) {
        snapshots[name] = (await request(name)).body.access;
        assert.equal(snapshots[name].tier, "pro");
        assert.notEqual(snapshots[name].source, "promotion");
        await expiredFixture(name);
        assert.deepEqual((await request(name)).body.access, snapshots[name]);
      }
    },
  );
  await check(
    "campaign administration browser form and explicit states; unauthorized operator sees no controls",
    async () => {
      const denied = await context("payment"),
        d = await denied.newPage();
      await d.goto(base + "/admin/campaigns");
      await d.getByRole("alert").waitFor();
      assert.equal(
        await d.getByRole("button", { name: "Save draft terms" }).count(),
        0,
      );
      await denied.close();
      const c = await context("manager"),
        p = await c.newPage();
      await p.goto(base + "/admin/campaigns");
      await p.getByRole("button", { name: "Save draft terms" }).waitFor();
      const slug = "synthetic-ui-" + randomUUID().slice(0, 8);
      await p.getByLabel("Campaign key", { exact: true }).fill(slug);
      await p
        .getByLabel("Campaign name", { exact: true })
        .fill("Synthetic UI lifecycle");
      await p.getByLabel("Participant cap", { exact: true }).fill("2");
      await p
        .getByLabel("Admission batches (comma-separated)", { exact: true })
        .fill("1,1");
      await p
        .getByLabel("Estimated cost per grant (₦, planning only)", {
          exact: true,
        })
        .fill("100");
      await p
        .getByLabel("Admission budget (₦, at most 12,000)", { exact: true })
        .fill("200");
      await p.getByRole("button", { name: "Save draft terms" }).click();
      const article = p.locator("article").filter({
        has: p.getByRole("heading", {
          name: "Synthetic UI lifecycle",
          exact: true,
        }),
      });
      await article.waitFor();
      extraIds.push(
        (
          await q("select id from campaign_private.campaigns where slug=$1", [
            slug,
          ])
        ).rows[0].id,
      );
      await article
        .getByRole("button", { name: "Schedule admissions", exact: true })
        .click();
      await article.getByText(/scheduled · batch/).waitFor();
      assert.equal(
        (
          await q(
            "select state from campaign_private.campaigns where slug=$1",
            [slug],
          )
        ).rows[0].state,
        "scheduled",
      );
      await article
        .getByRole("button", {
          name: "Explicitly activate synthetic admissions",
          exact: true,
        })
        .click();
      await article
        .getByRole("button", { name: "Pause new admissions", exact: true })
        .click();
      await article.getByText(/paused · batch/).waitFor();
      await article
        .getByRole("button", { name: "Open next batch", exact: true })
        .click();
      await article.getByText(/batch 2 of 2/).waitFor();
      await article
        .getByRole("button", { name: "Close admissions", exact: true })
        .click();
      await article
        .getByRole("button", { name: "Mark completed", exact: true })
        .click();
      await article.getByText(/completed · batch/).waitFor();
      await c.close();
      const sc = await context("browser"),
        sp = await sc.newPage();
      await sp.goto(base + "/app/profile");
      await sp
        .getByRole("region", { name: "Promotional account summary" })
        .waitFor();
      await sp
        .getByRole("link", {
          name: "View your promotional access",
          exact: true,
        })
        .waitFor();
      await sc.close();
    },
  );
  await check(
    "rollback closes admissions while retaining all grants and previous payment/learning records",
    async () => {
      await invoke("state", { state: "closed" });
      assert.equal(
        (await command("state", { state: "completed" })).status,
        409,
      );
      const before = (await request("browser")).body;
      await q("update campaign_private.controls set enabled=false");
      assert.equal(
        (
          await request("browser", {
            action: "claim",
            token: browserInvite.token,
          })
        ).status,
        403,
      );
      assert.deepEqual((await request("browser")).body, before);
      await q("update campaign_private.controls set enabled=true");
    },
  );
  await check(
    "shared limit applies to rejected claim requests across application restarts",
    async () => {
      await q(
        "insert into campaign_private.request_windows select $1,date_trunc('minute',now())+n*interval '1 minute',60 from generate_series(0,1)n on conflict(user_id,window_start) do update set requests=60",
        [actors.late.id],
      );
      assert.equal((await claim("late", "x".repeat(43))).status, 429);
      await stop();
      await start();
      assert.equal((await claim("late", "x".repeat(43))).status, 429);
    },
  );
  assert.deepEqual(external, []);
  assert.deepEqual(pageErrors, []);
  writeFileSync(
    evidence + "/results.json",
    JSON.stringify(
      {
        syntheticOnly: true,
        application: "optimized Next on loopback 4340",
        backend: "local Supabase 59321",
        checks,
        externalRequests: external,
        pageErrors,
        independentAcceptance:
          "Pending Dan and OpenBot; no integration approval",
        preservedOpenGates: [
          "R38",
          "L01",
          "L09",
          "L10",
          "P2-B ten partial criteria",
          "receipt quarantine/sanitization/malware screening",
          "hard parser isolation",
          "production-scale shared abuse/resource limits",
        ],
      },
      null,
      2,
    ) + "\n",
  );
  rmSync(evidence + "/failure.txt", { force: true });
  console.log(
    `Campaigns: ${checks.length} authenticated integration/browser groups passed.`,
  );
} catch (e) {
  writeFileSync(
    evidence + "/failure.txt",
    issuedTokens.reduce(
      (text, token) => text.replaceAll(token, "[REDACTED INVITATION]"),
      String(e.stack) + "\n" + logs,
    ),
  );
  throw new Error(
    issuedTokens.reduce(
      (text, token) => text.replaceAll(token, "[REDACTED INVITATION]"),
      String(e.message),
    ),
  );
} finally {
  await browser?.close();
  await stop();
  const cleanup = await pool.connect();
  try {
    await cleanup.query("begin; set local session_replication_role=replica");
    const ids = [campaignId, ...extraIds];
    for (const table of ["events", "grants", "invitations"])
      await cleanup.query(
        `delete from campaign_private.${table} where campaign_id=any($1::uuid[])`,
        [ids],
      );
    await cleanup.query(
      "delete from campaign_private.campaigns where id=any($1::uuid[])",
      [ids],
    );
    await cleanup.query(
      "update campaign_private.controls set enabled=false; commit",
    );
  } catch (e) {
    await cleanup.query("rollback");
    throw e;
  } finally {
    cleanup.release();
  }
  if (actors.outside)
    await q(
      "update auth.users set email=replace(email,'@outside.invalid','@example.invalid') where id=$1",
      [actors.outside.id],
    );
  await pool.end();
}
