-- A stale expected version cannot be fixed by repeating the same RPC parameters.
-- PostgREST 14 may retry SQLSTATE 40001 internally instead of allowing the caller
-- to re-read the version. Return HTTP 409 for this application-level conflict.
begin;
set local statement_timeout = '10s';

do $migration$
declare
  target regprocedure := 'public.doc_patch(text,text,text,jsonb,jsonb,boolean,bigint,boolean)'::regprocedure;
  original text := pg_get_functiondef(target);
  patched text;
  conflict_pattern constant text := $pattern$(raise exception 'Document %/% changed under this transaction', p_table, v_id[[:space:]]+using errcode = )'40001';$pattern$;
  fixed_pattern constant text := $pattern$raise exception 'Document %/% changed under this transaction', p_table, v_id[[:space:]]+using errcode = 'PT409';$pattern$;
  previous_lock_timeout text := current_setting('lock_timeout');
begin
  if original ~ fixed_pattern and strpos(original, '''40001''') = 0 then
    return;
  end if;
  if original !~ conflict_pattern
      or cardinality(string_to_array(original, '''40001''')) <> 2
      or strpos(original, '''PT409''') <> 0 then
    raise exception 'Unexpected doc_patch conflict definition; refusing to replace it';
  end if;

  -- Preserve the deployed body, signature, execution attributes and grants.
  patched := regexp_replace(original, conflict_pattern, $replace$\1'PT409';$replace$);
  perform set_config('lock_timeout', '2s', true);
  execute patched;
  if pg_get_functiondef(target) <> patched then
    raise exception 'Unexpected doc_patch definition after conflict change';
  end if;
  perform set_config('lock_timeout', previous_lock_timeout, true);
end
$migration$;
commit;
