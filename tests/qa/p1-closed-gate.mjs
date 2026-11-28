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
  const blocked=[]
  await ctx.route('**/*',r=>{
    const u=new URL(r.request().url())
    if(u.protocol.startsWith('http')&&u.origin!==origin){blocked.push(u.origin);return r.abort()}
    return r.continue()
  })
  try{
    for(const path of ['/schools','/app/institutional/partnership']){
      const pg=await ctx.newPage()
      const r=await pg.goto(origin+path)
      await pg.getByText('This page could not be found.',{exact:true}).first().waitFor({state:'visible',timeout:20000})
      const visible=await pg.locator('body').innerText()
      assert.doesNotMatch(visible,/Exam revision for Nigerian secondary schools|Staff demonstration request|Refresh private queue/i,'QA: visible enabled preview content '+path)
      assert.equal(await pg.locator('#schools-heading,#demonstration,form[aria-label="Staff demonstration request"]').count(),0)
      statuses.push(r.status())
      await pg.close()
    }
  }finally{await ctx.close()}
  assert.deepEqual(blocked,[])
  assert.equal(called.length,before,'QA: closed gate attempted backend traffic')
  console.log('P1 GATE PASS '+label+' | API '+statuses.slice(0,3).join('/')+'; browser '+statuses.slice(3).join('/')+' rendered not-found and no gated UI; no backend calls.')
 }
 assert.equal(called.length,0)
 const result='Four independent loopback closed-gate cases. Three APIs 404 each; both pages render not-found, no preview content or private queue, zero calls to backend spy. Streaming metadata is not displayed page content.'
 console.log('P1 PASS S01 | '+result)
 if(process.env.GITHUB_STEP_SUMMARY)appendFileSync(process.env.GITHUB_STEP_SUMMARY,'## P1 S01 focused diagnosis\n\n'+result+'\n')
}finally{await browser?.close();await stop();await new Promise(r=>spy.close(r))}
