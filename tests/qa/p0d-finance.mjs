import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { execFileSync, spawn } from 'node:child_process'
import {existsSync, readFileSync, readdirSync, appendFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {setTimeout as wait} from 'node:timers/promises'
import {createClient} from '@supabase/supabase-js'
import {chromium} from '@playwright/test'
import pg from 'pg'
const rows=[]
const check=async(ids,fn)=>{
  try{const s=await fn(); rows.push({ids,verdict:'PASS',detail:s});console.log('PASS FIN '+ids+' | '+s)}
  catch(e){const detail=e.message?.startsWith('QA:')?e.message:((e.code||e.name||'Error')+' at '+(String(e.stack||'').match(/p0d-finance\.mjs:(\d+)/)?.[1]||'unknown line'));rows.push({ids,verdict:'FAIL',detail});console.log('FAIL FIN '+ids+' | '+detail);process.exitCode=1}
}
const expect=(name,v,w)=>assert.deepEqual(v,w,'QA: '+name+' expected '+JSON.stringify(w)+' observed '+JSON.stringify(v))
const shell=(c,args)=>execFileSync(c,args,{encoding:'utf8',stdio:['ignore','pipe','pipe']})
const fixtureUrl=(raw,protocol,port)=>{const u=new URL(raw);assert.equal(u.protocol,protocol);assert.equal(u.hostname,'127.0.0.1');assert.equal(u.port,port)}
assert(!existsSync('supabase/.temp/project-ref'))
assert(readdirSync('.').filter(x=>/^\.env($|\.)/.test(x)).every(x=>x==='.env.example'))
const cfg=JSON.parse(shell('npx',['--yes','supabase@3.4.0','status','-o','json']))
fixtureUrl(cfg.API_URL,'http:','59321');fixtureUrl(cfg.DB_URL,'postgresql:','59322')
const pool=new pg.Pool({connectionString:cfg.DB_URL})
const opts={auth:{autoRefreshToken:false,persistSession:false,detectSessionInUrl:false}}
const sr=createClient(cfg.API_URL,cfg.SERVICE_ROLE_KEY,opts),users={}
const scalar=async(s,a=[])=>(await pool.query(s,a)).rows[0]
const uid=w=>users[w].uid
const number=n=>Number(n)
const ok=(r,label)=>{assert.ok(!r.error,'QA: '+label+' returned '+r.error?.code);return r.data}
const code=(r,w,label)=>expect(label,r.error?.code,w)
const flags=(q)=>pool.query('update ai_finance.controls set '+q+' where id=true')
const acting=async who=>{
  const email=randomUUID()+'@example.invalid',password=randomUUID()+'a!9'
  const user=ok(await sr.auth.admin.createUser({email,password,email_confirm:true}),'create synthetic user').user
  const sb=createClient(cfg.API_URL,cfg.ANON_KEY,opts)
  const {session}=ok(await sb.auth.signInWithPassword({email,password}),'synthetic sign-in')
  users[who]={uid:user.id,email,password,sb,session}
  await pool.query('update public.users set data=data||$2::jsonb where id=$1',[user.id,{role:'student',displayName:'Synthetic finance reviewer',onboardingCompleted:true,learningMode:'exam',examType:'WAEC',subjects:['Economics'],subscription:'free',xp:10,coins:20}])
}
const base='http://127.0.0.1:4324',path='/api/institutional/ai-costs'
const day=(t=Date.now())=>new Date(t+3600000).toISOString().slice(0,10)
const finenv={PATH:process.env.PATH,HOME:process.env.HOME,TMPDIR:process.env.RUNNER_TEMP,NEXT_TELEMETRY_DISABLED:'1',NEXT_PUBLIC_SITE_URL:base,NEXT_PUBLIC_SUPABASE_URL:cfg.API_URL,NEXT_PUBLIC_SUPABASE_ANON_KEY:cfg.ANON_KEY,SUPABASE_SERVICE_ROLE_KEY:cfg.SERVICE_ROLE_KEY,INSTITUTIONAL_MVP_ENABLED:'true',INSTITUTIONAL_LICENSING_ENABLED:'true',AI_COST_REPORTS_ENABLED:'true',AI_COST_CONTROLS_ENABLED:'true',INSTITUTIONAL_AI_ENABLED:'false',AI_PROVIDER_MODE:'stub'}
let app, browser
const stop=async()=>{if(!app||app.exitCode!==null||app.signalCode!==null)return;const p=new Promise(r=>app.once('exit',r));app.kill('SIGTERM');await p}
const boot=async extra=>{
  await stop();app=spawn(process.execPath,['node_modules/next/dist/bin/next','dev','--hostname','127.0.0.1','--port','4324'],{env:{...finenv,...extra},stdio:'ignore'})
  for(let i=0;i<85;i++){if(app.exitCode!==null)break;try{if((await fetch(base+'/auth/login',{signal:AbortSignal.timeout(3000)})).ok)return}catch{}await wait(750)}
  throw Error('QA: isolated Next app did not start')
}
const http=async(w,url,payload,org,term)=>{
  const response=await fetch(base+url,{signal:AbortSignal.timeout(22000),method:payload?'POST':'GET',headers:{
    ...(w?{Authorization:'Bearer '+users[w].session.access_token}:{}),...(payload?{'Content-Type':'application/json'}:{}),
    ...(org?{'X-Institution-Id':org}:{}),...(term?{'X-Institution-Term-Id':term}:{})
  },...(payload?{body:JSON.stringify(payload)}:{})})
  return {status:response.status,body:await response.json(),headers:response.headers}
}
const sample={question:'PRIVATE_QA_PROMPT_9471',correctAnswer:'A',selectedAnswer:'B',options:{A:'Four',B:'Five',C:'Six',D:'Seven'},subject:'Economics',model:'QA-UNAPPROVED-BODY-HINT'}
const ai=(w,o,t)=>http(w,'/api/ai-tutor',sample,o,t)
const actorArgs=(w,org,term)=>({p_actor:uid(w),p_org:org??null,p_term:term??null,p_system:false})
const reserveArgs=(w,org,term,event,over={})=>({...actorArgs(w,org,term),p_event:event,p_feature:'tutor',p_provider:'stub',p_model:'qa-finance',p_modality:'chat',p_input_bytes:320,p_input_bound:550,p_images:0,p_output_cap:300,...over})
const res=(w,o,t,event=randomUUID(),over)=>sr.rpc('ai_cost_reserve',reserveArgs(w,o,t,event,over))
const trans=(w,o,t,id,p_action,p_units={})=>sr.rpc('ai_cost_transition',{...actorArgs(w,o,t),p_event:id,p_action,p_units})
// Protocol bridge for direct database fixtures: the synthetic response names
// the already-approved model before the same historical money assertions run.
const modelProof=async(w,o,t,i,model='qa-finance',extra={})=>ok(await trans(w,o,t,i,'observe',{
  model_evidence:{'body-model':model},model_complete:true,...extra
}),'synthetic served-model evidence')
const event=id=>scalar('select state,day::text,reserved_micros,final_micros,provider_ref,outcome from ai_finance.events where id=$1',[id])
const st=async id=>(await event(id))?.state
const events=async()=>number((await scalar('select count(*) n from ai_finance.events')).n)
const money=async(p)=>{const r=await scalar('select reserved,settled,in_flight,total_calls from ai_finance.term_counters where policy_id=$1',[p]);return [number(r.reserved),number(r.settled),number(r.in_flight),number(r.total_calls)]}
const meter=async(o,d=day())=>{const r=await scalar("select reserved,settled,calls from ai_finance.school_counters where institution_id=$1 and day=$2 and subject=''",[o,d]);return r?[number(r.reserved),number(r.settled),number(r.calls)]:[0,0,0]}
const usage={input:400,output:200,cached:0}
const bounds={input_rate:100000000,output_rate:400000000,cached_rate:50000000}
async function overlap(org,ops){
  const c=await pool.connect();let p,observed=0
  try{
    await c.query('begin')
    await c.query('select institution_id from ai_finance.school_limits where institution_id=$1 for update',[org])
    p=Promise.all(ops.map(f=>f()))
    for(let i=0;i<50;i++){
      const row=await scalar("with recursive waiters(pid) as (select $1::int union select a.pid from pg_stat_activity a join waiters w on w.pid=any(pg_blocking_pids(a.pid))) select count(*)::int-1 n from waiters",[c.processID])
      observed=row.n;if(observed>=2)break;await wait(150)
    }
  }finally{try{await c.query('rollback')}finally{c.release()}}
  const result=await p
  assert.ok(observed>=2,'QA: two blocked DB sessions were not observed')
  return result
}
const price=async(model,opts=bounds,currency='NGN')=>{
  const id=randomUUID()
  await pool.query("insert into ai_finance.prices(id,provider,model,modality,version,currency,input_rate,output_rate,cached_rate,max_input_units,max_output_units,max_input_bytes,approved_by,approval_ref) values($1,'stub',$2,'chat',$3,$4,$5,$6,$7,$8,$9,$10,$11,'QA-ONLY-SYNTHETIC')",[id,model,'v-'+id.slice(0,8),currency,opts.input_rate,opts.output_rate,opts.cached_rate,opts.maxInput??600,opts.maxOutput??300,opts.maxBytes??10000,uid('operator')])
  return id
}
const allow=(policy_id,model,price_id,features=['tutor','essay'])=>pool.query("insert into ai_finance.approved_models(policy_id,provider,model,modality,price_id,features,enabled) values($1,'stub',$2,'chat',$3,$4,true)",[policy_id,model,price_id,features])
const windowSql="clock_timestamp()-interval '1 day',clock_timestamp()+interval '3 days'"
const institution=async(name)=>{
  const o=randomUUID();await pool.query('insert into public.institutions(id,name) values($1,$2)',[o,name]);return o
}
const role=async(o,w,r,alias=null)=>{
  const id=randomUUID();await pool.query('insert into public.institution_memberships(institution_id,id,user_id,role,alias) values($1,$2,$3,$4,$5)',[o,id,uid(w),r,alias]);return id
}
const schoolLimit=(o,cap=2000000)=>pool.query("insert into ai_finance.school_limits(institution_id,currency,enabled,daily_micros,learner_daily_micros,learner_daily_calls,approved_by,approval_ref) values($1,'NGN',true,$2,600000,20,$3,'QA-ONLY-LIMIT')",[o,cap,uid('operator')])
const term=async(o,name)=>{
  const cohort=randomUUID(),id=randomUUID();await pool.query('insert into public.school_cohorts(institution_id,id,name) values($1,$2,$3)',[o,cohort,name])
  await pool.query("insert into public.institutional_terms(institution_id,id,cohort_id,starts_at,ends_at,seat_cap,quoted_minor,state,approval_ref,approved_by,approved_at,created_by) values($1,$2,$3,"+windowSql+",5,100000,'active',$4,$5,clock_timestamp(),$5)",[o,id,cohort,'QA:F-'+id,uid('operator')])
  return {id,cohort}
}
const policy=async(o,t)=>{
  const id=randomUUID()
  await pool.query("insert into ai_finance.policies(id,institution_id,term_id,starts_at,ends_at,enabled,currency,learner_daily_calls,learner_daily_micros,daily_micros,term_micros,max_concurrent,approved_by,approval_ref) values($1,$2,$3,"+windowSql+",true,'NGN',20,600000,2000000,6000000,10,$4,'QA-ONLY-BUDGET')",[id,o,t,uid('operator')])
  return id
}
try{
  for(const w of ['operator','a-staff','b-staff','c-staff','teacher','learner','retail'])await acting(w)
  await pool.query('insert into institutional_private.operators(user_id) values($1)',[uid('operator')])
  await pool.query('update institutional_private.controls set enabled=true')
  await pool.query('update institutional_private.licensing_controls set enabled=true where id=true')
  await boot({})
  await check('D28',async()=>{
    const v=await http('operator',path)
    expect('real empty cost report',v.status,200)
    expect('initial defaults and empty costs',[v.body.controls.enabled,v.body.controls.school_enabled,v.body.controls.external_enabled,v.body.policies.length,v.body.events.length],[false,false,false,0,0])
    return 'Fresh local migration has all execution switches off, no approved budgets and zero event records; empty data is not a spend assumption.'
  })
  const H=await institution('Harbor Finance QA'),C=await institution('Cedar Finance QA')
  const h1=await term(H,'Harbor A'),h2=await term(H,'Harbor B'),c1=await term(C,'Cedar A')
  await role(H,'a-staff','school_admin');await role(H,'b-staff','school_admin');await role(C,'c-staff','school_admin')
  const teacherMember=await role(H,'teacher','teacher')
  await pool.query('insert into public.cohort_memberships(institution_id,cohort_id,membership_id) values($1,$2,$3)',[H,h1.cohort,teacherMember])
  const learnerMember=await role(H,'learner','learner','QA-PROTECTED')
  await pool.query('insert into institutional_private.protected_learners(user_id) values($1) on conflict do nothing',[uid('learner')])
  const hp=await policy(H,h1.id),hp2=await policy(H,h2.id),cp=await policy(C,c1.id),rp=await policy(null,null)
  await schoolLimit(H);await schoolLimit(C,2000000)
  await pool.query('update ai_finance.policies set daily_micros=20000000,term_micros=30000000,learner_daily_micros=20000000 where id=$1',[rp])
  const main=await price('qa-finance');for(const p of [hp,hp2,cp]) await allow(p,'qa-finance',main)
  const retail=await price('stub-ok',{...bounds,maxInput:24000,maxOutput:16384,maxBytes:250000});await allow(rp,'stub-ok',retail,['tutor'])
  await flags("retail_policy_id='"+rp+"',enabled=true,external_enabled=false")
  await check('D02',async()=>{
    const files=['ai-chat','ai-quiz','ai-flashcards','ai-tutor','ai-essay-grader','aloc/review','lessons/generate-draft','lessons/pipeline']
    for(const f of files)assert.match(readFileSync('app/api/'+f+'/route.ts','utf8'),/withAiAuthorization\s*\(/)
    for(const f of ['lessons','aloc'])assert.match(readFileSync('app/api/automation/'+f+'/route.ts','utf8'),/pipeline|aloc\/review|review\/route/)
    const tree=(d)=>readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?tree(d+'/'+e.name):[d+'/'+e.name])
    const urls=tree('app').concat(tree('lib')).filter(f=>/\.[tj]sx?$/.test(f)).filter(f=>/(coarena\.ai\/api\/v1|obasi-ai\.vercel\.app\/api\/v1)/.test(readFileSync(f,'utf8')))
    expect('fixed model provider transports',urls,['lib/ai-provider.ts'])
    return 'Tracked 8 wrapped inference routes, 2 background delegation paths, and one shared transport module in app/lib. No additional hard-coded provider transport found; used with runtime tests.'
  })
  await check('D04 D05 D06',async()=>{
    const k=await events()
    expect('default school HTTP',(await ai('a-staff',H,h1.id)).status,403)
    code(await res('a-staff',H,h1.id),'42501','default school DB boundary')
    expect('retail omission denied',(await ai('a-staff')).status,403)
    code(await res('a-staff',H,c1.id),'42501','mixed school term')
    expect('header pair',(await ai('a-staff',H)).status,400)
    for(const route of ['ai-chat','ai-tutor','ai-quiz','ai-flashcards','ai-essay-grader']){
      expect('protected '+route,(await http('learner','/api/'+route,sample)).status,403)
    }
    await pool.query('update public.institution_memberships set active=false where id=$1',[learnerMember])
    expect('withdrawn protected retail omission',(await ai('learner')).status,403)
    code(await res('learner',H,h1.id),'42501','protected school DB')
    expect('no denied financial events',await events(),k)
    return 'Poor or missing school context, wrong term, disabled school controls and protected learner (also after withdrawal) denied at ordinary routes/service gate with zero new financial events.'
  })
  await check('D07 X06',async()=>{
    const good=await ai('retail');expect('approved retail stub',good.status,200)
    assert.match(good.body.explanation,/Synthetic provider response/)
    const item=await scalar("select e.final_micros, e.reserved_micros, p.model from ai_finance.events e join ai_finance.prices p on p.id=e.price_id where e.policy_id=$1",[rp])
    expect('actual 80 input + 20 output and model configured',[number(item.final_micros),item.model],[16000,'stub-ok'])
    const before=await events()
    await pool.query("update ai_finance.approved_models set enabled=false where policy_id=$1",[rp])
    try{expect('missing approved pricing fails closed',(await ai('retail')).status,403);expect('no unpriced event',await events(),before)}
    finally{await pool.query('update ai_finance.approved_models set enabled=true where policy_id=$1',[rp])}
    return 'Independent retail synthetic tutor returned expected explanation, used approved stub (not body override) and settled 16,000 µNGN; unapproved pricing returned 403 without a new event.'
  })
  await flags('school_enabled=true')
  await check('D08 D09',async()=>{
    const before=await events()
    for(const over of [
      {p_model:'qa-no-price'},{p_provider:'coarena'},{p_model:'qa-no-backup'}
    ])code(await res('a-staff',H,h1.id,randomUUID(),over),'42501','unknown pricing/provider')
    const usd=await price('qa-foreign-currency',bounds,'USD');await allow(hp,'qa-foreign-currency',usd)
    code(await res('a-staff',H,h1.id,randomUUID(),{p_model:'qa-foreign-currency'}),'42501','currency mismatch')
    const rev=await price('qa-revoked');await allow(hp,'qa-revoked',rev)
    await pool.query("insert into ai_finance.price_revocations(price_id,reason) values($1,'operator')",[rev])
    code(await res('a-staff',H,h1.id,randomUUID(),{p_model:'qa-revoked'}),'42501','revoked rate')
    for(const over of [{p_input_bytes:10001},{p_input_bound:601},{p_images:1},{p_output_cap:301},{p_output_cap:0},{p_modality:'audio'}]){
       const r=await res('a-staff',H,h1.id,randomUUID(),over)
       code(r,over.p_modality?'42501':'22023','unapproved width/mode')
    }
    expect('all invalid candidates left ledger untouched',await events(),before)
    return 'Unknown/unapproved/revoked model, foreign currency and provider closed before any event; over-byte/context/image/output limits rejected; no approved audio billing falls closed.'
  })
  const sumDate=day()
  const setPrior=async()=>{
    await pool.query('update ai_finance.term_counters set settled=5000000 where policy_id=$1',[hp])
    await pool.query("insert into ai_finance.school_counters(institution_id,day,subject,settled) values($1,$2,'',1700000)",[H,sumDate])
    for(const [w,x] of [['a-staff',150000],['b-staff',200000]]){
      await pool.query('insert into ai_finance.subjects(user_id) values($1) on conflict do nothing',[uid(w)])
      await pool.query('insert into ai_finance.school_counters(institution_id,day,subject,settled) select $1,$2,reference::text,$3 from ai_finance.subjects where user_id=$4',[H,sumDate,x,uid(w)])
    }
  }
  await setPrior()
  let raceWinner
  await check('D10 D11 D13 D14',async()=>{
    const specs=[['a-staff',h1.id,randomUUID(),hp],['b-staff',h2.id,randomUUID(),hp2]]
    const r=await overlap(H,specs.map(([w,t,i])=>()=>res(w,H,t,i)))
    expect('one cross-term winner',r.map(x=>x.error?.code??'OK').sort(),['54000','OK'])
    const at=r.findIndex(x=>!x.error);raceWinner=specs[at]
    expect('price units and 600/300 ceiling',[r[at].data.currency,number(r[at].data.reserved_micros)],['NGN',180000])
    expect('before settlement school held/spent/calls',await meter(H,sumDate),[180000,1700000,1])
    expect('loser has no event',await event(specs[1-at][2]),undefined)
    const [w,t,i,p]=raceWinner
    const dispatch=ok(await trans(w,H,t,i,'dispatch'),'dispatch')
    expect('exactly one provider authorization',dispatch.dispatch,true)
    await modelProof(w,H,t,i)
    const same=await overlap(H,[()=>trans(w,H,t,i,'settle',usage),()=>trans(w,H,t,i,'settle',usage)])
    for(const x of same)expect('idempotent final usage',number(ok(x,'settle').final_micros),120000)
    code(await trans(w,H,t,i,'settle',{...usage,output:201}),'23505','conflicting replay usage')
    expect('once-only debit and release',await meter(H,sumDate),[0,1820000,1])
    expect('remaining school daily cap',2000000-(await meter(H,sumDate))[1],180000)
    expect('term accounting settled original policy', (await money(p)).slice(0,3),[0,(p===hp?5000000:0)+120000,0])
    expect('exactly one immutable settlement',number((await scalar('select count(*) n from ai_finance.settlements where event_id=$1',[i])).n),1)
    const second=specs[1-at],newEvent=randomUUID()
    ok(await res(second[0],H,second[1],newEvent),'remaining exact 180,000 headroom')
    expect('exact daily ceiling accepted',await meter(H,sumDate),[180000,1820000,2])
    code(await res(second[0],H,second[1]),'54000','another request after equality')
    ok(await trans(second[0],H,second[1],newEvent,'release'),'release unused exact-cap control')
    return 'Two DB sessions overlapped across terms. Exactly one 180,000 hold (school 1,880,000 exposure); one 120,000 settlement, 60,000 released, zero held, 180,000 daily room. Duplicate settlement one record; conflict rejected. Exact ceiling 2,000,000 accepted; next denied.'
  })
  await check('D12 D16',async()=>{
    const id=randomUUID(),w='c-staff',o=C,t=c1.id
    const results=await overlap(o,[()=>res(w,o,t,id),()=>res(w,o,t,id)])
    expect('duplicate reservation outcomes',results.map(x=>ok(x,'res replay').replayed).sort(),[false,true])
    code(await res(w,o,t,id,{p_output_cap:299}),'23505','conflicting reused financial identity')
    const dispatch=await overlap(o,[()=>trans(w,o,t,id,'dispatch'),()=>trans(w,o,t,id,'dispatch')])
    expect('duplicate dispatch one authorization',dispatch.map(x=>ok(x,'dispatch replay').dispatch).sort(),[false,true])
    await modelProof(w,o,t,id)
    code(await trans(w,o,t,id,'release'),'42501','cannot release dispatched')
    ok(await trans(w,o,t,id,'settle',usage),'tidy first event')
    const cancel=randomUUID(),prior=await money(cp)
    ok(await res(w,o,t,cancel),'cancel fixture')
    for(let i=0;i<2;i++)ok(await trans(w,o,t,cancel,'release'),'release/replay')
    expect('release only hold, request still counted',await money(cp),[prior[0],prior[1],prior[2],prior[3]+1])
    expect('released state',await st(cancel),'released')
    return 'Same event under overlapping reservation and dispatch yielded one hold and one provider authorization. Never-dispatched 180,000 hold released once; request count retained. Dispatched release denied.'
  })
  await check('D15',async()=>{
    const w='c-staff',o=C,t=c1.id
    const current=(await money(cp))[1]
    await pool.query('update ai_finance.school_limits set daily_micros=12000000 where institution_id=$1',[o])
    const alt=await term(C,'Cedar B'),altP=await policy(C,alt.id)
    await allow(altP,'qa-finance',main)
    const set=async(k,v)=>pool.query('update ai_finance.policies set '+k+'=$2 where id=$1',[cp,v])
    for(const [k,v,restore] of [
      ['learner_daily_calls',1,20],['learner_daily_micros',current+179999,600000],
      ['daily_micros',current+179999,2000000],['term_micros',current+179999,6000000]
    ]){
      await set(k,v)
      code(await res(w,o,t),'54000',k+' independent cap')
      await set(k,restore)
    }
    const i=randomUUID()
    await set('max_concurrent',1);ok(await res(w,o,t,i),'one concurrent slot')
    code(await res(w,o,t),'54000','concurrent cap')
    await set('max_concurrent',10)
    await pool.query('update ai_finance.school_limits set learner_daily_micros=$2 where institution_id=$1',[o,current+180000])
    code(await res(w,o,alt.id),'54000','same per-actor school-wide cap across terms')
    ok(await trans(w,o,t,i,'release'),'release slot')
    await pool.query('update ai_finance.school_limits set learner_daily_micros=4000000 where institution_id=$1',[o])
    return 'Separate controls rejected account calls, account cost, term daily, term total, and held concurrency. Second Cedar term could not reset the same account school-wide cap. School daily cap independently tested in cross-term race.'
  })
  let timeoutId,lateOld
  await check('D17 D23',async()=>{
    const w='c-staff',o=C,t=c1.id
    const before=await money(cp)
    timeoutId=randomUUID()
    ok(await res(w,o,t,timeoutId),'uncertain reserve')
    ok(await trans(w,o,t,timeoutId,'dispatch'),'uncertain dispatch')
    await modelProof(w,o,t,timeoutId)
    ok(await trans(w,o,t,timeoutId,'uncertain',{outcome:'timeout'}),'uncertain')
    code(await trans(w,o,t,timeoutId,'release'),'42501','uncertainty cannot release')
    expect('uncertain term retains whole ceiling',(await money(cp)).slice(0,3),[180000,before[1],1])
    const fallback=await price('qa-approved-backup');await allow(cp,'qa-approved-backup',fallback)
    await pool.query('update ai_finance.policies set daily_micros=$2 where id=$1',[cp,before[1]+300000])
    code(await res(w,o,t,randomUUID(),{p_model:'qa-approved-backup'}),'54000','fallback must reserve, cannot reuse pending hold')
    await pool.query('update ai_finance.policies set daily_micros=2000000 where id=$1',[cp])
    const beforeDispatch=randomUUID(),afterDispatch=randomUUID()
    await pool.query('update ai_finance.policies set learner_daily_micros=4000000,daily_micros=5000000,max_concurrent=10 where id=$1',[cp])
    ok(await res(w,o,t,beforeDispatch),'stale reserved')
    ok(await res(w,o,t,afterDispatch),'stale dispatched')
    ok(await trans(w,o,t,afterDispatch,'dispatch'),'stale dispatch')
    await pool.query("update ai_finance.events set created_at=clock_timestamp()-interval '3 minutes' where id=$1",[beforeDispatch])
    await pool.query("update ai_finance.events set dispatch_at=clock_timestamp()-interval '11 minutes' where id=$1",[afterDispatch])
    const rec=id=>users.operator.sb.rpc('ai_cost_recover',{p_event:id})
    expect('operator recovery states',[ok(await rec(beforeDispatch),'recover reserved').state,ok(await rec(afterDispatch),'recover dispatched').state],['released','uncertain'])
    expect('two uncertain holds no fake refund',(await money(cp)).slice(0,3),[360000,before[1],2])
    lateOld=afterDispatch
    return 'No automatic free timeout. An aged never-dispatched hold released; an aged dispatched reservation moved to uncertain and stayed held. Two unresolved liabilities total 360,000 µNGN, no replay.'
  })
  await check('D24 D27 X05',async()=>{
    assert.ok(timeoutId,'QA: needed uncertain fixture')
    const before=await money(cp),ref=randomUUID()
    const payload={action:'reconcile',event_id:timeoutId,units:usage,evidence_ref:ref}
    expect('role-only reconciliation',(await http('c-staff',path,payload)).status,403)
    const raw={...payload,evidence_ref:'PRIVATE_QA_PROMPT_9471'}
    expect('non-opaque evidence not accepted',(await http('operator',path,raw)).status,400)
    const both=await overlap(C,[()=>http('operator',path,payload),()=>http('operator',path,payload)])
    for(const r of both){expect('authorized evidence response',r.status,200);expect('single settled amount',number(r.body.final_micros),120000)}
    expect('once-only public operator bridge', (await money(cp)).slice(0,3),[before[0]-180000,before[1]+120000,before[2]-1])
    const settlement=await scalar("select source,final_micros,evidence_ref from ai_finance.settlements where event_id=$1",[timeoutId])
    expect('immutable opaque evidence',[settlement.source,number(settlement.final_micros),settlement.evidence_ref],['operator',120000,ref])
    expect('one operator reconciliation audit',number((await scalar("select count(*) n from ai_finance.audit where action='reconcile' and target_id=$1",[timeoutId])).n),1)
    const d=await http('operator',path,null,C)
    expect('operator report',d.status,200);assert.match(d.headers.get('Cache-Control')??'',/no-store/i)
    const data=JSON.stringify(d.body)
    for(const bad of [uid('c-staff'),uid('learner'),'PRIVATE_QA_PROMPT_9471','Synthetic provider response','prompt_tokens_details',users.retail.email,ref,'evidence_ref']){
      assert.ok(!data.includes(bad),'QA: non-financial data escaped operator projection')
    }
    expect('ordinary staff cannot read telemetry',[ (await http('c-staff',path)).status,(await http('learner',path)).status ],[403,403])
    return 'Owner-controlled operator alone reconciled one 120,000 charge with opaque UUID, one audit and no replay. Role-denied and free-text evidence rejected. HTTP telemetry excludes raw prompts, responses, learner identities and opaque reconciliation evidence IDs. Separately test authorized provider correlation in S07.'
  })
  await check('D21',async()=>{
    const queued=randomUUID(),sent=randomUUID()
    await pool.query('update ai_finance.school_limits set daily_micros=10000000,learner_daily_micros=10000000 where institution_id=$1',[H])
    await pool.query('update ai_finance.policies set daily_micros=10000000,term_micros=10000000,learner_daily_micros=10000000 where id=$1',[hp])
    ok(await res('teacher',H,h1.id,queued),'queued learner role fixture')
    ok(await res('teacher',H,h1.id,sent),'previously dispatched role fixture')
    ok(await trans('teacher',H,h1.id,sent,'dispatch'),'before staff revoke')
    await modelProof('teacher',H,h1.id,sent)
    await pool.query('update public.institution_memberships set active=false where id=$1',[teacherMember])
    code(await trans('teacher',H,h1.id,queued,'dispatch'),'42501','same request after live membership revocation')
    expect('queued never dispatched',await st(queued),'reserved')
    expect('legitimate previous liability settles',(await trans('teacher',H,h1.id,sent,'settle',usage)).data?.state,'settled')
    ok(await trans('teacher',H,h1.id,queued,'release'),'remove not-dispatched hold')
    return 'Live teacher revocation blocked pending dispatch. Existing dispatched event remained safely settleable; no provider call authorized for the stale role.'
  })
  await check('D22',async()=>{
    const row=await scalar('delete from ai_finance.term_counters where policy_id=$1 returning *',[cp])
    try{
      const before=await events()
      const attempt=await res('c-staff',C,c1.id)
      assert.ok(attempt.error,'QA: missing required counter allowed inference')
      expect('missing counters did not authorize event',await events(),before)
      const report=await http('operator',path,null,C)
      expect('missing counter truthfulness',report.status,503)
      expect('error without partial zero totals',Object.keys(report.body),['error'])
    }finally{
      await pool.query('insert into ai_finance.term_counters(policy_id,reserved,settled,in_flight,total_calls) values($1,$2,$3,$4,$5)',[row.policy_id,row.reserved,row.settled,row.in_flight,row.total_calls])
    }
    return 'Removing one required disposable counter blocked reserves, created zero events and made the report return 503 without fabricated totals.'
  })
  await check('D25',async()=>{
    const other=await institution('Cedar WAT QA'),t=await term(other,'WAT').then(x=>x.id),p=await policy(other,t)
    await role(other,'c-staff','school_admin');await schoolLimit(other);await allow(p,'qa-finance',main)
    const id=randomUUID(),current=day(),old='2026-01-11'
    ok(await res('c-staff',other,t,id),'WAT held request');ok(await trans('c-staff',other,t,id,'dispatch'),'WAT fixture earlier send')
    await modelProof('c-staff',other,t,id)
    await pool.query('update ai_finance.school_counters set day=$2 where institution_id=$1',[other,old])
    await pool.query('update ai_finance.daily_counters set day=$2 where policy_id=$1',[p,old])
    await pool.query('update ai_finance.events set day=$2 where id=$1',[id,old])
    const tx=await pool.connect()
    try{
      await tx.query('begin');await tx.query("set local time zone 'Pacific/Honolulu'")
      const dates=(await tx.query("select (timestamptz '2026-01-11T22:59:59Z' at time zone 'Africa/Lagos')::date::text before,(timestamptz '2026-01-11T23:00:00Z' at time zone 'Africa/Lagos')::date::text after")).rows[0]
      expect('WAT true UTC boundaries under Honolulu session',[dates.before,dates.after],['2026-01-11','2026-01-12'])
    }finally{try{await tx.query('rollback')}finally{tx.release()}}
    const next=randomUUID();ok(await res('c-staff',other,t,next),'new-day reserve')
    ok(await trans('c-staff',other,t,id,'settle',usage),'old-day settle')
    expect('previous WAT day charged',await meter(other,old),[0,120000,1])
    expect('new WAT day only new reservation',await meter(other,current),[180000,0,1])
    expect('combined term exposure across WAT dates',(await money(p)).slice(0,3),[180000,120000,1])
    ok(await trans('c-staff',other,t,next,'release'),'tidy current day')
    return 'Controlled prior-day ledger: 120,000 settlement applies only to original WAT day, while new day held 180,000. The shared term reflected both. Honolulu session verified 22:59:59/23:00 UTC date boundary.'
  })
  await check('D29',async()=>{
    const o=await institution('Harbor Warning QA'),t=(await term(o,'Warnings')).id,p=await policy(o,t)
    await role(o,'b-staff','school_admin');await schoolLimit(o,250000);await allow(p,'qa-finance',main)
    const controls=await scalar('select warnings_enabled from ai_finance.school_limits where institution_id=$1',[o])
    expect('warnings default off',controls.warnings_enabled,false)
    await pool.query('update ai_finance.school_limits set warnings_enabled=true,warning_percent=60,pause_percent=70 where institution_id=$1',[o])
    code(await res('b-staff',o,t,randomUUID(),{p_feature:'essay'}),'54000','pending optional review would cross threshold')
    const id=randomUUID();ok(await res('b-staff',o,t,id),'ordinary formative reserve unaffected')
    const dashboard=await http('operator',path,null,o)
    expect('warning UI feed',dashboard.status,200)
    expect('reserved exposure drives warning',[number(dashboard.body.school_budgets[0].reserved),dashboard.body.school_budgets[0].warnings_enabled],[180000,true])
    ok(await trans('b-staff',o,t,id,'release'),'tidy warning reservation')
    return 'Warning approval initially off. At 180,000/250,000 projected exposure, optional essay rejected at 70% pause while standard request reserved; operator feed reflects held amount and approved threshold.'
  })
  await check('D20',async()=>{
    const p=await price('qa-breach')
    await allow(cp,'qa-breach',p)
    const i=randomUUID(),w='c-staff',o=C,t=c1.id
    ok(await res(w,o,t,i,{p_model:'qa-breach'}),'breach fixture')
    ok(await trans(w,o,t,i,'dispatch'),'breach fixture dispatch')
    await modelProof(w,o,t,i,'qa-breach')
    const too={input:601,output:20000,cached:0}
    const result=ok(await trans(w,o,t,i,'settle',too),'bound breach')
    expect('unverified overrun stays uncertain',result.state,'uncertain')
    const amount=601*100+20000*400
    const request={p_event:i,p_evidence:randomUUID(),p_units:too}
    const seen=ok(await users.operator.sb.rpc('ai_cost_reconcile',request),'operator evidence')
    expect('actual liability above ceiling/term cap retained',number(seen.final_micros),amount)
    expect('receipt replay amount',number(ok(await users.operator.sb.rpc('ai_cost_reconcile',request),'operator retry').final_micros),amount)
    const state=await scalar('select enabled from ai_finance.policies where id=$1',[cp])
    const revoked=await scalar('select reason from ai_finance.price_revocations where price_id=$1',[p])
    expect('unknown live use paused and price revoked',[state.enabled,revoked.reason],[false,'bound_breach'])
    code(await res(w,o,t),'42501','paused policy does not silently reactivate')
    return 'Over-ceiling provider report stayed uncertain; opaque operator evidence recorded exactly 8,060,100 µNGN (above term cap, not clamped). Replay once, pricing revoked and policy remained off.'
  })
  await check('D19',async()=>{
    const o=await institution('Cedar Protocol QA'),t=(await term(o,'Incomplete billing')).id,p=await policy(o,t),r=await price('qa-protocol')
    await role(o,'c-staff','school_admin');await schoolLimit(o);await allow(p,'qa-protocol',r)
    const i=randomUUID(),w='c-staff'
    ok(await res(w,o,t,i,{p_model:'qa-protocol'}),'protocol fixture')
    ok(await trans(w,o,t,i,'dispatch'),'protocol dispatch')
    await modelProof(w,o,t,i,'qa-protocol')
    code(await trans(w,o,t,i,'settle',{input:400,output:200}),'22023','missing cached category does not default to free')
    ok(await trans(w,o,t,i,'uncertain',{outcome:'invalid_usage'}),'incompatible usage')
    const paused=await scalar('select enabled from ai_finance.policies where id=$1',[p])
    expect('conservative impossible-usage posture',[await st(i),(await money(p))[0],paused.enabled,!!(await scalar('select reason from ai_finance.price_revocations where price_id=$1',[r]))],['uncertain',180000,false,true])
    return 'Missing cached usage cannot settle; protocol-incompatible classification retains 180,000, pauses policy and revokes the rate. Transport missing/incomplete controls also exercised separately.'
  })
  let fake
  await check('D03',async()=>{
    const raw=shell(process.execPath,['tests/ai-provider-direct.mjs'])
    assert.match(raw,/Direct chat\/audio provider calls rejected before any transport/)
    fake=JSON.parse(shell(process.execPath,['--import','tsx','tests/qa/provider-contract-independent-p2-baseline.mjs']).trim().split('\n').at(-1))
    expect('independently instrumented unscoped dispatch count',fake.no_scope_sent,0)
    return 'Actual chat/audio direct helpers rejected before transport in the pinned scope guard. Independent provider transport replaced entirely with in-memory synthetic responses and zero unscoped calls.'
  })
  await check('D10',async()=>{
    const id=randomUUID(),before=await money(hp),w='a-staff',t=h1.id
    const hold=ok(await res(w,H,t,id),'cached usage reserve')
    expect('unchanged approved ceiling',number(hold.reserved_micros),180000)
    ok(await trans(w,H,t,id,'dispatch'),'cached usage dispatch')
    await modelProof(w,H,t,id)
    const actual=(400-100)*100+100*50+200*400
    const final=ok(await trans(w,H,t,id,'settle',{input:400,output:200,cached:100}),'cached usage settle')
    expect('uncached plus cached plus output exact cost',[number(final.final_micros),actual],[115000,115000])
    expect('remaining unused hold released and amounts unchanged otherwise',(await money(hp)).slice(0,3),[before[0],before[1]+115000,before[2]])
    expect('reasoning subset not double counted through actual adapter',[fake?.cachedUsage.state,fake?.cachedUsage.final],['settled',115000])
    return 'Full 180,000 ceiling; 300 uncached ×100 + 100 cached ×50 + 200 output ×400 = 115,000 in real DB and fake transport adapter. Reasoning subset did not add to output. Release 65,000.'
  })
  await check('X01',async()=>{
    assert.ok(fake,'QA: no fake-adapter result')
    expect('header-only success still settles verified usage',[fake.header.state,fake.header.final,fake.header.held],['settled',120000,0])
    assert.equal(fake.header.ref,fake.header.expected_ref,'QA: fake response with valid usage settled 120,000, but its header-only opaque request ID was not retained.')
    return 'Exact usage and header-only opaque ID retained.'
  })
  await check('X02',async()=>{
    assert.ok(fake,'QA: no fake-adapter result')
    expect('late HTTP 200 error is not accepted or automatically released',[fake.late.accepted,fake.late.state,fake.late.held,fake.late.final],[false,'uncertain',180000,0])
    return 'One 200 with late error and no usage was not returned as success: one dispatch, uncertain 180,000 held, zero settlement/release. Header correlation separately assessed in X01/X07.'
  })
  await check('X07',async()=>{
    assert.ok(fake,'QA: no fake-adapter result')
    assert.equal(fake.late.ref,fake.late.expected_ref,'QA: late HTTP 200 correctly held 180,000, but the uncertain event had no returned opaque header correlation ID.')
    return 'Late-error opaque correlation preserved for manual reconciliation.'
  })
  await check('X03',async()=>{
    assert.ok(fake,'QA: no fake-adapter result')
    for(const k of ['missing','incomplete'])expect(k+' categories hold exact pending amount',[fake[k].state,fake[k].held,fake[k].final],['uncertain',180000,0])
    return 'Missing usage and incomplete cached-token detail each left the full 180,000 held, without guessed billing or refund.'
  })
  await check('X04',async()=>{
    assert.ok(fake,'QA: no fake-adapter result')
    assert.ok(!fake.substitute.accepted&&fake.substitute.state==='uncertain'&&fake.substitute.held===180000,'QA: unexpected served-model substitution was accepted and settled '+fake.substitute.final+' at the requested model rate instead of holding for review.')
    return 'Unexpected served model was not accepted or charged at the requested-model rate.'
  })
  await check('D18',async()=>{
    assert.ok(fake,'QA: no fake-adapter result')
    expect('verified bill retained on provider HTTP failure',[fake.billedFailure.accepted,fake.billedFailure.state,fake.billedFailure.final,fake.billedFailure.held],[false,'settled',120000,0])
    return 'One fake HTTP 502 with complete billable usage was unaccepted by caller but settled 120,000 (released 60,000); documented separate-fallback reserve exercised against an existing hold.'
  })
  await check('S01',async()=>{
    assert.ok(fake,'QA: missing separate provider fixture')
    for(const kind of ['badJSON','bodyTimeout']){
      const x=fake[kind]
      expect(kind+' header, liability, no content and no retry',[x.ref,x.state,x.held,x.final,x.delivered,x.dispatches],[x.expected_ref,'uncertain',180000,0,null,1])
    }
    return 'Invalid JSON and synthetic body timeout each retained the already-observed header ID and the full 180,000 µNGN; zero charged, zero released, one dispatch.'
  })
  await check('S02',async()=>{
    const x=fake.badMeta
    expect('only valid allowlisted metadata survives',x.refs,{'request-id':'req-ValidSynthetic1234'})
    expect('malformed metadata does not affect valid charge',[x.state,x.final,x.held],['settled',120000,0])
    return 'Duplicate/malformed header reference, credential-like header, raw authorization and URL body ID excluded; the separate valid opaque reference and 120,000 µNGN exact charge survived.'
  })
  await check('S03',async()=>{
    const x=fake.conflict,y=fake.substitute
    for(const a of [x,y])expect('conflict/substitution returns no result or charge',[a.delivered,a.accepted,a.state,a.final,a.held,a.dispatches],[null,false,'uncertain',0,180000,1])
    const o=await institution('Cedar Served Contract QA'),t=(await term(o,'Mismatch')).id,p=await policy(o,t),r=await price('qa-contract')
    const i=randomUUID(),w='c-staff',opaque='req-ModelContractSynthetic1234'
    await role(o,w,'school_admin');await schoolLimit(o);await allow(p,'qa-contract',r)
    ok(await res(w,o,t,i,{p_model:'qa-contract'}),'contract reserve')
    ok(await trans(w,o,t,i,'dispatch'),'contract dispatch')
    await modelProof(w,o,t,i,'qa-contract',{provider_refs:{'x-coarena-request-id':opaque}})
    const res2=ok(await trans(w,o,t,i,'observe',{
      model_evidence:{'body-model':'qa-unapproved-model'},model_complete:true
    }),'observe mismatched response')
    expect('model conflict blocked under real financial state',[res2.state,res2.integrity_failure,res2.model_verified],['uncertain',true,false])
    expect('hold and budget after mismatch',await money(p),[180000,0,1,1])
    expect('same budget on school counters',await meter(o),[180000,0,1])
    const saved=await scalar('select provider_ref,model_evidence,integrity_failure from ai_finance.events where id=$1',[i])
    expect('safe persisted mismatch',[saved.provider_ref,saved.model_evidence,saved.integrity_failure],[opaque,{'body-model':'qa-contract'},true])
    expect('model conflict pauses policy and rate',[(await scalar('select enabled from ai_finance.policies where id=$1',[p])).enabled,(await scalar('select reason from ai_finance.price_revocations where price_id=$1',[r])).reason],[false,'model_integrity'])
    code(await users.operator.sb.rpc('ai_cost_reconcile',{p_event:i,p_evidence:randomUUID(),p_units:usage}),'42501','original-price reconciliation remains denied')
    expect('no settlement made',number((await scalar('select count(*) n from ai_finance.settlements where event_id=$1',[i])).n),0)
    return 'Header/body conflict and unapproved served model yielded no learner-bound adapter result and zero charge; real local ledger held 180,000 µNGN, retained the safe ID, paused policy/rate and rejected original-price reconciliation.'
  })
  await check('S05 S07',async()=>{
    const o=await institution('Harbor Correlation QA'),t=(await term(o,'Duplicate refs')).id,p=await policy(o,t),r=await price('qa-correlation')
    const i=randomUUID(),w='b-staff',ref='req-HeaderReplaySynthetic1234',second='chatcmpl-BodyReplaySynthetic1234'
    await role(o,w,'school_admin');await schoolLimit(o);await allow(p,'qa-correlation',r)
    ok(await res(w,o,t,i,{p_model:'qa-correlation'}),'correlation reserve')
    ok(await trans(w,o,t,i,'dispatch'),'correlation dispatch')
    const raw={provider_refs:{'x-coarena-request-id':ref,'body-id':second},model_evidence:{'body-model':'qa-correlation'},model_complete:true}
    const both=await overlap(o,[()=>trans(w,o,t,i,'observe',raw),()=>trans(w,o,t,i,'observe',raw)])
    for(const a of both)expect('identical observations both acknowledged',ok(a,'duplicate observation').model_verified,true)
    expect('duplicate observe does not alter hold',await money(p),[180000,0,1,1])
    for(const a of await overlap(o,[()=>trans(w,o,t,i,'settle',usage),()=>trans(w,o,t,i,'observe',raw)]))ok(a,'overlapping settle and identical observation')
    expect('once-only charge and available school headroom',await meter(o),[0,120000,1])
    expect('all references retained and zero remaining hold',await money(p),[0,120000,0,1])
    const d=await http('operator',path,null,o);expect('operator correlation route',d.status,200)
    const e=d.body.events.find(x=>x.id===i)
    expect('operator sees opaque header and body identifiers',[e.provider_ref,e.provider_refs,e.model_verified],[ref,raw.provider_refs,true])
    expect('auth boundaries',[ (await http(w,path,null,o)).status,(await http('teacher',path,null,o)).status,(await http('learner',path,null,o)).status,(await http(null,path,null,o)).status ],[403,403,403,401])
    await pool.query('update institutional_private.operators set active=false where user_id=$1',[uid('operator')])
    try{expect('same token revoked operator', (await http('operator',path,null,o)).status,403)}
    finally{await pool.query('update institutional_private.operators set active=true where user_id=$1',[uid('operator')])}
    expect('one actual immutable settlement',number((await scalar('select count(*) n from ai_finance.settlements where event_id=$1',[i])).n),1)
    return 'Two genuinely overlapping observations and an overlapping observation/settlement preserved both references and charged once: 120,000 µNGN, 60,000 released, 1,880,000 daily room. Only active operator could read correlation; school admin, teacher, learner, anonymous and revoked operator denied.'
  })
  await check('S06',async()=>{
    assert.ok(fake,'QA: missing standalone provider fixture')
    for(const k of ['deniedFallback','conflict','badJSON','bodyTimeout'])expect(k+' non-retryable failure with configured backup',[fake[k].retryable,fake[k].dispatches,fake[k].delivered],[false,1,null])
    expect('verified usage recorded on non-retryable billing denial', [fake.deniedFallback.state,fake.deniedFallback.final,fake.deniedFallback.held],['settled',120000,0])
    return 'Backup configured; financial denial, model conflict, invalid JSON and timeout still performed exactly one dispatch despite same-scope repeat attempts. Billing denial settled only verified usage (120,000 µNGN), with no learner reply.'
  })
  browser=await chromium.launch()
  const open=async(w,width)=>{
    const ctx=await browser.newContext({viewport:{width,height:900},timezoneId:'Pacific/Honolulu'})
    const page=await ctx.newPage();page.setDefaultTimeout(24000)
    try{
      await page.goto(base+'/auth/login')
      await page.locator('#email').fill(users[w].email)
      await page.locator('#password').fill(users[w].password)
      await page.getByRole('button',{name:'Sign in',exact:true}).click()
      await page.waitForURL(/\/app(?:\/|$)/)
      await page.goto(base+'/app/institutional/ai-costs')
      return {ctx,page}
    }catch(e){await ctx.close();throw e}
  }
  await check('D26',async()=>{
    const d=await http('operator',path,null,H);expect('operator Harbor report',d.status,200)
    const q=d.body.school_budgets.find(x=>x.institution_id===H),m=await meter(H)
    expect('aggregate NGN school totals and date',[q.currency,number(q.reserved),number(q.settled),d.body.timezone],['NGN',m[0],m[1],'Africa/Lagos'])
    const policy=d.body.policies.find(x=>x.id===hp),count=await money(hp)
    expect('dashboard term agrees with ledger', [number(policy.term_reserved),number(policy.term_settled)],count.slice(0,2))
    assert.ok(d.body.prices.some(v=>v.id===main&&v.model==='qa-finance'))
    assert.ok(d.body.breakdown.some(v=>v.model==='qa-finance'&&v.currency==='NGN'))
    for(const w of [360,1280]){
      const {ctx,page}=await open('operator',w)
      try{
        await page.getByRole('heading',{name:'Execution controls',exact:true}).waitFor()
        await page.getByText('Harbor Finance QA',{exact:true}).first().waitFor()
        expect('operator viewport fit '+w,await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
      }finally{await ctx.close()}
    }
    return 'Real operator dashboard at 360 and 1280 px fit without horizontal overflow; NGN daily school/term balances and exact model/rate rows matched the independent ledger.'
  })
  await check('D28',async()=>{
    const {ctx,page}=await open('operator',360)
    try{
      const refresh=page.getByRole('button',{name:'Refresh costs',exact:true}),heading=page.getByRole('heading',{name:'Execution controls',exact:true})
      await heading.waitFor()
      const rx=/\/api\/institutional\/ai-costs(?:\?|$)/
      let release
      const hold=new Promise(r=>{release=r})
      await page.route(rx,async route=>{await hold;await route.continue()})
      try{await refresh.click();await page.getByText('Loading authoritative cost counters…',{exact:true}).waitFor()}finally{release()}
      await heading.waitFor();await page.unroute(rx)
      await page.route(rx,route=>route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'Synthetic finance outage'})}))
      await refresh.click();await page.getByRole('alert').filter({hasText:'Synthetic finance outage'}).waitFor()
      expect('stale reports clear in synthetic outage',await heading.count(),0)
      await page.unroute(rx);await refresh.click();await heading.waitFor()
      await pool.query('update institutional_private.operators set active=false where user_id=$1',[uid('operator')])
      try{
        await refresh.click()
        await page.getByRole('alert').waitFor()
        expect('same-session operator revoke hides old cost figures',await heading.count(),0)
        expect('same token cannot load finance report',(await http('operator',path)).status,403)
      }finally{await pool.query('update institutional_private.operators set active=true where user_id=$1',[uid('operator')])}
      expect('no export controls',await page.getByRole('button',{name:/export/i}).count(),0)
    }finally{await ctx.close()}
    return 'Real 360px operator UI showed loading; injected 503 removed stale totals, retry recovered, and operator revocation on the same session denied report access. No export control. Fresh migration empty state inspected separately.'
  })
  await check('S04',async()=>{
    const before=await money(rp),count=await events()
    await boot({NODE_OPTIONS:'--require='+resolve('tests/qa/synthetic-response-preload.cjs')})
    const result=await ai('retail')
    expect('substituted response gives a learner-safe error',result.status,502)
    assert.ok(!JSON.stringify(result.body).includes('QA_SUBSTITUTED_RESPONSE_MUST_NOT_ESCAPE_7071'),'QA: substituted text reached learner')
    expect('one synthetic route dispatch produced one event',await events(),count+1)
    const e=await scalar('select state,final_micros,reserved_micros,integrity_failure,outcome from ai_finance.events where policy_id=$1 order by created_at desc limit 1',[rp])
    expect('real tutor route did not settle the replacement',[e.state,e.final_micros,number(e.reserved_micros),e.integrity_failure,e.outcome],['uncertain',null,2809600,true,'model_integrity'])
    expect('retail ledger only holds reserve',await money(rp),[before[0]+2809600,before[1],before[2]+1,before[3]+1])
    return 'Authenticated local tutor HTTP route with a replaced in-memory stub response returned 502 and no substituted text. Zero charge, 2,809,600 µNGN held at the approved input and route output ceiling, one event.'
  })
  await check('D30',async()=>{
    const before=await events(),count=await scalar('select count(*) n from ai_finance.settlements')
    await flags('enabled=false,school_enabled=false,external_enabled=false,system_enabled=false')
    const closed=await ai('retail')
    assert.notEqual(closed.status,200,'QA: execution allowed with master finance switch off')
    expect('no event after switch off',await events(),before)
    expect('reconciliation/history remains visible to operator',(await http('operator',path)).status,200)
    expect('settlement history unchanged',(await scalar('select count(*) n from ai_finance.settlements')).n,count.n)
    const src=readFileSync('lib/ai-provider.ts','utf8')
    assert.match(src,/currentAiScope\(\)/)
    return 'Isolated rollback: turned all execution controls off, blocked new inference and retained every event/settlement and operator report. Did not restore older unmetered provider code. All prior 64 are independently replayed in companion job.'
  })
}catch(e){
  rows.push({ids:'SETUP',verdict:'FAIL',detail:e.message?.startsWith('QA:')?e.message:'Setup failed at '+(String(e.stack).match(/p0d-finance\.mjs:(\d+)/)?.[1]||'?')+' ('+(e.code||e.name)+')'})
  console.log('FAIL FIN SETUP | '+rows.at(-1).detail);process.exitCode=1
}finally{
  await browser?.close()
  await stop()
  await pool.end()
  const covered=new Map()
  for(const r of rows)for(const id of r.ids.split(' ')){
    if(!/^[DXS][0-9]{2}$/.test(id))continue
    const counts=covered.get(id==='X07'?'X01':id)??[]
    counts.push(r.verdict);covered.set(id==='X07'?'X01':id,counts)
  }
  for(const list of ['D','X','S']){
    const results=[...covered].filter(([id])=>id.startsWith(list))
    console.log('FIN COVERAGE '+list+' '+results.filter(([,v])=>v.every(x=>x==='PASS')).length+'/'+results.length)
  }
  if(process.env.GITHUB_STEP_SUMMARY)appendFileSync(process.env.GITHUB_STEP_SUMMARY,'## Independent P0-D synthetic finance\n\n'+rows.map(x=>'- **'+x.verdict+'** '+x.ids+': '+x.detail).join('\n')+'\n')
}
