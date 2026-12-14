begin;

-- A receipt-backed 24-hour Trust Pass is temporary, unverified access. It
-- must not become an uncapped purchased/legacy grant in the retail preview.
-- Only the combination written by the Trust Pass endpoint identifies it:
-- code redemption can leave the historical request ID on a purchased plan.
-- Preserve all other legacy decisions and do not rewrite any customer data.
create or replace function retail_private.legacy_pro(u uuid) returns boolean
language plpgsql stable security definer set search_path='' as $$
declare p jsonb; expiry timestamptz;
begin
 select data into p from public.users where id=u::text;
 if p->>'subscription' not in ('pro','weekly','monthly','term','annual','lifetime','jamb_sprint','waec_final','jamb_waec') or p->>'subscription' is null then return false;end if;
 if p->>'subscription'='pro' and coalesce(p->>'trustPassRequestId','')<>'' then return false;end if;
 if p->>'subscription'='lifetime' or p->'proExpiresAt' is null or p->'proExpiresAt'='null'::jsonb then return true;end if;
 begin
  expiry:=case when jsonb_typeof(p->'proExpiresAt')='object' then to_timestamp(coalesce((p#>>'{proExpiresAt,__ts,s}')::double precision,(p#>>'{proExpiresAt,seconds}')::double precision)+coalesce((p#>>'{proExpiresAt,__ts,n}')::double precision,(p#>>'{proExpiresAt,nanoseconds}')::double precision,0)/1000000000) when jsonb_typeof(p->'proExpiresAt')='number' then to_timestamp((p->>'proExpiresAt')::double precision/1000) else (p->>'proExpiresAt')::timestamptz end;
 exception when others then return false;end;
 return coalesce(expiry>clock_timestamp(),false);
end $$;

revoke all on function retail_private.legacy_pro(uuid) from public,anon,authenticated;
commit;
