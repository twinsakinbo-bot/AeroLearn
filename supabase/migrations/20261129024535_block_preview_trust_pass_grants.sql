begin;

-- Serialize enrollment with Trust Pass creation on the same profile row. A
-- pass committed first remains historical access; enrollment committed first
-- prevents a new pass. Display/global preview switches do not authorize grants.
create function retail_private.lock_enrollment_profile() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' and new.user_id<>old.user_id then
  raise exception 'Enrollment ownership is immutable' using errcode='42501';
 end if;
 perform 1 from public.users where id=new.user_id::text for update;
 return new;
end $$;
create trigger retail_enrollment_profile before insert or update on retail_private.accounts
for each row execute function retail_private.lock_enrollment_profile();

create function public.retail_preview_enrolled(p_uid uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from retail_private.accounts where user_id=p_uid and enabled)
$$;

-- The legacy mock bridge must recheck after its profile lock too: neither a
-- stale application decision nor a disabled display control may promote a pass.
create or replace function public.start_mock_attempt(p_uid uuid,p_exam text,p_subjects jsonb,p_mode text,p_questions jsonb,p_pro boolean,p_request_id uuid default gen_random_uuid()) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 perform 1 from public.users where id=p_uid::text for update;
 if retail_private.enabled(p_uid) and p_mode in ('full','revision') then raise exception 'Retail bank broker required' using errcode='42501';end if;
 if public.retail_preview_enrolled(p_uid) then p_pro:=retail_private.legacy_pro(p_uid);end if;
 return public.start_mock_attempt_legacy(p_uid,p_exam,p_subjects,p_mode,p_questions,p_pro,p_request_id);
end $$;

-- Service bridge: the HTTP caller identity comes from verified Auth, never
-- from request JSON. Receipt validation, enrollment, existing access and the
-- sole profile write are one operation, with the approval receipt/profile lock
-- order retained. No receipt or learning/usage record is changed.
create function public.request_trust_pass(p_uid uuid,p_request_id text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare receipt jsonb; profile jsonb; expiry timestamptz; granted_expiry timestamptz;
begin
 select data into receipt from public.verification_requests where id=p_request_id for update;
 if not found or receipt->>'userId' is distinct from p_uid::text
  or receipt->>'status' is distinct from 'pending'
  or coalesce(receipt->'receiptUrl' in ('null'::jsonb,'false'::jsonb,'0'::jsonb,'""'::jsonb),true) then
  return jsonb_build_object('granted',false,'reason','invalid-receipt');
 end if;
 select data into profile from public.users where id=p_uid::text for update;
 if not found then return jsonb_build_object('granted',false,'reason','missing-profile');end if;
 -- Membership itself is authoritative, even if the server/control is off or
 -- the learner is also in a school. Neither makes a new unverified pass valid.
 if public.retail_preview_enrolled(p_uid) then
  return jsonb_build_object('granted',false,'reason','preview-enrolled');
 end if;
 if retail_private.legacy_pro(p_uid) then
  return jsonb_build_object('granted',false,'reason','already-pro');
 end if;
 -- Preserve the original non-enrolled decision for an existing marked pass,
 -- including its 24-hour expiry and the single-use marker after expiry.
 if profile->>'subscription'='pro' then
  if profile->'proExpiresAt' is null or profile->'proExpiresAt'='null'::jsonb then
   return jsonb_build_object('granted',false,'reason','already-pro');
  end if;
  begin
   expiry:=case when jsonb_typeof(profile->'proExpiresAt')='object' then to_timestamp(coalesce((profile#>>'{proExpiresAt,__ts,s}')::double precision,(profile#>>'{proExpiresAt,seconds}')::double precision)+coalesce((profile#>>'{proExpiresAt,__ts,n}')::double precision,(profile#>>'{proExpiresAt,nanoseconds}')::double precision,0)/1000000000) when jsonb_typeof(profile->'proExpiresAt')='number' then to_timestamp((profile->>'proExpiresAt')::double precision/1000) else (profile->>'proExpiresAt')::timestamptz end;
  exception when others then expiry:=null;end;
  if expiry>clock_timestamp() then return jsonb_build_object('granted',false,'reason','already-pro');end if;
  return jsonb_build_object('granted',false,'reason','already-used');
 end if;
 if coalesce(profile->'trustPassRequestId' not in ('null'::jsonb,'false'::jsonb,'0'::jsonb,'""'::jsonb),false) then
  return jsonb_build_object('granted',false,'reason','already-used');
 end if;
 granted_expiry:=clock_timestamp()+interval '24 hours';
 update public.users set data=data||jsonb_build_object(
  'subscription','pro','trustPassRequestId',p_request_id,
  'proExpiresAt',jsonb_build_object('__ts',jsonb_build_object('s',floor(extract(epoch from granted_expiry))::bigint,'n',0)))
 where id=p_uid::text;
 return jsonb_build_object('granted',true,'expiresAt',to_timestamp(floor(extract(epoch from granted_expiry))));
end $$;

revoke all on function retail_private.lock_enrollment_profile() from public,anon,authenticated;
revoke all on function public.retail_preview_enrolled(uuid) from public,anon,authenticated;
grant execute on function public.retail_preview_enrolled(uuid) to service_role;
revoke all on function public.request_trust_pass(uuid,text) from public,anon,authenticated;
grant execute on function public.request_trust_pass(uuid,text) to service_role;
commit;
