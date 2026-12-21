-- Disposable local/staging Postgres regression test for 0004_mock_sittings.sql.
-- Exercises: save subjects -> start mock -> reload same attempt -> save answers
-- -> cross-user denial -> submit once -> idempotent double-submit -> weekly cap
-- -> fresh sign-in read confirming saved subjects, result, and progress persist.
\set ON_ERROR_STOP on
begin;

-- 1. Create two synthetic auth users (triggers create public.users rows).
insert into auth.users (id, email, raw_user_meta_data)
values
  ('11111111-1111-4111-8111-111111111111', 'synthetic-learner-a@example.test', '{"full_name":"Synthetic Learner A"}'::jsonb),
  ('22222222-2222-4222-8222-222222222222', 'synthetic-learner-b@example.test', '{"full_name":"Synthetic Learner B"}'::jsonb);

-- 2. Learner A saves subjects in settings (authenticated role).
set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);

update public.users
   set data = data || jsonb_build_object(
     'learningMode', 'exam',
     'examType', 'JAMB',
     'examBoards', '["JAMB","WAEC"]'::jsonb,
     'subjects', '["English Language","Mathematics","Physics","Chemistry"]'::jsonb,
     'onboardingCompleted', true
   )
 where id = '11111111-1111-4111-8111-111111111111';

-- Direct table read of mock_sittings by authenticated user must fail.
do $$ begin
  begin
    perform * from public.mock_sittings;
    raise exception 'Authenticated user could read mock_sittings directly';
  exception when insufficient_privilege then null; end;
end $$;

reset role;

-- 3. Server (service_role) starts a mock, reloads same attempt, saves answers,
--    blocks cross-user access, submits once, and verifies double-submit idempotency.
set local role service_role;
do $$
declare
  v_start   record;
  v_save    record;
  v_fin1    record;
  v_fin2    record;
  v_now     timestamptz := '2026-12-21T12:00:00Z'::timestamptz;
  v_exp     timestamptz := '2026-12-21T12:05:00Z'::timestamptz;
  v_review  jsonb := '{"attemptId":"att-1","correctCount":3,"totalQuestions":8,"percentage":38}'::jsonb;
  v_xp      integer;
  v_coins   integer;
  v_ans     integer;
  v_corr    integer;
  v_qr_cnt  integer;
begin
  -- Start #1
  select * into v_start from public.start_mock_sitting_atomic(
    'att-1', '11111111-1111-4111-8111-111111111111', 'idem-1',
    'JAMB', 'quick_demo', 'synthetic_fixture', '2026-12-21-WAT',
    false, 2, v_now, v_exp, '[{"subject":"english","count":2}]'::jsonb, '[{"id":"q1"}]'::jsonb
  );
  if v_start.outcome <> 'created' or v_start.attempt_id <> 'att-1' or v_start.used_count <> 1 then
    raise exception 'Expected created att-1 with used=1, got % % %', v_start.outcome, v_start.attempt_id, v_start.used_count;
  end if;

  -- Idempotent replay returns same attempt with used still 1
  select * into v_start from public.start_mock_sitting_atomic(
    'att-1-dup', '11111111-1111-4111-8111-111111111111', 'idem-1',
    'JAMB', 'quick_demo', 'synthetic_fixture', '2026-12-21-WAT',
    false, 2, v_now + interval '5 seconds', v_exp, '[]'::jsonb, '[]'::jsonb
  );
  if v_start.outcome <> 'reused' or v_start.attempt_id <> 'att-1' or v_start.used_count <> 1 then
    raise exception 'Idempotent retry should reuse att-1 without charging slot';
  end if;

  -- Reload / second start while active returns active_exists with same att-1
  select * into v_start from public.start_mock_sitting_atomic(
    'att-1-other', '11111111-1111-4111-8111-111111111111', 'idem-other',
    'JAMB', 'quick_demo', 'synthetic_fixture', '2026-12-21-WAT',
    false, 2, v_now + interval '10 seconds', v_exp, '[]'::jsonb, '[]'::jsonb
  );
  if v_start.outcome <> 'active_exists' or v_start.attempt_id <> 'att-1' or v_start.used_count <> 1 then
    raise exception 'Active sitting should resume att-1 instead of burning a second slot';
  end if;

  -- Save answers
  select * into v_save from public.save_mock_sitting_answers_atomic(
    'att-1', '11111111-1111-4111-8111-111111111111', '{"q1":"a","q2":"b"}'::jsonb, v_now + interval '20 seconds'
  );
  if v_save.outcome <> 'saved' or v_save.answers ->> 'q1' <> 'a' or v_save.answers ->> 'q2' <> 'b' then
    raise exception 'Saved answers did not persist';
  end if;

  -- Cross-user save and submit must return forbidden
  select * into v_save from public.save_mock_sitting_answers_atomic(
    'att-1', '22222222-2222-4222-8222-222222222222', '{"q1":"c"}'::jsonb, v_now + interval '25 seconds'
  );
  if v_save.outcome <> 'forbidden' then
    raise exception 'Cross-user answer save was not forbidden';
  end if;

  select * into v_fin1 from public.finalize_mock_sitting_atomic(
    'att-1', '22222222-2222-4222-8222-222222222222', v_review, 3, 8, 15, 6,
    array['English Language','Mathematics','Physics','Chemistry'], 'JAMB', false, v_now + interval '30 seconds'
  );
  if v_fin1.outcome <> 'forbidden' then
    raise exception 'Cross-user finalize was not forbidden';
  end if;

  -- Submit once (owner)
  select * into v_fin1 from public.finalize_mock_sitting_atomic(
    'att-1', '11111111-1111-4111-8111-111111111111', v_review, 3, 8, 15, 6,
    array['English Language','Mathematics','Physics','Chemistry'], 'JAMB', false, v_now + interval '35 seconds'
  );
  if v_fin1.outcome <> 'ok' or v_fin1.already_submitted <> false then
    raise exception 'First finalize should succeed with already_submitted=false';
  end if;

  -- Submit a second time: idempotent, zero double XP/coins/quiz_results
  select * into v_fin2 from public.finalize_mock_sitting_atomic(
    'att-1', '11111111-1111-4111-8111-111111111111', '{"tampered":true}'::jsonb, 8, 8, 999, 999,
    array['English Language'], 'JAMB', false, v_now + interval '40 seconds'
  );
  if v_fin2.outcome <> 'ok' or v_fin2.already_submitted <> true or (v_fin2.review ->> 'correctCount')::integer <> 3 then
    raise exception 'Second finalize must return cached review with already_submitted=true';
  end if;
end $$;

-- Verify exact post-submit progress counters (no double-counting from second submit).
reset role;
do $$
declare
  v_xp      integer;
  v_coins   integer;
  v_ans     integer;
  v_corr    integer;
  v_qr_cnt  integer;
begin
  select (data ->> 'xp')::integer, (data ->> 'coins')::integer,
         (data ->> 'totalQuestionsAnswered')::integer, (data ->> 'totalQuestionsCorrect')::integer
    into v_xp, v_coins, v_ans, v_corr
    from public.users where id = '11111111-1111-4111-8111-111111111111';
  if v_xp <> 15 or v_coins <> 6 or v_ans <> 8 or v_corr <> 3 then
    raise exception 'Unexpected progress counters after idempotent submit: xp=% coins=% ans=% corr=%', v_xp, v_coins, v_ans, v_corr;
  end if;

  select count(*)::integer into v_qr_cnt
    from public.quiz_results
   where id = 'mock:att-1' and data ->> 'userId' = '11111111-1111-4111-8111-111111111111';
  if v_qr_cnt <> 1 then
    raise exception 'Expected exactly 1 quiz_results row for att-1, got %', v_qr_cnt;
  end if;
end $$;

-- Verify 2nd mock allowed, 3rd blocked by weekly limit, and next WAT week resets.
set local role service_role;
do $$
declare
  v_start record;
  v_now   timestamptz := '2026-12-21T12:00:00Z'::timestamptz;
begin
  -- 2nd mock in same week allowed, finalized, then 3rd blocked by weekly limit
  select * into v_start from public.start_mock_sitting_atomic(
    'att-2', '11111111-1111-4111-8111-111111111111', 'idem-2',
    'WAEC', 'quick_demo', 'synthetic_fixture', '2026-12-21-WAT',
    false, 2, v_now + interval '1 minute', v_now + interval '6 minutes', '[]'::jsonb, '[]'::jsonb
  );
  if v_start.outcome <> 'created' or v_start.used_count <> 2 then
    raise exception 'Second mock should succeed with used=2';
  end if;

  perform public.finalize_mock_sitting_atomic(
    'att-2', '11111111-1111-4111-8111-111111111111', '{"attemptId":"att-2","correctCount":5,"totalQuestions":8}'::jsonb,
    5, 8, 25, 10, array['Physics'], 'WAEC', false, v_now + interval '2 minutes'
  );

  select * into v_start from public.start_mock_sitting_atomic(
    'att-3', '11111111-1111-4111-8111-111111111111', 'idem-3',
    'WAEC', 'quick_demo', 'synthetic_fixture', '2026-12-21-WAT',
    false, 2, v_now + interval '3 minutes', v_now + interval '8 minutes', '[]'::jsonb, '[]'::jsonb
  );
  if v_start.outcome <> 'weekly_limit_reached' or v_start.used_count <> 2 then
    raise exception 'Third free mock in same week must be blocked';
  end if;

  -- Next WAT week resets allowance
  select * into v_start from public.start_mock_sitting_atomic(
    'att-next-week', '11111111-1111-4111-8111-111111111111', 'idem-next-week',
    'WAEC', 'quick_demo', 'synthetic_fixture', '2026-12-28-WAT',
    false, 2, v_now + interval '7 days', v_now + interval '7 days 5 minutes', '[]'::jsonb, '[]'::jsonb
  );
  if v_start.outcome <> 'created' or v_start.used_count <> 1 then
    raise exception 'Next WAT week should allow a fresh mock with used=1';
  end if;
end $$;

-- 4. Simulate fresh sign-in by Learner A: verify saved subjects, quiz_results, and progress persist.
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);

do $$
declare
  v_subjects jsonb;
  v_xp       integer;
  v_qr_cnt   integer;
begin
  select data -> 'subjects', (data ->> 'xp')::integer
    into v_subjects, v_xp
    from public.users
   where id = '11111111-1111-4111-8111-111111111111';

  if v_subjects <> '["English Language","Mathematics","Physics","Chemistry"]'::jsonb then
    raise exception 'Saved subjects did not persist across sign-in';
  end if;
  if v_xp <> 40 then
    raise exception 'Expected cumulative XP=40 after 2 submitted mocks, got %', v_xp;
  end if;

  select count(*)::integer into v_qr_cnt
    from public.quiz_results
   where data ->> 'userId' = '11111111-1111-4111-8111-111111111111'
     and data ->> 'source' = 'mock_exam';
  if v_qr_cnt <> 2 then
    raise exception 'Expected 2 persisted mock_exam quiz_results rows on fresh sign-in, got %', v_qr_cnt;
  end if;
end $$;

-- Learner B must not see Learner A's quiz_results rows under RLS.
select set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', true);
do $$
declare v_other_cnt integer;
begin
  select count(*)::integer into v_other_cnt
    from public.quiz_results
   where data ->> 'userId' = '11111111-1111-4111-8111-111111111111';
  if v_other_cnt <> 0 then
    raise exception 'Cross-user RLS leak on quiz_results';
  end if;
end $$;

rollback;
