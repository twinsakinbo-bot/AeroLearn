-- Provider-integrity patch. Append-only migration; no prices/permissions enabled.
begin;
alter table ai_finance.events add column provider_refs jsonb not null default '{}',add column model_evidence jsonb not null default '{}',add column model_verified boolean not null default false,add column integrity_failure boolean not null default false;
create function ai_finance.opaque_reference(value text) returns boolean language sql immutable set search_path='' as $$select value ~ '^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}|(chatcmpl|cmpl|req|resp|coarena)[-_][A-Za-z0-9]{8,96}|[0-9a-fA-F]{32,64})$'$$;
create function ai_finance.valid_references(value jsonb) returns boolean language sql immutable set search_path='' as $$select jsonb_typeof(value)='object' and not exists(select 1 from jsonb_each(value) where key not in ('x-coarena-request-id','x-request-id','request-id','body-id') or jsonb_typeof(jsonb_each.value)<>'string' or ai_finance.opaque_reference(jsonb_each.value#>>'{}') is not true)$$;
revoke all on function ai_finance.opaque_reference(text),ai_finance.valid_references(jsonb) from public,anon,authenticated,service_role;
alter table ai_finance.events drop constraint events_provider_ref_check,add constraint events_provider_ref_check check(provider_ref is null or ai_finance.opaque_reference(provider_ref)),add constraint events_references_check check(ai_finance.valid_references(provider_refs));
alter table ai_finance.events drop constraint events_outcome_check,add constraint events_outcome_check check(outcome in ('success','provider_failure','timeout','cancelled','missing_usage','invalid_usage','counter_failure','reconciled','not_dispatched','model_integrity'));
alter table ai_finance.price_revocations drop constraint price_revocations_reason_check,add constraint price_revocations_reason_check check(reason in ('usage_protocol','bound_breach','operator','model_integrity'));
create or replace function ai_finance.reserve(actor uuid,org uuid,term uuid,system_job boolean,event uuid,feature_name text,provider_name text,model_name text,mode text,input_bytes integer,input_bound integer,images integer,output_cap integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare policy ai_finance.policies%rowtype;rate ai_finance.prices%rowtype;tc ai_finance.term_counters%rowtype;dc ai_finance.daily_counters%rowtype;uc ai_finance.daily_counters%rowtype;
 sl ai_finance.school_limits%rowtype;sc ai_finance.school_counters%rowtype;su ai_finance.school_counters%rowtype;
 subject_id uuid;day_value date:=(clock_timestamp() at time zone 'Africa/Lagos')::date;amount bigint;ceiling_input integer;existing ai_finance.events%rowtype;
begin
 perform ai_finance.authorize(actor,org,term,system_job);
 if not system_job and feature_name in ('lesson-draft','lesson-pipeline','question-review') and not exists(select 1 from public.users where id=actor::text and data->>'role'='admin') then raise exception 'Live administrative AI role required' using errcode='42501';end if;
 if event is null or feature_name not in ('chat','quiz','flashcards','tutor','essay','lesson-draft','lesson-pipeline','question-review') then raise exception 'Invalid AI event' using errcode='22023';end if;
 if org is not null then
  select * into sl from ai_finance.school_limits where institution_id=org for update;
  if not found or not sl.enabled then raise exception 'School-wide approved budget unavailable' using errcode='42501';end if;
 end if;
 if org is null then select p.* into policy from ai_finance.policies p join ai_finance.controls c on c.retail_policy_id=p.id where p.institution_id is null for update of p;
 else select * into policy from ai_finance.policies where institution_id=org and term_id=term for update;end if;
 if not found or (org is not null and sl.currency<>policy.currency) or not policy.enabled or clock_timestamp()<policy.starts_at or clock_timestamp()>=policy.ends_at then raise exception 'Approved budget unavailable' using errcode='42501';end if;
 -- Recheck after serialization; no provider execution on an expired policy.
 perform ai_finance.authorize(actor,org,term,system_job);
 select r.* into rate from ai_finance.approved_models a join ai_finance.prices r on r.id=a.price_id where a.policy_id=policy.id and a.provider=provider_name and a.model=model_name and a.modality=mode and a.enabled and feature_name=any(a.features) and (r.provider,r.model,r.modality)=(a.provider,a.model,a.modality) and r.currency=policy.currency and not exists(select 1 from ai_finance.price_revocations where price_id=r.id);
 if not found or (provider_name<>'stub' and not (select external_enabled from ai_finance.controls)) then raise exception 'Approved price unavailable' using errcode='42501';end if;
 if input_bytes is null or input_bound is null or images is null or output_cap is null or input_bytes<1 or input_bytes>rate.max_input_bytes or images<0 or images>rate.max_images or output_cap<0 or output_cap>rate.max_output_units or (mode='chat' and output_cap=0) or (mode='audio' and output_cap<>0) then raise exception 'Input/output limits exceeded' using errcode='22023';end if;
 ceiling_input:=case when mode='audio' then input_bytes else input_bound+images*rate.image_input_bound end;
 if ceiling_input<1 or ceiling_input>rate.max_input_units then raise exception 'Approved input bound exceeded' using errcode='22023';end if;
 -- Reserve the full approved chat context ceiling, including cached/reasoning units.
 if mode='chat' then ceiling_input:=rate.max_input_units;end if;
 amount:=ai_finance.cost(ceiling_input,output_cap,0,rate);
 insert into ai_finance.subjects(user_id,system_job) values(coalesce(actor,'00000000-0000-4000-8000-000000000001'),system_job) on conflict do nothing;
 select reference into strict subject_id from ai_finance.subjects where user_id=coalesce(actor,'00000000-0000-4000-8000-000000000001') and ai_finance.subjects.system_job=reserve.system_job;
 select * into existing from ai_finance.events where id=event;
 if found then
  if (existing.policy_id,existing.subject,existing.feature,existing.price_id,existing.max_input,existing.max_output) is distinct from (policy.id,subject_id,feature_name,rate.id,ceiling_input,output_cap) then raise exception 'Event identity conflict' using errcode='23505';end if;
  return jsonb_build_object('id',event,'state',existing.state,'replayed',true);
 end if;
 if org is not null then
  if not exists(select 1 from ai_finance.school_counters where institution_id=org and day=day_value and subject='') and exists(select 1 from ai_finance.events e join ai_finance.policies p on p.id=e.policy_id where p.institution_id=org and e.day=day_value) then raise exception 'School daily counter missing' using errcode='55000';end if;
  if not exists(select 1 from ai_finance.school_counters where institution_id=org and day=day_value and subject=subject_id::text) and exists(select 1 from ai_finance.events e join ai_finance.policies p on p.id=e.policy_id where p.institution_id=org and e.day=day_value and e.subject=subject_id) then raise exception 'School account counter missing' using errcode='55000';end if;
  insert into ai_finance.school_counters(institution_id,day,subject) values(org,day_value,''),(org,day_value,subject_id::text) on conflict do nothing;
  select * into strict sc from ai_finance.school_counters where institution_id=org and day=day_value and subject='' for update;
  select * into strict su from ai_finance.school_counters where institution_id=org and day=day_value and subject=subject_id::text for update;
  if sc.calls>=100000 or sc.reserved+sc.settled+amount>sl.daily_micros or su.calls>=sl.learner_daily_calls or su.reserved+su.settled+amount>sl.learner_daily_micros then raise exception 'School-wide daily budget or account cap reached' using errcode='54000';end if;
  if sl.warnings_enabled and feature_name in ('essay','lesson-draft','lesson-pipeline','question-review') and 100.0*(sc.reserved+sc.settled+amount)>=sl.pause_percent*sl.daily_micros::numeric then raise exception 'School optional AI review paused' using errcode='54000';end if;
 end if;
 select * into strict tc from ai_finance.term_counters where policy_id=policy.id for update;
 if not exists(select 1 from ai_finance.daily_counters where policy_id=policy.id and day=day_value and subject='') and exists(select 1 from ai_finance.events where policy_id=policy.id and day=day_value) then raise exception 'Daily counter missing' using errcode='55000';end if;
 if not exists(select 1 from ai_finance.daily_counters where policy_id=policy.id and day=day_value and subject=subject_id::text) and exists(select 1 from ai_finance.events where policy_id=policy.id and day=day_value and subject=subject_id) then raise exception 'Account counter missing' using errcode='55000';end if;
 insert into ai_finance.daily_counters(policy_id,day,subject) values(policy.id,day_value,''),(policy.id,day_value,subject_id::text) on conflict do nothing;
 select * into strict dc from ai_finance.daily_counters where policy_id=policy.id and day=day_value and subject='' for update;
 select * into strict uc from ai_finance.daily_counters where policy_id=policy.id and day=day_value and subject=subject_id::text for update;
 if tc.total_calls>=1000000 or dc.calls>=100000 or tc.in_flight>=policy.max_concurrent or uc.calls>=policy.learner_daily_calls or uc.reserved+uc.settled+amount>policy.learner_daily_micros or dc.reserved+dc.settled+amount>policy.daily_micros or tc.reserved+tc.settled+amount>policy.term_micros then raise exception 'AI budget or concurrency cap reached' using errcode='54000';end if;
 if policy.warnings_enabled and feature_name in ('essay','lesson-draft','lesson-pipeline','question-review') and (100.0*(dc.reserved+dc.settled+amount)>=policy.pause_percent*policy.daily_micros::numeric or 100.0*(tc.reserved+tc.settled+amount)>=policy.pause_percent*policy.term_micros::numeric) then raise exception 'Optional AI review paused at approved threshold' using errcode='54000';end if;
 insert into ai_finance.events(id,policy_id,subject,feature,price_id,day,state,reserved_micros,max_input,max_output) values(event,policy.id,subject_id,feature_name,rate.id,day_value,'reserved',amount,ceiling_input,output_cap);
 if org is not null then update ai_finance.school_counters set reserved=reserved+amount,calls=calls+1 where institution_id=org and day=day_value and subject in ('',subject_id::text);end if;
 update ai_finance.term_counters set reserved=reserved+amount,in_flight=in_flight+1,total_calls=total_calls+1 where policy_id=policy.id;
 update ai_finance.daily_counters set reserved=reserved+amount,calls=calls+1 where policy_id=policy.id and day=day_value and subject in ('',subject_id::text);
 return jsonb_build_object('id',event,'state','reserved','replayed',false,'reserved_micros',amount::text,'currency',rate.currency,'price_id',rate.id,'rate_version',rate.version,'approved_model',rate.model,'pricing_contract','exact-model-v1');
end $$;
create or replace function ai_finance.transition(event uuid,action text,actor uuid,org uuid,term uuid,system_job boolean,units jsonb default '{}',evidence text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare e ai_finance.events%rowtype;p ai_finance.policies%rowtype;r ai_finance.prices%rowtype;who uuid;subject_system boolean;ic integer;oc integer;cc integer;amount bigint;reason text;is_operator boolean:=false;refs jsonb;models jsonb;pair record;model_failure boolean;proof boolean;
begin
 if action='reconcile' then
  perform 1 from institutional_private.operators where user_id=auth.uid() and active for share;
  if not found or institutional_private.operator() is not true then raise exception 'Operator required' using errcode='42501';end if;
 end if;
 select * into e from ai_finance.events where id=event;
 if not found then raise exception 'Event unavailable' using errcode='42501';end if;
 -- Keep lock order org -> policy -> event, the same as reservation.
 select * into strict p from ai_finance.policies where id=e.policy_id;
 if p.institution_id is not null then
  perform 1 from public.institutions where id=p.institution_id for share;
  perform 1 from ai_finance.school_limits where institution_id=p.institution_id for update;
  if not found then raise exception 'School budget counter unavailable' using errcode='55000';end if;
 end if;
 select * into strict p from ai_finance.policies where id=e.policy_id for update;
 select * into strict e from ai_finance.events where id=event for update;
 select user_id,ai_finance.subjects.system_job into strict who,subject_system from ai_finance.subjects where reference=e.subject;
 if action='reconcile' then
  if e.integrity_failure or (not e.model_verified and e.state<>'settled') then raise exception 'Model integrity unresolved; original pricing cannot reconcile' using errcode='42501';end if;
  is_operator:=auth.uid() is not null and institutional_private.operator();
  if not is_operator or e.state not in ('uncertain','settled') or evidence is null or evidence !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then raise exception 'Operator evidence required' using errcode='42501';end if;
 else
  if subject_system is distinct from system_job or (who is distinct from coalesce(actor,'00000000-0000-4000-8000-000000000001')) or (p.institution_id,p.term_id) is distinct from (org,term) then raise exception 'Event identity mismatch' using errcode='42501';end if;
 end if;

 -- Observe only allowlisted opaque references and exact approved model evidence.
 -- Do not persist mismatched model text, raw headers, response bodies or reasons.
 if action='observe' and e.state not in ('dispatched','uncertain','settled') then raise exception 'No dispatched provider observation' using errcode='42501';end if;
 if action in ('observe','settle','uncertain') then
  select * into strict r from ai_finance.prices where id=e.price_id;
  if units ? 'provider_refs' and ai_finance.valid_references(units->'provider_refs') is not true then raise exception 'Invalid provider correlation' using errcode='22023';end if;
  if units ? 'model_evidence' and jsonb_typeof(units->'model_evidence') is distinct from 'object' then raise exception 'Invalid model evidence' using errcode='22023';end if;
  if (units ? 'model_mismatch' and jsonb_typeof(units->'model_mismatch') is distinct from 'boolean') or (units ? 'model_complete' and jsonb_typeof(units->'model_complete') is distinct from 'boolean') then raise exception 'Invalid integrity flags' using errcode='22023';end if;
  refs:=e.provider_refs;models:=e.model_evidence;model_failure:=e.integrity_failure or coalesce((units->>'model_mismatch')::boolean,false);
  for pair in select key,value from jsonb_each_text(coalesce(units->'provider_refs','{}')) loop
   if refs ? pair.key and refs->>pair.key<>pair.value then raise exception 'Provider correlation conflict' using errcode='23505';end if;
   refs:=refs||jsonb_build_object(pair.key,pair.value);
  end loop;
  for pair in select key,value from jsonb_each(coalesce(units->'model_evidence','{}')) loop
   if pair.key not in ('x-coarena-model','x-coarena-substituted-from','x-coarena-substituted-to','body-model') then raise exception 'Unsupported model metadata' using errcode='22023';end if;
   if jsonb_typeof(pair.value)<>'string' or pair.value#>>'{}'<>r.model then model_failure:=true;
   else models:=models||jsonb_build_object(pair.key,r.model);end if;
   if pair.key in ('x-coarena-substituted-from','x-coarena-substituted-to') then model_failure:=true;end if;
  end loop;
  proof:=(models ? 'x-coarena-model' or models ? 'body-model') and not model_failure;
  if coalesce((units->>'model_complete')::boolean,false) and not proof then model_failure:=true;end if;
  if e.state in ('settled','released') and (model_failure is distinct from e.integrity_failure or models<>e.model_evidence or refs<>e.provider_refs) then raise exception 'Terminal provider observation conflict' using errcode='23505';end if;
  update ai_finance.events set provider_refs=refs,provider_ref=coalesce(provider_ref,refs->>'x-coarena-request-id',refs->>'x-request-id',refs->>'request-id',refs->>'body-id'),model_evidence=models,model_verified=proof and not model_failure,integrity_failure=model_failure where id=event;
  if model_failure and e.state in ('dispatched','uncertain') then
   update ai_finance.policies set enabled=false where id=p.id;
   insert into ai_finance.price_revocations(price_id,reason) values(e.price_id,'model_integrity') on conflict do nothing;
   update ai_finance.events set state='uncertain',outcome='model_integrity',finished_at=coalesce(finished_at,clock_timestamp()) where id=event;
   if not e.integrity_failure then insert into ai_finance.audit(action,target_id) values('pause_model_integrity',event);end if;
  end if;
  select * into strict e from ai_finance.events where id=event;
 end if;
 if action='observe' then return jsonb_build_object('id',event,'state',e.state,'model_verified',e.model_verified,'integrity_failure',e.integrity_failure);end if;
 if action='dispatch' then
  if not system_job and e.feature in ('lesson-draft','lesson-pipeline','question-review') and not exists(select 1 from public.users where id=actor::text and data->>'role'='admin') then raise exception 'Live administrative AI role required' using errcode='42501';end if;
  if exists(select 1 from ai_finance.price_revocations where price_id=e.price_id) then raise exception 'Price version revoked' using errcode='42501';end if;
  if exists(select 1 from ai_finance.prices where id=e.price_id and provider<>'stub') and not (select external_enabled from ai_finance.controls) then raise exception 'External AI disabled' using errcode='42501';end if;
  perform ai_finance.authorize(actor,org,term,system_job);
  if (p.institution_id is not null and not exists(select 1 from ai_finance.school_limits where institution_id=p.institution_id and enabled and currency=p.currency)) or not p.enabled or clock_timestamp()<p.starts_at or clock_timestamp()>=p.ends_at or not exists(select 1 from ai_finance.approved_models m where m.policy_id=p.id and m.price_id=e.price_id and m.enabled and e.feature=any(m.features)) then raise exception 'Live approval required' using errcode='42501';end if;
  if e.state<>'reserved' then return jsonb_build_object('id',event,'state',e.state,'dispatch',false);end if;
  if e.created_at<clock_timestamp()-interval '2 minutes' then raise exception 'Reservation expired before dispatch' using errcode='42501';end if;
  update ai_finance.events set state='dispatched',dispatch_at=clock_timestamp() where id=event;
  return jsonb_build_object('id',event,'state','dispatched','dispatch',true);
 elsif action='uncertain' then
  if e.state in ('dispatched','uncertain') and units->>'outcome'='invalid_usage' then update ai_finance.policies set enabled=false where id=p.id;insert into ai_finance.price_revocations(price_id,reason) values(e.price_id,'usage_protocol') on conflict do nothing;end if;
  if e.state='dispatched' then update ai_finance.events set state='uncertain',outcome=case when units->>'outcome' in ('provider_failure','timeout','cancelled','missing_usage','invalid_usage','counter_failure') then units->>'outcome' else 'counter_failure' end,finished_at=clock_timestamp() where id=event;end if;
  return jsonb_build_object('id',event,'state',case when e.state='dispatched' then 'uncertain' else e.state end);
 elsif action='release' then
  if e.state='released' then return jsonb_build_object('id',event,'state','released');end if;
  if e.state<>'reserved' then raise exception 'Dispatched work cannot be released without billing evidence' using errcode='42501';end if;
  amount:=0;reason:='not_dispatched';
 elsif action in ('settle','reconcile') then
  if e.state='settled' then
   if is_operator and not exists(select 1 from ai_finance.settlements where event_id=event and evidence_ref=evidence and source='operator') then raise exception 'Reconciliation evidence conflict' using errcode='23505';end if;
   if (e.input_units,e.output_units,e.cached_units) is distinct from ((units->>'input')::integer,(units->>'output')::integer,(units->>'cached')::integer) then raise exception 'Settlement conflict' using errcode='23505';end if;
   return jsonb_build_object('id',event,'state','settled','final_micros',e.final_micros::text);
  end if;
  if e.state not in ('dispatched','uncertain') then raise exception 'Not dispatched' using errcode='42501';end if;
  if not e.model_verified or e.integrity_failure then
   update ai_finance.policies set enabled=false where id=p.id;
   insert into ai_finance.price_revocations(price_id,reason) values(e.price_id,'model_integrity') on conflict do nothing;
   update ai_finance.events set state='uncertain',integrity_failure=true,outcome='model_integrity',finished_at=clock_timestamp() where id=event;
   return jsonb_build_object('id',event,'state','uncertain','usage_rejected',true);
  end if;
  if jsonb_typeof(units)<>'object' or not(units ?& array['input','output','cached']) or exists(select 1 from unnest(array['input','output','cached']) k where jsonb_typeof(units->k) is distinct from 'number' or (units->>k)!~ '^[0-9]{1,8}$') then raise exception 'Billable usage required' using errcode='22023';end if;
  ic:=(units->>'input')::integer;oc:=(units->>'output')::integer;cc:=(units->>'cached')::integer;
  if cc>ic then raise exception 'Invalid cached usage' using errcode='22023';end if;
  if ic>e.max_input or oc>e.max_output then
   update ai_finance.policies set enabled=false where id=p.id;
   insert into ai_finance.price_revocations(price_id,reason) values(e.price_id,'bound_breach') on conflict do nothing;
   if not is_operator then
    update ai_finance.events set state='uncertain',outcome='invalid_usage',finished_at=clock_timestamp() where id=event;
    insert into ai_finance.audit(action,target_id) values('pause_usage_bound_breach',event);
    return jsonb_build_object('id',event,'state','uncertain','usage_rejected',true);
   end if;
   -- Final operator evidence can recognize a provider contract breach. Actual
   -- liability is recorded even above budget; policy stays paused, no new spend.
  end if;
  select * into strict r from ai_finance.prices where id=e.price_id;
  amount:=ai_finance.cost(ic,oc,cc,r);reason:=case when is_operator then 'reconciled' when units->>'outcome'='provider_failure' then 'provider_failure' else 'success' end;
  insert into ai_finance.settlements(event_id,input_units,output_units,cached_units,final_micros,source,evidence_ref,actor_id) values(event,ic,oc,cc,amount,case when is_operator then 'operator' else 'provider' end,evidence,case when is_operator then auth.uid() else null end);
 else raise exception 'Unknown transition' using errcode='22023';end if;
 if p.institution_id is not null then
  update ai_finance.school_counters set reserved=reserved-e.reserved_micros,settled=settled+amount where institution_id=p.institution_id and day=e.day and subject in ('',e.subject::text);
  get diagnostics ic=row_count;if ic<>2 then raise exception 'School counters missing' using errcode='55000';end if;
 end if;
 update ai_finance.term_counters set reserved=reserved-e.reserved_micros,settled=settled+amount,in_flight=in_flight-1 where policy_id=p.id;
 if not found then raise exception 'Term counter missing' using errcode='55000';end if;
 update ai_finance.daily_counters set reserved=reserved-e.reserved_micros,settled=settled+amount where policy_id=p.id and day=e.day and subject in ('',e.subject::text);
 get diagnostics ic=row_count;if ic<>2 then raise exception 'Daily counters missing' using errcode='55000';end if;
 update ai_finance.events set state=case when action='release' then 'released' else 'settled' end,final_micros=amount,finished_at=clock_timestamp(),outcome=reason,
 input_units=case when action='release' then null else (units->>'input')::integer end,output_units=case when action='release' then null else (units->>'output')::integer end,cached_units=case when action='release' then null else (units->>'cached')::integer end,
 provider_ref=coalesce(provider_ref,case when units->>'provider_ref' ~ '^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}|(chatcmpl|cmpl|req|resp)-[A-Za-z0-9]{8,96})$' then units->>'provider_ref' else null end),duration_ms=case when (units->>'duration_ms') ~ '^[0-9]{1,7}$' then least((units->>'duration_ms')::integer,3600000) else null end where id=event;
 if is_operator then insert into ai_finance.audit(action,target_id,actor_id) values('reconcile',event,auth.uid());end if;
 return jsonb_build_object('id',event,'state',case when action='release' then 'released' else 'settled' end,'final_micros',amount::text);
end $$;
create or replace function ai_finance.report(org uuid default null,p_day date default null,p_offset integer default 0) returns jsonb language plpgsql security definer set search_path='' as $$
declare d date:=coalesce(p_day,(clock_timestamp() at time zone 'Africa/Lagos')::date);
begin
 if auth.uid() is null or not institutional_private.operator() then raise exception 'Operator required' using errcode='42501';end if;
 perform 1 from institutional_private.operators where user_id=auth.uid() and active for share;
 if not found then raise exception 'Operator required' using errcode='42501';end if;
 if p_offset<0 or p_offset>5000 then raise exception 'Invalid page' using errcode='22023';end if;
 if exists(select 1 from ai_finance.policies p where (org is null or p.institution_id=org) and not exists(select 1 from ai_finance.term_counters where policy_id=p.id)) or exists(select 1 from ai_finance.events e join ai_finance.policies p on p.id=e.policy_id where e.day=d and (org is null or p.institution_id=org) and not exists(select 1 from ai_finance.daily_counters where policy_id=p.id and day=d and subject='')) then raise exception 'Finance counters unavailable; totals unknown' using errcode='55000';end if;
 if (select count(*) from (select 1 from ai_finance.events e join ai_finance.policies p on p.id=e.policy_id join ai_finance.prices r on r.id=e.price_id where e.day=d and (org is null or p.institution_id=org) group by e.policy_id,r.id limit 101)x)>100 then raise exception 'Breakdown capacity exceeded; no partial summary' using errcode='54000';end if;
 if (select count(*) from (select distinct a.price_id from ai_finance.approved_models a join ai_finance.policies p on p.id=a.policy_id where org is null or p.institution_id=org limit 101)x)>100 then raise exception 'Price report bound exceeded' using errcode='54000';end if;
 if (select count(*) from (select 1 from ai_finance.school_limits where org is null or institution_id=org limit 101)x)>100 then raise exception 'School budget report bound exceeded' using errcode='54000';end if;
 if exists(select 1 from ai_finance.events e join ai_finance.policies p on p.id=e.policy_id where e.day=d and p.institution_id is not null and (org is null or p.institution_id=org) and not exists(select 1 from ai_finance.school_counters where institution_id=p.institution_id and day=d and subject='')) then raise exception 'School counters unavailable; totals unknown' using errcode='55000';end if;
 if (select count(*) from (select 1 from ai_finance.policies where (org is null or institution_id=org) limit 101)x)>100 then raise exception 'Policy report bound exceeded' using errcode='54000';end if;
 return jsonb_build_object('timezone','Africa/Lagos','day',d,'controls',(select jsonb_build_object('enabled',enabled,'school_enabled',school_enabled,'external_enabled',external_enabled,'system_enabled',system_enabled) from ai_finance.controls),
 'prices',coalesce((select jsonb_agg(to_jsonb(z)) from (select r.id,r.provider,r.model,r.modality,r.version,r.currency,r.input_rate::text,r.output_rate::text,r.cached_rate::text,r.max_input_units,r.max_output_units,r.max_input_bytes,r.max_images,r.image_input_bound,exists(select 1 from ai_finance.price_revocations where price_id=r.id) as revoked from ai_finance.prices r where exists(select 1 from ai_finance.approved_models a join ai_finance.policies p on p.id=a.policy_id where a.price_id=r.id and (org is null or p.institution_id=org)) order by r.provider,r.model,r.version)z),'[]'::jsonb),
 'school_budgets',coalesce((select jsonb_agg(jsonb_build_object('institution_id',s.institution_id,'school',i.name,'currency',s.currency,'enabled',s.enabled,'daily_limit',s.daily_micros::text,'reserved',coalesce(c.reserved,0)::text,'settled',coalesce(c.settled,0)::text,'learner_daily_calls',s.learner_daily_calls,'learner_daily_limit',s.learner_daily_micros::text,'warnings_enabled',s.warnings_enabled,'warning_percent',s.warning_percent,'pause_percent',s.pause_percent)) from ai_finance.school_limits s join public.institutions i on i.id=s.institution_id left join ai_finance.school_counters c on c.institution_id=s.institution_id and c.day=d and c.subject='' where org is null or s.institution_id=org),'[]'::jsonb),
 'policies',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'institution_id',p.institution_id,'school',coalesce(i.name,'Retail / internal'),'term_id',p.term_id,'currency',p.currency,'enabled',p.enabled,'starts_at',p.starts_at,'ends_at',p.ends_at,
  'daily_limit',p.daily_micros::text,'term_limit',p.term_micros::text,'learner_daily_limit',p.learner_daily_micros::text,'learner_daily_calls',p.learner_daily_calls,
  'term_reserved',t.reserved::text,'term_settled',t.settled::text,'in_flight',t.in_flight,'daily_reserved',coalesce(c.reserved,0)::text,'daily_settled',coalesce(c.settled,0)::text,
  'uncertain_reserved',(select coalesce(sum(e.reserved_micros),0)::text from ai_finance.events e where e.policy_id=p.id and e.state='uncertain'),
  'warnings_enabled',p.warnings_enabled,'warning_percent',p.warning_percent,'pause_percent',p.pause_percent,
  'warning',p.warnings_enabled and (100.0*(t.reserved+t.settled)>=p.warning_percent*p.term_micros::numeric or 100.0*(coalesce(c.reserved,0)+coalesce(c.settled,0))>=p.warning_percent*p.daily_micros::numeric)))
  from ai_finance.policies p join ai_finance.term_counters t on t.policy_id=p.id left join public.institutions i on i.id=p.institution_id left join ai_finance.daily_counters c on c.policy_id=p.id and c.day=d and c.subject='' where org is null or p.institution_id=org),'[]'::jsonb),
 'breakdown',coalesce((select jsonb_agg(to_jsonb(x)) from (select e.policy_id,r.provider,r.model,r.modality,r.version,r.currency,count(*) as requests,sum(e.reserved_micros) filter(where e.state in ('reserved','dispatched','uncertain'))::text as reserved_micros,coalesce(sum(e.final_micros),0)::text as settled_micros,count(*) filter(where e.state='uncertain') as uncertain,
 coalesce(sum(e.input_units),0)::text as input_units,coalesce(sum(e.output_units),0)::text as output_units,coalesce(sum(e.cached_units),0)::text as cached_units
 from ai_finance.events e join ai_finance.policies p on p.id=e.policy_id join ai_finance.prices r on r.id=e.price_id where e.day=d and (org is null or p.institution_id=org) group by e.policy_id,r.provider,r.model,r.modality,r.version,r.currency order by e.policy_id,r.provider,r.model limit 100)x),'[]'::jsonb),
 'events',coalesce((select jsonb_agg(to_jsonb(x)) from (select e.id,e.policy_id,e.feature,e.state,e.created_at,e.dispatch_at,e.finished_at,e.outcome,e.reserved_micros::text,e.final_micros::text,e.input_units,e.output_units,e.cached_units,e.provider_ref,e.provider_refs,e.model_verified,e.integrity_failure,r.provider,r.model,r.version,r.currency
 from ai_finance.events e join ai_finance.policies p on p.id=e.policy_id join ai_finance.prices r on r.id=e.price_id where e.day=d and (org is null or p.institution_id=org) order by e.created_at desc,e.id limit 50 offset p_offset)x),'[]'::jsonb),'offset',p_offset,'limit',50);
end $$;

create or replace function ai_finance.reconcile(event uuid,units jsonb,evidence text) returns jsonb language plpgsql security definer set search_path='' as $$
declare e ai_finance.events%rowtype;
begin
 perform 1 from institutional_private.operators where user_id=auth.uid() and active for share;
 if not found or institutional_private.operator() is not true then raise exception 'Operator required' using errcode='42501';end if;
 if jsonb_typeof(units) is distinct from 'object' or (units-array['input','output','cached'])<>'{}'::jsonb then raise exception 'Only final usage units may be reconciled' using errcode='22023';end if;
 select * into e from ai_finance.events where id=event;
 if not found or e.integrity_failure or (not e.model_verified and e.state<>'settled') then raise exception 'Model integrity is unresolved; original pricing cannot be used' using errcode='42501';end if;
 return ai_finance.transition(event,'reconcile',null,null,null,false,units,evidence);
end $$;
-- Existing function signatures/grants and live operator checks are retained.
commit;
