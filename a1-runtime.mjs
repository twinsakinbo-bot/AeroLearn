import assert from 'node:assert/strict';
import {readFileSync, appendFileSync} from 'node:fs';
import {randomUUID, createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import {setTimeout as sleep} from 'node:timers/promises';
import {createClient} from '@supabase/supabase-js';
import {chromium} from '@playwright/test';
import pg from 'pg';
import {simulateVerdict,fixtureSha} from './tests/fixtures/receipt-security-worker.mjs';

const cfg=JSON.parse(readFileSync(process.env.A1_LOCAL_CONFIG,'utf8'));
const base='http://127.0.0.1:4341';
assert.equal(cfg.API_URL,'http://127.0.0.1:59321');
const db=new URL(cfg.DB_URL); assert.equal(db.hostname,'127.0.0.1');assert.equal(db.port,'59322');assert.ok(!db.search);
const pool=new pg.Pool({connectionString:cfg.DB_URL,statement_timeout:8000});
const q=(s,a)=>pool.query(s,a), one=async(s,a)=>(await q(s,a)).rows[0];
const client=(key)=>createClient(cfg.API_URL,key,{auth:{persistSession:false,autoRefreshToken:false}});
const admin=client(cfg.SERVICE_ROLE_KEY),actors={},digest=b=>createHash('sha256').update(b).digest('hex');
const ok=r=>{if(r.error)throw new Error('LOCAL_SETUP_OR_FIXTURE_RPC_ERROR');return r.data;};
const env={PATH:process.env.PATH,HOME:process.env.HOME,NEXT_TELEMETRY_DISABLED:'1',NEXT_PUBLIC_SUPABASE_URL:cfg.API_URL,NEXT_PUBLIC_SUPABASE_ANON_KEY:cfg.ANON_KEY,SUPABASE_SERVICE_ROLE_KEY:cfg.SERVICE_ROLE_KEY,NEXT_PUBLIC_SITE_URL:base,RETAIL_ENTITLEMENTS_PREVIEW_ENABLED:'true',RETAIL_PREVIEW_MODE:'synthetic',CHECKOUT_PREVIEW_ENABLED:'true',CHECKOUT_PREVIEW_MODE:'synthetic',RECEIPT_SECURITY_MODE:'synthetic',AI_EXTERNAL_EXECUTION_ENABLED:'false',INSTITUTIONAL_AI_ENABLED:'false'};
let app,browser,stage='setup',bad=false;
const notes=[];
const emit=(id,state,text)=>{const l=id+' | '+state+' | '+text;console.log(l);notes.push(l);};
async function check(id,fn){stage=id;try{const [state,message]=await fn();emit(id,state,message);}catch(e){bad=true;emit(id,'FAIL',String(e.message).includes('LOCAL_')?e.message:'Expected condition unmet; '+(e.code||e.name));throw e;}}
function ensure(ok,label){if(!ok)throw Error('LOCAL_ASSERT '+label);}
function launch(mode,extra={}){return spawn(process.execPath,['node_modules/next/dist/bin/next',mode,...(mode==='start'?['--hostname','127.0.0.1','--port','4341']:[])],{env:{...env,...extra},stdio:'ignore'});}
async function stop(){if(app&&app.exitCode===null&&app.signalCode===null){app.kill('SIGTERM');await new Promise(r=>app.once('exit',r));}}
async function start(enabled) {
 app=launch('start',enabled?{RECEIPT_SECURITY_FOUNDATIONS_ENABLED:'true'}:{});
 for(let i=0;i<90;i++){if(app.exitCode!==null)break;try{await fetch(base+'/api/checkout');return;}catch{} await sleep(300);}
 throw Error('LOCAL_APP_START_FAILED');
}
async function req(actor,path,options={}){return fetch(base+path,{...options,headers:{...(actor?{Authorization:'Bearer '+actors[actor].token}:{}),...options.headers}});}
async function checkout(actor,action,orderId,data={}){return req(actor,'/api/checkout',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,orderId,...data})});}
async function order(actor){const id=randomUUID();ensure((await checkout(actor,'create',id,{planId:'weekly'})).status===200,'create-order');return id;}
function receipt(actor,ord,rev,bytes,mime='image/png'){return req(actor,'/api/checkout/orders/'+ord+'/receipt'+(bytes?'':'?revision='+rev),bytes?{method:'POST',headers:{'Content-Type':mime,'X-Upload-Id':rev},body:bytes}:{});}
function management(action,id=null,payload={}){return admin.rpc('receipt_security_command',{p_actor:actors.operator.id,p_action:action,p_id:id,p_payload:payload});}
const originalA=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jI1sAAAAASUVORK5CYII=','base64');
const originalB=Buffer.concat([originalA,Buffer.from('A1 inert label')]);
let first,second,rejected,revA,revB,revRejected,lease,asset,last;
async function rowCount(table,col,o){return (await one('select count(*)::int n from '+table+' where '+col+'=$1',[o])).n;}
async function watchUI(actor,width,path,expected){const ctx=await browser.newContext({viewport:{width,height:850},serviceWorkers:'block'});let external=0;
  await ctx.route('**/*',route=>{const u=new URL(route.request().url());if([base,cfg.API_URL].includes(u.origin)||['data:','blob:'].includes(u.protocol)) return route.continue();external++;return route.abort();});
  await ctx.addCookies([{name:'sb-127-auth-token',value:'base64-'+Buffer.from(JSON.stringify(actors[actor].session)).toString('base64url'),domain:'127.0.0.1',path:'/'}]);
  try{const p=await ctx.newPage();await p.goto(base+path,{waitUntil:'domcontentloaded',timeout:12000});await p.getByText(expected).first().waitFor({timeout:10000});ensure(!await p.getByRole('button',{name:'Approve verified payment',exact:true}).count(),'payment-control-visible');ensure(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'horizontal-overflow');ensure(external===0,'unexpected-browser-egress');}finally{await ctx.close();}
}
try{
 if(process.argv.includes('--build')){
   const build=launch('build');const code=await new Promise(r=>build.once('exit',r));
   console.log(code===0?'Optimized setup build passed':'Optimized setup build failed');
   await pool.end();process.exit(code===0?0:1);
 }
 for(const name of ['a','b','operator']){
   const email='qa-a1-'+name+'-'+randomUUID()+'@example.invalid',password=randomUUID()+'!Q9a';
   const user=ok(await admin.auth.admin.createUser({email,password,email_confirm:true})).user;
   const c=client(cfg.ANON_KEY),session=ok(await c.auth.signInWithPassword({email,password})).session;
   actors[name]={id:user.id,token:session.access_token,session};
   await q("update public.users set data=data||$2::jsonb where id=$1",[user.id,JSON.stringify({role:name==='operator'?'admin':'student',displayName:'Synthetic '+name,onboardingCompleted:true,studyEmailsEnabled:false,subjects:['Economics'],classLevel:'SS 3',learningMode:'exam',examType:'WAEC'})]);
   await q('insert into retail_private.accounts values($1,true)',[user.id]);await q('insert into checkout_private.accounts values($1,true)',[user.id]);
 }
 await q('update retail_private.controls set enabled=true; update checkout_private.controls set enabled=true; update receipt_security_private.controls set uploads_enabled=true,processing_enabled=true,fixtures_enabled=true;');
 await q('insert into checkout_private.payment_admins values($1,true)',[actors.operator.id]);
 ok(await admin.rpc('checkout_command',{p_actor:actors.operator.id,p_action:'configure',p_payload:{bankName:'Synthetic QA No Payment',accountName:'Test Fixture',accountNumber:'0000000000'}}));
 for(const x of ['a','b'])await q('insert into receipt_security_private.accounts(user_id) values($1)',[actors[x].id]);
 await start(false);
 first=await order('a');revA=randomUUID();
 await check('A1-01',async()=>{
   const off=await receipt('a',first,revA,originalA);ensure(off.status===503,'flag-off-upload-status');ensure(await rowCount('receipt_security_private.assets','id',revA)===0,'no-default-work');await stop();await start(true);
   ensure((await req('a','/api/checkout?order='+first)).status===200,'eligible-order-reachable');
   return ['PASS','default-off protected upload 503/zero asset rows; enabled synthetic order readable'];
 });
 await check('A1-02',async()=>{
   const before=await rowCount('retail_private.core_grants','checkout_order_id',first), r=await receipt('a',first,revA,originalA);
   ensure(r.status===200,'benign-upload'); asset=await one('select state,bytes,sha256,path from receipt_security_private.assets where id=$1',[revA]);
   ensure(asset.state==='quarantined'&&asset.bytes===originalA.length&&asset.sha256===digest(originalA),'quarantine-bytes');
   const obj=ok(await admin.storage.from('checkout-receipts').download(asset.path));ensure(digest(Buffer.from(await obj.arrayBuffer()))===asset.sha256,'private-object-digest');
   ensure((await receipt('a',first,revA)).status===503,'no-pending-fixture');
   const invalid=randomUUID();ensure((await receipt('a',first,invalid,Buffer.from('ordinary text'),'text/plain')).status===400,'unsupported-type');ensure(await rowCount('receipt_security_private.assets','id',invalid)===0,'unsupported-no-asset');
   ensure(await rowCount('retail_private.core_grants','checkout_order_id',first)===before,'upload-no-grant');
   return ['PASS','quarantined '+asset.bytes+' bytes; private hash match; pending 503; unsupported 400/zero assets; no new grant'];
 });
 await check('A1-04',async()=>{
   lease=ok(await management('lease'));ensure(lease.id===revA,'clear-lease-order');await simulateVerdict(admin,cfg.API_URL,actors.operator.id,lease);
   const publicFixture=await receipt('a',first,revA);
   ensure(publicFixture.status===200&&/SIMULATED-NOT-A-RECEIPT/.test(publicFixture.headers.get('Content-Disposition')||'')&&/no-store/.test(publicFixture.headers.get('Cache-Control')||''),'fixture-headers');
   ensure(digest(Buffer.from(await publicFixture.arrayBuffer()))===fixtureSha && fixtureSha!==asset.sha256,'fixture-not-original');
   rejected=await order('b');revRejected=randomUUID();ensure((await receipt('b',rejected,revRejected,originalA)).status===200,'upload-rejection-fixture');
   const r=ok(await management('lease'));ensure(r.id===revRejected,'reject-lease-order');await simulateVerdict(admin,cfg.API_URL,actors.operator.id,r,'simulated_reject');
   ensure((await receipt('b',rejected,revRejected)).status===503,'reject-output-unavailable');
   ensure(await rowCount('checkout_private.decisions','order_id',first)===0,'simulation-no-decision');
   return ['PARTIAL','clear returned identifiable fixed fixture, not original; reject closed; zero decisions. No claim on real scanning or full verdict lineage'];
 });
 await check('A1-03',async()=>{
   const x=await receipt('b',first,revA);ensure(x.status===403,'ordinary-unrelated-buyer-denied');
   ensure((await checkout('a','submit',first,{receiptId:revA})).status===200,'submit-synthetic-order');
   browser=await chromium.launch({headless:true});
   await watchUI('a',360,'/app/checkout/orders/'+first,/Payment decisions remain blocked/);
   await watchUI('operator',1280,'/admin/payments',/Payment decisions remain blocked/);
   return ['PARTIAL','unrelated buyer 403; 360px buyer and desktop operator saw simulation and no approval control. Buyer can get own synthetic fixture; reviewer-only delivery expectation needs owner interpretation.'];
 });
 await check('A1-08',async()=>{
   const v1=await rowCount('receipt_security_private.verdicts','asset_id',revA);
   ensure((await receipt('a',first,revA,originalA)).status===200,'exact-retry');
   ensure(await rowCount('checkout_private.receipts','id',revA)===1,'one-revision-after-retry');
   ensure(await rowCount('receipt_security_private.verdicts','asset_id',revA)===v1,'retry-no-new-verdict');
   return ['PARTIAL','same ordinary retry preserved one revision and its verdict. Replacement not attempted after submitted state.'];
 });
 await check('A1-07',async()=>{
   await q('update receipt_security_private.controls set max_queue=1');
   second=await order('a');const third=await order('b');revB=randomUUID();
   const lock=await pool.connect();let pending;
   try{
     await lock.query('begin');await lock.query('select 1 from receipt_security_private.controls where id for update');
     pending=Promise.all([receipt('a',second,revB,originalB),receipt('b',third,randomUUID(),originalA)]);
     let waiting=0;for(let i=0;i<60;i++){waiting=(await one("select count(*)::int n from pg_stat_activity where datname=current_database() and query ilike '%receipt_security_command%' and cardinality(pg_blocking_pids(pid))>0 and pid<>pg_backend_pid()")).n;if(waiting>=2)break;await sleep(80);}
     await lock.query('commit');const statuses=(await pending).map(r=>r.status).sort();ensure(waiting>=2,'no-two-observed-waiters');
     ensure(statuses.join(',')==='200,429','one-slot-statuses');ensure((await one("select count(*)::int n from receipt_security_private.assets where state in ('uploading','quarantined','processing')")).n===1,'queue-bound');
   }finally{await lock.query('rollback').catch(()=>{});lock.release();}
   return ['PARTIAL','two database waiters observed; 200+429 and one active asset at one-slot limit; per-attempt ingress debit not asserted'];
 });
 await check('A1-06',async()=>{
   last=ok(await management('lease'));ensure(last&&last.id,'occupied-processing-slot');
   const secondLease=await management('lease');ensure(!!secondLease.error||!secondLease.data?.id,'second-processing-slot-closed');
   ensure((await one("select count(*)::int n from receipt_security_private.assets where state='processing'")).n===1,'exactly-one-processing');
   return ['PARTIAL','one processing lease observed; second declined. Worker RSS and full cleanup/recovery not verified.'];
 });
 await check('A1-10',async()=>{
   const snapshot=async()=>({orders:(await one('select count(*)::int n from checkout_private.orders')).n,verdicts:(await one('select count(*)::int n from receipt_security_private.verdicts')).n,grants:(await one('select count(*)::int n from retail_private.core_grants')).n,original:(await one('select sha256 from receipt_security_private.assets where id=$1',[revA])).sha256,profile:(await one('select data from public.users where id=$1',[actors.a.id])).data});
   const before=await snapshot();ok(await management('stop'));const after=await snapshot();
   ensure(JSON.stringify(before)===JSON.stringify(after),'non-destructive-stop-snapshot');
   const u=await receipt('a',first,revA);ensure(u.status===503,'fixture-closed-after-stop');
   ensure((await receipt('a',first,randomUUID(),originalA)).status===503,'new-upload-closed-after-stop');
   ensure((await one('select state from receipt_security_private.assets where id=$1',[last.id])).state==='failed','stop-fenced-active-job');
   const obj=ok(await admin.storage.from('checkout-receipts').download(asset.path));ensure(digest(Buffer.from(await obj.arrayBuffer()))===asset.sha256,'original-object-persists');
   return ['PARTIAL','stop 503 for fixture/new upload; active job failed safely; orders, grants, verdict totals, profile and original bytes preserved. Dedicated seeded learning history not measured.'];
 });
 emit('A1-05','PARTIAL','prior local body-timeout evidence retained; exact post-lock expiry and failure transitions not rerun');
 emit('A1-09','NOT RUN','persisted retention and aborted-job cleanup/redaction acceptance not tested');
}catch(e){if(!bad)emit(stage,'NOT RUN','local setup or fixture prerequisite unavailable ('+(e.code||e.name)+')'); bad=true;}
finally{if(browser)await browser.close().catch(()=>{});await stop().catch(()=>{});await pool.end().catch(()=>{}); if(process.env.A1_REPORT)appendFileSync(process.env.A1_REPORT,notes.join('\n')+'\n');}
if(bad)process.exitCode=1;
