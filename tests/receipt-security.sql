\set ON_ERROR_STOP on
begin;
\i /tmp/aerolearn-retail-fixture.sql
create function pg_temp.actor(n integer) returns uuid language sql immutable as $$select ('f2000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid$$;
create function pg_temp.denied(q text,code text default '42501') returns void language plpgsql as $$begin
 begin execute q;exception when others then if sqlstate=code then return;else raise;end if;end;raise exception 'Unexpected success: %',q;end $$;
create function pg_temp.ck(n integer,a text,o uuid default null,p jsonb default '{}') returns jsonb language sql as $$select public.checkout_command(pg_temp.actor(n),a,o,p)$$;
create function pg_temp.rs(n integer,a text,id uuid default null,p jsonb default '{}') returns jsonb language sql as $$select public.receipt_security_command(pg_temp.actor(n),a,id,p)$$;
update public.users set data=data||'{"role":"admin"}' where id in (pg_temp.actor(11)::text,pg_temp.actor(12)::text);
insert into checkout_private.payment_admins values(pg_temp.actor(11),true),(pg_temp.actor(12),true);
insert into checkout_private.accounts select pg_temp.actor(n),true from generate_series(1,12)n;
update checkout_private.controls set enabled=true;
select pg_temp.ck(12,'configure',null,'{"bankName":"Synthetic Security Bank","accountName":"Synthetic Security","accountNumber":"0000000000"}');
-- These historical records are intentionally not rewritten by enrollment.
insert into public.verification_requests(id,data) values('synthetic-foundation-history',jsonb_build_object('userId',pg_temp.actor(1),'status','pending','receiptUrl','synthetic://historical-link','planId','weekly','amount',800));
insert into storage.objects(bucket_id,name) values('receipts',pg_temp.actor(1)||'/historical.png');
create temp table history_before as select data from public.verification_requests where id='synthetic-foundation-history';
create temp table profile_before as select id,data from public.users;
insert into receipt_security_private.accounts(user_id) values(pg_temp.actor(1)),(pg_temp.actor(2));
select pg_temp.denied($q$delete from receipt_security_private.accounts$q$);
select pg_temp.denied($q$update receipt_security_private.accounts set user_id=pg_temp.actor(3)$q$);
select pg_temp.denied($q$select public.approve_pending_receipt('synthetic-foundation-history',pg_temp.actor(1)::text,pg_temp.actor(12)::text)$q$);
select pg_temp.denied($q$update public.verification_requests set data=data||'{"status":"approved"}' where id='synthetic-foundation-history'$q$);
select pg_temp.denied($q$insert into storage.objects(bucket_id,name) values('receipts',pg_temp.actor(1)||'/bypass.png')$q$);
select pg_temp.denied($q$delete from storage.objects where bucket_id='receipts' and name=pg_temp.actor(1)||'/historical.png'$q$);
select pg_temp.denied($q$select pg_temp.rs(1,'lease')$q$);
\echo PASS: sticky synthetic scope and legacy write/approval/storage barriers

do $$declare o uuid:=gen_random_uuid();r uuid:=gen_random_uuid();x jsonb;l jsonb;v jsonb;before_count bigint;before_budget bigint;begin
 perform pg_temp.ck(1,'create',o,'{"planId":"weekly"}');
 assert pg_temp.ck(1,'get',o)#>>'{receipt_security,required}'='true';
 perform pg_temp.denied(format('select pg_temp.rs(1,%L,%L,%L)','reserve',r,jsonb_build_object('orderId',o,'mime','image/png','maxBytes',100)),'55000');
 update receipt_security_private.controls set uploads_enabled=true,processing_enabled=true,fixtures_enabled=true;
 x:=pg_temp.rs(1,'reserve',r,jsonb_build_object('orderId',o,'mime','image/png','maxBytes',100));
 select used into before_budget from receipt_security_private.budgets where subject=pg_temp.actor(1)::text;
 assert pg_temp.rs(1,'reserve',r,jsonb_build_object('orderId',o,'mime','image/png','maxBytes',100))=x;
 assert (select used from receipt_security_private.budgets where subject=pg_temp.actor(1)::text)=before_budget;
 perform pg_temp.denied(format('select pg_temp.rs(2,%L,%L,%L)','reserve',r,jsonb_build_object('orderId',o,'mime','image/png','maxBytes',100)));
 perform pg_temp.denied(format('select pg_temp.ck(1,%L,%L,%L)','reserve_receipt',o,jsonb_build_object('receiptId',r,'bytes',100,'mime','image/png','sha256',repeat('a',64))),'55000');
 insert into storage.objects(bucket_id,name) values('checkout-receipts',x->>'path');
 x:=pg_temp.rs(1,'complete',r,jsonb_build_object('bytes',100,'sha256',repeat('a',64)));
 assert x#>>'{receipt_security,state}'='quarantined';

 declare br uuid:=gen_random_uuid();br2 uuid:=gen_random_uuid();charged bigint;begin
  perform pg_temp.rs(1,'read_reserve',br,jsonb_build_object('assetId',r));
  select used into charged from receipt_security_private.budgets where subject='ingress:'||pg_temp.actor(1)::text;
  perform pg_temp.rs(1,'read_reserve',br,jsonb_build_object('assetId',r));
  assert (select used from receipt_security_private.budgets where subject='ingress:'||pg_temp.actor(1)::text)=charged;
  perform pg_temp.denied(format('select pg_temp.rs(2,%L,%L)','read_release',br));
  perform pg_temp.rs(1,'read_release',br);perform pg_temp.rs(1,'read_release',br);
  perform pg_temp.rs(1,'read_reserve',br2,jsonb_build_object('assetId',r));
  assert (select used from receipt_security_private.budgets where subject='ingress:'||pg_temp.actor(1)::text)=charged+100;
  perform pg_temp.rs(1,'read_release',br2);
  assert pg_temp.rs(1,'reserve',r,jsonb_build_object('orderId',o,'mime','image/png','maxBytes',101))->>'reserved_bytes'='100';
 end;

 assert pg_temp.rs(1,'complete',r,jsonb_build_object('bytes',100,'sha256',repeat('a',64)))=x;
 perform pg_temp.denied(format('select pg_temp.rs(1,%L,%L,%L)','complete',r,jsonb_build_object('bytes',99,'sha256',repeat('b',64))),'22023');
 perform pg_temp.denied(format('update receipt_security_private.assets set sha256=%L where id=%L',repeat('b',64),r));
 perform pg_temp.denied(format('delete from storage.objects where bucket_id=%L and name=%L','checkout-receipts',(select path from receipt_security_private.assets where id=r)));
 perform pg_temp.denied(format('select pg_temp.ck(1,%L,%L,%L)','receipt_read',o,jsonb_build_object('receiptId',r)),'55000');
 perform pg_temp.ck(1,'submit',o,jsonb_build_object('receiptId',r));
 assert pg_temp.rs(1,'reserve',r,jsonb_build_object('orderId',o,'mime','image/png','maxBytes',100))->>'id'=r::text;
 perform pg_temp.denied(format('select pg_temp.ck(12,%L,%L,%L)','review',o,jsonb_build_object('receiptId',r,'decisionId',gen_random_uuid(),'decision','approve','verifiedAmount',800,'transactionReference','synthetic-never-activated')),'55000');
 l:=pg_temp.rs(12,'lease');assert l->>'id'=r::text;
 perform pg_temp.denied($q$select pg_temp.rs(11,'lease')$q$,'54000');
 perform pg_temp.denied(format('select pg_temp.rs(11,%L,%L,%L)','heartbeat',r,jsonb_build_object('leaseToken',l->>'lease_token','generation',l->'generation')),'55000');
 perform pg_temp.rs(12,'heartbeat',r,jsonb_build_object('leaseToken',l->>'lease_token','generation',l->'generation'));
 perform pg_temp.denied(format('select pg_temp.rs(12,%L,%L,%L)','verdict',r,jsonb_build_object('leaseToken',l->>'lease_token','generation',l->'generation','result','real_clear','originalSha256',repeat('a',64))),'22023');
 perform pg_temp.denied(format('select pg_temp.rs(12,%L,%L,%L)','verdict',r,jsonb_build_object('leaseToken',l->>'lease_token','generation',l->'generation','result','simulated_clear','originalSha256',repeat('b',64))),'22023');
 v:=pg_temp.rs(12,'verdict',r,jsonb_build_object('leaseToken',l->>'lease_token','generation',l->'generation','result','simulated_clear','originalSha256',repeat('a',64),'derivativeSha256','c9bde0e09c7acf8c95f3b99be4b8c991c9508d64b6ec89b45cb0f208bdf5b511','derivativeBytes',8820));
 insert into storage.objects(bucket_id,name) values('receipt-safe-fixtures',v->>'path');
 x:=pg_temp.ck(1,'receipt_read',o,jsonb_build_object('receiptId',r));
 assert x->>'bucket'='receipt-safe-fixtures' and x->>'simulated'='true' and x->>'sha256'='c9bde0e09c7acf8c95f3b99be4b8c991c9508d64b6ec89b45cb0f208bdf5b511';
 perform pg_temp.denied(format('select pg_temp.ck(2,%L,%L,%L)','receipt_read',o,jsonb_build_object('receiptId',r)));
 perform pg_temp.denied(format('select pg_temp.ck(12,%L,%L,%L)','review',o,jsonb_build_object('receiptId',r,'decisionId',gen_random_uuid(),'decision','approve','verifiedAmount',800,'transactionReference','synthetic-never-activated')),'55000');
 perform pg_temp.denied($q$update receipt_security_private.verdicts set simulated=false$q$);
 perform pg_temp.denied($q$delete from receipt_security_private.derivatives$q$);
 perform pg_temp.denied($q$delete from receipt_security_private.events$q$);
 assert not exists(select 1 from retail_private.core_grants where checkout_order_id=o);
 assert not exists(select 1 from checkout_private.decisions where order_id=o);
 -- A changed policy invalidates the old result, but keeps its immutable history.
 assert (select count(*) from receipt_security_private.verdicts where asset_id=r)=1;
 insert into receipt_security_private.policies(version,simulated) values('p3-a1-simulated-v2',true);
 update receipt_security_private.controls set policy_version='p3-a1-simulated-v2';
 perform pg_temp.denied(format('select pg_temp.ck(1,%L,%L,%L)','receipt_read',o,jsonb_build_object('receiptId',r)),'55000');
 perform pg_temp.rs(12,'retry',r);l:=pg_temp.rs(12,'lease');
 v:=pg_temp.rs(12,'verdict',r,jsonb_build_object('leaseToken',l->>'lease_token','generation',l->'generation','result','simulated_reject','originalSha256',repeat('a',64)));
 assert (select count(*) from receipt_security_private.verdicts where asset_id=r)=2;
 perform pg_temp.denied(format('select pg_temp.ck(1,%L,%L,%L)','receipt_read',o,jsonb_build_object('receiptId',r)),'55000');
end $$;
\echo PASS: idempotent quarantine, immutable bytes, permission checks and explicitly simulated versioned provenance
\echo PASS: pending/rejected/stale-policy downloads closed; simulated results never authorize payment

do $$declare o uuid:=gen_random_uuid();r uuid:=gen_random_uuid();x jsonb;l jsonb;fresh jsonb;begin
 update receipt_security_private.controls set policy_version='p3-a1-simulated-v1';
 perform pg_temp.ck(2,'create',o,'{"planId":"weekly"}');
 x:=pg_temp.rs(2,'reserve',r,jsonb_build_object('orderId',o,'mime','image/png','maxBytes',100));
 insert into storage.objects(bucket_id,name) values('checkout-receipts',x->>'path');
 perform pg_temp.rs(2,'complete',r,jsonb_build_object('bytes',100,'sha256',repeat('c',64)));
 l:=pg_temp.rs(12,'lease');
 update receipt_security_private.assets set lease_expires_at=clock_timestamp()-interval '1 second' where id=r;
 perform pg_temp.denied(format('select pg_temp.rs(12,%L,%L,%L)','verdict',r,jsonb_build_object('leaseToken',l->>'lease_token','generation',l->'generation','result','simulated_reject','originalSha256',repeat('c',64))),'55000');
 perform pg_temp.denied($q$select pg_temp.rs(12,'lease')$q$,'54000');
 perform pg_temp.rs(12,'recover');fresh:=pg_temp.rs(12,'lease');
 assert fresh->>'lease_token'<>l->>'lease_token' and (fresh->>'generation')::integer>(l->>'generation')::integer;
 perform pg_temp.denied(format('select pg_temp.rs(12,%L,%L,%L)','heartbeat',r,jsonb_build_object('leaseToken',l->>'lease_token','generation',l->'generation')),'55000');
 perform pg_temp.rs(12,'stop');
 perform pg_temp.denied(format('select pg_temp.rs(12,%L,%L,%L)','verdict',r,jsonb_build_object('leaseToken',fresh->>'lease_token','generation',fresh->'generation','result','simulated_reject','originalSha256',repeat('c',64))),'55000');
 perform pg_temp.denied(format('select pg_temp.ck(2,%L,%L,%L)','receipt_read',o,jsonb_build_object('receiptId',r)),'55000');
 perform pg_temp.denied($q$delete from receipt_security_private.accounts$q$);
 assert (select sha256 from receipt_security_private.assets where id=r)=repeat('c',64);
end $$;
\echo PASS: expired leases retain capacity until recovery, generation fencing and rollback cannot reopen originals

do $$declare o uuid:=gen_random_uuid();r uuid:=gen_random_uuid();x jsonb;begin
 update receipt_security_private.controls set uploads_enabled=true,processing_enabled=true,fixtures_enabled=true,account_bytes=5242880,global_bytes=5242880;
 update receipt_security_private.budgets set used=5242870;
 perform pg_temp.ck(1,'create',o,'{"planId":"weekly"}');
 perform pg_temp.denied(format('select pg_temp.rs(1,%L,%L,%L)','reserve',r,jsonb_build_object('orderId',o,'mime','image/png','maxBytes',11)),'54000');
 assert not exists(select 1 from receipt_security_private.assets where id=r);
 x:=pg_temp.rs(1,'reserve',r,jsonb_build_object('orderId',o,'mime','image/png','maxBytes',10));
 -- Age the fixture without waiting or altering the original immutable deadline.
 perform pg_temp.rs(12,'stop');
 assert (select used from receipt_security_private.budgets where subject='global')=5242880;
 assert (select used from receipt_security_private.budgets where subject=pg_temp.actor(1)::text)=5242880;
 assert (select data from public.verification_requests where id='synthetic-foundation-history')=(select data from history_before);
 assert not exists(select 1 from profile_before b join public.users u using(id) where b.data<>u.data);
 assert public.request_trust_pass(pg_temp.actor(1),'synthetic-foundation-history')->>'granted'='false';
end $$;
\echo PASS: shared byte allowances are atomic, failed work remains charged, financial/profile history preserved

do $$declare o uuid:=gen_random_uuid();r uuid:=gen_random_uuid();begin
 perform pg_temp.ck(2,'create',o,'{"planId":"weekly"}');
 insert into receipt_security_private.assets(id,order_id,user_id,path,mime,reserved_bytes,upload_expires_at) values(r,o,pg_temp.actor(2),pg_temp.actor(2)||'/'||o||'/'||r,'image/png',10,clock_timestamp()-interval '1 second');
 insert into receipt_security_private.body_reads(id,asset_id,user_id,bytes,expires_at) values(gen_random_uuid(),r,pg_temp.actor(2),10,clock_timestamp()-interval '1 second');
 perform pg_temp.rs(12,'recover');
 assert exists(select 1 from receipt_security_private.body_reads where asset_id=r and state='expired');
 assert exists(select 1 from receipt_security_private.events where asset_id=r and kind='body_expired');
 assert (select state from receipt_security_private.assets where id=r)='failed';
 assert exists(select 1 from receipt_security_private.events where asset_id=r and kind='upload_expired');
 perform pg_temp.denied(format('select pg_temp.rs(12,%L,%L)','retry',r),'55000');
 perform pg_temp.denied(format('select pg_temp.rs(2,%L,%L,%L)','complete',r,jsonb_build_object('bytes',10,'sha256',repeat('a',64))),'55000');
end $$;
\echo PASS: expired upload fixtures are auditable and cannot be finalized


set local role authenticated;
select set_config('request.jwt.claim.sub','f2000000-0000-4000-8000-000000000001',true);
select pg_temp.denied($q$select * from receipt_security_private.assets$q$);
select pg_temp.denied($q$select public.receipt_security_command(pg_temp.actor(1),'lease')$q$);
select pg_temp.denied($q$select public.checkout_command_before_receipt_security(pg_temp.actor(1),'catalog')$q$);
select pg_temp.denied($q$select public.approve_pending_receipt_before_receipt_security('x',pg_temp.actor(1)::text,pg_temp.actor(12)::text)$q$);
do $$begin
 assert not exists(select 1 from public.verification_requests where id='synthetic-foundation-history');
 assert not exists(select 1 from storage.objects where bucket_id='receipts' and name='f2000000-0000-4000-8000-000000000001/historical.png');
 assert not exists(select 1 from storage.objects where bucket_id='receipt-safe-fixtures');
end $$;
reset role;
do $$declare r record;begin
 for r in select p.oid from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='receipt_security_private' loop
 assert not has_function_privilege('anon',r.oid,'EXECUTE');assert not has_function_privilege('authenticated',r.oid,'EXECUTE');assert not has_function_privilege('service_role',r.oid,'EXECUTE');
 end loop;
 assert not has_function_privilege('service_role','public.checkout_command_before_receipt_security(uuid,text,uuid,jsonb)','EXECUTE');
 assert not has_function_privilege('service_role','public.request_trust_pass_before_receipt_security(uuid,text)','EXECUTE');
end $$;
\echo PASS: private RLS/privilege boundary, legacy read policies and revoked financial bypasses
rollback;
