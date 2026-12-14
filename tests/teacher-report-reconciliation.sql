-- Independent fixture ledger: expected totals are hand reconciled, not produced
-- by the activity command/grader under test. Disposable DB only, all rolled back.
\set ON_ERROR_STOP on
begin;
\i /tmp/aerolearn-licensing-fixture.sql
set local timezone='Pacific/Honolulu';
update institutional_reporting.controls set enabled=true;
insert into public.institution_memberships(institution_id,id,user_id,role,alias) values('b1000000-0000-4000-8000-000000000001','b3000000-0000-4000-8000-000000000008','b0000000-0000-4000-8000-000000000008','learner','Independent_8');
insert into institutional_private.protected_learners values('b0000000-0000-4000-8000-000000000008');
insert into public.cohort_memberships values('b1000000-0000-4000-8000-000000000001','b2000000-0000-4000-8000-000000000001','b3000000-0000-4000-8000-000000000008');
create function pg_temp.report_fixture_day() returns date language sql stable as $$select (now() at time zone 'Africa/Lagos')::date-2$$;
insert into public.institutional_terms(institution_id,id,cohort_id,starts_at,ends_at,seat_cap,quoted_minor,state,approval_ref,approved_by,approved_at,created_by)
 values('b1000000-0000-4000-8000-000000000001','c4000000-0000-4000-8000-000000000001','b2000000-0000-4000-8000-000000000001',now()-interval '10 days',now()+interval '10 days',3,0,'active','REPORT-INDEPENDENT','b0000000-0000-4000-8000-000000000001',now()-interval '9 days','b0000000-0000-4000-8000-000000000001');
insert into public.institutional_seats(institution_id,id,term_id,state) select 'b1000000-0000-4000-8000-000000000001',('c5000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'c4000000-0000-4000-8000-000000000001','assigned' from generate_series(4,6)n;
insert into public.institutional_grants(institution_id,term_id,seat_id,membership_id,user_id,created_at) select 'b1000000-0000-4000-8000-000000000001','c4000000-0000-4000-8000-000000000001',('c5000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,('b3000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,('b0000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,now()-interval '8 days' from generate_series(4,6)n;
insert into institutional_reporting.programs(institution_id,id,cohort_id,term_id,opens_at,closes_at,created_at,created_by,request_hash)
 values('b1000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000001','b2000000-0000-4000-8000-000000000001','c4000000-0000-4000-8000-000000000001',(pg_temp.report_fixture_day()-1)::timestamp at time zone 'Africa/Lagos',(pg_temp.report_fixture_day()+2)::timestamp at time zone 'Africa/Lagos',(pg_temp.report_fixture_day()-1)::timestamp at time zone 'Africa/Lagos','b0000000-0000-4000-8000-000000000001','independent-fixture');
insert into institutional_reporting.activities(institution_id,program_id,cohort_id,id,slot,title,exam,subject,questions,content_hash)
 select 'b1000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000001','b2000000-0000-4000-8000-000000000001',('c2000000-0000-4000-8000-'||lpad(slot::text,12,'0'))::uuid,slot,'Independent activity '||slot,'WAEC','economics',
  (select jsonb_agg(jsonb_build_object('id','fixture-'||slot||'-'||n,'question','Software fixture, not curriculum','options',jsonb_build_object('A','Correct','B','B','C','C','D','D'),'correctAnswer','A','explanation','Synthetic explanation','source','Independent synthetic fixture')) from generate_series(1,5)n),'independent-'||slot from generate_series(1,2)slot;
insert into institutional_reporting.participants(institution_id,program_id,cohort_id,id,user_id,alias,enrolled_at)
 select 'b1000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000001','b2000000-0000-4000-8000-000000000001',('c3000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,('b0000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'Independent_'||n,(pg_temp.report_fixture_day()-1)::timestamp at time zone 'Africa/Lagos' from unnest(array[4,5,6,8])n;
insert into institutional_reporting.invitations(institution_id,program_id,participant_id,actor_id,invited_at)
 select 'b1000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000001',('c3000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'b0000000-0000-4000-8000-000000000001',((pg_temp.report_fixture_day()-1)::timestamp at time zone 'Africa/Lagos')+interval '1 minute' from unnest(array[4,5,8])n;
-- Four completed records, one unfinished attempt. Boundary times are WAT-midnight
-- minus one second, exactly midnight, next midnight minus one second, next midnight.
insert into institutional_reporting.attempts(institution_id,program_id,activity_id,participant_id,id,started_at)
 select 'b1000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000001',('c2000000-0000-4000-8000-'||lpad(slot::text,12,'0'))::uuid,('c3000000-0000-4000-8000-'||lpad(learner::text,12,'0'))::uuid,('c6000000-0000-4000-8000-'||lpad(attempt::text,12,'0'))::uuid,(pg_temp.report_fixture_day()-1)::timestamp at time zone 'Africa/Lagos'
 from (values(4,1,1),(4,2,2),(5,1,3),(6,1,4),(6,2,5))f(learner,slot,attempt);
insert into institutional_reporting.submissions(institution_id,program_id,activity_id,participant_id,attempt_id,submitted_at,answers,score,total)
 select a.institution_id,a.program_id,a.activity_id,a.participant_id,a.id,
  case n when 1 then pg_temp.report_fixture_day()::timestamp at time zone 'Africa/Lagos'-interval '1 second' when 2 then pg_temp.report_fixture_day()::timestamp at time zone 'Africa/Lagos' when 3 then (pg_temp.report_fixture_day()+1)::timestamp at time zone 'Africa/Lagos' else (pg_temp.report_fixture_day()+1)::timestamp at time zone 'Africa/Lagos'-interval '1 second' end,
  (select jsonb_object_agg('fixture-'||(case when n=2 then 2 else 1 end)||'-'||item,case when item<=(case n when 1 then 5 when 2 then 3 when 3 then 2 else 4 end) then 'A' else 'B' end) from generate_series(1,5)item),case n when 1 then 5 when 2 then 3 when 3 then 2 else 4 end,5
 from generate_series(1,4)n join institutional_reporting.attempts a on a.id=('c6000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid;
-- Withdraw after completion. Original enrollment and immutable completion remain.
delete from public.cohort_memberships where institution_id='b1000000-0000-4000-8000-000000000001' and membership_id='b3000000-0000-4000-8000-000000000005';
update public.institution_memberships set active=false,alias=null where institution_id='b1000000-0000-4000-8000-000000000001' and id='b3000000-0000-4000-8000-000000000005';
insert into public.quiz_results(id,data) values('independent-forged','{"userId":"b0000000-0000-4000-8000-000000000008","source":"mock_verified","score":999,"totalQuestions":999}');
update public.users set data=data||'{"xp":999999,"totalQuestionsCorrect":999999}' where id='b0000000-0000-4000-8000-000000000008';
set local role authenticated;
select set_config('request.jwt.claim.sub','b0000000-0000-4000-8000-000000000003',true);
do $$declare r jsonb;expected jsonb;begin
 r:=public.institutional_cohort_report('b1000000-0000-4000-8000-000000000001','b2000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000001',pg_temp.report_fixture_day());
 expected:='{"enrolled":4,"currently_enrolled":3,"withdrawn":1,"invited":3,"invitation_not_recorded":1,"activated":3,"currently_activated":2,"active":2,"completed_at_least_one":3,"completed_exactly_one":2,"completed_both":1,"completed_both_current":1,"completed_both_active":1,"completed_none":1,"pending_all":4,"pending_current":3}';
 assert r->'counts'=expected,format('Expected %s; actual %s',expected,r->'counts');
 assert r->'subjects'='[{"subject":"economics","submissions":4,"learners":3,"correct":14,"items":20,"percentage":70.0}]'::jsonb;
 assert jsonb_array_length(r->'learners')=4;
 assert (r#>>'{period,starts_at}')::timestamptz=pg_temp.report_fixture_day()::timestamp at time zone 'Africa/Lagos';
 assert (r#>>'{period,ends_at}')::timestamptz=(pg_temp.report_fixture_day()+1)::timestamp at time zone 'Africa/Lagos';
 assert (public.institutional_cohort_report('b1000000-0000-4000-8000-000000000001','b2000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000001',pg_temp.report_fixture_day()+1)#>>'{counts,active}')::int=1;
 assert (public.institutional_cohort_report('b1000000-0000-4000-8000-000000000001','b2000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000001',pg_temp.report_fixture_day()+10)#>>'{counts,active}')::int=0;
 assert not (r::text ~ 'correctAnswer|explanation|user_id|email|displayName|photoURL');
end $$;
reset role;
-- Deleted historical enrollments extend the original denominator beyond one page.
insert into institutional_reporting.participants(institution_id,program_id,cohort_id,user_id,alias,enrolled_at)
 select 'b1000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000001','b2000000-0000-4000-8000-000000000001',('c9000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'Archived_'||lpad(n::text,3,'0'),(pg_temp.report_fixture_day()-1)::timestamp at time zone 'Africa/Lagos' from generate_series(1,51)n;
set local role authenticated;
select set_config('request.jwt.claim.sub','b0000000-0000-4000-8000-000000000003',true);
do $$declare r jsonb;r2 jsonb;begin
 r:=public.institutional_cohort_report('b1000000-0000-4000-8000-000000000001','b2000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000001',pg_temp.report_fixture_day(),0);
 r2:=public.institutional_cohort_report('b1000000-0000-4000-8000-000000000001','b2000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000001',pg_temp.report_fixture_day(),50);
 assert r->'counts'=r2->'counts';assert (r->>'total')::int=55;assert jsonb_array_length(r->'learners')=50;assert jsonb_array_length(r2->'learners')=5;
 assert (r#>>'{counts,pending_all}')::int=106;assert (r#>>'{counts,withdrawn}')::int=52;
end $$;
reset role;
insert into institutional_reporting.participants(institution_id,program_id,cohort_id,user_id,alias,enrolled_at)
 select 'b1000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000001','b2000000-0000-4000-8000-000000000001',('c8000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'Capacity_'||n,(pg_temp.report_fixture_day()-1)::timestamp at time zone 'Africa/Lagos' from generate_series(1,5000)n;
set local role authenticated;
select set_config('request.jwt.claim.sub','b0000000-0000-4000-8000-000000000003',true);
do $$ begin
 begin perform public.institutional_cohort_report('b1000000-0000-4000-8000-000000000001','b2000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000001');exception when program_limit_exceeded then return;end;
 raise exception 'Oversized cohort returned misleading partial totals';
end $$;
reset role;
rollback;
\echo 'Independent reconciliation passed: 4 enrolled, 3 current, 1 withdrawn, 3 activated, 2 active, 1 both, 2 exactly-one, 14/20 formative; WAT boundaries and 55-row pagination reconcile.'
