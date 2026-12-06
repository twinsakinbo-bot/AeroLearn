\set ON_ERROR_STOP on
begin;
\i /tmp/aerolearn-retail-fixture.sql
update checkout_private.controls set enabled=true;
update public.users set data=data||'{"role":"admin"}' where id='f2000000-0000-4000-8000-000000000012';
insert into checkout_private.payment_admins values('f2000000-0000-4000-8000-000000000012',true);
-- Display-only queue snapshots: no activation, payment or grant is manufactured.
-- Old pending work must survive the 100-row cap even among newer history.
insert into checkout_private.orders(id,user_id,reference,plan_id,plan_name,days,amount,currency,catalog_version,catalog_snapshot,payment_snapshot,status,created_at)
select ('fb000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,
 'f2000000-0000-4000-8000-000000000001','SYNTHETIC-QUEUE-'||n,'weekly','Synthetic Weekly',7,800,'NGN',1,'{}',
 '{"bank_name":"Synthetic Queue Bank","account_name":"Synthetic Test","account_number":"0000000000"}',
 case when n<=3 then 'pending_verification' when n%3=0 then 'approved' when n%3=1 then 'awaiting_payment' else 'rejected' end,
 case when n<=2 then now()-interval '1 day' when n=3 then now()-interval '2 hours' else now()+make_interval(mins=>n) end
from generate_series(1,103)n;
do $$declare queue jsonb;begin
 queue:=public.checkout_command('f2000000-0000-4000-8000-000000000012','queue')->'orders';
 assert jsonb_array_length(queue)=100;
 assert queue#>>'{0,id}'='fb000000-0000-4000-8000-000000000003';
 assert queue#>>'{1,id}'='fb000000-0000-4000-8000-000000000001';
 assert queue#>>'{2,id}'='fb000000-0000-4000-8000-000000000002','Equal timestamps use stable UUID order';
 assert not exists(select 1 from jsonb_array_elements(queue) with ordinality x(o,n) where (n<=3) is distinct from (o->>'status'='pending_verification'));
 assert queue#>>'{99,reference}'='SYNTHETIC-QUEUE-7','History remains newest-first after pending rows';
 assert not has_function_privilege('authenticated','public.checkout_command(uuid,text,uuid,jsonb)','EXECUTE');
 assert has_function_privilege('service_role','public.checkout_command(uuid,text,uuid,jsonb)','EXECUTE');
end $$;
rollback;
