begin;
-- Unreleased, local synthetic checkout. No accounts, administrators, payment
-- configuration or purchases are seeded. Legacy financial records are retained.
create schema checkout_private;
revoke all on schema checkout_private from public,anon,authenticated;
create table checkout_private.controls(id boolean primary key check(id),enabled boolean not null default false);
insert into checkout_private.controls values(true,false);
create table checkout_private.accounts(user_id uuid primary key references auth.users(id),enabled boolean not null default false);
create table checkout_private.payment_admins(user_id uuid primary key references auth.users(id),enabled boolean not null default false);
create table checkout_private.payment_configs(id uuid primary key default gen_random_uuid(),bank_name text not null check(length(bank_name) between 3 and 100 and bank_name like 'Synthetic %'),account_name text not null check(length(account_name) between 3 and 120 and account_name like 'Synthetic %'),account_number text not null check(account_number='0000000000'),synthetic boolean not null check(synthetic),created_at timestamptz not null default now());
create table checkout_private.configuration(id boolean primary key check(id),payment_id uuid references checkout_private.payment_configs(id),catalog_version bigint not null default 1);
insert into checkout_private.configuration(id) values(true);
create table checkout_private.orders(
 id uuid primary key,user_id uuid not null references auth.users(id),reference text unique not null,
 plan_id text not null,plan_name text not null,days integer not null check(days>0),amount integer not null check(amount>0),currency text not null check(currency='NGN'),catalog_version bigint not null,catalog_snapshot jsonb not null,payment_snapshot jsonb not null,
 status text not null default 'awaiting_payment' check(status in ('awaiting_payment','receipt_submitted','pending_verification','approved','rejected')),
 created_at timestamptz not null default now(),submitted_at timestamptz,current_receipt uuid,rejection_reason text,granted_expires_at timestamptz,welcome_claimed_at timestamptz
);
create index checkout_orders_owner on checkout_private.orders(user_id,created_at desc);
create index checkout_orders_queue on checkout_private.orders(created_at) where status='pending_verification';
create table checkout_private.receipts(
 id uuid primary key,order_id uuid not null references checkout_private.orders(id),revision integer not null,state text not null default 'reserved' check(state in ('reserved','ready')),
 path text unique not null,mime text not null check(mime in ('image/png','image/jpeg','image/webp','application/pdf')),bytes integer not null check(bytes between 1 and 5242880),sha256 text not null check(sha256~'^[0-9a-f]{64}$'),created_at timestamptz not null default now(),ready_at timestamptz,unique(order_id,revision)
);
alter table checkout_private.orders add constraint checkout_current_receipt foreign key(current_receipt) references checkout_private.receipts(id);
create index checkout_receipts_order on checkout_private.receipts(order_id,revision);
create table checkout_private.decisions(id uuid primary key,order_id uuid not null references checkout_private.orders(id),receipt_id uuid not null references checkout_private.receipts(id),reviewer_id uuid not null references auth.users(id),decision text not null check(decision in ('approve','reject')),reason text,transaction_key text,amount integer,created_at timestamptz not null default now());
create index checkout_decisions_order on checkout_private.decisions(order_id,created_at);
create table checkout_private.events(id bigint generated always as identity primary key,order_id uuid not null references checkout_private.orders(id),actor_id uuid not null references auth.users(id),kind text not null,receipt_id uuid,created_at timestamptz not null default now());
create index checkout_events_order on checkout_private.events(order_id,id);
-- A global canonical reservation prevents reuse across new checkout orders and
-- existing institutional payment approvals, including concurrent writers.
create table checkout_private.bank_transactions(reference_key text primary key,source text not null,source_id text not null,created_at timestamptz not null default now(),unique(source,source_id));
insert into checkout_private.bank_transactions(reference_key,source,source_id)
select approval_ref_key,'institutional',id::text from public.institutional_terms where approval_ref_key is not null;
create function checkout_private.reserve_institutional_payment() returns trigger language plpgsql security definer set search_path='' as $$begin
 if new.approval_ref_key is not null and (tg_op='INSERT' or old.approval_ref_key is distinct from new.approval_ref_key) then
  insert into checkout_private.bank_transactions(reference_key,source,source_id) values(new.approval_ref_key,'institutional',new.id::text);
 end if;return new;end $$;
create trigger checkout_institutional_payment after insert or update on public.institutional_terms for each row execute function checkout_private.reserve_institutional_payment();

alter table retail_private.core_grants add column checkout_order_id uuid unique references checkout_private.orders(id);
alter table retail_private.core_grants drop constraint core_grants_source_check;
alter table retail_private.core_grants add constraint core_grants_source_check check((source='synthetic_preview' and checkout_order_id is null) or (source='checkout_preview' and checkout_order_id is not null));
create function checkout_private.protect_grant() returns trigger language plpgsql security definer set search_path='' as $$begin
 if tg_op<>'INSERT' and old.checkout_order_id is not null then raise exception 'Purchased activation is immutable' using errcode='42501';end if;
 if tg_op<>'DELETE' and new.checkout_order_id is not null and not exists(select 1 from checkout_private.orders o where o.id=new.checkout_order_id and o.status='approved' and o.user_id=new.user_id and o.plan_id=new.plan_id and o.granted_expires_at=new.expires_at) then raise exception 'Approved order required' using errcode='42501';end if;
 if tg_op='DELETE' then return old;end if;return new;end $$;
create trigger checkout_grant before insert or update or delete on retail_private.core_grants for each row execute function checkout_private.protect_grant();

create function checkout_private.immutable() returns trigger language plpgsql set search_path='' as $$begin raise exception 'Financial history is immutable' using errcode='42501';end $$;
create function checkout_private.preserve_order() returns trigger language plpgsql set search_path='' as $$begin
 if tg_op='DELETE' then raise exception 'Order history must be retained' using errcode='42501';end if;
 if (new.id,new.user_id,new.reference,new.plan_id,new.plan_name,new.days,new.amount,new.currency,new.catalog_version,new.catalog_snapshot,new.payment_snapshot,new.created_at) is distinct from (old.id,old.user_id,old.reference,old.plan_id,old.plan_name,old.days,old.amount,old.currency,old.catalog_version,old.catalog_snapshot,old.payment_snapshot,old.created_at) then raise exception 'Order snapshot is immutable' using errcode='42501';end if;
 if old.status='approved' and (new.status,new.current_receipt,new.granted_expires_at) is distinct from (old.status,old.current_receipt,old.granted_expires_at) then raise exception 'Approved order is immutable' using errcode='42501';end if;return new;end $$;
create trigger checkout_order_immutable before update or delete on checkout_private.orders for each row execute function checkout_private.preserve_order();
create function checkout_private.preserve_receipt() returns trigger language plpgsql set search_path='' as $$begin
 if tg_op='DELETE' or old.state='ready' or (new.id,new.order_id,new.revision,new.path,new.mime,new.bytes,new.sha256,new.created_at) is distinct from (old.id,old.order_id,old.revision,old.path,old.mime,old.bytes,old.sha256,old.created_at) then raise exception 'Receipt revision is immutable' using errcode='42501';end if;return new;end $$;
create trigger checkout_receipt_immutable before update or delete on checkout_private.receipts for each row execute function checkout_private.preserve_receipt();
create function checkout_private.catalog_change() returns trigger language plpgsql security definer set search_path='' as $$begin update checkout_private.configuration set catalog_version=catalog_version+1 where id;return null;end $$;
create trigger checkout_catalog_version before insert or update or delete on retail_private.catalog for each statement execute function checkout_private.catalog_change();
do $$declare t text;begin
 foreach t in array array['controls','accounts','payment_admins','payment_configs','configuration','orders','receipts','decisions','events','bank_transactions'] loop
  execute format('alter table checkout_private.%I enable row level security',t);
  execute format('revoke all on checkout_private.%I from public,anon,authenticated',t);
 end loop;
 foreach t in array array['payment_configs','decisions','events','bank_transactions'] loop
  execute format('create trigger checkout_immutable before update or delete on checkout_private.%I for each row execute function checkout_private.immutable()',t);
 end loop;
end $$;
create function checkout_private.synthetic(u uuid) returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from auth.users where id=u and lower(email) like '%@example.invalid')$$;
create function checkout_private.admin(u uuid) returns boolean language sql stable security definer set search_path='' as $$select checkout_private.synthetic(u) and exists(select 1 from checkout_private.payment_admins a join public.users p on p.id=a.user_id::text where a.user_id=u and a.enabled and p.data->>'role'='admin')$$;
create function checkout_private.eligible(u uuid) returns boolean language sql stable security definer set search_path='' as $$select checkout_private.synthetic(u) and retail_private.enabled(u) and exists(select 1 from checkout_private.accounts where user_id=u and enabled)$$;
-- The existing enrollment/profile barrier also serializes checkout enrollment.
create trigger checkout_enrollment_profile before insert or update on checkout_private.accounts for each row execute function retail_private.lock_enrollment_profile();
create function checkout_private.order_json(o checkout_private.orders) returns jsonb language sql stable security definer set search_path='' as $$
 select (to_jsonb(o)-'user_id')||jsonb_build_object('receipts',coalesce((select jsonb_agg(to_jsonb(r)-'path' order by r.revision) from checkout_private.receipts r where r.order_id=o.id),'[]'::jsonb),'decisions',coalesce((select jsonb_agg(to_jsonb(d)-'transaction_key' order by d.created_at) from checkout_private.decisions d where d.order_id=o.id),'[]'::jsonb))
$$;

-- Service-only bridge. API verifies Auth and supplies p_actor; no browser can
-- call a caller-supplied-identity RPC. Each mutation locks controls -> profile
-- -> order. Configuration operations never wait for profiles/orders.
create function public.checkout_command(p_actor uuid,p_action text,p_order uuid default null,p_payload jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare o checkout_private.orders%rowtype;r checkout_private.receipts%rowtype;d checkout_private.decisions%rowtype;
 c retail_private.catalog%rowtype;cfg checkout_private.payment_configs%rowtype;catalog_state checkout_private.configuration%rowtype;
 owner uuid;profile jsonb;ex timestamptz;base timestamptz;key text;v_now timestamptz:=clock_timestamp();admin boolean;rid uuid;grant_id uuid;
begin
 perform 1 from checkout_private.controls where id and enabled for share;
 if not found then raise exception 'Checkout unavailable' using errcode='42501';end if;
 perform 1 from retail_private.controls where id and enabled for share;
 admin:=checkout_private.admin(p_actor);
 if p_action='configure' then perform 1 from checkout_private.configuration where id for update;end if;
 if p_action in ('queue','configure') then
  perform 1 from public.users where id=p_actor::text for update;
  perform 1 from checkout_private.payment_admins where user_id=p_actor and enabled for share;
  admin:=checkout_private.admin(p_actor);
 end if;
 if p_action in ('queue','configure') and not admin then raise exception 'Payment administrator required' using errcode='42501';end if;
 if p_action='configure' then
  perform 1 from checkout_private.configuration where id for update;
  insert into checkout_private.payment_configs(bank_name,account_name,account_number,synthetic) values(p_payload->>'bankName',p_payload->>'accountName',p_payload->>'accountNumber',true) returning * into cfg;
  update checkout_private.configuration set payment_id=cfg.id where id;
  return jsonb_build_object('configured',true,'version',cfg.id);
 end if;
 if p_action='queue' then return jsonb_build_object('orders',coalesce((select jsonb_agg(checkout_private.order_json(x) order by x.created_at) from (select * from checkout_private.orders order by (status='pending_verification') desc,created_at desc limit 100)x),'[]'::jsonb));end if;
 if p_action='catalog' then
  if not checkout_private.eligible(p_actor) then raise exception 'Checkout not assigned' using errcode='42501';end if;
  return jsonb_build_object('plans',(select jsonb_agg(jsonb_build_object('id',id,'name',name,'amount',amount,'days',days,'recommended',recommended) order by ordinal) from retail_private.catalog where id<>'basic'),'orders',coalesce((select jsonb_agg(checkout_private.order_json(x) order by x.created_at desc) from (select * from checkout_private.orders where user_id=p_actor order by created_at desc limit 50)x),'[]'::jsonb));
 end if;
 if p_action='create' then
  select * into catalog_state from checkout_private.configuration where id for share;
  select * into cfg from checkout_private.payment_configs where id=catalog_state.payment_id and synthetic;
  if not found then raise exception 'Payment details unavailable' using errcode='55000';end if;
  select data into profile from public.users where id=p_actor::text for update;
  if not found or not checkout_private.eligible(p_actor) then raise exception 'Checkout not assigned' using errcode='42501';end if;
  v_now:=clock_timestamp();
  select * into o from checkout_private.orders where id=p_order;
  if found then
   if o.user_id<>p_actor or o.plan_id is distinct from p_payload->>'planId' then raise exception 'Order identity conflict' using errcode='42501';end if;
   return checkout_private.order_json(o);
  end if;
  if retail_private.legacy_pro(p_actor) and (profile->>'subscription'='lifetime' or profile->'proExpiresAt' is null or profile->'proExpiresAt'='null'::jsonb) then raise exception 'Permanent purchased access already held' using errcode='22023';end if;
  if (select count(*) from checkout_private.orders where user_id=p_actor and created_at>v_now-interval '1 day')>=20 then raise exception 'Daily order limit' using errcode='54000';end if;
  select * into c from retail_private.catalog where id=p_payload->>'planId' and id in ('weekly','monthly','term','annual');
  if not found then raise exception 'Choose a paid catalog plan' using errcode='22023';end if;
  insert into checkout_private.orders(id,user_id,reference,plan_id,plan_name,days,amount,currency,catalog_version,catalog_snapshot,payment_snapshot)
  values(p_order,p_actor,'AL-'||upper(replace(p_order::text,'-','')),c.id,c.name,c.days,c.amount,'NGN',catalog_state.catalog_version,to_jsonb(c),to_jsonb(cfg)) returning * into o;
  insert into checkout_private.events(order_id,actor_id,kind) values(o.id,p_actor,'order_created');
  return checkout_private.order_json(o);
 end if;
 select user_id into owner from checkout_private.orders where id=p_order;
 if not found or (owner<>p_actor and not admin) then raise exception 'Order unavailable' using errcode='42501';end if;
 perform 1 from public.users where id in (owner::text,p_actor::text) order by id for update;
 if owner<>p_actor or p_action='review' then
  perform 1 from checkout_private.payment_admins where user_id=p_actor and enabled for share;
  admin:=checkout_private.admin(p_actor);
  if not admin then raise exception 'Payment administrator required' using errcode='42501';end if;
 end if;
 if not checkout_private.eligible(owner) then raise exception 'Checkout not assigned' using errcode='42501';end if;
 select * into o from checkout_private.orders where id=p_order for update;
 v_now:=clock_timestamp();
 if p_action='get' then return checkout_private.order_json(o)||jsonb_build_object('access',retail_private.entitlement(owner));end if;
 if p_action='receipt_read' then
  select * into r from checkout_private.receipts where id=(p_payload->>'receiptId')::uuid and order_id=o.id and state='ready';
  if not found then raise exception 'Receipt unavailable' using errcode='42501';end if;
  return to_jsonb(r);
 end if;
 if p_action='reserve_receipt' then
  if owner<>p_actor then raise exception 'Owner required' using errcode='42501';end if;
  rid:=(p_payload->>'receiptId')::uuid;
  select * into r from checkout_private.receipts where id=rid;
  if found then
   if r.order_id<>o.id or (r.sha256,r.mime,r.bytes) is distinct from (p_payload->>'sha256',p_payload->>'mime',(p_payload->>'bytes')::integer) then raise exception 'Upload identity conflict' using errcode='42501';end if;
   if r.state='ready' and (o.current_receipt is distinct from r.id or o.status='rejected') then raise exception 'New receipt revision required' using errcode='22023';end if;
   return to_jsonb(r);
  end if;
  if o.status not in ('awaiting_payment','receipt_submitted','rejected') then raise exception 'Receipt cannot be changed now' using errcode='22023';end if;
  if (select count(*) from checkout_private.receipts where order_id=o.id)>=12 then raise exception 'Receipt revision limit' using errcode='54000';end if;
  insert into checkout_private.receipts(id,order_id,revision,path,mime,bytes,sha256)
  values(rid,o.id,(select count(*)+1 from checkout_private.receipts where order_id=o.id),owner||'/'||o.id||'/'||rid,p_payload->>'mime',(p_payload->>'bytes')::integer,p_payload->>'sha256') returning * into r;
  return to_jsonb(r);
 end if;
 if p_action='finish_receipt' then
  if owner<>p_actor then raise exception 'Owner required' using errcode='42501';end if;
  select * into r from checkout_private.receipts where id=(p_payload->>'receiptId')::uuid and order_id=o.id;
  if not found or not exists(select 1 from storage.objects where bucket_id='checkout-receipts' and name=r.path) then raise exception 'Uploaded receipt unavailable' using errcode='22023';end if;
  if r.state='ready' then
   if o.current_receipt=r.id and o.status<>'rejected' then return checkout_private.order_json(o);end if;
   raise exception 'New receipt revision required' using errcode='22023';
  end if;
  if o.status not in ('awaiting_payment','receipt_submitted','rejected') then raise exception 'Receipt cannot be changed now' using errcode='22023';end if;
  if r.state='reserved' then update checkout_private.receipts set state='ready',ready_at=v_now where id=r.id returning * into r;end if;
  update checkout_private.orders set status='receipt_submitted',current_receipt=r.id where id=o.id returning * into o;
  insert into checkout_private.events(order_id,actor_id,kind,receipt_id) values(o.id,p_actor,'receipt_ready',r.id);
  return checkout_private.order_json(o);
 end if;
 if p_action='submit' then
  if owner<>p_actor then raise exception 'Owner required' using errcode='42501';end if;
  if o.status='pending_verification' and o.current_receipt=(p_payload->>'receiptId')::uuid then return checkout_private.order_json(o);end if;
  if o.status<>'receipt_submitted' or o.current_receipt is distinct from (p_payload->>'receiptId')::uuid then raise exception 'Current receipt required' using errcode='22023';end if;
  update checkout_private.orders set status='pending_verification',submitted_at=v_now,rejection_reason=null where id=o.id returning * into o;
  insert into checkout_private.events(order_id,actor_id,kind,receipt_id) values(o.id,p_actor,'receipt_submitted',o.current_receipt);
  return checkout_private.order_json(o);
 end if;
 if p_action='review' then
  if not admin then raise exception 'Payment administrator required' using errcode='42501';end if;
  rid:=(p_payload->>'decisionId')::uuid;
  select * into d from checkout_private.decisions where id=rid;
  if found then
   if d.order_id<>o.id or d.reviewer_id<>p_actor or d.receipt_id is distinct from (p_payload->>'receiptId')::uuid or d.decision is distinct from p_payload->>'decision' or d.reason is distinct from nullif(p_payload->>'reason','') or d.amount is distinct from (p_payload->>'verifiedAmount')::integer or d.transaction_key is distinct from (case when p_payload->>'decision'='approve' then institutional_private.canonical_payment_reference(p_payload->>'transactionReference') else null end) then raise exception 'Decision identity conflict' using errcode='22023';end if;
   return checkout_private.order_json(o);
  end if;
  if o.status<>'pending_verification' or o.current_receipt is distinct from (p_payload->>'receiptId')::uuid then raise exception 'Current pending receipt required' using errcode='22023';end if;
  if p_payload->>'decision'='reject' then
   if length(btrim(coalesce(p_payload->>'reason',''))) not between 5 and 500 then raise exception 'Rejection explanation required' using errcode='22023';end if;
   update checkout_private.orders set status='rejected',rejection_reason=p_payload->>'reason' where id=o.id returning * into o;
  elsif p_payload->>'decision'='approve' then
   if (p_payload->>'verifiedAmount')::integer is distinct from o.amount or nullif(p_payload->>'transactionReference','') is null then raise exception 'Verified amount and bank transaction required' using errcode='22023';end if;
   key:=institutional_private.canonical_payment_reference(p_payload->>'transactionReference');
   insert into checkout_private.bank_transactions(reference_key,source,source_id) values(key,'checkout',o.id::text);
   select data into profile from public.users where id=owner::text;
   if retail_private.legacy_pro(owner) then
    if profile->>'subscription'='lifetime' or profile->'proExpiresAt' is null or profile->'proExpiresAt'='null'::jsonb then ex:=null;
    else
     base:=case when jsonb_typeof(profile->'proExpiresAt')='object' then to_timestamp(coalesce((profile#>>'{proExpiresAt,__ts,s}')::double precision,(profile#>>'{proExpiresAt,seconds}')::double precision)+coalesce((profile#>>'{proExpiresAt,__ts,n}')::double precision,(profile#>>'{proExpiresAt,nanoseconds}')::double precision,0)/1000000000) when jsonb_typeof(profile->'proExpiresAt')='number' then to_timestamp((profile->>'proExpiresAt')::double precision/1000) else (profile->>'proExpiresAt')::timestamptz end;
     ex:=greatest(v_now,base)+make_interval(days=>o.days);
     update public.users set data=data||jsonb_build_object('subscription',o.plan_id,'proExpiresAt',jsonb_build_object('__ts',jsonb_build_object('s',floor(extract(epoch from ex))::bigint,'n',0))) where id=owner::text;
    end if;
   else
    select max(expires_at) into base from retail_private.core_grants where user_id=owner and starts_at<=v_now and expires_at>v_now;
    ex:=greatest(coalesce(base,v_now),v_now)+make_interval(days=>o.days);
   end if;
   update checkout_private.orders set status='approved',granted_expires_at=ex where id=o.id returning * into o;
   if not retail_private.legacy_pro(owner) then
    insert into retail_private.core_grants(user_id,plan_id,starts_at,expires_at,source,checkout_order_id) values(owner,o.plan_id,v_now,ex,'checkout_preview',o.id) returning id into grant_id;
   end if;
  else raise exception 'Choose approval or rejection' using errcode='22023';end if;
  insert into checkout_private.decisions(id,order_id,receipt_id,reviewer_id,decision,reason,transaction_key,amount) values(rid,o.id,o.current_receipt,p_actor,p_payload->>'decision',nullif(p_payload->>'reason',''),key,(p_payload->>'verifiedAmount')::integer);
  insert into checkout_private.events(order_id,actor_id,kind,receipt_id) values(o.id,p_actor,'payment_'||o.status,o.current_receipt);
  return checkout_private.order_json(o);
 end if;
 if p_action='claim_welcome' then
  if owner<>p_actor or o.status<>'approved' then raise exception 'Confirmed approval required' using errcode='22023';end if;
  if o.welcome_claimed_at is not null or (o.granted_expires_at is not null and o.granted_expires_at<=v_now) or retail_private.entitlement(owner)->>'tier'<>'pro' then return jsonb_build_object('celebrate',false);end if;
  update checkout_private.orders set welcome_claimed_at=v_now where id=o.id;
  return jsonb_build_object('celebrate',true);
 end if;
 raise exception 'Unknown checkout action' using errcode='22023';
end $$;

-- Preserve the accepted legacy implementations and bridge their finite grants
-- onto checkout purchases only for explicitly enrolled synthetic participants.
-- The outer profile lock is held through both the original grant and its audit.
create function checkout_private.purchased_expiry(u uuid) returns timestamptz language sql stable security definer set search_path='' as $$
 select max(g.expires_at) from retail_private.core_grants g
 where g.user_id=u and g.checkout_order_id is not null and g.starts_at<=clock_timestamp() and g.expires_at>clock_timestamp()
 and checkout_private.synthetic(u) and exists(select 1 from checkout_private.accounts a where a.user_id=u and a.enabled)
$$;
alter function public.redeem_licence_code(text,text) rename to redeem_licence_code_before_checkout;
create function public.redeem_licence_code(p_key text,p_uid text)
returns table(status text,plan_id text,expires_at timestamptz,extended_from timestamptz)
language plpgsql security definer set search_path='' as $$
declare r record;base timestamptz;d integer;ex timestamptz;
begin
 if auth.uid() is null or auth.uid()::text<>p_uid then raise exception 'Signed-in owner required' using errcode='42501';end if;
 perform 1 from public.users where id=p_uid for update;
 base:=checkout_private.purchased_expiry(p_uid::uuid);
 select * into r from public.redeem_licence_code_before_checkout(p_key,p_uid);
 if r.status='ok' and r.expires_at is not null and base is not null then
  select days into d from public.plan_durations where plan=r.plan_id;
  ex:=greatest(r.expires_at,base+make_interval(days=>coalesce(d,30)));
  update public.users set data=data||jsonb_build_object('proExpiresAt',jsonb_build_object('__ts',jsonb_build_object('s',floor(extract(epoch from ex))::bigint,'n',0))) where id=p_uid;
  update public.licence_codes set expires_granted=ex where id=encode(sha256(convert_to(upper(p_key),'UTF8')),'hex');
  r.expires_at:=ex;r.extended_from:=greatest(r.extended_from,base);
 end if;
 return query select r.status,r.plan_id,r.expires_at,r.extended_from;
end $$;
alter function public.approve_pending_receipt(text,text,text) rename to approve_pending_receipt_before_checkout;
create function public.approve_pending_receipt(p_request_id text,p_user_id text,p_reviewer_id text)
returns timestamptz language plpgsql security definer set search_path='' as $$
declare base timestamptz;ex timestamptz;d integer;
begin
 perform 1 from public.verification_requests where id=p_request_id for update;
 perform 1 from public.users where id=p_user_id for update;
 base:=checkout_private.purchased_expiry(p_user_id::uuid);
 ex:=public.approve_pending_receipt_before_checkout(p_request_id,p_user_id,p_reviewer_id);
 if ex is not null and base is not null then
  select days into d from public.plan_durations where plan=(select data->>'planId' from public.verification_requests where id=p_request_id);
  ex:=greatest(ex,base+make_interval(days=>d));
  update public.users set data=data||jsonb_build_object('proExpiresAt',jsonb_build_object('__ts',jsonb_build_object('s',floor(extract(epoch from ex))::bigint,'n',0))) where id=p_user_id;
 end if;
 return ex;
end $$;
revoke all on function public.redeem_licence_code_before_checkout(text,text),public.approve_pending_receipt_before_checkout(text,text,text) from public,anon,authenticated,service_role;
revoke all on function public.redeem_licence_code(text,text),public.approve_pending_receipt(text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.redeem_licence_code(text,text) to authenticated;
grant execute on function public.approve_pending_receipt(text,text,text) to service_role;

-- Checkout participants never obtain new unverified legacy passes, even after
-- its display/control is switched off. Other legacy behavior stays intact.
alter function public.request_trust_pass(uuid,text) rename to request_trust_pass_before_checkout;
-- Avoid reversing the original receipt -> profile approval lock order in the
-- wrapper: the original function itself serializes issuance with enrollment.
create function public.request_trust_pass(p_uid uuid,p_request_id text) returns jsonb language plpgsql security definer set search_path='' as $$begin
 perform 1 from public.verification_requests where id=p_request_id for update;
 perform 1 from public.users where id=p_uid::text for update;
 if exists(select 1 from checkout_private.accounts where user_id=p_uid and enabled) then return jsonb_build_object('granted',false,'reason','checkout-enrolled');end if;
 return public.request_trust_pass_before_checkout(p_uid,p_request_id);
end $$;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('checkout-receipts','checkout-receipts',false,5242880,array['image/png','image/jpeg','image/webp','application/pdf']);
-- No browser storage policies: authenticated receipt bytes travel exclusively
-- through the account-bound, validating, no-store server routes.
create function checkout_private.preserve_object() returns trigger language plpgsql security definer set search_path='' as $$begin
 if old.bucket_id='checkout-receipts' and exists(select 1 from checkout_private.receipts where path=old.name and state='ready') then
  if tg_op='DELETE' or (to_jsonb(new)-'last_accessed_at') is distinct from (to_jsonb(old)-'last_accessed_at') then raise exception 'Receipt object must be retained' using errcode='42501';end if;
 end if;if tg_op='DELETE' then return old;end if;return new;end $$;
create trigger checkout_receipt_object before update or delete on storage.objects for each row execute function checkout_private.preserve_object();
revoke all on all functions in schema checkout_private from public,anon,authenticated;
revoke all on function public.checkout_command(uuid,text,uuid,jsonb),public.request_trust_pass(uuid,text),public.request_trust_pass_before_checkout(uuid,text) from public,anon,authenticated;
revoke all on function public.request_trust_pass_before_checkout(uuid,text) from service_role;
grant execute on function public.checkout_command(uuid,text,uuid,jsonb),public.request_trust_pass(uuid,text) to service_role;
commit;
