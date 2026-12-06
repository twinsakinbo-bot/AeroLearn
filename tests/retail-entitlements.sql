\set ON_ERROR_STOP on
begin;
\i /tmp/aerolearn-retail-fixture.sql
create function pg_temp.denied(q text,code text default '42501') returns void language plpgsql as $$begin
 begin execute q;exception when others then if sqlstate=code then return;else raise;end if;end;
 raise exception 'Unexpected success: %',q;end $$;
create function pg_temp.start(n integer,mode text default 'revision',id uuid default gen_random_uuid()) returns jsonb language sql as $$select public.start_retail_attempt(('f2000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,id,'WAEC','["Economics"]',mode)$$;
update public.practice_questions set data=data||'{"answerKey":"A","correct_answer":"A"}'||jsonb_build_object('options',(data->'options')||'{"correct_answer":"A"}') where id='retail-synthetic-001';
do $$ declare a jsonb;b jsonb; i integer;u uuid:='f2000000-0000-4000-8000-000000000001';begin
 assert jsonb_array_length(public.retail_catalog())=5;
 assert not exists(select 1 from retail_private.catalog where id in ('lifetime','jamb_sprint','waec_final','jamb_waec'));
 assert (select sum(amount) from retail_private.catalog)=22300;
 assert (select count(distinct (question_limit,mock_limit,mock_period)) from retail_private.catalog where id<>'basic')=1,'All paid durations have one core rule';
 a:=pg_temp.start(1);b:=pg_temp.start(1,'revision',(a->>'id')::uuid);
 assert not a#>'{questions,0}'?'answerKey' and not a#>'{questions,0,options}'?'correct_answer','Snapshot is a strict field/option allowlist';
 assert a=b,'Idempotent retry identical';assert (public.retail_context(u)->>'questionsUsed')::integer=8;
 perform pg_temp.start(1);a:=pg_temp.start(1);
 assert jsonb_array_length(a->'questions')=4,'20th item: only four remaining';
 perform pg_temp.denied('select pg_temp.start(1)','54000');
 assert (public.retail_context(u)->>'questionsUsed')::integer=20;
 assert (select count(*) from retail_private.attempts where user_id=u)=3,'Rejected starts leave no partial attempt';
 -- A new attempt using already saved questions is free when those are all that
 -- remain in the approved bank. Resume never depends on current bank contents.
 update public.practice_questions set data=data||'{"publicationStatus":"draft"}' where id like 'retail-synthetic-%' and id>'retail-synthetic-020';
 perform pg_temp.start(1);assert (public.retail_context(u)->>'questionsUsed')::integer=20;
 update public.practice_questions set data=data||'{"publicationStatus":"approved"}' where id like 'retail-synthetic-%';
 a:=pg_temp.start(1,'full');perform pg_temp.start(1,'full',(a->>'id')::uuid);
 perform pg_temp.denied('select pg_temp.start(1,''full'')','54000');
 assert (public.retail_context(u)->>'mocksUsed')::integer=1;
 -- Core Pro 200/201 boundary and separate three full starts.
 for i in 1..25 loop perform pg_temp.start(2);end loop;
 assert (public.retail_context('f2000000-0000-4000-8000-000000000002')->>'questionsUsed')::integer=200;
 perform pg_temp.denied('select pg_temp.start(2)','54000');
 for i in 1..3 loop perform pg_temp.start(2,'full');end loop;
 perform pg_temp.denied('select pg_temp.start(2,''full'')','54000');
 -- Expiry does not erase history, reset counters or invalidate the same attempt.
 a:=pg_temp.start(4);
 -- Simulate a normalized pre-P2 snapshot retaining legacy top-level aliases.
 update mock_private.attempts set questions=(select jsonb_agg(q||'{"answerKey":"A","correct_answer":"A","correctOption":"A","answer":"A"}') from jsonb_array_elements(questions) q) where id=(a->>'id')::uuid;
 assert not (public.retail_saved('f2000000-0000-4000-8000-000000000004',(a->>'id')::uuid)#>'{questions,0}')?'answerKey';
 assert not (public.retail_saved('f2000000-0000-4000-8000-000000000004',(a->>'id')::uuid)#>'{questions,0}')?'correct_answer';
 assert not (public.retail_saved('f2000000-0000-4000-8000-000000000004',(a->>'id')::uuid)#>'{questions,0}')?'answer';
 insert into retail_private.core_grants(user_id,plan_id,starts_at,expires_at,source) values('f2000000-0000-4000-8000-000000000004','weekly',now()-interval '8 days',now()-interval '1 day','synthetic_preview');
 assert public.retail_context('f2000000-0000-4000-8000-000000000004')#>>'{entitlement,tier}'='basic';
 assert (pg_temp.start(4,'revision',(a->>'id')::uuid)->>'id')=a->>'id';
 assert jsonb_array_length(public.retail_saved('f2000000-0000-4000-8000-000000000004'))=1;
 -- Existing paid/permanent rights always take precedence over new caps.
 for i in 1..4 loop perform pg_temp.start(3,'full');end loop;
 assert public.retail_context('f2000000-0000-4000-8000-000000000003')#>>'{entitlement,grandfathered}'='true';
 assert public.retail_context('f2000000-0000-4000-8000-000000000003')#>'{entitlement,questionLimit}'='null'::jsonb;
 perform pg_temp.denied(format('select public.retail_saved(%L,%L)','f2000000-0000-4000-8000-000000000002',a->>'id'));
 -- Forged legacy history never enters verified activity history.
 insert into public.quiz_results(id,data) values('retail-forged','{"userId":"f2000000-0000-4000-8000-000000000004","source":"practice","score":999}');
 assert jsonb_array_length(public.retail_saved('f2000000-0000-4000-8000-000000000004'))=1;
end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub','f2000000-0000-4000-8000-000000000001',true);
do $$begin
 assert (select count(*) from public.practice_questions)=0,'Direct bank cannot bypass delivery';
 assert (select count(*) from public.mock_question_bank)=0;
 assert (select count(*) from public.doc_query('practice_questions'))=0,'Generic RPC cannot bypass delivery';
 assert (select count(*) from public.lessons where id like 'retail-%')=1,'Basic sees approved sample only';
end $$;
select pg_temp.denied($q$select public.start_retail_attempt('f2000000-0000-4000-8000-000000000001',gen_random_uuid(),'WAEC','["Economics"]','full')$q$);
select pg_temp.denied($q$select public.retail_context('f2000000-0000-4000-8000-000000000002')$q$);
select pg_temp.denied($q$update retail_private.daily_usage set questions=0$q$);
select pg_temp.denied($q$select public.start_mock_attempt_legacy('f2000000-0000-4000-8000-000000000001','WAEC','["Economics"]','revision','[]',true,gen_random_uuid())$q$);
reset role;
select pg_temp.denied($q$select public.retail_reward('f2000000-0000-4000-8000-000000000001','lesson','{"lesson":"retail-full"}')$q$);
-- Anonymous access cannot be used to recover the blocked full lesson/bank.
set local role anon;
do $$begin assert (select count(*) from public.practice_questions)=0;assert (select count(*) from public.lessons where id like 'retail-%')=1;end $$;
reset role;
-- Same account sees Pro-only lesson while granted; verified completion survives
-- expiry, but an unread full lesson never becomes an entitlement by client claim.
select public.retail_reward('f2000000-0000-4000-8000-000000000002','lesson','{"lesson":"retail-full"}');
update retail_private.core_grants set expires_at=now()-interval '1 second',starts_at=now()-interval '2 days' where user_id='f2000000-0000-4000-8000-000000000002';
set local role authenticated;
select set_config('request.jwt.claim.sub','f2000000-0000-4000-8000-000000000002',true);
do $$begin assert (select count(*) from public.lessons where id='retail-full')=1,'Verified completed lesson remains readable after expiry';end $$;
reset role;
-- WAT boundaries are independent of the database/session timezone.
-- A real legacy completion is retained even when the new curated library has
-- not retrospectively certified that legacy lesson. No new sample is published.
select set_config('request.jwt.claim.sub','',true);
update public.users set data=data||jsonb_build_object('subscription','monthly','proExpiresAt',now()+interval '1 day') where id='f2000000-0000-4000-8000-000000000010';
select public.retail_reward('f2000000-0000-4000-8000-000000000010','lesson','{"lesson":"retail-uncurated"}');
update public.users set data=data||jsonb_build_object('proExpiresAt',now()-interval '1 day') where id='f2000000-0000-4000-8000-000000000010';
set local role authenticated;
select set_config('request.jwt.claim.sub','f2000000-0000-4000-8000-000000000010',true);
do $$begin assert (select count(*) from public.lessons where id='retail-uncurated')=1,'Legitimate previous legacy completion remains readable';end $$;
reset role;
set local timezone='Pacific/Honolulu';
do $$begin
 assert retail_private.wat_day('2026-11-29 22:59:59+00')='2026-11-29';
 assert retail_private.wat_day('2026-11-29 23:00:00+00')='2026-11-30';
 assert retail_private.wat_week('2026-11-29 23:00:00+00')='2026-11-30';
end $$;
-- School learners never acquire a retail entitlement from school membership.
insert into public.institutions(id,name) values('f2100000-0000-4000-8000-000000000001','Synthetic retail-isolation school');
insert into public.institution_memberships(institution_id,user_id,role,alias) values('f2100000-0000-4000-8000-000000000001','f2000000-0000-4000-8000-000000000005','learner','Synthetic_learner');
do $$begin assert public.retail_context('f2000000-0000-4000-8000-000000000005')->>'enabled'='false';end $$;
select pg_temp.denied($q$select pg_temp.start(5)$q$);
-- Even the owner of a trusted snapshot cannot access it through the new
-- formative saved-attempt endpoint or list. Shared assessments remain disabled.
select set_config('request.jwt.claim.sub','',true);
insert into mock_private.attempts(id,user_id,exam,subjects,mode,questions,duration_seconds)
 values('f2200000-0000-4000-8000-000000000001','f2000000-0000-4000-8000-000000000001','WAEC','["Economics"]','trusted','[{"id":"synthetic-protected-key","correctAnswer":"D","explanation":"Synthetic protected explanation"}]',60);
select pg_temp.denied($q$select public.retail_saved('f2000000-0000-4000-8000-000000000001','f2200000-0000-4000-8000-000000000001')$q$);
do $$begin assert not public.retail_saved('f2000000-0000-4000-8000-000000000001') @> '[{"id":"f2200000-0000-4000-8000-000000000001"}]';end $$;
-- Counter outage raises, rather than inventing zero usage.
alter table retail_private.daily_usage rename to daily_usage_unavailable;
select pg_temp.denied($q$select public.retail_context('f2000000-0000-4000-8000-000000000001')$q$,'42P01');
alter table retail_private.daily_usage_unavailable rename to daily_usage;
update retail_private.controls set enabled=false;
do $$begin assert public.retail_context('f2000000-0000-4000-8000-000000000001')->>'enabled'='false';end $$;
\echo 'Retail preview: catalog, 20/21 and 200/201, mock quotas, idempotency, expiry, verified history, legacy rights, RLS/direct-RPC closure, lesson reward bypass, WAT and school isolation passed.'
rollback;
