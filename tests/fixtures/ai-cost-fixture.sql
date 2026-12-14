\i /tmp/aerolearn-licensing-fixture.sql
update ai_finance.controls set enabled=true,school_enabled=true,external_enabled=false,system_enabled=false;
insert into public.institutional_terms(institution_id,id,cohort_id,starts_at,ends_at,seat_cap,quoted_minor,state,approval_ref,approved_by,approved_at,created_by)
 values('b1000000-0000-4000-8000-000000000001','e0000000-0000-4000-8000-000000000001','b2000000-0000-4000-8000-000000000001',now()-interval '1 day',now()+interval '30 days',4,0,'active','AI-SYNTHETIC-TERM','b0000000-0000-4000-8000-000000000001',now(),'b0000000-0000-4000-8000-000000000001');
insert into ai_finance.prices(id,provider,model,modality,version,currency,input_rate,output_rate,cached_rate,max_input_units,max_output_units,max_input_bytes,approved_by,approval_ref) values
 ('e2000000-0000-4000-8000-000000000001','stub','stub-ok','chat','synthetic-v1','USD',1000000,2000000,500000,1000,100,5000,'b0000000-0000-4000-8000-000000000001','SYNTHETIC-NOT-A-REAL-PRICE'),
 ('e2000000-0000-4000-8000-000000000002','stub','stub-backup','chat','synthetic-v2','USD',2000000,4000000,1000000,1000,100,5000,'b0000000-0000-4000-8000-000000000001','SYNTHETIC-NOT-A-REAL-PRICE');
insert into ai_finance.policies(id,institution_id,term_id,starts_at,ends_at,enabled,currency,learner_daily_calls,learner_daily_micros,daily_micros,term_micros,max_concurrent,approved_by,approval_ref) values
 ('e1000000-0000-4000-8000-000000000001',null,null,now()-interval '1 day',now()+interval '30 days',true,'USD',20,10000,10000,10000,10,'b0000000-0000-4000-8000-000000000001','SYNTHETIC-BUDGET'),
 ('e1000000-0000-4000-8000-000000000002','b1000000-0000-4000-8000-000000000001','e0000000-0000-4000-8000-000000000001',now()-interval '1 day',now()+interval '30 days',true,'USD',20,10000,10000,10000,10,'b0000000-0000-4000-8000-000000000001','SYNTHETIC-BUDGET');
update ai_finance.controls set retail_policy_id='e1000000-0000-4000-8000-000000000001';
insert into ai_finance.approved_models(policy_id,provider,model,modality,price_id,features,enabled)
 select p.id,r.provider,r.model,r.modality,r.id,array['chat','quiz','flashcards','tutor','essay','lesson-draft','lesson-pipeline','question-review'],true from ai_finance.policies p cross join ai_finance.prices r where p.id::text like 'e1000000-%' and r.id::text like 'e2000000-%';

insert into ai_finance.school_limits(institution_id,currency,enabled,daily_micros,learner_daily_micros,learner_daily_calls,approved_by,approval_ref) values('b1000000-0000-4000-8000-000000000001','USD',true,10000,10000,20,'b0000000-0000-4000-8000-000000000001','SYNTHETIC-SHARED-SCHOOL-LIMIT');
