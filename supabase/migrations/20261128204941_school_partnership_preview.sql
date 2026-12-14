-- P1 preview only. No email, account creation, entitlement or provider execution.
begin;
create schema school_partnership;
revoke all on schema school_partnership from public, anon, authenticated, service_role;
create table school_partnership.controls (id boolean primary key default true check(id), enabled boolean not null default false);
insert into school_partnership.controls default values;
create table school_partnership.requests (
 id uuid primary key, school text not null, staff_role text not null, email text not null,
 preferred_time timestamptz, adult_staff boolean not null check(adult_staff),
 created_at timestamptz not null default clock_timestamp(), expires_at timestamptz not null default clock_timestamp()+interval '30 days',
 mode text not null default 'dry-run' check(mode='dry-run')
);
create index school_demo_review_order on school_partnership.requests(created_at desc,id desc);
create index school_demo_expiry on school_partnership.requests(expires_at);
create table school_partnership.counters (key text primary key, hits integer not null check(hits between 1 and 50), expires_at timestamptz not null);
-- Contact-free tombstones stop a delayed browser retry recreating a deleted request.
create table school_partnership.deleted_ids (id uuid primary key, expires_at timestamptz not null);
create table school_partnership.audit (id uuid primary key default gen_random_uuid(), actor_id uuid not null, request_id uuid not null, action text not null check(action='delete'), occurred_at timestamptz not null default clock_timestamp());
do $$ declare t text;begin
 foreach t in array array['controls','requests','counters','deleted_ids','audit'] loop
  execute format('alter table school_partnership.%I enable row level security',t);
  execute format('revoke all on school_partnership.%I from public,anon,authenticated,service_role',t);
 end loop;
end $$;

-- Invoked on each accepted submission/review and by the operator's documented daily
-- local maintenance command. No scheduler or hosted infrastructure is introduced.
create function school_partnership.purge() returns integer language plpgsql security definer set search_path='' as $$
declare n integer;
begin
 perform pg_advisory_xact_lock(724001,1);
 delete from school_partnership.requests where expires_at<=clock_timestamp();get diagnostics n=row_count;
 delete from school_partnership.counters where expires_at<=clock_timestamp();
 delete from school_partnership.deleted_ids where expires_at<=clock_timestamp();
 delete from school_partnership.audit where occurred_at<clock_timestamp()-interval '90 days';
 return n;
end $$;
revoke all on function school_partnership.purge() from public,anon,authenticated,service_role;

-- Only the server's service role can submit. Validation and fixed, non-configurable
-- quotas are inside the transaction, so direct RPCs cannot bypass either.
create function public.school_demo_submit(p_request_id uuid,p_school text,p_role text,p_email text,p_preferred_time timestamptz,p_adult_staff boolean,p_network_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare prior school_partnership.requests%rowtype;school text;email text;wat timestamp;ip_key text;email_key text;global_key text;k text;cap integer;n integer;expiry timestamptz;
begin
 perform 1 from school_partnership.controls where enabled for share;
 if not found then raise exception 'Preview disabled' using errcode='55000';end if;
 school:=regexp_replace(btrim(p_school),' +',' ','g');email:=lower(btrim(p_email));
 if p_request_id is null or p_adult_staff is distinct from true or school is null or length(school) not between 2 and 160
  or school~'[<>[:cntrl:]]' or school~U&'[\200B-\200F\202A-\202E\2060-\206F\FEFF]'
  or p_role is null or p_role not in ('principal','administrator','teacher','other_staff')
  or email is null or length(email)>200 or email!~'^[a-z0-9.!#$%&''*+/=?^_`{|}~-]+@[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$'
  or split_part(email,'@',2)=any(array['gmail.com','googlemail.com','yahoo.com','yahoo.co.uk','ymail.com','hotmail.com','outlook.com','live.com','aol.com','icloud.com','me.com','proton.me','protonmail.com','mail.com'])
  or p_network_hash is null or p_network_hash!~'^[0-9a-f]{64}$'
 then raise exception 'Invalid staff request' using errcode='22023';end if;
 perform pg_advisory_xact_lock(724001,1);
 if exists(select 1 from school_partnership.deleted_ids where id=p_request_id and expires_at>clock_timestamp()) then raise exception 'Request deleted' using errcode='23505';end if;
 -- Preserve valid idempotent retries even if the preferred time has since passed.
 select * into prior from school_partnership.requests where id=p_request_id and expires_at>clock_timestamp();
 if found then
  if (prior.school,prior.staff_role,prior.email,prior.preferred_time) is distinct from (school,p_role,email,p_preferred_time) then raise exception 'Request identity conflict' using errcode='23505';end if;
  return jsonb_build_object('id',p_request_id,'mode','dry-run');
 end if;
 if p_preferred_time is not null and (not isfinite(p_preferred_time) or p_preferred_time<=clock_timestamp() or p_preferred_time>clock_timestamp()+interval '90 days') then raise exception 'Invalid preferred time' using errcode='22023';end if;
 perform school_partnership.purge();
 wat:=clock_timestamp() at time zone 'Africa/Lagos';
 ip_key:='network:'||p_network_hash||':'||to_char(wat,'YYYYMMDDHH24');
 email_key:='email:'||encode(sha256(convert_to(email,'UTF8')),'hex')||':'||to_char(wat,'YYYYMMDD');
 global_key:='global:'||to_char(wat,'YYYYMMDD');
 foreach k in array array[ip_key,email_key,global_key] loop
  cap:=case when k=ip_key then 5 when k=email_key then 3 else 50 end;
  select hits into n from school_partnership.counters where key=k;
  if coalesce(n,0)>=cap then raise exception 'Request quota reached' using errcode='54000';end if;
 end loop;
 -- All three counters and the row commit together, or none do. Replays consume none.
 foreach k in array array[ip_key,email_key,global_key] loop
  expiry:=(case when k=ip_key then date_trunc('hour',wat)+interval '1 hour' else date_trunc('day',wat)+interval '1 day' end) at time zone 'Africa/Lagos';
  insert into school_partnership.counters(key,hits,expires_at) values(k,1,expiry) on conflict(key) do update set hits=school_partnership.counters.hits+1;
 end loop;
 insert into school_partnership.requests(id,school,staff_role,email,preferred_time,adult_staff) values(p_request_id,school,p_role,email,p_preferred_time,true);
 return jsonb_build_object('id',p_request_id,'mode','dry-run');
end $$;
revoke all on function public.school_demo_submit(uuid,text,text,text,timestamptz,boolean,text) from public,anon,authenticated;
grant execute on function public.school_demo_submit(uuid,text,text,text,timestamptz,boolean,text) to service_role;

create function public.school_demo_review(p_offset integer default 0) returns jsonb language plpgsql security definer set search_path='' as $$
declare rows jsonb;
begin
 -- Same live owner-controlled operator identity as accepted institutional finance.
 perform 1 from institutional_private.operators where user_id=auth.uid() and active for share;
 if not found or not institutional_private.operator() then raise exception 'Operator required' using errcode='42501';end if;
 perform 1 from school_partnership.controls where enabled for share;
 if not found then raise exception 'Preview disabled' using errcode='42501';end if;
 if p_offset is null or p_offset<0 or p_offset>1525 then raise exception 'Bounded page required' using errcode='22023';end if;
 perform school_partnership.purge();
 select coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb) into rows from (
  select id,school,staff_role as role,email,preferred_time,created_at,expires_at,mode from school_partnership.requests where expires_at>clock_timestamp() order by created_at desc,id desc limit 25 offset p_offset
 )r;
 return jsonb_build_object('mode','dry-run','requests',rows,'has_more',exists(select 1 from school_partnership.requests where expires_at>clock_timestamp() offset p_offset+25));
end $$;
create function public.school_demo_delete(p_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 perform 1 from institutional_private.operators where user_id=auth.uid() and active for share;
 if not found or not institutional_private.operator() then raise exception 'Operator required' using errcode='42501';end if;
 perform 1 from school_partnership.controls where enabled for share;
 if not found then raise exception 'Preview disabled' using errcode='42501';end if;
 perform pg_advisory_xact_lock(724001,1);
 insert into school_partnership.deleted_ids(id,expires_at) select id,expires_at from school_partnership.requests where id=p_id on conflict do nothing;
 delete from school_partnership.requests where id=p_id;
 if found then insert into school_partnership.audit(actor_id,request_id,action) values(auth.uid(),p_id,'delete');end if;
 return jsonb_build_object('ok',true,'mode','dry-run');
end $$;
revoke all on function public.school_demo_review(integer),public.school_demo_delete(uuid) from public,anon,service_role;
grant execute on function public.school_demo_review(integer),public.school_demo_delete(uuid) to authenticated;
create function public.school_demo_purge() returns integer language sql security definer set search_path='' as $$select school_partnership.purge()$$;
revoke all on function public.school_demo_purge() from public,anon,authenticated;
grant execute on function public.school_demo_purge() to service_role;
commit;
