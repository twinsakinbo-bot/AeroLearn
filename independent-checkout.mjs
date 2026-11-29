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
  await actor("student");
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

  // B15 only. Earlier buyer/payment stories only supply this isolated fixture.
  const setup=await request("admin","/api/checkout",{action:"configure",bankName:"Synthetic B15",accountName:"Synthetic QA only",accountNumber:"0000000000"});
  assert.equal(setup.status,200);
  const fixture=await pending("student",(await create("student","weekly")).id);
  await stop(); await start({CHECKOUT_PREVIEW_ENABLED:"false"});

  const protectedTables=["checkout_private.orders","checkout_private.receipts","checkout_private.decisions","checkout_private.events","checkout_private.bank_transactions","checkout_private.payment_configs","checkout_private.configuration","retail_private.core_grants"];
  const sqlSnapshot=async()=>{
    const tables={};
    for(const table of protectedTables){
      const rr=(await q(`select count(*)::int as n, md5(coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text)::text,'[]')) as digest from ${table} t`)).rows[0];
      tables[table]=rr;
    }
    return tables;
  };
  const before=await sqlSnapshot();
  const redact=(raw)=>String(raw??"")
    .replace(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi,"[id]")
    .replace(/AL-[A-F0-9]{32}/gi,"[order-ref]")
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,"[email]")
    .replace(/\b\d{10,}\b/g,"[number]")
    .replace(/\beyJ[A-Za-z0-9_=-]{12,}(?:\.[A-Za-z0-9_=-]+){0,2}/g,"[token]");
  const sanitizeUrl=(raw)=>{
    try {const u=new URL(raw);return redact(u.origin+u.pathname);}catch{return redact(raw);}
  };
  const safePath=(raw)=>{try{return redact(new URL(raw).pathname);}catch{return "[invalid-url]";}};
  const networkKind=(raw)=>{
    const p=safePath(raw);
    if(/\/api\/[^?#]*(?:checkout|payments?|receipt|reconcil)/i.test(p)||/\/rest\/v1\/(?:rpc\/)?(?:checkout|payments?|receipt|reconcil)/i.test(p)||/\/storage\/v1\/[^?#]*checkout/i.test(p))return "payment";
    if(/\/auth\//.test(p))return "auth";
    return "other";
  };
  const specs=[
    ["buyer-checkout","student",360,"/app/checkout"],
    ["buyer-order","student",360,"/app/checkout/orders/"+fixture.id],
    ["administrator-payments","admin",1280,"/admin/payments"],
  ];
  const outcome=[];
  for(const [name,actorName,width,path] of specs){
    const ctx=await context(actorName,width,"light","reduce",false);
    const p=await ctx.newPage();
    let record=false,loginSettled=false,loginLanding=null,routeError=null;
    const events=[], payments=[], docs=[], pageErr=[];
    p.on("pageerror",e=>{if(record)pageErr.push(redact(e.message).slice(0,160));});
    p.on("request",req=>{
      if(!record)return;
      const k=networkKind(req.url());
      if(k==="payment")payments.push({method:req.method(),path:safePath(req.url())});
    });
    p.on("requestfailed",req=>{
      if(record && (networkKind(req.url())!=="other" || req.isNavigationRequest()))
        events.push({note:"failed or blocked",method:req.method(),path:safePath(req.url())});
    });
    p.on("response",res=>{
      if(!record)return;
      const req=res.request(), k=networkKind(res.url());
      if(req.isNavigationRequest()&&req.frame()===p.mainFrame())docs.push({url:sanitizeUrl(res.url()),http:res.status()});
      if(k!=="other"||req.isNavigationRequest())events.push({method:req.method(),path:safePath(req.url()),status:res.status()});
    });
    const visible=async()=>redact((await p.locator("body").innerText({timeout:2000})).trim()).replace(/\s+/g," ").slice(0,1250);
    let main=null;
    try{
      // Actual login and app shell settling precede recording target requests.
      const signedIn=Actor=>p.waitForResponse(r=>r.url().includes("/auth/v1/token")&&r.request().method()==="POST"&&r.status()===200,{timeout:11000});
      await p.goto(base+"/auth/login",{waitUntil:"domcontentloaded",timeout:15000});
      await p.locator("#email").fill(actors[actorName].email);
      await p.locator("#password").fill(actors[actorName].password);
      await Promise.all([signedIn(actorName),p.locator('button[type="submit"]').click()]);
      await p.waitForURL(u=>!u.pathname.startsWith("/auth/"),{timeout:15000});
      await p.waitForLoadState("domcontentloaded");
      await p.waitForLoadState("networkidle",{timeout:10000}).catch(()=>{});
      loginLanding=sanitizeUrl(p.url());
      loginSettled=true;

      record=true;
      main=await p.goto(base+path,{waitUntil:"domcontentloaded",timeout:18000});
      await p.waitForLoadState("networkidle",{timeout:10000}).catch(()=>{});
    }catch(e){routeError=redact(e?.message).slice(0,280);record=true;}
    let unchangedFor=0, last="";
    for(let i=0;i<32;i++){
      let key="";
      try {key=sanitizeUrl(p.url())+" "+await visible()+" "+docs.length;}catch{}
      if(key&&key===last)unchangedFor+=250;else unchangedFor=0;
      last=key;
      if(unchangedFor>=1750)break;
      await delay(250);
    }
    const body=await visible().catch(()=>"[body unavailable]");
    const final=sanitizeUrl(p.url());
    const lastDoc=[...docs].reverse().find(d=>d.url===final);
    const http=lastDoc?.http??(sanitizeUrl(main?.url())===final?main?.status():null)??null;
    const controls={
      bank:await p.getByRole("heading",{name:"Your bank transfer details"}).count().catch(()=>-1),
      operator:await p.getByRole("heading",{name:"Payment review"}).count().catch(()=>-1),
      copy:await p.getByRole("button",{name:/^Copy (bank|account|exact amount|order reference)/i}).count().catch(()=>-1),
      pay:await p.getByRole("button",{name:/submit receipt|create (a )?order|approve verified payment|reject with explanation|refresh queue|continue to (payment|checkout)/i}).count().catch(()=>-1),
      files:await p.locator('input[type="file"]').count().catch(()=>-1),
      access:await p.getByRole("heading",{name:/^Welcome to AeroLearn Pro$|^Your payment status$/i}).count().catch(()=>-1)
    };
    // Original oracle unchanged: HTTP 404 OR visibly closed/unavailable.
    const closed=http===404||/not found|unavailable|could not be found|404/i.test(body);
    const result={name,width,visited:sanitizeUrl(base+path),loginSettled,loginLanding,domStable:unchangedFor>=1750,finalUrl:final,http,visible:body,closed,checkoutControls:controls,paymentApiCalls:payments.length,network:events.slice(0,24),documentResponses:docs,pageErrors:pageErr.slice(0,5),harnessError:routeError};
    result.pass=loginSettled&&unchangedFor>=1750&&closed&&Object.values(controls).every(n=>n===0)&&payments.length===0&&!routeError;
    console.log("B15_ROUTE "+JSON.stringify(result));
    if(!result.pass) {
      try{
        // Fail-only evidence, local synthetic page. Remove identifiers/text from DOM
        // before capture; no headers, bodies, images, field values, or tokens logged.
        await p.evaluate(()=>{
          const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
          while(walker.nextNode()){
            const n=walker.currentNode;
            if(n.parentElement?.matches("script,style,noscript"))continue;
            n.nodeValue=n.nodeValue.replace(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi,"[id]").replace(/AL-[A-F0-9]{32}/gi,"[order-ref]").replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,"[email]").replace(/\b\d{10,}\b/g,"[number]").replace(/\beyJ[A-Za-z0-9_=-]{12,}(?:\.[A-Za-z0-9_=-]+){0,2}/g,"[token]");
          }
        });
        const ss=await p.screenshot({timeout:5000,mask:[p.locator("input,textarea,iframe,img,video,canvas")],animations:"disabled"});
        const img=await sharp(ss).resize({width:475,height:430,fit:"inside",withoutEnlargement:true}).grayscale().webp({quality:38}).toBuffer();
        console.log("B15_REDACTED_WEBP_BASE64 "+name+" "+img.toString("base64"));
      }catch(e){console.log("B15_SCREENSHOT_UNAVAILABLE "+name+" "+redact(e?.message).slice(0,180));}
    }
    outcome.push(result);
    await ctx.close();
  }
  const after=await sqlSnapshot();
  const ledgerUnchanged=JSON.stringify(before)===JSON.stringify(after);
  const summary={checks:outcome.map(o=>[o.name,o.pass]),ledgerUnchanged,mutationTables:protectedTables.filter(t=>JSON.stringify(before[t])!==JSON.stringify(after[t])),beforeCounts:Object.fromEntries(Object.entries(before).map(([k,v])=>[k,v.n])),paymentApiCalls:outcome.reduce((acc,r)=>acc+r.paymentApiCalls,0),externalBrowserRequests:external.length};
  console.log("B15_SUMMARY "+JSON.stringify(summary));
  if(!ledgerUnchanged || outcome.some(o=>!o.pass) || external.length)process.exitCode=1;
} catch(e) {
  console.log("SETUP_OR_CASCADE_FAILURE "+e.name+" "+String(e.message).slice(0,260));
  process.exitCode=1;
} finally { await browser?.close(); await stop(); await pool.end(); }

