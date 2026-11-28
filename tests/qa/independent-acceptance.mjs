/** Independent release acceptance, using only an unlinked disposable Supabase stack. */
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, appendFileSync, writeFileSync, mkdtempSync, symlinkSync, rmSync } from 'node:fs'
import { createHash, randomUUID } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import { resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { createClient } from '@supabase/supabase-js'
import pg from 'pg'
import { createServer, request as forward } from 'node:http'
import { chromium } from '@playwright/test'

const base = 'http://127.0.0.1:4324'
const evidence = resolve(process.env.QA_EVIDENCE || '.qa-evidence')
const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
mkdirSync(evidence, { recursive: true })
const rows = []
const note = (item, verdict, detail) => {
  rows.push({ item, verdict, detail })
  console.log(`${verdict} ${item}: ${detail}`)
}
const guard = async (name, action) => {
  try { note(name, 'PASS', await action()) }
  catch (e) {
    note(name, 'FAIL', e.message?.startsWith('QA:') ? e.message : e instanceof assert.AssertionError ? 'Expected and observed values differ' : e.name || 'Unexpected error')
    process.exitCode = 1
  }
}
const loopback = (raw, protocol, port) => {
  const url = new URL(raw)
  assert.ok(url.protocol === protocol && url.hostname === '127.0.0.1' && url.port === port, 'QA: Expected a loopback URL on the designated port')
  return url
}
const ok = ({ data, error }) => {
  assert.ok(!error, `QA: Local Supabase request failed (${error?.status || error?.code || 'unknown'})`)
  return data
}
const fixture = n => {
  const cents = 11 + 3 * n
  const packs = 2 + n % 5
  const expected = cents * packs
  return { n, cents, packs, expected, wrong: expected + 1 }
}
const letters = ['A','B','C','D']
const ordered = (n, expected) => {
  const options = [expected + 1, expected + 2, expected + 3]
  options.splice(n % 4, 0, expected)
  return Object.fromEntries(options.map((value, i) => [letters[i], String(value)]))
}
let app, browser, pool, cSpy
let stage = 'preflight'
async function main() {
  assert.ok(!existsSync('supabase/.temp/project-ref') && !existsSync('.supabase/project.json'), 'QA: Refusing hosted project links')
  assert.ok(readdirSync('.').filter(x => /^\.env(?:\.|$)/.test(x)).every(x => x === '.env.example'), 'QA: Refusing local or production environment files in checkout')
  const cfg = JSON.parse(execFileSync('npx',['--yes','supabase@3.4.0','status','-o','json'],{ encoding:'utf8', stdio:['ignore','pipe','pipe'] }))
  loopback(cfg.API_URL,'http:','59321')
  loopback(cfg.DB_URL,'postgresql:','59322')
  const local = { auth: { persistSession:false, autoRefreshToken:false, detectSessionInUrl:false } }
  pool = new pg.Pool({ connectionString: cfg.DB_URL })
  const admin = createClient(cfg.API_URL, cfg.SERVICE_ROLE_KEY,local)
  const accounts = new Map()
  for (const name of ['desktop','mobile','operator','admin-a','admin-b','teacher','unaffiliated','hardening','wallet','profile-version','daily','licences','badges','daily-cap','lic-a1','lic-a2']) {
    const email = `qa-${name}-${randomUUID().slice(0,8)}@example.invalid`
    const password = randomUUID() + '!Q9a'
    const user = ok(await admin.auth.admin.createUser({ email, password, email_confirm:true })).user
    const profile = { role:'student', displayName:'Synthetic QA learner', onboardingCompleted:true, learningMode:'exam', examType:'WAEC', subjects:['Economics'], subscription:'free', xp:0, coins:0, streak:0, inventory:[] }
    assert.equal((await pool.query('update public.users set data=data || $2::jsonb where id=$1',[user.id, JSON.stringify(profile)])).rowCount,1)
    const apiClient = createClient(cfg.API_URL,cfg.ANON_KEY,local)
    const signIn = ok(await apiClient.auth.signInWithPassword({ email, password }))
    assert.equal(ok(await apiClient.auth.getUser()).user.id,user.id)
    accounts.set(name,{ email,password,uid:user.id,token:signIn.session.access_token,apiClient })
  }
  for(let n=1;n<=40;n++){
    const f=fixture(n)
    const options=ordered(n,f.expected)
    const correctAnswer=letters[n%4]
    await pool.query('insert into public.practice_questions(id,data) values($1,$2)',[`qa-econ-${n}`,{
      exam:'WAEC',subject:'Economics',year:2026,question:`QA case ${n}: if each pack costs ${f.cents} units, what do ${f.packs} packs cost?`,
      options,correctAnswer,explanation:`Worked QA ${n}: ${f.cents} × ${f.packs} = ${f.expected} units.`,source:'Synthetic QA only, not teaching content'
    }])
  }
  await pool.query('update institutional_private.controls set enabled=true')
  await pool.query('update institutional_private.licensing_controls set enabled=true where id=true')
  await pool.query('insert into institutional_private.operators(user_id) values($1)',[accounts.get('operator').uid])
  const env={ PATH:process.env.PATH, HOME:process.env.HOME, TMPDIR:process.env.RUNNER_TEMP || process.env.TMPDIR,
    NEXT_TELEMETRY_DISABLED:'1', NEXT_PUBLIC_SITE_URL:base, NEXT_PUBLIC_SUPABASE_URL:cfg.API_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY:cfg.ANON_KEY, SUPABASE_SERVICE_ROLE_KEY:cfg.SERVICE_ROLE_KEY,
    INSTITUTIONAL_MVP_ENABLED:'true', INSTITUTIONAL_LICENSING_ENABLED:'true', MOCK_DRAFT_REVIEW_ENABLED:'false', VERCEL_ENV:'preview' }
  stage='local app startup'
  app=spawn(process.execPath,['node_modules/next/dist/bin/next','dev','--hostname','127.0.0.1','--port','4324'],{env,stdio:'ignore'})
  let ready=false
  for(let i=0;i<90;i++){
    if(app.exitCode!==null) break
    try { if ((await fetch(base+'/auth/login',{signal:AbortSignal.timeout(3000)})).ok) { ready=true;break } } catch {}
    await wait(750)
  }
  assert.ok(ready,'QA: Loopback app did not respond')
  stage='browser runtime'
  browser=await chromium.launch()
  for(const [width, actor] of [[1280,'desktop'],[360,'mobile']]){
    const context=await browser.newContext({viewport:{width,height:900}})
    const page=await context.newPage()
    page.setDefaultTimeout(45_000)
    let authed=false, check='sign-in'
    const snap = name => page.screenshot({path:resolve(evidence,`${width}-${name}.png`)})
    const noOverflow=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'QA: Horizontal overflow')
    await guard(`learner ${width}px`,async()=>{
      try {
        const { email, password }=accounts.get(actor)
        await page.goto(base+'/auth/login')
        await page.locator('#email').fill(email)
        await page.locator('#password').fill(password)
        await page.getByRole('button',{name:'Sign in',exact:true}).click()
        await page.waitForURL(/\/app(?:\/|$)/)
        authed=true
        check='availability'
        await page.goto(base+'/app/mock-exams')
        await page.getByLabel('Exam type',{exact:true}).selectOption('WAEC')
        const econ=page.getByRole('button',{name:'Economics 40 available · 40 with explanations',exact:true})
        await econ.waitFor()
        assert.ok(await page.getByRole('button',{name:'Mathematics Unavailable',exact:true}).isDisabled())
        assert.equal(await page.getByRole('button',{name:'Review draft Mathematics'}).count(),0)
        await noOverflow()
        await snap('bank')
        note(`learner ${width}px login and bank`, 'PASS', 'Password sign-in; 40 Economics questions with explanations; draft Mathematics unavailable; bank fits viewport')
        await page.getByLabel('Activity length',{exact:true}).selectOption('revision')
        await econ.click()
        assert.equal(await econ.getAttribute('aria-pressed'),'true','QA: Economics subject was not selected after changing activity mode')
        check='timer and navigation'
        await page.getByRole('button',{name:'Start exam',exact:true}).click()
        await page.getByText('Question 1 of 8',{exact:false}).waitFor()
        const timer=page.getByRole('timer')
        const before=await timer.innerText()
        await wait(2100)
        const after=await timer.innerText()
        const seconds=t=>{const m=t.match(/^(\d+)m (\d+)s$/);assert.ok(m);return +m[1]*60 + +m[2]}
        assert.ok(seconds(after)<seconds(before),'QA: Timer did not decrease')
        const selected=[]
        for(let i=0;i<4;i++){
          const prompt=await page.getByText(/QA case \d+:/).innerText()
          const f=fixture(+prompt.match(/QA case (\d+):/)[1])
          const value=i===3 ? f.wrong : f.expected
          await page.getByRole('button',{name:new RegExp(`^[ABCD] ${value}$`)}).click()
          selected.push({ f,value })
          if(i<3) await page.getByRole('button',{name:'Next',exact:true}).click()
        }
        for(let i=0;i<3;i++) await page.getByRole('button',{name:'Previous',exact:true}).click()
        assert.match(await page.getByRole('button',{name:new RegExp(`^[ABCD] ${selected[0].value}$`)}).getAttribute('class'),/ring-accent/)
        await noOverflow()
        await snap('timer')
        note(`learner ${width}px timed practice`, 'PASS', `8 questions; countdown ${before} to ${after}; selection retained; no horizontal overflow`)
        check='submit and review'
        let submits=0
        page.on('request',req=>{ if(req.url()===base+'/api/mock-exams' && req.method()==='POST' && req.postDataJSON()?.action==='submit') submits++ })
        await page.getByRole('button',{name:'Submit exam',exact:true}).click()
        const dialog=page.getByRole('dialog',{name:'Submit exam?'})
        await dialog.getByText('4 of 8 answered.',{exact:false}).waitFor()
        await dialog.getByRole('button',{name:'Keep working'}).click()
        await page.getByRole('button',{name:'Submit exam',exact:true}).click()
        await dialog.getByRole('button',{name:'Confirm submission'}).click()
        await page.getByRole('heading',{name:'3 of 8 correct'}).waitFor()
        assert.equal(submits,1)
        assert.equal(await page.getByText('Worked explanation:',{exact:true}).count(),8)
        for(const {f} of selected) await page.getByText(`Worked QA ${f.n}: ${f.cents} × ${f.packs} = ${f.expected} units.`,{exact:false}).waitFor()
        await noOverflow()
        await snap('score-review')
        note(`learner ${width}px scoring and review`, 'PASS', '3/8 expected and observed; one submit; eight worked explanations')
        check='persistence'
        await page.getByRole('link',{name:'View progress and history'}).click()
        const entry=page.getByText('WAEC · Economics · 3/8',{exact:false})
        await entry.waitFor()
        await page.reload()
        await entry.waitFor()
        assert.equal(await entry.count(),1)
        await entry.click()
        await page.getByText('Worked QA',{exact:false}).first().waitFor()
        const profile=(await pool.query('select data from public.users where id=$1',[accounts.get(actor).uid])).rows[0].data
        assert.equal(profile.totalQuestionsAnswered,8)
        assert.equal(profile.totalQuestionsCorrect,3)
        await noOverflow()
        await snap('history')
        return `Auth, bank, countdown ${before} to ${after}, 3/8 expected and observed (3 correct, 1 wrong, 4 blank), eight explanations, one result after refresh, no horizontal overflow`
      } catch(e) {
        if(authed) await snap('failure').catch(()=>{})
        throw new Error(`QA: ${check}`,{cause:e})
      }
    })
    await context.close()
  }
  const request=async(actor,path,org,command)=>{
    const response=await fetch(base+path,{signal:AbortSignal.timeout(15_000),method:command?'POST':'GET',headers:{
      ...(actor ? {Authorization:`Bearer ${accounts.get(actor).token}`} : {}),
      ...(org?{'X-Institution-Id':org}:{}), ...(command?{'Content-Type':'application/json'}:{})
    },...(command?{body:JSON.stringify(command)}:{})})
    return {status:response.status,body:await response.json()}
  }
  const school=(actor,org)=>request(actor,'/api/institutional',org)
  const command=async(actor,action,org,payload)=>{
    const r=await request(actor,'/api/institutional',org,{action,institution_id:org,payload})
    assert.equal(r.status,200,`QA: ${action} returned ${r.status}; expected 200`)
    return r.body
  }
  const join=async(actor,org,role)=>{
    const {token}=await command('operator','invite_staff',org,{email:accounts.get(actor).email,role})
    return (await command(actor,'accept_invite',org,{token})).id
  }
  await guard('anonymous requests and unaffiliated identity',async()=>{
    assert.equal((await school(null,null)).status,401)
    assert.equal((await request(null,'/api/mock-exams',null,{action:'start',exam:'WAEC',subjects:['Economics'],mode:'revision',requestId:randomUUID()})).status,401)
    const r=await school('unaffiliated',null)
    assert.equal(r.status,200)
    assert.deepEqual(r.body.institutions,[])
    return 'Unauthenticated requests denied (401); signed-in non-member sees no schools'
  })
  stage='synthetic school setup'
  const a=(await command('operator','create_institution',null,{name:'QA Amber School'})).institution_id
  const b=(await command('operator','create_institution',null,{name:'QA Blue School'})).institution_id
  await join('admin-a',a,'school_admin')
  await join('admin-b',b,'school_admin')
  const teacherA=await join('teacher',a,'teacher'), teacherB=await join('teacher',b,'teacher')
  const cohortA=(await command('admin-a','create_cohort',a,{name:'QA Amber cohort'})).id
  const cohortB=(await command('admin-b','create_cohort',b,{name:'QA Blue cohort'})).id
  const memberA=(await command('operator','enroll_learner',a,{user_id:accounts.get('desktop').uid,alias:'QA-AMBER'})).id
  const memberB=(await command('operator','enroll_learner',b,{user_id:accounts.get('mobile').uid,alias:'QA-BLUE'})).id
  for(const [actor,org,cohort,ids] of [['admin-a',a,cohortA,[teacherA,memberA]],['admin-b',b,cohortB,[teacherB,memberB]]]) {
    for(const membership_id of ids) await command(actor,'assign_cohort',org,{membership_id,cohort_id:cohort})
  }
  await guard('cross-school isolation',async()=>{
    for(const [actor,org,foreign,member,notMember] of [['admin-a',a,b,memberA,memberB],['admin-b',b,a,memberB,memberA]]){
      const own=await school(actor,org),blocked=await school(actor,foreign)
      assert.equal(own.status,200)
      assert.equal(blocked.status,403)
      assert.ok(own.body.memberships.some(x=>x.id===member))
      assert.ok(own.body.memberships.every(x=>x.institution_id===org&&x.id!==notMember))
      assert.ok(own.body.cohorts.every(x=>x.institution_id===org))
    }
    assert.equal((await school('unaffiliated',a)).status,403)
    return 'Each school admin can see its own enrolled learner only; opposite school and non-member denied (403)'
  })
  await guard('staff revocation on unchanged session',async()=>{
    for(const org of [a,b]) assert.equal((await school('teacher',org)).status,200)
    await command('admin-a','revoke_member',a,{id:teacherA})
    assert.equal((await school('teacher',a)).status,403)
    const retained=await school('teacher',b)
    assert.equal(retained.status,200)
    assert.deepEqual(retained.body.cohorts.map(x=>x.id),[cohortB])
    return 'Same session lost Amber access immediately (403) and retained the assigned Blue cohort (200)'
  })
  // Independent hardening checks: normal synthetic workflows and passive grants inspection.
  // Time compression is only in the disposable fixture, never in application code.
  await command('operator','enroll_learner',a,{user_id:accounts.get('hardening').uid,alias:'QA-TIME'})
  const actor='hardening'
  const uid=accounts.get(actor).uid
  const mock=payload=>request(actor,'/api/mock-exams',null,payload)
  const status=(r,n)=>assert.equal(r.status,n,`QA: Expected HTTP ${n}, observed ${r.status}`)
  const expected=(key,actual,want)=>assert.deepEqual(actual,want,`QA: ${key} expected ${JSON.stringify(want)}, observed ${JSON.stringify(actual)}`)
  const moveClock=async(id,secondsPast)=>{
    const changed=await pool.query(`update mock_private.attempts
      set started_at=clock_timestamp()-(duration_seconds+$2)*interval '1 second',
          checkpoint_at=case when checkpoint_at is not null then clock_timestamp()-($2+1)*interval '1 second' end
      where id=$1 and user_id=$3`,[id,secondsPast,uid])
    assert.equal(changed.rowCount,1)
  }
  let full, publicAnswers
  await guard('full mock server deadline',async()=>{
    const r=await mock({action:'start',exam:'WAEC',subjects:['Economics'],mode:'full',requestId:randomUUID()})
    status(r,200)
    full=r.body
    expected('full item count',full.questions.length,40)
    expected('full mock class',full.assessmentType,'formative')
    expected('server deadline minus start',Date.parse(full.deadlineAt)-Date.parse(full.startedAt),2400000)
    const prompt=full.questions[0]
    const f=fixture(+prompt.question.match(/QA case (\d+):/)[1])
    publicAnswers={[prompt.id]:letters[f.n%4]}
    const backup=await mock({action:'checkpoint',attemptId:full.id,answers:publicAnswers})
    status(backup,200)
    expected('backed up',backup.body.result,true)
    await moveClock(full.id,10)
    const late=await mock({action:'checkpoint',attemptId:full.id,answers:publicAnswers})
    status(late,409)
    return 'Expected and observed: 40-minute server deadline, pre-deadline 200 and expired checkpoint 409'
  })
  await guard('full mock checkpoint persistence and retry',async()=>{
    assert.ok(full?.id && publicAnswers,'QA: Full fixture not established')
    const first=await mock({action:'submit',attemptId:full.id,answers:{}})
    status(first,200)
    const saved=first.body.result
    expected('checkpoint-backed score',saved.score,1)
    expected('checkpoint-backed answers',saved.answers,publicAnswers)
    expected('timing',saved.timing,'recovered')
    expected('formative report eligibility',saved.reportEligible,false)
    const before=(await pool.query('select data from public.users where id=$1',[uid])).rows[0].data
    const retry=await mock({action:'submit',attemptId:full.id,answers:{}})
    status(retry,200)
    assert.deepEqual(retry.body.result,saved,'QA: Retry did not return the identical saved result')
    const after=(await pool.query('select data from public.users where id=$1',[uid])).rows[0].data
    expected('XP and coins after retry',[after.xp,after.coins],[before.xp,before.coins])
    const count=await pool.query('select count(*)::int as n from public.quiz_results where id=$1',['mock:'+full.id])
    expected('number of durable results',count.rows[0].n,1)
    return 'Expected and observed: 1/40 from checkpoint despite blank resumed submission, formative only; identical retry, one durable result and no second reward'
  })
  await guard('trusted question boundary',async()=>{
    const apiConfig=JSON.parse(readFileSync('supabase/config.jsonc','utf8')).api
    expected('PostgREST exposed schemas',apiConfig.schemas,['public'])
    const q=(await pool.query(`
      select c.relrowsecurity as rls,
      has_schema_privilege('anon','mock_private','USAGE') as anon_schema,
      has_schema_privilege('authenticated','mock_private','USAGE') as learner_schema,
      has_table_privilege('anon',c.oid,'SELECT') as anon_read,
      has_table_privilege('authenticated',c.oid,'SELECT') as learner_read,
      has_function_privilege('authenticated','public.start_mock_attempt(uuid,text,jsonb,text,jsonb,boolean,uuid)','EXECUTE') as learner_issuance,
      has_function_privilege('service_role','public.start_mock_attempt(uuid,text,jsonb,text,jsonb,boolean,uuid)','EXECUTE') as service_issuance
      from pg_class c where c.oid='mock_private.assessment_questions'::regclass`)).rows[0]
    expected('trusted access rules',q,{rls:true,anon_schema:false,learner_schema:false,anon_read:false,learner_read:false,learner_issuance:false,service_issuance:true})
    const bank=ok(await accounts.get(actor).apiClient.from('mock_question_bank').select('id').eq('exam_key','WAEC'))
    expected('public Economics fixtures',bank.filter(x=>x.id.startsWith('qa-econ-')).length,40)
    expected('private IDs in formative bank',bank.filter(x=>x.id.startsWith('qa-trusted-')).length,0)
    return 'Expected and observed: RLS on; no learner/anonymous private schema or key-read grant, no learner issuance grant; service issuance enabled and formative bank has 40 fixtures'
  })
  await guard('trusted 120-second recovery window',async()=>{
    for(const [offset,want,eligible] of [[20,'recovered',true],[135,'expired',false]]){
      const id=`qa-trusted-${offset}`
      const question={publicationStatus:'approved',exam:'WAEC',subject:'Economics',question:`Independent trusted case: ${offset} plus eight is what?`,options:{A:String(offset+8),B:String(offset+7),C:String(offset+9),D:String(offset+10)},correctAnswer:'A',explanation:`Add eight to ${offset}.`}
      await pool.query('insert into mock_private.assessment_questions(id,data) values($1,$2)',[id,question])
      const requestId=randomUUID()
      const started=(await pool.query(`select public.start_mock_attempt($1,'WAEC','["Economics"]','trusted',$2,false,$3) as v`,[uid,JSON.stringify([{...question,id}]),requestId])).rows[0].v
      expected('server-issued classification',started.assessmentType,'trusted')
      status(await mock({action:'checkpoint',attemptId:requestId,answers:{[id]:'A'}}),200)
      await moveClock(requestId,offset)
      const response=await mock({action:'submit',attemptId:requestId,answers:{}})
      status(response,200)
      const v=response.body.result
      expected('trusted timing',v.timing,want)
      expected('trusted score from checkpoint',v.score,1)
      expected('trusted report eligibility',v.reportEligible,eligible)
      const rows=await pool.query('select count(*)::int as n from mock_private.verified_assessment_results where id=$1 and institution_id=$2',[requestId,a])
      expected('rows visible to private reporting',rows.rows[0].n,Number(eligible))
    }
    const bank=ok(await accounts.get(actor).apiClient.from('mock_question_bank').select('id').eq('exam_key','WAEC'))
    expected('issued trusted keys in formative bank',bank.filter(x=>x.id.startsWith('qa-trusted-')).length,0)
    return 'Expected and observed: at +20s, recovered 1/1 and reported; at +135s, expired 1/1 saved for review but not reported; neither private item in formative bank'
  })
  await guard('server-owned rewards and idempotency',async()=>{
    const q=(await pool.query(`select
      exists(select 1 from pg_trigger where tgname='reward_fields' and tgrelid='public.users'::regclass and tgenabled='O') as profile_guard,
      has_function_privilege('authenticated','public.retail_reward(uuid,text,jsonb)','EXECUTE') as learner_rpc,
      has_function_privilege('service_role','public.retail_reward(uuid,text,jsonb)','EXECUTE') as service_rpc`)).rows[0]
    expected('reward guard and grants',q,{profile_guard:true,learner_rpc:false,service_rpc:true})
    const lesson='qa-reward-lesson'
    await pool.query('insert into public.lessons(id,data) values($1,$2)',[lesson,{subject:'Economics',status:'published',topicTitle:'QA reward lesson'}])
    const profile=async()=>(await pool.query('select data from public.users where id=$1',[uid])).rows[0].data
    const before=await profile()
    const payload={action:'lesson',payload:{lesson}}
    const first=await request(actor,'/api/gamification/reward',null,payload)
    status(first,200)
    expected('first verified award',first.body,{xp:10,coins:5})
    const again=await request(actor,'/api/gamification/reward',null,payload)
    status(again,200)
    expected('duplicate claim',again.body,{duplicate:true})
    const after=await profile()
    expected('persisted reward delta',[after.xp-before.xp,after.coins-before.coins],[10,5])
    expected('completion entries',after.completedLessons.filter(x=>x===lesson).length,1)
    return 'Expected and observed: enabled profile guard, award RPC service-only, +10 XP/+5 coins once, second completion idempotent'
  })

  // Product-level independent additions for the profile-integrity follow-up.
  stage='profile follow-up'
  const rewardPath='/api/gamification/reward'
  const call=async(who,path,payload)=>{
    const r=await fetch(base+path,{
      signal:AbortSignal.timeout(65_000),
      method:payload===undefined?'GET':'POST',
      headers:{Authorization:'Bearer '+accounts.get(who).token,...(payload===undefined?{}:{'Content-Type':'application/json'})},
      ...(payload===undefined?{}:{body:JSON.stringify(payload)})
    })
    const body=await r.json()
    status(r,200)
    return body
  }
  const reward=(who,action,payload)=>call(who,rewardPath,{action,payload})
  const whoId=who=>accounts.get(who).uid
  const readProfile=async who=>{
    const r=await pool.query('select data,version from public.users where id=$1',[whoId(who)])
    assert.equal(r.rowCount,1)
    return r.rows[0]
  }
  const seedProfile=(who,data)=>pool.query('update public.users set data=data||$2::jsonb where id=$1',[whoId(who),JSON.stringify(data)])
  const seedLesson=id=>pool.query('insert into public.lessons(id,data) values($1,$2)',[id,{subject:'Economics',status:'published',topicTitle:'Independent synthetic lesson'}])
  const dayMs=86_400_000
  const lagosDate=t=>new Date(t+3_600_000).toISOString().slice(0,10)

  // Start real requests while a temporary synthetic fixture lock is held.
  // Confirm two database writers are actually queued before lifting the lock.
  const overlap=async(who,actions)=>{
    const blocker=await pool.connect()
    let pending, seen=0
    try {
      await blocker.query('begin')
      await blocker.query('select id from public.users where id=$1 for update',[whoId(who)])
      pending=Promise.allSettled(actions.map(a=>a()))
      for(let i=0;i<120;i++){
        const r=await pool.query(`with recursive waiting(pid) as (
            select $1::int
            union
            select a.pid from pg_stat_activity a join waiting w on w.pid=any(pg_blocking_pids(a.pid))
          ) select count(*)::int-1 as n from waiting`,[blocker.processID])
        seen=r.rows[0].n
        if(seen>=2) break
        await wait(200)
      }
    } finally {
      try { await blocker.query('rollback') } finally { blocker.release() }
    }
    const results=await pending
    assert.ok(seen>=2,'QA: Infrastructure did not observe two overlapping profile writers')
    const error=results.find(x=>x.status==='rejected')
    if(error) throw error.reason
    return results.map(x=>x.value)
  }

  await guard('concurrent purchases and lesson rewards',async()=>{
    const w='wallet', lesson='qa-profile-race-lesson'
    await seedProfile(w,{coins:1000})
    await seedLesson(lesson)
    const [one,two,...claims]=await overlap(w,[
      ()=>reward(w,'purchase',{item:'gold_frame'}),
      ()=>reward(w,'purchase',{item:'sapphire_frame'}),
      ()=>reward(w,'lesson',{lesson}),()=>reward(w,'lesson',{lesson})
    ])
    assert.ok(Number.isInteger(one.balance)&&Number.isInteger(two.balance),'QA: Both purchases must return a balance')
    expected('lesson grants',claims.filter(x=>x.xp===10&&x.coins===5).length,1)
    expected('lesson duplicates',claims.filter(x=>x.duplicate===true).length,1)
    const {data:d}=await readProfile(w)
    expected('coins after both purchases plus one award',d.coins,1000-500-450+5)
    expected('XP',d.xp,10)
    expected('owned items',[...d.inventory].sort(),['gold_frame','sapphire_frame'])
    expected('completed lessons',d.completedLessons,[lesson])
    return 'Expected and observed: 1000−500−450+5 = 55 coins; 10 XP; both items persisted; one award and one duplicate after overlapping writers'
  })

  await guard('stale profile update rejection',async()=>{
    const w='profile-version'
    await seedProfile(w,{coins:600})
    const old=await readProfile(w)
    const purchase=await reward(w,'purchase',{item:'gold_frame'})
    expected('new purchase balance',purchase.balance,100)
    const after=await readProfile(w)
    expected('canonical version delta',Number(after.version)-Number(old.version),1)
    const patch=v=>pool.query("select * from public.doc_patch('users',$1,null,$2::jsonb,'[]'::jsonb,false,$3,true)",[whoId(w),JSON.stringify({displayName:'QA profile update'}),v])
    let code='success'
    try { await patch(old.version) } catch(e) { code=e.code??'unknown' }
    expected('stale write status',code,'40001')
    const unchanged=await readProfile(w)
    assert.deepEqual(unchanged,after,'QA: Rejected stale update changed the stored profile')
    await patch(after.version)
    const fresh=await readProfile(w)
    expected('fresh patch version delta',Number(fresh.version)-Number(after.version),1)
    expected('fresh patch and preserved purchase',[fresh.data.displayName,fresh.data.coins,fresh.data.inventory],['QA profile update',100,['gold_frame']])
    return 'Expected and observed: stale version rejected (40001), purchase and version unchanged; fresh patch succeeds and advances exactly one version'
  })

  await guard('duplicate login and quest rewards',async()=>{
    const w='daily'
    const now=Date.now(), today=lagosDate(now), twoDaysBack=lagosDate(now-2*dayMs)
    await seedProfile(w,{coins:25,inventory:['streak_freeze'],streak:4,longestStreak:4,lastActiveDate:twoDaysBack,lastLoginDate:twoDaysBack})
    for(let i=0;i<5;i++){const lesson='qa-profile-qualify-'+i;await seedLesson(lesson);await reward(w,'lesson',{lesson})}
    const before=await readProfile(w)
    expected('verified lesson fixture wallet',[before.data.coins,before.data.xp],[50,50])
    const login=()=>call(w,'/api/gamification/login',{})
    const loginPair=await overlap(w,[login,login])
    expected('login updated flags',loginPair.map(r=>r.updated).sort(),[false,true])
    expected('freeze used once',loginPair.filter(r=>r.usedFreeze===true).length,1)
    const claim=()=>call(w,'/api/gamification/claim',{type:'xp',tier:1})
    const claims=await overlap(w,[claim,claim])
    expected('quest coins',claims.map(r=>r.reward).sort((a,b)=>a-b),[0,20])
    expected('quest duplicates',claims.filter(r=>r.duplicate===true).length,1)
    const {data:d}=await readProfile(w)
    expected('daily profile outcome',[d.coins,d.xp,d.streak,d.lastActiveDate,d.lastLoginDate,d.inventory,d.quests.xpTier],[80,50,5,today,today,[],2])
    const ledger=(await pool.query("select event_key,coins from mock_private.reward_events where user_id=$1 and (event_key like 'login:%' or event_key like 'quest:%') order by event_key",[whoId(w)])).rows
    expected('daily and quest ledger',ledger,[{event_key:'login:'+today,coins:10},{event_key:'quest:xp:1',coins:20}])
    return 'Expected and observed: two logins grant +10 once and consume one freeze; two tier-1 claims grant +20 once; 50→80 coins, streak 4→5, quest tier 1→2'
  })

  await guard('concurrent licence extensions',async()=>{
    const w='licences'
    const anchor=Math.floor(Date.now()/1000)+11*86400
    await seedProfile(w,{subscription:'monthly',proExpiresAt:{__ts:{s:anchor,n:0}}})
    const planCodes=['monthly','term'].map(plan=>({plan,code:'AL'+randomUUID().replaceAll('-','').slice(0,12).toUpperCase()}))
    for(const {plan,code} of planCodes){
      const hash=createHash('sha256').update(code).digest('hex')
      await pool.query("insert into public.licence_codes(id,plan_id,status) values($1,$2,'available')",[hash,plan])
    }
    const receipts=await overlap(w,planCodes.map(({code})=>()=>call(w,'/api/licences/redeem',{code})))
    expected('redemption success',receipts.map(r=>r.ok),[true,true])
    const days=receipts.map(r=>(Date.parse(r.expiresAt)-Date.parse(r.extendedFrom))/dayMs).sort((a,b)=>a-b)
    expected('successive added days',days,[30,90])
    const {data:d}=await readProfile(w)
    expected('final seconds after original expiry',d.proExpiresAt.__ts.s-anchor,120*86400)
    const r=await pool.query("select count(*)::int as n from public.licence_codes where redeemed_by=$1 and status='used'",[whoId(w)])
    expected('redeemed code rows',r.rows[0].n,2)
    return 'Expected and observed: overlapping 30- and 90-day redemptions both accepted, two redeemed rows, existing expiry extended by exactly 120 days'
  })

  const seedPractice=async(w,prefix,n)=>{
    const session=randomUUID()
    const items=Array.from({length:n},(_,i)=>({id:prefix+'-'+i,subject:'Economics',question:'Synthetic QA '+prefix+' item '+i,options:{A:'One',B:'Two',C:'Three',D:'Four'},correctAnswer:'A'}))
    await pool.query('select public.register_practice_session($1,$2,$3)',[whoId(w),session,JSON.stringify(items)])
    return items.map(x=>answer=>reward(w,'practice',{session,question:x.id,answer}))
  }

  await guard('verified quiz badge eligibility',async()=>{
    const w='badges'
    await pool.query('insert into public.quiz_results(id,data) values($1,$2)',['qa-legacy-normal-completion',{userId:whoId(w),subject:'Economics',source:'practice',score:2,totalQuestions:2}])
    const counts=async()=>{const r=await call(w,rewardPath);return [r.quizzes,r.perfect,r.legacy]}
    const context=await browser.newContext({viewport:{width:1280,height:900}})
    const page=await context.newPage()
    page.setDefaultTimeout(40_000)
    const badge=(label)=>page.getByRole('listitem').filter({has:page.getByText(label,{exact:true})})
    const openProgress=async()=>{await page.goto(base+'/app/progress');await page.getByText(/Quiz badges count server-verified results/).waitFor()}
    const state=async (label,earned)=>badge(label).getByText(earned?'Earned':label==='Quiz Taker'?'Complete your first quiz':'Get 100% on a quiz',{exact:true}).waitFor()
    try {
      await page.goto(base+'/auth/login')
      await page.locator('#email').fill(accounts.get(w).email)
      await page.locator('#password').fill(accounts.get(w).password)
      await page.getByRole('button',{name:'Sign in',exact:true}).click()
      await page.waitForURL(/\/app(?:\/|$)/)
      const more=await seedPractice(w,'nonperfect',2)
      await more[0]('A')
      expected('legacy and incomplete are not badges',await counts(),[0,0,1])
      await openProgress()
      await state('Quiz Taker',false)
      await state('Perfect Score',false)
      await more[1]('B')
      expected('one finished nonperfect quiz',await counts(),[1,0,1])
      await openProgress()
      await state('Quiz Taker',true)
      await state('Perfect Score',false)
      const perfect=await seedPractice(w,'exact',2)
      for(const answer of perfect) await answer('A')
      expected('two private-backed completions, one perfect',await counts(),[2,1,1])
      await openProgress()
      await state('Perfect Score',true)
    } finally {await context.close()}
    return 'Expected and observed: legacy perfect score and incomplete session unlock neither badge; 1/2 unlocks Quiz Taker only; a private-backed 2/2 unlocks Perfect Score; legacy remains separate'
  })

  await guard('Lagos daily reward boundary and cap',async()=>{
    const c=await pool.connect()
    try {
      await c.query('begin')
      const expectedCuts=[Date.parse('2026-11-14T23:00:00Z')/1000,Date.parse('2026-11-15T23:00:00Z')/1000,Date.parse('2026-11-15T23:00:00Z')/1000]
      for(const tz of ['America/Los_Angeles','Asia/Tokyo']){
        await c.query("select set_config('TimeZone',$1,true)",[tz])
        const r=await c.query(`select extract(epoch from mock_private.reward_day_start(x::timestamptz))::bigint as t
          from unnest($1::text[]) with ordinality as f(x,i) order by i`,
          [['2026-11-15T22:59:59Z','2026-11-15T23:00:00Z','2026-11-15T23:00:01Z']])
        expected('WAT midnight epoch with host timezone '+tz,r.rows.map(y=>Number(y.t)),expectedCuts)
      }
    } finally {try{await c.query('rollback')}finally{c.release()}}
    const w='daily-cap'
    const nowMs=Date.now()
    const stamp=Date.parse(lagosDate(nowMs)+'T00:00:00Z')-3600000
    await pool.query(`insert into mock_private.reward_events(user_id,event_key,xp,coins,created_at)
      select $1::uuid,'practice:qa-cap-new-'||n,10,5,$2::timestamptz from generate_series(1,99) n
      union all select $1::uuid,'practice:qa-cap-old-'||n,10,5,$3::timestamptz from generate_series(1,5) n`,
      [whoId(w),new Date(stamp),new Date(stamp-1000)])
    const quiz=await seedPractice(w,'at-cap',2)
    const allowed=await quiz[0]('A'),capped=await quiz[1]('A')
    expected('last rewarded answer',[allowed.xp,allowed.coins],[10,5])
    expected('over-cap correct answer pays no reward',[capped.xp,capped.coins],[0,0])
    const q=await call(w,rewardPath)
    expected('capped correct answer still counts for perfect quiz',[q.quizzes,q.perfect],[1,1])
    return 'Expected and observed: Lagos day rolls at 23:00 UTC in two different host time zones; prior-day events excluded; correct #100 awards +10 XP/+5 coins, #101 awards zero and still scores'
  })

  // P0-B business and acceptance scenarios, exercised only as ordinary synthetic actors.
  stage='P0-B licensing fixtures'
  const lpath='/api/institutional/licensing'
  const change=(w,schoolId,action,payload)=>request(w,lpath,schoolId,{action,institution_id:schoolId,payload})
  const read=(w,schoolId)=>request(w,lpath,schoolId)
  const mutate=async(w,schoolId,action,payload)=>{
    const out=await change(w,schoolId,action,payload)
    expected('licensing '+action+' HTTP',out.status,200)
    return out.body
  }
  const termState=async(w,schoolId,id)=>{
    const out=await read(w,schoolId)
    expected('dashboard HTTP',out.status,200)
    const t=out.body.terms.find(t=>t.id===id)
    assert.ok(t,'QA: term not in dashboard')
    return t
  }
  const capState=async(w,schoolId,id)=>{
    const t=await termState(w,schoolId,id)
    return [t.available,t.reserved,t.assigned,t.frozen,t.suspended]
  }
  const grants=async id=>(await pool.query('select count(*)::int n from public.institutional_grants where term_id=$1',[id])).rows[0].n
  const count=async id=>(await pool.query('select count(*)::int n from public.institutional_seats where term_id=$1',[id])).rows[0].n
  const events=async (id,action)=>(await pool.query('select count(*)::int n from public.institutional_license_events where term_id=$1 and action=$2',[id,action])).rows[0].n
  const now=Date.now(), end=now+2*dayMs
  const iso=n=>new Date(n).toISOString()
  const term=randomUUID()
  const price=(70_000+10*2_200)*100
  const cur={id:term,cohort_id:cohortA,starts_at:iso(now-3_600_000),ends_at:iso(end),seat_cap:35,quoted_minor:price,renewal_of:null}
  const receipt='QA-RECONCILIATION-001'
  const issue=(termId,quantity,expiresAt=now+dayMs)=>({id:randomUUID(),term_id:termId,quantity,expires_at:iso(expiresAt)})
  const cohortActor=async(w,org,admin,cohort,alias)=>{
    const m=(await command('operator','enroll_learner',org,{user_id:whoId(w),alias})).id
    await command(admin,'assign_cohort',org,{membership_id:m,cohort_id:cohort})
    return m
  }
  const learners=['lic-a1','lic-a2']
  const member=new Map()
  for(const [i,w] of learners.entries()) member.set(w,await cohortActor(w,a,'admin-a',cohortA,'QA-LIC-'+i))
  const holdRace=async (schoolId,actions)=>{
    const c=await pool.connect()
    let pending, overlapCount=0
    try {
      await c.query('begin')
      await c.query('select id from public.institutions where id=any($1::uuid[]) order by id for update',[Array.isArray(schoolId)?schoolId:[schoolId]])
      pending=Promise.allSettled(actions.map(fn=>fn()))
      for(let i=0;i<50;i++){
        const r=await pool.query(`with recursive waiting(pid) as (
          select $1::int union select a.pid from pg_stat_activity a
          join waiting w on w.pid=any(pg_blocking_pids(a.pid))
        ) select count(*)::int-1 as n from waiting`,[c.processID])
        overlapCount=r.rows[0].n
        if(overlapCount>=2)break
        await wait(200)
      }
    } finally {try{await c.query('rollback')}finally{c.release()}}
    const all=await pending
    assert.ok(overlapCount>=2,'QA: no pair of overlapping school term transactions observed')
    const fault=all.find(x=>x.status==='rejected')
    if(fault)throw fault.reason
    return all.map(x=>x.value)
  }

  await guard('B01 seat order and fixed quote',async()=>{
    await mutate('operator',a,'draft_term',cur)
    const draft=await termState('admin-a',a,term)
    expected('draft quote and capacity',[draft.state,Number(draft.quoted_minor),draft.currency,draft.seat_cap],['draft',9_200_000,'NGN',35])
    expected('draft pool and grants',[await count(term),await grants(term)],[0,0])
    const replay=await mutate('operator',a,'draft_term',cur)
    expected('exact draft replay',[replay.id===term,replay.replayed,await events(term,'draft_term')],[true,true,1])
    expected('repeat count',await count(term),0)
    return 'Expected and observed: 35 seats, NGN 92,000 recorded as 9,200,000 minor units, one draft after replay, zero usable seats. Rate-band approval remains external.'
  })

  await guard('B02 manual approval, then activation',async()=>{
    for(const w of ['admin-a','teacher','lic-a1']) status(await change(w,a,'approve_term',{id:term,approval_ref:receipt}),403)
    status(await change('operator',a,'activate_term',{id:term}),400)
    expected('pending pool',await count(term),0)
    await mutate('operator',a,'approve_term',{id:term,approval_ref:receipt})
    const t=await termState('admin-a',a,term)
    expected('approved authority and reference',[t.state,t.approval_ref,t.approved_by===whoId('operator'),Boolean(t.approved_at),await count(term)],['approved',receipt,true,true,0])
    status(await change('operator',a,'approve_term',{id:term,approval_ref:receipt}),400)
    await mutate('operator',a,'activate_term',{id:term})
    status(await change('operator',a,'activate_term',{id:term}),400)
    expected('approval and activation effects',[await count(term),await events(term,'approve_term'),await events(term,'activate_term')],[35,1,1])
    return 'Expected and observed: non-operators 403, no preapproval or approved-only seats; separate activation creates 35 once. Receipt reconciliation is operator attestation, not a built-in payment validation.'
  })

  let rawCodes, winner, loser, winGrant
  await guard('B03 bulk issuance and cap',async()=>{
    const spec=issue(term,30)
    const batch=await mutate('admin-a',a,'issue_batch',spec)
    rawCodes=batch.codes
    expected('distinct delivered codes',new Set(rawCodes.map(x=>x.code)).size,30)
    expected('after bulk issue',await capState('admin-a',a,term),[5,30,0,0,0])
    const reply=await mutate('admin-a',a,'issue_batch',spec)
    expected('issuance replay without recopy',[reply.replayed,reply.codes===undefined||(Array.isArray(reply.codes)&&reply.codes.length===0),await events(term,'issue_batch')],[true,true,1])
    status(await change('admin-a',a,'issue_batch',{...spec,quantity:29}),400)
    status(await change('admin-a',a,'issue_batch',issue(term,6)),409)
    expected('after too large batch',await capState('admin-a',a,term),[5,30,0,0,0])
    return 'Expected and observed: 30 unique codes and 5 available seats; exact retry discloses no code or new allocation; request for 6 rejected atomically (409).'
  })

  await guard('B04 same-code concurrent redemption',async()=>{
    assert.ok(rawCodes?.length===30,'QA: no test batch')
    const payload={code:rawCodes[0].code}
    const results=await holdRace(a,learners.map(w=>()=>change(w,a,'redeem',payload)))
    expected('one winner and one denial',results.map(x=>x.status).sort((x,y)=>x-y),[200,409])
    const idx=results.findIndex(x=>x.status===200)
    winner=learners[idx];loser=learners[1-idx];winGrant=results[idx].body.id
    const repeat=await mutate(winner,a,'redeem',payload)
    expected('same grant on successful retry',[repeat.id===winGrant,repeat.replayed],[true,true])
    expected('actual assigned seat and success count',[await grants(term),await events(term,'redeem')],[1,1])
    expected('after one claim',await capState('admin-a',a,term),[5,29,1,0,0])
    return 'Expected and observed: two transactions overlapped; exactly one 200 and one 409, one grant/seat/success event; winner retries without a second grant.'
  })

  await guard('B05 code expiry and retired batch',async()=>{
    assert.ok(rawCodes&&loser,'QA: code race not established')
    const q="update institutional_private.learner_codes set expires_at=clock_timestamp()-interval '1 second' where institution_id=$1 and seat_id=$2 and redeemed_at is null"
    const r=await pool.query(q,[a,rawCodes[1].seat_id])
    expected('expired fixture rows',r.rowCount,1)
    status(await change(loser,a,'redeem',{code:rawCodes[1].code}),409)
    const small=issue(term,1)
    const extra=await mutate('admin-a',a,'issue_batch',small)
    await mutate('admin-a',a,'cancel_batch',{id:small.id,reason:'Synthetic retirement'})
    status(await change(loser,a,'redeem',{code:extra.codes[0].code}),409)
    expected('expiry and cancel did not grant',[await grants(term),await events(term,'redeem')],[1,1])
    expected('unused expiry reopened capacity; retired extra returned',await capState('admin-a',a,term),[6,28,1,0,0])
    return 'Expected and observed: before-expiry success in B04, expired and retired codes both 409, no new grants, expired unused capacity became available. Exact instant checked by server rule, not by external network timing.'
  })

  await guard('B06 suspension and revocation',async()=>{
    assert.ok(winGrant&&winner,'QA: winning grant not established')
    const p=async()=>request(winner,'/api/mock-exams',a,{action:'start',exam:'WAEC',subjects:['Economics'],mode:'revision',requestId:randomUUID(),institutionId:a})
    await seedProfile(winner,{subscription:'monthly',proExpiresAt:{__ts:{s:Math.floor(now/1000)+45*86400,n:0}}})
    const original=await readProfile(winner)
    const prior=await p()
    status(prior,200)
    expected('scoped existing entitlement',(await read(winner,a)).body.entitlement.namespace,'institutional_revision')
    await mutate('admin-a',a,'suspend_grant',{id:winGrant,reason:'Synthetic suspension'})
    expected('same session entitlement after suspension',(await read(winner,a)).body.entitlement,null)
    status(await p(),403)
    status(await change('admin-a',a,'resume_grant',{id:winGrant,reason:'Synthetic role check'}),403)
    await mutate('operator',a,'resume_grant',{id:winGrant,reason:'Synthetic review complete'})
    expected('operator restored existing grant',(await read(winner,a)).body.entitlement.grant_id===winGrant,true)
    status(await change('operator',a,'revoke_grant',{id:winGrant,reason:'Synthetic early reclaim',reclaim:true}),400)
    await mutate('operator',a,'revoke_grant',{id:winGrant,reason:'Synthetic offboarding pending',reclaim:false})
    status(await p(),403)
    status(await change('operator',a,'revoke_grant',{id:winGrant,reason:'Synthetic replay',reclaim:false}),400)
    const submit=await request(winner,'/api/mock-exams',null,{action:'submit',attemptId:prior.body.id,answers:{}})
    status(submit,200)
    const profile=await readProfile(winner)
    expected('retail subscription and allowance untouched',[profile.data.subscription,profile.data.proExpiresAt??null,profile.data.lastMockExamDate??null],[original.data.subscription,original.data.proExpiresAt??null,original.data.lastMockExamDate??null])
    await command('admin-a','revoke_member',a,{id:member.get(winner)})
    await mutate('operator',a,'release_seat',{id:rawCodes[0].seat_id,reason:'Synthetic member offboarded'})
    status(await change(loser,a,'redeem',{code:rawCodes[0].code}),409)
    expected('released seat, old grant retained',[await grants(term),...(await capState('admin-a',a,term))],[1,7,28,0,0,0])
    return 'Expected and observed: same-session school mock 403 after suspension/revocation; old attempt can finish; no retail change. Reclaim blocked until offboarding; released seat needs fresh code.'
  })

  await guard('B07 term renewal and scheduling',async()=>{
    assert.ok(loser,'QA: renewal actor missing')
    const next={...cur,id:randomUUID(),starts_at:iso(end),ends_at:iso(end+2*dayMs),renewal_of:term}
    status(await change('operator',a,'draft_term',{...next,id:randomUUID(),starts_at:iso(end-1000)}),400)
    await mutate('operator',a,'draft_term',next)
    status(await change('operator',a,'activate_term',{id:next.id}),400)
    expected('pending renewal pool',await count(next.id),0)
    await mutate('operator',a,'approve_term',{id:next.id,approval_ref:'QA-RECONCILIATION-002'})
    await mutate('operator',a,'activate_term',{id:next.id})
    status(await change('operator',a,'activate_term',{id:next.id}),400)
    const t=await termState('admin-a',a,next.id)
    expected('scheduled separate pool',[t.effective_state,t.renewal_of===term,await count(next.id),await grants(next.id)],['scheduled',true,35,0])
    const f=await mutate('admin-a',a,'issue_batch',issue(next.id,1,end+dayMs))
    status(await change(loser,a,'redeem',{code:f.codes[0].code}),409)
    // Clock-state fixture advances the synthetic renewal while retaining date order.
    await pool.query('update public.institutional_terms set ends_at=clock_timestamp()-interval \'2 minutes\' where institution_id=$1 and id=$2',[a,term])
    await pool.query('update public.institutional_terms set starts_at=clock_timestamp()-interval \'1 minute\' where institution_id=$1 and id=$2',[a,next.id])
    await mutate(loser,a,'redeem',{code:f.codes[0].code})
    expected('fresh code after new term starts',[(await read(loser,a)).body.entitlement.term_id===next.id,await grants(next.id),await count(term)],[true,1,35])
    return 'Expected and observed: overlap and unpaid activation rejected, scheduled pool 35 with no copied access, early claim 409; fresh code gives one grant after synthetic boundary.'
  })

  await guard('B08 School A/B isolation',async()=>{
    const other={...cur,id:randomUUID(),cohort_id:cohortB,seat_cap:2,quoted_minor:500_000}
    await mutate('operator',b,'draft_term',other)
    await mutate('operator',b,'approve_term',{id:other.id,approval_ref:'QA-RECONCILIATION-B'})
    await mutate('operator',b,'activate_term',{id:other.id})
    const bb=await mutate('admin-b',b,'issue_batch',issue(other.id,1))
    status(await read('admin-b',a),403)
    status(await read('admin-a',b),403)
    assert.ok(rawCodes?.[2],'QA: independent A code is missing')
    status(await change('mobile',b,'redeem',{code:rawCodes[2].code}),409)
    status(await change('mobile',a,'redeem',{code:rawCodes[2].code}),403)
    const visible=(await read('admin-b',b)).body
    expected('School B visible terms',visible.terms.map(x=>x.id===other.id),[true])
    expected('School B pool unchanged',await capState('admin-b',b,other.id),[1,1,0,0,0])
    expected('no grant for School B learner before own code',(await read('mobile',b)).body.entitlement,null)
    await mutate('mobile',b,'redeem',{code:bb.codes[0].code})
    expected('School B grant only after own code',[(await read('mobile',b)).body.entitlement.term_id===other.id,await grants(other.id)],[true,1])
    return 'Expected and observed: opposite-school admin views 403; alternate-school claim grants nothing, and School B requires its own code. Both ledgers and grant ownership preserved.'
  })

  await guard('B09 inactive school reconciliation is read-only',async()=>{
    const orig=await read('operator',b)
    status(orig,200)
    const selected=orig.body.terms[0]
    assert.ok(selected,'QA: School B term not available')
    await pool.query('update public.institutions set active=false where id=$1',[b])
    const history=await read('operator',b)
    status(history,200)
    expected('operator inactive reconciliation',[history.body.institution_active,history.body.terms[0].id===selected.id,history.body.terms[0].effective_state,history.body.grants.length],[false,true,'school inactive',1])
    status(await change('operator',b,'issue_batch',issue(selected.id,1)),403)
    status(await read('admin-b',b),403)
    const noNew=await request('mobile','/api/mock-exams',b,{action:'start',exam:'WAEC',subjects:['Economics'],mode:'revision',requestId:randomUUID(),institutionId:b})
    status(noNew,403)
    status(await read('admin-a',a),200)
    return 'Expected and observed: operator retains inactive-school history; new issuance/learner mock denied, school admin cannot load inactive context, other school unaffected.'
  })

  // Additional independent business invariants for the payment-integrity revision.
  // Re-open only the disposable B fixture closed in B09; other earlier checks stay unchanged.
  await pool.query('update public.institutions set active=true where id=$1',[b])
  const financialDraft=async (org,cohort)=>{
    const id=randomUUID()
    await mutate('operator',org,'draft_term',{...cur,id,cohort_id:cohort,seat_cap:3,quoted_minor:800_000})
    return id
  }
  const approve=(org,id,approval_ref)=>change('operator',org,'approve_term',{id,approval_ref})
  const reconcile=async id=>(await pool.query(
    'select state,approval_ref,approval_ref_key,approved_by,approved_at,quoted_minor,currency from public.institutional_terms where id=$1',[id]
  )).rows[0]
  const draftUnchanged=async id=>{
    const q=await reconcile(id)
    expected('unconsumed draft and no side effects',[q.state,q.approval_ref,q.approval_ref_key,q.approved_at,await events(id,'approve_term'),await count(id),await grants(id)],['draft',null,null,null,0,0,0])
  }
  const privateConflict=(r,sensitive)=>{
    status(r,409)
    expected('duplicate response keys',Object.keys(r.body),['error'])
    assert.match(r.body.error,/already assigned/i,'QA: expected actionable duplicate notice')
    for(const value of sensitive) assert.ok(!r.body.error.includes(value),'QA: duplicate response contains an unrelated tenant identifier')
  }

  await guard('F01 canonical payment identity and same-school conflict',async()=>{
    const first=await financialDraft(a,cohortA), second=await financialDraft(a,cohortA)
    status(await approve(a,first,' qa:north / 0526\t'),200)
    const q=await reconcile(first)
    expected('canonical payment, immutable amount, approval count',[q.approval_ref,q.approval_ref_key,q.quoted_minor,q.currency,await events(first,'approve_term'),await count(first)],['QA:NORTH/0526','QA:NORTH/0526','800000','NGN',1,0])
    for(const ref of ['QA:NORTH/0526','qA :NoRtH/05 26']) privateConflict(await approve(a,second,ref),[a,first])
    await draftUnchanged(second)
    return 'Expected and observed: ASCII case/spacing normalize to one reference; both duplicate approvals returned 409; losing term stayed draft with zero seats and no approval event.'
  })

  await guard('F02 simultaneous cross-school approvals',async()=>{
    const left=await financialDraft(a,cohortA),right=await financialDraft(b,cohortB)
    // Hold both independent tenant rows until both signed-in operator calls are waiting.
    const out=await holdRace([a,b],[
      ()=>approve(a,left,'QA:EAST-804'),
      ()=>approve(b,right,'qa: east - 804'),
    ])
    expected('one cross-school approval',out.map(r=>r.status).sort(),[200,409])
    const approved=out[0].status===200?left:right
    const losing=approved===left?right:left
    privateConflict(out.find(r=>r.status===409),[a,b,left,right])
    const q=await reconcile(approved)
    expected('winning reference and event',[q.state,q.approval_ref_key,await events(approved,'approve_term'),await count(approved)],['approved','QA:EAST-804',1,0])
    await draftUnchanged(losing)
    const distinctA=await financialDraft(a,cohortA),distinctB=await financialDraft(b,cohortB)
    const two=await holdRace([a,b],[()=>approve(a,distinctA,'QA:EAST-805'),()=>approve(b,distinctB,'QA:WEST-804')])
    expected('distinct payments both approved',two.map(r=>r.status),[200,200])
    return 'Expected and observed: database barriers verified overlap. Equal canonical references yielded one 200 and one private 409 with zero losing side effects; two distinct references both yielded 200.'
  })

  await guard('F03 cancelled term keeps its payment reservation',async()=>{
    const id=await financialDraft(a,cohortA), retry=await financialDraft(b,cohortB)
    status(await approve(a,id,'QA:SOUTH-116'),200)
    const before=await reconcile(id)
    await mutate('operator',a,'cancel_term',{id,reason:'Synthetic operator closed a term; no refund simulated'})
    expected('cancel preserves financial record',await reconcile(id),{...before,state:'cancelled'})
    privateConflict(await approve(b,retry,' qa :south-116 '),[a,b,id,retry])
    await draftUnchanged(retry)
    const triggers=(await pool.query("select tgtype::int as kind,tgenabled from pg_trigger where tgrelid='public.institutional_terms'::regclass and tgname='institutional_payment_reconciliation' and not tgisinternal")).rows
    assert.equal(triggers.length,1,'QA: missing immutable reconciliation trigger')
    // PostgreSQL bits: before 2, row 1, delete 8, update 16.
    expected('retention enabled for per-row UPDATE/DELETE',[triggers[0].kind,triggers[0].tgenabled],[27,'O'])
    return 'Expected and observed: cancellation kept original reference, actor, timestamp and quote; attempted normal reapproval in other school returned 409 and left the draft intact. UPDATE/DELETE retention trigger independently inspected, not invoked in this check.'
  })

  await guard('F04 school mock preflight and school-free retail control',async()=>{
    const start=(actor,org,fields={})=>request(actor,'/api/mock-exams',org,{
      action:'start',exam:'WAEC',subjects:['Economics'],mode:'revision',requestId:randomUUID(),...fields
    })
    status(await start('mobile',b),400)
    status(await start('mobile',b,{institutionId:a}),400)
    status(await start('lic-a1',b,{institutionId:b}),403)
    status(await start('mobile',b,{institutionId:b,mode:'draft_review',subjects:['Mathematics']}),403)
    status(await start('mobile',b,{institutionId:b}),200)
    status(await start('desktop',null),200)
    const route=readFileSync('app/api/mock-exams/route.ts','utf8').split('export async function POST')[1]
    const contextAt=route.indexOf("'institutional_licensing_context'")
    const featureAt=route.indexOf('process.env.INSTITUTIONAL_LICENSING_ENABLED')
    const bankAt=route.indexOf('let questions: MockQuestion[]')
    const serviceAt=route.indexOf('"start_institutional_mock"')
    assert.ok(featureAt>=0&&featureAt<contextAt&&contextAt<bankAt&&bankAt<serviceAt,'QA: school context checks must precede question lookup and transactional service start')
    return 'Expected and observed: header-only and mismatched context 400; non-entitled actor and school draft review 403; entitled school and retail revision 200. Source order matches preflight before bank lookup and service recheck after; no independent request-level bank instrumentation.'
  })


  await guard('F05 direct database retention rejects changes and deletion',async()=>{
    const id=await financialDraft(a,cohortA)
    status(await approve(a,id,'QA:ARCHIVE-792'),200)
    const query=async()=> (await pool.query('select to_jsonb(t) record from public.institutional_terms t where id=$1',[id])).rows[0].record
    const before=await query()
    const deny = async statement => assert.rejects(pool.query(statement,[id]),{code:'42501'})
    await deny("update public.institutional_terms set approval_ref='QA:ARCHIVE-793' where id=$1")
    await deny("update public.institutional_terms set approval_ref=null where id=$1")
    await deny("update public.institutional_terms set quoted_minor=quoted_minor+100 where id=$1")
    await deny("update public.institutional_terms set approved_at=approved_at+interval '1 second' where id=$1")
    await deny("delete from public.institutional_terms where id=$1")
    expected('entire approved record unchanged',await query(),before)
    expected('approval, seat and grant counts unchanged',[await events(id,'approve_term'),await count(id),await grants(id)],[1,0,0])
    return 'Expected and observed: all five direct database UPDATE/DELETE attempts denied (42501). Entire approved row unchanged, one original approval event, zero seats and zero grants.'
  })

  await guard('F06 migration collision rollback and historical preservation',async()=>{
    const patch='20261128153301_institutional_payment_integrity.sql'
    const dir='supabase/migrations'
    const prior=readdirSync(dir).filter(f=>f.endsWith('.sql')&&f<patch).sort()
    assert.equal(prior.length,9,'QA: unexpected migration sequence')
    const bootstrap=readFileSync('tests/fixtures/supabase-bootstrap.sql','utf8').replace(/^create role .*;$/gm,'')
    const migration=readFileSync(dir+'/'+patch,'utf8')
    const archived=async client=>(await client.query('select to_jsonb(t) record from public.institutional_terms t order by id')).rows.map(x=>x.record)
    const ids=Array.from({length:7},()=>randomUUID())
    const [historian,left,right,leftCohort,rightCohort,leftTerm,rightTerm]=ids
    for(const shouldCollide of [true,false]){
      const name='qa_history_'+randomUUID().replaceAll('-','')
      await pool.query('create database '+name+' template template0')
      const dbUrl=loopback(cfg.DB_URL,'postgresql:','59322')
      dbUrl.pathname='/'+name
      const c=new pg.Client({connectionString:dbUrl.href})
      try{
        await c.connect()
        await c.query(bootstrap)
        for(const f of prior) await c.query(readFileSync(dir+'/'+f,'utf8'))
        await c.query('insert into auth.users(id,email,email_confirmed_at) values ($1,$2,now())',[historian,'qa-history@example.invalid'])
        await c.query("insert into public.institutions(id,name) values ($1,'QA Archives A'),($2,'QA Archives B')",[left,right])
        await c.query("insert into public.school_cohorts(institution_id,id,name) values ($1,$2,'QA Cohort A'),($3,$4,'QA Cohort B')",[left,leftCohort,right,rightCohort])
        const insert=(org,cohort,id,ref,minor)=>c.query(
          "insert into public.institutional_terms(institution_id,id,cohort_id,starts_at,ends_at,seat_cap,quoted_minor,state,approval_ref,approved_by,approved_at,created_by) values ($1,$2,$3,'2025-01-13','2025-04-11',3,$4,'cancelled',$5,$6,'2025-01-10 08:00:00+00',$6)",
          [org,id,cohort,minor,ref,historian])
        await insert(left,leftCohort,leftTerm,' qa /old- 67 ',765_400)
        const second=shouldCollide?'QA/OLD-67':'QA/OLD-68'
        await insert(right,rightCohort,rightTerm,second,723_900)
        const before=await archived(c)
        const columns=()=>c.query("select exists (select from pg_attribute where attrelid='public.institutional_terms'::regclass and attname='approval_ref_key' and not attisdropped) present")
        if(shouldCollide){
          await assert.rejects(c.query(migration),{code:'23505'})
          await c.query('rollback')
          expected('collision leaves both whole rows untouched',await archived(c),before)
          expected('column, helper and trigger rolled back',[
            (await columns()).rows[0].present,
            (await c.query("select to_regprocedure('institutional_private.canonical_payment_reference(text)') is not null as present")).rows[0].present,
            (await c.query("select exists(select from pg_trigger where tgrelid='public.institutional_terms'::regclass and tgname='institutional_payment_reconciliation') present")).rows[0].present
          ],[false,false,false])
        }else{
          await c.query(migration)
          const found=await archived(c)
          expected('successful additive migration preserves both historical rows',
            found.map(({approval_ref_key,...unchanged})=>unchanged),before)
          expected('independently calculated canonical keys',found.map(x=>x.approval_ref_key).sort(),['QA/OLD-67','QA/OLD-68'])
        }
      }finally{
        await c.end()
        await pool.query('drop database '+name)
      }
    }
    return 'Expected and observed: cross-school legacy collision returned 23505; both complete historical rows survived and column/helper/trigger were absent. Distinct legacy references migrated, preserving both original records verbatim and adding only canonical keys.'
  })

  await guard('F07 live backend trace proves school rejection before bank access',async()=>{
    // The proxy passes through real signed-in local Supabase calls. It records counts only.
    const events={bank:0,context:0},upstream=new URL(cfg.API_URL)
    const proxy=createServer((req,res)=>{
      const p=new URL(req.url,'http://127.0.0.1').pathname
      if(p==='/rest/v1/mock_question_bank') events.bank++
      if(p==='/rest/v1/rpc/institutional_licensing_context') events.context++
      const target=forward({hostname:upstream.hostname,port:upstream.port,path:req.url,method:req.method,headers:{...req.headers,host:upstream.host}},r=>{
        res.writeHead(r.statusCode,r.headers)
        r.pipe(res)
      })
      target.on('error',()=>{if(!res.headersSent)res.writeHead(502);res.end()})
      req.pipe(target)
    })
    await new Promise((resolve,reject)=>{proxy.once('error',reject);proxy.listen(0,'127.0.0.1',resolve)})
    const stopApp=async()=>{
      if(!app||app.exitCode!==null||app.signalCode!==null)return
      const stopped=new Promise(resolve=>app.once('exit',resolve))
      app.kill('SIGTERM')
      await stopped
    }
    const boot=async(master,licensing)=>{
      await stopApp()
      app=spawn(process.execPath,['node_modules/next/dist/bin/next','dev','--hostname','127.0.0.1','--port','4324'],{
        env:{...env,NEXT_PUBLIC_SUPABASE_URL:'http://127.0.0.1:'+proxy.address().port,INSTITUTIONAL_MVP_ENABLED:master,INSTITUTIONAL_LICENSING_ENABLED:licensing},stdio:'ignore'
      })
      for(let i=0;i<90;i++){
        if(app.exitCode!==null)break
        try{if((await fetch(base+'/auth/login',{signal:AbortSignal.timeout(3000)})).ok)return}catch{}
        await wait(750)
      }
      throw Error('QA: traced local application did not start')
    }
    const start=async(actor,org,body,wanted,bankHits,contextHits)=>{
      events.bank=events.context=0
      const r=await request(actor,'/api/mock-exams',org,{action:'start',exam:'WAEC',mode:'revision',subjects:['Economics'],requestId:randomUUID(),...body})
      status(r,wanted)
      if(bankHits==='positive') assert.ok(events.bank>0,'QA: positive control made no observed question-bank request')
      else expected('question-bank request count',events.bank,bankHits)
      expected('live entitlement request count',events.context,contextHits)
    }
    try{
      await boot('true','false')
      await start('mobile',b,{institutionId:b},403,0,0)
      await boot('false','true')
      await start('mobile',b,{institutionId:b},403,0,0)
      await boot('true','true')
      await start('mobile',b,{},400,0,0)
      await start('mobile',b,{institutionId:a},400,0,0)
      await start('mobile',b,{institutionId:b,mode:'draft_review',subjects:['Mathematics']},403,0,0)
      await start(winner,a,{institutionId:a},403,0,1)
      await start('mobile',b,{institutionId:b},200,'positive',1)
      await start('desktop',null,{},200,'positive',0)
    }finally{
      await stopApp()
      proxy.closeAllConnections()
      await new Promise(resolve=>proxy.close(resolve))
    }
    return 'Expected and observed: each disabled flag separately 403, invalid school context 400, school draft 403, previously revoked learner 403 after one live entitlement call; all produced zero bank requests. Authorized school and retail controls both returned 200 with real bank traffic.'
  })

  // P0-C: independently prepared Harbor/Cedar inputs and a criterion coverage map.
  stage='P0-C isolated setup'
  const C=(ids,fn)=>guard('P0C '+ids,fn)
  const teach='/api/institutional/teaching'
  const upstream=new URL(cfg.API_URL)
  let backendCalls=0
  const spy=createServer((rq,rs)=>{
    backendCalls++
    const pass=forward({hostname:upstream.hostname,port:upstream.port,path:rq.url,method:rq.method,headers:{...rq.headers,host:upstream.host}},r=>{
      rs.writeHead(r.statusCode,r.headers);r.pipe(rs)
    })
    pass.on('error',()=>{if(!rs.headersSent)rs.writeHead(502);rs.end()})
    rq.pipe(pass)
  })
  await new Promise((yes,no)=>{spy.once('error',no);spy.listen(0,'127.0.0.1',yes)})
  cSpy=spy
  const stop=async()=>{
    if(!app||app.exitCode!==null||app.signalCode!==null)return
    const done=new Promise(r=>app.once('exit',r))
    app.kill('SIGTERM');await done
  }
  const bootC=async(master,report,dir=process.cwd(),traced=false)=>{
    await stop()
    app=spawn(process.execPath,[resolve('node_modules/next/dist/bin/next'),'dev','--hostname','127.0.0.1','--port','4324'],{
      cwd:dir,env:{...env,INSTITUTIONAL_MVP_ENABLED:master,INSTITUTIONAL_REPORTS_ENABLED:report,
        NEXT_PUBLIC_SUPABASE_URL:traced?'http://127.0.0.1:'+spy.address().port:cfg.API_URL},stdio:'ignore'})
    for(let i=0;i<100;i++){
      if(app.exitCode!==null)break
      try{if((await fetch(base+'/auth/login',{signal:AbortSignal.timeout(3500)})).ok)return}catch{}
      await wait(650)
    }
    throw new Error('QA: P0-C local app not ready')
  }
  const get=(w,org,query='')=>request(w,teach+query,org)
  const teachAsk=(w,org,action,payload)=>request(w,teach,org,{institution_id:org,action,payload})
  const reportURL=(cohort,program,extra='')=>'?view=report&cohort_id='+cohort+'&program_id='+program+extra
  const rep=(w,org,cohort,program,extra='')=>get(w,org,reportURL(cohort,program,extra))
  const ccmd=async(w,org,op,payload)=>{const r=await teachAsk(w,org,op,payload);assert.equal(r.status,200,'QA: P0-C '+op+' HTTP '+r.status);return r.body}
  const launchC=async()=>bootC('true','true')
  await C('C01 disabled switches',async()=>{
    for(const [master,report] of [['false','true'],['true','false']]){
      await bootC(master,report,process.cwd(),true)
      backendCalls=0
      status(await get('desktop',null),404)
      expected('disabled API upstream calls',backendCalls,0)
      for(const route of ['teacher','activities']){
        const html=await (await fetch(base+'/app/institutional/'+route,{signal:AbortSignal.timeout(30_000)})).text()
        assert.ok(/NEXT_HTTP_ERROR_FALLBACK;404|This page could not be found/.test(html),'QA: disabled page did not render a not-found response')
      }
    }
    await launchC()
    const db=await accounts.get('desktop').apiClient.rpc('institutional_teaching_context',{p_institution_id:null})
    expected('default-off real DB',db.error?.code,'42501')
    return 'Both disabled flags independently produce 404/no upstream API traffic and not-found pages; default-off DB denies authenticated RPC (42501).'
  })
  // Always recover a candidate app after an isolated negative assertion.
  if(!app || app.exitCode!==null || app.signalCode!==null)await launchC()
  else if(process.exitCode)await launchC()
  await pool.query('update institutional_reporting.controls set enabled=true where id=true')
  const makeAccount=async alias=>{
    const key=alias.toLowerCase()
    const email='qa-c-'+randomUUID()+'@example.invalid',password=randomUUID()+'!L2'
    const user=ok(await admin.auth.admin.createUser({email,password,email_confirm:true})).user
    const apiClient=createClient(cfg.API_URL,cfg.ANON_KEY,local)
    const session=ok(await apiClient.auth.signInWithPassword({email,password})).session
    accounts.set(key,{email,password,uid:user.id,token:session.access_token,apiClient})
    await seedProfile(key,{role:'student',displayName:'Synthetic P0-C actor',onboardingCompleted:true,learningMode:'exam',examType:'WAEC',subjects:['Economics'],subscription:'free',xp:120,coins:70})
    return key
  }
  const H=await command('operator','create_institution',null,{name:'Harbor QA Academy'})
  const D=await command('operator','create_institution',null,{name:'Cedar QA College'})
  const harbor=H.institution_id,cedar=D.institution_id
  for(const alias of ['h-admin','c-admin','h-teacher','h-unassigned','c-teacher','H-01','H-02','H-03','H-04','H-05','H-06','H-07','H-08','C-01','C-02'])await makeAccount(alias)
  await join('h-admin',harbor,'school_admin');await join('c-admin',cedar,'school_admin')
  const ht=await join('h-teacher',harbor,'teacher'),hu=await join('h-unassigned',harbor,'teacher'),ct=await join('c-teacher',cedar,'teacher')
  const mkco=async(admin,org,name)=>(await command(admin,'create_cohort',org,{name})).id
  const hc=await mkco('h-admin',harbor,'A · QA Formative'),cc=await mkco('c-admin',cedar,'A · QA Formative'),empty=await mkco('h-admin',harbor,'B · QA Empty'),none=await mkco('h-admin',harbor,'C · QA No Program')
  const assign=(w,org,cohort,membership_id)=>command(w,'assign_cohort',org,{membership_id,cohort_id:cohort})
  for(const [w,o,c,m] of [['h-admin',harbor,hc,ht],['h-admin',harbor,empty,ht],['h-admin',harbor,none,hu],['c-admin',cedar,cc,ct]])await assign(w,o,c,m)
  const members={}
  for(const [w,o,manager,cohort] of [
    ...Array.from({length:7},(_,i)=>['h-0'+(i+1),harbor,'h-admin',hc]),
    ['c-01',cedar,'c-admin',cc],['c-02',cedar,'c-admin',cc],
  ])members[w]=await cohortActor(w,o,manager,cohort,w.toUpperCase())

  const termC=async(org,cohort,name,cap=10)=>{
    const id=randomUUID(),t=Date.now()
    await mutate('operator',org,'draft_term',{id,cohort_id:cohort,starts_at:iso(t-60_000),ends_at:iso(t+dayMs*3),seat_cap:cap,quoted_minor:100_000,renewal_of:null})
    await mutate('operator',org,'approve_term',{id,approval_ref:name})
    await mutate('operator',org,'activate_term',{id})
    return id
  }
  const hterm=await termC(harbor,hc,'QA:P0C-HARBOR'),cterm=await termC(cedar,cc,'QA:P0C-CEDAR'),eterm=await termC(harbor,empty,'QA:P0C-EMPTY')
  const codeFor=async (o,m,t,learners)=>{
    const r=await mutate(m,o,'issue_batch',{id:randomUUID(),term_id:t,quantity:learners.length,expires_at:iso(Date.now()+dayMs)})
    for(const [i,w] of learners.entries())await mutate(w,o,'redeem',{code:r.codes[i].code})
  }
  await codeFor(harbor,'h-admin',hterm,['h-01','h-02','h-03','h-04','h-06','h-07'])
  await codeFor(cedar,'c-admin',cterm,['c-01'])
  // Leave one unbound code unused; the invitation metric must not count it.
  await mutate('h-admin',harbor,'issue_batch',{id:randomUUID(),term_id:hterm,quantity:1,expires_at:iso(Date.now()+dayMs)})
  // Independent approved software-only bank, not real course content or publication.
  const fq=Array.from({length:16},(_,i)=>'p0c-qa-'+String(i+1).padStart(2,'0'))
  for(const [i,id] of fq.entries()){
    const n=i+3,m=i+5,k=n*m
    await pool.query('insert into public.practice_questions(id,data) values($1,$2)',[id,{
      exam:'WAEC',subject:'Economics',question:'Synthetic calculation '+(i+1)+': '+n+' × '+m,source:'QA-only arithmetic',
      options:{A:String(k),B:String(k+1),C:String(k+2),D:String(k+3)},correctAnswer:'A',explanation:'QA work: '+n+' × '+m+' = '+k,publicationStatus:'approved'
    }])
  }
  const qaDraft='p0c-qa-draft',qaNoExplain='p0c-qa-unexplained'
  for(const [id,patch] of [[qaDraft,{publicationStatus:'draft'}],[qaNoExplain,{explanation:''}]]){
    await pool.query('insert into public.practice_questions(id,data) select $1,data||$2::jsonb from public.practice_questions where id=$3',[id,patch,fq[0]])
  }
  const hpid=randomUUID(),cpid=randomUUID(),epid=randomUUID()
  const pgSpec=(id,t)=>({id,term_id:t,opens_at:iso(Date.now()-2000),closes_at:iso(Date.now()+dayMs),activities:[
    {title:'QA Activity A',question_ids:fq.slice(0,8)},{title:'QA Activity B',question_ids:fq.slice(8)}
  ]})
  const hp=pgSpec(hpid,hterm)
  const snapshot=async id=>(await pool.query('select id,slot,questions,content_hash from institutional_reporting.activities where program_id=$1 order by slot',[id])).rows
  const rowCount=async (table,id=hpid)=>(await pool.query('select count(*)::int n from institutional_reporting.'+table+' where program_id=$1',[id])).rows[0].n
  await C('C04 prospective assignment and immutable snapshot',async()=>{
    for(const bad of [qaDraft,qaNoExplain,'p0c-qa-nonexistent']){
      const attempt=pgSpec(randomUUID(),hterm)
      attempt.activities[0].question_ids=[bad,...fq.slice(1,8)]
      status(await teachAsk('operator',harbor,'create_program',attempt),400)
      expected('invalid assignment atomic',(await pool.query('select count(*)::int n from institutional_reporting.programs where id=$1',[attempt.id])).rows[0].n,0)
    }
    await ccmd('operator',harbor,'create_program',hp)
    const versions=await snapshot(hpid)
    expected('two preset versions with independent key count',versions.map(x=>[x.slot,x.questions.length,x.questions.every(v=>v.correctAnswer==='A'),x.content_hash.length]),[[1,8,true,64],[2,8,true,64]])
    expected('prospective roster / new grades',[await rowCount('participants'),await rowCount('submissions')],[7,0])
    return 'Two immutable eight-item versions snapshotted atomically; 7 eligible learners and zero historical grades. Draft, unexplained and missing/non-public items each rolled back with HTTP 400.'
  })
  await ccmd('operator',cedar,'create_program',pgSpec(cpid,cterm))
  await ccmd('operator',harbor,'create_program',pgSpec(epid,eterm))
  const [actA,actB]=await snapshot(hpid),[,cedarB]=await snapshot(cpid)
  const teacherReport=(extra='')=>rep('h-teacher',harbor,hc,hpid,extra)
  await C('C02 C03 C17 assigned staff and tenant isolation',async()=>{
    const [h,c]=await Promise.all([get('h-teacher',harbor),get('c-teacher',cedar)])
    status(h,200);status(c,200)
    expected('Harbor assigned cohort IDs',h.body.cohorts.map(x=>x.id).sort(),[hc,empty].sort())
    expected('Cedar assigned cohort ID',c.body.cohorts.map(x=>x.id),[cc])
    status(await teacherReport(),200);status(await rep('c-teacher',cedar,cc,cpid),200)
    for(const [w,o,co,p] of [['h-unassigned',harbor,hc,hpid],['h-01',harbor,hc,hpid],['c-teacher',harbor,hc,hpid],['h-teacher',cedar,cc,cpid],['h-teacher',harbor,empty,hpid],['operator',harbor,hc,hpid]]){
      const v=await rep(w,o,co,p);status(v,403);expected('private denial fields',Object.keys(v.body),['error'])
    }
    status(await get(null,harbor),401)
    for(const [p_action,p_payload] of [['create_program',hp],['record_invitation',{program_id:hpid,alias:'H-01'}]]){
      const r=await accounts.get('h-teacher').apiClient.rpc('institutional_teaching_command',{p_institution_id:harbor,p_action,p_payload})
      expected('teacher command denied at real data API',r.error?.code,'42501')
    }
    const x=await accounts.get('h-teacher').apiClient.rpc('institutional_activity_content',{p_institution_id:harbor,p_subject:'Economics',p_after:''})
    expected('teacher content denial',x.error?.code,'42501')
    return 'Own-cohort positive controls work at both schools; cross-school, same-school unassigned, mixed-context, learner and operator-only reports deny. Direct teacher content and mutation RPCs deny.'
  })
  await C('C05 create retry identity',async()=>{
    const replay=await ccmd('operator',harbor,'create_program',hp)
    expected('same assignment id and no rows duplicated',[replay.id,replay.replayed,await rowCount('participants'),await rowCount('activities')],[hpid,true,7,2])
    const changed={...hp,activities:[{...hp.activities[0],title:'Changed'},hp.activities[1]]}
    status(await teachAsk('operator',harbor,'create_program',changed),400)
    return 'Exact retry returned same program, roster 7 and versions 2; changed content under same identity rejected (400).'
  })
  const att=(w,activity,o=harbor,request_id=randomUUID())=>teachAsk(w,o,'start',{activity_id:activity.id,request_id})
  const submit=(w,id,answers,o=harbor)=>teachAsk(w,o,'submit',{attempt_id:id,answers})
  const review=(w,id,o=harbor)=>teachAsk(w,o,'review',{attempt_id:id})
  const marks=(q,n)=>Object.fromEntries(q.map((x,i)=>[x.id,i<n?'A':'B']))
  let h1a,h1b,h2a,h3a,h3b,h4a,h7a
  const begin=async(w,x,o=harbor)=>{const z=await att(w,x,o);status(z,200);return z.body}
  const complete=async(w,x,n,o=harbor)=>{const z=await submit(w,x.id,marks(x.questions,n),o);status(z,200);expected('independent score and items',[z.body.result.score,z.body.result.total],[n,8]);return z.body.result}
  await C('C06 authoritative invitations',async()=>{
    for(const alias of ['H-01','H-07','H-01'])await ccmd('operator',harbor,'record_invitation',{program_id:hpid,alias})
    status(await teachAsk('operator',harbor,'record_invitation',{program_id:hpid,alias:'H-08'}),403)
    const r=await teacherReport();status(r,200)
    expected('reported recorded and unknown',[r.body.counts.invited,r.body.counts.invitation_not_recorded,await rowCount('invitations')],[2,5,2])
    expected('invitation audit cardinality',(await pool.query("select count(*)::int n from institutional_reporting.audit where program_id=$1 and action='record_invitation'",[hpid])).rows[0].n,2)
    return '2 recorded, 5 without record; retry made neither a duplicate nor an extra audit. H-08, staff invitations and unbound code did not count.'
  })
  const beforeRetail=await readProfile('h-01')
  await C('C08 C09 entitlement and question privacy at start',async()=>{
    status(await att('h-05',actA),403)
    status(await att('h-08',actA),403)
    h1a=await begin('h-01',actA)
    expected('no pre-submission answers or explanations',h1a.questions.map(q=>[Object.keys(q.options).sort().join(''),Object.hasOwn(q,'correctAnswer'),Object.hasOwn(q,'explanation')]),Array.from({length:8},()=>['ABCD',false,false]))
    expected('only formative version',[h1a.kind,h1a.version],['formative',1])
    const perm=await pool.query("select relrowsecurity,has_table_privilege('authenticated',c.oid,'select') can_read,has_table_privilege('authenticated',c.oid,'insert') can_write from pg_class c join pg_namespace n on c.relnamespace=n.oid where n.nspname='institutional_reporting' and c.relkind='r'")
    expected('reporting tables with RLS and no client writes/reads',[perm.rows.length,perm.rows.every(x=>x.relrowsecurity&&!x.can_read&&!x.can_write)],[8,true])
    return 'Unenrolled and no-entitlement users denied; eligible start has eight four-choice items, no answer/explanation. Private table grants/RLS verified; trusted mode absent.'
  })
  if(!h1a)h1a=await begin('h-01',actA)
  await C('C10 incomplete submission and server grading boundary',async()=>{
    status(await submit('h-01',h1a.id,{}),400)
    status(await submit('h-01',h1a.id,marks(h1a.questions.slice(0,7),7)),400)
    status(await teachAsk('h-01',harbor,'submit',{attempt_id:h1a.id,answers:marks(h1a.questions,8),score:8}),400)
    status(await teachAsk('h-01',harbor,'submit',{attempt_id:h1a.id,answers:marks(h1a.questions,8),version:2}),400)
    status(await submit('h-01',h1a.id,{...marks(h1a.questions,8),[h1a.questions[0].id]:'Z'}),400)
    status(await submit('h-02',h1a.id,marks(h1a.questions,8)),403)
    expected('invalid and non-owned submissions counted',await rowCount('submissions'),0)
    return 'Empty/partial or client-scored submissions rejected (400); another valid learner cannot submit this attempt (403). No completion recorded.'
  })
  await C('C11 overlapping first completion and retry',async()=>{
    const entries=await holdRace(harbor,[()=>submit('h-01',h1a.id,marks(h1a.questions,6)),()=>submit('h-01',h1a.id,marks(h1a.questions,6))])
    entries.forEach(x=>status(x,200))
    expected('one canonical result under real contention',entries.map(x=>[x.body.result.attempt_id,x.body.result.score,x.body.result.total]),[[h1a.id,6,8],[h1a.id,6,8]])
    expected('same submission timestamp and one result',[entries[0].body.result.submitted_at,await rowCount('submissions')],[entries[1].body.result.submitted_at,1])
    const again=await submit('h-01',h1a.id,marks(h1a.questions,8));status(again,200)
    expected('retry cannot replace first grade',again.body.result.score,6)
    return 'Two real DB-queued requests returned identical 6/8; one final record. Later retry with another answer set returned the original immutable result.'
  })
  await C('C12 C20 independent Harbor and Cedar ledger',async()=>{
    h1b=await begin('h-01',actB);await complete('h-01',h1b,7)
    h2a=await begin('h-02',actA);await complete('h-02',h2a,5)
    h3a=await begin('h-03',actA);await complete('h-03',h3a,8)
    h3b=await begin('h-03',actB);await complete('h-03',h3b,4)
    h4a=await begin('h-04',actA);status(await submit('h-04',h4a.id,marks(h4a.questions.slice(0,2),2)),400)
    h7a=await begin('h-07',actA);await complete('h-07',h7a,3)
    await complete('c-01',await begin('c-01',cedarB,cedar),2,cedar)
    const z=await teacherReport(), c=await rep('c-teacher',cedar,cc,cpid);status(z,200);status(c,200)
    const x=z.body.counts,y=c.body.counts
    expected('Harbor provisional ledger',[x.enrolled,x.currently_enrolled,x.activated,x.currently_activated,x.active,x.completed_exactly_one,x.completed_both,x.completed_none,x.pending_all,x.pending_current],[7,7,6,6,4,2,2,3,8,8])
    expected('Harbor verified points, items, submits, learners',[z.body.subjects[0].correct,z.body.subjects[0].items,z.body.subjects[0].submissions,z.body.subjects[0].learners],[33,48,6,4])
    const perSlot=z.body.learners.flatMap(x=>x.activities).filter(x=>x.completed).reduce((acc,x)=>{acc[x.slot-1][0]+=x.score;acc[x.slot-1][1]+=x.total;return acc},[[0,0],[0,0]])
    expected('activity ledger from participant rows',perSlot,[[22,32],[11,16]])
    expected('Cedar independent control',[y.enrolled,y.activated,y.active,y.completed_exactly_one,y.completed_both,c.body.subjects[0].correct,c.body.subjects[0].items],[2,1,1,1,0,2,8])
    return 'Harbor 7 enrolled/6 activated/4 active; 2 one/2 both/3 neither, 8 pending slots; A 22/32 + B 11/16 = 33/48 (6 submissions). Cedar 2/1/1, one only, 2/8. Partial H-04 did not count.'
  })
  await C('C13 C14 immutable snapshots and legacy exclusion',async()=>{
    const before=await snapshot(hpid), r=await teacherReport();status(r,200)
    await pool.query("update public.practice_questions set data=jsonb_set(data,'{correctAnswer}','\"D\"'::jsonb) where id=$1",[fq[0]])
    expected('snapshot survives public source change',await snapshot(hpid),before)
    const changed=await begin('h-06',actA)
    // No valid completion here: check the saved review retains the tool-independent original key.
    expected('same immutable version after bank change',changed.version,1)
    const old=await review('h-01',h1a.id);status(old,200)
    expected('original grading/explanation retained',[old.body.result.score,old.body.result.questions[0].correctAnswer],[6,'A'])
    for(const query of ["update institutional_reporting.activities set title='changed' where id=$1","delete from institutional_reporting.activities where id=$1"]){
      await assert.rejects(pool.query(query,[actA.id]),{code:'42501'})
    }
    await assert.rejects(pool.query('update institutional_reporting.submissions set score=0 where attempt_id=$1',[h1a.id]),{code:'42501'})
    // Fixture-only seed is the sort of legacy data that must never enter a school report.
    await pool.query('insert into public.quiz_results(id,data) values($1,$2)',['qa-c-legacy-'+randomUUID(),{userId:whoId('h-06'),subject:'Economics',score:8,total:8,source:'institutional',createdAt:new Date().toISOString()}])
    await seedProfile('h-06',{xp:999});const after=await teacherReport();status(after,200)
    expected('legacy and draft have no aggregate impact',[after.body.counts,after.body.subjects],[r.body.counts,r.body.subjects])
    return 'Changing public bank did not alter original private snapshot or 6/8 grade; direct row updates/deletion denied (42501). Legacy-only score/XP and unfinished attempt changed no report totals.'
  })
  await C('C07 C15 withdrawal reconciles original and current',async()=>{
    await command('h-admin','remove_from_cohort',harbor,{cohort_id:hc,membership_id:members['h-07']})
    const v=await teacherReport();status(v,200)
    const x=v.body.counts
    expected('historical / current / invitation counts',[x.enrolled,x.currently_enrolled,x.withdrawn,x.invited,x.invitation_not_recorded,x.activated,x.currently_activated,x.active,x.completed_exactly_one,x.completed_both,x.completed_none,x.pending_all,x.pending_current,x.completed_both_current,x.completed_both_active],[7,6,1,2,5,6,5,4,2,2,3,8,7,2,2])
    expected('retained original historical score',[v.body.subjects[0].correct,v.body.subjects[0].items],[33,48])
    const live=v.body.learners.filter(row=>row.current_enrollment),current=live.flatMap(row=>row.activities).filter(row=>row.completed)
    expected('independently derived current-only subtotal',[live.filter(x=>x.active).length,current.reduce((n,x)=>n+x.score,0),current.reduce((n,x)=>n+x.total,0)],[3,30,40])
    status(await review('h-07',h7a.id),403);status(await att('h-07',actB),403)
    expected('withdrawn record retained',v.body.learners.find(x=>x.alias==='H-07')?.completed_count,1)
    return 'Original 7 enrolled/6 activated/4 active and 33/48 unchanged; current 6 enrolled/5 activated and derived 3 active/30 of 40. Pending slots 8 historical/7 current. Prior H-07 completion remains in history, same-session new work and personal school review denied.'
  })
  const browserAs=async(w,width,path)=>{
    const ctx=await browser.newContext({viewport:{width,height:900},timezoneId:'Pacific/Honolulu'})
    const page=await ctx.newPage()
    page.setDefaultTimeout(24_000)
    const {email,password}=accounts.get(w)
    try{
      await page.goto(base+'/auth/login')
      await page.locator('#email').fill(email)
      await page.locator('#password').fill(password)
      await page.getByRole('button',{name:'Sign in',exact:true}).click()
      await page.waitForURL(/\/app(?:\/|$)/)
      await page.goto(base+path)
      return {ctx,page}
    }catch(e){await ctx.close();throw e}
  }
  const reportRoute='/app/institutional/teacher',activityRoute='/app/institutional/activities'
  const capture=(page,name)=>page.screenshot({path:resolve(evidence,'p0c-'+name+'.png')})
  const onHarbor=async page=>{
    await page.getByLabel('Report cohort').selectOption(hc)
    await page.getByText('33 correct of 48 submitted items (68.8%)',{exact:true}).waitFor()
  }
  const viewport=async(page,w)=>assert.ok(await page.evaluate(width=>innerWidth===width&&document.documentElement.scrollWidth<=width,w),'QA: unexpected viewport width or horizontal overflow')
  await C('C18 C22 teacher desktop/mobile, empty and privacy',async()=>{
    const [r,h]=await Promise.all([
      teacherReport(),fetch(base+teach+reportURL(hc,hpid),{headers:{Authorization:'Bearer '+accounts.get('h-teacher').token,'X-Institution-Id':harbor}}),
    ])
    status(r,200);assert.equal(h.status,200,'QA: teacher report preflight failed')
    assert.match(h.headers.get('cache-control')??'',/\bno-store\b/)
    assert.match(h.headers.get('vary')??'',/X-Institution-Id/i)
    expected('formative only, no trusted performance',[r.body.kind,r.body.trusted_performance,r.body.timezone],['formative',null,'Africa/Lagos'])
    const forbid=new Set(['user_id','userId','email','phone','name','correctAnswer','explanation','questions','options','answers','receipt','approval_ref'])
    const walk=x=>{if(x&&typeof x==='object'){for(const [k,v] of Object.entries(x)){assert.ok(!forbid.has(k),'QA: unnecessary private field in staff report');walk(v)}}}
    walk(r.body);expected('exact aliases, no foreign learner payload',r.body.learners.map(x=>x.alias),Array.from({length:7},(_,i)=>'H-0'+(i+1)))
    for(const w of [1280,360]){
      const {ctx,page}=await browserAs('h-teacher',w,reportRoute)
      try{
        await onHarbor(page);await viewport(page,w)
        await page.getByText('Subject results — formative only',{exact:true}).waitFor()
        await page.getByText(/Trusted assessment performance: unavailable/).waitFor()
        expected('no export control',await page.getByRole('button',{name:/export/i}).count(),0)
        await capture(page,'teacher-'+w)
        await page.getByLabel('Report cohort').selectOption(empty)
        await page.getByText('No learners have been enrolled in this program.',{exact:true}).waitFor()
        await page.getByText('No validated submitted answers — performance unavailable.',{exact:true}).waitFor()
        await viewport(page,w);await capture(page,'empty-'+w)
      }finally{await ctx.close()}
    }
    const zero=await rep('h-teacher',harbor,empty,epid);status(zero,200)
    expected('explicit empty report and null performance',[zero.body.counts.enrolled,zero.body.counts.active,zero.body.counts.pending_all,zero.body.subjects[0].percentage,zero.body.learners.length],[0,0,0,null,0])
    const noProgram=await browserAs('h-unassigned',360,reportRoute)
    try{await noProgram.page.getByText(/Two activities have not been assigned for this cohort/).waitFor();await viewport(noProgram.page,360)}
    finally{await noProgram.ctx.close()}
    return '1280 and 360 px render Harbor 33/48 and explicit formative-not-trusted copy; no overflow. Empty 0 and unavailable performance differ from no program. Staff response has no contact/answer/identity fields and is private/no-store; no export control.'
  })
  await C('C23 loading, injected failure, authorized retry',async()=>{
    const {ctx,page}=await browserAs('h-teacher',360,reportRoute)
    try{
      await onHarbor(page)
      let release
      const hold=new Promise(r=>{release=r})
      const pattern='**/api/institutional/teaching?view=report**'
      await page.route(pattern,async route=>{await hold;await route.continue()})
      try{
        await page.getByRole('button',{name:'Refresh report',exact:true}).click()
        await page.getByText('Loading verified cohort records…',{exact:true}).waitFor()
      }finally{release()}
      await onHarbor(page);await page.unroute(pattern)
      await page.route(pattern,route=>route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'Synthetic outage; retry.'})}))
      await page.getByRole('button',{name:'Refresh report',exact:true}).click()
      await page.getByRole('alert').filter({hasText:'Synthetic outage'}).waitFor()
      expected('previous results removed during error',await page.getByText('33 correct of 48 submitted items (68.8%)',{exact:true}).count(),0)
      await page.unroute(pattern)
      await page.getByRole('button',{name:'Refresh report',exact:true}).click()
      await page.getByText('33 correct of 48 submitted items (68.8%)',{exact:true}).waitFor();await viewport(page,360)
    }finally{await ctx.close()}
    return 'Real 360px report showed loading, then a deliberately injected 503 error with no stale data, and recovered on the next authorized refresh. Not an observed service outage.'
  })

  await C('C11 C13 C24 mobile lost-response retry and owner-only worked review',async()=>{
    const {ctx,page}=await browserAs('c-01',360,activityRoute)
    page.on('dialog',dialog=>dialog.accept())
    let checkpoint='start assigned activity'
    try{
      const card=page.getByRole('article').filter({has:page.getByRole('heading',{name:'QA Activity A · version 1',exact:true})})
      await card.getByRole('button',{name:'Start activity',exact:true}).click()
      for(let n=1;n<=8;n++)await page.getByLabel('Question '+n+' answer A',{exact:true}).check()
      checkpoint='submit and retain selections after simulated response loss'
      const path='**/api/institutional/teaching'
      let committed=false
      await page.route(path,async route=>{
        if(route.request().method()!=='POST'||route.request().postDataJSON()?.action!=='submit')return route.continue()
        const p=await route.fetch();committed=p.status()===200
        await route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'Synthetic response lost after save.'})})
      })
      const button=page.getByRole('button',{name:'Submit complete activity',exact:true})
      await button.click()
      await page.getByRole('alert').filter({hasText:'Synthetic response lost'}).waitFor()
      assert.ok(committed,'QA: lost-response fixture had no successful save')
      assert.ok(await page.getByLabel('Question 8 answer A',{exact:true}).isChecked(),'QA: saved selection cleared before retry')
      checkpoint='retry original saved submission'
      await page.unroute(path)
      await button.click()
      await page.getByRole('heading',{name:'QA Activity A: 8/8',exact:true}).waitFor()
      await page.getByText(/QA work:/).first().waitFor()
      checkpoint='reload and reopen the persisted worked review'
      await page.reload()
      await card.getByRole('button',{name:'Open worked review',exact:true}).click()
      await page.getByRole('heading',{name:'QA Activity A: 8/8',exact:true}).waitFor()
      await viewport(page,360);await capture(page,'owner-review-360')
      expected('exactly two Cedar completions, one from this retry',await rowCount('submissions',cpid),2)
    }catch(e){if(e.name==='TimeoutError')throw new Error('QA: browser timeout at '+checkpoint);throw e}finally{await ctx.close()}
    const self=await review('h-01',h1a.id);status(self,200)
    expected('saved Harbor result owned by original learner',[self.body.result.score,self.body.result.total,self.body.result.questions[0].correctAnswer],[6,8,'A'])
    status(await review('h-02',h1a.id),403);status(await review('h-teacher',h1a.id),403)
    return 'Cedar 360px UI kept selections after injected post-commit response loss and reopened one 8/8 review after retry/reload. Harbor own grade persisted; foreign learner and teacher were denied the worked payload.'
  })
  await C('C25 separate school work from retail and rewards',async()=>{
    const after=await readProfile('h-01')
    const keys=['subscription','proExpiresAt','lastMockExamDate','xp','coins','streak','inventory']
    expected('invariant retail/profile values',keys.map(k=>after.data[k]??null),keys.map(k=>beforeRetail.data[k]??null))
    const rewardCount=(await pool.query('select count(*)::int n from mock_private.reward_events where user_id=$1',[whoId('h-01')])).rows[0].n
    expected('no rewards for assigned activity',rewardCount,0)
    expected('ordinary backend mock history unmodified',after.data.totalQuestionsAnswered??0,beforeRetail.data.totalQuestionsAnswered??0)
    return 'Six baseline business flows remain in the accepted 38; Harbor school work changed no retail subscription/expiry/allowance, existing mock tally, streak, inventory, XP or coins and generated no reward ledger event.'
  })
  await C('C19 Lagos midnight range and unchanged full-program totals',async()=>{
    // Independent, disposable timestamp fixture for exact endpoints; no application clock modification.
    const datedC=await mkco('h-admin',harbor,'D · QA WAT Boundary')
    await assign('h-admin',harbor,datedC,ht)
    const datedT=await termC(harbor,datedC,'QA:P0C-WAT'),datedP=randomUUID(),dA=randomUUID(),dB=randomUUID()
    await pool.query("insert into institutional_reporting.programs(institution_id,id,cohort_id,term_id,opens_at,closes_at,created_by,request_hash) values($1,$2,$3,$4,'2026-11-24T00:00:00Z','2026-11-28T00:00:00Z',$5,'synthetic dated fixture')",[harbor,datedP,datedC,datedT,whoId('operator')])
    await pool.query("insert into institutional_reporting.activities(institution_id,program_id,cohort_id,id,slot,title,exam,subject,questions,content_hash) select institution_id,$2,$3,case slot when 1 then $4::uuid else $5::uuid end,slot,title,exam,subject,questions,content_hash from institutional_reporting.activities where program_id=$1",[hpid,datedP,datedC,dA,dB])
    const times=['2026-11-24T22:59:59Z','2026-11-24T23:00:00Z','2026-11-25T22:59:59Z','2026-11-25T23:00:00Z']
    const datedPeople=[]
    for(const [i,at] of times.entries()){
      const who=randomUUID()
      await pool.query('insert into institutional_reporting.participants(institution_id,program_id,cohort_id,id,user_id,alias) values($1,$2,$3,$4,$5,$6)',[harbor,datedP,datedC,who,randomUUID(),'WAT-'+i])
      datedPeople.push(who)
      const aid=randomUUID()
      await pool.query('insert into institutional_reporting.attempts(institution_id,program_id,activity_id,participant_id,id) values($1,$2,$3,$4,$5)',[harbor,datedP,dA,who,aid])
      await pool.query("insert into institutional_reporting.submissions(institution_id,program_id,activity_id,participant_id,attempt_id,submitted_at,answers,score,total) values($1,$2,$3,$4,$5,$6,'{}',2,8)",[harbor,datedP,dA,who,aid,at])
    }
    const second=randomUUID()
    await pool.query('insert into institutional_reporting.attempts(institution_id,program_id,activity_id,participant_id,id) values($1,$2,$3,$4,$5)',[harbor,datedP,dB,datedPeople[1],second])
    await pool.query("insert into institutional_reporting.submissions(institution_id,program_id,activity_id,participant_id,attempt_id,submitted_at,answers,score,total) values($1,$2,$3,$4,$5,'2026-11-26T05:00:00Z','{}',3,8)",[harbor,datedP,dB,datedPeople[1],second])
    const full=await rep('h-teacher',harbor,datedC,datedP),day=await rep('h-teacher',harbor,datedC,datedP,'&day=2026-11-25')
    status(full,200);status(day,200)
    expected('day active labels and UTC limits',[day.body.timezone,Date.parse(day.body.period.starts_at),Date.parse(day.body.period.ends_at),day.body.counts.active,day.body.counts.completed_both_active],['Africa/Lagos',Date.parse(times[1]),Date.parse(times[3]),2,1])
    expected('active set exact Lagos endpoints',day.body.learners.filter(x=>x.active).map(x=>x.alias),['WAT-1','WAT-2'])
    expected('completion and points not parameterized by day',[full.body.counts.active,day.body.counts.completed_both,day.body.subjects,full.body.subjects[0].correct,full.body.subjects[0].items],[4,1,full.body.subjects,11,40])
    const direct=await pool.connect()
    try{
      await direct.query('begin')
      await direct.query("set local time zone 'Pacific/Honolulu'")
      await direct.query("select set_config('request.jwt.claim.sub',$1,true)",[whoId('h-teacher')])
      const q=(await direct.query("select public.institutional_cohort_report($1,$2,$3,'2026-11-25',0) r",[harbor,datedC,datedP])).rows[0].r
      expected('different DB timezone same active identities',[q.counts.active,q.learners.filter(x=>x.active).map(x=>x.alias)],[2,['WAT-1','WAT-2']])
    }finally{try{await direct.query('rollback')}finally{direct.release()}}
    return 'WAT day begins at 23:00 UTC inclusive, ends 23:00 UTC exclusive next day. 2 day-active, 1 both among active, 4 full-window active; 11/40 and completions unchanged. Explicit Honolulu DB session produced same active aliases.'
  })
  await C('C20 separate four-person 14/20 ledger',async()=>{
    const extraC=await mkco('c-admin',cedar,'D · Four-person ledger')
    await assign('c-admin',cedar,extraC,ct)
    const members4={}
    for(const alias of ['X-01','X-02','X-03','X-04']){
      const w=await makeAccount(alias)
      members4[w]=await cohortActor(w,cedar,'c-admin',extraC,alias)
    }
    const extraT=await termC(cedar,extraC,'QA:P0C-FOUR'),extraP=randomUUID()
    await codeFor(cedar,'c-admin',extraT,['x-01','x-02','x-03'])
    const setup=pgSpec(extraP,extraT)
    setup.activities[0].question_ids=fq.slice(1,6);setup.activities[1].question_ids=fq.slice(9,14)
    await ccmd('operator',cedar,'create_program',setup)
    const [one,two]=await snapshot(extraP)
    for(const [actor,activity,score] of [['x-01',one,4],['x-01',two,3],['x-02',one,5],['x-03',two,2]]){
      const started=await begin(actor,activity,cedar)
      const completed=await submit(actor,started.id,marks(started.questions,score),cedar)
      status(completed,200);expected('locally computed five-item grade',[completed.body.result.score,completed.body.result.total],[score,5])
    }
    await command('c-admin','remove_from_cohort',cedar,{cohort_id:extraC,membership_id:members4['x-03']})
    const r=await rep('c-teacher',cedar,extraC,extraP);status(r,200)
    const v=r.body.counts,s=r.body.subjects[0]
    expected('original and current four-person ledger',[v.enrolled,v.currently_enrolled,v.withdrawn,v.activated,v.currently_activated,v.completed_both,v.completed_exactly_one,v.completed_none,s.correct,s.items,s.submissions,s.learners],[4,3,1,3,2,1,2,1,14,20,4,3])
    return 'Separately required four-person fixture complete: original 4/current 3/withdrawn 1, 1 both/2 one/1 none, 4 submissions across 3 learners, 14/20 independently calculated from 4+3+5+2.'
  })
  await C('C21 pagination and explicit capacity limits',async()=>{
    const add=async(n,first)=>pool.query("insert into institutional_reporting.participants(institution_id,program_id,cohort_id,user_id,alias) select $1,$2,$3,gen_random_uuid(), 'PAGE-'||lpad(g::text,5,'0') from generate_series($4::int,$5::int) g",[harbor,epid,empty,first,first+n-1])
    await add(55,1)
    const p=await rep('h-teacher',harbor,empty,epid),q=await rep('h-teacher',harbor,empty,epid,'&offset=50')
    status(p,200);status(q,200)
    const l=[...p.body.learners,...q.body.learners].map(x=>x.alias)
    expected('50 plus five and no repeats',[p.body.learners.length,q.body.learners.length,new Set(l).size,p.body.total,q.body.total,l[0],l[54]],[50,5,55,55,55,'PAGE-00001','PAGE-00055'])
    expected('whole-program totals identical',[p.body.counts,q.body.counts.enrolled],[q.body.counts,55])
    await add(4945,56)
    const max=await rep('h-teacher',harbor,empty,epid,'&offset=4950');status(max,200)
    expected('exact 5000 accepted',[max.body.total,max.body.counts.enrolled,max.body.learners.length,max.body.learners.at(-1).alias],[5000,5000,50,'PAGE-05000'])
    await add(1,5001)
    const cap=await rep('h-teacher',harbor,empty,epid);status(cap,409)
    expected('capacity error no partial rows',Object.keys(cap.body),['error'])
    await pool.query("insert into public.school_cohorts(institution_id,id,name) select $1,gen_random_uuid(),'QA limit '||g from generate_series(1,101)g",[cedar])
    const c=await get('c-admin',cedar);status(c,409);expected('context limit no partial metadata',Object.keys(c.body),['error'])
    return '55 unique stable rows as 50+5 with equal whole-program metrics. 5,000 accepted. On 5,001 participants and excessive cohort context, HTTP 409 with no partial totals or list.'
  })
  await C('C16 C23 same-session teacher removal clears teacher report',async()=>{
    const {ctx,page}=await browserAs('h-teacher',360,reportRoute)
    try{
      await onHarbor(page)
      await command('h-admin','remove_from_cohort',harbor,{cohort_id:hc,membership_id:ht})
      const rejected=await teacherReport();status(rejected,403);expected('revoked response body',Object.keys(rejected.body),['error'])
      await page.getByRole('button',{name:'Refresh report',exact:true}).click()
      await page.getByRole('alert').filter({hasText:/restricted/i}).waitFor()
      expected('old rows absent on same browser session',await page.getByText('33 correct of 48 submitted items (68.8%)',{exact:true}).count(),0)
      await capture(page,'restricted-360')
      // Separate authorized cohort control remains accessible; this uses a dated fixture,
      // not the now-over-capacity pagination fixture.
      const listed=await get('h-teacher',harbor);status(listed,200)
      assert.ok(listed.body.cohorts.some(x=>x.id===empty)&&!listed.body.cohorts.some(x=>x.id===hc),'QA: wrong post-revocation cohort scope')
    }finally{await ctx.close()}
    return 'Same real Auth token and browser session got immediate 403 after removal; stale score disappeared and restricted state rendered. Separate staff assignment remained present.'
  })
  await C('C26 isolated switch-off and accepted-code rollback',async()=>{
    const counts=async()=>[
      await rowCount('participants'),await rowCount('submissions'),await rowCount('invitations'),
      (await pool.query('select approval_ref_key from public.institutional_terms where id=$1',[hterm])).rows[0].approval_ref_key
    ]
    const before=await counts()
    expected('pre-rollback frozen evidence',before,[7,6,2,'QA:P0C-HARBOR'])
    await pool.query('update institutional_reporting.controls set enabled=false where id=true')
    const res=await accounts.get('h-teacher').apiClient.rpc('institutional_teaching_context',{p_institution_id:harbor})
    expected('rollback DB flags deny',res.error?.code,'42501')
    await bootC('true','false')
    status(await get('h-teacher',harbor),404)
    const old=mkdtempSync(resolve(tmpdir(),'qa-p0c-rollback-'))
    try{
      const archive=execFileSync('git',['archive','23298c139aebbcf73c2aab325e2e3aa69b38cc19'],{maxBuffer:30*1024*1024})
      execFileSync('tar',['-x','-C',old],{input:archive})
      symlinkSync(resolve('node_modules'),resolve(old,'node_modules'),'dir')
      await bootC('true','false',old)
      expected('accepted baseline has no teaching business route',(await fetch(base+teach,{signal:AbortSignal.timeout(30_000)})).status,404)
      status(await read('h-admin',harbor),200)
      expected('rollback retains history and payment reservation',await counts(),before)
    }finally{await stop();rmSync(old,{recursive:true,force:true})}
    return 'Reporting switches denied API/RPC; actual pinned P0-B application checkout retained working accepted licensing against the same disposable DB. 7 roster rows, 6 final results, 2 attestations and payment reservation stayed intact.'
  })
  await stop()
  spy.closeAllConnections()
  await new Promise(resolve=>spy.close(resolve));cSpy=undefined

}
try { await main() }
catch(e) {
  note(stage, 'FAIL', e instanceof assert.AssertionError && e.message.startsWith('QA:') ? e.message : e.name || 'Setup blocked')
  process.exitCode=1
} finally {
  await browser?.close()
  if(cSpy){cSpy.closeAllConnections();await new Promise(resolve=>cSpy.close(resolve))}
  if(app?.exitCode===null && app.signalCode===null) app.kill('SIGTERM')
  await pool?.end()
  const coverage = new Map()
  const baseline = rows.filter(row=>!row.item.startsWith('P0C '))
  for(const row of rows.filter(row=>row.item.startsWith('P0C '))){
    for(const id of row.item.match(/\bC(?:0[1-9]|1[0-9]|2[0-6])\b/g)||[]){
      const existing=coverage.get(id)??[]
      existing.push(row.verdict)
      coverage.set(id,existing)
    }
  }
  console.log('QA COVERAGE baseline='+baseline.filter(x=>x.verdict==='PASS').length+'/38 P0C='+[...coverage.values()].filter(v=>v.every(x=>x==='PASS')).length+'/26 groups='+rows.filter(x=>x.item.startsWith('P0C ')).length)
  if(baseline.length!==38 || coverage.size!==26) process.exitCode=1
  const verdict=process.exitCode?'FAIL':'PASS'
  writeFileSync(resolve(evidence,'checks.log'),rows.map(x=>x.verdict+' '+x.item+': '+x.detail).join('\n')+'\n')
  const report={commit,scope:'Linux local Supabase and Chromium. 360px emulation, not Windows or a physical phone. Synthetic content only.',expected:'3/8; isolated schools; immediate A-only revocation; deny unauthorized requests.',verdict,checks:rows}
  writeFileSync(resolve(evidence,'results.json'),JSON.stringify(report,null,2))
  if(process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY,`## Independent Linux acceptance: ${verdict}\n\nCommit: \`${commit}\`\n\n${rows.map(x=>`- **${x.verdict}** ${x.item}: ${x.detail}`).join('\n')}\n\nSynthetic only; no Windows or hosted verdict.\n`)
}
