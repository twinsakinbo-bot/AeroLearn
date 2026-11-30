begin;
-- P3-A1: local synthetic foundations only. No actual scanner or real verdict.
create schema receipt_security_private;
revoke all on schema receipt_security_private from public,anon,authenticated,service_role;
create table receipt_security_private.policies(
 version text primary key,simulated boolean not null check(simulated),created_at timestamptz not null default now());
insert into receipt_security_private.policies values('p3-a1-simulated-v1',true,now());
create table receipt_security_private.controls(
 id boolean primary key check(id),uploads_enabled boolean not null default false,processing_enabled boolean not null default false,
 fixtures_enabled boolean not null default false,policy_version text not null references receipt_security_private.policies(version),
 account_bytes bigint not null default 20971520 check(account_bytes between 5242880 and 1073741824),
 global_bytes bigint not null default 104857600 check(global_bytes between 5242880 and 1073741824),
 max_queue integer not null default 8 check(max_queue between 1 and 100),max_uploads integer not null default 2 check(max_uploads between 1 and 10),
 max_processing integer not null default 1 check(max_processing between 1 and 2));
insert into receipt_security_private.controls(id,policy_version) values(true,'p3-a1-simulated-v1');
-- Enrollment is deliberately sticky: rollback cannot unprotect an account.
create table receipt_security_private.accounts(user_id uuid primary key references auth.users(id),created_at timestamptz not null default now());
create table receipt_security_private.budgets(day date not null,subject text not null,used bigint not null check(used>=0),primary key(day,subject));
create table receipt_security_private.assets(
 id uuid primary key,order_id uuid not null references checkout_private.orders(id),user_id uuid not null references auth.users(id),
 path text unique not null,mime text not null check(mime in ('image/png','image/jpeg','image/webp','application/pdf')),
 reserved_bytes integer not null check(reserved_bytes between 1 and 5242880),bytes integer check(bytes between 1 and 5242880),sha256 text check(sha256~'^[0-9a-f]{64}$'),
 state text not null default 'uploading' check(state in ('uploading','quarantined','processing','simulated_clear','simulated_reject','failed')),
 upload_expires_at timestamptz not null,lease_token uuid,lease_expires_at timestamptz,lease_started_at timestamptz,lease_actor uuid references auth.users(id),lease_policy text references receipt_security_private.policies(version),generation integer not null default 0,
 attempts integer not null default 0 check(attempts between 0 and 3),created_at timestamptz not null default now(),
 check((bytes is null)=(sha256 is null)),check(bytes is null or bytes<=reserved_bytes));
create table receipt_security_private.body_reads(
 id uuid primary key,asset_id uuid not null references receipt_security_private.assets(id),user_id uuid not null references auth.users(id),
 bytes integer not null check(bytes between 1 and 5242880),state text not null default 'active' check(state in ('active','released','expired')),
 expires_at timestamptz not null,created_at timestamptz not null default now());
create index receipt_security_body_active on receipt_security_private.body_reads(expires_at,id) where state='active';
create function receipt_security_private.preserve_body_read() returns trigger language plpgsql set search_path='' as $$begin
 if tg_op='DELETE' or (new.id,new.asset_id,new.user_id,new.bytes,new.expires_at,new.created_at) is distinct from (old.id,old.asset_id,old.user_id,old.bytes,old.expires_at,old.created_at)
  or old.state<>'active' then raise exception 'Body reservation history is immutable' using errcode='42501';end if;return new;end $$;
create trigger receipt_security_body_immutable before update or delete on receipt_security_private.body_reads for each row execute function receipt_security_private.preserve_body_read();
create index receipt_security_queue on receipt_security_private.assets(created_at,id) where state in ('uploading','quarantined','processing');
create table receipt_security_private.verdicts(
 id uuid primary key,asset_id uuid not null references receipt_security_private.assets(id),version integer not null,
 policy_version text not null references receipt_security_private.policies(version),original_sha256 text not null check(original_sha256~'^[0-9a-f]{64}$'),
 result text not null check(result in ('simulated_clear','simulated_reject')),simulated boolean not null check(simulated),
 worker_id uuid not null references auth.users(id),generation integer not null,lease_token_hash text not null check(lease_token_hash~'^[0-9a-f]{64}$'),created_at timestamptz not null default now(),
 unique(asset_id,version),unique(asset_id,generation));
create table receipt_security_private.derivatives(
 id uuid primary key references receipt_security_private.verdicts(id),asset_id uuid not null references receipt_security_private.assets(id),
 path text unique not null,sha256 text not null check(sha256~'^[0-9a-f]{64}$'),bytes integer not null check(bytes>0 and bytes<=1048576),
 mime text not null check(mime='image/png'),simulated boolean not null check(simulated),created_at timestamptz not null default now());
create table receipt_security_private.events(
 id bigint generated always as identity primary key,asset_id uuid references receipt_security_private.assets(id),actor_id uuid references auth.users(id),
 kind text not null check(kind in ('reserved','prepared','body_reserved','body_released','body_expired','quarantined','leased','heartbeat','verdict','upload_expired','lease_expired','retry','stopped')),
 generation integer,created_at timestamptz not null default now());
create function receipt_security_private.protected(u uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from receipt_security_private.accounts where user_id=u)
$$;
create function receipt_security_private.enroll() returns trigger language plpgsql security definer set search_path='' as $$begin
 perform 1 from receipt_security_private.controls where id for update;
 perform 1 from public.users where id=new.user_id::text for update;
 if not checkout_private.synthetic(new.user_id) then raise exception 'Synthetic account required' using errcode='42501';end if;
 return new;end $$;
create trigger receipt_security_enroll before insert on receipt_security_private.accounts for each row execute function receipt_security_private.enroll();
create trigger receipt_security_accounts_immutable before update or delete on receipt_security_private.accounts for each row execute function checkout_private.immutable();
create function receipt_security_private.preserve_asset() returns trigger language plpgsql set search_path='' as $$begin
 if tg_op='DELETE' or (new.id,new.order_id,new.user_id,new.path,new.mime,new.reserved_bytes,new.upload_expires_at,new.created_at) is distinct from (old.id,old.order_id,old.user_id,old.path,old.mime,old.reserved_bytes,old.upload_expires_at,old.created_at)
 or (old.sha256 is not null and (new.sha256,new.bytes) is distinct from (old.sha256,old.bytes)) then
 raise exception 'Quarantine original and reservation are immutable' using errcode='42501';end if;return new;end $$;
create trigger receipt_security_asset_immutable before update or delete on receipt_security_private.assets for each row execute function receipt_security_private.preserve_asset();
do $$declare t text;begin
 foreach t in array array['policies','controls','accounts','budgets','assets','body_reads','verdicts','derivatives','events'] loop
 execute format('alter table receipt_security_private.%I enable row level security',t);
 execute format('revoke all on receipt_security_private.%I from public,anon,authenticated,service_role',t);
 end loop;
 foreach t in array array['policies','verdicts','derivatives','events'] loop
 execute format('create trigger receipt_security_immutable before update or delete on receipt_security_private.%I for each row execute function checkout_private.immutable()',t);
 end loop;
end $$;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('receipt-safe-fixtures','receipt-safe-fixtures',false,1048576,array['image/png']);
-- A policy predicate, not a caller-supplied-identity bridge. No private schema grant.
create function public.receipt_security_legacy_allowed(p_owner text) returns boolean language plpgsql stable security definer set search_path='' as $$begin
 if receipt_security_private.protected(auth.uid()) then return false;end if;
 if p_owner~'^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then return not receipt_security_private.protected(p_owner::uuid);end if;
 return true;
end $$;
revoke all on function public.receipt_security_legacy_allowed(text) from public,anon;
grant execute on function public.receipt_security_legacy_allowed(text) to authenticated;
create policy receipt_security_legacy_objects on storage.objects as restrictive for all to authenticated
 using(bucket_id<>'receipts' or public.receipt_security_legacy_allowed((storage.foldername(name))[1]))
 with check(bucket_id<>'receipts' or public.receipt_security_legacy_allowed((storage.foldername(name))[1]));
create policy receipt_security_legacy_rows on public.verification_requests as restrictive for all to authenticated
 using(public.receipt_security_legacy_allowed(data->>'userId')) with check(public.receipt_security_legacy_allowed(data->>'userId'));
create function receipt_security_private.legacy_write() returns trigger language plpgsql security definer set search_path='' as $$declare u text;begin
 if tg_op<>'DELETE' then u:=new.data->>'userId';else u:=old.data->>'userId';end if;
 if (u~'^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' and receipt_security_private.protected(u::uuid))
 or (tg_op='UPDATE' and public.receipt_security_legacy_allowed(old.data->>'userId')=false) then
 raise exception 'Protected synthetic receipt requires quarantine' using errcode='42501';end if;
 if tg_op='DELETE' then return old;end if;return new;end $$;
create trigger receipt_security_legacy_write before insert or update or delete on public.verification_requests for each row execute function receipt_security_private.legacy_write();
-- Storage HTTP service credentials bypass RLS, so also enforce at the object layer.
create function receipt_security_private.storage_guard() returns trigger language plpgsql security definer set search_path='' as $$declare a receipt_security_private.assets%rowtype;d receipt_security_private.derivatives%rowtype;u text;begin
 perform 1 from receipt_security_private.controls where id for update;
 if tg_op='UPDATE' and (to_jsonb(new)-'last_accessed_at')=(to_jsonb(old)-'last_accessed_at') then return new;end if;
 if tg_op<>'INSERT' then
  if (old.bucket_id='checkout-receipts' and exists(select 1 from receipt_security_private.assets where path=old.name))
   or old.bucket_id='receipt-safe-fixtures' or (old.bucket_id='receipts' and not public.receipt_security_legacy_allowed((storage.foldername(old.name))[1])) then raise exception 'Receipt security objects are immutable' using errcode='42501';end if;
 end if;
 if tg_op='DELETE' then return old;end if;
 if new.bucket_id='receipts' then
  u:=(storage.foldername(new.name))[1];
  if u~'^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' and receipt_security_private.protected(u::uuid) then raise exception 'Legacy receipt path closed' using errcode='42501';end if;
 elsif new.bucket_id='checkout-receipts' then
  select * into a from receipt_security_private.assets where path=new.name;
  u:=(storage.foldername(new.name))[1];
  if u~'^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' and receipt_security_private.protected(u::uuid) then
   if a.id is null or a.state<>'uploading' or a.upload_expires_at<=clock_timestamp()
    or not exists(select 1 from receipt_security_private.controls where id and uploads_enabled) then
    raise exception 'Live quarantine reservation required' using errcode='42501';end if;
  end if;
 elsif new.bucket_id='receipt-safe-fixtures' then
  -- Only a previously recorded, explicitly simulated derivative may be written.
  select * into d from receipt_security_private.derivatives where path=new.name;
  if d.id is null or not exists(select 1 from receipt_security_private.controls where id and processing_enabled and fixtures_enabled) then raise exception 'Active fixture provenance required' using errcode='42501';end if;
 end if;
 return new;end $$;
create trigger receipt_security_object before insert or update or delete on storage.objects for each row execute function receipt_security_private.storage_guard();

-- Preserve the accepted financial command byte-for-byte behind a revoked bridge.
alter function public.checkout_command(uuid,text,uuid,jsonb) rename to checkout_command_before_receipt_security;
revoke all on function public.checkout_command_before_receipt_security(uuid,text,uuid,jsonb) from public,anon,authenticated,service_role;
alter function checkout_private.order_json(checkout_private.orders) rename to order_json_before_receipt_security;
create function checkout_private.order_json(o checkout_private.orders) returns jsonb language sql stable security definer set search_path='' as $$
 select checkout_private.order_json_before_receipt_security(o)||case when receipt_security_private.protected(o.user_id) then jsonb_build_object('receipt_security',jsonb_build_object('required',true,'simulated',true,'approvalsBlocked',true,'state',coalesce((select state from receipt_security_private.assets where id=o.current_receipt),'not_registered'))) else '{}'::jsonb end
$$;
create function public.checkout_command(p_actor uuid,p_action text,p_order uuid default null,p_payload jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare owner uuid;a receipt_security_private.assets%rowtype;v receipt_security_private.verdicts%rowtype;d receipt_security_private.derivatives%rowtype;out jsonb;begin
 -- Serialize enrollment, rollback and foundation commands before profile/order locks.
 perform 1 from receipt_security_private.controls where id for update;
 select user_id into owner from checkout_private.orders where id=p_order;
 if receipt_security_private.protected(owner) then
  -- Let the original authorization/eligibility path run before revealing state.
  perform public.checkout_command_before_receipt_security(p_actor,'get',p_order,'{}');
  if p_action in ('reserve_receipt','finish_receipt') then raise exception 'Quarantine bridge required' using errcode='55000';end if;
  if p_action='review' then raise exception 'Simulated screening never authorizes payment decisions' using errcode='55000';end if;
  if p_action='receipt_read' then
   -- The existing control-row lock orders read admission against emergency stop.
   if not exists(select 1 from receipt_security_private.controls where id and uploads_enabled and processing_enabled and fixtures_enabled) then
    raise exception 'Synthetic fixture delivery is paused' using errcode='55000';end if;
   select * into a from receipt_security_private.assets where id=(p_payload->>'receiptId')::uuid and order_id=p_order;
   select * into v from receipt_security_private.verdicts where asset_id=a.id order by version desc limit 1;
   select * into d from receipt_security_private.derivatives where id=v.id;
   if a.state is distinct from 'simulated_clear' or v.result is distinct from 'simulated_clear'
    or v.policy_version is distinct from (select policy_version from receipt_security_private.controls where id)
    or v.original_sha256 is distinct from a.sha256 or d.id is null then
    raise exception 'Receipt is quarantined or screening unavailable' using errcode='55000';end if;
   return jsonb_build_object('path',d.path,'bucket','receipt-safe-fixtures','mime',d.mime,'bytes',d.bytes,'sha256',d.sha256,'revision',v.version,'simulated',true);
  end if;
 end if;
 return public.checkout_command_before_receipt_security(p_actor,p_action,p_order,p_payload);
end $$;
revoke all on function public.checkout_command(uuid,text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.checkout_command(uuid,text,uuid,jsonb) to service_role;
-- No legacy approval bypass for enrolled accounts; historical approvals untouched.
alter function public.approve_pending_receipt(text,text,text) rename to approve_pending_receipt_before_receipt_security;
revoke all on function public.approve_pending_receipt_before_receipt_security(text,text,text) from public,anon,authenticated,service_role;
create function public.approve_pending_receipt(p_request_id text,p_user_id text,p_reviewer_id text) returns timestamptz language plpgsql security definer set search_path='' as $$begin
 perform 1 from receipt_security_private.controls where id for update;
 if p_user_id~'^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' and receipt_security_private.protected(p_user_id::uuid) then raise exception 'Legacy approval closed for protected synthetic account' using errcode='42501';end if;
 return public.approve_pending_receipt_before_receipt_security(p_request_id,p_user_id,p_reviewer_id);
end $$;
revoke all on function public.approve_pending_receipt(text,text,text) from public,anon,authenticated;
grant execute on function public.approve_pending_receipt(text,text,text) to service_role;

create function public.receipt_security_legacy_status(p_actor uuid) returns boolean language sql stable security definer set search_path='' as $$select receipt_security_private.protected(p_actor)$$;
revoke all on function public.receipt_security_legacy_status(uuid) from public,anon,authenticated;
grant execute on function public.receipt_security_legacy_status(uuid) to service_role;
alter function public.request_trust_pass(uuid,text) rename to request_trust_pass_before_receipt_security;
revoke all on function public.request_trust_pass_before_receipt_security(uuid,text) from public,anon,authenticated,service_role;
create function public.request_trust_pass(p_uid uuid,p_request_id text) returns jsonb language plpgsql security definer set search_path='' as $$begin
 perform 1 from receipt_security_private.controls where id for update;
 if receipt_security_private.protected(p_uid) then return jsonb_build_object('granted',false,'reason','receipt-security-protected');end if;
 return public.request_trust_pass_before_receipt_security(p_uid,p_request_id);
end $$;
revoke all on function public.request_trust_pass(uuid,text) from public,anon,authenticated;
grant execute on function public.request_trust_pass(uuid,text) to service_role;

-- All fixture worker actions require a synthetic dual-permission payment admin.
-- There is deliberately no HTTP worker/verdict endpoint and no real-cleared state.
create function public.receipt_security_command(p_actor uuid,p_action text,p_id uuid default null,p_payload jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare c receipt_security_private.controls%rowtype;a receipt_security_private.assets%rowtype;v receipt_security_private.verdicts%rowtype;
 n timestamptz;v_day date;rid uuid;oid uuid;br receipt_security_private.body_reads%rowtype;quota bigint;b bigint;ver integer;result text;dpath text;begin
 select * into c from receipt_security_private.controls where id for update;
 if not found or not checkout_private.synthetic(p_actor) then raise exception 'Synthetic foundations unavailable' using errcode='42501';end if;
 n:=clock_timestamp();v_day:=(n at time zone 'Africa/Lagos')::date;
 if p_action in ('lease','heartbeat','verdict','recover','retry','stop') then
  if not c.fixtures_enabled or not checkout_private.admin(p_actor) then raise exception 'Synthetic fixture operator required' using errcode='42501';end if;
  -- Hold profile/allowlist so live revocation wins before a worker publication.
  perform 1 from public.users where id=p_actor::text for update;
  perform 1 from checkout_private.payment_admins where user_id=p_actor and enabled for share;
  if not checkout_private.admin(p_actor) then raise exception 'Synthetic fixture operator required' using errcode='42501';end if;
 end if;
 n:=clock_timestamp();v_day:=(n at time zone 'Africa/Lagos')::date;
 if p_action='reserve' then
  if not c.uploads_enabled or not receipt_security_private.protected(p_actor) then raise exception 'Quarantine uploads paused' using errcode='55000';end if;
  oid:=(p_payload->>'orderId')::uuid;
  perform public.checkout_command_before_receipt_security(p_actor,'get',oid,'{}');
  n:=clock_timestamp();v_day:=(n at time zone 'Africa/Lagos')::date;
  select * into a from receipt_security_private.assets where id=p_id;
  if found then
   if a.user_id<>p_actor or a.order_id<>oid or a.mime is distinct from p_payload->>'mime' then raise exception 'Reservation identity conflict' using errcode='22023';end if;
   if a.state not in ('uploading','quarantined','processing','simulated_clear') or (a.state='uploading' and a.upload_expires_at<=n) then raise exception 'Reservation expired' using errcode='55000';end if;
   return to_jsonb(a);
  end if;
  if not exists(select 1 from checkout_private.orders where id=oid and user_id=p_actor and status in ('awaiting_payment','receipt_submitted','rejected')) then raise exception 'Owner editable order required' using errcode='42501';end if;
  b:=(p_payload->>'maxBytes')::integer;
  if b is null or b not between 1 and 5242880 or p_payload->>'mime' not in ('image/png','image/jpeg','image/webp','application/pdf') then raise exception 'Invalid reservation' using errcode='22023';end if;
  if (select count(*) from receipt_security_private.assets where state in ('uploading','quarantined','processing'))>=c.max_queue
   or (select count(*) from receipt_security_private.assets where state='uploading')>=c.max_uploads then raise exception 'Quarantine capacity full' using errcode='54000';end if;
  foreach result in array array['global',p_actor::text] loop
   quota:=case when result='global' then c.global_bytes else c.account_bytes end;
   select used into b from receipt_security_private.budgets where budgets.day=v_day and subject=result;
   if coalesce(b,0)+(p_payload->>'maxBytes')::integer>quota then raise exception 'Shared byte allowance exhausted' using errcode='54000';end if;
  end loop;
  insert into receipt_security_private.assets(id,order_id,user_id,path,mime,reserved_bytes,upload_expires_at)
   values(p_id,oid,p_actor,p_actor||'/'||oid||'/'||p_id,p_payload->>'mime',(p_payload->>'maxBytes')::integer,n+interval '60 seconds') returning * into a;
  insert into receipt_security_private.budgets values(v_day,'global',a.reserved_bytes),(v_day,p_actor::text,a.reserved_bytes)
   on conflict(day,subject) do update set used=receipt_security_private.budgets.used+excluded.used;
  insert into receipt_security_private.events(asset_id,actor_id,kind) values(a.id,p_actor,'reserved');return to_jsonb(a);
 end if;
 if p_action in ('read_reserve','read_release') then
  if not receipt_security_private.protected(p_actor) then raise exception 'Protected owner required' using errcode='42501';end if;
  if p_action='read_release' then
   select * into br from receipt_security_private.body_reads where id=p_id for update;
   if br.user_id is distinct from p_actor then raise exception 'Read owner required' using errcode='42501';end if;
   if br.state='active' then
    update receipt_security_private.body_reads set state='released' where id=br.id;
    insert into receipt_security_private.events(asset_id,actor_id,kind) values(br.asset_id,p_actor,'body_released');
   end if;
   return jsonb_build_object('released',true);
  end if;
  if not c.uploads_enabled then raise exception 'Body admission paused' using errcode='55000';end if;
  select * into a from receipt_security_private.assets where id=(p_payload->>'assetId')::uuid;
  if a.user_id is distinct from p_actor or (a.state not in ('uploading','quarantined','processing','simulated_clear') or (a.state='uploading' and a.upload_expires_at<=n)) then raise exception 'Body owner/reservation required' using errcode='42501';end if;
  perform public.checkout_command_before_receipt_security(p_actor,'get',a.order_id,'{}');
  n:=clock_timestamp();v_day:=(n at time zone 'Africa/Lagos')::date;
  if a.state='uploading' and a.upload_expires_at<=n then raise exception 'Upload expired during authorization' using errcode='55000';end if;
  select * into br from receipt_security_private.body_reads where id=p_id;
  if found then
   if br.user_id<>p_actor or br.asset_id<>a.id or br.bytes<>a.reserved_bytes then raise exception 'Read identity conflict' using errcode='22023';end if;
   if br.state<>'active' or br.expires_at<=n then raise exception 'Read reservation expired' using errcode='55000';end if;
   return jsonb_build_object('reserved',true);
  end if;
  if (select count(*) from receipt_security_private.body_reads where state='active')>=c.max_uploads then raise exception 'Shared body admission full' using errcode='54000';end if;
  foreach result in array array['ingress:global','ingress:'||p_actor::text] loop
   quota:=case when result='ingress:global' then c.global_bytes else c.account_bytes end;
   select used into b from receipt_security_private.budgets where budgets.day=v_day and subject=result;
   if coalesce(b,0)+a.reserved_bytes>quota then raise exception 'Shared ingress byte allowance exhausted' using errcode='54000';end if;
  end loop;
  insert into receipt_security_private.body_reads(id,asset_id,user_id,bytes,expires_at) values(p_id,a.id,p_actor,a.reserved_bytes,n+interval '60 seconds');
  insert into receipt_security_private.budgets values(v_day,'ingress:global',a.reserved_bytes),(v_day,'ingress:'||p_actor::text,a.reserved_bytes)
   on conflict(day,subject) do update set used=receipt_security_private.budgets.used+excluded.used;
  insert into receipt_security_private.events(asset_id,actor_id,kind) values(a.id,p_actor,'body_reserved');
  return jsonb_build_object('reserved',true);
 end if;
 if p_action='recover' then
  for br in select * from receipt_security_private.body_reads where state='active' and expires_at<=n for update loop
   update receipt_security_private.body_reads set state='expired' where id=br.id;
   insert into receipt_security_private.events(asset_id,actor_id,kind) values(br.asset_id,p_actor,'body_expired');
  end loop;
  for a in select * from receipt_security_private.assets where (state='uploading' and upload_expires_at<=n) or (state='processing' and lease_expires_at<=n) order by id for update loop
   update receipt_security_private.assets set state=case when a.state='uploading' or attempts>=3 then 'failed' else 'quarantined' end,lease_token=null,lease_expires_at=null,generation=generation+1 where id=a.id;
   insert into receipt_security_private.events(asset_id,actor_id,kind,generation) values(a.id,p_actor,case when a.state='uploading' then 'upload_expired' else 'lease_expired' end,a.generation+1);
  end loop;return jsonb_build_object('recovered',true);
 end if;
 if p_action='stop' then
  update receipt_security_private.controls set uploads_enabled=false,processing_enabled=false where id;
  update receipt_security_private.body_reads set state='expired' where state='active';
  update receipt_security_private.assets set state='failed',lease_token=null,lease_expires_at=null,generation=generation+1 where state in ('uploading','processing');
  insert into receipt_security_private.events(actor_id,kind) values(p_actor,'stopped');return jsonb_build_object('stopped',true);
 end if;
 if p_action='lease' then
  if not c.processing_enabled then raise exception 'Processing paused' using errcode='55000';end if;
  -- Expired leases still occupy capacity until explicit, audited recovery.
  if (select count(*) from receipt_security_private.assets where state='processing')>=c.max_processing then raise exception 'Processing capacity full' using errcode='54000';end if;
  select * into a from receipt_security_private.assets where state='quarantined' and attempts<3 order by created_at,id limit 1 for update;
  if not found then return jsonb_build_object('idle',true);end if;
  n:=clock_timestamp();
  update receipt_security_private.assets set state='processing',lease_token=gen_random_uuid(),lease_expires_at=n+interval '30 seconds',lease_started_at=n,lease_actor=p_actor,lease_policy=c.policy_version,generation=generation+1,attempts=attempts+1 where id=a.id returning * into a;
  insert into receipt_security_private.events(asset_id,actor_id,kind,generation) values(a.id,p_actor,'leased',a.generation);return to_jsonb(a);
 end if;
 select * into a from receipt_security_private.assets where id=p_id for update;
 n:=clock_timestamp();
 if not found then raise exception 'Quarantine asset unavailable' using errcode='42501';end if;
 if p_action in ('prepare','complete') then
  if a.user_id<>p_actor or not receipt_security_private.protected(p_actor) then raise exception 'Owner required' using errcode='42501';end if;
  perform public.checkout_command_before_receipt_security(p_actor,'get',a.order_id,'{}');
  n:=clock_timestamp();v_day:=(n at time zone 'Africa/Lagos')::date;
  if a.state='uploading' and a.upload_expires_at<=n then raise exception 'Upload expired during authorization' using errcode='55000';end if;
  if a.sha256 is not null then
   if (a.sha256,a.bytes) is distinct from (p_payload->>'sha256',(p_payload->>'bytes')::integer) then raise exception 'Immutable original mismatch' using errcode='22023';end if;
   if a.state<>'uploading' then return checkout_private.order_json((select o from checkout_private.orders o where id=a.order_id));end if;
  end if;
  if not c.uploads_enabled or a.state<>'uploading' or a.upload_expires_at<=n then raise exception 'Upload lease expired or paused' using errcode='55000';end if;
  if p_action='prepare' then
   if (p_payload->>'bytes')::integer is null or (p_payload->>'bytes')::integer not between 1 and a.reserved_bytes or coalesce(p_payload->>'sha256','')!~'^[0-9a-f]{64}$' then raise exception 'Bounded digest required' using errcode='22023';end if;
   if a.sha256 is null then insert into receipt_security_private.events(asset_id,actor_id,kind) values(a.id,p_actor,'prepared');end if;
   update receipt_security_private.assets set bytes=(p_payload->>'bytes')::integer,sha256=p_payload->>'sha256' where id=a.id returning * into a;
   return to_jsonb(a);
  end if;
  if not exists(select 1 from storage.objects where bucket_id='checkout-receipts' and name=a.path) then raise exception 'Original unavailable' using errcode='55000';end if;
  perform public.checkout_command_before_receipt_security(p_actor,'reserve_receipt',a.order_id,jsonb_build_object('receiptId',a.id,'mime',a.mime,'bytes',(p_payload->>'bytes')::integer,'sha256',p_payload->>'sha256'));
  perform public.checkout_command_before_receipt_security(p_actor,'finish_receipt',a.order_id,jsonb_build_object('receiptId',a.id));
  update receipt_security_private.assets set bytes=(p_payload->>'bytes')::integer,sha256=p_payload->>'sha256',state='quarantined' where id=a.id;
  insert into receipt_security_private.events(asset_id,actor_id,kind) values(a.id,p_actor,'quarantined');
  return checkout_private.order_json((select o from checkout_private.orders o where id=a.order_id));
 end if;
 if p_action='retry' then
  if not exists(select 1 from checkout_private.receipts where id=a.id and state='ready') or not exists(select 1 from storage.objects where bucket_id='checkout-receipts' and name=a.path) then raise exception 'Finalized original required for retry' using errcode='55000';end if;
  if not c.processing_enabled or a.sha256 is null or a.state not in ('failed','simulated_reject','simulated_clear') or a.attempts>=3 then raise exception 'Retry unavailable' using errcode='55000';end if;
  if (select count(*) from receipt_security_private.assets where state in ('uploading','quarantined','processing'))>=c.max_queue then raise exception 'Queue full' using errcode='54000';end if;
  update receipt_security_private.assets set state='quarantined',generation=generation+1,lease_token=null,lease_expires_at=null where id=a.id;
  insert into receipt_security_private.events(asset_id,actor_id,kind,generation) values(a.id,p_actor,'retry',a.generation+1);return jsonb_build_object('queued',true);
 end if;
 if p_action='verdict' then
  select * into v from receipt_security_private.verdicts where asset_id=a.id and generation=(p_payload->>'generation')::integer;
  if found then
   if v.worker_id<>p_actor or v.original_sha256 is distinct from p_payload->>'originalSha256' or v.result is distinct from p_payload->>'result'
    or v.lease_token_hash is distinct from encode(sha256(convert_to(p_payload->>'leaseToken','UTF8')),'hex') then raise exception 'Verdict replay conflict' using errcode='22023';end if;
   return jsonb_build_object('simulated',true,'verdictId',v.id,'path',(select path from receipt_security_private.derivatives where id=v.id),'result',v.result,'approvalsBlocked',true);
  end if;
 end if;
 if p_action in ('heartbeat','verdict') then
  if not c.processing_enabled or a.state<>'processing' or a.lease_token is distinct from (p_payload->>'leaseToken')::uuid or a.lease_expires_at<=n
   or a.lease_actor is distinct from p_actor or a.lease_policy is distinct from c.policy_version or a.generation is distinct from (p_payload->>'generation')::integer then raise exception 'Stale processing lease' using errcode='55000';end if;
  if p_action='heartbeat' then
   -- Bounded total lease: repeated heartbeats cannot extend forever.
   update receipt_security_private.assets set lease_expires_at=least(n+interval '15 seconds',lease_started_at+interval '60 seconds') where id=a.id;
   insert into receipt_security_private.events(asset_id,actor_id,kind,generation) values(a.id,p_actor,'heartbeat',a.generation);return jsonb_build_object('renewed',true);
  end if;
  result:=p_payload->>'result';
  if result is null or result not in ('simulated_clear','simulated_reject') or p_payload->>'originalSha256' is distinct from a.sha256 then raise exception 'Explicit simulated verdict and exact digest required' using errcode='22023';end if;
  ver:=(select coalesce(max(version),0)+1 from receipt_security_private.verdicts where asset_id=a.id);rid:=gen_random_uuid();
  insert into receipt_security_private.verdicts values(rid,a.id,ver,c.policy_version,a.sha256,result,true,p_actor,a.generation,encode(sha256(convert_to(a.lease_token::text,'UTF8')),'hex'),n);
  if result='simulated_clear' then
   -- Fixture bytes are verified against this digest by the trusted local helper.
   if p_payload->>'derivativeSha256' is distinct from 'c9bde0e09c7acf8c95f3b99be4b8c991c9508d64b6ec89b45cb0f208bdf5b511' or (p_payload->>'derivativeBytes')::integer is distinct from 8820 then raise exception 'Known synthetic fixture required' using errcode='22023';end if;
   dpath:=a.user_id||'/'||a.id||'/'||rid||'.png';
   insert into receipt_security_private.derivatives(id,asset_id,path,sha256,bytes,mime,simulated) values(rid,a.id,dpath,'c9bde0e09c7acf8c95f3b99be4b8c991c9508d64b6ec89b45cb0f208bdf5b511',8820,'image/png',true);
  end if;
  update receipt_security_private.assets set state=result,lease_token=null,lease_expires_at=null where id=a.id;
  insert into receipt_security_private.events(asset_id,actor_id,kind,generation) values(a.id,p_actor,'verdict',a.generation);
  return jsonb_build_object('simulated',true,'verdictId',rid,'path',dpath,'result',result,'approvalsBlocked',true);
 end if;
 raise exception 'Unknown receipt security command' using errcode='22023';
end $$;
revoke all on all functions in schema receipt_security_private from public,anon,authenticated,service_role;
revoke all on function public.receipt_security_command(uuid,text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.receipt_security_command(uuid,text,uuid,jsonb) to service_role;
commit;
