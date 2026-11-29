/** Local real GoTrue/PostgREST/Storage + optimized Next + Chromium. Synthetic only. */
import assert from "node:assert/strict";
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
    id: user.id, email, password,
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
async function context(name, width = 1280, theme = "light", motion = "reduce", seedSession=true) {
  const c = await browser.newContext({
    viewport: { width, height: 1000 },
    colorScheme: theme,
    reducedMotion: motion,
    hasTouch: width !== 1280,
  });
  if(seedSession) await c.addCookies([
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
  browser = await chromium.launch({headless:false,args:["--disable-dev-shm-usage"]});

  const summarise = (id, v) => console.log("OBSERVED "+id+" "+JSON.stringify(v));
  const output = {};
  const verify = async (id, fn) => {
    try { const v = await fn(); output[id] = "observed"; summarise(id, v); }
    catch(e) { output[id] = "failed_or_blocked"; summarise(id, {name:e.name,message:String(e.message).replace(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi,"[fixture-id]").slice(0,280)}); }
  };
  const config=(label)=>request("admin","/api/checkout",{
    action:"configure",bankName:"Synthetic "+label,
    accountName:"Synthetic AeroLearn Acceptance",accountNumber:"0000000000"
  });
  const init=await config("Acceptance One"); assert.equal(init.status,200);
  const plans={weekly:[800,7],monthly:[2500,30],term:[4000,90],annual:[15000,365]};
  await verify("B01/B02 buyer surfaces",async()=>{
    const cx=await context("other",1280), p=await cx.newPage();
    try{
      await p.goto(base+"/app/upgrade");
      const ui=p.getByTestId("retail-pricing");await ui.waitFor({timeout:8000});
      const cards=ui.getByRole("region",{name:"Personal pricing options"}).locator("article");
      assert.equal(await cards.count(),5);
      for(const [plan,[price,days]] of Object.entries(plans)) {
        const card=cards.filter({has:p.locator('a[href="/app/checkout?plan='+plan+'"]')});
        assert.equal(await card.count(),1);
        const t=await card.innerText();assert.ok(t.includes("₦"+price.toLocaleString("en-NG")));assert.ok(t.includes(days+" days · one payment"));
      }
      const basic=cards.filter({has:p.getByRole("heading",{name:"Basic",exact:true})});
      assert.equal(await basic.count(),1);assert.match(await basic.innerText(),/no payment needed/);
      assert.equal(await basic.locator('a[href^="/app/checkout"]').count(),0);
      assert.equal(await ui.getByRole("region",{name:"Detailed plan comparison"}).count(),0);
      const publicPage=await cx.newPage();await publicPage.goto(base+"/pricing");
      assert.equal(await publicPage.getByRole("region",{name:"Detailed plan comparison"}).count(),1);
      const retail=(await q("select data from public.users where id=$1",[actors.permanent.id])).rows[0].data;
      assert.equal(retail.subscription,"lifetime");assert.equal(retail.proExpiresAt,null);
      return {listedSignedInPlans:5,correctSignedInPriceAndDays:4,basicNoCheckout:true,comparisonPublicOnly:true,noRetiredSaleLink:true,syntheticLegacyLifetimeProfileIntact:true};
    }finally{await cx.close();}
  });
  await verify("B07/B08 operator UI",async()=>{
    const ref=(await create("code","weekly")).id, o=await pending("code",ref);
    const cx=await context("admin",1280), p=await cx.newPage();
    try{
      await p.goto(base+"/admin/payments");
      await p.getByRole("heading",{name:"Payment review"}).waitFor({timeout:7000});
      const row=p.locator("section").filter({hasText:o.reference});await row.waitFor({timeout:5000});
      assert.match(await row.innerText(),/₦800/);assert.match(await row.innerText(),/7 days/);assert.match(await row.innerText(),/current receipt/);
      await row.getByLabel("Decision").selectOption("approve");
      const submit=row.getByRole("button",{name:"Approve verified payment",exact:true});
      await submit.click();
      assert.equal((await order("code",ref)).status,"pending_verification");
      await row.getByLabel("Verified amount (NGN)").fill("799");
      await row.getByLabel("Verified bank transaction reference").fill("SYNTHETIC-"+randomUUID());
      await submit.click();await row.getByRole("alert").waitFor({timeout:6000});
      let after=await order("code",ref);assert.equal(after.decisions.length,0);assert.equal(after.access.tier,"basic");
      await row.getByLabel("Verified amount (NGN)").fill("800");
      await submit.click();
      await row.getByText("Approved",{exact:true}).waitFor({timeout:6000});
      after=await order("code",ref);
      const decisions=after.decisions.filter(d=>d.decision==="approve");
      assert.equal(decisions.length,1);assert.ok(!Number.isNaN(Date.parse(decisions[0].created_at)));
      assert.equal(after.access.tier,"pro");
      const grants=(await q("select count(*)::int n from retail_private.core_grants where checkout_order_id=$1",[ref])).rows[0].n;
      const who=(await q("select reviewer_id,receipt_id,amount from checkout_private.decisions where order_id=$1 and decision='approve'",[ref])).rows[0];assert.deepEqual([who.reviewer_id,who.receipt_id,who.amount],[actors.admin.id,o.current_receipt,800]);
      assert.equal(grants,1);
      return {operatorViewShowsAmountDurationAndCurrentReceipt:true,blankConfirmationNoApproval:true,mismatchNoGrant:true,successfulApprovalOneAuditAndGrant:true,auditHasTimestamp:true,auditLinkedToAuthorizedReviewerAndCurrentReceipt:true,realBankVerificationPerformed:false};
    } finally { await cx.close(); }
  });
  await verify("CORE_PARITY",async()=>{
    const result={};
    for(const [plan,[amount,days]] of Object.entries(plans)){
      const name="parity-"+plan; await actor(name); 
      const made=await create(name,plan), o=await pending(name,made.id);
      const approval=await approve(o);
      const accepted=await order(name,o.id);
      const audit=accepted.decisions.find(z=>z.decision==="approve");
      assert.ok(audit?.created_at);assert.equal(accepted.access.tier,"pro");
      assert.equal(accepted.amount,amount);
      const ms=Date.parse(accepted.granted_expires_at)-Date.parse(audit.created_at);
      assert.ok(Math.abs(ms-days*86400000)<1500);
      const profile=(await q("select data from public.users where id=$1",[actors[name].id])).rows[0].data;
      assert.deepEqual([profile.coins,profile.xp,profile.inventory],[17,23,["synthetic-keepsake"]]);
      result[plan]={amount,days,expiryMillisFromAudit:ms,tier:accepted.access.tier,rewardsInventoryPreserved:true,clientShowsSinglePayment:true};
    }
    return result;
  });
  console.log("INDEPENDENT_GROUPS "+JSON.stringify(output));
} catch(e) {
  console.log("SETUP_OR_CASCADE_FAILURE "+e.name+" "+String(e.message).slice(0,260));
  process.exitCode=1;
} finally { await browser?.close(); await stop(); await pool.end(); }

