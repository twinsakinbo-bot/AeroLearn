import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { existsSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import pg from 'pg';

const cfg = JSON.parse(process.env.QA_LOCAL_SUPABASE);
const base = 'http://127.0.0.1:4389';
assert.equal(cfg.API_URL, 'http://127.0.0.1:59321');
assert.match(cfg.DB_URL, /@127\.0\.0\.1:59322\//);
assert.equal(existsSync('supabase/.temp/project-ref'),false);
assert.equal(existsSync('.env.local'),false);
const pool = new pg.Pool({ connectionString: cfg.DB_URL, statement_timeout:15000 });
const auth = { auth:{ persistSession:false,autoRefreshToken:false } };
const admin = createClient(cfg.API_URL,cfg.SERVICE_ROLE_KEY,auth);
const anon = createClient(cfg.API_URL,cfg.ANON_KEY,auth);
let app, nextLog = '';
const actors = {};
const out = [];
const own = o => { assert.equal(o.error?.code,undefined); return o.data; };
const q = (s,p) => pool.query(s,p);
const one = async(s,p) => (await q(s,p)).rows[0];
const eq = assert.deepStrictEqual;
const subjects = ['Commerce','Government','Economics','Accounting'];
const group = {};
const keys = Array.from({length:8},(_,i)=>'ABCD'[i%4]);
const stamps = { last: null };
const model = { amount: 140, currency:'NGN/assumed GiB', days:30 };
const mock = '/api/mock-exams';
const retail = '/api/retail-learning';
let checksStopped = false;
async function check(id, fn) {
 try { const result=await fn(); out.push({id,status:'PASS',result}); console.log('P2TX '+JSON.stringify(out.at(-1))); return true; }
 catch(e) { out.push({id,status:'FAIL',error:e?.name, site:String(e.stack||'').split('\n').find(x=>x.includes('p2a-independent-transactions.mjs'))?.trim(), actual:typeof e.actual==='number'||typeof e.actual==='boolean'?e.actual:undefined, expected:typeof e.expected==='number'||typeof e.expected==='boolean'?e.expected:undefined, code:e.code}); console.log('P2TX '+JSON.stringify(out.at(-1))); process.exitCode=1; return false; }
}
async function account(label, profile={}, enrolled=true) {
 const email='transaction-'+label+'-'+randomUUID().slice(0,8)+'@example.invalid';
 const password=randomUUID()+'Qa!3';
 const user=own(await admin.auth.admin.createUser({email,password,email_confirm:true})).user;
 const data={displayName:'Synthetic transaction '+label, role:'student',onboardingCompleted:true,classLevel:'SS 3',learningMode:'exam',examType:'WAEC',subjects:['Government'],subscription:'free',proExpiresAt:null,...profile};
 eq((await q('update public.users set data=data||$2::jsonb where id=$1',[user.id,data])).rowCount,1);
 if(enrolled) await q('insert into retail_private.accounts(user_id,enabled) values($1,true)',[user.id]);
 const client=createClient(cfg.API_URL,cfg.ANON_KEY,auth);
 const session=own(await client.auth.signInWithPassword({email,password})).session;
 return actors[label]={id:user.id,client,token:session.access_token};
}
async function grant(a, plan, end='2 day', start='2 hour') {
 await q("insert into retail_private.core_grants(user_id,plan_id,starts_at,expires_at,source) values($1,$2,now()-$3::interval,now()+$4::interval,'synthetic_preview')",[a.id,plan,start,end]);
}
async function req(a,url,body) {
 const t=performance.now();
 const headers=a?{Authorization:'Bearer '+a.token}:{};
 if(body) headers['content-type']='application/json';
 const r=await fetch(base+url,{headers,method:body?'POST':'GET',body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(20000)});
 const raw=await r.text();
 let json=null; try{ json=JSON.parse(raw); }catch{}
 return {status:r.status,body:json,bytes:Buffer.byteLength(raw),ms:Math.round(performance.now()-t),cache:r.headers.get('cache-control')};
}
const start=(a, mode='revision', subject=['Commerce'], id=randomUUID(), route=retail) => req(a,route,{...(route===mock?{action:'start'}:{}),requestId:id,exam:'WAEC',subjects:subject,mode});
async function context(a) { const r=await req(a,retail+'?summary=true'); eq(r.status,200); assert.match(r.cache,/no-store/); return r.body.context; }
async function listen(env={}) {
 assert.equal(app,undefined);
 const localEnv={PATH:process.env.PATH,HOME:process.env.HOME,NEXT_TELEMETRY_DISABLED:'1',NEXT_PUBLIC_SUPABASE_URL:cfg.API_URL,NEXT_PUBLIC_SUPABASE_ANON_KEY:cfg.ANON_KEY,SUPABASE_SERVICE_ROLE_KEY:cfg.SERVICE_ROLE_KEY,NEXT_PUBLIC_SITE_URL:base,RETAIL_ENTITLEMENTS_PREVIEW_ENABLED:'true',RETAIL_PREVIEW_MODE:'synthetic',AI_COST_CONTROLS_ENABLED:'false',AI_EXTERNAL_EXECUTION_ENABLED:'false',INSTITUTIONAL_AI_ENABLED:'false',TZ:'Pacific/Honolulu',...env};
 app=spawn(process.execPath,['node_modules/next/dist/bin/next','dev','--hostname','127.0.0.1','--port','4389'],{env:localEnv,stdio:['ignore','pipe','pipe'],detached:true}); nextLog='';
 for(const s of [app.stdout,app.stderr]) s.on('data',b=>{nextLog=(nextLog+String(b)).slice(-6000);});
 for(let i=0;i<100;i++){
  if(app.exitCode!==null) throw Error('Next process exited before ready');
  try{ const r=await req(null,retail); if([401,404].includes(r.status))return; }catch{}
  await sleep(300);
 }
 throw Error('Next did not start');
}
async function stop() {
 const p=app; app=undefined;
 if(!p||p.exitCode!==null)return;
 const exited=new Promise(resolve=>p.once('exit',resolve));
 try { process.kill(-p.pid,'SIGTERM'); }catch{}
 await Promise.race([exited,sleep(3000)]);
}
async function bucket(a,day=0,week=0){return one(
 "select (select questions from retail_private.daily_usage where user_id=$1 and day=retail_private.wat_day(now())+$2::integer) as questions,(select mocks from retail_private.daily_usage where user_id=$1 and day=retail_private.wat_day(now())+$2::integer) as mocksday,(select mocks from retail_private.weekly_usage where user_id=$1 and week=retail_private.wat_week(now())+$3::integer) as mocksweek,(select count(*)::int from retail_private.attempts where user_id=$1) as attempts,(select count(*)::int from retail_private.delivered where user_id=$1) as items",[a.id,day,week]);}
async function seeds(a, questions=0, mocks=0, weekly=0, times=[0,0]){
 await q('insert into retail_private.daily_usage values($1,retail_private.wat_day(now())+$2::integer,$3,$4)',[a.id,times[0],questions,mocks]);
 await q('insert into retail_private.weekly_usage values($1,retail_private.wat_week(now())+$2::integer,$3)',[a.id,times[1],weekly]);
}
async function held(a,calls,change=async()=>{}) {
 const c=await pool.connect();
 let pending=[];
 try{
  await c.query('begin');
  const { pid } = (await c.query('select pg_backend_pid() pid')).rows[0];
  await c.query('select id from public.users where id=$1 for update',[a.id]);
  pending=calls.map(make=>make());
  // Capturing each rejection now prevents a request-timeout from becoming an unhandled rejection.
  for(const p of pending) p.catch(()=>{});
  let observed=0;
  for(let i=0;i<260;i++){
   const res=await one("with recursive blocked(pid) as (select $1::int union select s.pid from pg_stat_activity s join blocked b on b.pid=any(pg_blocking_pids(s.pid))) select count(*)::int-1 as n from blocked",[pid]);
   observed=res.n;
   if(observed>=calls.length) break;
   await sleep(35);
  }
  assert.equal(observed,calls.length);
  await change(c);
  await c.query('commit');
  return {observed, responses: await Promise.all(pending)};
 } finally {try{await c.query('rollback');}catch{} c.release(); await Promise.allSettled(pending);}
}
const money = async(id)=> (await one('select data from public.verification_requests where id=$1',[id])).data;
const legacyProfile=async(a)=> (await one('select data from public.users where id=$1',[a.id])).data;
const subset=(x,ks)=> Object.fromEntries(ks.map(k=>[k,x[k]]));
try {
 await check('R07 fresh default/off rows and grant controls',async()=>{
   const r=await one("select (select enabled from retail_private.controls where id) as enabled,(select count(*)::int from retail_private.accounts) as accounts,(select count(*)::int from retail_private.core_grants) as grants,(select count(*)::int from retail_private.lesson_publications) as publications");
   eq(r,{enabled:false,accounts:0,grants:0,publications:0});
   return r;
 });
 const basic=await account('basic',{xp:17,coins:41,badges:['synthetic'],inventory:['qa-only']});
 const opts={A:'red',B:'blue',C:'green',D:'gold'};
 for(const subject of subjects) {
  await q("insert into public.practice_questions(id,data) select $1||'-'||lpad(i::text,3,'0'),jsonb_build_object('exam','WAEC','subject',$2::text,'year',2026,'publicationStatus','approved','question','Synthetic pattern item '||i,'options',$3::jsonb,'correctAnswer',substr('ABCD',((i-1)%4)+1,1),'source','Independent QA fixture','explanation','Independently generated synthetic explanation '||i) from generate_series(1,$4::int) i",['qa-transaction-'+subject.toLowerCase(),subject,opts,subject==='Commerce'?225:40]);
 }
 const bad=['draft','held','malformed','oversize'];
 for(const [i,id] of bad.entries())
  await q('insert into public.practice_questions(id,data) values($1,$2::jsonb)',['qa-transaction-000-'+id,{exam:'WAEC',subject:'Commerce',year:2026,question:i===3?'q'.repeat(16001):'synthetic not eligible',options:i===2?{...opts,B:'red'}:opts,correctAnswer:'C',explanation:'synthetic marker',publicationStatus:i===0?'draft':'approved',aiReviewStatus:i===1?'needs-review':'clear'}]);
 const lessons=[['sample',true,'approved','Economics'],['deeper',false,'approved','Commerce'],['complete',false,'approved','Government'],['draft',true,'draft','Government'],['uncurated',null,'approved','Accounting']];
 for(const [id,sample,status,subject] of lessons){
  const lid='qa-transaction-'+id;
  await q('insert into public.lessons(id,data) values($1,$2)',[lid,{subject,classLevel:'SS 3',topicTitle:'QA '+id,content:'Synthetic fixture',publicationStatus:status}]);
  if(sample!==null) await q('insert into retail_private.lesson_publications(lesson_id,sample) values($1,$2)',[lid,sample]);
 }
 const unlisted=await account('unlisted',{},false);
 await listen({RETAIL_ENTITLEMENTS_PREVIEW_ENABLED:'false'});
 const gates=await check('R06 server private enrollment and hosted gates',async()=>{
  eq((await req(basic,retail)).status,404); await stop();
  await listen({VERCEL_ENV:'preview'});
  eq((await req(basic,retail)).status,404); await stop();
  await listen({RETAIL_PREVIEW_MODE:'off'});
  eq((await req(basic,retail)).status,404); await stop();
  await listen({NEXT_PUBLIC_SUPABASE_URL:'http://localhost:59321'});
  eq((await req(basic,retail)).status,404); await stop();
  await listen();
  eq((await req(basic,retail)).body,{enabled:false});
  await q('update retail_private.controls set enabled=true where id');
  eq((await req(unlisted,retail)).body,{enabled:false});
  eq((await req(null,retail)).status,401);
  eq((await context(basic)).enabled,true);
  return 'flag-off=404, hosted override=404, missing synthetic mode=404, alternate host spelling=404, private off and missing enrollment disabled, guest 401, intended enrolled local account enabled';
 });
 // Recover from setup assertions without concealing a failed check.
 if(!gates){await stop(); await listen();}
 await q('update retail_private.controls set enabled=true where id');
 const tierActors=[];
 for(const plan of ['weekly','monthly','term','annual']) {
  const a=await account(plan); await grant(a,plan); tierActors.push(a);
 }
 await check('R02 R03 R04 exact catalog and per-duration parity',async()=>{
  const catalog=(await one('select public.retail_catalog() as c')).c;
  eq(catalog.map(x=>[x.id,x.name,x.amount,x.days,x.recommended]),[
   ['basic','Basic',0,null,false],['weekly','Pro Weekly',800,7,false],['monthly','Pro Monthly',2500,30,false],['term','Pro Term',4000,90,true],['annual','Pro Annual',15000,365,false]]);
  const e=await Promise.all(tierActors.map(context));
  eq(e.map(x=>[x.entitlement.tier,x.entitlement.questionLimit,x.entitlement.mockLimit,x.entitlement.mockPeriod]), Array.from({length:4},()=>['pro',200,3,'day']));
  eq(new Set(e.map(x=>x.entitlement.planId)).size,4);
  return 'Five exact prices/durations; retired IDs absent; four real authenticated accounts have same core limits and period';
 });
 await check('R04 R05 existing paid duration, Lifetime, code and pending approval',async()=>{
  const l=await account('lifetime',{subscription:'lifetime'}); await grant(l,'annual');
  const expiry = new Date(Date.now()+42*86400000).toISOString();
  const old=await account('oldseason',{subscription:'jamb_sprint',proExpiresAt:expiry});
  const receipt=await account('pending');
  const id='qa-only-'+randomUUID();
  const data={userId:receipt.id,status:'pending',planId:'waec_final',amount:6000,transactionReference:'QA synthetic reference'};
  await q('insert into public.verification_requests(id,data) values($1,$2)',[id,data]);
  eq(await money(id),data); eq((await context(receipt)).entitlement.tier,'basic');
  const t0=Date.now();
  const issued=(await one('select public.approve_pending_receipt($1,$2,$3) as expires',[id,receipt.id,'synthetic operator'])).expires;
  const snapshot=await money(id);
  eq([snapshot.status,snapshot.planId,snapshot.amount],['approved','waec_final',6000]);
  assert.ok(Math.abs(new Date(issued).getTime()-t0-70*86400000)<3000);
  await assert.rejects(q('select public.approve_pending_receipt($1,$2,$3)',[id,receipt.id,'synthetic operator']),e=>e.code==='22023');
  eq(await money(id),snapshot);
  const usercode=await account('code');
  const secret=randomUUID().replaceAll('-','').slice(0,14).toUpperCase();
  await q('insert into public.licence_codes(id,plan_id,status) values($1,$2,$3)',[createHash('sha256').update(secret).digest('hex'),'jamb_waec','available']);
  const c=own(await usercode.client.rpc('redeem_licence_code',{p_key:secret,p_uid:usercode.id}))[0];
  eq([c.status,c.plan_id],['ok','jamb_waec']);
  const dup=own(await usercode.client.rpc('redeem_licence_code',{p_key:secret,p_uid:usercode.id}))[0];
  eq(dup.status,'used');
  for(const a of [l,old,usercode,receipt]){const item=(await context(a)).entitlement; eq([item.tier,item.grandfathered,item.questionLimit,item.mockLimit],['pro',true,null,null]);}
  eq((await context(l)).entitlement.expiresAt,null); eq((await context(old)).entitlement.expiresAt,expiry);
  const dates=await Promise.all([usercode,receipt].map(legacyProfile));
  assert.ok(dates.every(x=>x.proExpiresAt));
  return '42-day legacy expiry retained, Lifetime overrides core and has no expiry, valid existing code used once, existing synthetic pending amount/plan unchanged across authorized PostgreSQL-only approval, duplicate rejected; zero real payment';
 });
 await check('R08 R11 R17 R23 R24 bank boundaries resume and eligibility',async()=>{
  const fixed=randomUUID();
  const initial=await start(basic,'revision',['Commerce'],fixed);
  eq(initial.status,200); eq(initial.body.questions.length,8);
  eq(initial.body.questions.map(x=>x.id),Array.from({length:8},(_,i)=>'qa-transaction-commerce-'+String(i+1).padStart(3,'0')));
  for(const x of initial.body.questions){eq(Object.keys(x.options).sort(),keys.slice(0,4)); assert.ok(!('correctAnswer' in x)&&!('answerKey' in x)&&!('explanation' in x));}
  eq((await start(basic,'revision',['Commerce'],fixed)).body,initial.body);
  eq([(await start(basic)).body.questions.length,(await start(basic)).body.questions.length,(await start(basic)).status],[8,4,429]);
  eq(await bucket(basic),{questions:20,mocksday:0,mocksweek:0,attempts:3,items:20});
  const saved=await req(basic,retail+'?attempt='+fixed);
  eq(saved.status,200); eq(saved.body.attempt.result,null);
  eq(await bucket(basic),{questions:20,mocksday:0,mocksweek:0,attempts:3,items:20});
  await q("update public.practice_questions set data=data||'{\"publicationStatus\":\"draft\"}' where id like 'qa-transaction-commerce-%' and id>'qa-transaction-commerce-020'");
  try{const repeat=await start(basic); eq([repeat.status,repeat.body.questions.length],[200,8]);
    assert.ok(repeat.body.questions.every(x=>Number(x.id.slice(-3))<=20));
    eq(await bucket(basic),{questions:20,mocksday:0,mocksweek:0,attempts:4,items:20});
  } finally {await q("update public.practice_questions set data=data||'{\"publicationStatus\":\"approved\"}' where id like 'qa-transaction-commerce-%' and id>'qa-transaction-commerce-020'");}
  stamps.last=initial.body;
  return 'Fresh batches 8+8+4, 21st refused; 4 deliberately staged ineligible rows absent; retry, saved read and all-known repeat debit zero';
 });
 await check('R25 independent timed formative expected marks, checkpoint recovery & retry',async()=>{
  const student=await account('scorer');
  const started=await start(student,'full');
  eq(started.status,200);
  const a=started.body;
  eq([a.assessmentType,a.questions.length],['formative',40]);
  const answers=Object.fromEntries(a.questions.map((x,i)=>[x.id,'ABCD'[(i%4+(i>=5?1:0))%4]]));
  const event0=(await one('select count(*)::int as n from mock_private.reward_events where user_id=$1',[student.id])).n;
  const probe=await req(student,mock,{action:'checkpoint',attemptId:a.id,answers});
  eq(probe.status,200);
  const stored=await req(student,retail+'?attempt='+a.id); eq(stored.status,200); eq(stored.body.attempt.result,null); eq(stored.body.attempt.answers,answers);
  // Set only timestamps on a disposable synthetic attempt to model time elapsed.
  await q("update mock_private.attempts set started_at=clock_timestamp()-make_interval(secs=>duration_seconds+35),checkpoint_at=clock_timestamp()-interval '60 seconds' where id=$1",[a.id]);
  const late=await req(student,mock,{action:'checkpoint',attemptId:a.id,answers:{}});
  eq(late.status,409);
  const submitted=await req(student,mock,{action:'submit',attemptId:a.id,answers:{}});
  eq(submitted.status,200); eq([submitted.body.result.score,submitted.body.result.timing],[5,'recovered']);
  eq(submitted.body.result.questions.length,40); assert.ok(submitted.body.result.questions.every(x=>typeof x.explanation==='string' && x.explanation.startsWith('Independently generated')));
  const held2=await req(student,mock,{action:'submit',attemptId:a.id,answers:{}});
  eq(held2.body,submitted.body);
  const eventN=(await one('select count(*)::int as n from mock_private.reward_events where user_id=$1',[student.id])).n;
  eq(eventN,event0+5);
  return '5/40 known score; accepted full-mock checkpoint preserves 40 choices without worked answers; late checkpoint 409; recovered server scoring, explanations and immutable retry; five distinct correct-question rewards with zero duplicate reward';
 });
 await check('R09 weekly mock and imported current-week use',async()=>{
  const mocked=await start(basic,'full');
  eq([mocked.status,mocked.body.questions.length],[200,40]);
  eq((await start(basic,'full',['Commerce'],mocked.body.id)).body,mocked.body);
  eq((await start(basic,'full')).status,429);
  eq(await bucket(basic),{questions:20,mocksday:1,mocksweek:1,attempts:5,items:20});
  const prior=await account('prior',{lastMockExamDate:new Date(Date.now()-300).toISOString()});
  eq((await context(prior)).mocksUsed,1); eq((await start(prior,'full')).status,429);
  eq((await bucket(prior)).attempts,0);
  return 'one independent mock, no second attempt or extra bank debit; accepted current-week legacy start carried over';
 });
 await check('R10 R37 Pro HTTP capacity with explicit non-cost caveats',async()=>{
  const a=tierActors[2], ids=new Set(), ms=[];
  let bankBytes=0,fullBytes=0;
  for(let i=0;i<25;i++) {
   const r=await start(a); eq(r.status,200); eq(r.body.questions.length,8);
   for(const x of r.body.questions) ids.add(x.id); ms.push(r.ms); bankBytes+=r.bytes;
  }
  eq(ids.size,200); eq((await start(a)).status,429);
  for(let i=0;i<3;i++){
   const r=await start(a,'full',subjects);eq(r.status,200);eq(r.body.questions.length,4*40);
   eq(Object.fromEntries(subjects.map(s=>[s,r.body.questions.filter(x=>x.subject===s).length])),Object.fromEntries(subjects.map(x=>[x,40])));
   ms.push(r.ms); fullBytes+=r.bytes;
  }
  eq((await start(a,'full',subjects)).status,429);
  eq(await bucket(a),{questions:200,mocksday:3,mocksweek:3,attempts:28,items:200});
  for(const b of [tierActors[0],tierActors[1],tierActors[3]]){
   await seeds(b,199,2,2);
   const rev=await start(b); eq([rev.status,rev.body.questions.length],[200,1]); eq((await start(b)).status,429);
   const full=await start(b,'full'); eq(full.status,200); eq((await start(b,'full')).status,429);
   eq(await bucket(b),{questions:200,mocksday:3,mocksweek:3,attempts:2,items:1});
  }
  ms.sort((a,b)=>a-b);
  return {uniqueBankItems:200,fullMockStarts:3,fullMockItems:480,bankBytes,fullBytes,p50ms:ms[13],p95ms:ms[26],formula:'(bodyBytes*30/2^30)*140 hypothetical NGN/GiB',scenarioNaira:Number(((bankBytes+fullBytes)*model.days/2**30*model.amount).toFixed(4)),excludes:'storage, database, CPU, support, tax, connection overhead, real content, saved review and media; no vendor quote, actual expense, inference or release approval'};
 });
 await check('R12 R13 R14 concurrency observed at database barriers',async()=>{
  const compete=async(name,kind,pro=false,shared=false)=>{
   const a=await account(name);
   if(pro) await grant(a,'annual');
   if(pro&&kind==='full') await seeds(a,0,2,2);
   if(kind==='revision'&&!shared)await seeds(a,pro?199:19,0,0);
   const id=randomUUID();
   const run=await held(a,[()=>start(a,kind,['Commerce'],id),()=>start(a,kind,['Commerce'],shared?id:randomUUID(),mock)]);
   eq(run.responses.map(x=>x.status).sort(),shared?[200,200]:[200,429]);
   if(shared) eq(run.responses.map(x=>x.body.id),[id,id]);
   const d=await bucket(a);
   if(kind==='revision') eq([d.questions,d.items,d.attempts],shared?[8,8,1]:[pro?200:20,1,1]);
   else eq([d.mocksday,d.mocksweek,d.attempts],pro?[3,3,1]:[1,1,1]);
   return {case:name,blocked:run.observed,statuses:run.responses.map(x=>x.status).sort(),delta:d};
  };
  return [await compete('last-bank','revision'),await compete('pro-final-bank','revision',true),await compete('weekly-last','full'),await compete('pro-daily-last','full',true),await compete('same-id','revision',false,true)];
 });
 await check('R15 R16 R29 expiry while request waits, attempts, learning/history intact',async()=>{
  const a=await account('expiry',{xp:17,coins:41,badges:['synthetic'],inventory:['qa-only']});
  await grant(a,'weekly');
  await seeds(a,16,0,0);
  const opened=await start(a);
  eq(opened.status,200);
  const reviewAnswers=Object.fromEntries(opened.body.questions.map((x,i)=>[x.id,keys[i]]));
  const scored=await req(a,mock,{action:'submit',attemptId:opened.body.id,answers:reviewAnswers}); eq(scored.status,200);
  const pending=await start(a,'full'); eq(pending.status,200);
  const before=await legacyProfile(a);
  const {observed,responses}=await held(a,[()=>start(a)],c=>c.query("update retail_private.core_grants set expires_at=clock_timestamp()-interval '1 second' where user_id=$1",[a.id]));
  eq([observed,responses[0].status],[1,429]);
  eq((await context(a)).entitlement.tier,'basic');
  eq(await bucket(a),{questions:24,mocksday:1,mocksweek:1,attempts:2,items:8});
  eq((await start(a,'full',['Commerce'],pending.body.id)).body,pending.body);
  eq((await start(a,'full')).status,429);
  const saved=await req(a,retail+'?attempt='+opened.body.id); eq(saved.status,200);
  eq(saved.body.attempt.result,scored.body.result);
  const history=await req(a,retail); eq(history.status,200);
  assert.equal(history.body.history.length,2);
  const after=await legacyProfile(a);
  const conserved=['subscription','proExpiresAt','subjects','badges','inventory','xp','coins'];
  eq(subset(before,conserved),subset(after,conserved));
  return 'One request observed waiting for expiry transaction, then 429 from current Basic allowance; 24 bank/one mock counters retained; original attempt/deadline and submitted result/explanations retained; unrelated profile data unchanged';
 });
 await check('R18 independent Lagos boundary reference and prior bucket isolation',async()=>{
  const c=await pool.connect();
  let dates;
  try {
   await c.query("set timezone='Pacific/Honolulu'");
   dates=(await c.query("select retail_private.wat_day('2026-12-06T22:59:59.999Z')::text d0,retail_private.wat_day('2026-12-06T23:00:00Z')::text d1,retail_private.wat_week('2026-12-06T22:59:59.999Z')::text w0,retail_private.wat_week('2026-12-06T23:00:00Z')::text w1")).rows[0];
  } finally {await c.query('reset timezone'); c.release();}
  eq(dates,{d0:'2026-12-06',d1:'2026-12-07',w0:'2026-11-30',w1:'2026-12-07'});
  const a=await account('prior-buckets'); await seeds(a,20,1,1,[-1,-7]);
  const initial=await context(a);
  eq([initial.timezone,initial.questionsUsed,initial.mocksUsed],['Africa/Lagos',0,0]);
  eq([new Date(initial.questionResetsAt).getUTCHours(),new Date(initial.mockResetsAt).getUTCHours()],[23,23]);
  eq([(await start(a)).status,(await start(a,'full')).status],[200,200]);
  eq(await bucket(a,-1,-7),{questions:20,mocksday:1,mocksweek:1,attempts:2,items:8});
  return {fixedBoundarySQL:dates,realClockHistoricalBucketsIgnored:true,dbProcessHonolulu:true,note:'no actual clock rollover induced'};
 });
 await check('R19 failed activity, missing catalog and missing counter rollback', async()=>{
  const a=await account('outage');
  const before=await bucket(a);
  eq((await start(a,'full',['Agricultural Science'])).status,409);
  eq(await bucket(a),before);
  // Local disposable schema only: two intentionally short scoped outages. A PostgreSQL
  // error must leave the existing application-visible attempt and counters unchanged.
  for(const table of ['daily_usage','catalog']){
   await q('alter table retail_private.'+table+' rename to qa_disabled_'+table);
   try{
    eq((await req(a,retail)).status,503);
    eq((await start(a)).status,503);
   } finally {await q('alter table retail_private.qa_disabled_'+table+' rename to '+table);}
   eq(await bucket(a),before);
  }
  eq((await start(a)).status,200); eq((await bucket(a)).questions,8);
  return 'Unavailable normal content returns 409, simulated disposable missing tables return 503 (context/start) with zero mutations; recovered start debits exactly 8';
 });
 await check('R20 supplemental read-only privileges metadata',async()=>{
  const table=await one(`select count(*)::int bridges,count(*) filter(where has_function_privilege('anon',p.oid,'EXECUTE'))::int anon,count(*) filter(where has_function_privilege('authenticated',p.oid,'EXECUTE'))::int authenticated from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname=any('{retail_availability,retail_catalog,retail_context,start_retail_attempt,retail_saved,start_mock_attempt_legacy}')`);
  eq(table,{bridges:6,anon:0,authenticated:0});
  const guards=(await q("select policyname from pg_policies where schemaname='public' and permissive='RESTRICTIVE' and policyname in ('retail_bank_broker','retail_lessons','retail_anon_bank','retail_anon_lessons') order by policyname")).rows;
  eq(guards.length,4);return {...table,restrictivePolicies:4,notes:'metadata only, no direct bypass attempt'};
 });
 await check('R27 R28 approved samples & completed paid lesson survives expiry',async()=>{
  const p=tierActors[1];
  const read=async(c)=>own(await c.from('lessons').select('id').like('id','qa-transaction-%').order('id')).map(x=>x.id.replace('qa-transaction-',''));
  eq(await read(basic.client),['sample']); eq(await read(p.client),['complete','deeper','sample']); eq(await read(anon),['sample']);
  const completed=(await one("select public.retail_reward($1,'lesson',$2) v",[p.id,{lesson:'qa-transaction-complete'}])).v; assert.ok(completed);
  await q("update retail_private.core_grants set expires_at=now()-interval '1 second' where user_id=$1",[p.id]);
  eq(await read(p.client),['complete','sample']);eq((await context(p)).entitlement.tier,'basic');
  return 'Basic sees explicit sample outside prior chosen subject; Pro sees exactly three explicitly published; draft/uncurated excluded; verified completed lesson retained; unread paid lesson becomes unavailable';
 });
 await check('R30 institutional membership does not mint retail access',async()=>{
  const p=await account('school');
  await grant(p,'monthly');
  const prior=(await context(p)).entitlement;
  eq(prior.planId,'monthly');
  const school=randomUUID();
  await q('insert into public.institutions(id,name) values($1,$2)',[school,'Independent synthetic school']);
  await q("insert into public.institution_memberships(institution_id,user_id,role,alias) values($1,$2,'learner',$3)",[school,p.id,'Synthetic_learner']);
  eq((await req(p,retail)).body,{enabled:false});
  eq((await start(p)).status,403);
  eq(await bucket(p),{questions:null,mocksday:null,mocksweek:null,attempts:0,items:0});
  await q('update public.institution_memberships set active=false where institution_id=$1 and user_id=$2',[school,p.id]);
  eq((await context(p)).entitlement,prior);
  return 'Active synthetic school membership does not mint retail preview credits. Ending membership restores unchanged pre-existing independent core grant; school seat/time-expiry specifically is not simulated.';
 });
 await check('R04 R05 normal synthetic pending checkout and authorized operations',async()=>{
  const payer=await account('normal-pending-preview');
  const prepreview=await account('normal-legacy-pending',{},false);
  const operator=await account('normal-payment-operator',{role:'admin'},false);
  const makeReceipt=async(a)=>{
   const id='qa_pending_'+randomUUID().replaceAll('-','');
   const record={userId:a.id,status:'pending',planId:'weekly',amount:800,receiptUrl:'synthetic://approved-fixtures/'+id};
   await q('insert into public.verification_requests(id,data) values($1,$2)',[id,record]);
   return {id,record};
  };
  const x=await makeReceipt(payer), y=await makeReceipt(prepreview);
  const previewBefore=await legacyProfile(payer);
  const usageBefore=await bucket(payer);
  const expectedDenial=await req(payer,'/api/subscription/trust-pass',{requestId:x.id});
  eq([expectedDenial.status,expectedDenial.body?.granted,expectedDenial.body?.reason],[200,false,'preview-enrolled']);
  eq(await money(x.id),x.record);eq(await legacyProfile(payer),previewBefore);
  eq(await bucket(payer),usageBefore);
  const t0=Date.now();
  const expectedLegacy=await req(prepreview,'/api/subscription/trust-pass',{requestId:y.id});
  eq([expectedLegacy.status,expectedLegacy.body?.granted],[200,true]);
  assert.ok(Math.abs(Date.parse(expectedLegacy.body.expiresAt)-t0-24*3600*1000)<5000);
  eq(await money(y.id),y.record);
  const preExisting=await legacyProfile(prepreview);
  const legacyReplay=await req(prepreview,'/api/subscription/trust-pass',{requestId:y.id});
  eq([legacyReplay.status,legacyReplay.body?.granted],[200,false]);eq(await legacyProfile(prepreview),preExisting);
  const approvalBody={action:'approve',userId:payer.id,requestId:x.id};
  const t2=Date.now();
  const approval=await req(operator,'/api/admin/subscriptions',approvalBody);
  eq([approval.status,approval.body?.ok,approval.body?.emailSent],[200,true,false]);
  assert.ok(Math.abs(Date.parse(approval.body.expiresAt)-t2-7*86400000)<5000);
  const approved=await money(x.id);
  eq([approved.status,approved.planId,approved.amount],['approved','weekly',800]);
  eq((await req(operator,'/api/admin/subscriptions',approvalBody)).status,409);eq(await money(x.id),approved);
  const bought=(await context(payer)).entitlement;
  eq([bought.planId,bought.grandfathered],['weekly',true]);
  eq(await bucket(payer),usageBefore);
  return 'Ordinary signed-in preview receipt request denied without writes; ordinary unenrolled receipt gets unchanged 24h compatibility and safe repeat; authorized operator approves fixture for 7 days, 800 preserved, replay rejected, no email/live payment, and no learning-usage change';
 });
 await check('R04 existing normal code and historical temporary profile provenance',async()=>{
  for(const fixture of [{phase:'active',time:new Date(Date.now()+86350000).toISOString()},{phase:'expired',time:new Date(Date.now()-10000).toISOString()},{phase:'no-expiry',time:null}]){
   const student=await account('normal-code-'+fixture.phase,{subscription:'pro',trustPassRequestId:'qa_saved_historical_receipt',proExpiresAt:fixture.time,coins:17,xp:23});
   const before=await legacyProfile(student);
   const prior=(await context(student)).entitlement;
   eq([prior.tier,prior.questionLimit,prior.mockLimit,prior.grandfathered],['basic',20,1,false]);
   eq(await legacyProfile(student),before);
   const alphabet='0123456789ABCDEFGHJKMNPQRSTVWXYZ';
   const bytes=Buffer.from(randomUUID().replaceAll('-',''),'hex');
   const code='AL'+Array.from(bytes.subarray(0,12),b=>alphabet[b%alphabet.length]).join('');
   const key=createHash('sha256').update(code).digest('hex');
   await q('insert into public.licence_codes(id,plan_id,status) values($1,$2,$3)',[key,'annual','available']);
   const r=await req(student,'/api/licences/redeem',{code});
   eq([r.status,r.body?.ok,r.body?.planId],[200,true,'annual']);
   const used=(await one('select status from public.licence_codes where id=$1',[key])).status;
   eq(used,'used');
   eq((await req(student,'/api/licences/redeem',{code})).status,409);
   const bought=(await context(student)).entitlement;
   eq([bought.planId,bought.grandfathered],['annual',true]);
   const after=await legacyProfile(student);eq([after.coins,after.xp],[before.coins,before.xp]);
  }
  const unmarked=await account('historical-unmarked',{subscription:'pro',proExpiresAt:null});
  const prior=(await context(unmarked)).entitlement;
  eq([prior.planId,prior.expiresAt,prior.grandfathered],['pro',null,true]);
  return 'Active, expired, and absent-expiry historical marked pass: Basic 20/1, unchanged profile before normal valid code; annual code redeemed once and activates purchased status without changing balances. Unmarked permanent Pro remains permanent.';
 });
 await check('R38 R40 revoke controls/rollback with row retention',async()=>{
  const summary=async()=>one(`select (select count(*)::int from retail_private.daily_usage) bank,(select count(*)::int from retail_private.weekly_usage) weeks,(select count(*)::int from retail_private.delivered) delivered,(select count(*)::int from retail_private.core_grants) grants,(select count(*)::int from retail_private.attempts) attempts,(select count(*)::int from mock_private.attempts where result is not null) history,(select count(*)::int from public.verification_requests) financial`);
  const before=await summary();
  await q('update retail_private.accounts set enabled=false where user_id=$1',[basic.id]);
  eq((await req(basic,retail)).body,{enabled:false}); eq((await start(basic)).status,403);
  eq(await summary(),before);
  await q('update retail_private.controls set enabled=false where id');
  eq((await req(tierActors[2],retail)).body,{enabled:false});
  eq((await start(tierActors[2])).status,403);
  await stop(); await listen({RETAIL_ENTITLEMENTS_PREVIEW_ENABLED:'false'});
  eq((await req(tierActors[2],retail)).status,404);
  eq(await summary(),before);
  return {before,after:await summary(),revoked:403,serverOff:404};
 });
} catch(e) {
 checksStopped=true; process.exitCode=1;
 console.log('P2TX '+JSON.stringify({id:'HARNESS_SETUP',status:'ERROR',name:e.name,code:e.code,site:String(e.stack||'').split('\n').find(x=>x.includes('p2a-independent-transactions.mjs'))?.trim()}));
} finally {
 await q('update retail_private.controls set enabled=false where id').catch(()=>{});
 await stop();
 await pool.end();
 console.log('P2TX SUMMARY '+JSON.stringify({passed:out.filter(x=>x.status==='PASS').length,failed:out.filter(x=>x.status==='FAIL').length,checksStopped}));
}
