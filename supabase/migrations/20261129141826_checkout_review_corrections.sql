begin;
-- Preserve the existing command body, changing only deterministic queue ordering.
-- The aggregate must use the same pending-first ordering as the 100-row selection.
create or replace function public.checkout_command(p_actor uuid,p_action text,p_order uuid default null,p_payload jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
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
 if p_action='queue' then return jsonb_build_object('orders',coalesce((select jsonb_agg(checkout_private.order_json(x) order by (x.status='pending_verification') desc,x.created_at desc,x.id) from (select * from checkout_private.orders order by (status='pending_verification') desc,created_at desc,id limit 100)x),'[]'::jsonb));end if;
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

revoke all on function public.checkout_command(uuid,text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.checkout_command(uuid,text,uuid,jsonb) to service_role;
commit;
