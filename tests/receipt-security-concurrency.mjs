/** Focused P3-A1 database barriers only; no frozen independent release gates. */
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
const container = process.argv[2];
assert.match(container, /^aerolearn-receipt-db-\d+$/);
const args = ["exec", "-i", container, "psql", "-X", "-qAt", "-U", "postgres", "-v", "ON_ERROR_STOP=1"];
const sql = (s) => execFileSync("docker", args, { input: s, encoding: "utf8" }).trim();
const uid = (n) => `f2000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const call = (n, action, id = null, body = {}) => `select public.receipt_security_command('${uid(n)}','${action}',${id ? `'${id}'` : 'null'},'${JSON.stringify(body)}');`;
function session(name) {
 const p = spawn("docker", args);let out="",err="";
 p.stdout.on("data", b=>out+=b);p.stderr.on("data", b=>err+=b);
 const done=new Promise(resolve=>p.on("exit",code=>resolve({code,out,err})));
 p.stdin.write(`\\set VERBOSITY verbose\nset application_name='${name}';\n`);
 return {write:s=>p.stdin.write(s+'\n'),end:()=>p.stdin.end(),done,async ready(){for(let i=0;i<150;i++){if(out.includes('READY'))return;await delay(20);}throw Error(err||'No holder marker');}};
}
async function pair(name, first, second, denied=true, expectedCode="54000", afterBlocked=null) {
 const a=session(`receipt-${name}-a`),b=session(`receipt-${name}-b`);
 a.write(`begin;${first}\n\\echo READY`);await a.ready();
 b.write(`begin;${second}commit;`);b.end();
 let blocked=false;
 for(let i=0;i<150;i++){if(sql(`select count(*) from pg_stat_activity where application_name='receipt-${name}-b' and cardinality(pg_blocking_pids(pid))>0`)==='1'){blocked=true;break;}await delay(20);}
 assert.ok(blocked,'An actual database wait must be observed');if(afterBlocked)await afterBlocked();a.write('commit;');a.end();
 const x=await a.done,y=await b.done;assert.equal(x.code,0,x.err);assert.equal(y.code===0,!denied,y.err);if(denied)assert.ok(y.err.includes(expectedCode),y.err);
 console.log(`PASS: ${name} — actual lock barrier and expected settlement`);
}
sql("\\i /tmp/aerolearn-retail-fixture.sql\nupdate public.users set data=data||'{\"role\":\"admin\"}' where id='"+uid(12)+"';insert into checkout_private.payment_admins values('"+uid(12)+"',true);insert into checkout_private.accounts select ('f2000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,true from generate_series(1,12)n;update checkout_private.controls set enabled=true;");
sql(`select public.checkout_command('${uid(12)}','configure',null,'{"bankName":"Synthetic Races","accountName":"Synthetic Security","accountNumber":"0000000000"}');insert into receipt_security_private.accounts(user_id) values('${uid(1)}'),('${uid(2)}');update receipt_security_private.controls set uploads_enabled=true,processing_enabled=true,fixtures_enabled=true;`);
function order(n){const id=randomUUID();sql(`select public.checkout_command('${uid(n)}','create','${id}','{"planId":"weekly"}');`);return id;}
const o1=order(1),o2=order(2);
const reserve=(n,id,maxBytes=100)=>call(n,'reserve',id,{orderId:n===1?o1:o2,mime:'image/png',maxBytes});
// Final shared bytes across two accounts, not independent per-process counters.
sql("update receipt_security_private.controls set global_bytes=5242880;insert into receipt_security_private.budgets values((clock_timestamp() at time zone 'Africa/Lagos')::date,'global',5242780);");
const r1=randomUUID();await pair('global final bytes',reserve(1,r1),reserve(2,randomUUID()));
assert.equal(sql("select used from receipt_security_private.budgets where subject='global'"),'5242880');
function finish(n,r){const path=sql(`select path from receipt_security_private.assets where id='${r}'`);sql(`insert into storage.objects(bucket_id,name) values('checkout-receipts','${path}');`+call(n,'complete',r,{bytes:100,sha256:'a'.repeat(64)}));}
finish(1,r1);
sql(`update receipt_security_private.controls set global_bytes=104857600,account_bytes=5242880;update receipt_security_private.budgets set used=5242780 where subject='${uid(1)}';`);
const accountLast=randomUUID();await pair('account final bytes',reserve(1,accountLast),reserve(1,randomUUID()));
assert.equal(sql(`select used from receipt_security_private.budgets where subject='${uid(1)}'`),'5242880');
sql("update receipt_security_private.controls set global_bytes=104857600,max_uploads=1;");
await pair('bounded upload admission',`select 1 from receipt_security_private.controls where id for update;`,reserve(2,randomUUID()));
sql("update receipt_security_private.controls set max_uploads=2,max_queue=2;");
await pair('bounded durable queue',`select 1 from receipt_security_private.controls where id for update;`,reserve(2,randomUUID()));
sql("update receipt_security_private.controls set max_queue=8;");
const r2=randomUUID();await pair('same reservation idempotency',reserve(2,r2),reserve(2,r2),false);
assert.equal(sql(`select count(*) from receipt_security_private.assets where id='${r2}'`),'1');
finish(1,accountLast);finish(2,r2);
const readLast=randomUUID();
sql("update receipt_security_private.controls set global_bytes=5242880;insert into receipt_security_private.budgets values((clock_timestamp() at time zone 'Africa/Lagos')::date,'ingress:global',5242780);");
await pair('final shared ingress bytes',call(1,'read_reserve',readLast,{assetId:r1}),call(2,'read_reserve',randomUUID(),{assetId:r2}));
assert.equal(sql("select used from receipt_security_private.budgets where subject='ingress:global'"),'5242880');
sql("update receipt_security_private.controls set global_bytes=104857600,max_uploads=1;");
await pair('shared body read admission',`select 1 from receipt_security_private.controls where id for update;`,call(2,'read_reserve',randomUUID(),{assetId:r2}));
await pair('one processing slot',call(12,'lease'),call(12,'lease'));
const a=JSON.parse(sql("select row_to_json(a) from receipt_security_private.assets a where state='processing'"));
const late=randomUUID(),lateOrder=order(2),latePath=`${uid(2)}/${lateOrder}/${late}`;
sql(`insert into receipt_security_private.assets(id,order_id,user_id,path,mime,reserved_bytes,bytes,sha256,upload_expires_at) values('${late}','${lateOrder}','${uid(2)}','${latePath}','image/png',100,100,'${'a'.repeat(64)}',clock_timestamp()+interval '5 seconds');insert into storage.objects(bucket_id,name) values('checkout-receipts','${latePath}');`);
await pair('expiry after authorization wait',`select 1 from public.users where id='${uid(2)}' for update;`,call(2,'complete',late,{bytes:100,sha256:'a'.repeat(64)}),true,'55000',async()=>{
 assert.equal(sql(`select clock_timestamp()<upload_expires_at from receipt_security_private.assets where id='${late}'`),'t','Authorization must block before expiry');
 let expired=false;for(let i=0;i<300;i++){if(sql(`select clock_timestamp()>upload_expires_at from receipt_security_private.assets where id='${late}'`)==='t'){expired=true;break;}await delay(20);}assert.ok(expired,'Actual database clock must pass the deadline before lock release');
});
assert.equal(sql(`select count(*) from checkout_private.receipts where id='${late}'`),'0');
await pair('stop fences late publication',call(12,'stop'),call(12,'verdict',a.id,{leaseToken:a.lease_token,generation:a.generation,result:'simulated_reject',originalSha256:a.sha256}),true,'55000');
assert.equal(sql("select count(*) from receipt_security_private.verdicts"),'0');
assert.equal(sql("select count(*) from receipt_security_private.body_reads where state='active'"),'0');
assert.equal(sql("select count(*) from retail_private.core_grants where checkout_order_id is not null"),'0');
// Define the in-flight boundary using the unchanged control-row mutex: an
// admitted read may finish; a read waiting behind stop must fail after commit.
sql('update receipt_security_private.controls set uploads_enabled=true,processing_enabled=true,fixtures_enabled=true;');
const cleared=JSON.parse(sql(call(12,'lease')));
sql(call(12,'verdict',cleared.id,{leaseToken:cleared.lease_token,generation:cleared.generation,result:'simulated_clear',originalSha256:cleared.sha256,derivativeSha256:'c9bde0e09c7acf8c95f3b99be4b8c991c9508d64b6ec89b45cb0f208bdf5b511',derivativeBytes:8820}));
const read=`select public.checkout_command('${cleared.user_id}','receipt_read','${cleared.order_id}','${JSON.stringify({receiptId:cleared.id})}');`;
await pair('admitted fixture read precedes stop',read,call(12,'stop'),false);
sql('update receipt_security_private.controls set uploads_enabled=true,processing_enabled=true,fixtures_enabled=true;');
await pair('stop denies waiting fixture read',call(12,'stop'),read,true,'55000');
assert.equal(sql('select count(*) from receipt_security_private.verdicts'),'1');
assert.equal(sql('select count(*) from receipt_security_private.derivatives'),'1');
console.log('P3-A1: twelve deterministic concurrency barriers passed; no financial activation.');
