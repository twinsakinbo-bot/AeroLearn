-- P0-D: private finance ledger. No live price, budget or school AI approval seeded.
begin;
create schema ai_finance;
revoke all on schema ai_finance from public,anon,authenticated;
grant usage on schema ai_finance to authenticated,service_role;
create table ai_finance.controls(
 id boolean primary key default true check(id),enabled boolean not null default false,
 school_enabled boolean not null default false,external_enabled boolean not null default false,
 system_enabled boolean not null default false,retail_policy_id uuid
);
insert into ai_finance.controls default values;
-- Micros of the stated source currency; rates are micros per million units.
-- Chat units are tokens (input includes cached, output includes reasoning).
-- Audio supports explicitly byte-billed contracts only; no guessed duration/price.
create table ai_finance.prices(
 id uuid primary key default gen_random_uuid(),provider text not null check(provider in ('coarena','aether','stub')),
 model text not null check(model ~ '^[A-Za-z0-9_./:-]{1,120}$'),modality text not null check(modality in ('chat','audio')),
 version text not null check(version ~ '^[A-Za-z0-9_.-]{1,64}$'),currency text not null check(currency ~ '^[A-Z]{3}$'),
 input_rate bigint not null check(input_rate between 0 and 1000000000000),output_rate bigint not null check(output_rate between 0 and 1000000000000),
 cached_rate bigint not null check(cached_rate between 0 and input_rate),
 max_input_units integer not null check(max_input_units between 1 and 10000000),max_output_units integer not null check(max_output_units between 0 and 65536),
 max_input_bytes integer not null check(max_input_bytes between 1 and 8388608),max_images integer not null default 0 check(max_images between 0 and 1),
 image_input_bound integer not null default 0 check(image_input_bound between 0 and 10000000),
 approved_by uuid not null,approval_ref text not null check(approval_ref ~ '^[A-Za-z0-9_.:-]{1,100}$'),approved_at timestamptz not null default clock_timestamp(),
 unique(provider,model,modality,version),check(modality<>'audio' or (max_output_units=0 and max_images=0)),
 check(max_images=0 or image_input_bound>0)
);
create table ai_finance.price_revocations(price_id uuid primary key references ai_finance.prices(id),reason text not null check(reason in ('usage_protocol','bound_breach','operator')),revoked_at timestamptz not null default clock_timestamp());
create table ai_finance.policies(
 id uuid primary key default gen_random_uuid(),institution_id uuid,term_id uuid,
 starts_at timestamptz not null,ends_at timestamptz not null,enabled boolean not null default false,currency text not null check(currency ~ '^[A-Z]{3}$'),
 learner_daily_calls integer not null check(learner_daily_calls between 1 and 10000),learner_daily_micros bigint not null check(learner_daily_micros between 1 and 9000000000000000),
 daily_micros bigint not null check(daily_micros between 1 and 9000000000000000),term_micros bigint not null check(term_micros between 1 and 9000000000000000),
 max_concurrent integer not null check(max_concurrent between 1 and 100),warnings_enabled boolean not null default false,
 warning_percent integer not null default 70 check(warning_percent between 1 and 99),pause_percent integer not null default 90 check(pause_percent between warning_percent and 100),
 approved_by uuid not null,approval_ref text not null check(approval_ref ~ '^[A-Za-z0-9_.:-]{1,100}$'),created_at timestamptz not null default clock_timestamp(),
 check(ends_at>starts_at),check((institution_id is null)=(term_id is null)),
 foreign key(institution_id,term_id) references public.institutional_terms(institution_id,id),unique(institution_id,term_id)
);
alter table ai_finance.controls add foreign key(retail_policy_id) references ai_finance.policies(id);
create table ai_finance.approved_models(
 policy_id uuid not null references ai_finance.policies(id),provider text not null,model text not null,modality text not null,
 price_id uuid not null references ai_finance.prices(id),features text[] not null,enabled boolean not null default false,
 primary key(policy_id,provider,model,modality),check(cardinality(features) between 1 and 8),
 check(features <@ array['chat','quiz','flashcards','tutor','essay','lesson-draft','lesson-pipeline','question-review']::text[])
);
create table ai_finance.school_limits(
 institution_id uuid primary key references public.institutions(id),currency text not null check(currency ~ '^[A-Z]{3}$'),enabled boolean not null default false,
 daily_micros bigint not null check(daily_micros between 1 and 9000000000000000),learner_daily_micros bigint not null check(learner_daily_micros between 1 and 9000000000000000),learner_daily_calls integer not null check(learner_daily_calls between 1 and 10000),
 warnings_enabled boolean not null default false,warning_percent integer not null default 70 check(warning_percent between 1 and 99),pause_percent integer not null default 90 check(pause_percent between warning_percent and 100),
 approved_by uuid not null,approval_ref text not null check(approval_ref ~ '^[A-Za-z0-9_.:-]{1,100}$')
);
create table ai_finance.school_counters(institution_id uuid not null references ai_finance.school_limits(institution_id),day date not null,subject text not null,
 reserved bigint not null default 0 check(reserved>=0),settled bigint not null default 0 check(settled>=0),calls integer not null default 0 check(calls>=0),primary key(institution_id,day,subject));
create table ai_finance.subjects(user_id uuid not null,system_job boolean not null default false,reference uuid primary key default gen_random_uuid(),unique(user_id,system_job));
create table ai_finance.term_counters(policy_id uuid primary key references ai_finance.policies(id),reserved bigint not null default 0 check(reserved>=0),settled bigint not null default 0 check(settled>=0),in_flight integer not null default 0 check(in_flight>=0),total_calls integer not null default 0 check(total_calls>=0));
-- Empty key = whole-school/day; otherwise an opaque subject reference.
create table ai_finance.daily_counters(policy_id uuid not null references ai_finance.policies(id),day date not null,subject text not null,
 reserved bigint not null default 0 check(reserved>=0),settled bigint not null default 0 check(settled>=0),calls integer not null default 0 check(calls>=0),primary key(policy_id,day,subject));
create table ai_finance.events(
 id uuid primary key,policy_id uuid not null references ai_finance.policies(id),subject uuid not null references ai_finance.subjects(reference),
 feature text not null,price_id uuid not null references ai_finance.prices(id),day date not null,
 state text not null check(state in ('reserved','dispatched','settled','released','uncertain')),
 reserved_micros bigint not null check(reserved_micros>=0),final_micros bigint check(final_micros>=0),
 max_input integer not null,max_output integer not null,created_at timestamptz not null default clock_timestamp(),
 dispatch_at timestamptz,finished_at timestamptz,input_units integer,output_units integer,cached_units integer,
 provider_ref text check(provider_ref ~ '^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}|(chatcmpl|cmpl|req|resp)-[A-Za-z0-9]{8,96})$'),duration_ms integer check(duration_ms between 0 and 3600000),
 outcome text check(outcome in ('success','provider_failure','timeout','cancelled','missing_usage','invalid_usage','counter_failure','reconciled','not_dispatched'))
);
create index ai_event_policy_day on ai_finance.events(policy_id,day,created_at desc,id);
create index ai_event_subject_day on ai_finance.events(policy_id,subject,day);
create table ai_finance.settlements(event_id uuid primary key references ai_finance.events(id),input_units integer not null,output_units integer not null,cached_units integer not null,
 final_micros bigint not null,source text not null check(source in ('provider','operator')),evidence_ref text,actor_id uuid,created_at timestamptz not null default clock_timestamp());
create table ai_finance.audit(id uuid primary key default gen_random_uuid(),action text not null,target_id uuid,actor_id uuid,occurred_at timestamptz not null default clock_timestamp());
create function ai_finance.immutable() returns trigger language plpgsql set search_path='' as $$begin raise exception 'Immutable financial record' using errcode='42501';end $$;
create trigger price_immutable before update or delete on ai_finance.prices for each row execute function ai_finance.immutable();
create trigger revocation_immutable before update or delete on ai_finance.price_revocations for each row execute function ai_finance.immutable();
create trigger settlement_immutable before update or delete on ai_finance.settlements for each row execute function ai_finance.immutable();
create trigger audit_immutable before update or delete on ai_finance.audit for each row execute function ai_finance.immutable();
create function ai_finance.configuration() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='DELETE' then raise exception 'Retain reconciliation configuration' using errcode='42501';end if;
 if tg_table_name in ('prices','policies','school_limits') then
  if (tg_op='INSERT' or (to_jsonb(new)->>'approved_by') is distinct from (to_jsonb(old)->>'approved_by')) and not exists(select 1 from institutional_private.operators where user_id=(to_jsonb(new)->>'approved_by')::uuid) then raise exception 'Owner-controlled operator approval required' using errcode='42501';end if;
 end if;
 if tg_table_name='school_limits' and tg_op='UPDATE' then
  if (new.institution_id,new.currency) is distinct from (old.institution_id,old.currency) then raise exception 'School budget currency and identity are fixed' using errcode='22023';end if;
 end if;
 if tg_table_name='policies' and tg_op='UPDATE' then
  if (new.id,new.institution_id,new.term_id,new.starts_at,new.ends_at,new.currency) is distinct from (old.id,old.institution_id,old.term_id,old.starts_at,old.ends_at,old.currency) then raise exception 'Budget identity and window are fixed' using errcode='22023';end if;
 end if;
 insert into ai_finance.audit(action,target_id,actor_id) values('configure_'||tg_table_name,case when tg_table_name='controls' then null else coalesce(to_jsonb(new)->>'id',to_jsonb(new)->>'policy_id',to_jsonb(new)->>'institution_id')::uuid end,auth.uid());
 if tg_table_name='policies' and tg_op='INSERT' then insert into ai_finance.term_counters(policy_id) values(new.id);end if;
 return new;
end $$;
create trigger policy_configuration after insert or update or delete on ai_finance.policies for each row execute function ai_finance.configuration();
create trigger price_configuration after insert or delete on ai_finance.prices for each row execute function ai_finance.configuration();
create trigger school_limit_configuration after insert or update or delete on ai_finance.school_limits for each row execute function ai_finance.configuration();
create trigger model_configuration after insert or update or delete on ai_finance.approved_models for each row execute function ai_finance.configuration();
create trigger controls_configuration after update or delete on ai_finance.controls for each row execute function ai_finance.configuration();

-- Called only by service-role execution RPCs, never with an identity from the body.
create function ai_finance.authorize(actor uuid,org uuid,term uuid,system_job boolean) returns void language plpgsql security definer set search_path='' as $$
declare c ai_finance.controls%rowtype;role_name text;
begin
 select * into strict c from ai_finance.controls;
 if not c.enabled then raise exception 'AI finance is disabled' using errcode='42501';end if;
 if system_job then
  if actor is not null or org is not null or term is not null or not c.system_enabled then raise exception 'System AI disabled' using errcode='42501';end if;
  return;
 end if;
 if actor is null or not exists(select 1 from auth.users where id=actor) or exists(select 1 from institutional_private.protected_learners where user_id=actor) then raise exception 'Account AI restricted' using errcode='42501';end if;
 if org is null then
  if term is not null or exists(select 1 from public.institution_memberships where user_id=actor) then raise exception 'Explicit school and term context required' using errcode='42501';end if;
 else
  perform 1 from public.institutions where id=org and active for share;
  if not found or not c.school_enabled or term is null or not exists(select 1 from institutional_private.controls where enabled) or not institutional_private.licensing_enabled() then raise exception 'School AI disabled' using errcode='42501';end if;
  select role into role_name from public.institution_memberships where institution_id=org and user_id=actor and active;
  if role_name is null or role_name not in ('teacher','school_admin') or not exists(select 1 from public.institutional_terms t where t.institution_id=org and t.id=term and t.state='active' and clock_timestamp()>=t.starts_at and clock_timestamp()<t.ends_at and (role_name='school_admin' or exists(select 1 from public.cohort_memberships x join public.institution_memberships m on m.institution_id=x.institution_id and m.id=x.membership_id where x.institution_id=org and x.cohort_id=t.cohort_id and m.user_id=actor and m.active))) then raise exception 'Live school authorization required' using errcode='42501';end if;
 end if;
end $$;
create function ai_finance.cost(input_count integer,output_count integer,cached_count integer,rate ai_finance.prices) returns bigint language sql immutable set search_path='' as $$
 select ceil(((input_count-cached_count)::numeric*rate.input_rate+cached_count::numeric*rate.cached_rate+output_count::numeric*rate.output_rate)/1000000)::bigint
$$;
create function ai_finance.reserve(actor uuid,org uuid,term uuid,system_job boolean,event uuid,feature_name text,provider_name text,model_name text,mode text,input_bytes integer,input_bound integer,images integer,output_cap integer)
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
 return jsonb_build_object('id',event,'state','reserved','replayed',false,'reserved_micros',amount::text,'currency',rate.currency,'price_id',rate.id,'rate_version',rate.version);
end $$;

-- No automatic expiry/release for dispatched or uncertain work. A timeout is not
-- evidence of zero provider billing. Terminal settlement uses the original WAT day.
create function ai_finance.transition(event uuid,action text,actor uuid,org uuid,term uuid,system_job boolean,units jsonb default '{}',evidence text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare e ai_finance.events%rowtype;p ai_finance.policies%rowtype;r ai_finance.prices%rowtype;who uuid;subject_system boolean;ic integer;oc integer;cc integer;amount bigint;reason text;is_operator boolean:=false;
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
  is_operator:=auth.uid() is not null and institutional_private.operator();
  if not is_operator or e.state not in ('uncertain','settled') or evidence is null or evidence !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then raise exception 'Operator evidence required' using errcode='42501';end if;
 else
  if subject_system is distinct from system_job or (who is distinct from coalesce(actor,'00000000-0000-4000-8000-000000000001')) or (p.institution_id,p.term_id) is distinct from (org,term) then raise exception 'Event identity mismatch' using errcode='42501';end if;
 end if;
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
  if units->>'outcome'='invalid_usage' then update ai_finance.policies set enabled=false where id=p.id;insert into ai_finance.price_revocations(price_id,reason) values(e.price_id,'usage_protocol') on conflict do nothing;end if;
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
  amount:=ai_finance.cost(ic,oc,cc,r);reason:=case when is_operator then 'reconciled' else 'success' end;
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
 provider_ref=case when units->>'provider_ref' ~ '^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}|(chatcmpl|cmpl|req|resp)-[A-Za-z0-9]{8,96})$' then units->>'provider_ref' else null end,duration_ms=case when (units->>'duration_ms') ~ '^[0-9]{1,7}$' then least((units->>'duration_ms')::integer,3600000) else null end where id=event;
 if is_operator then insert into ai_finance.audit(action,target_id,actor_id) values('reconcile',event,auth.uid());end if;
 return jsonb_build_object('id',event,'state',case when action='release' then 'released' else 'settled' end,'final_micros',amount::text);
end $$;

create function ai_finance.report(org uuid default null,p_day date default null,p_offset integer default 0) returns jsonb language plpgsql security definer set search_path='' as $$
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
 'events',coalesce((select jsonb_agg(to_jsonb(x)) from (select e.id,e.policy_id,e.feature,e.state,e.created_at,e.dispatch_at,e.finished_at,e.outcome,e.reserved_micros::text,e.final_micros::text,e.input_units,e.output_units,e.cached_units,r.provider,r.model,r.version,r.currency
 from ai_finance.events e join ai_finance.policies p on p.id=e.policy_id join ai_finance.prices r on r.id=e.price_id where e.day=d and (org is null or p.institution_id=org) order by e.created_at desc,e.id limit 50 offset p_offset)x),'[]'::jsonb),'offset',p_offset,'limit',50);
end $$;
create function public.ai_cost_reserve(p_actor uuid,p_org uuid,p_term uuid,p_system boolean,p_event uuid,p_feature text,p_provider text,p_model text,p_modality text,p_input_bytes integer,p_input_bound integer,p_images integer,p_output_cap integer) returns jsonb language sql security invoker set search_path='' as $$select ai_finance.reserve(p_actor,p_org,p_term,p_system,p_event,p_feature,p_provider,p_model,p_modality,p_input_bytes,p_input_bound,p_images,p_output_cap)$$;
create function public.ai_cost_transition(p_event uuid,p_action text,p_actor uuid,p_org uuid,p_term uuid,p_system boolean,p_units jsonb default '{}') returns jsonb language sql security invoker set search_path='' as $$select ai_finance.transition(p_event,p_action,p_actor,p_org,p_term,p_system,p_units)$$;
create function public.ai_cost_report(p_org uuid default null,p_day date default null,p_offset integer default 0) returns jsonb language sql security invoker set search_path='' as $$select ai_finance.report(p_org,p_day,p_offset)$$;
create function public.ai_cost_reconcile(p_event uuid,p_units jsonb,p_evidence text) returns jsonb language sql security invoker set search_path='' as $$select ai_finance.transition(p_event,'reconcile',null,null,null,false,p_units,p_evidence)$$;
do $$declare t text;begin foreach t in array array['controls','prices','price_revocations','policies','approved_models','subjects','school_limits','school_counters','term_counters','daily_counters','events','settlements','audit'] loop
 execute format('alter table ai_finance.%I enable row level security',t);execute format('revoke all on ai_finance.%I from public,anon,authenticated,service_role',t);end loop;end $$;
revoke all on all functions in schema ai_finance from public,anon,authenticated,service_role;
grant execute on function ai_finance.reserve(uuid,uuid,uuid,boolean,uuid,text,text,text,text,integer,integer,integer,integer),ai_finance.transition(uuid,text,uuid,uuid,uuid,boolean,jsonb,text) to service_role;
grant execute on function ai_finance.report(uuid,date,integer) to authenticated;
-- Only the scoped reconcile wrapper invokes transition with operator rights.
create function ai_finance.reconcile(event uuid,units jsonb,evidence text) returns jsonb language sql security definer set search_path='' as $$select ai_finance.transition(event,'reconcile',null,null,null,false,units,evidence)$$;
revoke all on function ai_finance.reconcile(uuid,jsonb,text) from public,anon,authenticated,service_role;
grant execute on function ai_finance.reconcile(uuid,jsonb,text) to authenticated;
create or replace function public.ai_cost_reconcile(p_event uuid,p_units jsonb,p_evidence text) returns jsonb language sql security invoker set search_path='' as $$select ai_finance.reconcile(p_event,p_units,p_evidence)$$;
revoke all on function public.ai_cost_reserve(uuid,uuid,uuid,boolean,uuid,text,text,text,text,integer,integer,integer,integer),public.ai_cost_transition(uuid,text,uuid,uuid,uuid,boolean,jsonb),public.ai_cost_report(uuid,date,integer),public.ai_cost_reconcile(uuid,jsonb,text) from public,anon,authenticated,service_role;
grant execute on function public.ai_cost_reserve(uuid,uuid,uuid,boolean,uuid,text,text,text,text,integer,integer,integer,integer),public.ai_cost_transition(uuid,text,uuid,uuid,uuid,boolean,jsonb) to service_role;
grant execute on function public.ai_cost_report(uuid,date,integer),public.ai_cost_reconcile(uuid,jsonb,text) to authenticated;
-- Operator recovery handles a lost accounting ACK without provider replay.
create function ai_finance.recover(event uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare e ai_finance.events%rowtype;who uuid;subject_system boolean;
begin
 if auth.uid() is null or not institutional_private.operator() then raise exception 'Operator required' using errcode='42501';end if;
 perform 1 from institutional_private.operators where user_id=auth.uid() and active for share;
 if not found then raise exception 'Operator required' using errcode='42501';end if;
 select * into e from ai_finance.events where id=event;
 if not found then raise exception 'Event unavailable' using errcode='42501';end if;
 perform 1 from public.institutions where id=(select institution_id from ai_finance.policies where id=e.policy_id) for share;
 perform 1 from ai_finance.school_limits where institution_id=(select institution_id from ai_finance.policies where id=e.policy_id) for update;
 perform 1 from ai_finance.policies where id=e.policy_id for update;
 select * into strict e from ai_finance.events where id=event for update;
 if e.state='reserved' and e.created_at<clock_timestamp()-interval '2 minutes' then
  select user_id,ai_finance.subjects.system_job into strict who,subject_system from ai_finance.subjects where reference=e.subject;
  return ai_finance.transition(event,'release',case when subject_system then null else who end,(select institution_id from ai_finance.policies where id=e.policy_id),(select term_id from ai_finance.policies where id=e.policy_id),subject_system);
 elsif e.state='dispatched' and e.dispatch_at<clock_timestamp()-interval '10 minutes' then
  update ai_finance.events set state='uncertain',outcome='counter_failure',finished_at=clock_timestamp() where id=event;
  insert into ai_finance.audit(action,target_id,actor_id) values('recover_uncertain',event,auth.uid());
  return jsonb_build_object('id',event,'state','uncertain');
 end if;
 return jsonb_build_object('id',event,'state',e.state);
end $$;
revoke all on function ai_finance.recover(uuid) from public,anon,authenticated,service_role;
grant execute on function ai_finance.recover(uuid) to authenticated;
create function public.ai_cost_recover(p_event uuid) returns jsonb language sql security invoker set search_path='' as $$select ai_finance.recover(p_event)$$;
revoke all on function public.ai_cost_recover(uuid) from public,anon,service_role;
grant execute on function public.ai_cost_recover(uuid) to authenticated;
create function public.ai_cost_authorize(p_actor uuid,p_org uuid,p_term uuid,p_system boolean) returns jsonb language sql security invoker set search_path='' as $$select ai_finance.authorize(p_actor,p_org,p_term,p_system);select '{"authorized":true}'::jsonb$$;
revoke all on function public.ai_cost_authorize(uuid,uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function ai_finance.authorize(uuid,uuid,uuid,boolean),public.ai_cost_authorize(uuid,uuid,uuid,boolean) to service_role;
commit;
