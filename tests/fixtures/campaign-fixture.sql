-- Isolated synthetic accounts. Owner-provisioned eligibility, not collection.
insert into auth.users(id,email,email_confirmed_at) select ('cc000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'campaign-'||n||'@example.invalid',now() from generate_series(1,20)n;
update public.users set data=data||'{"role":"admin"}' where id='cc000000-0000-4000-8000-000000000001';
update retail_private.controls set enabled=true;
update campaign_private.controls set enabled=true;
insert into retail_private.accounts select ('cc000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,true from generate_series(1,20)n;
insert into campaign_private.eligibility select ('cc000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,true,'synthetic-v1',now() from generate_series(1,20)n;
insert into campaign_private.administrators values('cc000000-0000-4000-8000-000000000001',true);
create function pg_temp.campaign_user(n integer) returns uuid language sql as $$select ('cc000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid$$;
create function pg_temp.campaign_make(cid uuid,cap integer default 25,batches jsonb default '[5,10,10]') returns jsonb language sql as $$select public.campaign_command('cc000000-0000-4000-8000-000000000001','create',cid,jsonb_build_object('slug','synthetic-'||cid::text,'name','Synthetic campaign','description','Disposable synthetic campaign test.','opens_at',now()-interval '1 day','closes_at',now()+interval '2 days','duration_days',30,'cap',cap,'batches',batches,'unit_estimate',480,'budget',12000))$$;
create function pg_temp.campaign_invite(cid uuid,n integer) returns text language plpgsql as $$declare h text:=encode(sha256(convert_to(cid::text||n::text,'UTF8')),'hex');begin perform public.campaign_command('cc000000-0000-4000-8000-000000000001','invite',cid,jsonb_build_object('userId',pg_temp.campaign_user(n),'tokenHash',h));return h;end$$;
