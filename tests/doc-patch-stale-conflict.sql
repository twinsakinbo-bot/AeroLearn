-- Disposable fixture only. The stale conflict must reach the caller as PT409
-- without changing data, while successful writes and ownership behave as before.
\set ON_ERROR_STOP on
begin;

insert into public.users (id, data) values
  ('a1111111-1111-4111-8111-111111111111', '{"role":"student","subscription":"free","displayName":"Before"}'),
  ('b2222222-2222-4222-8222-222222222222', '{"role":"student","subscription":"free","displayName":"Other"}');

set local role authenticated;
select set_config('request.jwt.claim.sub', 'a1111111-1111-4111-8111-111111111111', true);

do $test$
declare
  own_id constant text := 'a1111111-1111-4111-8111-111111111111';
  other_id constant text := 'b2222222-2222-4222-8222-222222222222';
  before_row record;
  after_row record;
begin
  select u.data, u.version into strict before_row from public.users u where u.id = own_id;

  begin
    perform public.doc_patch('users', own_id, p_set => '{"displayName":"Stale"}',
      p_expected_version => before_row.version - 1, p_require_exists => true);
    raise exception 'Stale version was accepted';
  exception when sqlstate 'PT409' then
    if sqlerrm <> format('Document users/%s changed under this transaction', own_id) then
      raise exception 'Legacy optimistic retry no longer recognizes the error';
    end if;
  end;

  if exists (select 1 from public.users u where u.id = own_id
    and (u.data is distinct from before_row.data or u.version is distinct from before_row.version)) then
    raise exception 'Stale write modified the profile';
  end if;

  select * into strict after_row from public.doc_patch('users', own_id,
    p_set => '{"displayName":"After"}', p_expected_version => before_row.version, p_require_exists => true);
  if after_row.id is distinct from own_id
    or after_row.data is distinct from (before_row.data || '{"displayName":"After"}'::jsonb)
    or after_row.version is distinct from (before_row.version + 1) then
    raise exception 'Fresh write result changed';
  end if;

  begin
    perform public.doc_patch('users', other_id, p_set => '{"displayName":"Other write"}', p_require_exists => true);
    raise exception 'Cross-account write was accepted';
  exception when sqlstate 'P0002' then null;
  end;
end
$test$;

reset role;
do $test$
begin
  if (select data->>'displayName' from public.users where id = 'b2222222-2222-4222-8222-222222222222')
      is distinct from 'Other' then
    raise exception 'Cross-account profile was modified';
  end if;
end
$test$;

rollback;
