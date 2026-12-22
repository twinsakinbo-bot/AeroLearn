-- Private read-only timetable capabilities; no client roles can see their hashes.
create table public.timetable_calendar_links (
  user_id text primary key references public.users(id) on delete cascade,
  calendar_id uuid not null default gen_random_uuid() unique,
  token_hash text not null unique check (token_hash ~ '^[a-f0-9]{64}$'),
  created_at timestamptz not null default now()
);
alter table public.timetable_calendar_links enable row level security;
revoke all on public.timetable_calendar_links from public, anon, authenticated;
grant select, insert, update, delete on public.timetable_calendar_links to service_role;

-- Read only the fields the feed needs, in one statement with the capability check.
create function public.read_timetable_calendar(p_hash text)
returns table (calendar_id uuid, created_at timestamptz, updated_at timestamptz, timetable jsonb, exam_date text)
language sql stable security definer set search_path = '' as $$
  select link.calendar_id, link.created_at, student.updated_at, student.data->'timetable',
         student.data->>'timetableExamDate'
    from public.timetable_calendar_links as link
    join public.users as student on student.id = link.user_id
    where link.token_hash = p_hash
$$;
revoke execute on function public.read_timetable_calendar(text) from public, anon, authenticated;
grant execute on function public.read_timetable_calendar(text) to service_role;
