import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {createServer} from 'node:http'
import {setTimeout as delay} from 'node:timers/promises'
import {chromium} from '@playwright/test'
import {existsSync,readdirSync,appendFileSync} from 'node:fs'
assert(!existsSync('supabase/.temp/project-ref'))
assert(readdirSync('.').filter(p=>/^\.env($|\.)/.test(p)).every(p=>p==='.env.example'))
const called=[]
const spy=createServer((req,res)=>{called.push(req.method);res.writeHead(503);res.end('{}')})
await new Promise(r=>spy.listen(0,'127.0.0.1',r))
const origin='http://127.0.0.1:4328', backend='http://127.0.0.1:'+spy.address().port
let app,browser
const stop=async()=>{if(!app||app.exitCode!==null||app.signalCode!==null)return;const p=new Promise(r=>app.once('exit',r));app.kill('SIGTERM');await p}
const start=async flags=>{
  await stop()
  const env={PATH:process.env.PATH,HOME:process.env.HOME,NEXT_TELEMETRY_DISABLED:'1',NEXT_PUBLIC_SITE_URL:origin,NEXT_PUBLIC_SUPABASE_URL:backend,NEXT_PUBLIC_SUPABASE_ANON_KEY:'fictional-none',SUPABASE_SERVICE_ROLE_KEY:'fictional-none',INSTITUTIONAL_MVP_ENABLED:'true',SCHOOL_DEMO_HASH_KEY:'qa-only-synthetic-key-no-credentials',...flags}
  app=spawn(process.execPath,['node_modules/next/dist/bin/next','dev','--hostname','127.0.0.1','--port','4328'],{env,stdio:'ignore'})
  for(let i=0;i<90;i++){
    if(app.exitCode!==null)break
    try{if((await fetch(origin+'/robots.txt',{signal:AbortSignal.timeout(3000)})).status<500)return}catch{}
    await delay(500)
  }
  throw Error('QA: closed-gate app did not start')
}
const cases=[
 ['preview flag absent',{}],
 ['dry-run mode absent',{SCHOOL_PARTNERSHIP_PREVIEW_ENABLED:'true'}],
 ['live mode requested (not enabled)',{SCHOOL_PARTNERSHIP_PREVIEW_ENABLED:'true',SCHOOL_DEMO_MODE:'live'}],
 ['production marker emulated (local only)',{SCHOOL_PARTNERSHIP_PREVIEW_ENABLED:'true',SCHOOL_DEMO_MODE:'dry-run',VERCEL_ENV:'production'}]
]
try{
 browser=await chromium.launch()
 for(const [label,flags] of cases){
  await start(flags)
  const before=called.length
  const statuses=[]
  for(const [p,method] of [['/api/schools/demo-requests','POST'],['/api/institutional/demo-requests','GET'],['/api/institutional/demo-requests','DELETE']]){
    const r=await fetch(origin+p,{method,headers:{Origin:origin,Authorization:'Bearer fake-local', 'Content-Type':'application/json'},...(method==='GET'?{}:{body:'{}'})})
    assert.equal(r.status,404,'QA: '+label+' '+p+' '+method)
    statuses.push(r.status)
  }
  const ctx=await browser.newContext({viewport:{width:360,height:900},serviceWorkers:'block'})
  const blocked=[],browserBackend=[]
  await ctx.route('**/*',r=>{
    const u=new URL(r.request().url())
    if(u.origin===backend||u.pathname==='/api/schools/demo-requests'||u.pathname==='/api/institutional/demo-requests')browserBackend.push(u.pathname)
    if(u.protocol.startsWith('http')&&u.origin!==origin){blocked.push(u.origin);return r.abort()}
    return r.continue()
  })
  try{
    for(const path of ['/schools','/app/institutional/partnership']){
      const pg=await ctx.newPage()
      const r=await pg.goto(origin+path,{waitUntil:'load',timeout:60000})
      assert.ok(r)
      const html=await r.text()
      assert.equal(new URL(pg.url()).pathname,path,'QA: unexpected navigation away from tested route')
      const d=await pg.evaluate(()=>{
        const visible=(e)=>!!(e.offsetWidth||e.offsetHeight||e.getClientRects().length)
        const list=(s)=>Array.from(document.querySelectorAll(s)).filter(visible)
        return {
          text:document.body?.innerText?.trim()||'',
          headings:list('h1,h2,[role=heading]').map(e=>e.innerText?.trim()).filter(Boolean),
          p1:list('#schools-heading,#demonstration,.schools-page,form[aria-label="Staff demonstration request"]').length,
          forms:list('form').length,
          controls:list('button,input,select,textarea,[role=button]').map(e=>(e.innerText||e.getAttribute('aria-label')||'').trim()).filter(Boolean).slice(0,20)
        }
      })
      const marker=/NEXT_HTTP_ERROR_FALLBACK;404/.test(html)
      const clientError=/application error|internal server error|client.side exception|failed to load/i.test(d.text)
      const unavailable=/\b404\b|not found|could not be found|unavailable|does not exist|page.*missing/i.test(d.text)
      console.log('P1 DOM '+label+' '+path+' '+JSON.stringify({status:r.status(),marker,unavailable,headings:d.headings.slice(0,10),forms:d.forms,controls:d.controls,p1:d.p1}))
      assert.ok(d.text.length>0&&!clientError,'QA: empty or crashed rendered page is not evidence of closure')
      assert.ok(unavailable||((r.status()===404||marker)&&d.headings.length>0),'QA: no rendered unavailable state or framework closure evidence')
      assert.ok(r.status()===404||marker||unavailable,'QA: missing closure signal')
      assert.doesNotMatch(d.text,/Exam revision for Nigerian secondary schools|Staff demonstration request|Refresh private queue|review demonstration requests|preview request saved/i,'QA: visible preview content')
      assert.equal(d.p1,0)
      assert.equal(d.forms,0)
      assert.ok(!d.controls.some(x=>/private queue|request (a staff )?demonstration|delete test request/i.test(x)))
      statuses.push(r.status())
      await pg.close()
    }
  }finally{await ctx.close()}
  assert.deepEqual(browserBackend,[],'QA: rendered page attempted P1 backend traffic')
  assert.equal(called.length,before,'QA: server made a closed-gate backend call')
  console.log('P1 GATE PASS '+label+' | API '+statuses.slice(0,3).join('/')+'; browser '+statuses.slice(3).join('/')+' rendered unavailable, no P1 form or queue UI, zero backend traffic and external requests blocked.')
 }
 assert.equal(called.length,0)
 const result='Four independent loopback closed-gate cases. Three APIs 404 each; both pages render not-found, no preview content or private queue, zero calls to backend spy. Streaming metadata is not displayed page content.'
 console.log('P1 PASS S01 | '+result)
 if(process.env.GITHUB_STEP_SUMMARY)appendFileSync(process.env.GITHUB_STEP_SUMMARY,'## P1 S01 focused diagnosis\n\n'+result+'\n')
}finally{await browser?.close();await stop();await new Promise(r=>spy.close(r))}
