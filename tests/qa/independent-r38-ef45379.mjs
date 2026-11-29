import assert from 'node:assert/strict';
import {randomUUID,randomBytes,createHash} from 'node:crypto';
import {execFileSync,spawn} from 'node:child_process';
import {existsSync,readdirSync,readFileSync} from 'node:fs';
import {setTimeout as pause} from 'node:timers/promises';
import pg from 'pg';
import {createClient} from '@supabase/supabase-js';
import {chromium} from '@playwright/test';
const SHA='ef4537931a10d6b4c1933b6f032b618416f33d5c';
assert.equal(process.env.QA_APP_SHA,SHA);
assert.ok(readdirSync('.').filter(x=>/^\.env(?:\.|$)/.test(x)).every(x=>x==='.env.example'));
assert.ok(!existsSync('supabase/.temp/project-ref'));
const cfg=JSON.parse(execFileSync('npx',['--yes','supabase@3.4.0','status','-o','json'],{encoding:'utf8',stdio:['ignore','pipe','pipe']}));
assert.equal(cfg.API_URL,'http://127.0.0.1:59321');
const address=new URL(cfg.DB_URL);
assert.deepEqual([address.hostname,address.port,address.pathname],['127.0.0.1','59322','/postgres']);
const filter={auth:{persistSession:false,autoRefreshToken:false}};
const admin=createClient(cfg.API_URL,cfg.SERVICE_ROLE_KEY,filter);
const db=new pg.Pool({connectionString:cfg.DB_URL});
const HOME='http://127.0.0.1:4334', path='/app/upgrade', acct='Current plan and allowances';
const actors=new Map(), results=[];
let app,browser,blocked=0;
const expected=[['Basic','Free',null,20,1,'week'],['Pro Weekly','₦800',7,200,3,'day'],['Pro Monthly','₦2,500',30,200,3,'day'],['Pro Term','₦4,000',90,200,3,'day'],['Pro Annual','₦15,000',365,200,3,'day']];
const safe = value=>String(value).replace(/(AL-[0-9A-Z-]+|eyJ[-_.A-Za-z0-9]+|[\da-f]{8}-[\da-f-]{27,})/gi,'[synthetic-redacted]').replace(/\s+/g,' ').slice(0,500);
const clean=reply=>{assert.ok(!reply.error,'local Auth call succeeds');return reply.data;};
async function verify(label,fn){
  const t=performance.now();
  try {const evidence = await fn();results.push([label,true]);console.log('P2UI PASS '+label+' '+JSON.stringify({ms:Math.round(performance.now()-t),evidence}));}
  catch(e){results.push([label,false]);console.log('P2UI FAIL '+label+' '+JSON.stringify({ms:Math.round(performance.now()-t),reason:safe(e.message)}));}
}
const visible=(p,tx)=>p.getByText(tx,{exact:true}).waitFor({state:'visible',timeout:12000});
const heading=(p,h)=>p.getByRole('heading',{name:h,exact:true}).waitFor({state:'visible'});
async function bootstrap(){
  for(const [key,id] of [['basic',null],['weekly','weekly'],['monthly','monthly'],['term','term'],['annual','annual'],['legacy',null],['code',null],['other',null]]) {
    const email='independent-ui-'+key+'@example.invalid', password=randomUUID()+'!T8';
    const {user}=clean(await admin.auth.admin.createUser({email,password,email_confirm:true}));
    const p={role:'student',displayName:'Independent synthetic fixture',onboardingCompleted:true,learningMode:'exam',examType:'WAEC',classLevel:'SS 3',subjects:['Economics'],subscription:key==='legacy'?'lifetime':'free',proExpiresAt:null};
    await db.query('update public.users set data=data||$2::jsonb where id=$1',[user.id,p]);
    await db.query('insert into retail_private.accounts(user_id,enabled) values($1,true)',[user.id]);
    if(id)await db.query("insert into retail_private.core_grants(user_id,plan_id,starts_at,expires_at,source) values($1,$2,now()-interval '1 hour',now()+interval '4 days','synthetic_preview')",[user.id,id]);
    const c=createClient(cfg.API_URL,cfg.ANON_KEY,filter);
    const {session}=clean(await c.auth.signInWithPassword({email,password}));
    actors.set(key,{uid:user.id,c,session});
  }
  await db.query('update retail_private.controls set enabled=true');
  for(let i=0;i<12;i++){
    await db.query('insert into public.practice_questions(id,data) values($1,$2)', ['independent-ui-q'+i,{exam:'WAEC',subject:'Accounting',year:2026,question:'Independent practice prompt '+i+': what is two plus two?',options:{A:'4',B:'5',C:'6',D:'7'},correctAnswer:'A',explanation:'Independent synthetic explanation: 2 + 2 = 4.',publicationStatus:'approved',source:'Disposable synthetic exercise'}]);
  }
  await db.query('insert into public.practice_questions(id,data) values($1,$2)', ['independent-ui-unapproved',{exam:'WAEC',subject:'Chemistry',year:2026,question:'Unapproved synthetic item',options:{A:'one',B:'two',C:'three',D:'four'},correctAnswer:'A',publicationStatus:'draft'}]);
  for(const [id,label,state] of [['independent-ui-sample','Independent UI sample lesson','approved'],['independent-ui-full','Independent UI full lesson','approved'],['independent-ui-draft','Independent UI unreleased lesson','draft']]){
    await db.query('insert into public.lessons(id,data) values($1,$2)',[id,{subject:'Accounting',classLevel:'SS 3',topicTitle:label,content:'Independent synthetic explanation.',publicationStatus:state}]);
    if(state==='approved')await db.query('insert into retail_private.lesson_publications(lesson_id,sample) values($1,$2)',[id,id.endsWith('sample')]);
  }
}
async function request(actor,url,body){ const payload = await fetch(HOME+url,{method:body===undefined?'GET':'POST',headers:{...(actor?{Authorization:'Bearer '+actors.get(actor).session.access_token}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})}); return {status:payload.status,body:await payload.json(),headers:payload.headers}; }
const active = async(actor)=>request(actor,'/api/retail-learning',{requestId:randomUUID(),exam:'WAEC',subjects:['Accounting'],mode:'revision'});
const cookie = (session)=>'base64-'+Buffer.from(JSON.stringify(session)).toString('base64url');
async function state(c,session){if(!session){await c.clearCookies({name:'sb-127-auth-token'});return;} await c.addCookies([{name:'sb-127-auth-token',value:cookie(session),domain:'127.0.0.1',path:'/'}]);}
async function browserState(actor=null,width=360,theme='light'){
  const c=await browser.newContext({viewport:{width,height:900},colorScheme:theme,reducedMotion:'reduce',timezoneId:'Pacific/Honolulu',serviceWorkers:'block'});
  await c.addInitScript((t)=>localStorage.setItem('aerolearn-theme',t),theme);
  if(actor)await state(c,actors.get(actor).session);
  await c.route('**/*',r=>{const u=new URL(r.request().url());if([HOME,cfg.API_URL].includes(u.origin)||u.protocol==='data:'||u.protocol==='blob:')return r.continue();blocked++;return r.abort();});
  const p=await c.newPage();p.setDefaultTimeout(12000);p.setDefaultNavigationTimeout(45000);return {c,p};
}
async function use(actor,width,theme,fn){const {c,p}=await browserState(actor,width,theme);try{return await fn(p,c);}finally{await c.close();}}
const box=p=>p.getByRole('region',{name:acct,exact:true});
const cards=p=>p.getByRole('region',{name:'Personal pricing options',exact:true}).getByRole('article');
const table=p=>p.getByRole('region',{name:'Detailed plan comparison',exact:true});
const open=async(p,pathname)=>{const resp=await p.goto(HOME+pathname,{waitUntil:'domcontentloaded'});assert.equal(resp?.status(),200,'HTML responds 200');};
const noDocumentOverflow=async(p)=>assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'no document horizontal overflow');
const dismiss=async(p)=>{const b=p.getByRole('button',{name:'Dismiss streak message',exact:true});if(await b.isVisible())await b.click();};
async function checkCards(p) {
  await cards(p).last().waitFor({state:'visible'});
  const found=await cards(p).evaluateAll(nodes=>nodes.map(n=>({
    name:n.querySelector('h2')?.textContent?.trim(),
    text:n.textContent,
    perks:[...n.querySelectorAll('li')].map(x=>x.textContent.trim())
  })));
  assert.equal(found.length,5);
  const actual=[];
  for(let i=0;i<expected.length;i++){const [name,price,d,q,m,w]=expected[i],f=found[i];assert.equal(f.name,name);assert.ok(f.text.includes(price));assert.ok(f.text.includes(d===null?'Forever · no payment needed':d+' days · one payment'));assert.ok(f.perks.includes(q+' new bank questions / WAT day'));assert.ok(f.perks.includes(m+' full mock'+(m>1?'s':'')+' / WAT '+w));actual.push([name,price,d,q,m,w]);}
  assert.ok(found[3].text.includes('Recommended'),'Term specifically recommended');
  for(const f of found.slice(2))assert.deepEqual(f.perks,found[1].perks,'paid core benefits identical');
  return actual;
}
async function focusScroll(p,locator){
  await locator.focus();
  assert.ok(await locator.evaluate(el=>el===document.activeElement&&el.matches(':focus-visible')),'keyboard focus visible');
  assert.ok(await locator.evaluate(el=>el.scrollWidth>el.clientWidth),'intentionally scrollable region');
  await locator.evaluate(el=>el.scrollLeft=0);
  for(let i=0;i<7;i++)await p.keyboard.press('ArrowRight');
  for(let n=0;n<40;n++){if(await locator.evaluate(el=>el.scrollLeft>0))return;await pause(70);}throw Error('keyboard did not scroll region horizontally');
}
async function selectPreview(p,plan){
  const button=p.getByRole('button',{name:'Preview '+plan,exact:true});
  await button.waitFor();
  // HTML can be visible before the Next client attaches React's click handler.
  // Re-click a same-value preview selection only while it is still unselected.
  for(let n=0;n<8 && (await button.getAttribute('aria-pressed'))!=='true';n++){
    await button.click(); await pause(175);
  }
  assert.equal(await button.getAttribute('aria-pressed'),'true','client button selected');
  const notices=p.getByRole('status').filter({hasText:'Checkout is not available in this preview'});
  await notices.waitFor();assert.ok((await notices.innerText()).includes(plan+' selected.'));
}
const rowCount=async()=>Number((await db.query("select count(*) n from storage.objects where bucket_id='receipts'")).rows[0].n);
async function authEvent(p,event,session){
  await p.evaluate(({event,session})=>{const ch=new BroadcastChannel('sb-127-auth-token');ch.postMessage({event,session});setTimeout(()=>ch.close(),500);},{event,session});
}
function snap(p){return p.locator('main').textContent().catch(()=>null);}
try{
  await bootstrap();
  app=spawn(process.execPath,['node_modules/next/dist/bin/next','dev','--hostname','127.0.0.1','--port','4334'],{env:{PATH:process.env.PATH,HOME:process.env.HOME,NEXT_TELEMETRY_DISABLED:'1',NEXT_PUBLIC_SUPABASE_URL:cfg.API_URL,NEXT_PUBLIC_SUPABASE_ANON_KEY:cfg.ANON_KEY,SUPABASE_SERVICE_ROLE_KEY:cfg.SERVICE_ROLE_KEY,NEXT_PUBLIC_SITE_URL:HOME,RETAIL_ENTITLEMENTS_PREVIEW_ENABLED:'true',RETAIL_PREVIEW_MODE:'synthetic',AI_COST_CONTROLS_ENABLED:'false',INSTITUTIONAL_AI_ENABLED:'false',AI_EXTERNAL_EXECUTION_ENABLED:'false'},stdio:'ignore'});
  let ready=false;
  for(let n=0;n<90;n++){if(app.exitCode!==null)break;try{if((await fetch(HOME+'/pricing',{signal:AbortSignal.timeout(2500)})).status===200){ready=true;break;}}catch{}await pause(250);}
  assert.ok(ready,'isolated app readiness');
  browser=await chromium.launch();
  await verify('R26 authorized completed result and truthful subject denominator',async()=>{
    const first=await active('monthly');
    assert.equal(first.status,200);assert.equal(first.body.questions.length,8);
    const answers=Object.fromEntries(first.body.questions.map((q,i)=>[q.id,i<5?'A':'B']));
    const complete=await request('monthly','/api/mock-exams',{action:'submit',attemptId:first.body.id,answers});
    assert.equal(complete.status,200);assert.equal(complete.body.result.score,5);
    const replay=await request('monthly','/api/mock-exams',{action:'submit',attemptId:first.body.id,answers});assert.equal(replay.status,200);
    const unfinished=await active('monthly');assert.equal(unfinished.status,200);
    await use('monthly',360,'light',async p=>{
      await open(p,'/app/pathways');
      const insight=p.getByText('5 / 8 correct across 1 completed single-subject activities.',{exact:false});
      await insight.waitFor();assert.equal(await insight.count(),1);
      await p.getByRole('link',{name:'Review saved result',exact:true}).click();
      await p.getByText(/Worked explanation:\s*Independent synthetic explanation: 2 \+ 2 = 4\./).first().waitFor();
      await p.reload({waitUntil:'domcontentloaded'});
      await p.getByText(/Worked explanation:\s*Independent synthetic explanation: 2 \+ 2 = 4\./).first().waitFor();
    });
    return {expected:[5,8,1],observed:[5,8,1],duplicateSubmit:200,unfinishedExcluded:true,workedReviewSurvivesReload:true};
  });
  await verify('A25 supplemental authorized no-explanation fallback',async()=>{
    await db.query('insert into public.practice_questions(id,data) values($1,$2)',['independent-ui-no-explanation',{exam:'NECO',subject:'Accounting',year:2026,question:'Independent no-explanation arithmetic item',options:{A:'4',B:'5',C:'6',D:'7'},correctAnswer:'A',publicationStatus:'approved',source:'Disposable exercise with no explanation'}]);
    const before=await request('weekly','/api/retail-learning',{requestId:randomUUID(),exam:'NECO',subjects:['Accounting'],mode:'revision'});
    assert.equal(before.status,200);assert.equal(before.body.questions.length,1);
    assert.ok(!('correctAnswer' in before.body.questions[0])&&!('explanation' in before.body.questions[0]));
    const complete=await request('weekly','/api/mock-exams',{action:'submit',attemptId:before.body.id,answers:{[before.body.questions[0].id]:'A'}});
    assert.equal(complete.status,200);assert.equal(complete.body.result.score,1);
    await use('weekly',360,'light',async p=>{
      await open(p,'/app/mock-exams?resume='+before.body.id);
      await p.getByText(/A worked explanation is not available for this imported question/).waitFor();
      assert.equal(await p.getByText('1 of 1 correct',{exact:true}).count(),1);
    });
    return {preSubmitAnswersRedacted:true,authorizedScore:'1/1',truthfulNoExplanationFallback:true};
  });
  await verify('R38 UI/account revocation active and uncached',()=>use('other',360,'light',async p=>{
    await open(p,path);await heading(box(p),'Basic');const compare=await request('other','/api/retail-learning?summary=true');
    assert.match(compare.headers.get('cache-control'),/no-store/);
    await db.query('update retail_private.accounts set enabled=false where user_id=$1',[actors.get('other').uid]);
    try{
      await p.reload({waitUntil:'domcontentloaded'});await p.getByRole('alert').filter({hasText:'not enrolled in the synthetic retail preview'}).waitFor();
      assert.equal(await box(p).count(),0);const result=await active('other');assert.equal(result.status,403);
      return {readAfterRevoke:'not enrolled',newStart:403,cache:'no-store'};
    }finally{await db.query('update retail_private.accounts set enabled=true where user_id=$1',[actors.get('other').uid]);}
  }));
  await verify('A30 same identity token event preserves active practice',()=>use('basic',360,'light',async(p,c)=>{
    await open(p,'/app/practice');await heading(p,'Timed mocks and short revision');await dismiss(p);
    await p.getByLabel('Exam type',{exact:true}).selectOption('WAEC');
    await p.getByRole('button',{name:/Accounting.*available/}).click();await p.getByRole('button',{name:'Start exam',exact:true}).click();
    const question=p.getByText(/^Independent practice prompt \d+: what is two plus two\?$/).first();
    await question.waitFor();const before=await question.textContent();
    await authEvent(p,'TOKEN_REFRESHED',actors.get('basic').session);await pause(400);
    assert.equal(await question.textContent(),before);assert.equal(await p.getByRole('button',{name:'Start exam',exact:true}).count(),0);
    return {sameActiveQuestion:true,providerRequests:0,event:'same-identity event with synthetic real session'};
  }));

  await verify('R38 direct mock ordinary same-account refresh and learner selection',()=>use('annual',1280,'light',async(p,c)=>{
    await open(p,'/app/mock-exams'); await heading(p,'Timed mocks and short revision'); await dismiss(p);
    await p.getByLabel('Activity length',{exact:true}).selectOption('revision');
    await p.getByLabel('Exam type',{exact:true}).selectOption('WAEC');
    await p.getByRole('button',{name:/Accounting.*available/}).click();
    await p.getByRole('button',{name:'Start exam',exact:true}).click();
    const q=p.getByText(/^Independent practice prompt \d+: what is two plus two\?$/).first();
    await q.waitFor(); const before=await q.textContent();
    await authEvent(p,'TOKEN_REFRESHED',actors.get('annual').session);
    await pause(400);
    assert.equal(await q.textContent(),before);
    assert.equal(await p.getByRole('button',{name:'Start exam',exact:true}).count(),0);
    return {directMock:true,desktop1280:true,ownActiveQuestionRetained:true};
  }));
  await verify('R38 independent source invariants for direct mock ownership',async()=>{
    const text=readFileSync('components/retail/mock-learning.tsx','utf8');
    const owner=text.slice(text.indexOf('export default function MockExamsPage'),text.indexOf('function MockExamSession'));
    const exam=text.slice(text.indexOf('function MockExamSession'));
    assert.match(owner,/previous\?\.controller\.abort\(\)/);
    assert.match(owner,/identityRef\.current\s*===\s*identity/);
    assert.match(owner,/flushSync\(\(\)\s*=>\s*setOwner/);
    assert.match(owner,/<MockExamSession key=\{owner\.identity\.uid\}/);
    assert.match(exam,/data\.session\?\.user\.id\s*!==\s*identity\.uid/);
    assert.match(exam,/signal:\s*identity\.controller\.signal/);
    assert.match(exam,/cache:\s*["']no-store["']/);
    const i=exam.indexOf('const result = await response.json()');
    assert.ok(i>=0 && exam.slice(i,i+350).includes('!identity.current()'));
    return {ownerKey:true,previousOwnerCancelled:true,lateResultGuard:true,currentSessionBound:true,cache:'no-store',scope:'read-only source review'};
  });
  await verify('L01 legitimate signed-in receipt ownership and live ACLs',async()=>{
    const when={__ts:{s:Math.floor(Date.now()/1000),n:0}};
    const keys=[randomUUID(),randomUUID()];
    for(let i=0;i<2;i++){
      const a=actors.get(i?'weekly':'basic');
      clean(await a.c.from('verification_requests').insert({id:keys[i],data:{userId:a.uid,status:'pending',planId:'monthly',amount:2500,receiptUrl:'synthetic://isolated-receipt',createdAt:when}}));
    }
    for(let i=0;i<2;i++){
      const a=actors.get(i?'weekly':'basic');
      const records=clean(await a.c.from('verification_requests').select('id,data'));
      assert.deepEqual(records.map(r=>r.id),[keys[i]]);
      const trial=await request(i?'weekly':'basic','/api/subscription/trust-pass',{requestId:keys[i]});
      assert.equal(trial.status,200);assert.deepEqual(trial.body,{granted:false,reason:'preview-enrolled'});
      const after=clean(await a.c.from('verification_requests').select('id,data'));
      assert.deepEqual(after,records);
    }
    const acl=(await db.query("select count(*)::int n,bool_and(not has_function_privilege('authenticated',p.oid,'EXECUTE') and not has_function_privilege('anon',p.oid,'EXECUTE')) closed from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('request_trust_pass','retail_preview_enrolled')")).rows[0];
    assert.deepEqual(acl,{n:2,closed:true});
    return {isolatedOrdinaryOwnLists:2,noStateMutation:true,serviceOnlyFunctions:2};
  });
  console.log('P2UI LOCAL_ONLY browser non-loopback request attempts dropped='+blocked);
  console.log('P2UI RESULT '+JSON.stringify({sha:SHA,checks:results.length,passes:results.filter(x=>x[1]).length,failures:results.filter(x=>!x[1]).map(x=>x[0])}));
  if(results.some(x=>!x[1]))process.exitCode=1;
}finally{
  await browser?.close(); app?.kill('SIGTERM'); await db.query('update retail_private.controls set enabled=false').catch(()=>{});await db.end();
}
