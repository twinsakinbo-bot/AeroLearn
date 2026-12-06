import {readFileSync, appendFileSync} from 'node:fs';
import {randomUUID, createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import {setTimeout as sleep} from 'node:timers/promises';
import {createClient} from '@supabase/supabase-js';
import pg from 'pg';
import {simulateVerdict,fixtureSha} from './tests/fixtures/receipt-security-worker.mjs';

const base='http://127.0.0.1:4341';
let cfg,pool,admin,env;
const q=(s,a)=>pool.query(s,a), one=async(s,a)=>(await q(s,a)).rows[0];
const client=(key)=>createClient(cfg.API_URL,key,{auth:{persistSession:false,autoRefreshToken:false}});
const actors={},digest=b=>createHash('sha256').update(b).digest('hex');
let app,stage='setup',bad=false;
const notes=[];
const emit=(id,state,text)=>{const l=id+' | '+state+' | '+text;console.log(l);notes.push(l);};
const allowedCodes=new Set(['23502','23503','23505','23514','42501','42P01','42703','42883','54000','55000','57014','PGRST202','ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOENT','EACCES']);
const allowedKinds=new Set(['TypeError','SyntaxError','AssertionError','TimeoutError','AuthApiError','AuthRetryableFetchError']);
const safeDetails=new WeakMap();
const diagnostics=(e)=>{
 const code=allowedCodes.has(e?.code)?e.code:undefined;
 const status=[400,401,403,404,408,409,413,422,429,500,502,503,504].includes(e?.status)?e.status:undefined;
 return [allowedKinds.has(e?.name)?e.name:'Error',code&&'code='+code,status&&'http='+status].filter(Boolean).join(' ');
};
function safeError(detail){const e=new Error();safeDetails.set(e,detail);return e;}
function describe(e){return safeDetails.get(e)??diagnostics(e);}
async function at(label,fn){try{return await fn();}catch(e){throw safeError(label+': '+describe(e));}}
const ok=r=>{if(r.error)throw safeError(diagnostics(r.error));return r.data;};
async function check(id,fn){stage=id;try{const [state,message]=await fn();emit(id,state,message);}catch(e){bad=true;emit(id,'FAIL',describe(e));throw e;}}
function ensure(ok,label){if(!ok)throw safeError('assertion='+label);}
function expectStatus(response,expected,label){
 if(response.status!==expected)throw safeError('assertion='+label+' expected='+expected+' observed='+(Number.isInteger(response.status)?response.status:'unknown'));
 return response;
}
async function initialize(){
 cfg=await at('read local synthetic configuration',()=>JSON.parse(readFileSync(process.env.A1_LOCAL_CONFIG,'utf8')));
 await at('validate loopback endpoints and required local keys',()=>{
   ensure(cfg.API_URL==='http://127.0.0.1:59321','local-api-address');
   const db=new URL(cfg.DB_URL);
   ensure(['postgres:','postgresql:'].includes(db.protocol)&&db.hostname==='127.0.0.1'&&db.port==='59322'&&!db.search,'local-db-address');
   ensure([cfg.ANON_KEY,cfg.SERVICE_ROLE_KEY].every(v=>typeof v==='string'&&v.length>0),'local-keys-present');
 });
 await at('initialize local database and auth clients',()=>{
   pool=new pg.Pool({connectionString:cfg.DB_URL,statement_timeout:8000});
   admin=client(cfg.SERVICE_ROLE_KEY);
 });
 env={PATH:process.env.PATH,HOME:process.env.HOME,NEXT_TELEMETRY_DISABLED:'1',NEXT_PUBLIC_SUPABASE_URL:cfg.API_URL,NEXT_PUBLIC_SUPABASE_ANON_KEY:cfg.ANON_KEY,SUPABASE_SERVICE_ROLE_KEY:cfg.SERVICE_ROLE_KEY,NEXT_PUBLIC_SITE_URL:base,RETAIL_ENTITLEMENTS_PREVIEW_ENABLED:'true',RETAIL_PREVIEW_MODE:'synthetic',CHECKOUT_PREVIEW_ENABLED:'true',CHECKOUT_PREVIEW_MODE:'synthetic',RECEIPT_SECURITY_MODE:'synthetic',AI_EXTERNAL_EXECUTION_ENABLED:'false',INSTITUTIONAL_AI_ENABLED:'false'};
}
function launch(mode,extra={}){return spawn(process.execPath,['node_modules/next/dist/bin/next',mode,...(mode==='start'?['--hostname','127.0.0.1','--port','4341']:[])],{env:{...env,...extra},stdio:'ignore'});}
async function stop(){if(app&&app.exitCode===null&&app.signalCode===null){app.kill('SIGTERM');await new Promise(r=>app.once('exit',r));}}
async function start(enabled) {
 app=launch('start',enabled?{RECEIPT_SECURITY_FOUNDATIONS_ENABLED:'true'}:{});
 for(let i=0;i<90;i++){if(app.exitCode!==null||app.signalCode!==null)break;try{if((await fetch(base+'/api/checkout')).status===401)return;}catch{} await sleep(300);}
 throw safeError(app.exitCode!==null||app.signalCode!==null?'local app exited before readiness':'local checkout did not return unauthenticated 401 before readiness deadline');
}
async function req(actor,path,options={}){return fetch(base+path,{...options,headers:{...(actor?{Authorization:'Bearer '+actors[actor].token}:{}),...options.headers}});}
async function checkout(actor,action,orderId,data={}){return req(actor,'/api/checkout',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,orderId,...data})});}
async function order(actor){const id=randomUUID();expectStatus(await checkout(actor,'create',id,{planId:'weekly'}),200,'create-order');return id;}
function receipt(actor,ord,rev,bytes,mime='image/png'){return req(actor,'/api/checkout/orders/'+ord+'/receipt'+(bytes?'':'?revision='+rev),bytes?{method:'POST',headers:{'Content-Type':mime,'X-Upload-Id':rev},body:bytes}:{});}
function management(action,id=null,payload={}){return at('receipt-management '+action,()=>admin.rpc('receipt_security_command',{p_actor:actors.operator.id,p_action:action,p_id:id,p_payload:payload}));}
try{
 await initialize();
 if(process.argv.includes('--build')){
   const code=await at('build pinned app',()=>new Promise((resolve,reject)=>{const build=launch('build');build.once('exit',resolve);build.once('error',reject);}));
   ensure(code===0,'optimized-local-build-exit-zero');
   console.log('Optimized setup build passed');
 }else{
 await at('connect to disposable database',()=>q('select 1'));

 for(const name of ['a','operator']){
   const email='qa-a1-'+name+'-'+randomUUID()+'@example.invalid',password=randomUUID()+'!Q9a';
   const role=name==='operator'?'operator':name==='a'?'buyer A':'buyer B';
   const user=await at('create synthetic '+role,async()=>ok(await admin.auth.admin.createUser({email,password,email_confirm:true})).user);
   const session=await at('authenticate synthetic '+role,async()=>ok(await client(cfg.ANON_KEY).auth.signInWithPassword({email,password})).session);
   await at('verify synthetic identity and session for '+role,()=>{
     ensure(user?.id&&session?.access_token&&session.user?.id===user.id,'auth-session-matches-created-identity');
   });
   actors[name]={id:user.id,token:session.access_token,session};
   await at('seed profile for '+role,async()=>{
     const result=await q("update public.users set data=data||$2::jsonb where id=$1",[user.id,JSON.stringify({role:name==='operator'?'admin':'student',displayName:'Synthetic '+name,onboardingCompleted:true,studyEmailsEnabled:false,subjects:['Economics'],classLevel:'SS 3',learningMode:'exam',examType:'WAEC'})]);
     ensure(result.rowCount===1,'synthetic-profile-row-present');
   });
   await at('seed retail preview access for '+role,()=>q('insert into retail_private.accounts values($1,true)',[user.id]));
   await at('seed checkout preview access for '+role,()=>q('insert into checkout_private.accounts values($1,true)',[user.id]));
 }
 for(const [label,sql] of [
   ['enable retail preview','update retail_private.controls set enabled=true where id'],
   ['enable checkout preview','update checkout_private.controls set enabled=true where id'],
   ['enable synthetic receipt controls','update receipt_security_private.controls set uploads_enabled=true,processing_enabled=true,fixtures_enabled=true where id'],
 ])await at(label,async()=>{const result=await q(sql);ensure(result.rowCount===1,'singleton-control-row-present');});
 await at('assign synthetic payment administrator',()=>q('insert into checkout_private.payment_admins values($1,true)',[actors.operator.id]));
 await at('configure synthetic checkout account',async()=>{
   const result=ok(await admin.rpc('checkout_command',{p_actor:actors.operator.id,p_action:'configure',p_payload:{bankName:'Synthetic QA No Payment',accountName:'Synthetic Test Fixture',accountNumber:'0000000000'}}));
   ensure(result?.configured===true,'synthetic-payment-config-acknowledged');
 });
 for(const x of ['a'])await at(x==='a'?'enroll buyer A in receipt foundations':'enroll buyer B in receipt foundations',()=>q('insert into receipt_security_private.accounts(user_id) values($1)',[actors[x].id]));

 await at('start one feature-enabled local application',()=>start(true));
 const runtime=app, pid=app.pid;
 ensure(Number.isInteger(pid),'app-process-present');
 const first=await at('create protected synthetic order',()=>order('a')), rev=randomUUID();
 const original=Buffer.from('Synthetic QA original. Not a payment receipt.');
 const activeRev=randomUUID();
 await at('prepare benign synthetic original and derivative',async()=>{
  expectStatus(await receipt('a',first,rev,original),200,'protected-upload');
  const lease=ok(await management('lease'));ensure(lease.id===rev,'fixture-lease-matches');
  try{await simulateVerdict(admin,cfg.API_URL,actors.operator.id,lease);}catch{throw safeError('simulated-verdict-setup-failed');}
 });
 const asset=await one('select path,sha256 from receipt_security_private.assets where id=$1',[rev]);
 const derived=await one('select path from receipt_security_private.derivatives where asset_id=$1',[rev]);
 ensure(asset?.sha256===digest(original)&&derived?.path,'fixture-provenance');
 await at('prepare separately leased synthetic job',async()=>{
  const next=await order('a');
  expectStatus(await receipt('a',next,activeRev,Buffer.from('Synthetic active-job original.')),200,'active-fixture-upload');
  const lease=ok(await management('lease'));ensure(lease.id===activeRev&&lease.state==='processing','active-job-processing-before-stop');
 });
 const history=randomUUID(), uid=actors.a.id;
 await at('seed learning record and pre-existing monthly rights',async()=>{
  await q('insert into retail_private.lesson_history values($1,$2)',[uid,'synthetic-a1-stop-history-'+randomUUID()]);
  await q("insert into retail_private.core_grants(user_id,plan_id,starts_at,expires_at,source) values($1,'monthly',now()-interval '1 day',now()+interval '1 day','synthetic_preview')",[uid]);
  await q("insert into mock_private.attempts(id,user_id,exam,subjects,mode,questions,duration_seconds,submitted_at,result) values($1,$2,'WAEC','[\"Economics\"]','revision','[]',60,now(),'{\"score\":0}')",[history,uid]);
 });
 const rows=async(table)=>(await one("select coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text),'[]'::jsonb) data from "+table+" t")).data;
 const snapshot=async()=>Object.fromEntries(await Promise.all(['checkout_private.orders','checkout_private.receipts','checkout_private.decisions','checkout_private.bank_transactions','checkout_private.events','retail_private.core_grants','retail_private.lesson_history','mock_private.attempts','receipt_security_private.accounts','receipt_security_private.verdicts','receipt_security_private.derivatives'].map(async t=>[t,await rows(t)])));
 const bytePair=async()=>Promise.all([['checkout-receipts',asset.path],['receipt-safe-fixtures',derived.path]].map(async([bucket,path])=>digest(Buffer.from(await ok(await admin.storage.from(bucket).download(path)).arrayBuffer()))));
 const learning=async()=>{
   const resp=expectStatus(await req('a','/api/retail-learning'),200,'learner-history-http');
   const data=await resp.json(), e=data.context?.entitlement, entry=data.history?.find(x=>x.id===history);
   ensure(e?.tier==='pro'&&e.planId==='monthly'&&e.expiresAt&&entry?.score===0&&entry.submittedAt,'existing-entitlement-and-history-visible');
   return {e,entry};
 };
 const fixed=await at('capture pre-stop preservation baseline',async()=>{
  for(const role of ['a','operator']){
   const r=expectStatus(await receipt(role,first,rev),200,'pre-stop-'+role);
   ensure(/no-store/i.test(r.headers.get('Cache-Control')??'')&&digest(Buffer.from(await r.arrayBuffer()))===fixtureSha,'approved-synthetic-bytes-'+role);
  }
  const b=await bytePair();
  ensure(b[0]===digest(original)&&b[1]===fixtureSha&&b[0]!==b[1],'two-distinct-stored-byte-digests');
  const records=await snapshot(), study=await learning();
  const audit=(await q('select id,kind,to_jsonb(e) data from receipt_security_private.events e order by id')).rows;
  ensure(audit.length>0,'prior-security-audit-present');
  return {records,study,audit,b, settled:await one('select to_jsonb(a) data from receipt_security_private.assets a where id=$1',[rev])};
 });
 emit('A1-10 preflight','OBSERVED','Buyer 200; reviewer 200; synthetic derivative matched; original distinct; monthly Pro and saved attempt visible.');
 await check('A1-10',async()=>{
  ensure(ok(await management('stop'))?.stopped===true,'database-stop-acknowledged');
  const controls=await one('select uploads_enabled,processing_enabled,fixtures_enabled from receipt_security_private.controls where id');
  ensure(controls?.uploads_enabled===false&&controls?.processing_enabled===false&&controls?.fixtures_enabled===true,'database-stop-alone');
  ensure(app===runtime&&app.pid===pid&&app.exitCode===null&&app.signalCode===null,'same-feature-enabled-process');
  for(const role of ['a','operator']){
   const r=expectStatus(await receipt(role,first,rev),503,'post-commit-'+role);
   const raw=await r.text(); let payload;
   try{payload=JSON.parse(raw);}catch{throw safeError('non-json-closed-response');}
   ensure(typeof payload?.error==='string'&&Object.keys(payload).length===1&&!/https?:|\/storage\/|data:|base64|signedurl/i.test(raw)&&!r.headers.get('Location')&&!r.headers.get('Content-Disposition'),'no-fixture-or-fallback-'+role);
  }
  emit('A1-10 admission','OBSERVED','Buyer 503; reviewer 503; error-only responses; unchanged feature-enabled process; requests started after database commit.');
  ensure(ok(await admin.rpc('receipt_security_legacy_status',{p_actor:uid}))===true,'sticky-protection-remains');
  const active=await one('select state,lease_token is null fenced from receipt_security_private.assets where id=$1',[activeRev]);
  ensure(active?.state==='failed'&&active.fenced,'active-job-fenced');
  const afterAudit=(await q('select id,kind,to_jsonb(e) data from receipt_security_private.events e order by id')).rows;
  ensure(afterAudit.length===fixed.audit.length+1&&afterAudit.at(-1)?.kind==='stopped'&&JSON.stringify(afterAudit.slice(0,-1))===JSON.stringify(fixed.audit),'prior-audit-intact-one-stop-event');
  ensure(JSON.stringify(await snapshot())===JSON.stringify(fixed.records),'records-rights-history-unchanged');
  ensure(JSON.stringify(await one('select to_jsonb(a) data from receipt_security_private.assets a where id=$1',[rev]))===JSON.stringify(fixed.settled),'settled-asset-metadata-unchanged');
  ensure(JSON.stringify(await bytePair())===JSON.stringify(fixed.b),'original-and-derivative-bytes-preserved');
  ensure(JSON.stringify(await learning())===JSON.stringify(fixed.study),'learner-entitlement-and-history-unchanged');
  return ['PASS','Preserved order/receipt/verdict and historical audit, settled asset, both stored byte digests, sticky enrollment, monthly Pro and saved learning history; one stop audit event, active lease fenced. No claim about reads admitted before stop.'];
 });
 }
}catch(e){if(!bad)emit(stage,'NOT RUN',describe(e));bad=true;}
finally{
 await stop().catch(()=>{});
 if(pool)await pool.end().catch(()=>{});
 if(process.env.A1_REPORT&&notes.length)try{appendFileSync(process.env.A1_REPORT,notes.join('\n')+'\n');}
 catch(e){console.error('report | ERROR | write redacted report: '+diagnostics(e));bad=true;}
}
if(bad)process.exitCode=1;