/* Local synthetic GoTrue/PostgREST/Next API contract fixture. This tests the
 * exported React Native web entry point, not production credentials or real mail.
 * Use a web build compiled with the URI/hash below; run Node 24 with Playwright.
 */
const {test}=require('node:test');const assert=require('node:assert/strict');
const http=require('node:http');const fs=require('node:fs');const path=require('node:path');
const {chromium}=require('/opt/codex/runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const ORIGIN='http://127.0.0.1:8892';const DIST='/tmp/al-connected-auth-browser';
const uid='00000000-0000-4000-8000-000000000777';const email='fixture@example.com';const now=Math.floor(Date.now()/1000);
const jwt=[{alg:'HS256',typ:'JWT'},{sub:uid,email,role:'authenticated',aud:'authenticated',exp:now+3600,iat:now}].map(o=>Buffer.from(JSON.stringify(o)).toString('base64url')).join('.')+'.Zml4dHVyZQ';
let registered=false,verified=false,setupPayload=null,resetCalls=0,resendCalls=0;
let profile={uid,email,displayName:'Fixture',role:'student',subscription:'free',xp:17,coins:3,completedLessons:['old-lesson']};let version=1;
const user=()=>({id:uid,aud:'authenticated',role:'authenticated',email,confirmed_at:verified?new Date().toISOString():null,email_confirmed_at:verified?new Date().toISOString():null,app_metadata:{provider:'email',providers:['email']},user_metadata:{full_name:'Fixture'},created_at:new Date().toISOString(),updated_at:new Date().toISOString()});
const json=(res,status,body)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(body));};
const server=http.createServer(async(req,res)=>{
 try{const url=new URL(req.url,ORIGIN);const route=url.pathname;let body=null;if(req.method!=='GET'&&req.method!=='HEAD'){let data='';for await(const c of req)data+=c;body=data?JSON.parse(data):null;}
  if(route==='/api/auth/signup'&&req.method==='POST'){assert.equal(req.headers.authorization,undefined);assert.equal(body.email,email);assert.ok(body.password);setupPayload=body.setup;registered=true;return json(res,200,{confirmationSent:true});}
  if(route==='/api/auth/verify-email'&&req.method==='POST'){resendCalls++;return json(res,200,{success:true,message:'If this address has an unconfirmed account, a new link is on its way.'});}
  if(route==='/api/auth/reset-password'&&req.method==='POST'){resetCalls++;return json(res,200,{success:true});}
  if(route==='/auth/v1/token'){if(!registered||!verified)return json(res,400,{code:'email_not_confirmed',message:'Email not confirmed',error_code:'email_not_confirmed',msg:'Email not confirmed'});return json(res,200,{access_token:jwt,refresh_token:'fixture-refresh-token',expires_in:3600,expires_at:now+3600,token_type:'bearer',user:user()});}
  if(route==='/auth/v1/user'){if(req.headers.authorization!=='Bearer '+jwt)return json(res,401,{msg:'unauthorized'});return json(res,200,user());}
  if(route==='/auth/v1/logout'){return json(res,204,{});}
  if(route.startsWith('/rest/v1/')){
   if(req.headers.authorization!=='Bearer '+jwt)return json(res,401,{code:'42501',message:'Unauthorized'});
   if(route==='/rest/v1/users'){
    assert.equal(url.searchParams.get('id'),'eq.'+uid);
    if(req.method==='PATCH'){assert.equal(url.searchParams.get('version'),'eq.'+version);assert.equal(body.version,version+1);assert.equal(body.data.role,'student');assert.equal(body.data.subscription,'free');assert.equal(body.data.xp,17);assert.deepEqual(body.data.completedLessons,['old-lesson']);profile=body.data;version=body.version;return json(res,200,{id:uid});}
    return json(res,200,[{data:profile,version}]);
   }return json(res,200,[]);
  }
  if(route.startsWith('/api/'))return json(res,404,{error:'Not configured in the auth-only fixture.'});
  const file=path.join(DIST,route==='/'?'index.html':route);if(!file.startsWith(DIST)||!fs.existsSync(file)){res.writeHead(404);return res.end();}
  const ext=path.extname(file);res.writeHead(200,{'Content-Type':({'html':'text/html','.html':'text/html','.js':'application/javascript','.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.ttf':'font/ttf'})[ext]||'application/octet-stream'});fs.createReadStream(file).pipe(res);
 }catch(e){json(res,500,{error:'Fixture assertion failed'});process.stderr.write(String(e.message)+'\n');}
});
test('account signup, verification gate, login, setup CAS and password reset from real UI',async()=>{
 await new Promise(r=>server.listen(8892,'127.0.0.1',r));let browser;
 try{
 browser=await chromium.launch({executablePath:'/tmp/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});const p=await browser.newPage({viewport:{width:360,height:800}});const external=[],errors=[];p.on('request',r=>{if(!r.url().startsWith(ORIGIN+'/')&&!r.url().startsWith('data:'))external.push(r.url());});p.on('pageerror',e=>errors.push(String(e)));
 const btn=(name)=>p.getByRole('button',{name,exact:true});
 await p.goto(ORIGIN);await btn('Create an account').click();await p.getByLabel('First name',{exact:true}).fill('Fixture');await p.getByLabel('Email address',{exact:true}).fill(email);await p.getByLabel('Password',{exact:true}).fill('Fixture1!');
 await btn('Continue to study setup').click();await p.getByRole('checkbox',{name:'Exam preparation only',exact:true}).click();await btn('Continue').click();await btn('Continue to subjects').click();
 for(const subject of ['Mathematics','Physics','Chemistry']){await p.getByLabel('Find a JAMB subject').fill(subject);await p.getByRole('checkbox',{name:subject,exact:true}).click();}
 await btn('Review setup').click();assert.equal(registered,false);await btn('Create account and verify email').click();await p.getByText('Verify your email',{exact:true}).waitFor();
 assert.equal(registered,true);assert.deepEqual(setupPayload.subjects,['English Language','Mathematics','Physics','Chemistry']);assert.deepEqual(setupPayload.examBoards,['JAMB']);
 await btn('Resend email').click();await p.getByText('If this address has an unconfirmed account, a new link is on its way.',{exact:true}).waitFor();assert.equal(resendCalls,1);
 await btn('Back to sign in').click();await p.getByLabel('Password',{exact:true}).fill('Fixture1!');await btn('Sign in').click();await p.getByText('Check your inbox and confirm your email first.',{exact:true}).waitFor();assert.equal(profile.onboardingCompleted,undefined);
 verified=true;await btn('Sign in').click();await p.getByText('Your setup is ready',{exact:true}).waitFor();await btn('Open my study space').click();
 await p.getByRole('tab',{name:'Home',exact:true}).waitFor();assert.equal(profile.onboardingCompleted,true);assert.deepEqual(profile.subjectsByBoard.JAMB,['English Language','Mathematics','Physics','Chemistry']);assert.equal(version,2);
 await p.reload();await btn('Sign in').waitFor(); // browser preview intentionally memory-only
 await btn('Sign in').click();await p.getByRole('button',{name:'Forgot password?',exact:true}).click();await p.getByLabel('Email address',{exact:true}).fill(email);await btn('Send reset link').click();await p.getByText('Reset requested',{exact:true}).waitFor();assert.equal(resetCalls,1);
 assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
 }finally{if(browser)await browser.close();await new Promise(r=>server.close(r));}
});
