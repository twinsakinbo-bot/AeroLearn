-- Synthetic adults only. Roll back every row and control change.
begin;
create function pg_temp.expect_error(q text, expected text) returns void language plpgsql as $$
begin
 begin execute q;exception when others then if sqlstate=expected then return;end if;raise;end;
 raise exception 'Expected % for %',expected,q;
end $$;
create function pg_temp.assert(ok boolean,msg text) returns void language plpgsql as $$begin if ok is distinct from true then raise exception '%',msg;end if;end$$;
select pg_temp.assert(not (select enabled from school_partnership.controls),'preview defaults off');
select pg_temp.expect_error($q$select public.school_demo_submit(gen_random_uuid(),'Synthetic School','teacher','adult@school.example.invalid',null,true,repeat('a',64))$q$,'55000');
update school_partnership.controls set enabled=true;
update institutional_private.controls set enabled=true;
insert into auth.users(id,email) values('ca000000-0000-4000-8000-000000000001','operator@synthetic.example.invalid'),('ca000000-0000-4000-8000-000000000002','staff@synthetic.example.invalid');
insert into institutional_private.operators(user_id) values('ca000000-0000-4000-8000-000000000001');
select pg_temp.assert(not has_function_privilege('anon','public.school_demo_submit(uuid,text,text,text,timestamptz,boolean,text)','execute'),'anon submission RPC denied');
select pg_temp.assert(not has_function_privilege('authenticated','public.school_demo_submit(uuid,text,text,text,timestamptz,boolean,text)','execute'),'client submission RPC denied');
select pg_temp.assert(has_function_privilege('service_role','public.school_demo_submit(uuid,text,text,text,timestamptz,boolean,text)','execute'),'server submit only');
select pg_temp.assert(not has_schema_privilege('authenticated','school_partnership','usage') and not has_schema_privilege('anon','school_partnership','usage') and not has_schema_privilege('service_role','school_partnership','usage'),'private schema no direct clients or service reads');
select pg_temp.assert((select bool_and(c.relrowsecurity) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='school_partnership' and c.relkind='r'),'RLS every private table');
set local role anon;
select pg_temp.expect_error('select * from school_partnership.requests','42501');
select pg_temp.expect_error('select public.school_demo_review(0)','42501');
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','ca000000-0000-4000-8000-000000000002',true);
select pg_temp.expect_error('select public.school_demo_review(0)','42501');
select pg_temp.expect_error($q$select public.school_demo_delete('ca100000-0000-4000-8000-000000000001')$q$,'42501');
select pg_temp.expect_error('update school_partnership.controls set enabled=true','42501');
reset role;
-- SQL boundary validation is independent from the Next route, including direct service RPCs.
select pg_temp.expect_error($q$select public.school_demo_submit(gen_random_uuid(),'Synthetic School','learner','adult@school.example.invalid',null,true,repeat('a',64))$q$,'22023');
select pg_temp.expect_error($q$select public.school_demo_submit(gen_random_uuid(),'<script>School</script>','teacher','adult@school.example.invalid',null,true,repeat('a',64))$q$,'22023');
select pg_temp.expect_error($q$select public.school_demo_submit(gen_random_uuid(),'Synthetic School','teacher','ADULT@GMAIL.COM',null,true,repeat('a',64))$q$,'22023');
select pg_temp.expect_error($q$select public.school_demo_submit(gen_random_uuid(),'Synthetic School','teacher','adult@school.example.invalid',null,false,repeat('a',64))$q$,'22023');
select pg_temp.expect_error($q$select public.school_demo_submit(gen_random_uuid(),'Synthetic School','teacher','adult@school.example.invalid','infinity',true,repeat('a',64))$q$,'22023');
select pg_temp.expect_error($q$select public.school_demo_submit(gen_random_uuid(),'Synthetic School','teacher','adult@school.example.invalid',now()-interval '1 minute',true,repeat('a',64))$q$,'22023');
select pg_temp.expect_error($q$select public.school_demo_submit(gen_random_uuid(),'Synthetic School','teacher','adult@school.example.invalid',null,true,'192.0.2.44')$q$,'22023');
set local role service_role;
select public.school_demo_submit('ca100000-0000-4000-8000-000000000001',' Synthetic   School A ','teacher',' Adult@School.Example.Invalid ',null,true,repeat('a',64));
select public.school_demo_submit('ca100000-0000-4000-8000-000000000001','Synthetic School A','teacher','adult@school.example.invalid',null,true,repeat('b',64));
reset role;
select pg_temp.assert((select count(*)=1 from school_partnership.requests),'idempotent retry creates one request');
select pg_temp.assert((select sum(hits)=3 from school_partnership.counters),'retry consumes no extra counters');
select pg_temp.assert((select school='Synthetic School A' and email='adult@school.example.invalid' and mode='dry-run' from school_partnership.requests),'canonical bounded content and mode');
select pg_temp.expect_error($q$select public.school_demo_submit('ca100000-0000-4000-8000-000000000001','Different School','teacher','adult@school.example.invalid',null,true,repeat('a',64))$q$,'23505');
-- Rotating network IDs cannot bypass a mailbox cap; rejection rolls back all counters.
select public.school_demo_submit(gen_random_uuid(),'Synthetic School','teacher','adult@school.example.invalid',null,true,repeat('b',64));
select public.school_demo_submit(gen_random_uuid(),'Synthetic School','teacher','adult@school.example.invalid',null,true,repeat('c',64));
select pg_temp.expect_error($q$select public.school_demo_submit(gen_random_uuid(),'Synthetic School','teacher','ADULT@SCHOOL.EXAMPLE.INVALID',null,true,repeat('d',64))$q$,'54000');
select pg_temp.assert(not exists(select 1 from school_partnership.counters where key like 'network:'||repeat('d',64)||':%'),'rejection has no partial counter');
-- Network cap across different mailboxes and schools.
truncate school_partnership.counters;
do $$begin for i in 1..5 loop perform public.school_demo_submit(gen_random_uuid(),'Synthetic School '||i,'principal','adult'||i||'@school.example.invalid',null,true,repeat('e',64));end loop;end$$;
select pg_temp.expect_error($q$select public.school_demo_submit(gen_random_uuid(),'Other School','teacher','other@school.example.invalid',null,true,repeat('e',64))$q$,'54000');
-- Global cap also survives arbitrary network/mailbox rotation.
truncate school_partnership.counters;
set local timezone='Pacific/Honolulu';
do $$begin for i in 1..50 loop perform public.school_demo_submit(gen_random_uuid(),'Synthetic School '||i,'administrator','global'||i||'@school.example.invalid',null,true,lpad(to_hex(i),64,'0'));end loop;end$$;
select pg_temp.expect_error($q$select public.school_demo_submit(gen_random_uuid(),'Last School','teacher','last@school.example.invalid',null,true,repeat('f',64))$q$,'54000');
select pg_temp.assert(exists(select 1 from school_partnership.counters where key='global:'||to_char(clock_timestamp() at time zone 'Africa/Lagos','YYYYMMDD') and hits=50),'daily quotas explicitly WAT, independent of session timezone');
-- Operator projection is bounded, contains no network hashes, and revokes on the same identity.
set local role authenticated;
select set_config('request.jwt.claim.sub','ca000000-0000-4000-8000-000000000001',true);
select pg_temp.assert(jsonb_array_length(public.school_demo_review(0)->'requests')=25,'bounded first page');
select pg_temp.assert((public.school_demo_review(0)->>'has_more')::boolean,'more pages reported');
select pg_temp.assert(position('network' in public.school_demo_review(0)::text)=0,'no network telemetry in review');
select pg_temp.expect_error('select public.school_demo_review(1526)','22023');
select public.school_demo_delete('ca100000-0000-4000-8000-000000000001');
select public.school_demo_delete('ca100000-0000-4000-8000-000000000001');
reset role;
select pg_temp.assert((select count(*)=1 from school_partnership.audit),'delete retries audited once without contacts');
select pg_temp.expect_error($q$select public.school_demo_submit('ca100000-0000-4000-8000-000000000001','Synthetic School A','teacher','adult@school.example.invalid',null,true,repeat('a',64))$q$,'23505');
update institutional_private.operators set active=false where user_id='ca000000-0000-4000-8000-000000000001';
set local role authenticated;
select pg_temp.expect_error('select public.school_demo_review(0)','42501');
select pg_temp.expect_error($q$select public.school_demo_delete('ca100000-0000-4000-8000-000000000001')$q$,'42501');
reset role;
update school_partnership.requests set expires_at=clock_timestamp()-interval '1 day';
update school_partnership.audit set occurred_at=clock_timestamp()-interval '91 days';
update school_partnership.deleted_ids set expires_at=clock_timestamp()-interval '1 day';
select public.school_demo_purge();
select pg_temp.assert(not exists(select 1 from school_partnership.requests) and not exists(select 1 from school_partnership.audit) and not exists(select 1 from school_partnership.deleted_ids),'explicit retention physically removes expired request contacts and metadata');
rollback;
\echo 'School partnership security passed: default-off, server-only fixed quotas, WAT windows, idempotency, bounded operator review, immediate revocation, deletion/tombstones and retention. Dry-run only.'
