import assert from 'node:assert/strict';
import {randomUUID, createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import {existsSync,readdirSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
import pg from 'pg';
import {createClient} from '@supabase/supabase-js';
const APP='ec1207fe34b15c13e165517302008cc660e56fb8';
assert.equal(process.env.QA_APP_SHA,APP);
assert.ok(!existsSync('supabase/.temp/project-ref') && readdirSync('.').filter(x=>/^\.env(?:\.|$)/.test(x)).every(x=>x==='.env.example'));
const cfg=JSON.parse(process.env.QA_LOCAL_SUPABASE), dbUrl=new URL(cfg.DB_URL);
assert.equal(cfg.API_URL,'http://127.0.0.1:59321');
assert.deepEqual([dbUrl.hostname,dbUrl.port,dbUrl.pathname],['127.0.0.1','59322','/postgres']);
const db=new pg.Pool({connectionString:cfg.DB_URL}), query=(s,args)=>db.query(s,args);
const auth={persistSession:false,autoRefreshToken:false};
const admin=createClient(cfg.API_URL,cfg.SERVICE_ROLE_KEY,{auth});
const root='http://127.0.0.1:4334';
let app;
const successful=[],problems=[];
const clean=r=>{assert.ok(!r.error,'isolated Supabase call should succeed');return r.data;};
const preview=enabled=>query('update retail_private.controls set enabled=$1',[enabled]);
const enrollment=(a,on=true)=>query('insert into retail_private.accounts(user_id,enabled) values($1,$2) on conflict(user_id) do update set enabled=excluded.enabled',[a.id,on]);
async function learner(label,{role='student',enrolled=false,access={}}={}) {
  const email='life-'+label+'-'+randomUUID()+'@example.invalid',password=randomUUID()+'!x9';
  const {user}=clean(await admin.auth.admin.createUser({email,password,email_confirm:true}));
  const model={role,subscription:'free',proExpiresAt:null,onboardingCompleted:true,learningMode:'exam',examType:'WAEC',subjects:['Accounting'],coins:19,xp:31,...access};
  await query('update public.users set data=data||$2::jsonb where id=$1',[user.id,model]);
  const client=createClient(cfg.API_URL,cfg.ANON_KEY,{auth});
  const {session}=clean(await client.auth.signInWithPassword({email,password}));
  assert.equal(clean(await client.auth.getUser()).user.id,user.id,'auth identity matches');
  const a={id:user.id,client,token:session.access_token};
  if(enrolled)await enrollment(a);
  return a;
}
async function req(a,path,body) {
  const r=await fetch(root+path,{method:body===undefined?'GET':'POST',headers:{...(a?{Authorization:'Bearer '+a.token}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(45000)});
  return {status:r.status,body:await r.json()};
}
const expect=(r,n,msg)=>{assert.equal(r.status,n,msg);return r.body;};
const profile=async a=>clean(await a.client.from('users').select('data,version').eq('id',a.id).single());
const receipt=async(a,id)=>clean(await a.client.from('verification_requests').select('data,version').eq('id',id).single());
async function pending(a,planId='monthly',amount=2500){
  const id='independent_'+randomUUID().replaceAll('-','');
  clean(await a.client.from('verification_requests').insert({id,data:{userId:a.id,status:'pending',planId,amount,receiptUrl:'synthetic://approval/'+id,createdAt:{__ts:{s:Math.floor(Date.now()/1000),n:0}}}}));
  return id;
}
const pass=(a,id)=>req(a,'/api/subscription/trust-pass',{requestId:id});
const approve=(op,a,id)=>req(op,'/api/admin/subscriptions',{action:'approve',userId:a.id,requestId:id});
const ctx=async a=>expect(await req(a,'/api/retail-learning'),200,'learning context').context;
const start=(a,mode='revision')=>req(a,'/api/retail-learning',{requestId:randomUUID(),exam:'WAEC',subjects:['Accounting'],mode});
const saved=async(a,id)=>expect(await req(a,'/api/retail-learning?attempt='+id),200,'saved history').attempt;
const at=s=>({__ts:{s,n:0}});
const expiry=async(a,seconds)=>query('update public.users set data=jsonb_set(data,\'{proExpiresAt}\',$2::jsonb) where id=$1',[a.id,JSON.stringify(at(seconds))]);
const count=async a=>(await query('select (select count(*) from retail_private.daily_usage where user_id=$1)::int daily,(select count(*) from retail_private.weekly_usage where user_id=$1)::int weekly',[a.id])).rows[0];
async function code(plan='monthly'){
  const src='AL'+randomUUID().replaceAll('-','').slice(0,12).toUpperCase(), hash=createHash('sha256').update(src).digest('hex');
  await query("insert into public.licence_codes(id,plan_id,status) values($1,$2,'available')",[hash,plan]);
  return {raw:'AL-'+src.slice(2,6)+'-'+src.slice(6,10)+'-'+src.slice(10),hash};
}
const redeem=(a,c)=>req(a,'/api/licences/redeem',{code:c.raw});
const codeStatus=async c=>(await query('select status,redeemed_by from public.licence_codes where id=$1',[c.hash])).rows[0];
async function work(a){
  const s=expect(await start(a),200,'revision opens');
  assert.equal(s.questions.length,8);
  assert.ok(s.questions.every(q=>!('correctAnswer'in q)&&!('explanation'in q)),'in-progress response has no keys');
  const ids=s.questions.map(q=>q.id);
  const reply=expect(await req(a,'/api/mock-exams',{action:'submit',attemptId:s.id,answers:{[ids[0]]:'B',[ids[1]]:'A',[ids[2]]:'B'}}),200,'submitted once');
  assert.equal(reply.result.score,2,'2 correct, 1 incorrect, 5 unanswered');
  const history=await saved(a,s.id);
  assert.ok(JSON.stringify(history).includes('Synthetic 6 plus 1 equals 7'),'worked answers available on completed own attempt');
  return {id:s.id,history};
}
const isBasic=c=>{assert.equal(c.entitlement.tier,'basic');assert.equal(c.entitlement.grandfathered,false);};
const paid=(c,plan)=>{assert.equal(c.entitlement.planId,plan);assert.equal(c.entitlement.grandfathered,true);};
const enrolledDenial=async(a,id)=>{const r=expect(await pass(a,id),200,'enrolled own normal claim');assert.equal(r.granted,false);assert.equal(r.reason,'preview-enrolled');};
async function check(id,scope,fn){
  try{const outcome=await fn();successful.push(id);console.log('LIFE RESULT '+JSON.stringify({id,status:scope,result:outcome}));}
  catch(e){problems.push(id);const line=String(e.message).replace(/(?:AL-[0-9A-Z-]+|eyJ[-_.A-Za-z0-9]+|[\da-f]{8}-[\da-f-]{27,})/gi,'[redacted]').replace(/\s+/g,' ').slice(0,350);console.log('LIFE RESULT '+JSON.stringify({id,status:'FAIL',detail:line}));}
}
async function stop(){
  if(app?.exitCode===null){const done=new Promise(r=>app.once('exit',r));app.kill('SIGTERM');await done;}
}
async function boot(flag){
  app=spawn(process.execPath,['node_modules/next/dist/bin/next','dev','--hostname','127.0.0.1','--port','4334'],{env:{PATH:process.env.PATH,HOME:process.env.HOME,NEXT_TELEMETRY_DISABLED:'1',NEXT_PUBLIC_SUPABASE_URL:cfg.API_URL,NEXT_PUBLIC_SUPABASE_ANON_KEY:cfg.ANON_KEY,SUPABASE_SERVICE_ROLE_KEY:cfg.SERVICE_ROLE_KEY,NEXT_PUBLIC_SITE_URL:root,RETAIL_ENTITLEMENTS_PREVIEW_ENABLED:String(flag),RETAIL_PREVIEW_MODE:'synthetic',AI_COST_CONTROLS_ENABLED:'false',INSTITUTIONAL_AI_ENABLED:'false',AI_EXTERNAL_EXECUTION_ENABLED:'false'},stdio:'ignore'});
  for(let i=0;i<100;i++){if(app.exitCode!==null)break;try{if((await fetch(root+'/pricing',{signal:AbortSignal.timeout(3000)})).status===200)return;}catch{}await delay(250);}
  throw Error('Disposable application did not become ready.');
}
try {
  await preview(true);
  for(let i=0;i<44;i++)await query('insert into public.practice_questions(id,data) values($1,$2)', ['independent-life-'+i,{exam:'WAEC',subject:'Accounting',year:2026,question:'Synthetic lifecycle question '+i+': what is 6 + 1?',options:{A:'6',B:'7',C:'8',D:'9'},correctAnswer:'B',explanation:'Synthetic 6 plus 1 equals 7.',publicationStatus:'approved',source:'Disposable synthetic test'}]);
  const operator=await learner('staff',{role:'admin'});
  await boot(true);
  await check('L01','PASS_DEFENSIVE_SCOPE',async()=>{
    const a=await learner('enrolled',{enrolled:true}), id=await pending(a), before=await profile(a), pendingBefore=await receipt(a,id);
    expect(await pass(null,id),401,'anonymous ordinary path is unavailable');
    await enrolledDenial(a,id);
    assert.deepEqual(await profile(a),before);assert.deepEqual(await receipt(a,id),pendingBefore);
    const summary=(await query("select count(*)::int n,bool_and(not has_function_privilege('authenticated',p.oid,'EXECUTE') and not has_function_privilege('anon',p.oid,'EXECUTE')) closed from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('request_trust_pass','retail_preview_enrolled')")).rows[0];
    assert.equal(summary.n,2);assert.equal(summary.closed,true);
    return '401 anonymous; normal own enrolled claim declined with unchanged records; two service-function ACLs verified read-only';
  });
  await check('L02','PASS',async()=>{
    const a=await learner('legacy');await enrollment(a,false);const id=await pending(a);
    const t=Date.now(),r=expect(await pass(a,id),200,'legacy request supported');assert.equal(r.granted,true);
    assert.ok(Math.abs(Date.parse(r.expiresAt)-t-86400000)<15000,'24h temporary expiry');
    assert.equal(expect(await pass(a,id),200).reason,'already-pro');
    await expiry(a,0);
    assert.equal(expect(await pass(a,id),200).reason,'already-used');
    assert.equal((await receipt(a,id)).data.status,'pending');
    return '24 h; active repeat refused; expired repeat refused; receipt remains pending';
  });
  await check('L03','PASS',async()=>{
    const a=await learner('historical'),id=await pending(a);
    assert.equal(expect(await pass(a,id),200).granted,true);
    const previous=await profile(a);await enrollment(a);assert.deepEqual(await profile(a),previous);
    isBasic(await ctx(a));const w=await work(a);
    expect(await start(a,'full'),200,'first Basic full mock');expect(await start(a,'full'),429,'second Basic full mock');
    assert.deepEqual(await saved(a,w.id),w.history);
    return 'temporary profile preserved; Basic one/week; pre-submit keys withheld; own saved score 2/8';
  });
  await check('L04','PASS',async()=>{
    const a=await learner('expiring'),id=await pending(a);
    assert.equal(expect(await pass(a,id),200).granted,true);await enrollment(a);
    const w=await work(a);const before=await count(a); await expiry(a,0);isBasic(await ctx(a));
    await enrolledDenial(a,id);assert.deepEqual(await count(a),before);assert.deepEqual(await saved(a,w.id),w.history);
    return 'expiry leaves counters, completed history and worked explanation intact; no replacement pass';
  });
  await check('L05','PASS',async()=>{
    const a=await learner('approval',{enrolled:true}),id=await pending(a),w=await work(a), qty=await count(a);
    expect(await approve(a,a,id),403,'learner cannot use staff approval');
    expect(await approve(operator,a,id),200,'authorized synthetic approval');paid(await ctx(a),'monthly');
    const s=await receipt(a,id);assert.equal(s.data.status,'approved');assert.equal(s.data.amount,2500);
    expect(await approve(operator,a,id),409,'repeat approval is rejected');
    assert.deepEqual(await receipt(a,id),s);assert.deepEqual(await count(a),qty);assert.deepEqual(await saved(a,w.id),w.history);
    return '403 learner; 200 staff; 409 replay; one approved ₦2500 synthetic receipt, unchanged learning';
  });
  await check('L06','PASS',async()=>{
    const now=Math.floor(Date.now()/1000), ends=[at(now+1800),at(0),null];
    for(let i=0;i<ends.length;i++){
      const a=await learner('redeem'+i,{enrolled:true,access:{subscription:'pro',proExpiresAt:ends[i],trustPassRequestId:'historical-synthetic-marker'}});
      const c=await code('term');expect(await redeem(a,c),200,'valid finite licence redeems');paid(await ctx(a),'term');
      expect(await redeem(a,c),409,'same legitimate code has already been used');assert.equal((await codeStatus(c)).redeemed_by,a.id);
    }
    return 'valid term redemption from active, expired and missing-expiry temporary fixtures; same code stays one-use';
  });
  await check('L07','PASS',async()=>{
    const permanent=await learner('permanent',{enrolled:true}),id=await pending(permanent,'lifetime',1);
    expect(await approve(operator,permanent,id),200,'synthetic Lifetime approval');
    const legacy=await learner('legacy-pro',{enrolled:true,access:{subscription:'pro',proExpiresAt:null}});
    for(const [a,plan] of [[permanent,'lifetime'],[legacy,'pro']]){
      paid(await ctx(a),plan);const c=await code();expect(await redeem(a,c),409,'permanent access not replaced');assert.equal((await codeStatus(c)).status,'available');
      paid(await ctx(a),plan);
    }
    return 'Lifetime and unmarked legacy Pro retain their access; neither finite code consumed';
  });
  await check('L08','PASS',async()=>{
    const a=await learner('renewal',{enrolled:true}), id=await pending(a), w=await work(a), used=await count(a);
    expect(await approve(operator,a,id),200);const r0=await receipt(a,id);await expiry(a,0);isBasic(await ctx(a));
    const code1=await code();expect(await redeem(a,code1),200);const p1=(await profile(a)).data.proExpiresAt.__ts.s;
    const id2=await pending(a);expect(await approve(operator,a,id2),200);const p2=(await profile(a)).data.proExpiresAt.__ts.s;
    assert.ok(Math.abs(p2-p1-30*86400)<=2,'renewal adds 30 days to remaining paid time');
    assert.deepEqual(await receipt(a,id),r0);assert.deepEqual(await count(a),used);assert.deepEqual(await saved(a,w.id),w.history);
    return 'expiry to Basic; valid code then synthetic approval extends exactly 30 days; history, usage and original receipt preserved';
  });
  await check('L09','PARTIAL_RUNTIME_PLUS_SOURCE',async()=>{
    const a=await learner('serialized');const id=await pending(a);
    await enrollment(a);await enrolledDenial(a,id);isBasic(await ctx(a));
    const structure=(await query("select p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='request_trust_pass' and lower(pg_get_functiondef(p.oid)) like '%for update%'")).rows;
    assert.equal(structure.length,1);
    return 'enrollment then ordinary claim declined; profile lock present by source inspection; exact bypass-related race not replayed';
  });
  await check('L10','PARTIAL_RUNTIME',async()=>{
    const a=await learner('parallel-paid',{enrolled:true}), b=await learner('parallel-code',{enrolled:true}), id=await pending(a), c=await code('term');
    const both=await Promise.all([approve(operator,a,id),redeem(b,c)]);
    expect(both[0],200);expect(both[1],200);paid(await ctx(a),'monthly');paid(await ctx(b),'term');
    assert.equal((await receipt(a,id)).data.status,'approved');assert.equal((await codeStatus(c)).redeemed_by,b.id);
    return 'parallel legitimate approvals and code redemption succeeded across independent accounts; no adversarial issuance sequence';
  });
  await check('L11','PASS',async()=>{
    const a=await learner('gates',{enrolled:true}),id=await pending(a),state=await profile(a);
    await preview(false);await enrolledDenial(a,id);
    await stop();await boot(false);await enrolledDenial(a,id);
    await query('alter table retail_private.accounts rename to independent_temporarily_unavailable');
    let status;
    try{status=(await pass(a,id)).status;assert.ok(status>=500&&status<=599,'unavailable enrollment must fail closed');}
    finally{await query('alter table retail_private.independent_temporarily_unavailable rename to accounts');}
    assert.deepEqual(await profile(a),state);
    return 'gate-off ordinary claim denied; simulated local dependency outage '+status+'; no entitlement modification';
  });
  console.log('LIFE TOTAL '+JSON.stringify({app:APP,expected:11,reported:successful.length+problems.length,fullyVerified:successful.filter(x=>!['L01','L09','L10'].includes(x)).length,partial:successful.filter(x=>['L01','L09','L10'].includes(x)),failed:problems}));
  assert.equal(problems.length,0,'see sanitized LIFE RESULT failure rows');
}finally{await stop();await preview(false).catch(()=>{});await db.end();}
