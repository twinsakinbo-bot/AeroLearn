begin;
-- This migration enables NOTHING. Local preview requires the server switch,
-- this private control and an explicit synthetic account enrollment.
create schema retail_private;
revoke all on schema retail_private from public,anon,authenticated;
create table retail_private.controls(id boolean primary key default true check(id),enabled boolean not null default false);
insert into retail_private.controls values(true,false);
create table retail_private.accounts(user_id uuid primary key references auth.users(id) on delete cascade,enabled boolean not null default false);
create table retail_private.catalog(
 id text primary key, name text not null, amount integer not null check(amount>=0),
 days integer check(days>0), recommended boolean not null default false,
 question_limit integer not null, mock_limit integer not null, mock_period text not null check(mock_period in ('day','week')), ordinal integer unique not null,
 check((id='basic' and question_limit=20 and mock_limit=1 and mock_period='week') or (id in ('weekly','monthly','term','annual') and question_limit=200 and mock_limit=3 and mock_period='day'))
);
insert into retail_private.catalog values
 ('basic','Basic',0,null,false,20,1,'week',0),
 ('weekly','Pro Weekly',800,7,false,200,3,'day',1),
 ('monthly','Pro Monthly',2500,30,false,200,3,'day',2),
 ('term','Pro Term',4000,90,true,200,3,'day',3),
 ('annual','Pro Annual',15000,365,false,200,3,'day',4);
-- No commercial activation endpoint in P2-A. Fixtures alone insert these
-- independent grants. P2-B must bind future grants to validated approvals.
create table retail_private.core_grants(
 id uuid primary key default gen_random_uuid(),user_id uuid not null references auth.users(id) on delete cascade,
 plan_id text not null references retail_private.catalog(id) check(plan_id<>'basic'),
 starts_at timestamptz not null,expires_at timestamptz not null,check(expires_at>starts_at),
 source text not null check(source='synthetic_preview')
);
create index retail_core_owner on retail_private.core_grants(user_id,expires_at);
-- An owner/qualified reviewer explicitly curates existing published lessons.
-- No automatic publication, generated lesson or sample designation is implied.
create table retail_private.lesson_publications(
 lesson_id text primary key references public.lessons(id) on delete cascade,
 sample boolean not null default false, approved_at timestamptz not null default now()
);
create table retail_private.lesson_history(user_id uuid references auth.users(id) on delete cascade,lesson_id text,primary key(user_id,lesson_id));
create table retail_private.daily_usage(
 user_id uuid references auth.users(id) on delete cascade,day date,
 questions integer not null default 0 check(questions>=0),mocks integer not null default 0 check(mocks>=0),primary key(user_id,day)
);
create table retail_private.weekly_usage(
 user_id uuid references auth.users(id) on delete cascade,week date,
 mocks integer not null default 0 check(mocks>=0),primary key(user_id,week)
);
create table retail_private.delivered(
 user_id uuid references auth.users(id) on delete cascade,question_id text,first_attempt uuid not null references mock_private.attempts(id) on delete cascade,
 primary key(user_id,question_id)
);
create table retail_private.attempts(
 attempt_id uuid primary key references mock_private.attempts(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade
);
do $$ declare t text; begin
 foreach t in array array['controls','accounts','catalog','core_grants','lesson_publications','lesson_history','daily_usage','weekly_usage','delivered','attempts'] loop
 execute format('alter table retail_private.%I enable row level security',t);
 execute format('revoke all on retail_private.%I from public,anon,authenticated',t);
 end loop;
end $$;

create function retail_private.wat_day(at_time timestamptz) returns date language sql immutable set search_path='' as $$select (at_time at time zone 'Africa/Lagos')::date$$;
create function retail_private.wat_week(at_time timestamptz) returns date language sql immutable set search_path='' as $$select date_trunc('week',at_time at time zone 'Africa/Lagos')::date$$;

create function retail_private.enabled(u uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from retail_private.controls c join retail_private.accounts a on a.user_id=u where c.id and c.enabled and a.enabled)
 and not exists(select 1 from public.institution_memberships m join public.institutions i on i.id=m.institution_id where m.user_id=u and m.role='learner' and m.active and i.active)
$$;
-- Existing purchased rights and permanent/legacy grants always win. Unknown or
-- malformed finite expiry is not a paid grant. No client quota fields are read.
create function retail_private.legacy_pro(u uuid) returns boolean language plpgsql stable security definer set search_path='' as $$
declare p jsonb; expiry timestamptz;
begin
 select data into p from public.users where id=u::text;
 if p->>'subscription' not in ('pro','weekly','monthly','term','annual','lifetime','jamb_sprint','waec_final','jamb_waec') or p->>'subscription' is null then return false;end if;
 if p->>'subscription'='lifetime' or p->'proExpiresAt' is null or p->'proExpiresAt'='null'::jsonb then return true;end if;
 begin
  expiry:=case when jsonb_typeof(p->'proExpiresAt')='object' then to_timestamp(coalesce((p#>>'{proExpiresAt,__ts,s}')::double precision,(p#>>'{proExpiresAt,seconds}')::double precision)+coalesce((p#>>'{proExpiresAt,__ts,n}')::double precision,(p#>>'{proExpiresAt,nanoseconds}')::double precision,0)/1000000000) when jsonb_typeof(p->'proExpiresAt')='number' then to_timestamp((p->>'proExpiresAt')::double precision/1000) else (p->>'proExpiresAt')::timestamptz end;
 exception when others then return false;end;
 return coalesce(expiry>clock_timestamp(),false);
end $$;
create function retail_private.entitlement(u uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare g retail_private.core_grants%rowtype;p jsonb; c retail_private.catalog%rowtype;
begin
 select data into p from public.users where id=u::text;
 if not found then raise exception 'Profile unavailable' using errcode='42501';end if;
 if retail_private.legacy_pro(u) then
  return jsonb_build_object('tier','pro','planId',p->>'subscription','name','Existing '||(p->>'subscription')||' grant','grandfathered',true,'expiresAt',case when p->>'subscription'='lifetime' then 'null'::jsonb else p->'proExpiresAt' end,'questionLimit',null,'mockLimit',null,'mockPeriod','day');
 end if;
 select * into g from retail_private.core_grants where user_id=u and starts_at<=clock_timestamp() and expires_at>clock_timestamp() order by expires_at desc,id limit 1;
 select * into c from retail_private.catalog where id=case when g.id is null then 'basic' else g.plan_id end;
 if not found then raise exception 'Entitlement catalog unavailable' using errcode='55000';end if;
 return jsonb_build_object('tier',case when g.id is null then 'basic' else 'pro' end,'planId',c.id,'name',c.name,'grandfathered',false,'expiresAt',g.expires_at,'questionLimit',c.question_limit,'mockLimit',c.mock_limit,'mockPeriod',c.mock_period);
end $$;
create function public.retail_bank_metered() returns boolean language sql stable security definer set search_path='' as $$select retail_private.enabled(auth.uid()) and not retail_private.legacy_pro(auth.uid())$$;
create function public.retail_lesson_allowed(lesson text) returns boolean language sql stable security definer set search_path='' as $$
 select not retail_private.enabled(auth.uid()) or retail_private.legacy_pro(auth.uid()) or exists(
 select 1 from retail_private.lesson_history h join public.lessons old_lesson on old_lesson.id=h.lesson_id where h.user_id=auth.uid() and h.lesson_id=lesson
 and coalesce(old_lesson.data->>'publicationStatus','approved')<>'draft' and coalesce(old_lesson.data->>'status','published')<>'draft') or exists(
 select 1 from retail_private.lesson_publications r join public.lessons l on l.id=r.lesson_id
 where r.lesson_id=lesson and coalesce(l.data->>'publicationStatus','approved')<>'draft' and coalesce(l.data->>'status','published')<>'draft'
 and (r.sample or retail_private.entitlement(auth.uid())->>'tier'='pro' or exists(select 1 from retail_private.lesson_history e where e.user_id=auth.uid() and e.lesson_id=lesson)))
$$;
create policy retail_bank_broker on public.practice_questions as restrictive for select to authenticated using(not public.retail_bank_metered());
create policy retail_lessons on public.lessons as restrictive for select to authenticated using(public.retail_lesson_allowed(id));
-- Block anonymous downgrade-to-anon access to curated full lessons/bank while
-- this preview is enabled. Existing anonymous access is untouched when off.
create function public.retail_preview_status() returns boolean language sql stable security definer set search_path='' as $$select coalesce((select enabled from retail_private.controls where id),false)$$;
create function public.retail_anon_lesson_allowed(lesson text) returns boolean language sql stable security definer set search_path='' as $$select not public.retail_preview_status() or exists(select 1 from retail_private.lesson_publications r join public.lessons l on l.id=r.lesson_id where r.lesson_id=lesson and r.sample and coalesce(l.data->>'publicationStatus','approved')<>'draft' and coalesce(l.data->>'status','published')<>'draft')$$;
create policy retail_anon_bank on public.practice_questions as restrictive for select to anon using(not public.retail_preview_status());
create policy retail_anon_lessons on public.lessons as restrictive for select to anon using(public.retail_anon_lesson_allowed(id));

create function public.retail_catalog() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'amount',amount,'days',days,'recommended',recommended,'questionLimit',question_limit,'mockLimit',mock_limit,'mockPeriod',mock_period) order by ordinal),'[]') from retail_private.catalog
 where (select enabled from retail_private.controls where controls.id)
$$;
create function public.retail_context(p_uid uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare e jsonb;d date:=(statement_timestamp() at time zone 'Africa/Lagos')::date;w date:=date_trunc('week',statement_timestamp() at time zone 'Africa/Lagos')::date;du retail_private.daily_usage%rowtype;wu retail_private.weekly_usage%rowtype;prior timestamptz;
begin
 if not retail_private.enabled(p_uid) then return jsonb_build_object('enabled',false);end if;
 e:=retail_private.entitlement(p_uid);
 select * into du from retail_private.daily_usage where user_id=p_uid and day=d;
 select * into wu from retail_private.weekly_usage where user_id=p_uid and week=w;
 if wu.user_id is null then
  begin select (data->>'lastMockExamDate')::timestamptz into prior from public.users where id=p_uid::text;exception when others then prior:=null;end;
  wu.mocks:=case when (prior at time zone 'Africa/Lagos')::date>=w and prior<=clock_timestamp() then 1 else 0 end;
 end if;
 return jsonb_build_object('enabled',true,'entitlement',e,'day',d,'week',w,'timezone','Africa/Lagos',
 'questionsUsed',coalesce(du.questions,0),'mocksUsed',case when e->>'mockPeriod'='day' then coalesce(du.mocks,0) else coalesce(wu.mocks,0) end,
 'questionResetsAt',(d+1)::timestamp at time zone 'Africa/Lagos',
 'mockResetsAt',case when e->>'mockPeriod'='day' then (d+1)::timestamp at time zone 'Africa/Lagos' else (w+7)::timestamp at time zone 'Africa/Lagos' end);
end $$;


create view retail_private.approved_bank with (security_invoker=true) as
 select b.id,b.data,public.mock_exam_key(b.data->>'exam') exam,public.mock_subject_key(b.data->>'subject') subject
 from public.practice_questions b
 where b.data->>'publicationStatus'='approved' and coalesce(b.data->>'status','approved')<>'draft' and coalesce(b.data->>'aiReviewStatus','clear')<>'needs-review'
 and length(coalesce(b.data->>'explanation',''))<=16000 and length(coalesce(b.data->>'source',''))<=300
 and length(coalesce(b.data->>'question','')) between 1 and 16000 and b.data->>'correctAnswer' in ('A','B','C','D')
 and jsonb_typeof(b.data->'options')='object' and (select count(distinct b.data#>>array['options',k]) from unnest(array['A','B','C','D']) k where jsonb_typeof(b.data#>array['options',k])='string' and length(coalesce(b.data#>>array['options',k],'')) between 1 and 4000)=4;
create index retail_approved_bank_selection on public.practice_questions(public.mock_exam_key(data->>'exam'),public.mock_subject_key(data->>'subject'),id) where data->>'publicationStatus'='approved';
revoke all on retail_private.approved_bank from public,anon,authenticated;
create function public.retail_availability(p_uid uuid,p_exam text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare r jsonb;begin
 if not retail_private.enabled(p_uid) then raise exception 'Preview unavailable' using errcode='42501';end if;
 select coalesce(jsonb_agg(v order by subject),'[]') into r from (
 select min(b.data->>'subject') subject,jsonb_build_object('subject',min(b.data->>'subject'),'count',count(*),'withExplanations',count(*) filter(where length(coalesce(b.data->>'explanation',''))>0)) v
 from retail_private.approved_bank b where b.exam=p_exam group by b.subject order by b.subject limit 30) x;
 return r;
end $$;

-- Keep the accepted operation intact for non-preview accounts and school
-- callers, but close the alternate service entry point for preview retail.
alter function public.start_mock_attempt(uuid,text,jsonb,text,jsonb,boolean,uuid) rename to start_mock_attempt_legacy;
create function public.start_mock_attempt(p_uid uuid,p_exam text,p_subjects jsonb,p_mode text,p_questions jsonb,p_pro boolean,p_request_id uuid default gen_random_uuid()) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if retail_private.enabled(p_uid) and p_mode in ('full','revision') then raise exception 'Retail bank broker required' using errcode='42501';end if;
 return public.start_mock_attempt_legacy(p_uid,p_exam,p_subjects,p_mode,p_questions,p_pro,p_request_id);
end $$;
create or replace function public.start_institutional_mock(p_uid uuid,p_institution_id uuid,p_exam text,p_subjects jsonb,p_mode text,p_questions jsonb,p_request_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r jsonb;
begin
 perform 1 from public.institutions where id=p_institution_id and active for update;
 if not found or institutional_private.entitlement(p_institution_id,p_uid)='null'::jsonb or p_mode not in ('full','revision') then raise exception 'Institutional entitlement unavailable' using errcode='42501';end if;
 r:=public.start_mock_attempt_legacy(p_uid,p_exam,p_subjects,p_mode,p_questions,true,p_request_id);
 update mock_private.attempts set institution_id=p_institution_id where id=(r->>'id')::uuid and institution_id is null;
 return r;
end $$;

create function public.start_retail_attempt(p_uid uuid,p_request_id uuid,p_exam text,p_subjects jsonb,p_mode text) returns jsonb language plpgsql security definer set search_path='' as $$
declare a mock_private.attempts%rowtype; e jsonb;questions jsonb:='[]';part jsonb;v_subject text;fresh integer:=0;ql integer;ml integer;d date;w date;du retail_private.daily_usage%rowtype;wu retail_private.weekly_usage%rowtype;r jsonb;prior timestamptz;v_now timestamptz;
begin
 perform 1 from retail_private.controls where id and enabled for share;
 if not found then raise exception 'Retail preview disabled' using errcode='42501';end if;
 perform 1 from retail_private.accounts where user_id=p_uid and enabled for share;
 if not found or not retail_private.enabled(p_uid) then raise exception 'Retail preview not assigned' using errcode='42501';end if;
 -- One profile lock serializes every quota, entitlement change and competing
 -- start for this learner. Counter mutation and attempt creation commit together.
 perform 1 from public.users where id=p_uid::text for update;
 if not found then raise exception 'Profile unavailable' using errcode='42501';end if;
 if p_request_id is null or p_exam not in ('WAEC','JAMB','NECO') or p_mode not in ('full','revision') or jsonb_typeof(p_subjects) is distinct from 'array' or jsonb_array_length(p_subjects) not between 1 and 4 or (p_mode='revision' and jsonb_array_length(p_subjects)<>1) then raise exception 'Invalid retail activity' using errcode='22023';end if;
 if exists(select 1 from jsonb_array_elements(p_subjects) s where jsonb_typeof(s)<>'string' or length(s#>>'{}') not between 1 and 80) or (select count(distinct value) from jsonb_array_elements(p_subjects))<>jsonb_array_length(p_subjects) then raise exception 'Invalid subjects' using errcode='22023';end if;
 select * into a from mock_private.attempts where id=p_request_id;
 if found then
  if a.user_id<>p_uid or a.institution_id is not null or a.mode<>p_mode or a.exam<>p_exam or a.subjects<>p_subjects then raise exception 'Attempt identity conflict' using errcode='42501';end if;
  -- Resume/retry does not inspect current plan, current bank or spend a quota.
  return jsonb_build_object('id',a.id,'startedAt',a.started_at,'durationSeconds',a.duration_seconds,'deadlineAt',a.started_at+a.duration_seconds*interval '1 second','assessmentType','formative','questions',a.questions);
 end if;
 e:=retail_private.entitlement(p_uid);ql:=(e->>'questionLimit')::integer;ml:=(e->>'mockLimit')::integer;
 -- Clock sampled after the lock: queued requests use the actual WAT boundary.
 v_now:=clock_timestamp();
 d:=retail_private.wat_day(v_now);
 w:=retail_private.wat_week(v_now);
 insert into retail_private.daily_usage(user_id,day) values(p_uid,d) on conflict do nothing;
 -- Carry the accepted previous Basic start into the calendar week when known.
 begin select (data->>'lastMockExamDate')::timestamptz into prior from public.users where id=p_uid::text;exception when others then prior:=null;end;
 insert into retail_private.weekly_usage(user_id,week,mocks) values(p_uid,w,case when (prior at time zone 'Africa/Lagos')::date>=w and prior<=clock_timestamp() then 1 else 0 end) on conflict do nothing;
 select * into du from retail_private.daily_usage where user_id=p_uid and day=d;
 select * into wu from retail_private.weekly_usage where user_id=p_uid and week=w;
 for v_subject in select jsonb_array_elements_text(p_subjects) loop
  select coalesce(jsonb_agg(v),'[]') into part from (
   select jsonb_build_object('id',b.id,'question',b.data->'question','options',jsonb_build_object('A',b.data#>'{options,A}','B',b.data#>'{options,B}','C',b.data#>'{options,C}','D',b.data#>'{options,D}'),'correctAnswer',b.data->'correctAnswer','explanation',b.data->'explanation','subject',b.data->'subject','exam',b.data->'exam','year',b.data->'year','source',b.data->'source') as v from retail_private.approved_bank b
   where b.exam=p_exam and b.subject=public.mock_subject_key(v_subject)
   order by case when p_mode='revision' and exists(select 1 from retail_private.delivered x where x.user_id=p_uid and x.question_id=b.id) then 1 else 0 end,b.id
   limit case when p_mode='full' then 40 else 8 end
  ) picked;
  if jsonb_array_length(part)=0 then raise exception 'Approved question bank unavailable' using errcode='P0002';end if;
  questions:=questions||part;
 end loop;
 if p_mode='full' then
  if ml is not null and (case when e->>'mockPeriod'='day' then du.mocks else wu.mocks end)>=ml then raise exception 'Full mock allowance reached' using errcode='54000';end if;
 else
  select count(*) into fresh from jsonb_array_elements(questions) q where not exists(select 1 from retail_private.delivered x where x.user_id=p_uid and x.question_id=q->>'id');
  if ql is not null and du.questions+fresh>ql then
   -- Deliver only remaining fresh items; known items remain free. At 20/21 or
   -- 200/201 there is no overdelivery and an exhausted new request fails closed.
   select coalesce(jsonb_agg(value order by ord),'[]') into questions from (
    select value,ord,sum(case when exists(select 1 from retail_private.delivered x where x.user_id=p_uid and x.question_id=value->>'id') then 0 else 1 end) over(order by ord) as debit
    from jsonb_array_elements(questions) with ordinality q(value,ord)
   ) x where debit<=greatest(0,ql-du.questions);
   select count(*) into fresh from jsonb_array_elements(questions) q where not exists(select 1 from retail_private.delivered x where x.user_id=p_uid and x.question_id=q->>'id');
   if jsonb_array_length(questions)=0 then raise exception 'New bank question allowance reached' using errcode='54000';end if;
  end if;
 end if;
 r:=public.start_mock_attempt_legacy(p_uid,p_exam,p_subjects,p_mode,questions,true,p_request_id);
 insert into retail_private.attempts values(p_request_id,p_uid);
 if p_mode='full' then
  update retail_private.daily_usage set mocks=mocks+1 where user_id=p_uid and day=d;
  update retail_private.weekly_usage set mocks=mocks+1 where user_id=p_uid and week=w;
 else
  insert into retail_private.delivered select p_uid,q->>'id',p_request_id from jsonb_array_elements(questions) q on conflict do nothing;
  update retail_private.daily_usage set questions=retail_private.daily_usage.questions+fresh where user_id=p_uid and day=d;
 end if;
 return r;
end $$;

create function public.retail_saved(p_uid uuid,p_attempt uuid default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a mock_private.attempts%rowtype;r jsonb;
begin
 if not retail_private.enabled(p_uid) then raise exception 'Retail preview unavailable' using errcode='42501';end if;
 if p_attempt is not null then
  select * into a from mock_private.attempts where id=p_attempt and user_id=p_uid and institution_id is null and mode in ('full','revision');
  if not found then raise exception 'Attempt unavailable' using errcode='42501';end if;
  -- Existing formative answer release only, never trusted/cohort snapshots.
  select coalesce(jsonb_agg(jsonb_build_object('id',q->'id','question',q->'question','options',jsonb_build_object('A',q#>'{options,A}','B',q#>'{options,B}','C',q#>'{options,C}','D',q#>'{options,D}'),'exam',q->'exam','subject',q->'subject','year',q->'year','source',q->'source')),'[]') into r from jsonb_array_elements(a.questions) q;
  return jsonb_build_object('id',a.id,'exam',a.exam,'subjects',a.subjects,'mode',a.mode,'startedAt',a.started_at,'durationSeconds',a.duration_seconds,'questions',r,'answers',a.checkpoint,'result',a.result);
 end if;
 select coalesce(jsonb_agg(v order by stamp desc),'[]') into r from (
  select history_attempt.started_at as stamp,jsonb_build_object('id',history_attempt.id,'exam',history_attempt.exam,'subjects',history_attempt.subjects,'mode',history_attempt.mode,'startedAt',history_attempt.started_at,'submittedAt',history_attempt.submitted_at,'score',history_attempt.result->'score','totalQuestions',jsonb_array_length(history_attempt.questions)) v
  from mock_private.attempts history_attempt where history_attempt.user_id=p_uid and history_attempt.institution_id is null and history_attempt.mode in ('full','revision') order by history_attempt.started_at desc limit 50
 ) x;
 return r;
end $$;

create function retail_private.lock_grant_owner() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' and new.user_id<>old.user_id then raise exception 'Grant ownership is immutable' using errcode='42501';end if;
 perform 1 from public.users where id=coalesce(new.user_id,old.user_id)::text for update;
 return coalesce(new,old);
end $$;
create trigger retail_grant_owner before insert or update or delete on retail_private.core_grants for each row execute function retail_private.lock_grant_owner();

create function retail_private.enroll_history() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='INSERT' or (new.enabled and not old.enabled) then
  insert into retail_private.delivered(user_id,question_id,first_attempt)
   select distinct on (q->>'id') new.user_id,q->>'id',old_attempt.id from mock_private.attempts old_attempt cross join lateral jsonb_array_elements(old_attempt.questions) q
   where old_attempt.user_id=new.user_id and old_attempt.mode='revision' and old_attempt.institution_id is null order by q->>'id',old_attempt.started_at on conflict do nothing;
  insert into retail_private.lesson_history select new.user_id,substr(event_key,8) from mock_private.reward_events where user_id=new.user_id and event_key like 'lesson:%' on conflict do nothing;
 end if;
 return new;
end $$;
create trigger retail_enrollment_history after insert or update on retail_private.accounts for each row execute function retail_private.enroll_history();
create function retail_private.record_lesson() returns trigger language plpgsql security definer set search_path='' as $$
declare lid text:=substr(new.event_key,8);
begin
 if new.event_key not like 'lesson:%' or not retail_private.enabled(new.user_id) then return new;end if;
 if not retail_private.legacy_pro(new.user_id) and not exists(select 1 from retail_private.lesson_publications r join public.lessons l on l.id=r.lesson_id where r.lesson_id=lid and coalesce(l.data->>'publicationStatus','approved')<>'draft' and coalesce(l.data->>'status','published')<>'draft' and (r.sample or retail_private.entitlement(new.user_id)->>'tier'='pro' or exists(select 1 from retail_private.lesson_history h where h.user_id=new.user_id and h.lesson_id=lid))) then raise exception 'Lesson access required before completion' using errcode='42501';end if;
 insert into retail_private.lesson_history values(new.user_id,lid) on conflict do nothing;
 return new;
end $$;
create trigger retail_verified_lesson before insert on mock_private.reward_events for each row execute function retail_private.record_lesson();

-- Privilege closure: new RPCs are service bridges, not caller-supplied uid APIs.
revoke all on all functions in schema retail_private from public,anon,authenticated;
revoke all on function public.retail_availability(uuid,text),public.retail_catalog(),public.retail_context(uuid),public.start_retail_attempt(uuid,uuid,text,jsonb,text),public.retail_saved(uuid,uuid),public.start_mock_attempt(uuid,text,jsonb,text,jsonb,boolean,uuid),public.start_mock_attempt_legacy(uuid,text,jsonb,text,jsonb,boolean,uuid) from public,anon,authenticated;
grant execute on function public.retail_availability(uuid,text),public.retail_catalog(),public.retail_context(uuid),public.start_retail_attempt(uuid,uuid,text,jsonb,text),public.retail_saved(uuid,uuid),public.start_mock_attempt(uuid,text,jsonb,text,jsonb,boolean,uuid) to service_role;
-- Retain the renamed implementation only as an internal definer call target.
revoke all on function public.start_mock_attempt_legacy(uuid,text,jsonb,text,jsonb,boolean,uuid) from service_role;
revoke all on function public.retail_bank_metered(),public.retail_lesson_allowed(text),public.retail_preview_status(),public.retail_anon_lesson_allowed(text) from public,anon,authenticated;
grant execute on function public.retail_bank_metered(),public.retail_lesson_allowed(text) to authenticated;
grant execute on function public.retail_preview_status(),public.retail_anon_lesson_allowed(text) to anon;
commit;
