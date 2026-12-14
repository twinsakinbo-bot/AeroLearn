\set ON_ERROR_STOP on
begin;
\i /tmp/aerolearn-ai-cost-fixture.sql
create function pg_temp.pi_reserve(id uuid) returns jsonb language sql as $$select public.ai_cost_reserve('b0000000-0000-4000-8000-000000000008',null,null,false,id,'tutor','stub','stub-ok','chat',100,200,0,10)$$;
create function pg_temp.pi(id uuid,action text,data jsonb default '{}') returns jsonb language sql as $$select public.ai_cost_transition(id,action,'b0000000-0000-4000-8000-000000000008',null,null,false,data)$$;
select pg_temp.pi_reserve('ee000000-0000-4000-8000-000000000001');
select pg_temp.pi('ee000000-0000-4000-8000-000000000001','dispatch');
select pg_temp.pi('ee000000-0000-4000-8000-000000000001','observe','{"provider_refs":{"x-coarena-request-id":"req-headerSynthetic1234"},"model_evidence":{"x-coarena-model":"stub-ok"}}');
do $$begin
 assert (select provider_ref='req-headerSynthetic1234' and model_verified and state='dispatched' from ai_finance.events where id='ee000000-0000-4000-8000-000000000001');
 begin perform pg_temp.pi('ee000000-0000-4000-8000-000000000001','observe','{"provider_refs":{"authorization":"Bearer SECRET"}}');raise exception 'Arbitrary header accepted';exception when invalid_parameter_value then null;end;
 begin perform pg_temp.pi('ee000000-0000-4000-8000-000000000001','observe','{"provider_refs":{"x-request-id":"Bearer SECRET"}}');raise exception 'Malformed ID accepted';exception when invalid_parameter_value then null;end;
 begin perform pg_temp.pi('ee000000-0000-4000-8000-000000000001','observe','{"provider_refs":{"x-coarena-request-id":"req-differentSynthetic1234"}}');raise exception 'Header replaced';exception when unique_violation then null;end;
end $$;
select pg_temp.pi('ee000000-0000-4000-8000-000000000001','observe','{"provider_refs":{"body-id":"chatcmpl-bodySynthetic1234"},"model_evidence":{"body-model":"stub-ok"},"model_complete":true}');
select pg_temp.pi('ee000000-0000-4000-8000-000000000001','settle','{"input":80,"output":10,"cached":10}');
select pg_temp.pi('ee000000-0000-4000-8000-000000000001','settle','{"input":80,"output":10,"cached":10}');
select pg_temp.pi('ee000000-0000-4000-8000-000000000001','observe','{"provider_refs":{"x-coarena-request-id":"req-headerSynthetic1234"}}');
do $$begin
 assert (select provider_ref='req-headerSynthetic1234' and provider_refs->>'body-id'='chatcmpl-bodySynthetic1234' and final_micros=95 and model_verified from ai_finance.events where id='ee000000-0000-4000-8000-000000000001');
 assert (select settled=95 and reserved=0 and in_flight=0 from ai_finance.term_counters where policy_id='e1000000-0000-4000-8000-000000000001');
 assert (select count(*)=1 from ai_finance.settlements);
end $$;
-- Header-only late error: complete model proof, unknown cost, no lost correlation.
select pg_temp.pi_reserve('ee000000-0000-4000-8000-000000000002');
select pg_temp.pi('ee000000-0000-4000-8000-000000000002','dispatch');
select pg_temp.pi('ee000000-0000-4000-8000-000000000002','observe','{"provider_refs":{"x-coarena-request-id":"req-lateSynthetic1234"},"model_evidence":{"x-coarena-model":"stub-ok"}}');
select pg_temp.pi('ee000000-0000-4000-8000-000000000002','uncertain','{"outcome":"provider_failure"}');
select pg_temp.pi('ee000000-0000-4000-8000-000000000002','uncertain','{"outcome":"provider_failure"}');
set local role authenticated;
select set_config('request.jwt.claim.sub','b0000000-0000-4000-8000-000000000003',true);
do $$begin
 begin perform public.ai_cost_report();raise exception 'Teacher saw correlation';exception when insufficient_privilege then null;end;
 begin perform public.ai_cost_reconcile('ee000000-0000-4000-8000-000000000002','{"input":0,"output":0,"cached":0}','00000000-0000-4000-8000-000000000001');raise exception 'Teacher reconciled';exception when insufficient_privilege then null;end;
end $$;
select set_config('request.jwt.claim.sub','b0000000-0000-4000-8000-000000000001',true);
do $$declare r jsonb;begin r:=public.ai_cost_report();assert r::text like '%req-lateSynthetic1234%';assert not (r::text ~ 'SECRET|user_id|email|PRIVATE');end $$;
select public.ai_cost_reconcile('ee000000-0000-4000-8000-000000000002','{"input":100,"output":10,"cached":0}','00000000-0000-4000-8000-000000000001');
reset role;
do $$begin assert (select provider_ref='req-lateSynthetic1234' and provider_refs->>'x-coarena-request-id'='req-lateSynthetic1234' and state='settled' and final_micros=120 from ai_finance.events where id='ee000000-0000-4000-8000-000000000002');end $$;
savepoint mismatch;
select pg_temp.pi_reserve('ee000000-0000-4000-8000-000000000003');
select pg_temp.pi('ee000000-0000-4000-8000-000000000003','dispatch');
select pg_temp.pi('ee000000-0000-4000-8000-000000000003','observe','{"provider_refs":{"x-coarena-request-id":"req-conflictSynthetic1234"},"model_evidence":{"x-coarena-model":"stub-ok"}}');
select pg_temp.pi('ee000000-0000-4000-8000-000000000003','observe','{"model_evidence":{"body-model":"PRIVATE_UNAPPROVED_MODEL"}}');
select pg_temp.pi('ee000000-0000-4000-8000-000000000003','observe','{"model_mismatch":true}');
do $$begin
 assert (select state='uncertain' and integrity_failure and not model_verified and final_micros is null and provider_ref='req-conflictSynthetic1234' and model_evidence::text not like '%PRIVATE%' from ai_finance.events where id='ee000000-0000-4000-8000-000000000003');
 assert (select not enabled from ai_finance.policies where id='e1000000-0000-4000-8000-000000000001');
 assert exists(select 1 from ai_finance.price_revocations where price_id='e2000000-0000-4000-8000-000000000001' and reason='model_integrity');
 assert (select count(*)=1 from ai_finance.audit where action='pause_model_integrity');
 assert (select reserved=1020 and settled=215 from ai_finance.term_counters where policy_id='e1000000-0000-4000-8000-000000000001');
 assert (pg_temp.pi('ee000000-0000-4000-8000-000000000003','settle','{"input":80,"output":10,"cached":0}')->>'usage_rejected')::boolean;
end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub','b0000000-0000-4000-8000-000000000001',true);
do $$begin begin perform public.ai_cost_reconcile('ee000000-0000-4000-8000-000000000003','{"input":80,"output":10,"cached":0}','00000000-0000-4000-8000-000000000002');raise exception 'Substitution priced at original rate';exception when insufficient_privilege then null;end;end $$;
reset role;
rollback to mismatch;
-- No metadata is not a retrospective verification of an unknown served model.
select pg_temp.pi_reserve('ee000000-0000-4000-8000-000000000004');
select pg_temp.pi('ee000000-0000-4000-8000-000000000004','dispatch');
select pg_temp.pi('ee000000-0000-4000-8000-000000000004','settle','{"input":80,"output":10,"cached":0}');
do $$begin assert (select integrity_failure and state='uncertain' and final_micros is null from ai_finance.events where id='ee000000-0000-4000-8000-000000000004');end $$;
rollback;
\echo 'Provider integrity passed: header/body correlation retained across duplicate settle/uncertain/reconcile, operator-only view, exact-model proof, mismatch pause/revocation and no requested-price reconciliation or fabricated legacy verification.'
