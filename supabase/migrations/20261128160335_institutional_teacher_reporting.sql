-- P0-C prospective, formative participation only. No backfill or shared assessment activation.
begin;
create schema institutional_reporting;
revoke all on schema institutional_reporting from public,anon;
grant usage on schema institutional_reporting to authenticated;
create table institutional_reporting.controls(id boolean primary key default true check(id),enabled boolean not null default false);
insert into institutional_reporting.controls default values;
create table institutional_reporting.programs (
 institution_id uuid not null, id uuid not null, cohort_id uuid not null, term_id uuid not null,
 opens_at timestamptz not null, closes_at timestamptz not null, created_at timestamptz not null default clock_timestamp(),
 created_by uuid not null, request_hash text not null,
 primary key(institution_id,id), unique(institution_id,id,cohort_id), unique(institution_id,term_id),
 foreign key(institution_id,cohort_id) references public.school_cohorts(institution_id,id),
 foreign key(institution_id,term_id) references public.institutional_terms(institution_id,id), check(closes_at>opens_at)
);
create table institutional_reporting.activities (
 institution_id uuid not null, program_id uuid not null, cohort_id uuid not null, id uuid not null default gen_random_uuid(),
 slot smallint not null check(slot in (1,2)), version integer not null default 1 check(version=1),
 title text not null check(length(btrim(title)) between 1 and 100), kind text not null default 'formative' check(kind='formative'),
 exam text not null, subject text not null, questions jsonb not null check(jsonb_typeof(questions)='array' and jsonb_array_length(questions) between 5 and 8),
 content_hash text not null,
 primary key(institution_id,id), unique(institution_id,program_id,id), unique(institution_id,program_id,slot),
 foreign key(institution_id,program_id,cohort_id) references institutional_reporting.programs(institution_id,id,cohort_id)
);
-- One prospective enrollment per learner/program, including later withdrawals.
-- User IDs never appear in teacher projections. No FK to Auth/membership: an
-- offboarding deletion must not silently shrink the original denominator.
create table institutional_reporting.participants (
 institution_id uuid not null, program_id uuid not null, cohort_id uuid not null, id uuid not null default gen_random_uuid(),
 user_id uuid not null, alias text not null check(alias ~ '^[A-Za-z0-9_-]{2,40}$'), enrolled_at timestamptz not null default clock_timestamp(),
 primary key(institution_id,id), unique(institution_id,program_id,id), unique(institution_id,program_id,user_id),
 foreign key(institution_id,program_id,cohort_id) references institutional_reporting.programs(institution_id,id,cohort_id)
);
create index reporting_participant_program on institutional_reporting.participants(institution_id,program_id,alias,id);
create table institutional_reporting.invitations (
 institution_id uuid not null, program_id uuid not null, participant_id uuid not null,
 invited_at timestamptz not null default clock_timestamp(), actor_id uuid not null,
 primary key(institution_id,program_id,participant_id),
 foreign key(institution_id,program_id,participant_id) references institutional_reporting.participants(institution_id,program_id,id)
);
create table institutional_reporting.attempts (
 institution_id uuid not null, program_id uuid not null, activity_id uuid not null, participant_id uuid not null,
 id uuid not null, started_at timestamptz not null default clock_timestamp(),
 primary key(institution_id,id), unique(institution_id,program_id,activity_id,participant_id),
 unique(institution_id,program_id,activity_id,participant_id,id),
 foreign key(institution_id,program_id,activity_id) references institutional_reporting.activities(institution_id,program_id,id),
 foreign key(institution_id,program_id,participant_id) references institutional_reporting.participants(institution_id,program_id,id)
);
-- Append-only first completed submission per assigned version. No public quiz_results
-- source tag, XP, browser score or generic document can create one of these records.
create table institutional_reporting.submissions (
 institution_id uuid not null, program_id uuid not null, activity_id uuid not null, participant_id uuid not null,
 attempt_id uuid not null, submitted_at timestamptz not null default clock_timestamp(),
 answers jsonb not null check(jsonb_typeof(answers)='object'), score integer not null, total integer not null check(total between 5 and 8),
 primary key(institution_id,attempt_id), unique(institution_id,program_id,activity_id,participant_id),
 foreign key(institution_id,program_id,activity_id,participant_id,attempt_id) references institutional_reporting.attempts(institution_id,program_id,activity_id,participant_id,id),
 check(score between 0 and total)
);
create index reporting_submission_program on institutional_reporting.submissions(institution_id,program_id,submitted_at,participant_id);
create table institutional_reporting.audit (
 id uuid primary key default gen_random_uuid(),institution_id uuid not null,program_id uuid not null,actor_id uuid not null,
 action text not null,target_id uuid,occurred_at timestamptz not null default clock_timestamp(),
 foreign key(institution_id,program_id) references institutional_reporting.programs(institution_id,id)
);
create function institutional_reporting.immutable() returns trigger language plpgsql set search_path='' as $$
begin raise exception 'Reporting records are immutable; approved erasure requires a separate procedure' using errcode='42501'; end $$;
revoke all on function institutional_reporting.immutable() from public,anon,authenticated;
do $$ declare t text; begin
 foreach t in array array['controls','programs','activities','participants','invitations','attempts','submissions','audit'] loop
  execute format('alter table institutional_reporting.%I enable row level security',t);
  execute format('revoke all on institutional_reporting.%I from public,anon,authenticated',t);
  if t<>'controls' then execute format('create trigger reporting_immutable before update or delete on institutional_reporting.%I for each row execute function institutional_reporting.immutable()',t);end if;
 end loop;
end $$;
create function institutional_reporting.enabled() returns boolean language sql stable security definer set search_path='' as $$
 select institutional_private.enabled() and exists(select 1 from institutional_reporting.controls where enabled)
$$;
create function institutional_reporting.staff(org uuid,cohort uuid) returns boolean language sql stable security definer set search_path='' as $$
 select institutional_reporting.enabled() and (coalesce(institutional_private.member_role(org)='school_admin',false) or
  (coalesce(institutional_private.member_role(org)='teacher',false) and institutional_private.cohort_access(org,cohort)))
$$;
create function institutional_reporting.current_member(org uuid,cohort uuid,uid uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.institution_memberships m join public.institutions i on i.id=m.institution_id
 join public.cohort_memberships c on (c.institution_id,c.membership_id)=(m.institution_id,m.id)
 where m.institution_id=org and c.cohort_id=cohort and m.user_id=uid and m.role='learner' and m.active and i.active)
$$;
create function institutional_reporting.activated(org uuid,term uuid,uid uuid,live boolean) returns boolean language sql volatile security definer set search_path='' as $$
 select exists(select 1 from public.institutional_grants g join public.institutional_terms t on (t.institution_id,t.id)=(g.institution_id,g.term_id)
 where g.institution_id=org and g.term_id=term and g.user_id=uid and (not live or
  (institutional_private.licensing_enabled() and g.state='active' and t.state='active' and clock_timestamp()>=t.starts_at and clock_timestamp()<t.ends_at
   and institutional_reporting.current_member(org,t.cohort_id,uid))))
$$;
-- Called under the same school-row lock as membership mutations. No historical
-- grades or invitation claims are backfilled, only prospective eligibility.
create function institutional_reporting.capture_participants(org uuid,program uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 insert into institutional_reporting.participants(institution_id,program_id,cohort_id,user_id,alias)
 select p.institution_id,p.id,p.cohort_id,m.user_id,m.alias from institutional_reporting.programs p
 join public.cohort_memberships c on c.institution_id=p.institution_id and c.cohort_id=p.cohort_id
 join public.institution_memberships m on (m.institution_id,m.id)=(c.institution_id,c.membership_id)
 where p.institution_id=org and p.id=program and m.active and m.role='learner' and m.alias is not null
 on conflict(institution_id,program_id,user_id) do nothing;
end $$;
create function institutional_reporting.capture_new_member() returns trigger language plpgsql security definer set search_path='' as $$
declare p record;
begin
 -- The foundation command already locks this row; direct privileged writers must
 -- follow that lock order too. Rollback protects both membership and enrollment.
 perform 1 from public.institutions where id=new.institution_id for update;
 for p in select id from institutional_reporting.programs where institution_id=new.institution_id and cohort_id=new.cohort_id and closes_at>clock_timestamp() loop
  perform institutional_reporting.capture_participants(new.institution_id,p.id);
 end loop;
 return new;
end $$;
create trigger reporting_cohort_enrollment after insert on public.cohort_memberships for each row execute function institutional_reporting.capture_new_member();

create function institutional_reporting.context(org uuid default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare role_name text; op boolean;
begin
 if auth.uid() is null or not institutional_reporting.enabled() then raise exception 'Reporting unavailable' using errcode='42501';end if;
 op:=institutional_private.operator();
 if org is null then
  if (select count(*) from (select 1 from public.institutions i where i.active and (op or institutional_private.member_role(i.id) is not null) limit 101)x)>100 then raise exception 'School context limit exceeded' using errcode='54000';end if;
  return jsonb_build_object('operator',op,'institutions',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'name',i.name) order by i.name) from public.institutions i
   where i.active and (op or institutional_private.member_role(i.id) is not null)),'[]'::jsonb));
 end if;
 role_name:=institutional_private.member_role(org);
 if (not op and role_name is null) or not exists(select 1 from public.institutions where id=org and active) then raise exception 'Forbidden' using errcode='42501';end if;
 if (select count(*) from (select 1 from public.school_cohorts c where c.institution_id=org and (op or institutional_private.cohort_access(org,c.id)) limit 101)x)>100 or
  (select count(*) from (select 1 from institutional_reporting.programs x where x.institution_id=org and (op or institutional_private.cohort_access(org,x.cohort_id)) limit 101)y)>100 then raise exception 'Cohort or program context limit exceeded' using errcode='54000';end if;
 return jsonb_build_object('operator',op,'role',role_name,
  'cohorts',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name) order by c.name) from public.school_cohorts c where c.institution_id=org and (op or institutional_private.cohort_access(org,c.id))),'[]'::jsonb),
  'programs',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'cohort_id',p.cohort_id,'term_id',p.term_id,'opens_at',p.opens_at,'closes_at',p.closes_at) order by p.created_at desc)
   from (select * from institutional_reporting.programs x where x.institution_id=org and (op or institutional_private.cohort_access(org,x.cohort_id)) order by x.created_at desc limit 100) p),'[]'::jsonb),
  'terms',case when op then coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'cohort_id',t.cohort_id,'starts_at',t.starts_at,'ends_at',t.ends_at)) from
   (select * from public.institutional_terms where institution_id=org and state='active' and ends_at>clock_timestamp() order by created_at desc limit 100)t),'[]'::jsonb) else '[]'::jsonb end);
end $$;

create function institutional_reporting.command(org uuid,action text,p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); program institutional_reporting.programs%rowtype; act institutional_reporting.activities%rowtype;
 person institutional_reporting.participants%rowtype; attempt institutional_reporting.attempts%rowtype; submission institutional_reporting.submissions%rowtype;
 term public.institutional_terms%rowtype; q jsonb; items jsonb; cfg jsonb; ids jsonb; seen text[]:='{}'; slot_no integer:=0; exam_name text; subject_name text;
 n integer; score_value integer; version_id uuid; request_hash text; keys text[]; at_time timestamptz;
begin
 if actor is null or not institutional_reporting.enabled() then raise exception 'Reporting unavailable' using errcode='42501';end if;
 perform 1 from public.institutions where id=org and active for update;
 if not found then raise exception 'Forbidden' using errcode='42501';end if;
 keys:=case action when 'create_program' then array['id','term_id','opens_at','closes_at','activities'] when 'record_invitation' then array['program_id','alias']
  when 'start' then array['activity_id','request_id'] when 'submit' then array['attempt_id','answers'] when 'review' then array['attempt_id'] else null end;
 if keys is null or p is null or jsonb_typeof(p)<>'object' or not(p ?& keys) or (p-keys)<>'{}'::jsonb then raise exception 'Invalid command' using errcode='22023';end if;
 if action='review' then return jsonb_build_object('result',institutional_reporting.review(org,(p->>'attempt_id')::uuid));end if;
 if action='create_program' then
  if not institutional_private.operator() then raise exception 'Operator required' using errcode='42501';end if;
  request_hash:=encode(sha256(convert_to(p::text,'UTF8')),'hex');
  select * into program from institutional_reporting.programs where institution_id=org and id=(p->>'id')::uuid;
  if found then
   if program.request_hash<>request_hash then raise exception 'Request identity reused' using errcode='22023';end if;
   return jsonb_build_object('id',program.id,'replayed',true);
  end if;
  select * into term from public.institutional_terms where institution_id=org and id=(p->>'term_id')::uuid and state='active' and ends_at>clock_timestamp();
  if not found or not institutional_private.licensing_enabled() then raise exception 'Active term required' using errcode='42501';end if;
  at_time:=clock_timestamp();
  -- A small clock tolerance permits transport latency, never historical attempt certification.
  if jsonb_typeof(p->'opens_at') is distinct from 'string' or jsonb_typeof(p->'closes_at') is distinct from 'string' or (p->>'opens_at')::timestamptz<greatest(term.starts_at,at_time-interval '5 minutes') or (p->>'closes_at')::timestamptz>term.ends_at
   or (p->>'closes_at')::timestamptz<=greatest(at_time,(p->>'opens_at')::timestamptz) or jsonb_typeof(p->'activities') is distinct from 'array' or jsonb_array_length(p->'activities')<>2 then raise exception 'Two prospective activities and valid window required' using errcode='22023';end if;
  insert into institutional_reporting.programs(institution_id,id,cohort_id,term_id,opens_at,closes_at,created_by,request_hash)
   values(org,(p->>'id')::uuid,term.cohort_id,term.id,greatest((p->>'opens_at')::timestamptz,at_time),(p->>'closes_at')::timestamptz,actor,request_hash) returning * into program;
  for cfg in select value from jsonb_array_elements(p->'activities') loop
   slot_no:=slot_no+1;items:='[]';exam_name:=null;subject_name:=null;
   if jsonb_typeof(cfg)<>'object' or not(cfg ?& array['title','question_ids']) or (cfg-array['title','question_ids'])<>'{}'::jsonb or jsonb_typeof(cfg->'title') is distinct from 'string' or length(btrim(cfg->>'title')) not between 1 and 100 or (cfg->>'title') ~ '[[:cntrl:]]' or jsonb_typeof(cfg->'question_ids') is distinct from 'array' or jsonb_array_length(cfg->'question_ids') not between 5 and 8 then raise exception 'Invalid activity' using errcode='22023';end if;
   ids:=cfg->'question_ids';
   for q in select b.data||jsonb_build_object('id',b.id) from public.practice_questions b where ids @> jsonb_build_array(b.id) order by b.id for share of b loop
    if exists(select 1 from unnest(array['question','source','subject','explanation','exam']) field where jsonb_typeof(q->field) is distinct from 'string') or q->>'id'=any(seen) or q->>'publicationStatus' is distinct from 'approved' or public.mock_exam_key(q->>'exam') not in ('WAEC','JAMB','NECO') or nullif(btrim(q->>'subject'),'') is null
     or nullif(btrim(q->>'source'),'') is null or length(q->>'source')>500 or length(q->>'subject')>100 or length(q->>'id')>200 or nullif(btrim(q->>'explanation'),'') is null or length(q->>'explanation')>8000 or nullif(btrim(q->>'question'),'') is null or length(q->>'question')>4000
     or coalesce(q->>'correctAnswer','') not in ('A','B','C','D') or jsonb_typeof(q->'options') is distinct from 'object'
     or exists(select 1 from unnest(array['A','B','C','D']) o where nullif(btrim(q#>>array['options',o]),'') is null or length(q#>>array['options',o])>1000) then raise exception 'Approved formative content unavailable' using errcode='22023';end if;
    if exam_name is not null and (exam_name<>public.mock_exam_key(q->>'exam') or subject_name<>public.mock_subject_key(q->>'subject')) then raise exception 'One exam and subject per activity' using errcode='22023';end if;
    exam_name:=public.mock_exam_key(q->>'exam');subject_name:=public.mock_subject_key(q->>'subject');seen:=array_append(seen,q->>'id');
    -- Copy only the reviewed public formative snapshot, never the private trusted pool.
    items:=items||jsonb_build_array(jsonb_build_object('id',q->>'id','exam',exam_name,'subject',subject_name,'question',q->>'question','options',jsonb_build_object('A',q#>>'{options,A}','B',q#>>'{options,B}','C',q#>>'{options,C}','D',q#>>'{options,D}'),'correctAnswer',q->>'correctAnswer','explanation',q->>'explanation','source',q->>'source'));
   end loop;
   if jsonb_array_length(items)<>jsonb_array_length(ids) then raise exception 'Approved questions unavailable or duplicated' using errcode='22023';end if;
   insert into institutional_reporting.activities(institution_id,program_id,cohort_id,slot,title,exam,subject,questions,content_hash)
    values(org,program.id,program.cohort_id,slot_no,cfg->>'title',exam_name,subject_name,items,encode(sha256(convert_to(items::text,'UTF8')),'hex'));
  end loop;
  perform institutional_reporting.capture_participants(org,program.id);
  if (select count(*) from (select 1 from institutional_reporting.participants where institution_id=org and program_id=program.id limit 5001)x)>5000 then raise exception 'Reporting participant limit reached' using errcode='54000';end if;
  insert into institutional_reporting.audit(institution_id,program_id,actor_id,action,target_id) values(org,program.id,actor,action,program.id);
  return jsonb_build_object('id',program.id);
 elsif action='record_invitation' then
  if not institutional_private.operator() then raise exception 'Operator required' using errcode='42501';end if;
  select * into program from institutional_reporting.programs where institution_id=org and id=(p->>'program_id')::uuid;
  if not found or program.closes_at<=clock_timestamp() or not institutional_private.licensing_enabled() then raise exception 'Forbidden' using errcode='42501';end if;
  select x.* into person from institutional_reporting.participants x join public.institution_memberships m on m.institution_id=x.institution_id and m.user_id=x.user_id where x.institution_id=org and x.program_id=program.id and m.active and m.role='learner' and m.alias=p->>'alias';
  if not found or not institutional_reporting.current_member(org,program.cohort_id,person.user_id) then raise exception 'Participant unavailable' using errcode='42501';end if;
  insert into institutional_reporting.invitations(institution_id,program_id,participant_id,actor_id) values(org,program.id,person.id,actor) on conflict do nothing;
  if found then insert into institutional_reporting.audit(institution_id,program_id,actor_id,action,target_id) values(org,program.id,actor,action,person.id);end if;
  return jsonb_build_object('id',person.id);
 else
  if action='start' then
   select * into act from institutional_reporting.activities where institution_id=org and id=(p->>'activity_id')::uuid;
   if not found then raise exception 'Activity unavailable' using errcode='42501';end if;
   select * into program from institutional_reporting.programs where institution_id=org and id=act.program_id;
  else
   select * into attempt from institutional_reporting.attempts where institution_id=org and id=(p->>'attempt_id')::uuid;
   if not found then raise exception 'Attempt unavailable' using errcode='42501';end if;
   select * into act from institutional_reporting.activities where institution_id=org and id=attempt.activity_id;
   select * into program from institutional_reporting.programs where institution_id=org and id=attempt.program_id;
  end if;
  select * into person from institutional_reporting.participants where institution_id=org and program_id=program.id and user_id=actor;
  if not found or not institutional_reporting.current_member(org,program.cohort_id,actor) then raise exception 'Forbidden' using errcode='42501';end if;
  if action='submit' and attempt.participant_id<>person.id then raise exception 'Forbidden' using errcode='42501';end if;
  select * into submission from institutional_reporting.submissions where institution_id=org and program_id=program.id and activity_id=act.id and participant_id=person.id;
  if found then return jsonb_build_object('id',submission.attempt_id,'completed',true,'result',institutional_reporting.review(org,submission.attempt_id));end if;
  at_time:=clock_timestamp();
  if at_time<program.opens_at or at_time>=program.closes_at or not institutional_reporting.activated(org,program.term_id,actor,true) then raise exception 'Activity window or entitlement unavailable' using errcode='42501';end if;
  if action='start' then
   -- Request UUIDs cannot be rebound to another activity, participant or program.
   if exists(select 1 from institutional_reporting.attempts a where a.institution_id=org and a.id=(p->>'request_id')::uuid and (a.activity_id<>act.id or a.participant_id<>person.id)) then raise exception 'Request identity reused' using errcode='22023';end if;
   insert into institutional_reporting.attempts(institution_id,program_id,activity_id,participant_id,id) values(org,program.id,act.id,person.id,(p->>'request_id')::uuid) on conflict(institution_id,program_id,activity_id,participant_id) do nothing;
   select * into attempt from institutional_reporting.attempts where institution_id=org and program_id=program.id and activity_id=act.id and participant_id=person.id;
   return jsonb_build_object('id',attempt.id,'completed',false,'title',act.title,'version',act.version,'kind',act.kind,'subject',act.subject,'closes_at',program.closes_at,
    'questions',(select jsonb_agg(x-'correctAnswer'-'explanation' order by ord) from jsonb_array_elements(act.questions) with ordinality as q(x,ord)));
  end if;
  if jsonb_typeof(p->'answers') is distinct from 'object' or (select count(*) from jsonb_object_keys(p->'answers'))<>jsonb_array_length(act.questions)
   or exists(select 1 from jsonb_array_elements(act.questions) x where coalesce(p->'answers'->>(x->>'id'),'') not in ('A','B','C','D')) then raise exception 'Answer every assigned question' using errcode='22023';end if;
  select count(*),count(*) filter(where p->'answers'->>(x->>'id')=x->>'correctAnswer') into n,score_value from jsonb_array_elements(act.questions) x;
  insert into institutional_reporting.submissions(institution_id,program_id,activity_id,participant_id,attempt_id,answers,score,total,submitted_at)
   values(org,program.id,act.id,person.id,attempt.id,p->'answers',score_value,n,at_time);
  return jsonb_build_object('id',attempt.id,'completed',true,'result',institutional_reporting.review(org,attempt.id));
 end if;
end $$;

create function institutional_reporting.review(org uuid,attempt uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare s institutional_reporting.submissions%rowtype; a institutional_reporting.activities%rowtype; who institutional_reporting.participants%rowtype;
begin
 if auth.uid() is null or not institutional_reporting.enabled() then raise exception 'Unavailable' using errcode='42501';end if;
 select * into s from institutional_reporting.submissions where institution_id=org and attempt_id=attempt;
 if not found then raise exception 'Submission unavailable' using errcode='42501';end if;
 select * into who from institutional_reporting.participants where institution_id=org and id=s.participant_id;
 if who.user_id<>auth.uid() or not institutional_reporting.current_member(org,who.cohort_id,auth.uid()) then raise exception 'Forbidden' using errcode='42501';end if;
 select * into a from institutional_reporting.activities where institution_id=org and id=s.activity_id and kind='formative';
 if not found then raise exception 'Protected content unavailable' using errcode='42501';end if;
 return jsonb_build_object('attempt_id',s.attempt_id,'activity_id',a.id,'title',a.title,'version',a.version,'subject',a.subject,'kind','formative',
  'score',s.score,'total',s.total,'submitted_at',s.submitted_at,'questions',a.questions,'answers',s.answers);
end $$;
create function institutional_reporting.learner(org uuid,p_offset integer default 0) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not institutional_reporting.enabled() or institutional_private.member_role(org) is distinct from 'learner' then raise exception 'Forbidden' using errcode='42501';end if;
 if p_offset<0 or p_offset>5000 then raise exception 'Invalid page' using errcode='22023';end if;
 return jsonb_build_object('activities',coalesce((select jsonb_agg(to_jsonb(x)) from (
  select a.id,a.program_id,a.slot,a.version,a.title,a.exam,a.subject,a.kind,jsonb_array_length(a.questions) as question_count,
   pr.opens_at,pr.closes_at,s.attempt_id,s.submitted_at,s.score,s.total,
   case when s.attempt_id is not null then 'completed' when clock_timestamp()>=pr.closes_at then 'closed' when att.id is not null then 'started' else 'assigned' end as status,
   institutional_reporting.activated(org,pr.term_id,auth.uid(),true) and clock_timestamp()>=pr.opens_at and clock_timestamp()<pr.closes_at as can_start
  from institutional_reporting.participants p join institutional_reporting.programs pr on (pr.institution_id,pr.id)=(p.institution_id,p.program_id)
  join institutional_reporting.activities a on (a.institution_id,a.program_id)=(pr.institution_id,pr.id)
  left join institutional_reporting.submissions s on (s.institution_id,s.program_id,s.activity_id,s.participant_id)=(p.institution_id,p.program_id,a.id,p.id)
  left join institutional_reporting.attempts att on (att.institution_id,att.program_id,att.activity_id,att.participant_id)=(p.institution_id,p.program_id,a.id,p.id)
  where p.institution_id=org and p.user_id=auth.uid() and institutional_reporting.current_member(org,p.cohort_id,auth.uid())
  order by pr.created_at desc,a.slot limit 50 offset p_offset)x),'[]'::jsonb),'offset',p_offset,'limit',50);
end $$;
create index reporting_participant_owner on institutional_reporting.participants(user_id,institution_id,program_id);

create function institutional_reporting.report(org uuid,cohort uuid,program_id uuid,p_day date default null,p_offset integer default 0)
returns jsonb language plpgsql security definer set search_path='' as $$
declare pr institutional_reporting.programs%rowtype; start_time timestamptz; end_time timestamptz; size integer; response jsonb;
begin
 if auth.uid() is null or institutional_reporting.staff(org,cohort) is not true then raise exception 'Assigned staff required' using errcode='42501';end if;
 perform 1 from public.institutions where id=org and active for share;
 if not found or institutional_reporting.staff(org,cohort) is not true then raise exception 'Assigned staff required' using errcode='42501';end if;
 if p_offset<0 or p_offset>5000 then raise exception 'Invalid page' using errcode='22023';end if;
 select * into pr from institutional_reporting.programs p where p.institution_id=org and p.cohort_id=cohort and p.id=program_id;
 if not found then raise exception 'Program unavailable' using errcode='42501';end if;
 select count(*) into size from (select 1 from institutional_reporting.participants p where p.institution_id=org and p.program_id=pr.id limit 5001)x;
 if size>5000 then raise exception 'Reporting participant limit reached; no partial totals returned' using errcode='54000';end if;
 start_time:=case when p_day is null then pr.opens_at else greatest(pr.opens_at,p_day::timestamp at time zone 'Africa/Lagos') end;
 end_time:=case when p_day is null then pr.closes_at else least(pr.closes_at,(p_day+1)::timestamp at time zone 'Africa/Lagos') end;
 start_time:=least(start_time,end_time); -- empty intersection, never a negative interval
 with roster as materialized (
  select p.id,p.alias,p.enrolled_at,
   institutional_reporting.current_member(org,cohort,p.user_id) as current_enrollment,
   institutional_reporting.activated(org,pr.term_id,p.user_id,false) as activated,
   institutional_reporting.activated(org,pr.term_id,p.user_id,true) as currently_activated,
   exists(select 1 from institutional_reporting.invitations i where i.institution_id=org and i.program_id=pr.id and i.participant_id=p.id) as invited
  from institutional_reporting.participants p where p.institution_id=org and p.program_id=pr.id
 ), completed as materialized (
  select s.participant_id,count(*)::integer as completions,max(s.submitted_at) as last_submission_at,
   bool_or(s.submitted_at>=start_time and s.submitted_at<end_time) as active
  from institutional_reporting.submissions s where s.institution_id=org and s.program_id=pr.id
   and s.submitted_at>=pr.opens_at and s.submitted_at<pr.closes_at group by s.participant_id
 ), rows as materialized (
  select r.*,coalesce(c.completions,0) as completed_count,c.last_submission_at,coalesce(c.active,false) as active
  from roster r left join completed c on c.participant_id=r.id
 )
 select jsonb_build_object('program',jsonb_build_object('id',pr.id,'cohort_id',cohort,'term_id',pr.term_id,'opens_at',pr.opens_at,'closes_at',pr.closes_at,'created_at',pr.created_at),
  'kind','formative','trusted_performance',null,'timezone','Africa/Lagos','period',jsonb_build_object('day',p_day,'starts_at',start_time,'ends_at',end_time),
  'last_submission_at',(select max(last_submission_at) from rows),'counts',(select jsonb_build_object('enrolled',count(*),'currently_enrolled',count(*) filter(where current_enrollment),'withdrawn',count(*) filter(where not current_enrollment),
   'invited',count(*) filter(where invited),'invitation_not_recorded',count(*) filter(where not invited),'activated',count(*) filter(where activated),
   'currently_activated',count(*) filter(where currently_activated),'active',count(*) filter(where active),
   'completed_at_least_one',count(*) filter(where completed_count>=1),'completed_exactly_one',count(*) filter(where completed_count=1),'completed_both',count(*) filter(where completed_count=2),'completed_both_current',count(*) filter(where completed_count=2 and current_enrollment),'completed_both_active',count(*) filter(where completed_count=2 and active),
   'completed_none',count(*) filter(where completed_count=0),'pending_all',coalesce(sum(2-completed_count),0),'pending_current',coalesce(sum(2-completed_count) filter(where current_enrollment),0)) from rows),
  'activities',(select jsonb_agg(jsonb_build_object('id',a.id,'slot',a.slot,'title',a.title,'version',a.version,'subject',a.subject,'exam',a.exam,'kind',a.kind,'question_count',jsonb_array_length(a.questions)) order by a.slot) from institutional_reporting.activities a where a.institution_id=org and a.program_id=pr.id),
  'subjects',(select jsonb_agg(to_jsonb(z) order by z.subject) from (
   select a.subject,count(s.attempt_id) as submissions,count(distinct s.participant_id) as learners,coalesce(sum(s.score),0) as correct,coalesce(sum(s.total),0) as items,
    case when sum(s.total)>0 then round(100.0*sum(s.score)/sum(s.total),1) else null end as percentage
   from institutional_reporting.activities a left join institutional_reporting.submissions s on (s.institution_id,s.program_id,s.activity_id)=(a.institution_id,a.program_id,a.id)
    and s.submitted_at>=pr.opens_at and s.submitted_at<pr.closes_at
   where a.institution_id=org and a.program_id=pr.id group by a.subject)z),
  'learners',coalesce((select jsonb_agg(to_jsonb(z) order by z.alias collate pg_catalog."C",z.id) from (
   select r.id,r.alias,r.enrolled_at,r.current_enrollment,r.invited,r.activated,r.currently_activated,r.active,r.completed_count,r.last_submission_at,
    (select jsonb_agg(jsonb_build_object('activity_id',a.id,'slot',a.slot,'completed',s.attempt_id is not null,'submitted_at',s.submitted_at,'score',s.score,'total',s.total) order by a.slot)
      from institutional_reporting.activities a left join institutional_reporting.submissions s on (s.institution_id,s.program_id,s.activity_id,s.participant_id)=(a.institution_id,a.program_id,a.id,r.id)
       and s.submitted_at>=pr.opens_at and s.submitted_at<pr.closes_at where a.institution_id=org and a.program_id=pr.id) as activities
   from rows r order by r.alias collate pg_catalog."C",r.id limit 50 offset p_offset)z),'[]'::jsonb),'offset',p_offset,'limit',50,'total',size) into response;
 return response;
end $$;

create function institutional_reporting.content(org uuid,p_subject text,p_after text default '') returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not institutional_reporting.enabled() or not institutional_private.operator() or not exists(select 1 from public.institutions where id=org and active) then raise exception 'Operator required' using errcode='42501';end if;
 if p_subject is null or length(p_subject)>100 or p_after is null or length(p_after)>200 then raise exception 'Invalid query' using errcode='22023';end if;
 return jsonb_build_object('questions',coalesce((select jsonb_agg(to_jsonb(x) order by x.id) from (
  select b.id,b.data->>'question' as question,b.data->>'subject' as subject,b.data->>'source' as source,public.mock_exam_key(b.data->>'exam') as exam
   from public.practice_questions b where b.id>p_after and length(b.id)<=200 and b.data->>'publicationStatus'='approved'
   and public.mock_exam_key(b.data->>'exam') in ('WAEC','JAMB','NECO') and length(b.data->>'subject')<=100
   and not exists(select 1 from unnest(array['question','source','subject','explanation','exam']) field where jsonb_typeof(b.data->field) is distinct from 'string')
   and public.mock_subject_key(b.data->>'subject')=public.mock_subject_key(p_subject) and nullif(btrim(b.data->>'explanation'),'') is not null
   and nullif(btrim(b.data->>'source'),'') is not null and nullif(btrim(b.data->>'question'),'') is not null and length(b.data->>'source') between 1 and 500 and length(b.data->>'question') between 1 and 4000 and length(b.data->>'explanation') between 1 and 8000
   and b.data->>'correctAnswer' in ('A','B','C','D') and jsonb_typeof(b.data->'options')='object'
   and not exists(select 1 from unnest(array['A','B','C','D']) o where nullif(btrim(b.data#>>array['options',o]),'') is null or length(b.data#>>array['options',o])>1000)
   order by b.id limit 50)x),'[]'::jsonb),'limit',50);
end $$;

create function public.institutional_teaching_context(p_institution_id uuid default null) returns jsonb language sql security invoker set search_path='' as $$ select institutional_reporting.context(p_institution_id) $$;
create function public.institutional_teaching_command(p_institution_id uuid,p_action text,p_payload jsonb) returns jsonb language sql security invoker set search_path='' as $$ select institutional_reporting.command(p_institution_id,p_action,p_payload) $$;
create function public.institutional_cohort_report(p_institution_id uuid,p_cohort_id uuid,p_program_id uuid,p_day date default null,p_offset integer default 0) returns jsonb language sql security invoker set search_path='' as $$ select institutional_reporting.report(p_institution_id,p_cohort_id,p_program_id,p_day,p_offset) $$;
create function public.institutional_assigned_activities(p_institution_id uuid,p_offset integer default 0) returns jsonb language sql security invoker set search_path='' as $$ select institutional_reporting.learner(p_institution_id,p_offset) $$;
create function public.institutional_activity_content(p_institution_id uuid,p_subject text,p_after text default '') returns jsonb language sql security invoker set search_path='' as $$ select institutional_reporting.content(p_institution_id,p_subject,p_after) $$;
revoke all on all functions in schema institutional_reporting from public,anon,authenticated;
grant execute on function institutional_reporting.context(uuid),institutional_reporting.command(uuid,text,jsonb),institutional_reporting.report(uuid,uuid,uuid,date,integer),institutional_reporting.learner(uuid,integer),institutional_reporting.content(uuid,text,text) to authenticated;
revoke all on function public.institutional_teaching_context(uuid),public.institutional_teaching_command(uuid,text,jsonb),public.institutional_cohort_report(uuid,uuid,uuid,date,integer),public.institutional_assigned_activities(uuid,integer),public.institutional_activity_content(uuid,text,text) from public,anon,authenticated;
grant execute on function public.institutional_teaching_context(uuid),public.institutional_teaching_command(uuid,text,jsonb),public.institutional_cohort_report(uuid,uuid,uuid,date,integer),public.institutional_assigned_activities(uuid,integer),public.institutional_activity_content(uuid,text,text) to authenticated;
commit;
