begin;
do $$
begin
  if has_table_privilege('anon', 'public.timetable_calendar_links', 'SELECT')
    or has_table_privilege('authenticated', 'public.timetable_calendar_links', 'SELECT')
    or has_table_privilege('authenticated', 'public.timetable_calendar_links', 'INSERT')
    or has_function_privilege('anon', 'public.read_timetable_calendar(text)', 'EXECUTE')
    or has_function_privilege('authenticated', 'public.read_timetable_calendar(text)', 'EXECUTE')
    or not has_function_privilege('service_role', 'public.read_timetable_calendar(text)', 'EXECUTE')
    or not has_table_privilege('service_role', 'public.timetable_calendar_links', 'SELECT, INSERT, UPDATE, DELETE') then
    raise exception 'Unexpected calendar capability privileges';
  end if;
end $$;
insert into public.users (id, data) values
  ('calendar-synthetic-first', '{"timetable":[],"timetableExamDate":"2027-03-15","email":"one@example.test"}'),
  ('calendar-synthetic-second', '{"timetable":[],"timetableExamDate":"2027-03-21","email":"two@example.test"}');
insert into public.timetable_calendar_links (user_id, token_hash) values
  ('calendar-synthetic-first', repeat('a',64)), ('calendar-synthetic-second',repeat('b',64));

set local role service_role;
do $$
begin
  if (select exam_date from public.read_timetable_calendar(repeat('a',64))) <> '2027-03-15'
    or (select exam_date from public.read_timetable_calendar(repeat('b',64))) <> '2027-03-21'
    or not exists (select 1 from public.read_timetable_calendar(repeat('a',64)))
    or not exists (select 1 from public.read_timetable_calendar(repeat('b',64)))
    or exists (select 1 from public.read_timetable_calendar(repeat('e',64))) then
    raise exception 'A calendar key did not isolate its matching profile';
  end if;
  update public.timetable_calendar_links set token_hash=repeat('c',64) where user_id='calendar-synthetic-first';
  if exists (select 1 from public.read_timetable_calendar(repeat('a',64)))
    or not exists (select 1 from public.read_timetable_calendar(repeat('c',64))) then
    raise exception 'Old calendar key should stop working after rotation';
  end if;
  delete from public.timetable_calendar_links where user_id='calendar-synthetic-first';
  if exists (select 1 from public.read_timetable_calendar(repeat('c',64)))
    or not exists (select 1 from public.read_timetable_calendar(repeat('b',64))) then
    raise exception 'Revocation affected the wrong timetable';
  end if;
end $$;
reset role;
delete from public.users where id='calendar-synthetic-second';
do $$
begin
  if exists (select 1 from public.timetable_calendar_links where token_hash=repeat('b',64)) then
    raise exception 'A deleted profile retained its private capability';
  end if;
end $$;
rollback;
