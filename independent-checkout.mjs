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
  const copyFields = ["bank","account name","account number","exact amount","order reference"];
  assert.equal((await config("Acceptance Two")).status,200);
  const syntheticPayment = await create("other","term");
  const orderUrl = base+"/app/checkout/orders/"+syntheticPayment.id;
  const openPayment = async (width, kind) => {
    const cx=await context("other",width,width===1280?"light":"dark");
    await cx.grantPermissions(["clipboard-read","clipboard-write"],{origin:base});
    if(kind) await cx.addInitScript((kind)=>{
      if(kind==="missing") Object.defineProperty(navigator,"clipboard",{configurable:true,value:undefined});
      else {
        const clip=navigator.clipboard, write=clip.writeText.bind(clip);
        window.qaBlockCopy=true;
        Object.defineProperty(clip,"writeText",{configurable:true,value:(value)=>window.qaBlockCopy?Promise.reject(new DOMException("Synthetic denied write","NotAllowedError")):write(value)});
      }
    },kind);
    const p=await cx.newPage(); await p.goto(orderUrl);
    await p.getByRole("heading",{name:"Your bank transfer details"}).waitFor();
    return [cx,p];
  };
  const copyButton=(p,label)=>p.getByRole("button",{name:"Copy "+label,exact:true});
  const shown=async (b)=> (await b.locator("..").locator("span").first().innerText()).trim();
  const statusFor=async(p,b)=>p.locator('[id='+JSON.stringify(await b.getAttribute("aria-describedby"))+']');
  const expectedFields={
    bank:"Synthetic Acceptance Two", "account name":"Synthetic AeroLearn Acceptance",
    "account number":"0000000000","exact amount":"₦4,000","order reference":syntheticPayment.reference,
  };
  await verify("CB3",async()=>{
    const result=[];
    for(const width of [1280,360]){
      const [cx,p]=await openPayment(width,"missing");
      try{
        await p.evaluate(()=>{const input=document.createElement("input");input.id="qa-local-paste";input.setAttribute("aria-label","Local QA paste target");document.body.append(input);});
        let equals=0;
        for(const label of ["account number","exact amount","order reference"]){
          const b=copyButton(p,label); await b.click();
          const field=p.getByRole("textbox",{name:new RegExp("^"+label+" for manual copying$","i")});
          await field.focus();
          assert.equal(await field.evaluate(e=>e.selectionEnd-e.selectionStart),expectedFields[label].length);
          await p.keyboard.press("Control+c");
          const target=p.locator("#qa-local-paste");
          await target.fill("");await target.focus();await p.keyboard.press("Control+v");
          assert.equal(await target.inputValue(),expectedFields[label]);equals++;
        }
        assert.equal((await order("other",syntheticPayment.id)).status,"awaiting_payment");
        result.push({width,keyboardClipboardPasteMatches:equals,nativeMobileMenuObserved:false,noTransfer:true});
      } finally {await cx.close();}
    }
    return result;
  });
  await verify("CB4",async()=>{
    const result=[];
    for(const width of [320,360,1280]){
      const [cx,p]=await openPayment(width,"missing");
      try{
        const b=copyButton(p,"order reference"), status=await statusFor(p,b);
        await b.focus(); await b.press("Space");await status.getByText(/copying is unavailable/i).waitFor({timeout:4000});
        assert.equal(await b.evaluate(e=>document.activeElement===e),true);
        const field=p.getByRole("textbox",{name:/^order reference for manual copying$/i});
        await p.keyboard.press("Tab");
        assert.equal(await field.evaluate(e=>document.activeElement===e),true);
        assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
        result.push({width,focusRetained:true,manualFieldNextInTabOrder:true,overflow:false,actualScreenReaderObserved:false});
      }finally {await cx.close();}
    }
    return result;
  });
  await verify("B01/B02 buyer surfaces",async()=>{
    const cx=await context("other",1280), p=await cx.newPage();
    try{
      await p.goto(base+"/app/upgrade");
      const plans={"Weekly":"800","Monthly":"2,500","Term":"4,000","Annual":"15,000"};
      const t=await p.locator("body").innerText();
      for(const [title,price] of Object.entries(plans)) {assert.ok(t.includes(title));assert.ok(t.includes(price));}
      assert.match(t,/Basic/);assert.match(t,/Free/i);
      const shop=await request("permanent");assert.equal(shop.body.access.tier,"pro");
      const row=(await q("select data from public.users where id=$1",[actors.permanent.id])).rows[0].data;
      assert.equal(row.subscription,"lifetime");assert.equal(row.proExpiresAt,null);
      return {signedInDisplayedPaidPrices:true,freeBasicVisible:true,legacyLifetimeAccessPreserved:true,allCommercialPathwaysNotAssessed:true};
    } finally { await cx.close(); }
  });
  await verify("B04/B11 login and rejection continuity",async()=>{
    const before=await pending("switch",(await create("switch","monthly")).id);
    const rejected=await review(before,"reject");assert.equal(rejected.status,200);
    const cx=await context("switch",360,"dark","reduce",false), p=await cx.newPage();
    try{
      await p.goto(base+"/auth/login");
      await p.locator("#email").fill(actors.switch.email);
      await p.locator("#password").fill(actors.switch.password);
      await p.locator('button[type=submit]').click();
      await p.waitForURL(u=>!u.pathname.startsWith("/auth/"),{timeout:12000});
      await p.goto(base+"/app/checkout/orders/"+before.id);
      await p.getByText("Synthetic receipt is unreadable. Please replace it.",{exact:true}).waitFor({timeout:5000});
      const after=await order("switch",before.id);
      assert.deepEqual([after.id,after.reference,after.current_receipt,after.status,after.access.tier],[before.id,before.reference,before.current_receipt,"rejected","basic"]);
      assert.equal(after.decisions.length,1);
      const original=after.current_receipt;
      await p.getByLabel("Receipt file").setInputFiles({name:"synthetic-new.png",mimeType:"image/png",buffer:png});
      await p.getByRole("button",{name:"Submit receipt for verification"}).click();
      await p.getByText("Pending verification",{exact:true}).waitFor({timeout:6500});
      const resubmitted=await order("switch",before.id);
      assert.notEqual(resubmitted.current_receipt,original);assert.equal(resubmitted.receipts.length,2);
      assert.equal(resubmitted.access.tier,"basic");
      assert.equal((await q("select count(*)::int n from checkout_private.orders where user_id=$1",[actors.switch.id])).rows[0].n,1);
      return {interactiveLogin:true,sameOrder:true,mobileRejectionVisible:true,mobileResubmission:true,privatePriorDecisionPreserved:true,duplicateOrder:false};
    } finally { await cx.close(); }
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
      await row.getByText("Payment approved",{exact:true}).waitFor({timeout:6000});
      after=await order("code",ref);
      const decisions=after.decisions.filter(d=>d.decision==="approve");
      assert.equal(decisions.length,1);assert.ok(!Number.isNaN(Date.parse(decisions[0].created_at)));
      assert.equal(after.access.tier,"pro");
      const grants=(await q("select count(*)::int n from retail_private.core_grants where checkout_order_id=$1",[ref])).rows[0].n;
      assert.equal(grants,1);
      return {operatorViewShowsAmountDurationAndCurrentReceipt:true,blankConfirmationNoApproval:true,mismatchNoGrant:true,successfulApprovalOneAuditAndGrant:true,auditHasTimestamp:true,realBankVerificationPerformed:false};
    } finally { await cx.close(); }
  });
  await verify("B05 receipt retry",async()=>{
    const o=await create("legacyPayment","weekly");
    const cx=await context("legacyPayment",360,"dark"), p=await cx.newPage();
    try{
      await p.goto(base+"/app/checkout/orders/"+o.id);
      await p.getByRole("heading",{name:"Your bank transfer details"}).waitFor();
      const locator=p.getByLabel("Receipt file");
      const submit=p.getByRole("button",{name:"Submit receipt for verification"});
      await locator.setInputFiles({name:"synthetic.txt",mimeType:"text/plain",buffer:Buffer.from("Ordinary unsupported synthetic text")});
      await p.getByRole("alert").filter({hasText:/png|jpeg|webp|pdf|file/i}).waitFor({timeout:5000});
      assert.equal((await order("legacyPayment",o.id)).receipts.length,0);
      await locator.setInputFiles({name:"synthetic.png",mimeType:"image/png",buffer:png});
      let simulated=0;
      await p.route("**/api/checkout/orders/*/receipt",async route=>{
        if (route.request().method()!=="POST") return route.fallback();
        simulated++;
        if(simulated===1) {await delay(700);return route.abort("failed");}
        return route.fallback();
      });
      await submit.click();
      await p.getByRole("button",{name:/Securing your receipt/}).waitFor({timeout:4000});
      await p.getByRole("alert").filter({hasText:/upload|receipt|fetch|network/i}).waitFor({timeout:5500});
      assert.equal((await order("legacyPayment",o.id)).receipts.length,0);
      await submit.click();
      await p.getByText("Pending verification",{exact:true}).waitFor({timeout:6500});
      const pending=await order("legacyPayment",o.id);
      assert.equal(pending.receipts.length,1);assert.equal(pending.access.tier,"basic");
      return {unsupportedFormatFeedback:true,uploadBusyState:true,interruptedBeforeStorage:true,retryRevisions:1,tier:"basic",uploadCalls:simulated};
    }finally {await cx.close();}
  });
  await verify("B09 synchronized duplicate completion",async()=>{
    const o=await pending("race",(await create("race","weekly")).id);
    const locker=await pool.connect();let gateHeld=false, overlapping=0, a, b;
    try{
      await locker.query("begin");gateHeld=true;
      await locker.query("select id from public.users where id=$1 for update",[actors.race.id]);
      const decisionId=randomUUID(), fields={verifiedAmount:800,transactionReference:"SYNTHETIC-"+randomUUID()};
      a=review(o,"approve",fields,"admin",decisionId);
      b=review(o,"approve",fields,"admin",decisionId);
      // Both ordinary approval requests must be live at the DB barrier before release.
      for(let i=0;i<60;i++){
        const qv=await q("select count(*)::int n from pg_stat_activity where pid<>pg_backend_pid() and wait_event_type='Lock' and query ilike '%checkout_command%'");
        overlapping=qv.rows[0].n;if(overlapping>=2)break;
        await delay(50);
      }
      await locker.query("rollback");gateHeld=false;
      const result=await Promise.all([a,b]);assert.deepEqual(result.map(x=>x.status),[200,200]);
      const grant=await q("select count(*)::int n from retail_private.core_grants where checkout_order_id=$1",[o.id]);
      const audit=await q("select count(*)::int n,bool_and(reviewer_id=$2) as actor_ok from checkout_private.decisions where order_id=$1 and decision='approve'",[o.id,actors.admin.id]);
      assert.equal(grant.rows[0].n,1);assert.equal(audit.rows[0].n,1);assert.equal(audit.rows[0].actor_ok,true);
      return {responses:result.map(x=>x.status),waitingCheckoutDatabaseBackends:overlapping,distinctTransactionsOverlap:overlapping>=2,verifiedActor:true,grants:1,approvals:1,crossInstitutionNotReverified:true};
    }finally {if(gateHeld) await locker.query("rollback");locker.release();await Promise.allSettled([a,b]);}
  });
  console.log("INDEPENDENT_GROUPS "+JSON.stringify(output));
} catch(e) {
  console.log("SETUP_OR_CASCADE_FAILURE "+e.name+" "+String(e.message).slice(0,260));
  process.exitCode=1;
} finally { await browser?.close(); await stop(); await pool.end(); }

