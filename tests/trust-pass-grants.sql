-- Disposable, synthetic, rollback-isolated service-bridge decisions.
\set ON_ERROR_STOP on
begin;
insert into auth.users(id,email,email_confirmed_at)
select ('f3000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'trust-pass-'||n||'@example.invalid',now()
from generate_series(1,4)n;
insert into public.verification_requests(id,data)
select 'synthetic-trust-receipt-'||n,jsonb_build_object('userId','f3000000-0000-4000-8000-'||lpad(n::text,12,'0'),'status','pending','planId','monthly','amount',2500,'receiptUrl','synthetic://receipt')
from generate_series(1,4)n;
insert into retail_private.accounts(user_id,enabled) values('f3000000-0000-4000-8000-000000000001',true);
do $$
declare u uuid:='f3000000-0000-4000-8000-000000000001';p jsonb;v bigint;r jsonb;
begin
 select data,version into p,v from public.users where id=u::text;
 assert not (select enabled from retail_private.controls where id),'Default control remains off';
 assert public.retail_preview_enrolled(u),'Enrollment is independent of display controls';
 r:=public.request_trust_pass(u,'synthetic-trust-receipt-1');
 assert r='{"granted":false,"reason":"preview-enrolled"}'::jsonb;
 assert (select data=p and version=v from public.users where id=u::text),'Denied issuance leaves profile/version unchanged';
 assert (select data->>'status'='pending' and data->>'amount'='2500' from public.verification_requests where id='synthetic-trust-receipt-1');
 assert public.request_trust_pass(u,'synthetic-trust-receipt-2')->>'reason'='invalid-receipt';
 update retail_private.accounts set enabled=false where user_id=u;
 r:=public.request_trust_pass(u,'synthetic-trust-receipt-1');
 assert r->>'granted'='true','Non-enrolled legacy access remains available';
 assert (r->>'expiresAt')::timestamptz between clock_timestamp()+interval '23 hours 59 minutes' and clock_timestamp()+interval '24 hours';
 select data,version into p,v from public.users where id=u::text;
 assert public.request_trust_pass(u,'synthetic-trust-receipt-1')->>'reason'='already-pro';
 assert (select data=p and version=v from public.users where id=u::text),'Retry does not extend the pass';
 update retail_private.accounts set enabled=true where user_id=u;
 assert (select data=p and version=v from public.users where id=u::text),'Enrollment preserves historical temporary access';
 assert public.request_trust_pass(u,'synthetic-trust-receipt-1')->>'reason'='preview-enrolled';
end $$;
-- Existing paid and previously-used profiles retain their original decisions.
do $$
declare u uuid:='f3000000-0000-4000-8000-000000000002';p jsonb;r jsonb;plan text;
begin
 foreach plan in array array['pro','weekly','monthly','term','annual','lifetime','jamb_sprint','waec_final','jamb_waec'] loop
  update public.users set data=data||jsonb_build_object('subscription',plan,'proExpiresAt',now()+interval '2 days') where id=u::text;
  select data into p from public.users where id=u::text;
  assert public.request_trust_pass(u,'synthetic-trust-receipt-2')->>'reason'='already-pro';
  assert (select data=p from public.users where id=u::text),'Purchased duration must not change';
 end loop;
 update public.users set data=data||'{"subscription":"pro","trustPassRequestId":"synthetic-old-request","proExpiresAt":{"__ts":{"s":0,"n":0}}}' where id=u::text;
 assert public.request_trust_pass(u,'synthetic-trust-receipt-2')->>'reason'='already-used';
 update public.users set data=data||'{"subscription":"free","proExpiresAt":null}' where id=u::text;
 assert public.request_trust_pass(u,'synthetic-trust-receipt-2')->>'reason'='already-used';
 update public.verification_requests set data=data||'{"status":"approved"}' where id='synthetic-trust-receipt-2';
 assert public.request_trust_pass(u,'synthetic-trust-receipt-2')->>'reason'='invalid-receipt';
end $$;
-- No malformed/foreign receipt and no browser RPC may manufacture a grant.
do $$
declare u uuid:='f3000000-0000-4000-8000-000000000003';url jsonb;
begin
 foreach url in array array['null'::jsonb,'false'::jsonb,'0'::jsonb,'""'::jsonb] loop
  update public.verification_requests set data=jsonb_set(data,'{receiptUrl}',url) where id='synthetic-trust-receipt-3';
  assert public.request_trust_pass(u,'synthetic-trust-receipt-3')->>'reason'='invalid-receipt';
 end loop;
 assert (select data->>'subscription'='free' from public.users where id=u::text);
 assert not has_function_privilege('anon','public.request_trust_pass(uuid,text)','EXECUTE');
 assert not has_function_privilege('authenticated','public.request_trust_pass(uuid,text)','EXECUTE');
 assert not has_function_privilege('authenticated','public.retail_preview_enrolled(uuid)','EXECUTE');
 assert not has_function_privilege('authenticated','retail_private.lock_enrollment_profile()','EXECUTE');
 assert has_function_privilege('service_role','public.request_trust_pass(uuid,text)','EXECUTE');
end $$;
\echo 'PASS: atomic Trust Pass issuance, enrollment gate, purchased/legacy compatibility, receipt validation and RPC privileges'
rollback;
