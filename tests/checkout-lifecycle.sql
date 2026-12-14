\set ON_ERROR_STOP on
begin;
\i /tmp/aerolearn-retail-fixture.sql
create function pg_temp.denied(q text,code text default '42501') returns void language plpgsql as $$begin
 begin execute q;exception when others then if sqlstate=code then return;else raise;end if;end;raise exception 'Unexpected success: %',q;end $$;
create function pg_temp.actor(n integer) returns uuid language sql immutable as $$select ('f2000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid$$;
create function pg_temp.call(n integer,a text,o uuid default null,p jsonb default '{}') returns jsonb language sql as $$select public.checkout_command(pg_temp.actor(n),a,o,p)$$;
create function pg_temp.receipt(n integer,o uuid,r uuid default gen_random_uuid()) returns uuid language plpgsql as $$declare x jsonb;begin
 x:=pg_temp.call(n,'reserve_receipt',o,jsonb_build_object('receiptId',r,'mime','image/png','bytes',50,'sha256',repeat('a',64)));
 insert into storage.objects(bucket_id,name) values('checkout-receipts',x->>'path');
 perform pg_temp.call(n,'finish_receipt',o,jsonb_build_object('receiptId',r));perform pg_temp.call(n,'submit',o,jsonb_build_object('receiptId',r));return r;end $$;
create function pg_temp.approve(o uuid,r uuid,ref text,amount integer default 800,d uuid default gen_random_uuid()) returns jsonb language sql as $$select pg_temp.call(12,'review',o,jsonb_build_object('receiptId',r,'decisionId',d,'decision','approve','transactionReference',ref,'verifiedAmount',amount))$$;
update public.users set data=data||'{"role":"admin"}' where id=pg_temp.actor(12)::text;
insert into checkout_private.payment_admins values(pg_temp.actor(12),true);
insert into checkout_private.accounts select pg_temp.actor(n),true from generate_series(1,12)n;
select pg_temp.denied($q$select pg_temp.call(1,'catalog')$q$);
update checkout_private.controls set enabled=true;
select pg_temp.call(12,'configure',null,'{"bankName":"Synthetic Test Bank","accountName":"Synthetic AeroLearn","accountNumber":"0000000000"}');
do $$declare o uuid:=gen_random_uuid();o2 uuid:=gen_random_uuid();r uuid;r2 uuid;d uuid:=gen_random_uuid();x jsonb;snap jsonb;v bigint;ex timestamptz;before_profile jsonb;i integer;begin
 assert jsonb_array_length(pg_temp.call(1,'catalog')->'plans')=4;
 perform pg_temp.denied(format('select pg_temp.call(1,%L)','queue'));
 x:=pg_temp.call(1,'create',o,'{"planId":"weekly","amount":1}');assert (x->>'amount')::integer=800 and (x->>'days')::integer=7;
 assert pg_temp.call(1,'create',o,'{"planId":"weekly"}')=x;
 assert (select count(*) from checkout_private.events where order_id=o)=1;
 snap:=x->'payment_snapshot';v:=(x->>'catalog_version')::bigint;
 perform pg_temp.call(12,'configure',null,'{"bankName":"Synthetic Replacement","accountName":"Synthetic New Version","accountNumber":"0000000000"}');
 update retail_private.catalog set amount=801 where id='weekly';
 assert pg_temp.call(1,'get',o)->'payment_snapshot'=snap;
 assert (pg_temp.call(1,'get',o)->>'amount')::integer=800;
 x:=pg_temp.call(1,'create',o2,'{"planId":"weekly"}');assert (x->>'catalog_version')::bigint>v and (x->>'amount')::integer=801;
 update retail_private.catalog set amount=800 where id='weekly';
 perform pg_temp.denied(format('select pg_temp.call(2,%L,%L)','get',o));
 perform pg_temp.denied(format('update checkout_private.orders set amount=1 where id=%L',o));
 perform pg_temp.denied(format('delete from checkout_private.orders where id=%L',o));
 assert pg_temp.call(1,'get',o)#>>'{access,tier}'='basic';
 r:=pg_temp.receipt(1,o);
 assert pg_temp.call(1,'get',o)->>'status'='pending_verification';
 assert pg_temp.call(1,'get',o)#>>'{access,tier}'='basic','Upload never grants access';
 perform pg_temp.call(1,'finish_receipt',o,jsonb_build_object('receiptId',r));
 perform pg_temp.call(1,'submit',o,jsonb_build_object('receiptId',r));
 assert (select count(*) from checkout_private.events where order_id=o and kind='receipt_ready')=1;
 perform pg_temp.denied(format('select pg_temp.call(1,%L,%L,%L)','claim_welcome',o,'{}'),'22023');
 perform pg_temp.denied(format('select pg_temp.approve(%L,%L,%L,1)',o,r,'synthetic-wrong-amount'),'22023');
 perform pg_temp.call(12,'review',o,jsonb_build_object('receiptId',r,'decisionId',gen_random_uuid(),'decision','reject','reason','Synthetic receipt is unreadable.'));
 assert pg_temp.call(1,'get',o)->>'status'='rejected';
 perform pg_temp.denied(format('select pg_temp.call(1,%L,%L,%L)','finish_receipt',o,jsonb_build_object('receiptId',r)),'22023');
 r2:=pg_temp.receipt(1,o);assert r<>r2;
 assert (select count(*) from checkout_private.receipts where order_id=o and state='ready')=2;
 perform pg_temp.denied(format('delete from checkout_private.receipts where id=%L',r));
 perform pg_temp.denied(format('delete from storage.objects where name=(select path from checkout_private.receipts where id=%L)',r));
 perform pg_temp.denied(format('select pg_temp.approve(%L,%L,%L)',o,r,'synthetic-stale'),'22023');
 x:=pg_temp.approve(o,r2,'synthetic-first',800,d);ex:=(x->>'granted_expires_at')::timestamptz;
 assert ex between clock_timestamp()+interval '6 days 23 hours' and clock_timestamp()+interval '7 days 1 minute';
 assert pg_temp.approve(o,r2,'  SYNTHETIC-FIRST ',800,d)=x;
 assert (select count(*) from retail_private.core_grants where checkout_order_id=o)=1;
 assert (select count(*) from checkout_private.decisions where order_id=o)=2;
 assert public.retail_context(pg_temp.actor(1))#>>'{entitlement,tier}'='pro';
 assert (public.retail_context(pg_temp.actor(1))#>>'{entitlement,questionLimit}')::integer=200;
 assert pg_temp.call(1,'claim_welcome',o)->>'celebrate'='true';assert pg_temp.call(1,'claim_welcome',o)->>'celebrate'='false';
 perform pg_temp.denied(format('update retail_private.core_grants set expires_at=expires_at+interval %L where checkout_order_id=%L','1 day',o));
 o2:=gen_random_uuid();perform pg_temp.call(1,'create',o2,'{"planId":"monthly"}');r:=pg_temp.receipt(1,o2);
 perform pg_temp.denied(format('select pg_temp.approve(%L,%L,%L,2500)',o2,r,'synthetic-first'),'23505');
 x:=pg_temp.approve(o2,r,'synthetic-renewal',2500);assert (x->>'granted_expires_at')::timestamptz=ex+interval '30 days';
 -- Renewals do not reset consumed allowances, balances, inventory or saves.
 o2:=gen_random_uuid();perform pg_temp.call(2,'create',o2,'{"planId":"weekly"}');
 perform public.start_retail_attempt(pg_temp.actor(2),gen_random_uuid(),'WAEC','["Economics"]','revision');
 select data into before_profile from public.users where id=pg_temp.actor(2)::text;
 r:=pg_temp.receipt(2,o2);perform pg_temp.approve(o2,r,'synthetic-existing-core');
 assert (select data from public.users where id=pg_temp.actor(2)::text)=before_profile;
 assert (public.retail_context(pg_temp.actor(2))->>'questionsUsed')::integer=8;
 assert jsonb_array_length(public.retail_saved(pg_temp.actor(2)))=1;
 perform pg_temp.denied(format('select pg_temp.call(3,%L,%L,%L)','create',gen_random_uuid(),'{"planId":"annual"}'),'22023');
 -- Pre-existing purchased access remains uncapped and extends from its expiry.
 update public.users set data=data||jsonb_build_object('subscription','monthly','proExpiresAt',clock_timestamp()+interval '10 days','coins',1234,'savedSyntheticHistory','retained') where id=pg_temp.actor(4)::text;
 select (data->>'proExpiresAt')::timestamptz into ex from public.users where id=pg_temp.actor(4)::text;
 o2:=gen_random_uuid();perform pg_temp.call(4,'create',o2,'{"planId":"weekly"}');r:=pg_temp.receipt(4,o2);x:=pg_temp.approve(o2,r,'synthetic-legacy');
 assert (x->>'granted_expires_at')::timestamptz=ex+interval '7 days';
 assert public.retail_context(pg_temp.actor(4))#>'{entitlement,questionLimit}'='null'::jsonb;
 assert (select data->>'coins'='1234' and data->>'savedSyntheticHistory'='retained' from public.users where id=pg_temp.actor(4)::text);
 perform pg_temp.denied(format('delete from checkout_private.decisions where order_id=%L',o));
 perform pg_temp.denied(format('update checkout_private.events set kind=%L where order_id=%L','tampered',o));
end $$;
-- A verified transaction is globally unique across retail and schools.
\i /tmp/aerolearn-licensing-fixture.sql
select set_config('request.jwt.claim.sub','b0000000-0000-4000-8000-000000000001',true);
do $$declare school uuid:='b1000000-0000-4000-8000-000000000001';cohort uuid:='b2000000-0000-4000-8000-000000000001';t uuid:=gen_random_uuid();o uuid:=gen_random_uuid();r uuid;begin
 perform public.institutional_licensing_command('draft_term',school,jsonb_build_object('id',t,'cohort_id',cohort,'starts_at',now(),'ends_at',now()+interval '30 days','seat_cap',2,'quoted_minor',10000,'renewal_of',null));
 perform pg_temp.denied(format('select public.institutional_licensing_command(%L,%L,%L)','approve_term',school,jsonb_build_object('id',t,'approval_ref',' synthetic-first ')),'23505');
 assert (select approval_ref is null from public.institutional_terms where id=t);
 perform public.institutional_licensing_command('approve_term',school,jsonb_build_object('id',t,'approval_ref','SYNTHETIC-SCHOOL-RESERVED'));
 perform pg_temp.call(5,'create',o,'{"planId":"weekly"}');r:=pg_temp.receipt(5,o);
 perform pg_temp.denied(format('select pg_temp.approve(%L,%L,%L)',o,r,'synthetic-school-reserved'),'23505');
 assert (select status='pending_verification' from checkout_private.orders where id=o);
 assert not has_function_privilege('authenticated','public.redeem_licence_code_before_checkout(text,text)','EXECUTE');
 assert not has_function_privilege('service_role','public.approve_pending_receipt_before_checkout(text,text,text)','EXECUTE');
end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub','f2000000-0000-4000-8000-000000000001',true);
select pg_temp.denied($q$select public.checkout_command('f2000000-0000-4000-8000-000000000001','catalog')$q$);
select pg_temp.denied($q$select * from checkout_private.orders$q$);
select pg_temp.denied($q$insert into checkout_private.payment_admins values(auth.uid(),true)$q$);
do $$begin assert not exists(select 1 from storage.objects where bucket_id='checkout-receipts'),'Browser storage access denied';end $$;
reset role;
set local role anon;
select pg_temp.denied($q$select public.checkout_command(null,'catalog')$q$);
reset role;
rollback;
