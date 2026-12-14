/** P3-A1 only: authenticated disposable local HTTP/Storage/browser regressions. */
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { randomUUID,createHash } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { createClient } from '@supabase/supabase-js';
import { chromium } from '@playwright/test';
import pg from 'pg';
import { receiptSecuritySourceDigest } from '../receipt-security-source.mjs';
import { fixture,fixtureSha,simulateVerdict } from '../fixtures/receipt-security-worker.mjs';
assert.ok(!existsSync('supabase/.temp/project-ref'),'No hosted project link');
for(const f of readdirSync('.'))assert.ok(!/^\.env($|\.)/.test(f)||f==='.env.example','No inherited application environment files');
const cfg=JSON.parse(execFileSync('npx',['--yes','supabase@3.4.0','status','-o','json'],{encoding:'utf8'}));
assert.equal(cfg.API_URL,'http://127.0.0.1:59321');const dbUrl=new URL(cfg.DB_URL);assert.equal(dbUrl.hostname,'127.0.0.1');assert.equal(dbUrl.port,'59322');assert.equal(dbUrl.search,'');assert.ok(['postgres:','postgresql:'].includes(dbUrl.protocol));
const pool=new pg.Pool({connectionString:cfg.DB_URL});const q=(s,a)=>pool.query(s,a);
const admin=createClient(cfg.API_URL,cfg.SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
const actors={},checks=[],external=[],pageErrors=[];let app,browser,logs='';
const base='http://127.0.0.1:4341',evidence='docs/evidence/receipt-security';mkdirSync(evidence,{recursive:true});
const ok=r=>{assert.equal(r.error,null,JSON.stringify(r.error));return r.data;};
const env={PATH:process.env.PATH,HOME:process.env.HOME,NEXT_TELEMETRY_DISABLED:'1',NEXT_PUBLIC_SUPABASE_URL:cfg.API_URL,NEXT_PUBLIC_SUPABASE_ANON_KEY:cfg.ANON_KEY,SUPABASE_SERVICE_ROLE_KEY:cfg.SERVICE_ROLE_KEY,NEXT_PUBLIC_SITE_URL:base,RETAIL_ENTITLEMENTS_PREVIEW_ENABLED:'true',RETAIL_PREVIEW_MODE:'synthetic',CHECKOUT_PREVIEW_ENABLED:'true',CHECKOUT_PREVIEW_MODE:'synthetic',RECEIPT_SECURITY_FOUNDATIONS_ENABLED:'true',RECEIPT_SECURITY_MODE:'synthetic',AI_EXTERNAL_EXECUTION_ENABLED:'false',INSTITUTIONAL_AI_ENABLED:'false'};
async function check(name,fn){await fn();checks.push(name);console.log('PASS: '+name);}
async function start(extra={}){
 app=spawn(process.execPath,['node_modules/next/dist/bin/next',process.env.RECEIPT_E2E_DEV==='1'?'dev':'start','--hostname','127.0.0.1','--port','4341'],{env:{...env,...extra},stdio:['ignore','pipe','pipe']});
 for(const s of [app.stdout,app.stderr])s.on('data',b=>logs=(logs+b).slice(-16000));
 for(let i=0;i<180;i++){assert.equal(app.exitCode,null,logs);try{if((await fetch(base+'/api/checkout')).status===401)return;}catch{}await delay(250);}throw Error('Application start failed: '+logs);
}
async function stop(){if(app?.exitCode===null){app.kill('SIGTERM');await new Promise(r=>app.once('exit',r));}}
async function request(actor,path='/api/checkout',body,extra={}){const {headers={},...rest}=extra;return fetch(base+path,{method:body===undefined?'GET':'POST',headers:{...(actor?{Authorization:'Bearer '+actors[actor].session.access_token}:{}),...(body===undefined?{}:{'Content-Type':'application/json'}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)}),...rest});}
async function command(actor,action,orderId,payload={}){const r=await request(actor,'/api/checkout',{action,orderId,...payload});return {status:r.status,body:await r.json()};}
async function security(action,id=null,payload={}){return ok(await admin.rpc('receipt_security_command',{p_actor:actors.operator.id,p_action:action,p_id:id,p_payload:payload}));}
async function create(actor='buyer'){const id=randomUUID();const r=await command(actor,'create',id,{planId:'weekly'});assert.equal(r.status,200,JSON.stringify(r.body));return id;}
const opaqueFixture=Buffer.from('SYNTHETIC UNPARSED QUARANTINE ORIGINAL - NOT A RECEIPT');
async function upload(order,id,bytes=opaqueFixture){
 const r=await request('buyer',`/api/checkout/orders/${order}/receipt`,undefined,{method:'POST',headers:{'Content-Type':'image/png','X-Upload-Id':id},body:bytes});return {status:r.status,body:await r.json(),bytes};
}
let order,rid,lease,before;
async function build(){
 if(process.env.RECEIPT_E2E_DEV==='1')return;
 const transport=Object.fromEntries(['HTTP_PROXY','HTTPS_PROXY','NO_PROXY','http_proxy','https_proxy','no_proxy','NODE_EXTRA_CA_CERTS','SSL_CERT_FILE','SSL_CERT_DIR','NODE_USE_ENV_PROXY'].filter(k=>process.env[k]).map(k=>[k,process.env[k]]));
 const p=spawn(process.execPath,['node_modules/next/dist/bin/next','build'],{env:{...env,...transport},stdio:['ignore','pipe','pipe']});let output='';
 for(const stream of [p.stdout,p.stderr])stream.on('data',b=>output+=b);
 const code=await new Promise(r=>p.on('exit',r));writeFileSync(evidence+'/build.txt',output);assert.equal(code,0,output.slice(-4000));
}
try{
 await build();
 for(const name of ['buyer','other','operator']){
  const email=`p3-a1-${name}-${randomUUID()}@example.invalid`,password=randomUUID()+'!aA9';
  const u=ok(await admin.auth.admin.createUser({email,password,email_confirm:true})).user;
  const client=createClient(cfg.API_URL,cfg.ANON_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
  const session=ok(await client.auth.signInWithPassword({email,password})).session;
  actors[name]={id:u.id,session,client};
  await q("update public.users set data=data||$2::jsonb where id=$1",[u.id,JSON.stringify({role:name==='operator'?'admin':'student',displayName:'Synthetic '+name,onboardingCompleted:true,studyEmailsEnabled:false,subjects:['Economics'],classLevel:'SS 3',learningMode:'exam',examType:'WAEC'})]);
  await q('insert into retail_private.accounts values($1,true);',[u.id]);await q('insert into checkout_private.accounts values($1,true);',[u.id]);
 }
 await q('update retail_private.controls set enabled=true;update checkout_private.controls set enabled=true;');
 await q('insert into checkout_private.payment_admins values($1,true)',[actors.operator.id]);
 ok(await admin.rpc('checkout_command',{p_actor:actors.operator.id,p_action:'configure',p_payload:{bankName:'Synthetic Foundations',accountName:'Synthetic Security',accountNumber:'0000000000'}}));
 await q('insert into receipt_security_private.accounts(user_id) values($1)',[actors.buyer.id]);
 await q('update receipt_security_private.controls set uploads_enabled=true,processing_enabled=true,fixtures_enabled=true');
 for(const a of Object.values(actors))ok(await admin.rpc('claim_login_reward',{p_uid:a.id}));
 before=(await q('select data from public.users where id=$1',[actors.buyer.id])).rows[0].data;
 await start();
 await check('verified Auth and sticky foundation metadata',async()=>{
  assert.equal((await request(null)).status,401);order=await create();rid=randomUUID();
  const r=await request('buyer','/api/checkout?order='+order);assert.equal(r.status,200);const b=await r.json();assert.equal(b.receipt_security.simulated,true);assert.equal(b.receipt_security.approvalsBlocked,true);
 });
 await check('quarantine selection withholds untrusted source preview',async()=>{
  browser=await chromium.launch({headless:true});
  const context=await browser.newContext({viewport:{width:360,height:1000},reducedMotion:'reduce'});
  await context.addCookies([{name:'sb-127-auth-token',value:'base64-'+Buffer.from(JSON.stringify(actors.buyer.session)).toString('base64url'),domain:'127.0.0.1',path:'/'}]);
  await context.route('**/*',route=>{const u=new URL(route.request().url());if([base,cfg.API_URL].includes(u.origin)||['data:','blob:'].includes(u.protocol))return route.continue();external.push(u.origin);return route.abort();});
  const page=await context.newPage();page.on('pageerror',e=>pageErrors.push(e.message));await page.goto(base+`/app/checkout/orders/${order}`);
  await page.locator('input[type=file]').setInputFiles({name:'synthetic-unparsed.png',mimeType:'image/png',buffer:Buffer.from('SYNTHETIC OPAQUE FIXTURE; NOT IMAGE BYTES')});
  await page.getByText(/Original preview withheld during quarantine/).waitFor();
  assert.equal(await page.getByAltText('Selected receipt preview').count(),0);assert.equal(await page.locator('canvas').count(),0);
  await page.screenshot({path:evidence+'/quarantine-360.png',fullPage:true});await context.close();
 });
 await check('oversized and unsupported uploads are refused before reservation',async()=>{
  const huge=randomUUID();assert.equal((await upload(order,huge,Buffer.alloc(5242881))).status,413);
  const unsupported=await request('buyer',`/api/checkout/orders/${order}/receipt`,undefined,{method:'POST',headers:{'Content-Type':'text/plain','X-Upload-Id':randomUUID()},body:Buffer.from('SYNTHETIC')});assert.equal(unsupported.status,400);
  assert.equal((await q('select count(*)::int n from receipt_security_private.assets where id=$1',[huge])).rows[0].n,0);
 });
 await check('unparsed original is quarantined with exact digest; pending bytes cannot be downloaded',async()=>{
  const r=await upload(order,rid);assert.equal(r.status,200,JSON.stringify(r.body));assert.equal(r.body.receipt_security.state,'quarantined');
  const asset=(await q('select * from receipt_security_private.assets where id=$1',[rid])).rows[0];
  assert.equal(asset.sha256,createHash('sha256').update(r.bytes).digest('hex'));assert.equal(asset.bytes,r.bytes.length);
  assert.ok((await admin.storage.from('checkout-receipts').update(asset.path,Buffer.from('SYNTHETIC OVERWRITE ATTEMPT'),{contentType:'image/png'})).error);
  const original=ok(await admin.storage.from('checkout-receipts').download(asset.path));assert.deepEqual(Buffer.from(await original.arrayBuffer()),r.bytes);
  assert.equal((await request('buyer',`/api/checkout/orders/${order}/receipt?revision=${rid}`)).status,503);
  assert.equal((await request('other',`/api/checkout/orders/${order}/receipt?revision=${rid}`)).status,403);
 });
 await check('retry retains one revision and budget debit; changed original rejected',async()=>{
  assert.equal((await upload(order,rid)).status,200);
  assert.equal((await upload(order,rid,Buffer.from('CHANGED SYNTHETIC ORIGINAL'))).status,409);
  assert.equal((await q('select count(*)::int n from checkout_private.receipts where id=$1',[rid])).rows[0].n,1);
  assert.equal((await q('select count(*)::int n from receipt_security_private.events where asset_id=$1 and kind=$2',[rid,'reserved'])).rows[0].n,1);
 });
 await check('public RPC and direct Storage bypasses denied',async()=>{
  assert.ok((await actors.buyer.client.rpc('receipt_security_command',{p_actor:actors.operator.id,p_action:'lease'})).error);
  const bad=await actors.buyer.client.storage.from('receipts').upload(actors.buyer.id+'/bypass.png',fixture,{contentType:'image/png'});assert.ok(bad.error);
  assert.ok((await actors.buyer.client.storage.from('receipt-safe-fixtures').upload(actors.buyer.id+'/forged.png',fixture,{contentType:'image/png'})).error);
  const r=await request('buyer','/api/subscription/notify-receipt',{requestId:'synthetic-unprocessed'});assert.equal(r.status,409);
 });
 await check('simulated verdict and watermarked derivative have immutable provenance; no approval',async()=>{
  lease=await security('lease');assert.equal(lease.id,rid);
  const v=await simulateVerdict(admin,cfg.API_URL,actors.operator.id,lease);
  const repeated=await simulateVerdict(admin,cfg.API_URL,actors.operator.id,lease);assert.equal(repeated.verdictId,v.verdictId);
  const r=await request('buyer',`/api/checkout/orders/${order}/receipt?revision=${rid}`);assert.equal(r.status,200);assert.match(r.headers.get('X-Receipt-Screening'),/No malware screening/);assert.match(r.headers.get('Content-Disposition'),/SIMULATED-NOT-A-RECEIPT/);assert.match(r.headers.get('Cache-Control'),/no-store/);
  assert.deepEqual(Buffer.from(await r.arrayBuffer()),fixture);assert.equal(createHash('sha256').update(fixture).digest('hex'),fixtureSha);
  assert.equal((await command('buyer','submit',order,{receiptId:rid})).status,200);
  assert.equal((await upload(order,rid)).status,200,'Exact upload retry remains safe after submission');
  const stream=new ReadableStream({start(c){c.enqueue(opaqueFixture);c.close();}});
  const chunked=await request('buyer',`/api/checkout/orders/${order}/receipt`,undefined,{method:'POST',headers:{'Content-Type':'image/png','X-Upload-Id':rid},body:stream,duplex:'half'});assert.equal(chunked.status,200,'Retry transport hints cannot enlarge or invalidate the original reservation');
  const decision=await command('operator','review',order,{receiptId:rid,decisionId:randomUUID(),decision:'approve',verifiedAmount:800,transactionReference:'synthetic-never-paid'});assert.equal(decision.status,503);
  assert.equal((await q('select count(*)::int n from checkout_private.decisions where order_id=$1',[order])).rows[0].n,0);
 });
 await check('synthetic browser status is explicit, responsive and review cannot offer approval',async()=>{
  browser ||= await chromium.launch({headless:true});
  for(const [actor,width,path] of [['buyer',360,`/app/checkout/orders/${order}`],['operator',1280,'/admin/payments']]){
   const context=await browser.newContext({viewport:{width,height:1000},reducedMotion:'reduce'});
   await context.addCookies([{name:'sb-127-auth-token',value:'base64-'+Buffer.from(JSON.stringify(actors[actor].session)).toString('base64url'),domain:'127.0.0.1',path:'/'}]);
   await context.route('**/*',route=>{const u=new URL(route.request().url());if([base,cfg.API_URL].includes(u.origin)||['data:','blob:'].includes(u.protocol))return route.continue();external.push(u.origin);return route.abort();});
   const page=await context.newPage();page.on('pageerror',e=>pageErrors.push(e.message));await page.goto(base+path);
   await page.getByText(/Payment decisions remain blocked/).first().waitFor();
   assert.equal(await page.getByRole('button',{name:'Approve verified payment',exact:true}).count(),0);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
   await page.screenshot({path:`${evidence}/${actor}-${width}.png`,fullPage:true});await context.close();
  }
 });
 await check('retry bodies consume separate shared ingress allowance',async()=>{
  const subject='ingress:'+actors.buyer.id;
  const used=(await q('select used::int from receipt_security_private.budgets where subject=$1 order by day desc limit 1',[subject])).rows[0].used;
  assert.ok(used>=opaqueFixture.length*5,'Every original/retry body consumes allowance');
  await q('update receipt_security_private.budgets set used=(select account_bytes from receipt_security_private.controls where id) where subject=$1',[subject]);
  assert.equal((await upload(order,rid)).status,429,'An existing receipt ID cannot bypass the byte allowance');
  assert.equal((await q("select count(*)::int n from receipt_security_private.body_reads where user_id=$1 and state='active'",[actors.buyer.id])).rows[0].n,0);
 });
 await check('database emergency stop alone blocks fixture delivery without restarting or reconfiguring the app',async()=>{
  const runtime=app;
  const read=actor=>request(actor,`/api/checkout/orders/${order}/receipt?revision=${rid}`);
  assert.equal((await read('buyer')).status,200,'Known simulated fixture is available before stop');
  // Seed explicit pre-existing synthetic learning/access rights; no receipt decision.
  await q("insert into retail_private.lesson_history values($1,$2)",[actors.buyer.id,'synthetic-stop-history-'+randomUUID()]);
  await q("insert into retail_private.core_grants(user_id,plan_id,starts_at,expires_at,source) values($1,'monthly',now()-interval '1 day',now()+interval '1 day','synthetic_preview')",[actors.buyer.id]);
  const snapshot=async()=>{
   const result={};
   for(const table of ['checkout_private.orders','checkout_private.receipts','checkout_private.decisions','checkout_private.bank_transactions','checkout_private.events','retail_private.core_grants','retail_private.lesson_history','receipt_security_private.accounts','receipt_security_private.verdicts','receipt_security_private.derivatives'])
    result[table]=(await q(`select coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text),'[]'::jsonb) data from ${table} t`)).rows[0].data;
   result.profile=(await q('select data from public.users where id=$1',[actors.buyer.id])).rows[0].data;
   return result;
  };
  const preserved=await snapshot();
  const asset=(await q('select path,sha256 from receipt_security_private.assets where id=$1',[rid])).rows[0];
  const derivative=(await q('select path from receipt_security_private.derivatives where asset_id=$1',[rid])).rows[0];
  await security('stop');
  assert.equal(app,runtime);assert.equal(app.exitCode,null,'Same feature-enabled application process stays running');
  assert.equal((await read('buyer')).status,503,'Database stop alone denies buyer fixture delivery');
  assert.equal((await read('operator')).status,503,'Database stop alone denies operator fixture delivery');
  assert.equal((await upload(order,randomUUID())).status,503);
  assert.equal((await command('operator','review',order,{receiptId:rid,decisionId:randomUUID(),decision:'approve',verifiedAmount:800,transactionReference:'synthetic-stopped'})).status,503);
  assert.equal(ok(await admin.rpc('receipt_security_legacy_status',{p_actor:actors.buyer.id})),true);
  assert.equal((await request('buyer','/api/subscription/notify-receipt',{requestId:'synthetic-stopped'})).status,409);
  assert.ok((await actors.buyer.client.storage.from('checkout-receipts').download(asset.path)).error);
  assert.ok((await actors.buyer.client.storage.from('receipts').upload(actors.buyer.id+'/stopped.png',fixture,{contentType:'image/png'})).error);
  assert.deepEqual(Buffer.from(await ok(await admin.storage.from('checkout-receipts').download(asset.path)).arrayBuffer()),opaqueFixture);
  assert.deepEqual(Buffer.from(await ok(await admin.storage.from('receipt-safe-fixtures').download(derivative.path)).arrayBuffer()),fixture);
  assert.deepEqual(await snapshot(),preserved,'Stop and denied reads preserve records, learning history and existing access rights');
 });
 await check('server flag-off independently blocks fixture access with database controls enabled',async()=>{
  await q('update receipt_security_private.controls set uploads_enabled=true,processing_enabled=true,fixtures_enabled=true');
  assert.equal((await request('buyer',`/api/checkout/orders/${order}/receipt?revision=${rid}`)).status,200,'Test setup re-enables database delivery before independent flag-off');
  await stop();await start({RECEIPT_SECURITY_FOUNDATIONS_ENABLED:'false'});
  assert.equal((await request('buyer',`/api/checkout/orders/${order}/receipt?revision=${rid}`)).status,503);
  assert.equal((await upload(order,randomUUID())).status,503);
  const profile=(await q('select data from public.users where id=$1',[actors.buyer.id])).rows[0].data;assert.deepEqual(profile,before);
  assert.equal((await q('select count(*)::int n from retail_private.core_grants where checkout_order_id=$1',[order])).rows[0].n,0);
  assert.equal((await q('select count(*)::int n from receipt_security_private.verdicts where asset_id=$1',[rid])).rows[0].n,1);
 });
 assert.deepEqual(external,[]);assert.deepEqual(pageErrors,[]);
 writeFileSync(evidence+'/results.json',JSON.stringify({baseline:'c869f1df4854f4a823e9d3504e51d0d9fe54d80b',sourceContentSha256:receiptSecuritySourceDigest(),checks,simulatedOnly:true,actualMalwareScreening:false,productionParserIsolation:false,financialDecisions:0,externalBrowserRequests:external,pageErrors,openReleaseGates:['R38','L01','L09','L10','receipt quarantine/sanitization/malware screening','hard parser isolation','production-scale shared abuse/resource limits']},null,2)+'\n');
 console.log(`P3-A1: ${checks.length} authenticated foundation groups passed; no actual screening or financial activation.`);
} finally {
 await browser?.close();await stop();await pool.end();
 // Synthetic financial/security fixtures intentionally remain in the disposable
 // backend; immutable history is never bypassed for cleanup. Stop it with backup.
}
