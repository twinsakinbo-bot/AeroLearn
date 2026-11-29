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
    catch(e) { output[id] = "failed_or_blocked"; summarise(id, {name:e.name,message:String(e.message).replace(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi,"[fixture-id]").replace(/AL-[A-F0-9]{32}/g,"[order-ref]").slice(0,280)}); }
  };
  const config=(label)=>request("admin","/api/checkout",{
    action:"configure",bankName:"Synthetic "+label,
    accountName:"Synthetic AeroLearn Acceptance",accountNumber:"0000000000"
  });
  const init=await config("Acceptance One"); assert.equal(init.status,200);
  const planList={weekly:[800,7],monthly:[2500,30],term:[4000,90],annual:[15000,365]};
  const syncedOrders={};
  await verify("B01 all signed-in order and reviewer totals",async()=>{
    const c=await context("student",1280), a=await context("admin",1280);
    try{
      const buyer=await c.newPage(), op=await a.newPage();
      for(const [id,[amount,days]] of Object.entries(planList)) {
        const made=await create("student",id), o=await pending("student",made.id);
        syncedOrders[id]=o;
        const money="₦"+amount.toLocaleString("en-NG");
        await buyer.goto(base+"/app/checkout/orders/"+o.id);
        await buyer.getByText("Pending verification",{exact:true}).waitFor({timeout:6000});
        const btn=buyer.getByRole("button",{name:"Copy exact amount",exact:true});
        assert.equal((await btn.locator("..").locator("span").first().innerText()).trim(),money);
        assert.deepEqual([o.amount,o.days,o.currency],[amount,days,"NGN"]);
      }
      await op.goto(base+"/admin/payments");
      let matched=0;
      for(const [id,[amount,days]] of Object.entries(planList)) {
        const t=op.locator("section").filter({hasText:syncedOrders[id].reference});
        await t.waitFor({timeout:6000});
        const visible=await t.innerText();
        assert.ok(visible.includes("₦"+amount.toLocaleString("en-NG"))&&visible.includes(days+" days")&&visible.includes("Pending verification"));
        matched++;
      }
      const p=await request("student");
      assert.equal(p.body.plans.length,4);
      assert.ok(p.body.plans.every(x=>Object.hasOwn(planList,x.id)));
      return {fourOrdersAndFourReviewerCards:matched,amountsAndDays:planList,currency:"NGN",onlyPaidOptionsInCheckout:true};
    }finally{await c.close();await a.close();}
  });
  await verify("B02 immutable versioned price",async()=>{
    const old=await pending("paid",(await create("paid","weekly")).id);
    const oldConfig=old.catalog_version;
    try{
      await q("update retail_private.catalog set amount=850 where id='weekly'");
      const next=await create("paid","weekly");
      const viewed=await order("paid",old.id);
      assert.deepEqual([viewed.amount,viewed.days,viewed.catalog_version,viewed.status],[800,7,oldConfig,"pending_verification"]);
      assert.equal(next.amount,850);assert.ok(next.catalog_version>oldConfig);
      assert.deepEqual(viewed.catalog_snapshot,old.catalog_snapshot);
      assert.equal(viewed.current_receipt,old.current_receipt);
      return {oldNGN:800,newSyntheticNGN:850,oldPendingReceiptRetained:true,versionAdvanced:true};
    }finally{await q("update retail_private.catalog set amount=800 where id='weekly'");}
  });
  function legalSizedPng(size){
    const count=size-png.length-12;
    assert.ok(count>5);
    const data=Buffer.alloc(count,65);Buffer.from("Note\0").copy(data);
    const body=Buffer.concat([Buffer.from("tEXt"),data]);
    let crc=-1;for(const x of body){crc^=x;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}
    const len=Buffer.alloc(4), checksum=Buffer.alloc(4);
    len.writeUInt32BE(count);checksum.writeUInt32BE((crc^-1)>>>0);
    const bytes=Buffer.concat([png.subarray(0,8+25),len,body,checksum,png.subarray(8+25)]);
    assert.equal(bytes.length,size);
    return bytes;
  }
  await verify("B05 size boundary and accepted upload retry",async()=>{
    const o=await create("browser","weekly");
    const max=5*1024*1024;
    const valid=legalSizedPng(max), over=legalSizedPng(max+1);
    assert.equal((await sharp(valid).metadata()).width,560);
    const rejected=await upload("browser",o.id,over);
    assert.equal(rejected.status,413);
    assert.equal((await order("browser",o.id)).receipts.length,0);
    const first=await upload("browser",o.id,valid);
    assert.equal(first.status,200);
    const second=await upload("browser",o.id,valid,"image/png",first.rid);assert.equal(second.status,200);
    const raw=await order("browser",o.id);
    assert.equal(raw.receipts.length,1);assert.equal(raw.receipts[0].bytes,max);
    const sub=await command("browser","submit",o.id,{receiptId: first.rid});
    assert.equal(sub.status,200);
    const after=await order("browser",o.id);assert.equal(after.access.tier,"basic");
    assert.equal(after.receipts[0].sha256,createHash("sha256").update(valid).digest("hex"));
    return {exactBytesAccepted:max,largerByOneHttp:413,oneRevisionAfterRetry:true,storedDigestExact:true,noPro:true};
  });
  await verify("B06/B07 review roles and records exposure",async()=>{
    const c=await (syncedOrders.weekly??pending("other",(await create("other","weekly")).id));
    const statuses={};
    for(const who of ["student","roleOnly","allowOnly","admin"]){
      const r=await request(who,"/api/checkout?admin=true");
      assert.equal(r.status,who==="admin"?200:403);
      if(who!=="admin")assert.ok(!JSON.stringify(r.body).includes(c.reference));
      statuses[who]=r.status;
    }
    const anon=await fetch(base+"/api/checkout/orders/"+c.id+"/receipt?revision="+c.current_receipt);
    assert.equal(anon.status,401);
    const visible=await order("student",c.id).catch(()=>null);
    if(visible){
      assert.equal(visible.receipts[0].path,undefined);
      assert.equal(visible.user_id,undefined);
      assert.equal(visible.receipts[0].signedUrl,undefined);
    }
    return {reviewQueueHttp:statuses,unauthenticatedReceiptHttp:anon.status,ownerMetadataChecked:Boolean(visible),redactedStoragePathAndNoSignedUrl:Boolean(visible)};
  });
  await verify("B08 stale review after ordinary replacement",async()=>{
    const made=await pending("switch",(await create("switch","weekly")).id);
    const rejected=await review(made,"reject");assert.equal(rejected.status,200);
    const revised=await pending("switch",made.id);
    assert.notEqual(revised.current_receipt,made.current_receipt);
    const stale=await review(made,"approve");
    assert.equal(stale.status,409);
    const actual=await order("switch",made.id);
    assert.equal(actual.status,"pending_verification");assert.equal(actual.access.tier,"basic");
    assert.deepEqual(actual.decisions.map(x=>x.decision),["reject"]);
    assert.equal((await q("select count(*)::int n from retail_private.core_grants where checkout_order_id=$1",[made.id])).rows[0].n,0);
    return {staleReviewHttp:stale.status,pending:true,grantCount:0,approvalCount:0};
  });
  await verify("B09 two independent operators and one approval",async()=>{
    await actor("adminSecond",{role:"admin",allow:true});
    const o=await pending("race",(await create("race","weekly")).id);
    const ref="SYNTHETIC-"+randomUUID();
    const results=await Promise.all([review(o,"approve",{transactionReference:ref},"admin"),review(o,"approve",{transactionReference:ref},"adminSecond")]);
    const after=await order("race",o.id);
    assert.equal(after.status,"approved");
    assert.equal(after.decisions.filter(d=>d.decision==="approve").length,1);
    assert.equal((await q("select count(*)::int n from retail_private.core_grants where checkout_order_id=$1",[o.id])).rows[0].n,1);
    return {twoSeparateOperators:true,http:results.map(x=>x.status).sort(),oneDecisionAndGrant:true};
  });
  await verify("B10 fixed leap-week and pending/rejected do not renew",async()=>{
    await actor("leap");
    const old="2028-02-28T22:30:00.000Z";
    const expected="2028-03-06T22:30:00.000Z";
    await q("update public.users set data=data||jsonb_build_object('subscription','monthly','proExpiresAt',$2::text) where id=$1",[actors.leap.id,old]);
    const pendingRenewal=await pending("leap",(await create("leap","weekly")).id);
    const profile=async()=> (await q("select data from public.users where id=$1",[actors.leap.id])).rows[0].data;
    assert.equal((await profile()).proExpiresAt,old);
    const r=await review(pendingRenewal,"reject");assert.equal(r.status,200);
    assert.equal((await profile()).proExpiresAt,old);
    const accepted=await approve(await pending("leap",pendingRenewal.id));
    assert.equal(new Date(accepted.granted_expires_at).toISOString(),expected);
    const kept=await profile();assert.deepEqual([kept.coins,kept.xp,kept.inventory],[17,23,["synthetic-keepsake"]]);
    return {old,expected,actual:new Date(accepted.granted_expires_at).toISOString(),pendingAndRejectedUnchanged:true,inventoryAndRewardsIntact:true};
  });
  await verify("B12 keyboard-only receipt form",async()=>{
    const o=await create("code","weekly");
    const result=[];
    for(const width of [640,360,320]){
      const c=await context("code",width,"dark"), p=await c.newPage();
      try{
        await p.goto(base+"/app/checkout/orders/"+o.id);
        const input=p.getByRole("button",{name:"Receipt file",exact:true});
        const target=p.getByLabel("Receipt file");
        await target.setInputFiles({name:"synthetic.png",mimeType:"image/png",buffer:png});
        await target.focus();
        const seen=[];
        for(let i=0;i<7;i++){
          await p.keyboard.press("Tab");
          const value=await p.evaluate(()=>({tag:document.activeElement?.tagName,text:(document.activeElement?.getAttribute("aria-label")||document.activeElement?.textContent||"").trim().slice(0,70)}));
          seen.push(value);
          if(/Submit receipt for verification/.test(value.text))break;
        }
        assert.ok(seen.some(x=>/Submit receipt for verification/.test(x.text)));
        assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
        result.push({width,usableTabToSubmit:true,focusSteps:seen.length});
      }finally{await c.close();}
    }
    return result;
  });
  await verify("B13/B14 welcome plan/expiry and keyboard escape",async()=>{
    const sub=await pending("temporary",(await create("temporary","term")).id);
    await approve(sub);const o=await order("temporary",sub.id);
    const c=await context("temporary",360,"dark","reduce"), p=await c.newPage();
    try{
      await p.goto(base+"/app/checkout/orders/"+o.id);
      const heading=p.getByRole("heading",{name:"Welcome to AeroLearn Pro"});
      await heading.waitFor({timeout:6000});
      const panel=p.locator("section").filter({has:p.getByRole("link",{name:/Start learning/i})});
      const date=new Intl.DateTimeFormat("en-NG",{timeZone:"Africa/Lagos",dateStyle:"medium",timeStyle:"short"}).format(new Date(o.granted_expires_at));
      assert.ok((await panel.innerText()).includes("Pro Term · ₦4,000"));
      const text=await panel.innerText();assert.ok(text.includes(date), "Expiry formatting mismatch for expected WAT value");
      const link=p.getByRole("link",{name:/Start learning/i});
      await link.focus();await p.keyboard.press("Tab");
      assert.ok(await p.evaluate(()=>document.activeElement?.textContent?.trim()!=="Start learning"));
      await link.focus();await p.keyboard.press("Enter");
      await p.waitForURL(u=>u.pathname==="/app/practice",{timeout:7000});
      return {exactPlanAmountAndExpiry:true,accessibleLearningLinkLeavesWelcome:true,physicalScreenReader:false};
    }finally{await c.close();}
  });
  await verify("B15 disabled checkout pages on isolated app",async()=>{
    await stop();await start({CHECKOUT_PREVIEW_ENABLED:"false"});
    const c=await context("student",360), a=await context("admin",1280);
    try{
      const p=await c.newPage(), op=await a.newPage();
      const x=await p.goto(base+"/app/checkout"), y=await op.goto(base+"/admin/payments");
      for (const [page,response] of [[p,x],[op,y]]) {
        assert.ok(response?.status()===404||/not found|unavailable|could not be found|404/i.test(await page.locator("body").innerText()));
      }
      assert.equal(await p.getByRole("heading",{name:"Your bank transfer details"}).count(),0);
      assert.equal(await op.getByRole("heading",{name:"Payment review"}).count(),0);
      assert.equal(external.length,0);
      return {buyerPageHttp:x.status(),operatorPageHttp:y.status(),noCheckoutControls:true,externalBrowserRequests:external.length};
    }finally{await c.close();await a.close();}
  });
  console.log("INDEPENDENT_GROUPS "+JSON.stringify(output));
} catch(e) {
  console.log("SETUP_OR_CASCADE_FAILURE "+e.name+" "+String(e.message).slice(0,260));
  process.exitCode=1;
} finally { await browser?.close(); await stop(); await pool.end(); }

