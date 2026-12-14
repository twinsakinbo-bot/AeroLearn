begin;
-- Default-off, disposable local preview. No campaign, recipient, permission or
-- consent is seeded. No purchase/profile/usage/history row is rewritten.
create schema campaign_private;
revoke all on schema campaign_private from public,anon,authenticated;
create table campaign_private.controls(id boolean primary key check(id),enabled boolean not null default false);
insert into campaign_private.controls values(true,false);
-- Independent permission, provisioned only by an owner fixture, never by UI.
create table campaign_private.administrators(user_id uuid primary key references auth.users(id),enabled boolean not null default false);
create table campaign_private.eligibility(user_id uuid primary key references auth.users(id),eligible boolean not null default false,consent_version text check(consent_version='synthetic-v1'),consented_at timestamptz,check((consent_version is null)=(consented_at is null)));
create table campaign_private.campaigns(
 id uuid primary key,slug text unique not null check(slug~'^[a-z0-9-]{3,60}$'),
 name text not null check(length(name) between 3 and 100),description text not null check(length(description) between 10 and 1000),
 state text not null default 'draft' check(state in ('draft','scheduled','active','paused','closed','completed')),
 opens_at timestamptz not null,closes_at timestamptz not null check(closes_at>opens_at and closes_at<=opens_at+interval '365 days'),
 duration_days integer not null check(duration_days between 1 and 365),cap integer not null check(cap between 1 and 1000),
 batches jsonb not null check(jsonb_typeof(batches)='array' and jsonb_array_length(batches) between 1 and 12),phase integer not null default 1 check(phase between 1 and 12),
 unit_estimate integer not null check(unit_estimate between 0 and 12000),budget integer not null check(budget between 0 and 12000),
 created_at timestamptz not null default now(),
 check(slug<>'student-early-access' or (duration_days=30 and cap<=25))
);
create table campaign_private.invitations(
 id uuid primary key default gen_random_uuid(),campaign_id uuid not null references campaign_private.campaigns(id),
 user_id uuid not null references auth.users(id),token_hash text unique not null check(token_hash~'^[0-9a-f]{64}$'),
 created_at timestamptz not null,expires_at timestamptz not null check(expires_at>created_at and expires_at<=created_at+interval '15 minutes'),
 claimed_at timestamptz
);
create index campaign_invites_owner on campaign_private.invitations(campaign_id,user_id,created_at);
create table campaign_private.grants(
 id uuid primary key default gen_random_uuid(),campaign_id uuid not null references campaign_private.campaigns(id),
 user_id uuid not null references auth.users(id),invitation_id uuid unique not null references campaign_private.invitations(id),
 starts_at timestamptz not null,expires_at timestamptz not null check(expires_at>starts_at),
 duration_days integer not null,unit_estimate integer not null,
 unique(campaign_id,user_id),check(expires_at=starts_at+duration_days*interval '24 hours')
);
create index campaign_grant_owner on campaign_private.grants(user_id,expires_at);
create table campaign_private.events(id bigint generated always as identity primary key,campaign_id uuid not null references campaign_private.campaigns(id),actor_id uuid not null references auth.users(id),kind text not null,created_at timestamptz not null default now());
-- Shared request limits bound both misses and successes, independent of worker.
create table campaign_private.request_windows(user_id uuid references auth.users(id),window_start timestamptz not null,requests integer not null,primary key(user_id,window_start));
do $$declare t text;begin
 foreach t in array array['controls','administrators','eligibility','campaigns','invitations','grants','events','request_windows'] loop
  execute format('alter table campaign_private.%I enable row level security',t);
  execute format('revoke all on campaign_private.%I from public,anon,authenticated',t);
 end loop;
end $$;
create function campaign_private.immutable() returns trigger language plpgsql set search_path='' as $$begin raise exception 'Promotional history is immutable' using errcode='42501';end$$;
create trigger campaign_grant_immutable before update or delete on campaign_private.grants for each row execute function campaign_private.immutable();
create trigger campaign_event_immutable before update or delete on campaign_private.events for each row execute function campaign_private.immutable();
create trigger campaign_eligibility_lock before insert or update on campaign_private.eligibility for each row execute function retail_private.lock_enrollment_profile();
-- Institutional enrollment and claims must serialize against the same learner.
-- Adds a lock only; no existing institutional authorization/record is changed.
create trigger campaign_membership_lock before insert or update on public.institution_memberships for each row execute function retail_private.lock_enrollment_profile();
create function campaign_private.synthetic(u uuid) returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from auth.users where id=u and lower(email) like '%@example.invalid')$$;
create function campaign_private.eligible(u uuid) returns boolean language sql stable security definer set search_path='' as $$
 select campaign_private.synthetic(u) and retail_private.enabled(u)
 and exists(select 1 from public.users where id=u::text and data->>'role'='student')
 and exists(select 1 from campaign_private.eligibility where user_id=u and eligible and consent_version='synthetic-v1' and consented_at<=clock_timestamp())
 and not retail_private.legacy_pro(u)
 and not exists(select 1 from retail_private.core_grants where user_id=u and starts_at<=clock_timestamp() and expires_at>clock_timestamp())
 and not exists(select 1 from public.institution_memberships m join public.institutions i on i.id=m.institution_id where m.user_id=u and m.active and i.active)
$$;
create function campaign_private.summary(c campaign_private.campaigns) returns jsonb language sql stable security definer set search_path='' as $$
 select to_jsonb(c)||jsonb_build_object(
 'invitations',(select count(*) from campaign_private.invitations where campaign_id=c.id),
 'claims',(select count(*) from campaign_private.grants where campaign_id=c.id),
 'activeGrants',(select count(*) from campaign_private.grants where campaign_id=c.id and expires_at>clock_timestamp()),
 'expirations',(select count(*) from campaign_private.grants where campaign_id=c.id and expires_at<=clock_timestamp()),
 'remaining',greatest(0,c.cap-(select count(*) from campaign_private.grants where campaign_id=c.id)),
 'admissionLimit',(select sum(value::text::integer) from jsonb_array_elements(c.batches) with ordinality b(value,n) where n<=c.phase),
 'committedEstimate',coalesce((select sum(unit_estimate) from campaign_private.grants where campaign_id=c.id),0),
 'maximumEstimate',c.cap::bigint*c.unit_estimate,
 'planningOnly',true)
$$;
-- Preserve the accepted entitlement resolver verbatim as the first decision.
alter function retail_private.entitlement(uuid) rename to entitlement_before_campaign;
create function retail_private.entitlement(u uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare e jsonb;g campaign_private.grants%rowtype;c campaign_private.campaigns%rowtype;begin
 e:=retail_private.entitlement_before_campaign(u);
 if e->>'tier'='pro' then return e;end if;
 select * into g from campaign_private.grants where user_id=u and starts_at<=clock_timestamp() and expires_at>clock_timestamp() order by expires_at desc,id limit 1;
 if not found then return e;end if;
 select * into c from campaign_private.campaigns where id=g.campaign_id;
 return jsonb_build_object('tier','pro','planId','promotional','name',c.name||' · core Pro','source','promotion','campaignId',g.campaign_id,'grandfathered',false,'expiresAt',g.expires_at,'questionLimit',200,'mockLimit',3,'mockPeriod','day');
end$$;
-- Read-only display of independently valid school rights. These stay in their
-- existing namespace; formative school access is never mislabeled full core Pro.
create function campaign_private.school_access(u uuid) returns jsonb language sql volatile security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('name','School formative practice','expiresAt',e->'expires_at','capabilities',e->'capabilities')),'[]'::jsonb)
 from (select institutional_private.entitlement(m.institution_id,u) e from public.institution_memberships m where m.user_id=u and m.active and m.role='learner') x where e<>'null'::jsonb
$$;
-- Service bridge, actor is supplied exclusively from verified Auth by Next.
-- The private schema is inaccessible to anon/authenticated. Every public RPC
-- is explicitly revoked from them; no editable JWT metadata authorizes access.
create function public.campaign_command(p_actor uuid,p_action text,p_campaign uuid default null,p_payload jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare c campaign_private.campaigns%rowtype;i campaign_private.invitations%rowtype;g campaign_private.grants%rowtype;
 v_now timestamptz;target uuid;used integer;admitted integer;estimated bigint;v_state text;r jsonb;admin boolean:=false;batches jsonb;phase_limit integer;
begin
 if not campaign_private.synthetic(p_actor) then raise exception 'Synthetic preview only' using errcode='42501';end if;
 if p_action='account' then
  return jsonb_build_object('access',retail_private.entitlement(p_actor),'schools',campaign_private.school_access(p_actor),'grants',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'campaignId',x.campaign_id,'name',a.name,'startsAt',x.starts_at,'expiresAt',x.expires_at) order by x.starts_at desc) from campaign_private.grants x join campaign_private.campaigns a on a.id=x.campaign_id where x.user_id=p_actor),'[]'::jsonb));
 end if;
 if p_action='create' then
  perform 1 from campaign_private.controls where id and enabled for update;
 else
  perform 1 from campaign_private.controls where id and enabled for share;
 end if;
 if not found then raise exception 'Campaign preview disabled' using errcode='42501';end if;
 if p_action in ('list','create','configure','state','advance','invite') then
  perform 1 from campaign_private.administrators a join public.users u on u.id=a.user_id::text where a.user_id=p_actor and a.enabled and u.data->>'role'='admin' for share of a,u;
  if not found then raise exception 'Campaign administrator required' using errcode='42501';end if;
  admin:=true;
 end if;
 if p_action='list' then
  return coalesce((select jsonb_agg(campaign_private.summary(a) order by a.created_at desc) from (select * from campaign_private.campaigns order by created_at desc limit 100) a),'[]'::jsonb);
 end if;
 if p_action='create' then
  if p_campaign is null then raise exception 'Campaign identity required' using errcode='22023';end if;
  if (select count(*) from campaign_private.campaigns)>=100 then raise exception 'Campaign limit' using errcode='54000';end if;
  insert into campaign_private.campaigns(id,slug,name,description,opens_at,closes_at,duration_days,cap,batches,unit_estimate,budget)
  values(p_campaign,p_payload->>'slug',p_payload->>'name',p_payload->>'description',(p_payload->>'opens_at')::timestamptz,(p_payload->>'closes_at')::timestamptz,(p_payload->>'duration_days')::integer,(p_payload->>'cap')::integer,p_payload->'batches',(p_payload->>'unit_estimate')::integer,(p_payload->>'budget')::integer);
 end if;
 if p_action in ('inspect','claim') then
  select * into i from campaign_private.invitations where token_hash=p_payload->>'tokenHash' and user_id=p_actor;
  if not found then raise exception 'Invitation unavailable' using errcode='42501';end if;
  p_campaign:=i.campaign_id;
 end if;
 select * into c from campaign_private.campaigns where id=p_campaign for update;
 if not found then raise exception 'Campaign unavailable' using errcode='42501';end if;
 if p_action='configure' then
  if c.state not in ('draft','scheduled') or exists(select 1 from campaign_private.invitations where campaign_id=c.id) then raise exception 'Published terms are immutable' using errcode='22023';end if;
  update campaign_private.campaigns set name=p_payload->>'name',description=p_payload->>'description',opens_at=(p_payload->>'opens_at')::timestamptz,closes_at=(p_payload->>'closes_at')::timestamptz,duration_days=(p_payload->>'duration_days')::integer,cap=(p_payload->>'cap')::integer,batches=p_payload->'batches',unit_estimate=(p_payload->>'unit_estimate')::integer,budget=(p_payload->>'budget')::integer where id=c.id returning * into c;
 end if;
 if p_action in ('create','configure') then
  batches:=c.batches;
  if exists(select 1 from jsonb_array_elements(batches) b where jsonb_typeof(b)<>'number' or b::text!~'^[0-9]{1,4}$') then raise exception 'Invalid admission batches' using errcode='22023';end if;
  if exists(select 1 from jsonb_array_elements(batches) b where b::text::integer<1) or (select sum(b::text::integer) from jsonb_array_elements(batches)b)<>c.cap or c.cap::bigint*c.unit_estimate>c.budget then raise exception 'Batches or planning budget invalid' using errcode='22023';end if;
 end if;
 v_now:=clock_timestamp();
 if p_action='state' then
  v_state:=p_payload->>'state';
  if not ((c.state='draft' and v_state in ('scheduled','active','closed')) or (c.state='scheduled' and v_state in ('draft','active','closed')) or (c.state='active' and v_state in ('paused','closed')) or (c.state='paused' and v_state in ('active','closed')) or (c.state='closed' and v_state='completed')) then raise exception 'Invalid campaign transition' using errcode='22023';end if;
  if v_state='active' and not (v_now>=c.opens_at and v_now<c.closes_at) then raise exception 'Outside admission dates' using errcode='22023';end if;
  if v_state='completed' and exists(select 1 from campaign_private.grants where campaign_id=c.id and expires_at>v_now) then raise exception 'Earned grants still active' using errcode='22023';end if;
  update campaign_private.campaigns set state=v_state where id=c.id returning * into c;
 elsif p_action='advance' then
  if c.state not in ('active','paused') or c.phase>=jsonb_array_length(c.batches) then raise exception 'No next admission batch' using errcode='22023';end if;
  update campaign_private.campaigns set phase=phase+1 where id=c.id returning * into c;
 elsif p_action='invite' then
  target:=(p_payload->>'userId')::uuid;
  perform 1 from public.users where id=target::text for update;
  if not found or not campaign_private.eligible(target) then raise exception 'Account unavailable' using errcode='42501';end if;
  if c.state<>'active' or v_now<c.opens_at or v_now>=c.closes_at or exists(select 1 from campaign_private.grants where campaign_id=c.id and user_id=target) then raise exception 'Admissions unavailable' using errcode='22023';end if;
  if (select count(*) from campaign_private.invitations where campaign_id=c.id)>=c.cap*4 or (select count(*) from campaign_private.invitations where campaign_id=c.id and user_id=target and created_at>v_now-interval '1 hour')>=3 then raise exception 'Invitation limit reached' using errcode='54000';end if;
  insert into campaign_private.invitations(campaign_id,user_id,token_hash,created_at,expires_at) values(c.id,target,p_payload->>'tokenHash',v_now,v_now+interval '15 minutes') returning * into i;
  insert into campaign_private.events(campaign_id,actor_id,kind) values(c.id,p_actor,'invite');
  return jsonb_build_object('expiresAt',i.expires_at);
 elsif p_action in ('inspect','claim') then
  perform 1 from public.users where id=p_actor::text for update;
  -- Reload eligibility and the clock only after all locks have been obtained.
  v_now:=clock_timestamp();
  select * into g from campaign_private.grants where campaign_id=c.id and user_id=p_actor;
  if found then return jsonb_build_object('campaign',jsonb_build_object('name',c.name,'description',c.description,'duration_days',c.duration_days),'grant',jsonb_build_object('id',g.id,'startsAt',g.starts_at,'expiresAt',g.expires_at),'grantedNew',false,'access',retail_private.entitlement(p_actor));end if;
  if p_action='inspect' then
   return jsonb_build_object('campaign',jsonb_build_object('name',c.name,'description',c.description,'duration_days',c.duration_days),'canClaim',campaign_private.eligible(p_actor) and i.expires_at>v_now and c.state='active' and v_now>=c.opens_at and v_now<c.closes_at,'invitationExpiresAt',i.expires_at);
  end if;
  if not campaign_private.eligible(p_actor) or i.expires_at<=v_now or c.state<>'active' or v_now<c.opens_at or v_now>=c.closes_at then raise exception 'Admissions unavailable' using errcode='22023';end if;
  select count(*),coalesce(sum(unit_estimate),0) into used,estimated from campaign_private.grants where campaign_id=c.id;
  select sum(value::text::integer) into phase_limit from jsonb_array_elements(c.batches) with ordinality b(value,n) where n<=c.phase;
  if used>=least(c.cap,phase_limit) or estimated+c.unit_estimate>c.budget then raise exception 'Admission batch full' using errcode='54000';end if;
  insert into campaign_private.grants(campaign_id,user_id,invitation_id,starts_at,expires_at,duration_days,unit_estimate) values(c.id,p_actor,i.id,v_now,v_now+c.duration_days*interval '24 hours',c.duration_days,c.unit_estimate) returning * into g;
  update campaign_private.invitations set claimed_at=v_now where id=i.id;
  insert into campaign_private.events(campaign_id,actor_id,kind) values(c.id,p_actor,'claim');
  return jsonb_build_object('grant',jsonb_build_object('id',g.id,'startsAt',g.starts_at,'expiresAt',g.expires_at),'grantedNew',true,'access',retail_private.entitlement(p_actor));
 end if;
 if not admin or p_action not in ('create','configure','state','advance') then raise exception 'Invalid campaign action' using errcode='22023';end if;
 insert into campaign_private.events(campaign_id,actor_id,kind) values(c.id,p_actor,p_action);
 return campaign_private.summary(c);
end$$;
-- HTTP calls this separate committed operation before the command so rejected
-- invitations/claims count toward a shared limit too. No tokens or IPs stored.
create function public.campaign_request_limit(p_actor uuid) returns boolean language plpgsql security definer set search_path='' as $$
declare n integer;w timestamptz:=date_trunc('minute',clock_timestamp());begin
 if not campaign_private.synthetic(p_actor) then return false;end if;
 insert into campaign_private.request_windows values(p_actor,w,1) on conflict(user_id,window_start) do update set requests=campaign_private.request_windows.requests+1 returning requests into n;
 delete from campaign_private.request_windows where user_id=p_actor and window_start<w-interval '1 hour';
 return n<=60;
end$$;
revoke all on all functions in schema campaign_private from public,anon,authenticated;
revoke all on function retail_private.entitlement(uuid),retail_private.entitlement_before_campaign(uuid) from public,anon,authenticated;
revoke all on function public.campaign_command(uuid,text,uuid,jsonb),public.campaign_request_limit(uuid) from public,anon,authenticated;
grant execute on function public.campaign_command(uuid,text,uuid,jsonb),public.campaign_request_limit(uuid) to service_role;
commit;
