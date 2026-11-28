import assert from 'node:assert/strict'
import {randomUUID,randomBytes} from 'node:crypto'
import {execFileSync,spawn} from 'node:child_process'
import {existsSync,readdirSync,readFileSync,appendFileSync} from 'node:fs'
import {setTimeout as delay} from 'node:timers/promises'
import pg from 'pg'
import {createClient} from '@supabase/supabase-js'
import {createRequire} from 'node:module'
const {schoolPreviewEnabled,submitSchoolDemo,reviewSchoolDemos}=createRequire(import.meta.url)('../../lib/school-demo-http.ts')
import {api as windowsApi,safeEnvironment,validateStatus} from '../../scripts/local-staging/guards.mjs'
import {browserChecks} from './p1-browser.mjs'
import {dbChecks} from './p1-db.mjs'
const rows=[]
const check=async(id,fn)=>{
  try {
    const detail=await fn()
    rows.push({id,status:'PASS',detail:typeof detail==='string'?detail:'Assertions passed.'})
    console.log('P1 PASS '+id+' | '+rows.at(-1).detail)
    return true
  } catch(e) {
    // Only report sanitized QA details, not local sessions or returned contact payloads.
    const loc=(e.stack||'').split('\n').find(l=>/p1-(browser|db|acceptance)\.mjs:\d+/.test(l))?.match(/p1-[\w-]+\.mjs:\d+/)?.[0]
    const detail=String(e.message||'').startsWith('QA:')?String(e.message):[e.name,e.code,loc,typeof e.actual==='number'&&typeof e.expected==='number'?'observed='+e.actual+' expected='+e.expected:null].filter(Boolean).join(' ')
    rows.push({id,status:'FAIL',detail})
    console.log('P1 FAIL '+id+' | '+detail)
    process.exitCode=1
    return false
  }
}
assert(!existsSync('supabase/.temp/project-ref'))
assert(readdirSync('.').filter(x=>/^\.env($|\.)/.test(x)).every(x=>x==='.env.example'))
const cfg=JSON.parse(execFileSync('npx',['--yes','supabase@3.4.0','status','-o','json'],{encoding:'utf8',stdio:['ignore','pipe','pipe']}))
assert.equal(cfg.API_URL,'http://127.0.0.1:59321')
const database=new URL(cfg.DB_URL)
assert.equal(database.hostname,'127.0.0.1');assert.equal(database.port,'59322');assert.equal(database.pathname,'/postgres');assert.equal(database.search,'')
const pool=new pg.Pool({connectionString:cfg.DB_URL,max:12})
const options={auth:{autoRefreshToken:false,persistSession:false,detectSessionInUrl:false}}
const admin=createClient(cfg.API_URL,cfg.SERVICE_ROLE_KEY,options)
const baseUrl='http://127.0.0.1:4325', post='/api/schools/demo-requests', priv='/api/institutional/demo-requests'
const env={PATH:process.env.PATH,HOME:process.env.HOME,TMPDIR:process.env.RUNNER_TEMP,NEXT_TELEMETRY_DISABLED:'1',NEXT_PUBLIC_SITE_URL:baseUrl,NEXT_PUBLIC_SUPABASE_URL:cfg.API_URL,NEXT_PUBLIC_SUPABASE_ANON_KEY:cfg.ANON_KEY,SUPABASE_SERVICE_ROLE_KEY:cfg.SERVICE_ROLE_KEY,INSTITUTIONAL_MVP_ENABLED:'true',INSTITUTIONAL_LICENSING_ENABLED:'true',INSTITUTIONAL_REPORTS_ENABLED:'true',AI_COST_CONTROLS_ENABLED:'false',INSTITUTIONAL_AI_ENABLED:'false',AI_PROVIDER_MODE:'stub',SCHOOL_PARTNERSHIP_PREVIEW_ENABLED:'true',SCHOOL_DEMO_MODE:'dry-run',SCHOOL_DEMO_HASH_KEY:randomBytes(32).toString('hex')}
let app
const stop=async()=>{if(!app||app.exitCode!==null||app.signalCode!==null)return;const x=new Promise(resolve=>app.once('exit',resolve));app.kill('SIGTERM');await x}
const boot=async(extra={})=>{
  await stop()
  app=spawn(process.execPath,['node_modules/next/dist/bin/next','dev','--hostname','127.0.0.1','--port','4325'],{env:{...env,...extra},stdio:'ignore'})
  for(let i=0;i<90;i++){
    if(app.exitCode!==null)break
    try{if((await fetch(baseUrl+'/auth/login',{signal:AbortSignal.timeout(3000)})).ok)return}catch{}
    await delay(500)
  }
  throw Error('QA: isolated Next app did not start')
}
const actor=async()=>{
  const email=randomUUID()+'@example.invalid',password=randomUUID()+'A1!'
  const created=await admin.auth.admin.createUser({email,password,email_confirm:true});assert.ok(!created.error)
  const id=created.data.user.id
  await pool.query("update public.users set data=data||$2::jsonb where id=$1",[id,{role:'student',displayName:'Independent QA synthetic',onboardingCompleted:true,learningMode:'exam',examType:'WAEC',subjects:['Economics'],subscription:'free'}])
  const client=createClient(cfg.API_URL,cfg.ANON_KEY,options)
  const x=await client.auth.signInWithPassword({email,password});assert.ok(!x.error)
  return {id,email,password,token:x.data.session.access_token,session:x.data.session,client}
}
try {
  await check('S01',async()=>{
    let reached=0
    const cases=[{}, {SCHOOL_PARTNERSHIP_PREVIEW_ENABLED:'true'},{SCHOOL_PARTNERSHIP_PREVIEW_ENABLED:'true',SCHOOL_DEMO_MODE:'live'},{SCHOOL_PARTNERSHIP_PREVIEW_ENABLED:'true',SCHOOL_DEMO_MODE:'dry-run',VERCEL_ENV:'production'}]
    for(const f of cases){
      assert.equal(schoolPreviewEnabled(f),false)
      assert.equal((await submitSchoolDemo(new Request(baseUrl+post,{method:'POST'}),{enabled:schoolPreviewEnabled(f)},async()=>{reached++})).status,404)
      assert.equal((await reviewSchoolDemos(new Request(baseUrl+priv),{enabled:schoolPreviewEnabled(f)},()=>{reached++})).status,404)
    }
    assert.equal(reached,0)
    await boot({SCHOOL_PARTNERSHIP_PREVIEW_ENABLED:'false'})
    for(const [p,method] of [[post,'POST'],[priv,'GET']]){
      assert.equal((await fetch(baseUrl+p,{method,redirect:'manual'})).status,404,'QA: closed API '+p)
    }
    for(const path of ['/schools','/app/institutional/partnership']){
      const response=await fetch(baseUrl+path,{redirect:'manual'})
      const body=await response.text()
      // Next App Router may stream its not-found UI with status 200; prove the
      // capability and content are unavailable, and keep strict API status checks.
      assert.ok([404,200].includes(response.status),'QA: unexpected closed page status '+path)
      assert.match(body,/NEXT_HTTP_ERROR_FALLBACK;404|This page could not be found/i,'QA: missing closed page state '+path)
      assert.doesNotMatch(body,/Exam revision for Nigerian secondary schools|Staff demonstration request|Refresh private queue/i,'QA: gated page content visible '+path)
    }
    assert.equal((await pool.query('select enabled from school_partnership.controls')).rows[0].enabled,false)
    return 'Default-off real local pages render the not-found state and no gated content; both APIs return 404. Four independently forced closed gate configurations returned before any backend callback; migration control false.'
  })
  await boot()
  await pool.query('update school_partnership.controls set enabled=true')
  await pool.query('update institutional_private.controls set enabled=true')
  const operator=await actor(),staff=await actor(),learner=await actor()
  await pool.query('insert into institutional_private.operators(user_id) values($1)',[operator.id])
  await browserChecks({baseUrl,origin:baseUrl,supabaseUrl:cfg.API_URL,pool,operator,staff,learner,check,revokeOperator:active=>pool.query('update institutional_private.operators set active=$2 where user_id=$1',[operator.id,active])})
  await check('S12 S13',async()=>{
    const origin='http://127.0.0.1:4325'
    const harness={enabled:true,origin,hashKey:'synthetic-acceptance-test-only-0123456789'}
    const now=Date.parse('2026-11-28T20:00:00Z')
    const valid={request_id:randomUUID(),school:'Synthetic Harbor',role:'principal',email:'demo@harbor.example.invalid',preferred_time:'',adult_staff:true,website:''}
    let calls=[]
    const play=(body)=>submitSchoolDemo(new Request(origin+'/api/schools/demo-requests',{method:'POST',headers:{origin,'Content-Type':'application/json'},body:JSON.stringify(body)}),harness,async(name,args)=>{calls.push(args);return {data:{id:args.p_request_id,mode:'dry-run'},error:null}},now)
    const cases=[['missing school',{school:undefined}],['child role',{role:'student'}],['personal domain',{email:'synthetic-no-send@gmail.com'}],['markup',{school:'<fictional>'}],['controls',{school:'Harbor\u0000'}],['extra data',{student_email:'synthetic@example.invalid'}],['length',{school:'a'.repeat(161)}],['declaration',{adult_staff:false}]]
    for(const [name,delta] of cases){const r=await play({...valid,...delta});assert.equal(r.status,400,name)}
    assert.equal(calls.length,0)
    
    for(const preferred_time of ['2026-11-30T25:00','2026-11-31T10:00','2026-11-01T10:00','2027-05-02T10:00'])assert.equal((await play({...valid,preferred_time})).status,400)
    assert.equal(calls.length,0)
    assert.equal((await play(valid)).status,201)
    const when={...valid,request_id:randomUUID(),preferred_time:'2026-12-02T10:00'}
    assert.equal((await play(when)).status,201)
    assert.equal(calls[0].p_preferred_time,null)
    assert.equal(new Date(calls[1].p_preferred_time).toISOString(),'2026-12-02T09:00:00.000Z')
    
    return 'Eight invalid input controls rejected server-side, without storage calls. Blank preference became null; 10:00 WAT became 09:00 UTC. Impossible calendar/time, past and >90-day values rejected before storage.'
  })
  await dbChecks({origin:baseUrl,baseUrl,pool,supabaseUrl:cfg.API_URL,anonKey:cfg.ANON_KEY,serviceRoleKey:cfg.SERVICE_ROLE_KEY,record:check,check,operator,staff,learner})
  await check('S31',async()=>{
    const cfg={API_URL:windowsApi,DB_URL:'postgresql://postgres:fictional@127.0.0.1:55422/postgres',ANON_KEY:'synthetic-anon',SERVICE_ROLE_KEY:'synthetic-service'}
    assert.equal(validateStatus(cfg),cfg)
    for(const x of [{...cfg,API_URL:'https://remote.example.invalid'}, {...cfg,DB_URL:'postgresql://postgres:fictional@remote.example.invalid:55422/postgres'}])assert.throws(()=>validateStatus(x))
    const guarded=safeEnvironment({PATH:'/synthetic',SCHOOL_PARTNERSHIP_PREVIEW_ENABLED:'true',SCHOOL_DEMO_MODE:'live',SCHOOL_DEMO_HASH_KEY:'synthetic ignored',NODE_OPTIONS:'synthetic ignored',AETHER_API_KEY:'synthetic ignored'},cfg)
    assert.equal(guarded.SCHOOL_PARTNERSHIP_PREVIEW_ENABLED,'false')
    assert.equal(guarded.SCHOOL_DEMO_MODE,'dry-run')
    for(const k of ['SCHOOL_DEMO_HASH_KEY','NODE_OPTIONS','AETHER_API_KEY'])assert.ok(!(k in guarded))
    const runtime=readFileSync('scripts/local-staging/runtime.mjs','utf8')
    const win=readFileSync('scripts/Local-Staging.ps1','utf8')
    for(const term of ['feat/p1-school-partnership','action === "school-purge"','action === "schools"','child.kill(signal)','env.SCHOOL_PARTNERSHIP_PREVIEW_ENABLED = "true"'])assert.ok(runtime.includes(term))
    assert.ok(win.includes("feat/p1-school-partnership"))
    assert.ok(win.includes("@('--workdir',$Runtime,'stop')"))
    return 'Linux exercised executable local guards: loopback accepted, synthetic remote hosts rejected, inherited overrides/secrets stripped, normal start has preview disabled and dry-run only. Branch, explicit schools/purge and Windows stop wiring inspected; actual Lenovo Windows execution NOT RUN.'
  })
} catch(e){
  await check('SETUP',async()=>{throw e})
} finally {
  await stop()
  await pool.end()
  const statuses=new Map()
  for(const row of rows)for(const id of row.id.split(/ +/)){
    if(!/^S\d\d$/.test(id))continue
    const a=statuses.get(id)??[]
    a.push(row.status);statuses.set(id,a)
  }
  const missing=Array.from({length:31},(_,i)=>'S'+String(i+1).padStart(2,'0')).filter(s=>!statuses.has(s))
  if(missing.length){console.log('P1 MISSING '+missing.join(' '));process.exitCode=1}
  console.log('P1 COVERAGE '+[...statuses.values()].filter(v=>v.every(x=>x==='PASS')).length+'/31 runtime and review criteria; S32 requires separate CI/baseline proof')
  if(process.env.GITHUB_STEP_SUMMARY)appendFileSync(process.env.GITHUB_STEP_SUMMARY,'## Independent P1 school partnership preview\n\n'+rows.map(r=>'- **'+r.status+'** '+r.id+' '+r.detail).join('\n')+'\n')
}
