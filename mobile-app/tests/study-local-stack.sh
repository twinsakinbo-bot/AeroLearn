#!/usr/bin/env bash
# No production configuration; use prior installed local test binaries and a disposable DB.
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$(cd .. && pwd)"
PRIOR=$(find "$ROOT" -maxdepth 1 -type d -name 'al30-native.*' | head -1)
PGBIN="$PRIOR/tools/node_modules/@embedded-postgres/linux-x64/native/bin"
REST="$PRIOR/bin/postgrest"
WEB="$ROOT/aerolearn-mobile-backend-web"
box="$(mktemp -d /tmp/aero-study-pg.XXXXXX)"
restpid=
cleanup(){ if [ -n "$restpid" ]; then kill "$restpid" 2>/dev/null || true; fi; "$PGBIN/pg_ctl" -D "$box/db" -m fast stop >/dev/null 2>&1 || true; rm -rf "$box"; }
trap cleanup EXIT
"$PGBIN/initdb" --username=postgres --locale=C --encoding=UTF8 --auth=trust -D "$box/db" >"$box/init.log" 2>&1
"$PGBIN/pg_ctl" -D "$box/db" -l "$box/pg.log" -o "-h 127.0.0.1 -p 36411 -c unix_socket_directories=''" -w start
export STUDY_PG_TEST_WEB="$WEB" STUDY_LOCAL_PG_URI="postgresql://postgres@127.0.0.1:36411/postgres" STUDY_TEST_PG_MODULE="$PRIOR/tools/node_modules/pg"
node - <<'JS'
const {Client}=require(process.env.STUDY_TEST_PG_MODULE);const fs=require('node:fs');
(async()=>{const c=new Client({connectionString:process.env.STUDY_LOCAL_PG_URI});await c.connect();const web=process.env.STUDY_PG_TEST_WEB;
await c.query(fs.readFileSync(web+'/tests/fixtures/supabase-bootstrap.sql','utf8'));
for(const f of fs.readdirSync(web+'/supabase/migrations').filter(x=>x.endsWith('.sql')).sort()) await c.query(fs.readFileSync(web+'/supabase/migrations/'+f,'utf8'));
await c.query(`create role authenticator login noinherit; grant anon,authenticated,service_role to authenticator;
create or replace function auth.uid() returns uuid language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claim.sub',true),''), nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid $$;
insert into auth.users(id,email) values ('00000000-0000-4000-8000-000000000001','one@example.invalid'),('00000000-0000-4000-8000-000000000002','two@example.invalid');
update public.users set data=data||'{"learningMode":"exam","examBoards":["JAMB"],"subjects":["Mathematics"]}' where id='00000000-0000-4000-8000-000000000001';
insert into public.quiz_results(id,data) values ('own-result','{"userId":"00000000-0000-4000-8000-000000000001","totalQuestions":4,"score":3}'),('other-result','{"userId":"00000000-0000-4000-8000-000000000002","totalQuestions":9,"score":2}');
insert into public.notes(id,data) values
 ('published-note','{"classLevel":"JAMB","subject":"Mathematics","isPublished":true,"title":"Synthetic published note","content":"Fixture"}'),
 ('unpublished-note','{"classLevel":"JAMB","subject":"Mathematics","isPublished":false,"title":"Synthetic draft","content":"Fixture"}'),
 ('other-track','{"classLevel":"WAEC","subject":"Mathematics","isPublished":true,"title":"Synthetic WAEC note","content":"Fixture"}'),
 ('other-subject','{"classLevel":"JAMB","subject":"Physics","isPublished":true,"title":"Synthetic other subject","content":"Fixture"}');
`);await c.end();})().catch(e=>{console.error(e);process.exitCode=1});
JS
# Local random signing secret and synthetic learner JWT; neither is retained.
secret=$(node -p "require('node:crypto').randomBytes(48).toString('base64url')")
export STUDY_LOCAL_REST="http://127.0.0.1:36413"
export STUDY_LOCAL_TEST_SECRET="$secret"
export STUDY_LOCAL_JWT=$(node - <<'JS'
const c=require('node:crypto'),enc=s=>Buffer.from(JSON.stringify(s)).toString('base64url');const payload=enc({alg:'HS256',typ:'JWT'})+'.'+enc({role:'authenticated',sub:'00000000-0000-4000-8000-000000000001',exp:Math.floor(Date.now()/1000)+600});console.log(payload+'.'+c.createHmac('sha256',process.env.STUDY_LOCAL_TEST_SECRET).update(payload).digest('base64url'));
JS
)
env PGRST_DB_URI=postgresql://authenticator@127.0.0.1:36411/postgres PGRST_DB_SCHEMAS=public PGRST_DB_ANON_ROLE=anon PGRST_JWT_SECRET="$secret" PGRST_SERVER_HOST=127.0.0.1 PGRST_SERVER_PORT=36413 "$REST" >"$box/rest.log" 2>&1 & restpid=$!
for i in $(seq 1 15); do
 if curl -fsS "$STUDY_LOCAL_REST/" >/dev/null 2>&1; then node tests/study-postgrest-local.cjs; exit; fi
 sleep 0.3
done
tail "$box/rest.log"; exit 1
