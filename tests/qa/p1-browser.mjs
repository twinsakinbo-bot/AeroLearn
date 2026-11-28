/** Independent P1 browser oracles; use only on the disposable local preview. */
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {chromium} from '@playwright/test'

const section='/schools', submitPath='/api/schools/demo-requests', queuePath='/api/institutional/demo-requests'
const queuePage='/app/institutional/partnership'
const formName='Staff demonstration request'
const submitName='Request a staff demonstration'
const exact=(p,name,role='button')=>p.getByRole(role,{name,exact:true})
const text=(p,match)=>p.getByText(match).first()
const bounded=(wait,when)=>new Promise((resolve,reject)=>{
  const t=setTimeout(()=>reject(new Error('Timed out waiting for '+when)),20000)
  wait.then(v=>{clearTimeout(t);resolve(v)},e=>{clearTimeout(t);reject(e)})
})
const wallTime=()=>new Date(Date.now()+4*86400000).toISOString().slice(0,10)+'T10:00'
const parseColors=(a)=>a.match(/[\d.]+/g)?.map(Number)||[]
const luminance=(rgb)=>rgb.slice(0,3).map(y=>y/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((n,x,i)=>n+x*[.2126,.7152,.0722][i],0)
const contrast=(fg,bg)=>{const a=luminance(parseColors(fg)),b=luminance(parseColors(bg));return (Math.max(a,b)+.05)/(Math.min(a,b)+.05)}
const loopback=(u)=>['localhost','127.0.0.1','[::1]'].includes(new URL(u).hostname)
export async function browserChecks({baseUrl,base,supabaseUrl='http://127.0.0.1:59321',operator,pool,revokeOperator,check}) {
  baseUrl ??= base
  assert.ok(loopback(baseUrl)&&loopback(supabaseUrl),'browser QA accepts loopback only')
  const browser=await chromium.launch()
  const allow=new Set([new URL(baseUrl).origin,new URL(supabaseUrl).origin])
  const external=[],sideEffects=[],errors=[],submitRecords=[]
  const fixture=randomUUID().slice(0,8)
  const syntheticSchool='Harbor Preview QA '+fixture
  const addresses=['principal','administrator'].map(a=>a+'@harbor-'+fixture+'.example.invalid')
  const privateName='Synthetic Pagination '+fixture
  const privateIds=Array.from({length:26},()=>randomUUID())
  let first, second, op, captured, previousToken
  async function newPage(opts={}) {
    const context=await browser.newContext({viewport:{width:360,height:900},serviceWorkers:'block',...opts})
    await context.route('**/*',async route=>{
      const req=route.request(), u=new URL(req.url())
      if(u.protocol.startsWith('http')&&!allow.has(u.origin)){external.push(u.origin);return route.abort()}
      if(/\/(?:contact|email-drip|send-email|calendar|bookings?|ai-chat|ai-quiz|ai-tutor|ai-flashcards|ai-essay-grader|automation|webhooks?)(?:\/|$)/i.test(u.pathname))sideEffects.push(u.pathname)
      if(u.pathname===submitPath&&req.method()==='POST')submitRecords.push({url:req.url(),body:req.postDataJSON()})
      return route.continue()
    })
    const page=await context.newPage();page.setDefaultTimeout(30000)
    page.on('pageerror',e=>errors.push(e.message))
    return {context,page}
  }
  async function publicPage(p){
    const r=await p.goto(baseUrl+section)
    assert.equal(r.status(),200)
    await p.getByRole('form',{name:formName}).waitFor()
    await p.evaluate(()=>document.fonts.ready)
    return r
  }
  async function fill(p,address,time=''){
    await p.locator('#school').fill(syntheticSchool)
    await p.locator('#role').selectOption('principal')
    await p.locator('#email').fill(address)
    if(time)await p.locator('#preferred_time').fill(time)
    await p.getByRole('checkbox').check()
  }
  const queueApi=(token,method='GET',content)=>fetch(baseUrl+queuePath,{
    method,headers:{Authorization:'Bearer '+token,...(content?{'Content-Type':'application/json'}:{})},
    ...(content?{body:JSON.stringify(content)}:{})
  })
  async function signIn(p){
    if(operator.session){
      await p.context().addCookies([{name:'sb-127-auth-token',value:'base64-'+Buffer.from(JSON.stringify(operator.session)).toString('base64url'),domain:new URL(baseUrl).hostname,path:'/'}])
    }else{
      await p.goto(baseUrl+'/auth/login')
      await p.locator('input[type=email]').fill(operator.email)
      await p.locator('input[type=password]').fill(operator.password)
      await exact(p,'Sign in').click()
      await p.waitForURL(u=>u.pathname.startsWith('/app'),{timeout:30000})
    }
    await p.goto(baseUrl+queuePage)
    await exact(p,'Refresh private queue').waitFor()
    const d=p.getByRole('button',{name:'Dismiss streak message',exact:true})
    if(await d.count())await d.click()
  }
  try{
    first=await newPage({timezoneId:'Pacific/Honolulu'})
    const p=first.page
    await check('S02',async()=>{
      await publicPage(p)
      assert.equal(await p.getByRole('heading',{level:1}).count(),1)
      assert.match(await p.getByRole('heading',{level:1}).innerText(),/^Exam revision for Nigerian secondary schools\s*\.$/)
      assert.equal(await exact(p,'AeroLearn home','link').getAttribute('href'),'/')
      await exact(p,submitName,'link').click()
      assert.equal(new URL(p.url()).hash,'#demonstration')
      assert.equal(new URL(p.url()).pathname,section)
      assert.equal(await p.getByRole('form',{name:formName}).count(),1)
      return 'Exact school heading and brand landmark; CTA reached anonymous form on the same page.'
    })
    await check('S03',async()=>{
      for(const width of [360,1280]){
        await p.setViewportSize({width,height:850})
        await publicPage(p)
        const size=await p.locator('form').evaluate(f=>{
          const rect=f.getBoundingClientRect()
          const controls=[...f.querySelectorAll('input:not([tabindex="-1"]),select,button')].map(x=>x.getBoundingClientRect())
          return {width:innerWidth,doc:document.documentElement.scrollWidth,
            controls:controls.every(x=>x.width>0&&x.height>0&&x.left>=rect.left-1&&x.right<=rect.right+1)}
        })
        assert.ok(size.doc<=size.width&&size.controls,JSON.stringify(size))
        await text(p,/Illustrative workflow.*No learner data/).waitFor()
      }
      await p.setViewportSize({width:360,height:900})
      return '360px and 1280px: document and form controls fit; illustrative examples labeled.'
    })
    await check('S04',async()=>{
      await publicPage(p)
      await p.keyboard.press('Tab')
      const focused=await p.evaluate(()=>({s:document.activeElement?.textContent?.trim(),outline:getComputedStyle(document.activeElement).outlineStyle}))
      assert.match(focused.s||'',/Skip to content/i)
      await p.keyboard.press('Enter')
      assert.equal(new URL(p.url()).hash,'#main')
      const faq=p.locator('#questions summary').first()
      await faq.focus()
      assert.ok(await faq.evaluate(el=>getComputedStyle(el).outlineStyle!=='none'&&parseFloat(getComputedStyle(el).outlineWidth)>0))
      await p.keyboard.press('Space')
      assert.equal(await faq.evaluate(el=>el.parentElement.open),true)
      assert.equal(await p.getByRole('main').count(),1)
      assert.equal(await p.getByRole('heading',{level:1}).count(),1)
      for(const name of ['School name','Your staff role','Institutional email','Preferred time']) await p.getByLabel(name).waitFor()
      await exact(p,submitName).focus()
      await p.keyboard.press('Enter')
      await p.getByRole('alert').filter({hasText:'Check the highlighted fields'}).waitFor()
      assert.equal(await p.evaluate(()=>document.activeElement.id),'school')
      assert.equal(await p.locator('#school').getAttribute('aria-describedby'),'school-error')
      return 'First Tab skip link, native FAQ keyboard toggle and visible focus; labeled controls, error announcement association and invalid-field focus.'
    })
    await check('S05',async()=>{
      for(const colorScheme of ['light','dark']){
        const {page,context}=await newPage({colorScheme,reducedMotion:'reduce'})
        try{
          await publicPage(page)
          // The candidate's theme bootstrap may set its saved theme. Select the actual document theme deterministically.
          await page.evaluate(d=>document.documentElement.classList.toggle('dark',d),colorScheme==='dark')
          const cases=await page.evaluate(()=>{
            const bg=e=>{for(let n=e;n;n=n.parentElement){const c=getComputedStyle(n).backgroundColor;if(c!=='transparent'&&!/^rgba\(.+, 0\)$/.test(c))return c}return 'rgb(255,255,255)'}
            return ['#schools-heading','.schools-hero-cta','#demo-preview','label[for=email]'].map(s=>{
              const n=document.querySelector(s);return {s,fg:getComputedStyle(n).color,bg:bg(n),transition:getComputedStyle(n).transitionDuration,display:getComputedStyle(n).display}
            })
          })
          for(const v of cases){
            assert.ok(contrast(v.fg,v.bg)>=4.5,'contrast '+colorScheme+' '+JSON.stringify(v))
            assert.equal(v.transition,'0s')
            assert.notEqual(v.display,'none')
          }
        }finally{await context.close()}
      }
      return 'Computed contrast meets 4.5:1 for heading, main CTA, email label and preview notice in both themes; reduced motion keeps content.'
    })
    const allCopy=async()=>{
      await publicPage(p)
      for(const summary of await p.locator('#questions summary').all())await summary.click()
      return await p.locator('.schools-page').innerText()
    }
    await check('S06',async()=>{
      const t=await allCopy()
      for(const re of [/operator assigns the material/i,/assigned cohorts/i,/learner submits and reviews the working/i,/school-specific seat pools/i,/worked explanations/i])assert.match(t,re)
      assert.doesNotMatch(t,/teachers? (?:write|create|publish|author|assign) (?:questions|materials|activities)/i)
      return 'Copy assigns materials to operator, cohort completion to assigned teachers, worked review to learner and seats to school.'
    })
    await check('S07',async()=>{
      const t=await allCopy()
      for(const re of [/payment approval and activation stay manual/i,/renewal requires a new approval/i,/not a certified or shared trusted assessment/i,/topic and available material are checked/i,/unpublished until qualified teacher approval/i])assert.match(t,re)
      return 'Manual licensing and fresh renewal approval, material/teacher review before use, and formative/trusted distinction stated.'
    })
    await check('S08',async()=>{
      const t=await allCopy()
      for(const re of [/not affiliated with WAEC, NECO or JAMB/i,/no guarantees of marks/i,/school AI and external AI execution remain disabled/i,/shared trusted cohort assessments also remain disabled/i,/no approved school price/i])assert.match(t,re)
      assert.doesNotMatch(t,/₦\s*\d|(?:trusted|used|loved) by\b|guaranteed (?:passes|results)|official (?:WAEC|NECO|JAMB) partner|\b\d+%|\bcustomer testimonials\b/i)
      const meta=await p.locator('meta[property^="og:"],meta[name^="twitter:"]').evaluateAll(a=>a.map(x=>x.getAttribute('content')).join(' '))
      assert.doesNotMatch(meta,/₦\s*\d|official .*partner|guaranteed|trusted by/i)
      return 'No unsupported price, guarantee, partnership, testimonial or performance claim in visible copy/metadata; AI/trusted modes expressly off.'
    })
    await check('S09',async()=>{
      const t=await allCopy()
      for(const re of [/proposed 15-minute session/i,/optional, agreed school pilot/i,/school and AeroLearn approval, privacy arrangements and review of the exact learning material/i,/creates no purchase, booking or commitment/i])assert.match(t,re)
      assert.equal(await p.locator('.schools-page a[href^="mailto:"],.schools-page a[href*="checkout"]').count(),0)
      return 'Walkthrough and pilot are proposals conditional on school/AeroLearn, privacy and material approval, with no checkout or booking action.'
    })
    await check('S10',async()=>{
      await publicPage(p)
      const fields=await p.locator('form').evaluate(f=>[...f.querySelectorAll('input,select,textarea')].filter(x=>!x.closest('[hidden]')).map(x=>x.name).sort())
      assert.deepEqual(fields,['adult_staff','email','preferred_time','role','school'])
      assert.deepEqual(await p.locator('#role option:not([disabled])').evaluateAll(a=>a.map(x=>x.value).sort()),['administrator','other_staff','principal','teacher'])
      assert.equal(await p.locator('input[type="file"],textarea').count(),0)
      return 'Only four visible data fields plus adult declaration; allowed roles only, no name/student/form attachment/free-text field.'
    })
    await check('S11',async()=>{
      const t=await allCopy()
      for(const re of [/preview only\. Use synthetic/i,/adult school staff.*no student\s+information/s,/private operator review only/i,/no email, automatic reply, mailing\s+list or account/i,/excluded from review\s+after 30 days/i,/deleted during operator maintenance/i])assert.match(t,re)
      assert.equal(await p.getByRole('checkbox').getAttribute('required'),'')
      return 'Required adult school staff/no student data declaration; synthetic-only and private limited retention notice; no marketing/account/email.'
    })
    await check('S12',async()=>{
      await publicPage(p)
      const n=submitRecords.length
      await fill(p,'fixture@gmail.com')
      await p.locator('#school').fill('<fixture>')
      await p.getByRole('checkbox').uncheck()
      await exact(p,submitName).click()
      for(const id of ['#school','#email','input[name=adult_staff]'])assert.equal(await p.locator(id).getAttribute('aria-invalid'),'true')
      assert.equal(await p.locator('#school').getAttribute('maxlength'),'160')
      assert.equal(await p.locator('#email').getAttribute('maxlength'),'200')
      assert.equal(submitRecords.length,n)
      return 'Browser rejects malformed name, personal mailbox and missing declaration with zero POST; browser schema has explicit length caps. Server-only invalid fields are checked separately.'
    })
    await check('S16',async()=>{
      await publicPage(p)
      await fill(p,addresses[0])
      const fake=route=>route.fulfill({status:201,json:{mode:'dry-run',id:randomUUID()}})
      await p.route('**'+submitPath,fake)
      try{
        await exact(p,submitName).click()
        await p.getByRole('alert').filter({hasText:'We could not confirm the save'}).waitFor()
        assert.equal(await p.locator('#email').inputValue(),addresses[0])
        assert.ok(await exact(p,submitName).isEnabled())
      }finally{await p.unroute('**'+submitPath,fake)}
      return 'Invalid success receipt exposes recoverable alert, keeps entry for retry and does not show a save; server gate checks are separate.'
    })
    const preferred=wallTime()
    await check('S17',async()=>{
      await publicPage(p)
      await fill(p,addresses[0],preferred)
      let release,entered
      const seen=new Promise(r=>entered=r),hold=new Promise(r=>release=r)
      let requests=0
      const handler=async route=>{requests++;entered();await hold;await route.continue()}
      await p.route('**'+submitPath,handler)
      const reply=p.waitForResponse(r=>new URL(r.url()).pathname===submitPath&&r.request().method()==='POST')
      try{
        await exact(p,submitName).focus()
        await p.keyboard.press('Enter')
        await bounded(seen,'browser request interception')
        const f=p.getByRole('form',{name:formName})
        assert.equal(await f.getAttribute('aria-busy'),'true')
        assert.ok(await p.locator('#school').isDisabled())
        assert.ok(await p.getByRole('button',{name:'Saving preview request…'}).isDisabled())
        await p.keyboard.press('Enter');await p.keyboard.press('Space')
        assert.equal(requests,1)
      }finally{release()}
      try{captured=await reply;assert.equal(captured.status(),201);await p.getByRole('status').filter({hasText:'Preview request saved'}).waitFor()}
      finally{await p.unroute('**'+submitPath,handler)}
      return 'One real delayed POST; busy state and disabled controls while in-flight; repeated keyboard input created no duplicate.'
    })
    await check('S18',async()=>{
      const status=p.getByRole('status').filter({hasText:'Preview request saved'})
      await status.waitFor()
      assert.match(await status.innerText(),/private operator queue.*No email has been sent and no demonstration has been booked/s)
      await p.waitForFunction(()=>document.activeElement?.getAttribute('role')==='status')
      assert.equal(new URL(p.url()).pathname,section)
      assert.equal(await p.getByRole('form',{name:formName}).count(),0)
      return 'Real save confirmation explicitly says preview, no email and no booking; status focused for assistive response; no external navigation.'
    })
    await check('S13',async()=>{
      second=await newPage({timezoneId:'Asia/Tokyo'})
      await publicPage(second.page)
      await fill(second.page,addresses[1],preferred)
      await second.page.locator('#preferred_time').fill('2000-01-01T10:00')
      const n=submitRecords.length
      await exact(second.page,submitName).click()
      await text(second.page,/Choose a future time within 90 days/).waitFor()
      assert.equal(submitRecords.length,n)
      await second.page.locator('#preferred_time').fill(preferred)
      const response=second.page.waitForResponse(r=>new URL(r.url()).pathname===submitPath)
      await exact(second.page,submitName).click()
      assert.equal((await response).status(),201)
      const records=(await pool.query('select preferred_time from school_partnership.requests where email=any($1::text[]) order by email',[addresses])).rows
      assert.equal(records.length,2)
      const expected=preferred.slice(0,10)+'T09:00:00.000Z'
      for(const r of records)assert.equal(new Date(r.preferred_time).toISOString(),expected)
      assert.match(await second.page.getByRole('status').filter({hasText:'Preview request saved'}).innerText(),/no demonstration has been booked/i)
      return 'Two real submissions in Honolulu and Tokyo agree: Lagos 10:00 equals UTC 09:00. Past date rejected before POST and no appointment promised.'
    })
    await check('S28',async()=>{
      const r=await fetch(baseUrl+section)
      assert.match(r.headers.get('cache-control')||'',/no-store/i)
      assert.match((await r.text()).match(/<meta name="robots"[^>]+>/)?.[0]||'',/noindex/i)
      assert.match(captured?.headers()['cache-control']||'',/no-store/i)
      const rc=await captured.json()
      assert.doesNotMatch(JSON.stringify(rc),new RegExp(fixture))
      const privateR=await queueApi(operator.token)
      assert.equal(privateR.status,200)
      assert.match(privateR.headers.get('cache-control')||'',/no-store/i)
      for(const {body,url} of submitRecords){assert.equal(new URL(url).search,'');assert.ok(!JSON.stringify(body).includes('student'))}
      const storage=await p.evaluate(()=>JSON.stringify({a:Object.entries(localStorage),b:Object.entries(sessionStorage),u:location.href,c:document.cookie}))
      assert.doesNotMatch(storage,new RegExp(fixture))
      return 'No-store page/receipt/queue and noindex page; contacts absent from public response, query string, browser storage and cookies. DTO/log scope checked separately.'
    })
    op=await newPage()
    await check('S25',async()=>{
      const a=op.page
      await signIn(a)
      const load=exact(a,'Refresh private queue')
      let release,entered,settled,caught
      const seen=new Promise(r=>entered=r),hold=new Promise(r=>release=r),done=new Promise(r=>settled=r)
      const pattern='**'+queuePath+'*'
      const behind=async route=>{
        entered()
        try{await hold;await route.continue()}catch(e){caught=e}
        finally{settled()}
      }
      await a.route(pattern,behind)
      try{
        await load.click()
        await bounded(seen,'browser request interception')
        await a.getByRole('status').filter({hasText:'Loading private requests'}).waitFor()
        release()
        await bounded(done,'browser request resumed')
        if(caught)throw caught
        await text(a,syntheticSchool).waitFor()
      }finally{release();await a.unroute(pattern,behind)}
      await pool.query('insert into school_partnership.requests(id,school,staff_role,email,adult_staff) select id,$2,\'principal\',id::text||\'@page.example.invalid\',true from unnest($1::uuid[]) AS u(id)',[privateIds,privateName])
      await load.click()
      await a.getByRole('heading',{name:privateName}).first().waitFor()
      assert.equal(await a.getByRole('button',{name:'Delete test request',exact:true}).count(),25)
      assert.match(await a.locator('main').innerText(),/25 per page.*WAT/s)
      await exact(a,'Next').click()
      await a.getByRole('heading',{name:syntheticSchool}).first().waitFor()
      const more=await a.getByRole('button',{name:'Delete test request',exact:true}).count()
      assert.ok(more>0&&more<25)
      assert.ok(await exact(a,'Next').isDisabled())
      assert.equal(await a.getByRole('button',{name:/export|send email|book/i}).count(),0)
      await exact(a,'Previous').click()
      await a.getByRole('heading',{name:privateName}).first().waitFor()
      await pool.query('delete from school_partnership.requests where id=any($1::uuid[])',[privateIds])
      const zero=route=>route.fulfill({status:200,json:{requests:[],has_more:false,mode:'dry-run'}})
      await a.route('**'+queuePath+'*',zero)
      try{await load.click();await a.getByRole('status').filter({hasText:'No test requests to review'}).waitFor()}
      finally{await a.unroute('**'+queuePath+'*',zero)}
      const denied=await newPage()
      try{
        await denied.page.goto(baseUrl+queuePage)
        assert.ok(!(await denied.page.locator('body').innerText()).includes(fixture))
      }finally{await denied.context.close()}
      return 'Real authenticated loading/populated/pagination (25 per page, bounded terminal page, WAT); isolated empty state and signed-out view show no contacts. No export, booking or mail controls.'
    })
    await check('S24',async()=>{
      const a=op.page
      const load=exact(a,'Refresh private queue')
      await load.click();await text(a,addresses[0]).waitFor()
      const outage=route=>route.fulfill({status:503,json:{error:'Synthetic operator queue unavailable'}})
      await a.route('**'+queuePath+'*',outage)
      try{
        await load.click()
        await a.getByRole('alert').filter({hasText:'Synthetic operator queue unavailable'}).waitFor()
        assert.equal(await text(a,addresses[0]).count(),0)
      }finally{await a.unroute('**'+queuePath+'*',outage)}
      await load.click();await text(a,addresses[0]).waitFor()
      const r=await queueApi(operator.token)
      assert.equal(r.status,200)
      const row=(await r.json()).requests.find(x=>x.email===addresses[0])
      assert.ok(row?.id)
      const watch=async route=>{previousToken=route.request().headers()['authorization'];await route.continue()}
      await a.route('**'+queuePath+'*',watch)
      try{
        const afterRefresh=a.waitForResponse(r=>new URL(r.url()).pathname===queuePath&&r.request().method()==='GET')
        await load.click()
        assert.equal((await afterRefresh).status(),200)
        await text(a,addresses[0]).waitFor()
        const old=previousToken
        await revokeOperator(false)
        assert.equal((await queueApi(operator.token)).status,403)
        assert.equal((await queueApi(operator.token,'DELETE',{id:row.id})).status,403)
        await load.click()
        await a.getByRole('alert').filter({hasText:'Active owner-controlled operator access is required'}).waitFor()
        assert.ok(old&&previousToken===old,'browser JWT should not change at revocation')
        assert.equal(await text(a,addresses[0]).count(),0)
      }finally{await revokeOperator(true);await a.unroute('**'+queuePath+'*',watch)}
      return 'Real same JWT loses both GET and DELETE immediately; browser removes stale contact on unchanged-JWT denial and on injected queue outage.'
    })
    await check('S29',async()=>{
      assert.deepEqual(external,[],'no attempted off-loopback browser network')
      assert.deepEqual(sideEffects,[],'no attempted communication, calendar or provider route')
      assert.deepEqual(errors,[],'browser runtime errors')
      return 'All tested browser traffic loopback-only, zero outbound attempts to external origins and zero mail/calendar/provider/communication route attempts. Backend egress and source review are separate.'
    })
  }finally{
    await browser.close().catch(()=>{})
    if(pool)await pool.query('delete from school_partnership.requests where id=any($1::uuid[]) or email=any($2::text[])',[privateIds,addresses])
  }
}
