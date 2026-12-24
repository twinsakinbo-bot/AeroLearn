#!/usr/bin/env bash
# Disposable native PostgreSQL + PostgREST, no production connection.
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$(cd .. && pwd)"
PRIOR=$(find "$ROOT" -maxdepth 1 -type d -name 'al30-native.*' | head -1)
PGBIN="$PRIOR/tools/node_modules/@embedded-postgres/linux-x64/native/bin"
REST="$PRIOR/bin/postgrest"
WEB="$ROOT/aerolearn-mobile-backend-web"
box="$(mktemp -d /tmp/aero-learn-pg.XXXXXX)"
restpid=
cleanup(){ if [ -n "$restpid" ]; then kill "$restpid" 2>/dev/null || true; fi; "$PGBIN/pg_ctl" -D "$box/db" -m fast stop >/dev/null 2>&1 || true; rm -rf "$box"; }
trap cleanup EXIT
"$PGBIN/initdb" --username=postgres --locale=C --encoding=UTF8 --auth=trust -D "$box/db" >"$box/init.log" 2>&1
"$PGBIN/pg_ctl" -D "$box/db" -l "$box/pg.log" -o "-h 127.0.0.1 -p 36441 -c unix_socket_directories=''" -w start
export LEARN_TEST_WEB="$WEB" LEARN_LOCAL_PG_URI="postgresql://postgres@127.0.0.1:36441/postgres" LEARN_TEST_PG_MODULE="$PRIOR/tools/node_modules/pg"
node - <<'JS'
const {Client}=require(process.env.LEARN_TEST_PG_MODULE);const fs=require('node:fs');
(async()=>{const c=new Client({connectionString:process.env.LEARN_LOCAL_PG_URI});await c.connect();const web=process.env.LEARN_TEST_WEB;
await c.query(fs.readFileSync(web+'/tests/fixtures/supabase-bootstrap.sql','utf8'));
for(const f of fs.readdirSync(web+'/supabase/migrations').filter(x=>/^000[1-7]_.*\.sql$/.test(x)).sort())await c.query(fs.readFileSync(web+'/supabase/migrations/'+f,'utf8'));
await c.query(`create role authenticator login noinherit; grant anon,authenticated,service_role to authenticator;
create or replace function auth.uid() returns uuid language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claim.sub',true),''), nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid $$;
insert into auth.users(id,email) values ('00000000-0000-4000-8000-000000000001','one@example.invalid'),('00000000-0000-4000-8000-000000000002','two@example.invalid');
update public.users set data=data||'{"learningMode":"school","classLevel":"SS 3","onboardingCompleted":true,"examBoards":["WAEC"],"subjects":["Mathematics","English Language"],"subjectsByBoard":{"WAEC":["Mathematics"]},"completedLessons":[],"subjectsStudied":[]}' where id='00000000-0000-4000-8000-000000000001';
insert into public.lessons(id,data) values
 ('legacy-math','{"classLevel":"SS 3","subject":"Mathematics","topicTitle":"Synthetic legacy lesson","term":"First Term","content":"Fixture"}'),
 ('published-math','{"classLevel":"SS 3","subject":"Mathematics","isPublished":true,"status":"published","topicTitle":"Synthetic published lesson","term":"First Term","content":"Fixture"}'),
 ('unpublished-math','{"classLevel":"SS 3","subject":"Mathematics","isPublished":false,"topicTitle":"Synthetic draft","content":"Fixture"}'),
 ('staff-draft','{"classLevel":"SS 3","subject":"Mathematics","status":"staff_review","topicTitle":"Synthetic draft","content":"Fixture"}'),
 ('other-track','{"classLevel":"JAMB","subject":"Mathematics","isPublished":true,"topicTitle":"Synthetic JAMB lesson","content":"Fixture"}'),
 ('other-subject','{"classLevel":"SS 3","subject":"Physics","isPublished":true,"topicTitle":"Synthetic other subject","content":"Fixture"}'),
 ('waec-english','{"classLevel":"WAEC","subject":"English Language","isPublished":true,"topicTitle":"Synthetic WAEC English","content":"Fixture"}');
insert into public.homework(id,data) values ('own-homework','{"classLevel":"SS 3","subject":"Mathematics","status":"published","title":"Synthetic own homework"}'),('other-class-homework','{"classLevel":"SS 2","subject":"Mathematics","status":"published","title":"Synthetic other homework"}'),('draft-homework','{"classLevel":"SS 3","subject":"Mathematics","status":"draft","title":"Synthetic draft homework"}');
insert into public.homework_submissions(id,data) values ('own-submission','{"studentId":"00000000-0000-4000-8000-000000000001","homeworkId":"own-homework","status":"completed"}'),('other-submission','{"studentId":"00000000-0000-4000-8000-000000000002","homeworkId":"own-homework","status":"in_progress"}');
`);await c.end();})().catch(e=>{console.error(e);process.exitCode=1});
JS
secret=$(node -p "require('node:crypto').randomBytes(48).toString('base64url')")
export LEARN_LOCAL_REST="http://127.0.0.1:36442"
export LEARN_LOCAL_TEST_SECRET="$secret"
export LEARN_LOCAL_JWT=$(node - <<'JS'
const c=require('node:crypto'),enc=s=>Buffer.from(JSON.stringify(s)).toString('base64url');const payload=enc({alg:'HS256',typ:'JWT'})+'.'+enc({role:'authenticated',sub:'00000000-0000-4000-8000-000000000001',exp:Math.floor(Date.now()/1000)+600});console.log(payload+'.'+c.createHmac('sha256',process.env.LEARN_LOCAL_TEST_SECRET).update(payload).digest('base64url'));
JS
)
env PGRST_DB_URI=postgresql://authenticator@127.0.0.1:36441/postgres PGRST_DB_SCHEMAS=public PGRST_DB_ANON_ROLE=anon PGRST_JWT_SECRET="$secret" PGRST_SERVER_HOST=127.0.0.1 PGRST_SERVER_PORT=36442 "$REST" >"$box/rest.log" 2>&1 & restpid=$!
for i in $(seq 1 15); do
 if curl -fsS "$LEARN_LOCAL_REST/" >/dev/null 2>&1; then node tests/learning-postgrest-local.cjs; exit; fi
 sleep 0.3
done
tail "$box/rest.log"; exit 1
