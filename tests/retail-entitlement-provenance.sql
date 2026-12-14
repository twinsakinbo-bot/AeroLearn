-- Isolated synthetic identities; all profiles, receipts, codes and activity
-- below are rolled back. No real account, provider or transaction is used.
\set ON_ERROR_STOP on
begin;
\i /tmp/aerolearn-retail-fixture.sql

create function pg_temp.denied(q text, code text default '42501') returns void language plpgsql as $$begin
 begin execute q;exception when others then if sqlstate=code then return;else raise;end if;end;
 raise exception 'Unexpected success: %',q;
end $$;

-- Exercise the actual entitlement function, including every legacy paid ID
-- and timestamp encoding, rather than a separate copy of the decision logic.
do $$
declare u uuid; plan text; expiry jsonb; marker jsonb; p jsonb; before_profile jsonb;
 expected boolean; e jsonb; cases integer:=0;
begin
 foreach plan in array array['pro','weekly','monthly','term','annual','lifetime','jamb_sprint','waec_final','jamb_waec','free','unknown'] loop
  foreach marker in array array['{}'::jsonb,'{"trustPassRequestId":null}'::jsonb,'{"trustPassRequestId":""}'::jsonb,'{"trustPassRequestId":"synthetic-unverified-receipt"}'::jsonb] loop
   foreach expiry in array array[
    '{}'::jsonb, '{"proExpiresAt":null}'::jsonb,
    jsonb_build_object('proExpiresAt',now()+interval '2 days'),
    jsonb_build_object('proExpiresAt',extract(epoch from now()+interval '2 days')*1000),
    jsonb_build_object('proExpiresAt',jsonb_build_object('__ts',jsonb_build_object('s',extract(epoch from now()+interval '2 days'),'n',0))),
    jsonb_build_object('proExpiresAt',jsonb_build_object('seconds',extract(epoch from now()+interval '2 days'),'nanoseconds',0)),
    jsonb_build_object('proExpiresAt',now()-interval '2 days'),
    '{"proExpiresAt":"invalid expiry"}'::jsonb,
    '{"proExpiresAt":{}}'::jsonb
   ] loop
    cases:=cases+1;u:=gen_random_uuid();
    insert into auth.users(id,email,email_confirmed_at) values(u,'entitlement-'||u||'@example.invalid',now());
    p:=jsonb_build_object('subscription',plan)||marker||expiry;
    update public.users set data=data||p where id=u::text;
    select data into before_profile from public.users where id=u::text;
    -- First six expiry cases are permanent or valid future dates.
    expected:=plan not in ('free','unknown')
      and not (plan='pro' and coalesce(marker->>'trustPassRequestId','')='synthetic-unverified-receipt')
      and (plan='lifetime' or not expiry?'proExpiresAt' or expiry->'proExpiresAt'='null'::jsonb
        or expiry not in (jsonb_build_object('proExpiresAt',now()-interval '2 days'),'{"proExpiresAt":"invalid expiry"}'::jsonb,'{"proExpiresAt":{}}'::jsonb));
    expected:=coalesce(expected,false);
    assert retail_private.legacy_pro(u)=expected,format('Wrong purchased-access decision for %s',p);
    e:=retail_private.entitlement(u);
    assert (e->>'grandfathered')::boolean=expected,format('Wrong exemption for %s',p);
    assert e->'questionLimit'=case when expected then 'null'::jsonb else '20'::jsonb end;
    assert (select data=before_profile from public.users where id=u::text),'Entitlement reads must not mutate profiles';
   end loop;
  end loop;
 end loop;
 assert not retail_private.legacy_pro(gen_random_uuid()),'Missing profile fails closed';
 raise notice 'PASS: % synthetic provenance/plan/expiry decisions',cases;
end $$;

-- Reclassify a pass that previously obtained the legacy exemption. Existing
-- attempts, answers, verified completions, balances and counters survive it.
do $$
declare u uuid:='f2000000-0000-4000-8000-000000000006';
 a jsonb; saved jsonb; history jsonb; before_profile jsonb; e jsonb;
begin
 update public.users set data=data||jsonb_build_object('subscription','pro','proExpiresAt',now()+interval '1 day','coins',73,'xp',91,'inventory','["synthetic-item"]'::jsonb) where id=u::text;
 perform public.retail_reward(u,'lesson','{"lesson":"retail-uncurated"}');
 a:=public.start_retail_attempt(u,gen_random_uuid(),'WAEC','["Economics"]','revision');
 perform public.submit_mock_attempt(u,(a->>'id')::uuid,
   (select jsonb_object_agg(q->>'id','A') from jsonb_array_elements(a->'questions') q));
 perform public.start_retail_attempt(u,gen_random_uuid(),'WAEC','["Economics"]','revision');
 perform public.start_retail_attempt(u,gen_random_uuid(),'WAEC','["Economics"]','revision');
 perform public.start_retail_attempt(u,gen_random_uuid(),'WAEC','["Economics"]','full');
 saved:=public.retail_saved(u,(a->>'id')::uuid);history:=public.retail_saved(u);
 assert saved#>>'{result,score}'='8','Synthetic completed score is saved before reclassification';
 update public.users set data=data||'{"trustPassRequestId":"synthetic-pending-receipt"}' where id=u::text;
 select data into before_profile from public.users where id=u::text;
 e:=public.retail_context(u);
 assert e#>>'{entitlement,tier}'='basic' and e#>>'{entitlement,grandfathered}'='false','Trust Pass is not purchased access';
 assert e->>'questionsUsed'='24' and e->>'mocksUsed'='1','No usage reset on reclassification';
 assert public.start_retail_attempt(u,(a->>'id')::uuid,'WAEC','["Economics"]','revision')=a,'Existing attempt resumes without debit';
 assert public.retail_saved(u,(a->>'id')::uuid)=saved and public.retail_saved(u)=history,'Saved activity is unchanged';
 perform pg_temp.denied(format('select public.start_retail_attempt(%L,gen_random_uuid(),''WAEC'',''["Economics"]'',''revision'')',u),'54000');
 perform pg_temp.denied(format('select public.start_retail_attempt(%L,gen_random_uuid(),''WAEC'',''["Economics"]'',''full'')',u),'54000');
 assert (select data=before_profile from public.users where id=u::text),'No balance, inventory, profile or expiry mutation';
 assert (select count(*) from retail_private.delivered where user_id=u)=24,'Delivered item history retained';

 -- An independent valid synthetic grant still wins over the historical pass.
 insert into retail_private.core_grants(user_id,plan_id,starts_at,expires_at,source)
 values(u,'weekly',now()-interval '2 days',now()+interval '1 day','synthetic_preview');
 e:=public.retail_context(u);
 assert e#>>'{entitlement,tier}'='pro' and e#>>'{entitlement,grandfathered}'='false';
 assert e#>>'{entitlement,questionLimit}'='200' and e->>'questionsUsed'='24';
 update retail_private.core_grants set expires_at=now()-interval '1 day' where user_id=u;

 -- Existing synthetic approval remains the only transition for this receipt.
 insert into public.verification_requests(id,data) values('synthetic-pending-receipt',jsonb_build_object('userId',u,'status','pending','planId','monthly','amount',2500));
 assert not retail_private.legacy_pro(u),'Pending receipt does not establish a purchase';
 perform public.approve_pending_receipt('synthetic-pending-receipt',u::text,'synthetic-reviewer');
 assert retail_private.legacy_pro(u),'Approved purchased plan retains its original rights';
 assert public.retail_context(u)#>'{entitlement,questionLimit}'='null'::jsonb;
 assert (select data->>'status'='approved' and data->>'amount'='2500' from public.verification_requests where id='synthetic-pending-receipt');
 assert (select questions=24 and mocks=1 from retail_private.daily_usage where user_id=u);
 assert (select mocks=1 from retail_private.weekly_usage where user_id=u);
 assert public.retail_saved(u,(a->>'id')::uuid)=saved and public.retail_saved(u)=history;
 -- Return only this disposable fixture to its pass state for the RLS checks.
 update public.users set data=before_profile where id=u::text;
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub','f2000000-0000-4000-8000-000000000006',true);
do $$begin
 assert public.retail_bank_metered(),'Marked passes cannot bypass the broker';
 assert (select count(*) from public.practice_questions)=0;
 assert (select count(*) from public.mock_question_bank)=0;
 assert (select count(*) from public.doc_query('practice_questions'))=0;
 assert (select count(*) from public.lessons where id='retail-uncurated')=1,'Verified prior completion remains readable';
 assert (select count(*) from public.lessons where id='retail-full')=0,'Unread full lesson requires an entitlement';
end $$;
reset role;
select set_config('request.jwt.claim.sub','',true);

-- A valid prepaid code changes the plan ID but intentionally retains the old
-- request marker. That history must not take away the purchased entitlement.
do $$
declare u uuid:='f2000000-0000-4000-8000-000000000007';r record;
begin
 update public.users set data=data||jsonb_build_object('subscription','pro','trustPassRequestId','synthetic-rejected-receipt','proExpiresAt',jsonb_build_object('__ts',jsonb_build_object('s',0,'n',0))) where id=u::text;
 insert into public.verification_requests(id,data) values('synthetic-rejected-receipt',jsonb_build_object('userId',u,'status','rejected','planId','monthly'));
 assert not retail_private.legacy_pro(u),'Rejected/expired Trust Pass is not purchased';
 insert into public.licence_codes(id,plan_id,status) values(encode(sha256(convert_to('ABCDEF76543210','UTF8')),'hex'),'monthly','available');
 perform set_config('request.jwt.claim.sub',u::text,true);
 select * into r from public.redeem_licence_code('ABCDEF76543210',u::text);
 assert r.status='ok' and retail_private.legacy_pro(u),'Code redemption preserves purchased rights despite old marker';
 assert (select data->>'trustPassRequestId'='synthetic-rejected-receipt' from public.users where id=u::text),'Keep request history';
 assert public.retail_context(u)#>'{entitlement,questionLimit}'='null'::jsonb;
end $$;
select set_config('request.jwt.claim.sub','',true);

-- The replacement function keeps the original privilege boundary.
do $$begin
 assert not has_function_privilege('anon','retail_private.legacy_pro(uuid)','EXECUTE');
 assert not has_function_privilege('authenticated','retail_private.legacy_pro(uuid)','EXECUTE');
 assert not exists(select 1 from retail_private.accounts where user_id not in (select id from auth.users where email like 'retail-%@example.invalid')),'Decision matrix does not enroll accounts';
end $$;
\echo 'PASS: temporary access provenance, purchased/legacy compatibility, approval/code transitions, history, counters and RLS'
rollback;
