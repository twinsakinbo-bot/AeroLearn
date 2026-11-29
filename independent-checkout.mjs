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
    hasTouch: width !== 1280,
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
  await verify("B01",async()=>{
    const c=await request("student");
    assert.equal(c.status,200);
    assert.deepEqual(Object.fromEntries(c.body.plans.map(p=>[p.id,[p.amount,p.days]])),plans);
    const observed={};
    for(const [id,[amount,days]] of Object.entries(plans)) {
      const a=await create("student",id);
      assert.deepEqual([a.amount,a.days,a.currency,a.status],[amount,days,"NGN","awaiting_payment"]);
      observed[id]=[a.amount,a.days,a.currency];
    }
    const p=await (await browser.newContext()).newPage(); 
    await p.route("**/*",r=>[base,cfg.API_URL].includes(new URL(r.request().url()).origin)?r.continue():r.abort());
    await p.goto(base+"/pricing"); const body=await p.locator("body").innerText();
    assert.match(body,/Basic/i); assert.match(body,/Free/i);
    for(const amount of ["800","2,500","4,000","15,000"]) assert.ok(body.includes(amount));
    await p.context().close();
    return {basicPubliclyVisible:true,observed};
  });
  await verify("B02",async()=>{
    const old=await create("student","weekly"); assert.equal((await config("Acceptance Two")).status,200);
    const again=await order("student",old.id); 
    assert.deepEqual(again.payment_snapshot,old.payment_snapshot);
    assert.deepEqual([again.amount,again.days],[800,7]);
    const fresh=await create("student","weekly"); assert.notEqual(fresh.payment_snapshot.id,old.payment_snapshot.id);
    const lifetime=await request("permanent"); assert.equal(lifetime.status,200);
    return {priorSnapshotUnchanged:true,newOrderUsesNewSnapshot:true,lifetimeResponse:Object.keys(lifetime.body)};
  });
  const copyFields = ["bank","account name","account number","exact amount","order reference"];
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
  await verify("CB1",async()=>{
    const result=[];
    for(const width of [1280,360]){
      const [cx,p]=await openPayment(width);
      try{
        let equals=0;
        for(const label of copyFields){
          const b=copyButton(p,label), status=await statusFor(p,b);
          assert.equal(await shown(b),expectedFields[label]);
          await p.evaluate(()=>navigator.clipboard.writeText("qa-clipboard-before"));
          if(width===1280){await b.focus();await b.press("Enter");}
          else await b.tap();
          await status.getByText(/copied\./i).waitFor({timeout:4000});
          assert.equal(await p.evaluate(()=>navigator.clipboard.readText()),expectedFields[label]);
          equals++;
        }
        result.push({width,nativeChromiumClipboardMatches:equals,activation:width===1280?"keyboard":"emulated touch"});
      } finally {await cx.close();}
    }
    return result;
  });
  await verify("CB2",async()=>{
    const result=[];
    for(const kind of ["denied","missing"]){
      const [cx,p]=await openPayment(360,kind);
      try{
        const b=copyButton(p,"account number"), status=await statusFor(p,b);
        if(kind==="denied"){
          await p.evaluate(()=>window.qaBlockCopy=false); await b.click(); await status.getByText(/copied\./i).waitFor({timeout:4000});
          await p.evaluate(()=>window.qaBlockCopy=true);
        }
        await b.click(); await status.getByText(/copy failed|copying is unavailable/i).waitFor({timeout:4000});
        assert.ok(!(await status.innerText()).includes("copied."));
        assert.equal(await status.getAttribute("role"),"status");
        assert.equal(await status.getAttribute("aria-live"),"polite");
        assert.equal(await status.getAttribute("aria-atomic"),"true");
        if(kind==="denied"){
          assert.equal(await p.evaluate(()=>navigator.clipboard.readText()),expectedFields["account number"]);
          await p.evaluate(()=>window.qaBlockCopy=false);await b.click();await status.getByText(/copied\./i).waitFor({timeout:4000});
        }
        result.push({kind,visibleFallback:true,liveRegion:true,restoredRealWrite:kind==="denied"});
      } finally {await cx.close();}
    }
    return result;
  });
  await verify("CB3",async()=>{
    const result=[];
    for(const width of [1280,360]){
      const [cx,p]=await openPayment(width,"missing");
      try{
        await p.evaluate(()=>{const input=document.createElement("input");input.id="qa-local-paste";input.setAttribute("aria-label","Local QA paste target");document.body.append(input);});
        let equals=0;
        for(const label of ["account number","exact amount","order reference"]){
          const b=copyButton(p,label); await b.click();
          const field=p.getByRole("textbox",{name:label+" for manual copying",exact:true});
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
        const field=p.getByRole("textbox",{name:"order reference for manual copying",exact:true});
        await p.keyboard.press("Tab");
        assert.equal(await field.evaluate(e=>document.activeElement===e),true);
        assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
        result.push({width,focusRetained:true,manualFieldNextInTabOrder:true,overflow:false,actualScreenReaderObserved:false});
      }finally {await cx.close();}
    }
    return result;
  });
  const synthetic=await create("browser","term");
  const bc=await context("browser",360,"dark","reduce"), bp=await bc.newPage();
  const receiptOrderUrl=base+"/app/checkout/orders/"+synthetic.id;
  await bp.goto(receiptOrderUrl);
  await bp.getByRole("heading",{name:"Your bank transfer details"}).waitFor();
  await verify("B05",async()=>{
    const receipt=bp.getByLabel("Receipt file");
    await receipt.setInputFiles({name:"qa-synthetic.pdf",mimeType:"application/pdf",buffer:pdf});
    const rendered=bp.locator('canvas[data-ready="true"]'); await rendered.waitFor();
    const hasInk=await rendered.evaluate(c=>{
      const data=c.getContext("2d").getImageData(0,0,c.width,c.height).data;
      for(let i=0;i<data.length;i+=4)if(data[i+3]&&data[i]<120&&data[i+1]<120&&data[i+2]<120)return true;
      return false;
    });
    assert.ok(hasInk);await bp.getByRole("button",{name:"Remove receipt"}).click();
    assert.equal(await rendered.count(),0);
    assert.equal((await order("browser",synthetic.id)).receipts.length,0);
    await receipt.setInputFiles({name:"qa-synthetic.png",mimeType:"image/png",buffer:png});
    await bp.getByRole("button",{name:"Submit receipt for verification"}).click();
    await bp.getByText("Pending verification",{exact:true}).waitFor();
    const observed=await order("browser",synthetic.id);
    assert.equal(observed.access.tier,"basic"); assert.equal(observed.receipts.length,1);
    return {pdfPixels:true,removedProofNotUploaded:true,pendingReceipts:1,tier:observed.access.tier};
  });
  await verify("B04",async()=>{
    const prior=await order("browser",synthetic.id);
    await bp.reload(); await bp.getByText("Pending verification",{exact:true}).waitFor();
    const page2=await bc.newPage();await page2.goto("about:blank");await bp.bringToFront();
    assert.equal(bp.url(),receiptOrderUrl); assert.equal((await order("browser",synthetic.id)).status,"pending_verification"); await page2.close();
    assert.equal(prior.access.tier,"basic");
    const fresh=await context("browser",1280), freshPage=await fresh.newPage();
    await freshPage.goto(receiptOrderUrl);await freshPage.getByText("Pending verification",{exact:true}).waitFor();
    const later=await order("browser",synthetic.id);
    assert.deepEqual([later.id,later.reference,later.current_receipt,later.access.tier],[prior.id,prior.reference,prior.current_receipt,"basic"]); 
    assert.equal(later.receipts.length,1);assert.equal(later.decisions.length,0);
    assert.equal((await q("select count(*)::int n from retail_private.core_grants where checkout_order_id=$1",[synthetic.id])).rows[0].n,0);
    await fresh.close();
    return {sameOrderAfterReloadAndTabReturn:true,paymentVerified:false,freshAuthenticatedContext:true,sameReceipt:true,duplicateGrantCount:0};
  });
  await bc.close();
  await verify("B06",async()=>{
    const o=await order("browser",synthetic.id);
    const receipt=(name)=>fetch(base+"/api/checkout/orders/"+o.id+"/receipt?revision="+o.current_receipt,{
      headers:{Authorization:"Bearer "+actors[name].session.access_token}
    });
    const mine=await receipt("browser");assert.equal(mine.status,200);
    assert.match(mine.headers.get("cache-control"),/private.*no-store/);
    assert.deepEqual(Buffer.from(await mine.arrayBuffer()),png);
    const staff=await receipt("admin");assert.equal(staff.status,200);await staff.arrayBuffer();
    const foreign=await receipt("student");assert.equal(foreign.status,403);await foreign.arrayBuffer();
    return {owner:mine.status,operator:staff.status,otherBuyer:foreign.status,cache:"private no-store",retentionPolicyNotRuntimeTested:true};
  });
  const a=await create("student","weekly"), p=await pending("student",a.id);
  let approved;
  await verify("RECEIPT_FORMATS",async()=>{
    const observed={};
    for (const fmt of ["png","jpeg","webp","pdf"]){
      const id=(await create("paid","weekly")).id, type=fmt==="pdf"?"application/pdf":"image/"+fmt;
      const bytes=fmt==="pdf"?pdf:await sharp(png).toFormat(fmt).toBuffer();
      const uploaded=await upload("paid",id,bytes,type);
      assert.equal(uploaded.status,200); 
      const duplicate=await upload("paid",id,bytes,type,uploaded.rid);assert.equal(duplicate.status,200);
      const p=await command("paid","submit",id,{receiptId:uploaded.rid});assert.equal(p.status,200);
      assert.equal(p.body.receipts.length,1);assert.equal(p.body.status,"pending_verification");
      const response=await fetch(base+"/api/checkout/orders/"+id+"/receipt?revision="+uploaded.rid,{headers:{Authorization:"Bearer "+actors.paid.session.access_token}});
      assert.equal(response.status,200);assert.deepEqual(Buffer.from(await response.arrayBuffer()),bytes);
      observed[fmt]={storedOnce:true,matchingOriginalBytes:true,status:p.body.status};
    }
    return observed;
  });
  await verify("B08",async()=>{
    const r=await review(p,"approve",{verifiedAmount:799});
    assert.equal(r.status,409);
    const after=await order("student",a.id);assert.equal(after.status,"pending_verification");
    assert.equal(after.decisions.filter(d=>d.decision==="approve").length,0);
    assert.equal(after.access.tier,"basic");
    return {wrongAmount:r.status,state:after.status,grants:0,successDecisions:0};
  });
  await verify("B07/B09",async()=>{
    const fields={transactionReference:"SYNTHETIC-DAN-"+randomUUID(),verifiedAmount:800}, decisionId=randomUUID();
    const [first,second]=await Promise.all([review(p,"approve",fields,"admin",decisionId),review(p,"approve",fields,"admin",decisionId)]);
    assert.equal(first.status,200);assert.equal(second.status,200);
    approved=await order("student",a.id);
    const grants=(await q("select count(*)::int n from retail_private.core_grants where checkout_order_id=$1",[a.id])).rows[0].n;
    assert.equal(grants,1);assert.equal(approved.status,"approved");
    assert.equal(approved.decisions.filter(d=>d.decision==="approve").length,1);
    return {retryStatuses:[first.status,second.status],grants,approvals:1,tier:approved.access.tier};
  });
  await verify("B10",async()=>{
    assert.ok(approved,"Approval scenario needed");
    const days=30, r=await approve(await pending("student",(await create("student","monthly")).id));
    assert.equal(Date.parse(r.granted_expires_at)-Date.parse(approved.granted_expires_at),days*86400000);
    const old=await create("paid","weekly");
    await q("update public.users set data=data||jsonb_build_object('proExpiresAt',clock_timestamp()-interval '5 minutes') where id=$1",[actors.paid.id]);
    const expired=await approve(await pending("paid",old.id));
    const d=expired.decisions.find(x=>x.decision==="approve");
    const delta=Date.parse(expired.granted_expires_at)-Date.parse(d.created_at);
    assert.ok(Math.abs(delta-7*86400000)<1500);
    return {activeRenewalDays:days,expiredRenewalMillisFromAudit:delta,newExpiryWAT:new Intl.DateTimeFormat("en-NG",{timeZone:"Africa/Lagos",dateStyle:"medium",timeStyle:"medium"}).format(new Date(expired.granted_expires_at))};
  });
  await verify("B11",async()=>{
    const o=await pending("switch",(await create("switch","monthly")).id);
    const old=o.current_receipt;
    const sc=await context("switch",360,"dark"), sp=await sc.newPage();
    const su=base+"/app/checkout/orders/"+o.id;await sp.goto(su);
    await sp.getByText("Pending verification",{exact:true}).waitFor();
    assert.equal(await sp.locator(".checkout-celebrate").count(),0);
    const rejected=await review(o,"reject");assert.equal(rejected.status,200);assert.equal(rejected.body.access?.tier??(await order("switch",o.id)).access.tier,"basic");
    await sp.reload();
    await sp.getByText("Synthetic receipt is unreadable. Please replace it.",{exact:true}).waitFor({timeout:6000});
    assert.equal(await sp.locator(".checkout-celebrate").count(),0);
    const revision=await pending("switch",o.id,pdf,"application/pdf");
    assert.equal(revision.receipts.length,2);
    assert.notEqual(revision.current_receipt,old);
    const done=await approve(revision);
    assert.deepEqual(done.decisions.map(d=>d.decision),["reject","approve"]);
    await sc.close(); return {rejectionReasonVisibleAt360:true,states:[o.status,rejected.body.status,revision.status,done.status],receipts:done.receipts.length,decisions:done.decisions.map(x=>x.decision)};
  });
  await verify("B12",async()=>{
    const records=[];
    for(const width of [360,1280,320]){
      const cx=await context("other",width,width===1280?"light":"dark"), pg=await cx.newPage();
      await pg.goto(orderUrl);await pg.getByRole("heading",{name:"Your bank transfer details"}).waitFor();
      const overflow=await pg.evaluate(()=>document.documentElement.scrollWidth>innerWidth);
      const labelCount=await pg.getByRole("button",{name:"Copy account number",exact:true}).count();
      await pg.keyboard.press("Tab");const hasFocused=await pg.evaluate(()=>document.activeElement!==document.body);
      records.push({width,overflow,labelCount,hasFocused});
      await cx.close();
    }
    for(const row of records){assert.equal(row.overflow,false);assert.equal(row.labelCount,1);assert.equal(row.hasFocused,true);}
    return records;
  });
  await verify("B13/B14",async()=>{
    const result=[];
    for(const [width,mode] of [[1280,"no-preference"],[360,"reduce"]]){
      const next=await approve(await pending("browser",(await create("browser")).id));
      const cx=await context("browser",width,width===1280?"light":"dark",mode), page=await cx.newPage();
      await page.goto(base+"/app/checkout/orders/"+next.id);
      await page.getByRole("heading",{name:"Welcome to AeroLearn Pro"}).waitFor();
      if(mode==="no-preference")await page.locator(".checkout-celebrate").waitFor();
      else assert.equal(await page.locator(".checkout-confetti").count(),0);
      const startLink=page.getByRole("link",{name:/Start learning/i});
      assert.equal(await startLink.getAttribute("href"),"/app/practice");
      await startLink.focus(); assert.equal(await startLink.evaluate(e=>document.activeElement===e),true);
      const learning=await startLink.count();
      await page.reload();await page.getByRole("heading",{name:"Payment approved"}).waitFor();
      assert.equal(await page.locator(".checkout-celebrate").count(),0);
      const fresh=await context("browser",width,"light",mode), p2=await fresh.newPage(); 
      await p2.goto(base+"/app/checkout/orders/"+next.id);await p2.getByRole("heading",{name:"Payment approved"}).waitFor();
      assert.equal(await p2.locator(".checkout-celebrate").count(),0);await fresh.close();
      result.push({width,mode,welcome:true,startLearningLink:learning,replayed:false,replayedInFreshContext:false,keyboardFocus:true});
      await cx.close();
    }
    return result;
  });
  await verify("CORE_PARITY",async()=>{
    const result={};
    for (const [plan,[amount,days]] of Object.entries(plans)) {
      const name="parity-"+plan;await actor(name);
      const made=await create(name,plan), o=await pending(name,made.id);
      const accepted=await approve(o);
      const audit=accepted.decisions.find(z=>z.decision==="approve");
      assert.ok(audit?.created_at);assert.equal(accepted.access.tier,"pro");
      assert.equal((await order(name,o.id)).amount,amount);
      const daysMs=Date.parse(accepted.granted_expires_at)-Date.parse(audit.created_at);
      assert.ok(Math.abs(daysMs-days*86400000)<1500);
      const user=(await q("select data from public.users where id=$1",[actors[name].id])).rows[0].data;
      assert.deepEqual([user.coins,user.xp,user.inventory],[17,23,["synthetic-keepsake"]]);
      result[plan]={amount,days,tier:accepted.access.tier,auditTimestampRecorded:true,rewardsInventoryPreserved:true};
    }
    return result;
  });
  await verify("B15",async()=>{
    await stop();await start({CHECKOUT_PREVIEW_ENABLED:"false"});
    const s=await request("student"); assert.equal(s.status,404);
    const n=external.length;
    assert.equal(n,0);
    await stop(); await start();
    const retained=await order("browser",synthetic.id);
    assert.equal(retained.status,"pending_verification");
    assert.equal(retained.receipts.length,1);
    assert.ok(approved); const saved=await order("student",approved.id);
    assert.equal(saved.status,"approved"); assert.equal(saved.access.tier,"pro");
    return {disabledEndpointStatus:s.status,externalRequests:n,reenabledSyntheticPendingReceiptRetained:true,approvedGrantRetained:true};
  });
  console.log("INDEPENDENT_GROUPS "+JSON.stringify(output));
} catch(e) {
  console.log("SETUP_OR_CASCADE_FAILURE "+e.name+" "+String(e.message).slice(0,260));
  process.exitCode=1;
} finally { await browser?.close(); await stop(); await pool.end(); }

