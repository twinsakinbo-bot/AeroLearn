-- ============================================================================
-- AeroLearn — Durable timed mock sittings & atomic weekly WAT quota (0004)
--
-- Apply after 0003 on a disposable staging/test database first.
-- Additive only: no existing tables, columns, or rows are modified or dropped.
--
-- Security model:
--   * `public.mock_sittings` holds server-only questions (including answer keys
--     and worked explanations while active). Direct `anon` and `authenticated`
--     table access is completely revoked; only `service_role` reads/writes it
--     from verified Next.js API routes after `requireUser(request)`.
--   * Starting a sitting acquires a transaction-scoped advisory lock per
--     (user_id, week_key) so concurrent requests cannot exceed the weekly free
--     allowance or double-charge duplicate retries.
--   * Submitting a sitting locks the attempt row `FOR UPDATE` and atomically
--     marks it submitted, writes one idempotent `quiz_results` row, and updates
--     the learner's `users` progress counters (XP, coins, answered/correct
--     totals, subjectsStudied, lastMockExamDate) exactly once.
-- ============================================================================

create table if not exists public.mock_sittings (
  id                  text primary key,
  user_id             text not null,
  idempotency_key     text not null,
  board               text not null check (board in ('JAMB', 'WAEC')),
  mode                text not null check (mode in ('quick_demo', 'full')),
  status              text not null default 'active' check (status in ('active', 'submitted')),
  content_identity    text not null default 'synthetic_fixture',
  week_key            text not null,
  quota_charged       boolean not null default false,
  started_at          timestamptz not null default now(),
  expires_at          timestamptz not null,
  submitted_at        timestamptz,
  expired_auto_submit boolean not null default false,
  sections            jsonb not null default '[]'::jsonb,
  questions           jsonb not null default '[]'::jsonb,
  answers             jsonb not null default '{}'::jsonb,
  review              jsonb,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint mock_sittings_user_idempotency_uq unique (user_id, idempotency_key)
);

alter table public.mock_sittings enable row level security;
revoke all on public.mock_sittings from public, anon, authenticated;
grant select, insert, update, delete on public.mock_sittings to service_role;

create index if not exists mock_sittings_user_started_idx
  on public.mock_sittings (user_id, started_at desc);

create index if not exists mock_sittings_user_week_idx
  on public.mock_sittings (user_id, week_key)
  where quota_charged = true;

create index if not exists mock_sittings_user_active_idx
  on public.mock_sittings (user_id)
  where status = 'active';

drop trigger if exists mock_sittings_touch on public.mock_sittings;
create trigger mock_sittings_touch
  before update on public.mock_sittings
  for each row execute function public.touch_updated_at();

-- ----------------------------------------------------------------------------
-- Atomic start with idempotency, active-attempt reuse, and WAT weekly cap.
-- ----------------------------------------------------------------------------
create or replace function public.start_mock_sitting_atomic(
  p_id               text,
  p_user_id          text,
  p_idempotency_key  text,
  p_board            text,
  p_mode             text,
  p_content_identity text,
  p_week_key         text,
  p_is_pro           boolean,
  p_weekly_limit     integer,
  p_started_at       timestamptz,
  p_expires_at       timestamptz,
  p_sections         jsonb,
  p_questions        jsonb
)
returns table (
  outcome     text,
  attempt_id  text,
  used_count  integer
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing public.mock_sittings%rowtype;
  v_used     integer;
begin
  if p_id is null or length(p_id) > 120
    or p_user_id is null or length(p_user_id) > 120
    or p_idempotency_key is null or length(p_idempotency_key) > 120
    or p_board not in ('JAMB', 'WAEC')
    or p_mode not in ('quick_demo', 'full')
    or p_week_key is null or length(p_week_key) > 40
    or p_weekly_limit < 1 or p_weekly_limit > 100
    or p_expires_at <= p_started_at
  then
    raise exception 'Invalid mock sitting arguments' using errcode = '22023';
  end if;

  -- Serialize starts for the same learner within a WAT week.
  perform pg_advisory_xact_lock(hashtext('mock_quota:' || p_user_id || ':' || p_week_key));

  select count(*)::integer
    into v_used
    from public.mock_sittings
   where user_id = p_user_id
     and week_key = p_week_key
     and quota_charged = true;

  -- 1. Exact idempotency replay returns the original attempt without extra quota.
  select * into v_existing
    from public.mock_sittings
   where user_id = p_user_id
     and idempotency_key = p_idempotency_key
   limit 1;

  if found then
    return query select 'reused'::text, v_existing.id, v_used;
    return;
  end if;

  -- 2. If the learner already has an unexpired active sitting, resume it
  --    instead of starting a duplicate sitting or burning another slot.
  select * into v_existing
    from public.mock_sittings
   where user_id = p_user_id
     and status = 'active'
     and expires_at > p_started_at
   order by started_at desc
   limit 1;

  if found then
    return query select 'active_exists'::text, v_existing.id, v_used;
    return;
  end if;

  -- 3. Enforce weekly free cap.
  if not p_is_pro and v_used >= p_weekly_limit then
    return query select 'weekly_limit_reached'::text, null::text, v_used;
    return;
  end if;

  insert into public.mock_sittings (
    id, user_id, idempotency_key, board, mode, status, content_identity,
    week_key, quota_charged, started_at, expires_at, sections, questions, answers
  )
  values (
    p_id, p_user_id, p_idempotency_key, p_board, p_mode, 'active',
    coalesce(nullif(p_content_identity, ''), 'synthetic_fixture'),
    p_week_key, (not p_is_pro), p_started_at, p_expires_at,
    coalesce(p_sections, '[]'::jsonb), coalesce(p_questions, '[]'::jsonb), '{}'::jsonb
  );

  if not p_is_pro then
    v_used := v_used + 1;
  end if;

  return query select 'created'::text, p_id, v_used;
end $$;

revoke all on function public.start_mock_sitting_atomic(
  text, text, text, text, text, text, text, boolean, integer, timestamptz, timestamptz, jsonb, jsonb
) from public, anon, authenticated;
grant execute on function public.start_mock_sitting_atomic(
  text, text, text, text, text, text, text, boolean, integer, timestamptz, timestamptz, jsonb, jsonb
) to service_role;

-- ----------------------------------------------------------------------------
-- Atomic answer merge with owner and expiry checks.
-- ----------------------------------------------------------------------------
create or replace function public.save_mock_sitting_answers_atomic(
  p_attempt_id text,
  p_user_id    text,
  p_answers    jsonb,
  p_now        timestamptz default now()
)
returns table (
  outcome    text,
  answers    jsonb,
  expires_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row    public.mock_sittings%rowtype;
  v_merged jsonb;
begin
  if p_attempt_id is null or p_user_id is null
    or p_answers is null or jsonb_typeof(p_answers) <> 'object'
  then
    raise exception 'Invalid answer payload' using errcode = '22023';
  end if;

  select * into v_row
    from public.mock_sittings
   where id = p_attempt_id
   for update;

  if not found then
    return query select 'not_found'::text, '{}'::jsonb, null::timestamptz;
    return;
  end if;

  if v_row.user_id is distinct from p_user_id then
    return query select 'forbidden'::text, '{}'::jsonb, null::timestamptz;
    return;
  end if;

  if v_row.status = 'submitted' then
    return query select 'already_submitted'::text, v_row.answers, v_row.expires_at;
    return;
  end if;

  if p_now >= v_row.expires_at then
    return query select 'expired'::text, v_row.answers, v_row.expires_at;
    return;
  end if;

  v_merged := coalesce(v_row.answers, '{}'::jsonb) || p_answers;

  update public.mock_sittings
     set answers = v_merged
   where id = p_attempt_id;

  return query select 'saved'::text, v_merged, v_row.expires_at;
end $$;

revoke all on function public.save_mock_sitting_answers_atomic(text, text, jsonb, timestamptz)
  from public, anon, authenticated;
grant execute on function public.save_mock_sitting_answers_atomic(text, text, jsonb, timestamptz)
  to service_role;

-- ----------------------------------------------------------------------------
-- Atomic idempotent submit: writes review, quiz_results, and user progress
-- counters together in a single transaction so repeat submits never double-count.
-- ----------------------------------------------------------------------------
create or replace function public.finalize_mock_sitting_atomic(
  p_attempt_id text,
  p_user_id    text,
  p_review     jsonb,
  p_correct    integer,
  p_total      integer,
  p_xp_gain    integer,
  p_coins_gain integer,
  p_subjects   text[],
  p_board      text,
  p_expired    boolean default false,
  p_now        timestamptz default now()
)
returns table (
  outcome           text,
  already_submitted boolean,
  review            jsonb
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row         public.mock_sittings%rowtype;
  v_user        public.users%rowtype;
  v_result_id   text;
  v_existing_subj text[];
  v_merged_subj   text[];
  v_ts          jsonb;
  v_single_subj text;
  v_pct         integer;
begin
  if p_attempt_id is null or p_user_id is null or p_review is null
    or p_correct < 0 or p_total < 1 or p_correct > p_total
    or p_xp_gain < 0 or p_xp_gain > 5000
    or p_coins_gain < 0 or p_coins_gain > 2000
    or p_board not in ('JAMB', 'WAEC')
  then
    raise exception 'Invalid mock submission payload' using errcode = '22023';
  end if;

  select * into v_row
    from public.mock_sittings
   where id = p_attempt_id
   for update;

  if not found then
    return query select 'not_found'::text, false, null::jsonb;
    return;
  end if;

  if v_row.user_id is distinct from p_user_id then
    return query select 'forbidden'::text, false, null::jsonb;
    return;
  end if;

  if v_row.status = 'submitted' then
    return query select 'ok'::text, true, v_row.review;
    return;
  end if;

  update public.mock_sittings
     set status              = 'submitted',
         submitted_at        = p_now,
         expired_auto_submit = coalesce(p_expired, false),
         review              = p_review
   where id = p_attempt_id;

  v_ts := jsonb_build_object(
    '__ts',
    jsonb_build_object('s', floor(extract(epoch from p_now))::bigint, 'n', 0)
  );
  v_pct := round((p_correct::numeric / p_total::numeric) * 100)::integer;
  v_single_subj := case when coalesce(array_length(p_subjects, 1), 0) = 1 then p_subjects[1] else null end;

  insert into public.quiz_results (id, data)
  values (
    'mock:' || p_attempt_id,
    jsonb_strip_nulls(jsonb_build_object(
      'userId', p_user_id,
      'source', 'mock_exam',
      'attemptId', p_attempt_id,
      'exam', p_board,
      'mode', v_row.mode,
      'subject', v_single_subj,
      'subjects', to_jsonb(coalesce(p_subjects, array[]::text[])),
      'score', p_correct,
      'totalQuestions', p_total,
      'percentage', v_pct,
      'contentIdentity', v_row.content_identity,
      'createdAt', v_ts
    ))
  )
  on conflict (id) do nothing
  returning id into v_result_id;

  -- Update user progress counters only when this sitting was newly finalized.
  if v_result_id is not null then
    select * into v_user
      from public.users
     where id = p_user_id
     for update;

    if found then
      select coalesce(array_agg(elem), array[]::text[])
        into v_existing_subj
        from jsonb_array_elements_text(
          case
            when jsonb_typeof(v_user.data -> 'subjectsStudied') = 'array'
              then v_user.data -> 'subjectsStudied'
            else '[]'::jsonb
          end
        ) as elem;

      select coalesce(array_agg(distinct s), array[]::text[])
        into v_merged_subj
        from unnest(v_existing_subj || coalesce(p_subjects, array[]::text[])) as s
       where s is not null and length(trim(s)) > 0;

      update public.users
         set data = v_user.data || jsonb_build_object(
           'xp', coalesce((v_user.data ->> 'xp')::integer, 0) + p_xp_gain,
           'coins', coalesce((v_user.data ->> 'coins')::integer, 0) + p_coins_gain,
           'totalQuestionsAnswered', coalesce((v_user.data ->> 'totalQuestionsAnswered')::integer, 0) + p_total,
           'totalQuestionsCorrect', coalesce((v_user.data ->> 'totalQuestionsCorrect')::integer, 0) + p_correct,
           'subjectsStudied', to_jsonb(v_merged_subj),
           'lastMockExamDate', to_char(p_now at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
         )
       where id = p_user_id;
    end if;
  end if;

  return query select 'ok'::text, false, p_review;
end $$;

revoke all on function public.finalize_mock_sitting_atomic(
  text, text, jsonb, integer, integer, integer, integer, text[], text, boolean, timestamptz
) from public, anon, authenticated;
grant execute on function public.finalize_mock_sitting_atomic(
  text, text, jsonb, integer, integer, integer, integer, text[], text, boolean, timestamptz
) to service_role;
