/**
 * QA-only, paced, synthetic staff walkthrough. Run ONLY after the exact app
 * has independently passed technical P1 acceptance, with user authorization
 * and the runner's non-loopback egress blocked for this process group.
 * Do not publish screenshots; they are local disposable evidence only.
 */
import assert from 'node:assert/strict'
import {execFileSync, spawn} from 'node:child_process'
import {existsSync, readdirSync, readFileSync, mkdirSync, writeFileSync, appendFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {randomUUID} from 'node:crypto'
import {setTimeout as delay} from 'node:timers/promises'
import pg from 'pg'
import {createClient} from '@supabase/supabase-js'
import {chromium} from '@playwright/test'

const appCommit = '91c988eb357aa3a96515ffbba10c4da9927c04c1'
const shell = (bin,args) => execFileSync(bin,args,{encoding:'utf8',stdio:['ignore','pipe','pipe']})
const qaCommit = shell('git',['rev-parse','HEAD']).trim()
const eq = (actual,want,label) => assert.deepEqual(actual,want, 'QA: '+label+' differed')
shell('git',['merge-base','--is-ancestor',appCommit,qaCommit])
assert.equal(process.env.QA_P1_TECHNICAL_PASS,appCommit,'Refusing rehearsal before technical acceptance for this app')
assert.ok(!existsSync('supabase/.temp/project-ref')&&!existsSync('.supabase/project.json'),'Refusing linked Supabase')
assert.ok(readdirSync('.').filter(x=>/^\.env(?:\.|$)/.test(x)).every(x=>x==='.env.example'),'Refusing credentials in checkout')
const cfg = JSON.parse(shell('npx',['--yes','supabase@3.4.0','status','-o','json']))
assert.equal(cfg.API_URL,'http://127.0.0.1:59321','Refusing nonlocal Supabase')
const dbUrl=new URL(cfg.DB_URL)
assert.deepEqual([dbUrl.protocol,dbUrl.hostname,dbUrl.port,dbUrl.pathname,dbUrl.search,dbUrl.hash],['postgresql:','127.0.0.1','59322','/postgres','',''])
const base='http://127.0.0.1:4326'
const out=resolve(process.env.QA_EVIDENCE||'.qa-rehearsal')
mkdirSync(out,{recursive:true})
const pgPool=new pg.Pool({connectionString:cfg.DB_URL})
const authOpts={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}}
const localAdmin=createClient(cfg.API_URL,cfg.SERVICE_ROLE_KEY,authOpts)
const actors=new Map()
const rows=[]
const contexts=[]
let app,browser,started,checkpoint='preflight'
const paced=process.env.QA_REHEARSAL_PACED!=='0'
let blockedRemote=0, successfulRemote=0
const day=86400000, iso=x=>new Date(x).toISOString()
const appEnv={
  PATH:process.env.PATH,HOME:process.env.HOME,TMPDIR:process.env.RUNNER_TEMP,
  NEXT_TELEMETRY_DISABLED:'1',NEXT_PUBLIC_SITE_URL:base,
  NEXT_PUBLIC_SUPABASE_URL:cfg.API_URL,NEXT_PUBLIC_SUPABASE_ANON_KEY:cfg.ANON_KEY,SUPABASE_SERVICE_ROLE_KEY:cfg.SERVICE_ROLE_KEY,
  INSTITUTIONAL_MVP_ENABLED:'true',INSTITUTIONAL_LICENSING_ENABLED:'true',INSTITUTIONAL_REPORTS_ENABLED:'true',
  SCHOOL_PARTNERSHIP_PREVIEW_ENABLED:'false',SCHOOL_DEMO_MODE:'dry-run',INSTITUTIONAL_AI_ENABLED:'false',AI_COST_CONTROLS_ENABLED:'false',AI_PROVIDER_MODE:'stub',MOCK_DRAFT_REVIEW_ENABLED:'false',VERCEL_ENV:'preview',
}
const result=(label,detail,elapsed=null)=>{
  rows.push({label,detail,elapsed})
  console.log('REHEARSAL PASS '+label+' | '+detail+(elapsed===null?'':' | elapsed s '+elapsed.toFixed(1)))
}
const timed=async(startMin,endMin,label,action)=>{
  checkpoint=label
  const before=performance.now()
  if(paced)await delay(Math.max(0,startMin*60000-(before-started)))
  const detail=await action()
  const after=(performance.now()-started)/1000
  assert.ok(after<=endMin*60,'QA: exceeded planned window at '+label)
  result(label,detail,after)
}
const data=(r,label)=>{assert.ok(!r.error,'QA: local auth '+label+' failed');return r.data}
const make=async key=>{
  const email='rehearsal-'+randomUUID()+'@example.invalid', password=randomUUID()+'!A7'
  const {user}=data(await localAdmin.auth.admin.createUser({email,password,email_confirm:true}),'create')
  const profile={role:'student',displayName:'Synthetic QA only',onboardingCompleted:true,learningMode:'exam',examType:'WAEC',subjects:['Economics'],subscription:'free',xp:0,coins:0}
  assert.equal((await pgPool.query('update public.users set data=data||$2::jsonb where id=$1',[user.id,profile])).rowCount,1,'QA: missing local synthetic profile')
  const client=createClient(cfg.API_URL,cfg.ANON_KEY,authOpts)
  const {session}=data(await client.auth.signInWithPassword({email,password}),'sign in')
  actors.set(key,{uid:user.id,email,password,token:session.access_token})
}
let auditLicensingStatus=null
async function req(w,path,org,args){
  assert.ok(path.startsWith('/api/institutional'),'QA: non-institutional destination')
  const r=await fetch(base+path,{signal:AbortSignal.timeout(25000),method:args?'POST':'GET',headers:{
    ...(w?{Authorization:'Bearer '+actors.get(w).token}:{}),
    ...(org?{'X-Institution-Id':org}:{}),
    ...(args?{'Content-Type':'application/json'}:{})
  },...(args?{body:JSON.stringify(args)}:{})})
  if(path==='/api/institutional/licensing')auditLicensingStatus?.(r.status)
  return {status:r.status,body:await r.json()}
}
const api=(w,name,org,action,payload)=>req(w,'/api/institutional'+name,org,{institution_id:org,action,payload})
const doApi=async(w,name,org,action,payload)=>{
  const r=await api(w,name,org,action,payload)
  eq(r.status,200,action+' status')
  return r.body
}
const org=async name=>(await doApi('operator','',null,'create_institution',{name})).institution_id
const join=async(w,o,role)=>{
  const {token}=await doApi('operator','',o,'invite_staff',{email:actors.get(w).email,role})
  return (await doApi(w,'',o,'accept_invite',{token})).id
}
const cohort=async(admin,o,name)=>(await doApi(admin,'',o,'create_cohort',{name})).id
const assign=(admin,o,co,membership_id)=>doApi(admin,'',o,'assign_cohort',{membership_id,cohort_id:co})
const enroll=async(w,o,admin,co,alias)=>{
  const {id}=await doApi('operator','',o,'enroll_learner',{user_id:actors.get(w).uid,alias})
  await assign(admin,o,co,id)
  return id
}
const termSpec=(id,co,seat_cap)=>({id,cohort_id:co,starts_at:iso(Date.now()-60000),ends_at:iso(Date.now()+3*day),seat_cap,quoted_minor:9200000,renewal_of:null})
const license=(w,o,action,payload)=>doApi(w,'/licensing',o,action,payload)
const teaching=(w,o,action,payload)=>doApi(w,'/teaching',o,action,payload)
const term=async(w,o,t)=>{
  const r=await req(w,'/api/institutional/licensing',o)
  eq(r.status,200,'term context')
  const v=r.body.terms.find(x=>x.id===t)
  assert.ok(v,'QA: term missing in local response')
  return v
}
const issue=(w,o,t,quantity)=>license(w,o,'issue_batch',{id:randomUUID(),term_id:t,quantity,expires_at:iso(Date.now()+day)})
const assignProgram=(o,t,id,ids)=>teaching('operator',o,'create_program',{
  id,term_id:t,opens_at:iso(Date.now()-2000),closes_at:iso(Date.now()+day),activities:[
    {title:'QA Activity A',question_ids:ids.slice(0,8)},{title:'QA Activity B',question_ids:ids.slice(8)}
  ]
})
const view='/app/institutional/teacher', reportLink=(co,p)=>'/api/institutional/teaching?view=report&cohort_id='+co+'&program_id='+p
const report=(w,org,co,p)=>req(w,reportLink(co,p),org)
const sel=async(w,width,path)=>{
  const ctx=await browser.newContext({viewport:{width,height:900},timezoneId:'Pacific/Honolulu',serviceWorkers:'block'})
  contexts.push(ctx)
  const allowed=new Set([base,cfg.API_URL])
  await ctx.route('**/*',route=>{
    const target=new URL(route.request().url())
    if(allowed.has(target.origin))return route.continue()
    blockedRemote++;return route.abort()
  })
  ctx.on('response',r=>{const u=new URL(r.url());if(/^https?:$/.test(u.protocol)&&!allowed.has(u.origin))successfulRemote++})
  const page=await ctx.newPage()
  page.setDefaultTimeout(35000)
  await page.goto(base+'/auth/login')
  const {email,password}=actors.get(w)
  await page.locator('#email').fill(email)
  await page.locator('#password').fill(password)
  await page.getByRole('button',{name:'Sign in',exact:true}).click()
  await page.waitForURL(/\/app(?:\/|$)/)
  await page.goto(base+path)
  return page
}
const viewport=async(page,w)=>assert.ok(await page.evaluate(x=>innerWidth===x&&document.documentElement.scrollWidth<=x,w),'QA: page overflow')
const screenshot=(page,name)=>page.screenshot({path:resolve(out,name+'.png')})
const visibleReport=async(page,co,width)=>{
  await page.getByLabel('Report cohort').selectOption(co)
  await page.getByText('33 correct of 48 submitted items (68.8%)',{exact:true}).waitFor()
  await viewport(page,width)
}
try {
  checkpoint='prepare isolated fixture'
  await pgPool.query('update institutional_private.controls set enabled=true')
  await pgPool.query('update institutional_private.licensing_controls set enabled=true where id=true')
  await pgPool.query('update institutional_reporting.controls set enabled=true where id=true')
  for(const actor of ['operator','lic-admin','demo-learner','report-admin','report-teacher','h01','h02','h03','h04','h05','h06','h07'])await make(actor)
  await pgPool.query('insert into institutional_private.operators(user_id) values($1)',[actors.get('operator').uid])
  app=spawn(process.execPath,['node_modules/next/dist/bin/next','dev','--hostname','127.0.0.1','--port','4326'],{env:appEnv,stdio:'ignore'})
  let ready=false
  for(let i=0;i<90;i++){
    if(app.exitCode!==null)break
    try{if((await fetch(base+'/auth/login',{signal:AbortSignal.timeout(3000)})).ok){ready=true;break}}catch{}
    await delay(700)
  }
  assert.ok(ready,'QA: local app did not start')
  browser=await chromium.launch()
  const licOrg=await org('Harbor QA Academy — licensing'), repOrg=await org('Harbor QA Academy — reporting')
  await join('lic-admin',licOrg,'school_admin')
  await join('report-admin',repOrg,'school_admin')
  const reportTeacher=await join('report-teacher',repOrg,'teacher')
  const lc=await cohort('lic-admin',licOrg,'Harbor QA licensing')
  const rc=await cohort('report-admin',repOrg,'Harbor A — reporting')
  await assign('report-admin',repOrg,rc,reportTeacher)
  await enroll('demo-learner',licOrg,'lic-admin',lc,'LIC-QA')
  const rp={}
  for(let i=1;i<=7;i++)rp['h0'+i]=await enroll('h0'+i,repOrg,'report-admin',rc,'H-0'+i)
  const ids=Array.from({length:16},(_,i)=>'rehearsal-qa-'+String(i+1).padStart(2,'0'))
  for(const [i,id] of ids.entries()){
    const n=i+3,m=i+7,answer=n*m
    await pgPool.query('insert into public.practice_questions(id,data) values($1,$2)',[id,{
      exam:'WAEC',subject:'Economics',question:'Synthetic QA arithmetic '+(i+1)+': '+n+' × '+m,
      source:'Synthetic rehearsal QA only',options:{A:String(answer),B:String(answer+1),C:String(answer+2),D:String(answer+3)},
      correctAnswer:'A',explanation:'QA work: '+n+' × '+m+' = '+answer,publicationStatus:'approved'
    }])
  }
  const rt=randomUUID()
  await license('operator',repOrg,'draft_term',{...termSpec(rt,rc,10),quoted_minor:100000})
  await license('operator',repOrg,'approve_term',{id:rt,approval_ref:'QA-REHEARSAL-REPORT'})
  await license('operator',repOrg,'activate_term',{id:rt})
  const rr=await issue('report-admin',repOrg,rt,6)
  for(const [i,w] of ['h01','h02','h03','h04','h06','h07'].entries())
    await license(w,repOrg,'redeem',{code:rr.codes[i].code})
  const program=randomUUID()
  await assignProgram(repOrg,rt,program,ids)
  const activities=(await pgPool.query('select id from institutional_reporting.activities where program_id=$1 order by slot',[program])).rows
  eq(activities.length,2,'prepared reporting activity versions')
  for(const [w,slot,score] of [['h01',0,6],['h01',1,7],['h02',0,5],['h03',0,8],['h03',1,4],['h07',0,3]]){
    const x=await teaching(w,repOrg,'start',{activity_id:activities[slot].id,request_id:randomUUID()})
    eq(x.questions.length,8,'fixture item count')
    const answers=Object.fromEntries(x.questions.map((q,i)=>[q.id,i<score?'A':'B']))
    const y=await teaching(w,repOrg,'submit',{attempt_id:x.id,answers})
    eq([y.result.score,y.result.total],[score,8],'fixture mark')
  }
  // Pre-open separate signed-in profiles. All capture occurs only after actions,
  // on views that do not contain credentials, bank receipts, or raw access codes.
  const roles=await Promise.all([
    sel('operator',1280,'/app/institutional'),
    sel('lic-admin',1280,'/app/institutional'),
    sel('demo-learner',360,'/app/institutional/activities'),
    sel('report-teacher',1280,view),
    sel('report-teacher',360,view),
  ])
  const [operatorPage,adminPage,learnerPage,teacherDesktop,teacherMobile]=roles
  learnerPage.on('dialog',d=>d.accept())
  const lt=randomUUID()
  let firstCode,grant
  started=performance.now()
  await timed(0,1,'00–01 Opening',async()=>{
    assert.match(readFileSync('scripts/local-staging/guards.mjs','utf8'),/SCHOOL_PARTNERSHIP_PREVIEW_ENABLED: "false"/)
    for(const p of [operatorPage,adminPage])await p.getByRole('heading',{name:'School licensing',exact:true}).waitFor()
    return 'Fictional tenant and dedicated signed-in profiles ready. Internal test only: no invoice, trusted exam, live pilot or offer.'
  })
  await timed(1,4,'01–04 School seats',async()=>{
    const browserStatuses=[]
    adminPage.on('response',response=>{
      const url=new URL(response.url())
      if(url.origin===base&&url.pathname==='/api/institutional/licensing'&&response.request().method()==='GET'){
        browserStatuses.push(response.status())
      }
    })
    const legacy=adminPage.getByText('Access: school_admin',{exact:true})
    const rolePattern=/^Access: school_admin\.? Times are shown in your device’s timezone\.$/
    const roleLine=adminPage.getByText(rolePattern)
    const schoolField=adminPage.getByLabel('School',{exact:true})
    const targetCard=adminPage.locator('article[data-term-id="'+lt+'"]')
    const pageState=()=>adminPage.evaluate(({termId,schoolId})=>{
      const selected=document.querySelector('#license-school')
      const card=[...document.querySelectorAll('article[data-term-id]')].find(x=>x.getAttribute('data-term-id')===termId)
      const raw=card?[...card.querySelectorAll('dl > div')]:[]
      const counts=Object.fromEntries(raw.flatMap(row=>{
        const label=row.querySelector('dt')?.textContent?.trim()
        const value=row.querySelector('dd')?.textContent?.trim()
        return ['Seat cap','Available','Reserved'].includes(label)&&/^\d{1,3}$/.test(value)?[[label,Number(value)]]:[]
      }))
      return {
        atDashboard:location.pathname==='/app/institutional',
        headingPresent:[...document.querySelectorAll('h1')].some(h=>h.textContent.trim()==='School licensing'),
        loadingVisible:[...document.querySelectorAll('[role=status]')].some(x=>x.textContent.includes('Loading school access')),
        alertCount:document.querySelectorAll('[role=alert]').length,
        schoolOptions:selected?.options.length??0,
        selectedExpectedSchool:selected?.value===schoolId,
        termCards:document.querySelectorAll('article[data-term-id]').length,
        expectedCardPresent:!!card,
        counts
      }
    },{termId:lt,schoolId:licOrg}).catch(()=>({stateUnavailable:true}))
    const diag=async(label,action,{page=false,locator='none'}={})=>{
      const start=performance.now()
      const statuses=[]
      auditLicensingStatus=status=>statuses.push(status)
      console.log('DIAG START '+JSON.stringify({label,locator}))
      try {
        const result=await action()
        console.log('DIAG PASS '+JSON.stringify({label,locator,ms:Math.round(performance.now()-start),statuses,...(page?{browserStatuses:[...browserStatuses],pageState:await pageState()}:{} )}))
        return result
      } catch(e){
        const kind=['TimeoutError','AssertionError','TypeError','AbortError','Error'].includes(e?.name)?e.name:'Other'
        const report={label,locator,ms:Math.round(performance.now()-start),statuses,browserStatuses:[...browserStatuses],kind,pageState:await pageState()}
        console.log('DIAG FAIL '+JSON.stringify(report))
        throw new Error('QA: diagnostic '+label+' failed ('+kind+'); see redacted DIAG FAIL line')
      } finally {auditLicensingStatus=null}
    }
    await diag('draft school term',async()=>{
      await license('operator',licOrg,'draft_term',termSpec(lt,lc,35))
      const v=await term('lic-admin',licOrg,lt)
      eq([v.state,v.available,v.reserved],['draft',0,0],'draft quantities')
    })
    await diag('school admin approval is denied',async()=>{
      const wrong=await api('lic-admin','/licensing',licOrg,'approve_term',{id:lt,approval_ref:'QA-REHEARSAL-DENY'})
      eq(wrong.status,403,'school administrator cannot approve')
    })
    await diag('operator manual approval',async()=>{
      await license('operator',licOrg,'approve_term',{id:lt,approval_ref:'QA-REHEARSAL-LIC'})
      const v=await term('lic-admin',licOrg,lt)
      eq([v.state,v.available,v.reserved],['approved',0,0],'manual approval quantities')
    })
    await diag('operator separate activation',async()=>{
      await license('operator',licOrg,'activate_term',{id:lt})
      const v=await term('lic-admin',licOrg,lt)
      eq([v.state,v.available,v.reserved],['active',35,0],'activation quantities')
    })
    await diag('issue 30 distinct synthetic codes',async()=>{
      const batch=await issue('lic-admin',licOrg,lt,30)
      eq(new Set(batch.codes.map(x=>x.code)).size,30,'distinct masked codes')
      firstCode=batch.codes[0].code
    })
    await diag('seat totals API: 5 available, 30 reserved, 0 assigned',async()=>{
      const q=await term('lic-admin',licOrg,lt)
      console.log('DIAG COUNTS '+JSON.stringify({expected:[5,30,0],observed:[q.available,q.reserved,q.assigned].map(x=>Number.isSafeInteger(x)?x:null)}))
      eq([q.available,q.reserved,q.assigned],[5,30,0],'post-batch totals')
    })
    await diag('reload school admin dashboard',async()=>{
      const response=await adminPage.reload()
      console.log('DIAG NAV '+JSON.stringify({status:response?.status()??null}))
    },{page:true,locator:'GET /app/institutional'})
    await diag('resolve school context and exact admin role',async()=>{
      await roleLine.waitFor()
      eq(await schoolField.inputValue(),licOrg,'selected school matches synthetic licensing fixture')
      console.log('DIAG SELECTOR '+JSON.stringify({originalExactMatches:await legacy.count(),correctedRoleMatches:await roleLine.count()}))
    },{page:true,locator:'Access: school_admin. Times are shown in your device’s timezone.'})
    await diag('resolve exact term card',async()=>{
      await targetCard.getByText('Reserved',{exact:true}).waitFor()
    },{page:true,locator:'article[data-term-id=<synthetic fixture>] > exact Reserved label'})
    for(const [label,count] of [['Seat cap','35'],['Available','5'],['Reserved','30']]){
      await diag('rendered seat count: '+label,async()=>{
        eq(await targetCard.locator('dl > div').filter({has:adminPage.getByText(label,{exact:true})}).locator('dd').textContent(),count,'rendered term '+label)
      },{page:true,locator:'target term card > dl > div with exact '+label+' > dd'})
    }
    await diag('licensing layout and masked evidence',async()=>{
      await viewport(adminPage,1280)
      await adminPage.screenshot({path:resolve(out,'licensing-admin-1280.png'),mask:[targetCard.locator('p').nth(0),targetCard.locator('p').nth(1)]})
    },{page:true,locator:'1280px viewport; term card metadata masked'})
    return 'Operator: draft 0 usable, manual approval 0, separate activation 35. School admin issued 30 distinct one-use codes: 30 reserved + 5 unissued, denied approval (403). Transactions via supported role API; administrative state rendered at 1280 px with codes undisclosed.'
  })
  await timed(4,6,'04–06 Join and practise',async()=>{
    const {id}=await license('demo-learner',licOrg,'redeem',{code:firstCode})
    grant=id
    const replay=await license('demo-learner',licOrg,'redeem',{code:firstCode})
    eq([replay.id===grant,replay.replayed],[true,true],'no duplicate learner grant')
    eq((await term('lic-admin',licOrg,lt)).assigned,1,'after redemption assigned')
    await assignProgram(licOrg,lt,randomUUID(),ids)
    await learnerPage.reload()
    const card=learnerPage.getByRole('article').filter({has:learnerPage.getByRole('heading',{name:'QA Activity A · version 1',exact:true})})
    await card.getByRole('button',{name:'Start activity',exact:true}).click()
    for(let i=1;i<=8;i++)await learnerPage.getByLabel('Question '+i+' answer '+(i<=3?'A':'B'),{exact:true}).check()
    await learnerPage.getByRole('button',{name:'Submit complete activity',exact:true}).click()
    await learnerPage.getByRole('heading',{name:'QA Activity A: 3/8',exact:true}).waitFor()
    await learnerPage.getByText(/QA work:/).first().waitFor()
    await learnerPage.reload()
    await card.getByRole('button',{name:'Open worked review',exact:true}).click()
    await learnerPage.getByRole('heading',{name:'QA Activity A: 3/8',exact:true}).waitFor()
    await learnerPage.getByText(/QA work:/).first().waitFor()
    await viewport(learnerPage,360)
    await screenshot(learnerPage,'own-worked-review-360')
    return 'One learner grant after masked redemption and same-code replay. Operator assigned two synthetic versions. Real 360 px learner UI submitted all eight (3 correct, 5 incorrect), scored 3/8, and reopened own persisted worked review after reload.'
  })
  await timed(6,10,'06–10 Teacher progress',async()=>{
    const q=await report('report-teacher',repOrg,rc,program)
    eq(q.status,200,'assigned teacher')
    const c=q.body.counts
    eq([c.enrolled,c.activated,c.active,c.completed_exactly_one,c.completed_both],[7,6,4,2,2],'teacher fixture counts')
    eq([q.body.subjects[0].correct,q.body.subjects[0].items,q.body.timezone,q.body.kind,q.body.trusted_performance],[33,48,'Africa/Lagos','formative',null],'teacher view totals')
    for(const [page,w] of [[teacherDesktop,1280],[teacherMobile,360]]){
      await visibleReport(page,rc,w)
      await page.getByText('Subject results — formative only',{exact:true}).waitFor()
      await screenshot(page,'teacher-before-'+w)
    }
    return 'Separate preseeded Harbor A: 7 enrolled, 6 activated, 4 active, 2 with exactly one and 2 with both; 22/32 + 11/16 = 33/48, Africa/Lagos, formative only. Real Chromium at 1280 px and 360 px, no overflow.'
  })
  await timed(10,13,'10–13 Boundaries',async()=>{
    await doApi('report-admin','',repOrg,'remove_from_cohort',{cohort_id:rc,membership_id:rp.h07})
    const q=await report('report-teacher',repOrg,rc,program)
    eq(q.status,200,'teacher after withdrawal')
    const c=q.body.counts
    eq([c.enrolled,c.currently_enrolled,c.currently_activated,c.withdrawn,q.body.subjects[0].correct,q.body.subjects[0].items],[7,6,5,1,33,48],'history and current after withdrawal')
    const live=q.body.learners.filter(x=>x.current_enrollment)
    const work=live.flatMap(x=>x.activities).filter(x=>x.completed)
    eq([live.filter(x=>x.active).length,work.reduce((n,x)=>n+x.score,0),work.reduce((n,x)=>n+x.total,0)],[3,30,40],'derived current subgroup')
    await teacherMobile.getByRole('button',{name:'Refresh report',exact:true}).click()
    await teacherMobile.getByText('33 correct of 48 submitted items (68.8%)',{exact:true}).waitFor()
    await doApi('report-admin','',repOrg,'remove_from_cohort',{cohort_id:rc,membership_id:reportTeacher})
    eq((await report('report-teacher',repOrg,rc,program)).status,403,'same teacher token after removal')
    await teacherMobile.getByRole('button',{name:'Refresh report',exact:true}).click()
    await teacherMobile.getByRole('alert').filter({hasText:/restricted/i}).waitFor()
    eq(await teacherMobile.getByText('33 correct of 48 submitted items (68.8%)',{exact:true}).count(),0,'no stale score')
    await screenshot(teacherMobile,'teacher-revoked-360')
    return 'Withdrawal retained historical 7 and 33/48; current 6 enrolled, 5 activated, independent current subtotal 3 active and 30/40. Same teacher token denied 403 after removal, same 360 px session cleared stale values.'
  })
  await timed(13,15,'13–15 Close',async()=>{
    eq(successfulRemote,0,'successful non-local browser requests')
    return 'Close: no quote, no outreach, no provider or school booking. Pricing and qualified teacher sign-off remain separate. School AI disabled. Synthetic Linux Chromium, no Windows/hosted verdict; nonlocal browser attempts blocked: '+blockedRemote+'.'
  })
  if(paced)await delay(Math.max(0,15*60000-(performance.now()-started)))
  console.log('REHEARSAL COMPLETE | '+(paced?'paced':'unpaced')+' | '+((performance.now()-started)/1000).toFixed(1)+' s | '+appCommit+' | '+qaCommit)
} catch(e) {
  process.exitCode=1
  const description=String(e.message||'').startsWith('QA:')?e.message:e.name
  console.log('REHEARSAL FAIL '+checkpoint+' | '+description)
  rows.push({label:checkpoint,detail:description,failed:true})
} finally {
  for(const c of contexts)await c.close().catch(()=>{})
  await browser?.close()
  if(app?.exitCode===null&&app.signalCode===null){
    const stopped=new Promise(r=>app.once('exit',r))
    app.kill('SIGTERM')
    await stopped
  }
  await pgPool.end()
  const report={applicationCommit:appCommit,qaCommit,mode:paced?'paced':'unpaced',viewport:'360px/1280px Linux Chromium emulation only',status:process.exitCode?'FAIL':'PASS',rows}
  writeFileSync(resolve(out,'rehearsal.json'),JSON.stringify(report,null,2))
  if(process.env.GITHUB_STEP_SUMMARY)appendFileSync(process.env.GITHUB_STEP_SUMMARY,'## Independent internal staff rehearsal: '+report.status+'\n\nApplication `'+appCommit+'` · QA `'+qaCommit+'`\n\n'+rows.map(x=>'- '+(x.failed?'FAIL ':'PASS ')+x.label+': '+x.detail).join('\n')+'\n\n'+report.viewport+'\n')
}
