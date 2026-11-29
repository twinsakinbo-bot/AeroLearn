/** Local real GoTrue/PostgREST/Storage + optimized Next + Chromium. Synthetic only. */
import assert from "node:assert/strict";
import { verifyCheckoutReviewCorrections } from "./checkout-review-corrections.mjs";
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { createHash, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { chromium } from "@playwright/test";
import sharp from "sharp";
import { jsPDF } from "jspdf";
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
const base = "http://127.0.0.1:4336",
  evidence = "docs/evidence/checkout",
  actors = {},
  checks = [],
  external = [],
  pageErrors = [];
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
  CHECKOUT_PREVIEW_ENABLED: "true",
  CHECKOUT_PREVIEW_MODE: "synthetic",
  AI_COST_CONTROLS_ENABLED: "false",
  INSTITUTIONAL_AI_ENABLED: "false",
  AI_EXTERNAL_EXECUTION_ENABLED: "false",
};
let app,
  browser,
  logs = "";
async function check(name, run) {
  await run();
  checks.push(name);
  console.log("PASS: " + name);
}
async function request(name, path = "/api/checkout", body, extra = {}) {
  const r = await fetch(base + path, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      ...(name
        ? { Authorization: `Bearer ${actors[name].session.access_token}` }
        : {}),
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      ...extra.headers,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    ...extra,
  });
  const text = await r.text();
  return { status: r.status, headers: r.headers, body: JSON.parse(text) };
}
async function command(name, action, orderId, fields = {}) {
  return request(name, "/api/checkout", { action, orderId, ...fields });
}
async function create(name, planId = "weekly", id = randomUUID()) {
  const r = await command(name, "create", id, { planId });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body;
}
async function order(name, id) {
  const r = await request(name, `/api/checkout?order=${id}`);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body;
}
const png = await sharp({
  create: { width: 560, height: 320, channels: 3, background: "#f1f5f9" },
})
  .composite([
    {
      input: Buffer.from(
        '<svg width="560" height="320"><text x="30" y="70" font-size="24">SYNTHETIC RECEIPT — NO PAYMENT</text><text x="30" y="130" font-size="20">Test bank: 0000000000</text><text x="30" y="190" font-size="20">Amount: NGN 800 — fixture only</text></svg>',
      ),
    },
  ])
  .png()
  .toBuffer();
const pdfDoc = new jsPDF();
pdfDoc.text("SYNTHETIC RECEIPT - NO PAYMENT", 10, 20);
pdfDoc.text("Synthetic bank 0000000000. Test amount NGN 800.", 10, 40);
const pdf = Buffer.from(pdfDoc.output("arraybuffer"));
async function upload(
  name,
  id,
  bytes = png,
  mime = "image/png",
  rid = randomUUID(),
) {
  const r = await fetch(`${base}/api/checkout/orders/${id}/receipt`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${actors[name].session.access_token}`,
      "Content-Type": mime,
      "X-Upload-Id": rid,
    },
    body: bytes,
  });
  return { status: r.status, headers: r.headers, body: await r.json(), rid };
}
async function pending(name, id, bytes = png, mime = "image/png") {
  const u = await upload(name, id, bytes, mime);
  assert.equal(u.status, 200, JSON.stringify(u.body));
  const r = await command(name, "submit", id, { receiptId: u.rid });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body;
}
async function review(
  o,
  decision = "approve",
  fields = {},
  name = "admin",
  decisionId = randomUUID(),
) {
  return command(name, "review", o.id, {
    receiptId: o.current_receipt,
    decisionId,
    decision,
    ...(decision === "approve"
      ? {
          transactionReference: "SYNTHETIC-" + randomUUID(),
          verifiedAmount: o.amount,
        }
      : { reason: "Synthetic receipt is unreadable. Please replace it." }),
    ...fields,
  });
}
async function approve(o, fields = {}) {
  const r = await review(o, "approve", fields);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body;
}
async function actor(
  name,
  { enrolled = true, role = "student", allow = false } = {},
) {
  const password = randomUUID() + "!aA9",
    email = `checkout-${name}-${randomUUID()}@example.invalid`;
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
      subjects: ["Accounting"],
      displayName: "Synthetic " + name,
      coins: 17,
      xp: 23,
      inventory: ["synthetic-keepsake"],
    }),
  ]);
  if (enrolled) {
    await q("insert into retail_private.accounts values($1,true)", [user.id]);
    await q("insert into checkout_private.accounts values($1,true)", [user.id]);
  }
  if (allow)
    await q("insert into checkout_private.payment_admins values($1,true)", [
      user.id,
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
      "4336",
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
  throw Error("Local checkout did not start");
}
async function stop() {
  if (!app || app.exitCode !== null) return;
  app.kill("SIGTERM");
  await new Promise((r) => app.once("exit", r));
}
async function context(name, width = 1280, theme = "light", motion = "reduce") {
  const c = await browser.newContext({
    viewport: { width, height: 1000 },
    colorScheme: theme,
    reducedMotion: motion,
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
      /* sandboxed receipt frames have opaque origins */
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
async function licence(plan = "monthly") {
  const alphabet = "23456789ABCDEFGHJKMNPQRSTVWXYZ";
  let key = "AL";
  for (let i = 0; i < 12; i++)
    key += alphabet[Math.floor(Math.random() * alphabet.length)];
  await q(
    "insert into public.licence_codes(id,plan_id,status) values($1,$2,'available')",
    [createHash("sha256").update(key).digest("hex"), plan],
  );
  return key;
}
async function lockProfile(name, run) {
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query("select 1 from public.users where id=$1 for update", [
      actors[name].id,
    ]);
    await run(client);
  } finally {
    await client.query("rollback");
    client.release();
  }
}
async function blocked() {
  for (let i = 0; i < 80; i++) {
    if (
      (
        await q(
          "select count(*)::int n from pg_stat_activity where wait_event_type='Lock' and query like '%checkout_command%'",
        )
      ).rows[0].n > 0
    )
      return;
    await delay(25);
  }
  throw Error("Expected checkout request to wait at profile barrier");
}
try {
  for (const file of [
    ".env",
    ".env.local",
    ".env.production",
    ".env.production.local",
  ])
    assert.ok(!existsSync(file), "No ambient application credentials: " + file);
  assert.equal(
    (
      await q(
        "select count(*)::int n from auth.users where coalesce(lower(email),'') not like '%@example.invalid'",
      )
    ).rows[0].n,
    0,
    "Disposable Auth contains synthetic identities only",
  );
  await q("update retail_private.controls set enabled=true");
  await q("update checkout_private.controls set enabled=true");
  await actor("admin", { role: "admin", allow: true });
  await actor("roleOnly", { role: "admin" });
  await actor("allowOnly", { allow: true });
  for (const name of [
    "student",
    "other",
    "paid",
    "permanent",
    "temporary",
    "race",
    "code",
    "legacyPayment",
    "browser",
    "switch",
  ])
    await actor(name);
  await actor("legacy", { enrolled: false });
  await q(
    "update public.users set data=data||jsonb_build_object('subscription','monthly','proExpiresAt',clock_timestamp()+interval '20 days') where id=$1",
    [actors.paid.id],
  );
  await q(
    'update public.users set data=data||\'{"subscription":"lifetime","proExpiresAt":null}\' where id=$1',
    [actors.permanent.id],
  );
  await q(
    "update public.users set data=data||jsonb_build_object('subscription','pro','trustPassRequestId','synthetic-historical-pass','proExpiresAt',clock_timestamp()+interval '1 day') where id=$1",
    [actors.temporary.id],
  );
  // Build without inheriting provider credentials, project links or deployment flags.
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
    {
      env: { ...env, ...transport },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  let buildLog = "";
  for (const s of [build.stdout, build.stderr])
    s.on("data", (v) => (buildLog += v));
  const code = await new Promise((r) => build.once("exit", r));
  writeFileSync(
    evidence + "/build.txt",
    buildLog.replace(/[ \t\r]+$/gm, "").trimEnd() + "\n",
  );
  assert.equal(code, 0, buildLog.slice(-5000));
  await start();
  browser = await chromium.launch();
  await check(
    "real Auth and private allowlist: anonymous, invalid token, role-only, allowlist-only and direct RPC denied",
    async () => {
      assert.equal((await request(null)).status, 401);
      assert.equal(
        (
          await request(null, "/api/checkout", undefined, {
            headers: { Authorization: "Bearer invalid" },
          })
        ).status,
        401,
      );
      for (const name of ["student", "roleOnly", "allowOnly"])
        assert.equal(
          (await request(name, "/api/checkout?admin=true")).status,
          403,
        );
      assert.ok(
        (
          await actors.student.client.rpc("checkout_command", {
            p_actor: actors.admin.id,
            p_action: "queue",
          })
        ).error,
      );
      assert.equal(
        (await request("admin", "/api/checkout?admin=true")).status,
        200,
      );
    },
  );
  await check(
    "immutable synthetic payment configuration, authoritative catalog and tamper rejection",
    async () => {
      assert.equal(
        (
          await request("admin", "/api/checkout", {
            action: "configure",
            bankName: "Synthetic Test Bank",
            accountName: "Synthetic AeroLearn Checkout",
            accountNumber: "0000000000",
          })
        ).status,
        200,
      );
      const r = await request("student");
      assert.deepEqual(
        r.body.plans.map((p) => [p.id, p.amount, p.days]),
        [
          ["weekly", 800, 7],
          ["monthly", 2500, 30],
          ["term", 4000, 90],
          ["annual", 15000, 365],
        ],
      );
      assert.ok(r.body.plans.find((p) => p.id === "term").recommended);
      assert.match(r.headers.get("cache-control"), /private.*no-store/);
      const id = randomUUID();
      for (const action of ["__proto__", "constructor", "toString", "unknown"])
        assert.equal((await command("student", action, id)).status, 400);
      assert.equal(
        (
          await command("student", "create", id, {
            planId: "weekly",
            amount: 1,
          })
        ).status,
        400,
      );
      assert.equal(
        (await command("student", "create", id, { planId: "lifetime" })).status,
        400,
      );
      const o = await create("student", "weekly", id);
      assert.equal(
        (await create("student", "weekly", id)).reference,
        o.reference,
      );
      assert.equal(o.payment_snapshot.account_number, "0000000000");
      assert.ok(!JSON.stringify(o).includes("service_role"));
      await request("admin", "/api/checkout", {
        action: "configure",
        bankName: "Synthetic Version Two",
        accountName: "Synthetic AeroLearn Checkout",
        accountNumber: "0000000000",
      });
      assert.equal(
        (await order("student", id)).payment_snapshot.id,
        o.payment_snapshot.id,
      );
    },
  );
  let lifecycle = await create("student");
  await check(
    "server validates PNG/JPEG/WebP/PDF, byte limits, MIME spoofing and foreign uploads",
    async () => {
      assert.equal((await upload("other", lifecycle.id)).status, 403);
      for (const [bytes, mime] of [
        [Buffer.from("<svg/>"), "image/png"],
        [png, "image/jpeg"],
        [Buffer.from("%PDF-1.7\nbroken\n%%EOF"), "application/pdf"],
        [png, "image/svg+xml"],
      ])
        assert.equal(
          (await upload("student", lifecycle.id, bytes, mime)).status,
          400,
        );
      assert.equal(
        (
          await upload(
            "student",
            lifecycle.id,
            Buffer.alloc(5242881),
            "image/png",
          )
        ).status,
        413,
      );
      for (const format of ["jpeg", "webp"]) {
        const o = await create("other");
        const bytes = await sharp(png).toFormat(format).toBuffer();
        assert.equal(
          (await upload("other", o.id, bytes, `image/${format}`)).status,
          200,
        );
      }
      assert.equal(
        (
          await upload(
            "other",
            (await create("other")).id,
            pdf,
            "application/pdf",
          )
        ).status,
        200,
      );
    },
  );
  let original;
  await check(
    "receipt upload and lost-response retries preserve original bytes and never activate access",
    async () => {
      const u = await upload("student", lifecycle.id);
      assert.equal(u.status, 200, JSON.stringify(u.body));
      original = u.rid;
      assert.equal(u.body.status, "receipt_submitted");
      const retry = await upload(
        "student",
        lifecycle.id,
        png,
        "image/png",
        original,
      );
      assert.equal(retry.status, 200);
      assert.equal(retry.body.receipts.length, 1);
      lifecycle = (
        await command("student", "submit", lifecycle.id, {
          receiptId: original,
        })
      ).body;
      assert.equal(lifecycle.status, "pending_verification");
      assert.equal((await order("student", lifecycle.id)).access.tier, "basic");
      assert.equal(
        (await upload("student", lifecycle.id, png, "image/png", original))
          .status,
        200,
      );
      assert.equal(
        (
          await q(
            "select count(*)::int n from checkout_private.events where order_id=$1 and kind='receipt_ready'",
            [lifecycle.id],
          )
        ).rows[0].n,
        1,
      );
      assert.equal(
        (await command("student", "claim_welcome", lifecycle.id)).status,
        409,
      );
      assert.equal(
        (await review(lifecycle, "approve", {}, "roleOnly")).status,
        403,
      );
    },
  );
  await check(
    "private storage isolation, authorized original download and no signed URL/cache disclosure",
    async () => {
      const path = (
        await q("select path from checkout_private.receipts where id=$1", [
          original,
        ])
      ).rows[0].path;
      assert.ok(
        (
          await actors.student.client.storage
            .from("checkout-receipts")
            .download(path)
        ).error,
      );
      assert.ok(
        (
          await actors.other.client.storage
            .from("checkout-receipts")
            .createSignedUrl(path, 60)
        ).error,
      );
      for (const name of ["student", "admin"]) {
        const r = await fetch(
          `${base}/api/checkout/orders/${lifecycle.id}/receipt?revision=${original}`,
          {
            headers: {
              Authorization: `Bearer ${actors[name].session.access_token}`,
            },
          },
        );
        assert.equal(r.status, 200);
        assert.match(r.headers.get("cache-control"), /private.*no-store/);
        assert.match(r.headers.get("content-security-policy"), /sandbox/);
        assert.equal(r.headers.get("x-content-type-options"), "nosniff");
        assert.deepEqual(Buffer.from(await r.arrayBuffer()), png);
      }
      assert.equal(
        (
          await fetch(
            `${base}/api/checkout/orders/${lifecycle.id}/receipt?revision=${original}`,
            {
              headers: {
                Authorization: `Bearer ${actors.other.session.access_token}`,
              },
            },
          )
        ).status,
        403,
      );
      const r = await admin.storage
        .from("checkout-receipts")
        .update(path, Buffer.from("synthetic overwrite attempt"), {
          contentType: "image/png",
        });
      assert.ok(r.error, "Immutable original object");
      const retained = ok(
        await admin.storage.from("checkout-receipts").download(path),
      );
      assert.deepEqual(Buffer.from(await retained.arrayBuffer()), png);
    },
  );
  await check(
    "rejection preserves original receipt and decision; resubmission appends PDF revision",
    async () => {
      const rejected = await review(lifecycle, "reject");
      assert.equal(rejected.status, 200);
      assert.equal(rejected.body.status, "rejected");
      assert.equal(
        (await upload("student", lifecycle.id, png, "image/png", original))
          .status,
        409,
      );
      const c = await context("student"),
        p = await c.newPage();
      await p.goto(`${base}/app/checkout/orders/${lifecycle.id}`);
      await p
        .getByRole("heading", { name: "Please send a new receipt" })
        .waitFor();
      await screenshot(p, "rejected-desktop-light");
      await c.close();
      lifecycle = await pending(
        "student",
        lifecycle.id,
        pdf,
        "application/pdf",
      );
      assert.equal(lifecycle.receipts.length, 2);
      assert.equal(lifecycle.decisions.length, 1);
      assert.notEqual(lifecycle.current_receipt, original);
    },
  );
  await check(
    "verified approval is atomic/idempotent; exact amount and current revision required",
    async () => {
      assert.equal(
        (await review(lifecycle, "approve", { verifiedAmount: 1 })).status,
        409,
      );
      assert.equal(
        (await review(lifecycle, "approve", { receiptId: original })).status,
        409,
      );
      const id = randomUUID(),
        fields = {
          transactionReference: "SYNTHETIC-LIFECYCLE-" + randomUUID(),
          verifiedAmount: 800,
        };
      const [a, b] = await Promise.all([
        review(lifecycle, "approve", fields, "admin", id),
        review(lifecycle, "approve", fields, "admin", id),
      ]);
      assert.equal(a.status, 200, JSON.stringify(a.body));
      assert.equal(b.status, 200);
      lifecycle = a.body;
      assert.equal(lifecycle.status, "approved");
      assert.equal(
        (
          await q(
            "select count(*)::int n from retail_private.core_grants where checkout_order_id=$1",
            [lifecycle.id],
          )
        ).rows[0].n,
        1,
      );
      assert.equal((await order("student", lifecycle.id)).access.tier, "pro");
      assert.equal(
        (await request("student", "/api/retail-learning")).body.context
          .entitlement.questionLimit,
        200,
      );
    },
  );
  await check(
    "normalized bank transaction cannot be recognized for a second order, including competing requests",
    async () => {
      const a = await pending("other", (await create("other")).id),
        b = await pending("race", (await create("race")).id),
        ref = "SYNTHETIC-DUPLICATE-" + randomUUID();
      const results = await Promise.all([
        review(a, "approve", { transactionReference: ref }),
        review(b, "approve", {
          transactionReference: "  " + ref.toLowerCase() + "  ",
        }),
      ]);
      assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
      assert.equal(
        (
          await q(
            "select count(*)::int n from checkout_private.bank_transactions where reference_key=institutional_private.canonical_payment_reference($1)",
            [ref],
          )
        ).rows[0].n,
        1,
      );
    },
  );
  await check(
    "active checkout renewal stacks exact purchased days and retains saved history/usage/balances",
    async () => {
      await request("student", "/api/retail-learning", {
        requestId: randomUUID(),
        exam: "WAEC",
        subjects: ["Accounting"],
        mode: "revision",
      });
      const before = (await request("student", "/api/retail-learning")).body
        .context;
      const profile = (
        await q("select data from public.users where id=$1", [
          actors.student.id,
        ])
      ).rows[0].data;
      const renewed = await approve(
        await pending("student", (await create("student", "monthly")).id),
      );
      assert.equal(
        Date.parse(renewed.granted_expires_at) -
          Date.parse(lifecycle.granted_expires_at),
        30 * 86400000,
      );
      const after = (await request("student", "/api/retail-learning")).body
        .context;
      assert.equal(after.questionsUsed, before.questionsUsed);
      assert.deepEqual(
        (
          await q("select data from public.users where id=$1", [
            actors.student.id,
          ])
        ).rows[0].data,
        profile,
      );
      assert.ok(
        (
          await q(
            "select count(*)::int n from retail_private.attempts where user_id=$1",
            [actors.student.id],
          )
        ).rows[0].n > 0,
      );
    },
  );
  await check(
    "temporary passes are not purchased rights; checkout enrollment prevents new Trust Pass with display off",
    async () => {
      assert.equal(
        (await request("temporary", "/api/retail-learning")).body.context
          .entitlement.tier,
        "basic",
      );
      const before = (
        await q("select data from public.users where id=$1", [
          actors.temporary.id,
        ])
      ).rows[0].data;
      const receipt = "synthetic-pass-" + randomUUID();
      await q(
        "insert into public.verification_requests(id,data) values($1,$2)",
        [
          receipt,
          {
            userId: actors.temporary.id,
            status: "pending",
            planId: "monthly",
            amount: 2500,
            receiptUrl: "synthetic://receipt",
          },
        ],
      );
      await q(
        "update retail_private.accounts set enabled=false where user_id=$1",
        [actors.temporary.id],
      );
      const pass = await request("temporary", "/api/subscription/trust-pass", {
        requestId: receipt,
      });
      assert.equal(pass.status, 200);
      const result = pass.body;
      assert.equal(result.granted, false);
      assert.equal(result.reason, "checkout-enrolled");
      assert.deepEqual(
        (
          await q("select data from public.users where id=$1", [
            actors.temporary.id,
          ])
        ).rows[0].data,
        before,
      );
      await q(
        "update retail_private.accounts set enabled=true where user_id=$1",
        [actors.temporary.id],
      );
      const purchase = await approve(
        await pending("temporary", (await create("temporary")).id),
      );
      assert.ok(
        Date.parse(purchase.granted_expires_at) <
          Date.now() + 7 * 86400000 + 60000,
      );
      const legacyReceipt = "synthetic-legacy-pass-" + randomUUID();
      await q(
        "insert into public.verification_requests(id,data) values($1,$2)",
        [
          legacyReceipt,
          {
            userId: actors.legacy.id,
            status: "pending",
            planId: "monthly",
            amount: 2500,
            receiptUrl: "synthetic://receipt",
          },
        ],
      );
      const legacyPass = await request(
        "legacy",
        "/api/subscription/trust-pass",
        { requestId: legacyReceipt },
      );
      assert.equal(legacyPass.status, 200);
      assert.equal(legacyPass.body.granted, true);
    },
  );
  await check(
    "existing finite purchased rights extend uncapped and permanent access is not resold or shortened",
    async () => {
      const before = (
        await q("select data from public.users where id=$1", [actors.paid.id])
      ).rows[0].data;
      const approved = await approve(
        await pending("paid", (await create("paid")).id),
      );
      assert.ok(
        Math.abs(
          Date.parse(approved.granted_expires_at) -
            Date.parse(before.proExpiresAt) -
            7 * 86400000,
        ) < 1000,
      );
      assert.equal(
        (await request("paid", "/api/retail-learning")).body.context.entitlement
          .questionLimit,
        null,
      );
      assert.equal(
        (
          await command("permanent", "create", randomUUID(), {
            planId: "annual",
          })
        ).status,
        409,
      );
      assert.equal(
        (
          await q("select data from public.users where id=$1", [
            actors.permanent.id,
          ])
        ).rows[0].data.subscription,
        "lifetime",
      );
    },
  );
  await check(
    "valid licence redemption stacks on checkout access and redemption audit agrees with final grant",
    async () => {
      const initial = await approve(
        await pending("code", (await create("code", "annual")).id),
      );
      const key = await licence("monthly");
      const redeemed = await request("code", "/api/licences/redeem", {
        code: key,
      });
      assert.equal(redeemed.status, 200, JSON.stringify(redeemed.body));
      assert.ok(
        Math.abs(
          Date.parse(redeemed.body.expiresAt) -
            Date.parse(initial.granted_expires_at) -
            30 * 86400000,
        ) < 1000,
      );
      const row = (
        await q(
          "select redeemed_by,expires_granted from public.licence_codes where id=$1",
          [createHash("sha256").update(key).digest("hex")],
        )
      ).rows[0];
      assert.equal(row.redeemed_by, actors.code.id);
      assert.equal(row.expires_granted.toISOString(), redeemed.body.expiresAt);
      assert.equal(
        (await request("code", "/api/licences/redeem", { code: key })).status,
        409,
      );
    },
  );
  await check(
    "legacy pending payment approval stacks checkout time without replacing old receipts",
    async () => {
      const initial = await approve(
        await pending(
          "legacyPayment",
          (await create("legacyPayment", "annual")).id,
        ),
      );
      const id = "synthetic-legacy-payment-" + randomUUID();
      await q(
        "insert into public.verification_requests(id,data) values($1,$2)",
        [
          id,
          {
            userId: actors.legacyPayment.id,
            status: "pending",
            planId: "monthly",
            amount: 2500,
            receiptUrl: "synthetic://original",
          },
        ],
      );
      const legacyApproval = await request(
        "admin",
        "/api/admin/subscriptions",
        { action: "approve", userId: actors.legacyPayment.id, requestId: id },
      );
      assert.equal(
        legacyApproval.status,
        200,
        JSON.stringify(legacyApproval.body),
      );
      assert.equal(legacyApproval.body.emailSent, false);
      const ex = legacyApproval.body.expiresAt;
      assert.ok(
        Math.abs(
          Date.parse(ex) -
            Date.parse(initial.granted_expires_at) -
            30 * 86400000,
        ) < 1000,
      );
      assert.equal(
        (
          await q("select data from public.verification_requests where id=$1", [
            id,
          ])
        ).rows[0].data.receiptUrl,
        "synthetic://original",
      );
    },
  );
  await check(
    "permanent licence redeemed during a pending checkout is preserved on later payment approval",
    async () => {
      await actor("pendingPermanent");
      const pendingOrder = await pending(
        "pendingPermanent",
        (await create("pendingPermanent")).id,
      );
      const key = await licence("lifetime");
      const redeemed = await request(
        "pendingPermanent",
        "/api/licences/redeem",
        { code: key },
      );
      assert.equal(redeemed.status, 200);
      assert.equal(redeemed.body.expiresAt, null);
      const approved = await approve(pendingOrder);
      assert.equal(approved.granted_expires_at, null);
      const ctx = (await request("pendingPermanent", "/api/retail-learning"))
        .body.context;
      assert.equal(ctx.entitlement.planId, "lifetime");
      assert.equal(ctx.entitlement.questionLimit, null);
    },
  );
  await check(
    "profile barrier serializes checkout approval with code redemption and preserves both durations",
    async () => {
      const name = "race",
        o = await pending(name, (await create(name, "term")).id),
        key = await licence("monthly");
      const before = (await request(name, "/api/retail-learning")).body.context
        .entitlement;
      let approval, redemption;
      await lockProfile(name, async (client) => {
        approval = review(o);
        redemption = request(name, "/api/licences/redeem", { code: key });
        await blocked();
        await client.query("commit");
      });
      const a = await approval,
        b = await redemption;
      assert.equal(a.status, 200, JSON.stringify(a.body));
      assert.equal(b.status, 200, JSON.stringify(b.body));
      const ctx = (await request(name, "/api/retail-learning")).body.context;
      const ex = ctx.entitlement.expiresAt;
      const final = typeof ex === "object" ? ex.__ts.s * 1000 : Date.parse(ex);
      const baseline =
        before.tier === "pro" ? Date.parse(before.expiresAt) : Date.now();
      assert.ok(Math.abs(final - baseline - 120 * 86400000) < 3000);
      assert.equal(ctx.entitlement.questionLimit, null);
    },
  );
  await check(
    "live checkout enrollment revocation wins against a blocked payment approval without partial activation",
    async () => {
      const o = await pending("switch", (await create("switch")).id);
      let pendingApproval;
      await lockProfile("switch", async (client) => {
        pendingApproval = review(o);
        await blocked();
        await client.query(
          "update checkout_private.accounts set enabled=false where user_id=$1",
          [actors.switch.id],
        );
        await client.query("commit");
      });
      assert.equal((await pendingApproval).status, 403);
      assert.equal(
        (
          await q("select status from checkout_private.orders where id=$1", [
            o.id,
          ])
        ).rows[0].status,
        "pending_verification",
      );
      assert.equal(
        (
          await q(
            "select count(*)::int n from retail_private.core_grants where checkout_order_id=$1",
            [o.id],
          )
        ).rows[0].n,
        0,
      );
      await q(
        "update checkout_private.accounts set enabled=true where user_id=$1",
        [actors.switch.id],
      );
    },
  );
  await check(
    "desktop/mobile light/dark checkout: no overflow, sticky summary, real progress, remove/replace, persisted status",
    async () => {
      for (const width of [360, 1280])
        for (const theme of ["light", "dark"]) {
          const c = await context("browser", width, theme),
            p = await c.newPage();
          await p.goto(base + "/app/checkout?plan=term");
          await p
            .getByRole("heading", { name: "Choose your learning time" })
            .waitFor();
          assert.equal(
            await p.evaluate(
              () => document.documentElement.scrollWidth > innerWidth,
            ),
            false,
          );
          if (width === 1280)
            assert.equal(
              await p
                .getByRole("complementary", { name: "Subscription summary" })
                .evaluate((e) => getComputedStyle(e).position),
              "sticky",
            );
          await screenshot(p, `selection-${width}-${theme}`);
          await p.getByRole("button", { name: "Continue to payment" }).click();
          await p
            .getByRole("heading", { name: "Your bank transfer details" })
            .waitFor();
          await p.getByLabel("Receipt file").setInputFiles({
            name: "synthetic-receipt.png",
            mimeType: "image/png",
            buffer: png,
          });
          await p.getByAltText("Selected receipt preview").waitFor();
          await p.getByRole("button", { name: "Remove receipt" }).click();
          assert.equal(
            await p.getByAltText("Selected receipt preview").count(),
            0,
          );
          await p.getByLabel("Receipt file").setInputFiles({
            name: "synthetic-preview.pdf",
            mimeType: "application/pdf",
            buffer: pdf,
          });
          const pdfCanvas = p.getByRole("img", {
            name: "Rendered PDF receipt preview",
          });
          await p.locator('canvas[data-ready="true"]').waitFor();
          assert.ok(
            await pdfCanvas.evaluate((c) => {
              const data = c
                .getContext("2d")
                .getImageData(0, 0, c.width, c.height).data;
              let ink = 0;
              for (let i = 0; i < data.length; i += 4)
                if (
                  data[i + 3] &&
                  data[i] < 200 &&
                  data[i + 1] < 200 &&
                  data[i + 2] < 200
                )
                  ink++;
              return ink > 100;
            }),
            "PDF preview contains rendered document ink",
          );
          await screenshot(p, `pdf-preview-${width}-${theme}`);
          await p.getByRole("button", { name: "Remove receipt" }).click();
          assert.equal(await pdfCanvas.count(), 0);
          await p.getByLabel("Receipt file").setInputFiles({
            name: "synthetic-replacement.png",
            mimeType: "image/png",
            buffer: png,
          });
          await screenshot(p, `receipt-${width}-${theme}`);
          await p.evaluate(() => {
            window.__uploadProgress = [];
            const send = XMLHttpRequest.prototype.send;
            XMLHttpRequest.prototype.send = function (body) {
              this.upload.addEventListener("progress", (e) =>
                window.__uploadProgress.push({
                  loaded: e.loaded,
                  total: e.total,
                  computable: e.lengthComputable,
                }),
              );
              return send.call(this, body);
            };
          });
          await p
            .getByRole("button", { name: "Submit receipt for verification" })
            .click();
          await p.getByText("Pending verification", { exact: true }).waitFor();
          assert.ok(
            (await p.evaluate(() => window.__uploadProgress)).some(
              (e) => e.computable && e.loaded > 0 && e.loaded <= e.total,
            ),
            "Native upload progress reflects actual transmitted bytes",
          );
          await p.reload();
          await p.getByText("Pending verification", { exact: true }).waitFor();
          assert.equal(
            await p
              .getByRole("heading", { name: "Welcome to AeroLearn Pro" })
              .count(),
            0,
          );
          await screenshot(p, `pending-${width}-${theme}`);
          await c.close();
        }
    },
  );
  await check(
    "confirmed success screen: once-only celebration, repeat visit suppressed, reduced motion respected",
    async () => {
      const o = await approve(
        await pending("browser", (await create("browser")).id),
      );
      const c = await context("browser", 1280, "light", "no-preference"),
        p = await c.newPage();
      await p.goto(`${base}/app/checkout/orders/${o.id}?success=false`);
      await p
        .getByRole("heading", { name: "Welcome to AeroLearn Pro" })
        .waitFor();
      await p.locator(".checkout-celebrate").waitFor();
      await screenshot(p, "approved-desktop-light");
      await p.reload();
      await p.getByRole("heading", { name: "Payment approved" }).waitFor();
      assert.equal(await p.locator(".checkout-celebrate").count(), 0);
      await c.close();
      const next = await approve(
        await pending("browser", (await create("browser")).id),
      );
      const m = await context("browser", 360, "dark", "reduce"),
        mp = await m.newPage();
      const claimed = mp.waitForResponse(
        (r) =>
          r.url().endsWith("/api/checkout") && r.request().method() === "POST",
      );
      await mp.goto(`${base}/app/checkout/orders/${next.id}`);
      await mp
        .getByRole("heading", { name: "Welcome to AeroLearn Pro" })
        .waitFor();
      assert.equal((await claimed).status(), 200);
      assert.equal(await mp.locator(".checkout-confetti").count(), 0);
      await screenshot(mp, "approved-mobile-dark");
      await m.close();
      assert.equal(
        (await command("browser", "claim_welcome", next.id)).body.celebrate,
        false,
      );
    },
  );
  await check(
    "URL success flags and a pending upload cannot manufacture the welcome screen",
    async () => {
      const o = await create("browser");
      const c = await context("browser"),
        p = await c.newPage();
      await p.goto(
        `${base}/app/checkout/orders/${o.id}?success=true&status=approved`,
      );
      await p
        .getByRole("heading", { name: "Your bank transfer details" })
        .waitFor();
      assert.equal(
        await p
          .getByRole("heading", { name: "Welcome to AeroLearn Pro" })
          .count(),
        0,
      );
      await c.close();
    },
  );
  await check(
    "payment administrator browser rejection and approval use authenticated review API",
    async () => {
      let o = await pending("browser", (await create("browser")).id);
      const c = await context("admin"),
        p = await c.newPage();
      await p.goto(base + "/admin/payments");
      await p
        .getByRole("heading", { name: "Payment review", exact: true })
        .waitFor();
      const card = p
        .locator("section")
        .filter({ has: p.getByText(o.reference, { exact: true }) });
      await card
        .getByLabel("Explanation for the learner")
        .fill("Synthetic bank amount is unreadable. Please replace.");
      await card
        .getByRole("button", { name: "Reject with explanation" })
        .click();
      await card.getByText("Rejected", { exact: true }).waitFor();
      o = await pending("browser", o.id);
      await p.getByRole("button", { name: "Refresh queue" }).click();
      const updated = p
        .locator("section")
        .filter({ has: p.getByText(o.reference, { exact: true }) });
      await updated.getByRole("combobox").selectOption("approve");
      await updated.getByLabel("Verified amount (NGN)").fill("800");
      await updated
        .getByLabel("Verified bank transaction reference")
        .fill("SYNTHETIC-BROWSER-" + randomUUID());
      await updated
        .getByRole("button", { name: "Approve verified payment" })
        .click();
      await updated.getByText("Approved", { exact: true }).first().waitFor();
      await updated.screenshot({
        path: `${evidence}/administrator-review.png`,
      });
      assert.equal((await order("browser", o.id)).status, "approved");
      await c.close();
    },
  );
  await check(
    "same-account token refresh preserves selection; account switch clears private receipt/order and ignores delayed response",
    async () => {
      const o = await create("browser");
      const c = await context("browser"),
        p = await c.newPage();
      await p.addInitScript(
        ({ owner, marker }) => {
          const realFetch = window.fetch.bind(window);
          const state = (window.__checkoutPrivacy = {
            hold: false,
            started: false,
            completed: false,
            privateAtOtherRequest: [],
            release: null,
          });
          window.fetch = async (input, options = {}) => {
            const url = new URL(
              input instanceof Request ? input.url : String(input),
              location.href,
            );
            const token = new Headers(options.headers || {})
              .get("authorization")
              ?.replace(/^Bearer /, "");
            let uid;
            try {
              uid = JSON.parse(
                atob(
                  token.split(".")[1].replaceAll("-", "+").replaceAll("_", "/"),
                ),
              ).sub;
            } catch {}
            if (url.pathname === "/api/checkout" && uid && uid !== owner)
              state.privateAtOtherRequest.push(
                document.body.textContent.includes(marker),
              );
            const response = await realFetch(input, options);
            if (
              url.pathname === "/api/checkout" &&
              uid === owner &&
              state.hold &&
              (!options.method || options.method === "GET")
            ) {
              const body = await response.text();
              state.started = true;
              // Deliberately ignore AbortSignal after the real authorized response.
              await new Promise((resolve) => {
                state.release = resolve;
              });
              state.completed = true;
              return new Response(body, {
                status: response.status,
                headers: response.headers,
              });
            }
            return response;
          };
        },
        { owner: actors.browser.id, marker: o.reference },
      );
      await p.goto(`${base}/app/checkout/orders/${o.id}`);
      await p.getByText(o.reference, { exact: true }).waitFor();
      await p.getByLabel("Receipt file").setInputFiles({
        name: "private-synthetic.pdf",
        mimeType: "application/pdf",
        buffer: pdf,
      });
      const refreshed = ok(
        await actors.browser.client.auth.refreshSession(),
      ).session;
      async function change(session, event) {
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
      await change(refreshed, "TOKEN_REFRESHED");
      await p
        .getByRole("img", { name: "Rendered PDF receipt preview" })
        .waitFor();
      await p.evaluate(() => {
        window.__checkoutPrivacy.hold = true;
      });
      await p.waitForFunction(() => window.__checkoutPrivacy.started);
      await change(actors.other.session, "SIGNED_IN");
      await p
        .getByRole("alert")
        .filter({ hasText: "unavailable for your account" })
        .waitFor();
      assert.equal(await p.getByText(o.reference, { exact: true }).count(), 0);
      assert.equal(
        await p
          .getByRole("img", { name: "Rendered PDF receipt preview" })
          .count(),
        0,
      );
      await p.evaluate(() => window.__checkoutPrivacy.release());
      await p.waitForFunction(() => window.__checkoutPrivacy.completed);
      assert.equal(await p.getByText(o.reference, { exact: true }).count(), 0);
      assert.ok(
        (
          await p.evaluate(() => window.__checkoutPrivacy.privateAtOtherRequest)
        ).every((v) => !v),
      );
      assert.equal((await order("browser", o.id)).id, o.id);
      await c.close();
    },
  );
  await verifyCheckoutReviewCorrections({
    base,
    env,
    pool,
    actors,
    actor,
    request,
    create,
    pending,
    review,
    upload,
    order,
    context,
    check,
  });
  await check(
    "default-off and hosted environment fail closed with no payment mutation",
    async () => {
      await stop();
      await start({ CHECKOUT_PREVIEW_ENABLED: "false" });
      assert.equal((await request("student")).status, 404);
      assert.equal(
        (
          await request("student", "/api/checkout", {
            action: "create",
            orderId: randomUUID(),
            planId: "weekly",
          })
        ).status,
        404,
      );
      // Next can stream a 200 shell before notFound. Assert visible closure,
      // absence of checkout controls and zero payment API reads in Chromium.
      const closed = await context("admin");
      const page = await closed.newPage(),
        paymentReads = [];
      page.on("request", (r) => {
        if (new URL(r.url()).pathname.startsWith("/api/checkout"))
          paymentReads.push(r.url());
      });
      for (const path of [
        "/app/checkout",
        `/app/checkout/orders/${randomUUID()}`,
        "/admin/payments",
      ]) {
        await page.goto(base + path);
        await page.getByRole("heading", { name: "404", exact: true }).waitFor();
        assert.equal(
          await page.locator("[data-testid=secure-checkout]").count(),
          0,
        );
        assert.equal(
          await page
            .getByRole("heading", { name: "Payment review", exact: true })
            .count(),
          0,
        );
      }
      assert.deepEqual(paymentReads, []);
      await closed.close();
      await stop();
      await start({ VERCEL_ENV: "preview" });
      assert.equal((await request("student")).status, 404);
      await stop();
    },
  );
  const flow = (
    await q(
      "select checkout_private.order_json(o) as order_record from checkout_private.orders o where user_id=$1 order by created_at",
      [actors.student.id],
    )
  ).rows.map((r) => r.order_record);
  writeFileSync(
    evidence + "/lifecycle.json",
    JSON.stringify(
      {
        syntheticOnly: true,
        orders: flow,
        preservedLearning: (
          await q(
            "select data->'coins' as coins,data->'xp' as xp,data->'inventory' as inventory from public.users where id=$1",
            [actors.student.id],
          )
        ).rows[0],
      },
      null,
      2,
    ) + "\n",
  );
  rmSync(evidence + "/failure.txt", { force: true });
  assert.deepEqual(pageErrors, []);
  assert.deepEqual(external, []);
  writeFileSync(
    evidence + "/results.json",
    JSON.stringify(
      {
        syntheticOnly: true,
        backend: "loopback Supabase 59321",
        application: "optimized Next loopback 4336",
        checks,
        externalRequests: external,
        pageErrors,
        openIndependentReleaseGates: ["R38", "L01", "L09", "L10"],
      },
      null,
      2,
    ) + "\n",
  );
  console.log(
    `Checkout: ${checks.length} authenticated integration/browser groups passed; no provider calls or real payments.`,
  );
} catch (e) {
  writeFileSync(evidence + "/failure.txt", String(e.stack) + "\n" + logs);
  throw e;
} finally {
  await browser?.close();
  await stop();
  await pool.end();
}
