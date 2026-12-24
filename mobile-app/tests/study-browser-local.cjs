// Optional: real integrated app served from a LOCAL synthetic Auth/PostgREST stack.
// Env STUDY_APP_URL, STUDY_EMAIL, STUDY_PASSWORD. This runner refuses public hosts
// and blocks every non-local browser request. Supply a completed synthetic profile.
const {chromium}=require('/opt/codex/runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const assert=require('node:assert/strict');
const origin=process.env.STUDY_APP_URL||'';
if(!/^http:\/\/127\.0\.0\.1:\d+\/?$/.test(origin)||!process.env.STUDY_EMAIL?.endsWith('.invalid')||!process.env.STUDY_PASSWORD)throw Error('Local synthetic app and credentials required');
(async()=>{
 const browser=await chromium.launch({executablePath:'/tmp/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});try{
  const p=await browser.newPage({viewport:{width:390,height:844}});const errors=[],external=[];
  p.on('pageerror',e=>errors.push(String(e)));await p.route('**/*',route=>{const u=new URL(route.request().url());if(u.protocol==='data:'||u.hostname==='127.0.0.1')return route.continue();external.push(u.origin);return route.abort();});
  p.setDefaultTimeout(12000);
  const button=(name)=>p.getByRole('button',{name,exact:true});
  await p.goto(origin);await button('Sign in').click();await p.getByLabel('Email address',{exact:true}).fill(process.env.STUDY_EMAIL);await p.getByLabel('Password',{exact:true}).fill(process.env.STUDY_PASSWORD);await button('Sign in').click();
  await button('Account & study tools').waitFor();
  await button('Timetable').first().click();await p.getByText('Study timetable',{exact:true}).waitFor();await button('Add study session').click();
  await button('Sun').click();await p.getByLabel('Start time (WAT)',{exact:true}).fill('00:15');await button('25 min').click();await button('Save session').click();
  await p.getByText('Study timetable',{exact:true}).waitFor();await p.getByRole('button',{name:/Edit .* at 00:15/}).waitFor();
  await button('Open account and settings').click();await button('Timetable').click();await button('Sunday').click();await p.getByRole('button',{name:/Edit .* at 00:15/}).click();
  await button('Remove session').click();await button('Remove session').click();await p.getByText('Study timetable',{exact:true}).waitFor();
  await p.waitForTimeout(300);assert.equal(await p.getByRole('button',{name:/Edit .* at 00:15/}).count(),0);
  await button('Calendar sync').click();await p.getByText('Subscription status',{exact:true}).waitFor();
  await p.getByRole('tab',{name:'Home',exact:true}).click();await button('Progress').click();await p.getByText('ALL-TIME ACCOUNT TOTALS',{exact:true}).waitFor();await p.getByText('Practice activity',{exact:true}).waitFor();await button('Focus areas').click();await p.getByText(/These are subject-level insights/).waitFor();
  await button('Open account and settings').click();assert.equal(await button('Notes').count(),0);assert.equal(await button('Leaderboard').count(),0);await button('Community').click();await p.getByText('YOUR XP',{exact:true}).waitFor();await p.getByText('Your friends',{exact:true}).waitFor();await button('Open community').waitFor();
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),390);
  console.log('PASS: synthetic account sign-in, add persisted timetable session, re-open, remove, calendar status, progress, focus areas and community; no non-local traffic.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1});
