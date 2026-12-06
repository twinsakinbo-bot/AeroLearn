\set ON_ERROR_STOP on
begin;
\i /tmp/aerolearn-ai-cost-fixture.sql
set local timezone='Pacific/Honolulu';
create function pg_temp.reserve_cost(event uuid,actor uuid default 'b0000000-0000-4000-8000-000000000008',org uuid default null,term uuid default null,model text default 'stub-ok',feature text default 'tutor') returns jsonb language sql as $$select public.ai_cost_reserve(actor,org,term,false,event,feature,'stub',model,'chat',100,200,0,10)$$;
create function pg_temp.transition_cost(event uuid,action text,units jsonb default '{}',actor uuid default 'b0000000-0000-4000-8000-000000000008') returns jsonb language plpgsql as $$declare result jsonb;begin result:=public.ai_cost_transition(event,action,actor,null,null,false,units);if action='dispatch' and (result->>'dispatch')::boolean then perform public.ai_cost_transition(event,'observe',actor,null,null,false,'{"model_evidence":{"body-model":"stub-ok"}}');end if;return result;end $$;
-- 1000 full-context input + 10 output*2 = 1020 micros, not prompt length.
select pg_temp.reserve_cost('e3000000-0000-4000-8000-000000000001');
select pg_temp.reserve_cost('e3000000-0000-4000-8000-000000000001');
do $$begin
 assert (select count(*)=1 from ai_finance.events);
 assert (select reserved=1020 and in_flight=1 from ai_finance.term_counters where policy_id='e1000000-0000-4000-8000-000000000001');
 assert (select day=(clock_timestamp() at time zone 'Africa/Lagos')::date from ai_finance.events limit 1);
 begin perform pg_temp.reserve_cost('e3000000-0000-4000-8000-000000000001',model=>'stub-backup');raise exception 'Identity conflict accepted';exception when unique_violation then null;end;
 begin perform pg_temp.reserve_cost(gen_random_uuid(),model=>'unknown');raise exception 'Unknown price accepted';exception when insufficient_privilege then null;end;
 begin perform pg_temp.reserve_cost(gen_random_uuid(),'b0000000-0000-4000-8000-000000000004');raise exception 'Protected learner accepted';exception when insufficient_privilege then null;end;
 begin perform pg_temp.reserve_cost(gen_random_uuid(),'b0000000-0000-4000-8000-000000000003');raise exception 'Missing school context accepted';exception when insufficient_privilege then null;end;
 begin perform pg_temp.reserve_cost(gen_random_uuid(),'b0000000-0000-4000-8000-000000000003','b1000000-0000-4000-8000-000000000002','e0000000-0000-4000-8000-000000000001');raise exception 'Cross-school accepted';exception when insufficient_privilege then null;end;
 begin perform public.ai_cost_reserve('b0000000-0000-4000-8000-000000000008',null,null,false,gen_random_uuid(),'tutor','stub','stub-ok','chat',6000,200,0,10);raise exception 'Input limit bypass';exception when invalid_parameter_value then null;end;
 begin perform public.ai_cost_reserve('b0000000-0000-4000-8000-000000000008',null,null,false,gen_random_uuid(),'tutor','stub','stub-ok','chat',100,200,0,101);raise exception 'Output limit bypass';exception when invalid_parameter_value then null;end;
end $$;
select pg_temp.transition_cost('e3000000-0000-4000-8000-000000000001','dispatch');
do $$begin assert (pg_temp.transition_cost('e3000000-0000-4000-8000-000000000001','dispatch')->>'dispatch')::boolean=false;
 begin perform pg_temp.transition_cost('e3000000-0000-4000-8000-000000000001','release');raise exception 'Dispatched release accepted';exception when insufficient_privilege then null;end;
end $$;
select pg_temp.transition_cost('e3000000-0000-4000-8000-000000000001','settle','{"input":80,"output":10,"cached":10}');
select pg_temp.transition_cost('e3000000-0000-4000-8000-000000000001','settle','{"input":80,"output":10,"cached":10}');
do $$begin
 assert (select reserved=0 and settled=95 and in_flight=0 from ai_finance.term_counters where policy_id='e1000000-0000-4000-8000-000000000001');
 assert (select count(*)=1 from ai_finance.settlements);
 begin perform pg_temp.transition_cost('e3000000-0000-4000-8000-000000000001','settle','{"input":81,"output":10,"cached":10}');raise exception 'Different settlement accepted';exception when unique_violation then null;end;
 begin update ai_finance.prices set input_rate=0;raise exception 'Rate mutated';exception when insufficient_privilege then null;end;
end $$;
-- Cancellation before dispatch releases, but still consumes a reservation attempt.
select pg_temp.reserve_cost('e3000000-0000-4000-8000-000000000002');
select pg_temp.transition_cost('e3000000-0000-4000-8000-000000000002','release');
select pg_temp.transition_cost('e3000000-0000-4000-8000-000000000002','release');
-- Missing usage/timeouts retain liability and block attempted free retry.
select pg_temp.reserve_cost('e3000000-0000-4000-8000-000000000003');
select pg_temp.transition_cost('e3000000-0000-4000-8000-000000000003','dispatch');
select pg_temp.transition_cost('e3000000-0000-4000-8000-000000000003','uncertain','{"outcome":"missing_usage"}');
update ai_finance.policies set daily_micros=2000 where id='e1000000-0000-4000-8000-000000000001';
do $$begin
 begin perform pg_temp.reserve_cost(gen_random_uuid());raise exception 'Held uncertainty bypassed';exception when program_limit_exceeded then null;end;
 assert (select reserved=1020 and settled=95 from ai_finance.term_counters where policy_id='e1000000-0000-4000-8000-000000000001');
end $$;
-- Live model revocation after reservation prevents dispatch, but permits release.
update ai_finance.policies set daily_micros=10000 where id='e1000000-0000-4000-8000-000000000001';
select pg_temp.reserve_cost('e3000000-0000-4000-8000-000000000004');
update ai_finance.approved_models set enabled=false where policy_id='e1000000-0000-4000-8000-000000000001';
do $$begin begin perform pg_temp.transition_cost('e3000000-0000-4000-8000-000000000004','dispatch');raise exception 'Revoked model dispatched';exception when insufficient_privilege then null;end;end $$;
select pg_temp.transition_cost('e3000000-0000-4000-8000-000000000004','release');
update ai_finance.approved_models set enabled=true where policy_id='e1000000-0000-4000-8000-000000000001';
update ai_finance.policies set learner_daily_calls=4 where id='e1000000-0000-4000-8000-000000000001';
do $$begin begin perform pg_temp.reserve_cost(gen_random_uuid());raise exception 'Per-account call quota bypass';exception when program_limit_exceeded then null;end;end $$;
update ai_finance.policies set learner_daily_calls=20,learner_daily_micros=1000 where id='e1000000-0000-4000-8000-000000000001';
do $$begin begin perform pg_temp.reserve_cost(gen_random_uuid());raise exception 'Per-account monetary quota bypass';exception when program_limit_exceeded then null;end;end $$;
update ai_finance.policies set learner_daily_micros=10000,term_micros=1000 where id='e1000000-0000-4000-8000-000000000001';
do $$begin begin perform pg_temp.reserve_cost(gen_random_uuid());raise exception 'Term monetary quota bypass';exception when program_limit_exceeded then null;end;end $$;
update ai_finance.policies set term_micros=2300,warnings_enabled=true where id='e1000000-0000-4000-8000-000000000001';
do $$begin begin perform pg_temp.reserve_cost(gen_random_uuid(),feature=>'essay');raise exception 'Optional review pause bypass';exception when program_limit_exceeded then null;end;end $$;
update ai_finance.policies set term_micros=10000,warnings_enabled=false where id='e1000000-0000-4000-8000-000000000001';
-- Direct client RPC/table access cannot reserve, settle, spoof or change budgets.
set local role authenticated;
select set_config('request.jwt.claim.sub','b0000000-0000-4000-8000-000000000003',true);
do $$begin
 begin perform public.ai_cost_report();raise exception 'Teacher financial report access';exception when insufficient_privilege then null;end;
 begin perform pg_temp.reserve_cost(gen_random_uuid());raise exception 'Client reserved costs';exception when insufficient_privilege then null;end;
 begin perform pg_temp.transition_cost('e3000000-0000-4000-8000-000000000003','settle','{"input":0,"output":0,"cached":0}');raise exception 'Client changed entitlement';exception when insufficient_privilege then null;end;
 begin perform public.ai_cost_reconcile('e3000000-0000-4000-8000-000000000003','{"input":0,"output":0,"cached":0}','00000000-0000-4000-8000-000000000001');raise exception 'Teacher reconciled';exception when insufficient_privilege then null;end;
 begin perform 1 from ai_finance.events;raise exception 'Private finance exposed';exception when insufficient_privilege then null;end;
end $$;
select set_config('request.jwt.claim.sub','b0000000-0000-4000-8000-000000000001',true);
select public.ai_cost_reconcile('e3000000-0000-4000-8000-000000000003','{"input":100,"output":10,"cached":0}','00000000-0000-4000-8000-000000000001');
select public.ai_cost_reconcile('e3000000-0000-4000-8000-000000000003','{"input":100,"output":10,"cached":0}','00000000-0000-4000-8000-000000000001');
do $$declare r jsonb;begin
 r:=public.ai_cost_report();assert not(r::text ~ 'prompt|response|email|user_id|displayName|Synthetic_4');
 assert (r#>>'{policies,0,term_settled}')::bigint>=0;
end $$;
reset role;
-- Recovery never guesses that a dispatched/unknown event is free.
select pg_temp.reserve_cost('e3000000-0000-4000-8000-000000000005');
update ai_finance.events set created_at=clock_timestamp()-interval '3 minutes' where id='e3000000-0000-4000-8000-000000000005';
do $$begin begin perform pg_temp.transition_cost('e3000000-0000-4000-8000-000000000005','dispatch');raise exception 'Expired reservation dispatched';exception when insufficient_privilege then null;end;end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub','b0000000-0000-4000-8000-000000000001',true);
select public.ai_cost_recover('e3000000-0000-4000-8000-000000000005');
select public.ai_cost_recover('e3000000-0000-4000-8000-000000000005');
reset role;
select pg_temp.reserve_cost('e3000000-0000-4000-8000-000000000006');
select pg_temp.transition_cost('e3000000-0000-4000-8000-000000000006','dispatch');
update ai_finance.events set dispatch_at=clock_timestamp()-interval '11 minutes' where id='e3000000-0000-4000-8000-000000000006';
set local role authenticated;
select set_config('request.jwt.claim.sub','b0000000-0000-4000-8000-000000000001',true);
select public.ai_cost_recover('e3000000-0000-4000-8000-000000000006');
select public.ai_cost_reconcile('e3000000-0000-4000-8000-000000000006','{"input":80,"output":10,"cached":0}','00000000-0000-4000-8000-000000000002');
reset role;
-- Missing counters fail closed; neither billing nor operator reporting invents zero.
delete from ai_finance.daily_counters where policy_id='e1000000-0000-4000-8000-000000000001' and subject='';
do $$begin begin perform pg_temp.reserve_cost(gen_random_uuid());raise exception 'Missing counter accepted';exception when object_not_in_prerequisite_state then null;end;end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub','b0000000-0000-4000-8000-000000000001',true);
do $$begin begin perform public.ai_cost_report();raise exception 'Missing counter showed zero';exception when object_not_in_prerequisite_state then null;end;end $$;
reset role;
-- Restore only this synthetic deliberately-deleted aggregate, then exercise a
-- provider contract breach: no hidden clamping of final historical liability.
insert into ai_finance.daily_counters select policy_id,day,'',reserved,settled,calls from ai_finance.daily_counters where policy_id='e1000000-0000-4000-8000-000000000001' and subject<>'';
select pg_temp.reserve_cost('e3000000-0000-4000-8000-000000000007');
select pg_temp.transition_cost('e3000000-0000-4000-8000-000000000007','dispatch');
do $$begin assert (pg_temp.transition_cost('e3000000-0000-4000-8000-000000000007','settle','{"input":2000,"output":10,"cached":0}')->>'usage_rejected')::boolean;assert (select not enabled from ai_finance.policies where id='e1000000-0000-4000-8000-000000000001');assert exists(select 1 from ai_finance.price_revocations where price_id='e2000000-0000-4000-8000-000000000001');end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub','b0000000-0000-4000-8000-000000000001',true);
select public.ai_cost_reconcile('e3000000-0000-4000-8000-000000000007','{"input":2000,"output":10,"cached":0}','00000000-0000-4000-8000-000000000003');
reset role;
do $$begin assert (select final_micros=2020 and state='settled' from ai_finance.events where id='e3000000-0000-4000-8000-000000000007');assert (select not enabled from ai_finance.policies where id='e1000000-0000-4000-8000-000000000001');end $$;
rollback;
\echo 'AI finance security: approved pricing, full reservation, atomic dispatch, exact idempotent usage, uncertainty, cancellation, live approval, tenant/learner denial, private telemetry and missing counters passed.'
