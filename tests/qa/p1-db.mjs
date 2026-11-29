// Independent P1 QA: synthetic contacts and disposable loopback Supabase only.
import assert from 'node:assert/strict';
import {createHash, randomUUID} from 'node:crypto';
import {setTimeout as wait} from 'node:timers/promises';
import {readdirSync, readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
import {createClient} from '@supabase/supabase-js';

const publicRoute='/api/schools/demo-requests', privateRoute='/api/institutional/demo-requests';
const sha=x=>createHash('sha256').update(x).digest('hex');
const kit={auth:{persistSession:false,autoRefreshToken:false}};
const done=(r,s)=>assert.equal(r.status,s,'unexpected HTTP response code');
const good=(r)=>{assert.ifError(r.error);return r.data};
const checkLoop=(raw)=>{
  const u=new URL(raw);
  assert.equal(u.protocol,'http:');
  assert.ok(u.hostname==='127.0.0.1' || u.hostname==='localhost');
  assert.equal(u.pathname,'/');
  assert.equal(u.search,'');
};
export async function dbChecks({origin,pool,supabaseUrl,anonKey,serviceRoleKey,record,check}) {
  record ??=check;
  const results={};
  const execute=async(id,fn)=>{
    await record(id, async()=>{
      const msg=await fn(); results[id]={pass:true,detail:msg}; return msg;
    });
  };
  checkLoop(origin); checkLoop(supabaseUrl);
  const dbHost=pool.options.host ?? (pool.options.connectionString ? new URL(pool.options.connectionString).hostname : undefined);
  assert.match(String(dbHost),/^(127\.0\.0\.1|localhost)$/);
  // Own synthetic actor identities. Never echo keys, tokens, payloads, names or contacts to CI output.
  const service=createClient(supabaseUrl,serviceRoleKey,kit);
  const anon=createClient(supabaseUrl,anonKey,kit);
  const idStem=randomUUID().slice(0,8);
  const actors={};
  const q=(sql,params)=>pool.query(sql,params);
  const val=async(sql,params)=>(await q(sql,params)).rows[0].v;
  const tableNames=['requests','counters','deleted_ids','audit'];
  const count=async(table)=>Number(await val('select count(*) as v from school_partnership.'+table));
  const hits=async()=>Number(await val('select coalesce(sum(hits),0) as v from school_partnership.counters'));
  const fixture=(tag, extra={})=>({
    request_id:randomUUID(),school:'Independent Synthetic Harbor '+tag,role:'administrator',
    email:'qa-'+idStem+'-'+tag+'@campus.example.invalid',preferred_time:'',adult_staff:true,website:'',...extra
  });
  const args=(p, network)=>({
    p_request_id:p.request_id,p_school:p.school,p_role:p.role,p_email:p.email,
    p_preferred_time:p.preferred_time ? p.preferred_time+':00+01:00' : null,
    p_adult_staff:p.adult_staff,p_network_hash:network
  });
  const send=(p,{s=origin,format='application/json',site='same-origin',path=publicRoute,headers={},signal=AbortSignal.timeout(15000)}={})=>{
    const h={...headers};if(s!==null)h.origin=s;if(format!==null)h['content-type']=format;if(site!==null)h['sec-fetch-site']=site;
    return fetch(origin+path,{method:'POST',headers:h,body:JSON.stringify(p),signal});
  };
  const view=(who,{path=privateRoute,method='GET',body}={})=>fetch(origin+path,{
    method,headers:{...(who?{authorization:'Bearer '+actors[who].session.access_token}:{}),...(body?{'content-type':'application/json'}:{})},
    ...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000)
  });
  const clear=async()=>{await q('truncate '+tableNames.map(t=>'school_partnership.'+t).join(','));};
  // Back up the browser-side synthetic state inside this ephemeral DB before running
  // quota fixtures, then restore it. The transaction lock tests run on separate sessions.
  const hold=await pool.connect();
  const originalEnabled=await val('select enabled as v from school_partnership.controls');
  const originalInstitutional=await val('select enabled as v from institutional_private.controls');
  let schoolID, tmpCreated=false;
  const makeActor=async(name,role='student')=>{
    const email='p1-'+idStem+'-'+name+'@example.invalid',password=randomUUID()+'aA!9';
    const user=good(await service.auth.admin.createUser({email,password,email_confirm:true})).user;
    await q("update public.users set data=data || $2::jsonb where id=$1",[user.id,JSON.stringify({role,onboardingCompleted:true,learningMode:'exam',displayName:'Synthetic adult '+name})]);
    const client=createClient(supabaseUrl,anonKey,kit);
    const session=good(await client.auth.signInWithPassword({email,password})).session;
    assert.equal(good(await client.auth.getUser()).user.id,user.id);
    actors[name]={client,session,user};
  };
  const operatorCommand=async(name,p_action,p_institution_id,p_payload)=>good(await actors[name].client.rpc('institutional_command',{p_action,p_institution_id,p_payload}));
  const rpc=(p,hash)=>service.rpc('school_demo_submit',args(p,hash));
  const call=async(c,p,hash)=>{
    const a=args(p,hash);
    return c.query('select public.school_demo_submit($1,$2,$3,$4,$5,$6,$7) as v',Object.values(a));
  };
  const transaction=async()=>{
    const c=await pool.connect();
    await c.query("begin; set local role service_role; set local statement_timeout='18s'");
    return c;
  };
  const race=async(left,right,expectedError='54000')=>{
    const x=await transaction(), y=await transaction();
    try {
      await call(x,...left);
      const pending=call(y,...right).then(v=>({v}),e=>({e}));
      // Prove transaction overlap independently; eventual timing alone isn't sufficient.
      const deadline=Date.now()+10000;
      let blocked=false;
      do {
        blocked=Boolean(await val('select $1::integer = any(pg_blocking_pids($2::integer)) as v',[x.processID,y.processID]));
        if(!blocked)await wait(30);
      }while(!blocked && Date.now()<deadline);
      assert.ok(blocked,'second writer did not reach the live blocker');
      await x.query('commit');
      const r=await pending;
      if(expectedError){assert.equal(r.e?.code,expectedError);await y.query('rollback');}
      else{assert.ok(r.v);await y.query('commit');}
    } finally {
      for(const c of [x,y]) {try{await c.query('rollback');}finally{c.release();}}
    }
  };
  try {
    for(const t of tableNames)await hold.query('create temp table p1_acceptance_backup_'+t+' as select * from school_partnership.'+t);
    tmpCreated=true;
    await clear();
    await q('update school_partnership.controls set enabled=true');
    await q('update institutional_private.controls set enabled=true');

    await execute('S14',async()=>{
      const p=fixture('rejected'), before=[await count('requests'),await hits()];
      for(const [opts,status] of [
        [{s:null},403],[{s:'http://127.0.0.1:19761',site:'cross-site'},403],
        [{format:'text/plain'},400],[{path:publicRoute+'?preview=synthetic'},400]
      ]) {
        const r=await send(p,opts);done(r,status);assert.ok((await r.json()).error);
      }
      const trap=await send({...p,website:'synthetic-field-cannot-be-accepted'});done(trap,400);
      assert.ok((await trap.json()).error);
      assert.deepEqual([await count('requests'),await hits()],before);
      return 'Denied missing/mismatched Origin, non-JSON, query option and populated honeypot; zero new requests/counter hits.';
    });
    await execute('S15',async()=>{
      const {submitSchoolDemo}=require('../../lib/school-demo-http.ts');
      const p=fixture('large',{school:'x'.repeat(4300)}), before=[await count('requests'),await hits()];
      const response=await send(p);done(response,413);
      assert.deepEqual(await response.json(),{error:'Invalid or oversized request.'});
      let called=0;
      // Supply a benign inaccurate size hint only to an in-memory Request; the real
      // HTTP test above sends a normally framed body. Neither leaves loopback.
      const bytes=new TextEncoder().encode(JSON.stringify(p));
      const memoryRequest=new Request(origin+publicRoute,{method:'POST',headers:{origin,'content-type':'application/json','content-length':'19'},
        body:new ReadableStream({start(c){c.enqueue(bytes.subarray(0,2039));c.enqueue(bytes.subarray(2039));c.close();}}),duplex:'half'});
      const response2=await submitSchoolDemo(memoryRequest,{enabled:true,origin,hashKey:'independent-test-only-key-'+idStem},async()=>{called++;throw Error('unreachable');});
      done(response2,413);assert.deepEqual(await response2.json(),{error:'Invalid or oversized request.'});
      assert.equal(called,0);assert.deepEqual([await count('requests'),await hits()],before);
      return '4 KiB actual streamed cap: HTTP 413; in-process inaccurate size hint again 413; no RPC, record, counter or raw content surfaced.';
    });
    await execute('S16',async()=>{
      const {submitSchoolDemo}=require('../../lib/school-demo-http.ts');
      const p=fixture('unavailable'), build=()=>new Request(origin+publicRoute,{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(p)});
      const before=[await count('requests'),await hits()];
      let callCount=0;
      const noKey=await submitSchoolDemo(build(),{enabled:true,origin},async()=>{callCount++;throw Error('unreachable');});
      done(noKey,503);assert.equal(callCount,0);
      const env={enabled:true,origin,hashKey:'independent-test-only-key-'+idStem};
      const simulatedOutage=await submitSchoolDemo(build(),env,async()=>({data:null,error:{code:'XX000'}}));done(simulatedOutage,503);
      const invalidReceipt=await submitSchoolDemo(build(),env,async()=>({data:{id:randomUUID(),mode:'dry-run'},error:null}));
      done(invalidReceipt,503);assert.match((await invalidReceipt.json()).error,/could not confirm the save.+retry.+no email/i);
      await q('update school_partnership.controls set enabled=false');
      try { const closed=await send(p);done(closed,503);assert.match((await closed.json()).error,/temporarily unavailable.+nothing has been sent/i); }
      finally{await q('update school_partnership.controls set enabled=true');}
      assert.deepEqual([await count('requests'),await hits()],before);
      return 'No secret (zero RPC), isolated store outage, wrong receipt ID and actual DB-off each returned sanitized recoverable 503; no stored row/counter.';
    });
    await execute('S19',async()=>{
      await clear();
      const p=fixture('retry'), a=await send(p);done(a,201);
      // Drop the acknowledged response as a caller could after a lost response.
      await a.body?.cancel();
      const b=await send(p);done(b,201);assert.deepEqual(await b.json(),{id:p.request_id,mode:'dry-run'});
      const conflict=await send({...p,school:'Independent Synthetic Cedar'});done(conflict,409);
      assert.equal(await count('requests'),1);assert.equal(await hits(),3);
      return 'Committed response ignored, identical real HTTP retry returned same receipt; changed school conflict 409; one row and exactly one increment apiece in all three counters.';
    });
    await execute('S20',async()=>{
      for(const cap of [5,3,50]){
        await clear();
        const box='p1-same-'+idStem+'@campus.example.invalid',fixed=sha(idStem+'-test-network');
        const p=(i)=>fixture('cap'+cap+'-'+i, {school:'Synthetic School '+(i%2?'Cedar':'Harbor'),...(cap===3?{email:i%2?box.toUpperCase():' '+box+' '}:{})});
        const network=i=>cap===5?fixed:sha(idStem+'-'+cap+'-'+i);
        for(let i=0;i<cap-1;i++)good(await rpc(p(i),network(i)));
        await race([p(cap-1),network(cap-1)],[p(cap),network(cap)]);
        assert.equal(await count('requests'),cap);
        assert.equal(await hits(),cap*3);
        assert.equal(Number(await val("select hits as v from school_partnership.counters where key like 'global:%'")),cap);
      }
      return 'Real service RPC and PG blocker: independently reached network 5, canonical mailbox 3 (mixed case/spaces across schools), global 50. Each last-slot pair overlapped, one committed, one quota-rejected; exactly 3 counter increments per stored request.';
    });
    await execute('S21',async()=>{
      await clear();
      const now=Date.now();
      const watDay=new Date(now+3600000).toISOString().slice(0,10).replaceAll('-','');
      const watHour=new Date(now+3600000).toISOString().slice(11,13);
      const expectedDayExpiry=new Date(Date.UTC(Number(watDay.slice(0,4)),Number(watDay.slice(4,6))-1,Number(watDay.slice(6,8))+1)-3600000).toISOString();
      const a=await pool.connect(),b=await pool.connect(), network=sha('p1-synthetic-privacy-'+idStem);
      const p=fixture('wat'), raw='synthetic-header-'+idStem, addr='192.0.2.81';
      try {
        for(const [client,tz] of [[a,'Pacific/Honolulu'],[b,'Pacific/Auckland']]){
          await client.query('begin;set local role service_role');
          // Timezone names must remain these fixed synthetic test cases.
          await client.query('select set_config($1,$2,true)',['TimeZone',tz]);
          const req={...p,request_id:randomUUID()};
          await call(client,req,network); await client.query('commit');
        }
      }finally{for(const c of [a,b]){try{await c.query('rollback');}finally{c.release();}}}
      const probe=await send(fixture('transport'),{headers:{'x-independent-fixture':raw,'x-forwarded-for':addr,'cookie':'qa='+raw}});done(probe,201);
      const counter=(await q("select key,hits,expires_at from school_partnership.counters where key in ($1,$2,$3)",['email:'+sha(p.email)+':'+watDay,'network:'+network+':'+watDay+watHour,'global:'+watDay])).rows;
      assert.equal(counter.length,3,'WAT counter set mismatch');
      assert.equal(counter.find(r=>r.key.startsWith('global:')).hits,3);
      assert.equal(counter.find(r=>r.key.startsWith('email:')).hits,2);
      for(const r of counter.filter(r=>!r.key.startsWith('network:')))assert.equal(new Date(r.expires_at).toISOString(),expectedDayExpiry);
      const priv=await val("select (select coalesce(jsonb_agg(r),'[]') from school_partnership.requests r)::text || (select coalesce(jsonb_agg(c),'[]') from school_partnership.counters c)::text as v");
      assert.ok(!priv.includes(raw)&&!priv.includes(addr));
      return 'Opposite server zones shared the independently calculated WAT-day and next midnight expiry; HTTP marker/cookie/documentation-only address absent from private storage.';
    });
    await execute('S22',async()=>{
      const objects=(await q("select c.relname,c.relrowsecurity as rls from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='school_partnership' and c.relkind='r' order by c.relname")).rows;
      assert.equal(objects.length,5);assert.ok(objects.every(r=>r.rls));
      const policies=Number(await val("select count(*) as v from pg_policies where schemaname='school_partnership'"));
      assert.equal(policies,0);
      for(const role of ['anon','authenticated','service_role']){
        assert.equal(await val("select has_schema_privilege($1,'school_partnership','USAGE') as v",[role]),false);
        for(const table of ['controls',...tableNames])
          for(const permission of ['SELECT','INSERT','UPDATE','DELETE'])
            assert.equal(await val('select has_table_privilege($1,$2,$3) as v',[role,'school_partnership.'+table,permission]),false);
      }
      assert.ok((await anon.rpc('school_demo_submit',args(fixture('anon'),sha('anon')))).error);
      assert.ok((await anon.schema('school_partnership').from('requests').select('id')).error);
      return 'RLS enabled on all five private tables; no policies/client grants or schema usage. Anonymous submit RPC and private PostgREST read denied.';
    });
    // Establish actual active institutional memberships, not fabricated role labels.
    for(const n of ['operator','legacy','admin','teacher','learner','retail'])await makeActor(n,n==='legacy'||n==='operator'?'admin':'student');
    await q('insert into institutional_private.operators(user_id) values($1)',[actors.operator.user.id]);
    schoolID=(await operatorCommand('operator','create_institution',null,{name:'Independent synthetic P1 role control '+idStem})).institution_id;
    for(const [n,role] of [['admin','school_admin'],['teacher','teacher']]){
      const invitation=await operatorCommand('operator','invite_staff',schoolID,{email:actors[n].user.email,role});
      await operatorCommand(n,'accept_invite',schoolID,{token:invitation.token});
    }
    await operatorCommand('operator','enroll_learner',schoolID,{user_id:actors.learner.user.id,alias:'SYN-'+idStem});

    await execute('S23',async()=>{
      const anonymous=await view();done(anonymous,401);
      const tokenValid=await view('operator');done(tokenValid,200);assert.equal((await tokenValid.json()).mode,'dry-run');
      for(const role of ['legacy','admin','teacher','learner','retail']){
        const denied=await view(role);done(denied,403);
        assert.equal((await denied.json()).requests,undefined);
        assert.ok((await actors[role].client.rpc('school_demo_submit',args(fixture('role-'+role),sha(role)))).error);
        assert.ok((await actors[role].client.schema('school_partnership').from('requests').select('id')).error);
      }
      // Extra actual API evidence for sibling's S24 browser state check (no extra criterion).
      const req=(await q('select id from school_partnership.requests limit 1')).rows[0];
      assert.ok(req);
      await q('update institutional_private.operators set active=false where user_id=$1',[actors.operator.user.id]);
      try{
        done(await view('operator'),403);
        done(await view('operator',{method:'DELETE',body:{id:req.id}}),403);
        assert.equal(Number(await val('select count(*) as v from school_partnership.requests where id=$1',[req.id])),1);
      }finally{await q('update institutional_private.operators set active=true where user_id=$1',[actors.operator.user.id]);}
      return 'Actual GoTrue JWT and live operator succeeds; anonymous 401, legacy admin, assigned staff/learner and retail 403 across review/RPC. Same JWT review/deletion immediately denied on revocation; no request removed.';
    });
    await execute('S26',async()=>{
      await clear();
      const p=fixture('erase-first');done(await send(p),201);
      for(let i=0;i<2;i++){const x=await view('operator',{method:'DELETE',body:{id:p.request_id}});done(x,200);assert.deepEqual(await x.json(),{ok:true,mode:'dry-run'});}
      assert.equal(await count('requests'),0);assert.equal(await count('deleted_ids'),1);assert.equal(await count('audit'),1);
      const a=await val('select to_jsonb(x) as v from school_partnership.audit x');const t=await val('select to_jsonb(x) as v from school_partnership.deleted_ids x');
      assert.deepEqual(Object.keys(a).sort(),['action','actor_id','id','occurred_at','request_id']);
      assert.deepEqual(Object.keys(t).sort(),['expires_at','id']);
      assert.equal(a.request_id,p.request_id);assert.equal(t.id,p.request_id);
      assert.equal(a.action,'delete');assert.equal(a.actor_id,actors.operator.user.id);
      done(await send(p),409);
      assert.equal(await count('requests'),0);assert.equal(await hits(),3);
      return 'One synthetic delete + retry retained exactly one contact-free audit/tombstone. Delayed original retry conflicts and cannot recreate a row or consume quota.';
    });
    await execute('S27',async()=>{
      await clear();
      const stale=fixture('expired'), fresh=fixture('retained');
      for(const p of [stale,fresh])good(await rpc(p,sha(p.email)));
      const stamp=(await q('select created_at,expires_at from school_partnership.requests where id=$1',[fresh.request_id])).rows[0];
      assert.ok(Math.abs((new Date(stamp.expires_at)-new Date(stamp.created_at))-30*86400000)<1000);
      await q("update school_partnership.requests set expires_at=clock_timestamp()-interval '1 second' where id=$1",[stale.request_id]);
      const visible=await view('operator');done(visible,200);assert.deepEqual((await visible.json()).requests.map(r=>r.id),[fresh.request_id]);
      // Explicit maintenance control independently: insert an already-expired test request
      // and contact-free stale ancillary fixtures as the isolated local DB administrator.
      const expired=fixture('maintenance-expired'), tomb=randomUUID(), oldAudit=randomUUID(), key='fixture-'+idStem;
      await q("insert into school_partnership.requests(id,school,staff_role,email,adult_staff,expires_at) values($1,$2,'teacher',$3,true,clock_timestamp()-interval '1 hour')",[expired.request_id,expired.school,expired.email]);
      await q("insert into school_partnership.counters(key,hits,expires_at) values($1,1,clock_timestamp()-interval '1 hour')",[key]);
      await q("insert into school_partnership.deleted_ids(id,expires_at) values($1,clock_timestamp()-interval '1 hour')",[tomb]);
      await q("insert into school_partnership.audit (id,actor_id,request_id,action,occurred_at) values($1,$2,$3,'delete',clock_timestamp()-interval '91 days')",[oldAudit,actors.operator.user.id,tomb]);
      assert.ok((await anon.rpc('school_demo_purge')).error);
      assert.equal(Number(good(await service.rpc('school_demo_purge'))),1);
      assert.equal(await count('requests'),1);
      assert.equal(Number(await val('select count(*) as v from school_partnership.counters where key=$1',[key])),0);
      assert.equal(Number(await val('select count(*) as v from school_partnership.deleted_ids where id=$1',[tomb])),0);
      assert.equal(Number(await val('select count(*) as v from school_partnership.audit where id=$1',[oldAudit])),0);
      const docs=readFileSync('docs/p1-school-partnership.md','utf8');
      assert.match(docs,/no new scheduler/i);assert.match(docs,/backup lifecycle/i);assert.match(docs,/purge daily/i);
      return '30-day expiry excluded immediately; service-only maintenance physically removed stale request/counter/tombstone and 91-day audit, left fresh data. No automatic maintenance/backup was assumed.';
    });
    await execute('S28',async()=>{
      const p=fixture('projection'), r=await send(p);done(r,201);
      assert.deepEqual(Object.keys(await r.json()).sort(),['id','mode']);
      const k=await view('operator');done(k,200);
      for(const x of [r,k]){
        assert.match(x.headers.get('cache-control')??'',/no-store/);
        assert.match(x.headers.get('x-robots-tag')??'',/noindex/);
      }
      const rows=(await k.json()).requests;
      assert.ok(rows.find(row=>row.id===p.request_id));
      for(const row of rows)assert.deepEqual(Object.keys(row).sort(),['created_at','email','expires_at','id','mode','preferred_time','role','school']);
      const denied=await view('teacher');done(denied,403);assert.ok(!(await denied.text()).includes(p.email));
      const report=await view('teacher',{path:'/api/institutional/teaching'});
      assert.ok(!(await report.text()).includes(p.email));
      return 'Anonymous public receipt has just ID/mode, private authorized rows only bounded fields, both no-store/noindex. Teacher response and teaching surface do not echo synthetic P1 contact.';
    });
    await execute('S29',async()=>{
      const changedRoutes=['app/api/schools/demo-requests/route.ts','app/api/institutional/demo-requests/route.ts','app/schools/page.tsx','app/schools/demo-form.tsx','app/(partnership-preview)/app/institutional/partnership/page.tsx','app/(partnership-preview)/app/institutional/partnership/request-queue.tsx','app/(partnership-preview)/layout.tsx','app/schools/layout.tsx','components/marketing/partnership-unavailable.tsx','lib/school-demo-http.ts','lib/school-demo-contract.ts'];
      for(const route of changedRoutes){
        const source=readFileSync(route,'utf8');
        assert.doesNotMatch(source,/\bfrom\s+['"][^'"]*(?:resend|mailer|webhook|sendgrid|mailgun|analytics|openai|gemini|google-calendar)[^'"]*['"]/i);
        assert.doesNotMatch(source,/\bfetch\s*\(\s*['"`]https?:\/\//i);
      }
      const vercel=JSON.parse(readFileSync('vercel.json','utf8'));
      assert.equal(vercel.git.deploymentEnabled['feat/p1-school-partnership'],false);
      assert.ok((vercel.crons??[]).every(x=>!/(?:school|partnership|demo-request)/i.test(x.path)));
      return 'No remote provider literal, delivery/analytics SDK import or P1 scheduled task across the owned surfaces; app/browser process must remain loopback-only to observe zero deliveries.';
    });
    await execute('S30',async()=>{
      const file='20261128204941_school_partnership_preview.sql';
      const allSql=readdirSync('supabase/migrations').filter(x=>x.endsWith('.sql')).sort();
      // Preserve the original assertions against the accepted P1 prefix. The
      // workflow checks that this exact prefix matches the accepted integration.
      // New retail migrations are the only allowed additions to the frozen prefix.
      const sql=allSql.filter(x=>x<=file);
      assert.deepEqual(allSql.slice(sql.length),['20261128234108_retail_entitlements_preview.sql', '20261129023228_distinguish_temporary_retail_access.sql', '20261129024535_block_preview_trust_pass_grants.sql']);
      assert.equal(sql.at(-1),file);assert.equal(sql.at(-2),'20261128200039_provider_integrity.sql');assert.equal(sql.length,14);
      const own=readFileSync('supabase/migrations/'+file,'utf8');
      assert.match(own,/create table school_partnership\.controls[^\n]+enabled boolean not null default false/);
      assert.doesNotMatch(own,/(?:\binsert\s+into|\bupdate|\bdelete\s+from|\balter\s+table)\s+(?:public\.(?:users|practice_questions|institutions)|institutional_private\.|ai_finance\.)/i);
      const existing=(await q("select schemaname,tablename from pg_tables where (schemaname='public' and tablename=any(array['users','practice_questions','institutions','quiz_results'])) or schemaname in ('institutional_private','ai_finance')")).rows;
      assert.ok(existing.length>10);
      const fingerprints=async()=>Promise.all(existing.map(async({schemaname,tablename})=>{
        assert.match(schemaname,/^[a-z_]+$/);assert.match(tablename,/^[a-z_]+$/);
        return String(await val('select md5(coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text)::text,\'[]\')) as v from '+schemaname+'.'+tablename+' t'));
      }));
      const before=await fingerprints(), kept=await count('requests');
      await q('update school_partnership.controls set enabled=false');
      try{
        done(await send(fixture('after-p1-close')),503);
        done(await view('operator'),403);
        assert.equal(await count('requests'),kept);assert.deepEqual(await fingerprints(),before);
        assert.equal(Number(good(await service.rpc('school_demo_purge'))),0);
      }finally{await q('update school_partnership.controls set enabled=true');}
      return '14th append-only migration/default off; narrow rollback denies public/private collection, retains existing requests and matched fingerprints across retail, licensing, curriculum and finance; service-only maintenance still works.';
    });
    return results;
  }finally{
    if(tmpCreated){
      try{
        await hold.query('begin');
        await hold.query('truncate '+tableNames.map(t=>'school_partnership.'+t).join(','));
        for(const t of tableNames)await hold.query('insert into school_partnership.'+t+' select * from p1_acceptance_backup_'+t);
        await hold.query('update school_partnership.controls set enabled=$1',[originalEnabled]);
        await hold.query('update institutional_private.controls set enabled=$1',[originalInstitutional]);
        for(const t of tableNames)await hold.query('drop table p1_acceptance_backup_'+t);
        await hold.query('commit');
      }catch(e){await hold.query('rollback');throw e;}
      finally{hold.release();}
    }else hold.release();
    // Disposable project and isolated actor fixtures are intentionally left until local stack teardown.
  }
}
