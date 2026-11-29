/** Real PostgreSQL sessions, explicit row-lock barriers, no timing guesses. */
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
const container = process.argv[2];
assert.match(container, /^aerolearn-db-test-\d+$/);
const args = [
  "exec",
  "-i",
  container,
  "psql",
  "-X",
  "-qAt",
  "-U",
  "postgres",
  "-v",
  "ON_ERROR_STOP=1",
];
const sql = (q) =>
  execFileSync("docker", args, { input: q, encoding: "utf8" }).trim();
function session(name) {
  const p = spawn("docker", args, { stdio: ["pipe", "pipe", "pipe"] });
  let out = "",
    err = "";
  p.stdout.on("data", (v) => (out += v));
  p.stderr.on("data", (v) => (err += v));
  const done = new Promise((resolve) =>
    p.on("exit", (code) => resolve({ code, out, err })),
  );
  p.stdin.write(`\\set VERBOSITY verbose\nset application_name='${name}';\n`);
  return {
    write: (q) => p.stdin.write(q + "\n"),
    end: () => p.stdin.end(),
    done,
    async marker(mark) {
      for (let i = 0; i < 200; i++) {
        if (out.includes(mark)) return;
        await delay(15);
      }
      throw Error("Missing marker " + mark + err);
    },
  };
}
async function blocked(name) {
  for (let i = 0; i < 200; i++) {
    if (
      sql(
        `select count(*) from pg_stat_activity where application_name='${name}' and cardinality(pg_blocking_pids(pid))>0`,
      ) === "1"
    )
      return;
    await delay(15);
  }
  throw Error("Missing lock barrier " + name);
}
const uid = (n) => `f2000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const start = (n, mode, id = crypto.randomUUID()) =>
  `select public.start_retail_attempt('${uid(n)}','${id}','WAEC','["Economics"]','${mode}');`;
async function pair(label, first, second, error) {
  const a = session(`retail-${label}-a`),
    b = session(`retail-${label}-b`);
  a.write(`begin;${first}\n\\echo HOLDER_READY`);
  await a.marker("HOLDER_READY");
  b.write(`begin;${second}commit;`);
  b.end();
  await blocked(`retail-${label}-b`);
  a.write("commit;");
  a.end();
  const ar = await a.done,
    br = await b.done;
  assert.equal(ar.code, 0, ar.err);
  if (error) {
    assert.notEqual(br.code, 0);
    assert.ok(br.err.includes(error), br.err);
  } else assert.equal(br.code, 0, br.err);
  return { ar, br };
}
sql("\\i /tmp/aerolearn-retail-fixture.sql");
sql(
  `insert into retail_private.daily_usage(user_id,day,questions) values('${uid(1)}',retail_private.wat_day(now()),19)`,
);
await pair(
  "last-question",
  start(1, "revision"),
  start(1, "revision"),
  "54000",
);
assert.equal(
  sql(
    `select questions from retail_private.daily_usage where user_id='${uid(1)}'`,
  ),
  "20",
);
assert.equal(
  sql(`select count(*) from retail_private.attempts where user_id='${uid(1)}'`),
  "1",
);
await pair("weekly-mock", start(6, "full"), start(6, "full"), "54000");
assert.equal(
  sql(
    `select mocks from retail_private.weekly_usage where user_id='${uid(6)}'`,
  ),
  "1",
);
sql(
  `insert into retail_private.daily_usage(user_id,day,mocks) values('${uid(2)}',retail_private.wat_day(now()),2)`,
);
await pair("daily-pro", start(2, "full"), start(2, "full"), "54000");
assert.equal(
  sql(`select mocks from retail_private.daily_usage where user_id='${uid(2)}'`),
  "3",
);
const retry = crypto.randomUUID();
await pair(
  "same-start",
  start(7, "revision", retry),
  start(7, "revision", retry),
);
assert.equal(
  sql(
    `select questions from retail_private.daily_usage where user_id='${uid(7)}'`,
  ),
  "8",
);
assert.equal(
  sql(`select count(*) from retail_private.attempts where user_id='${uid(7)}'`),
  "1",
);
const g = crypto.randomUUID();
sql(
  `insert into retail_private.core_grants(id,user_id,plan_id,starts_at,expires_at,source) values('${g}','${uid(8)}','weekly',now()-interval '1 day',now()+interval '1 day','synthetic_preview')`,
);
await pair(
  "expiry",
  start(8, "full"),
  `update retail_private.core_grants set expires_at=now()-interval '1 second' where id='${g}';`,
);
assert.equal(
  sql(`select public.retail_context('${uid(8)}')#>>'{entitlement,tier}'`),
  "basic",
);
await pair(
  "revocation",
  start(9, "revision"),
  "update retail_private.controls set enabled=false;",
);
assert.throws(() => sql(start(9, "revision")), /42501|Retail preview disabled/);
sql("update retail_private.controls set enabled=true;");
assert.equal(
  sql(`select count(*) from retail_private.attempts where user_id='${uid(9)}'`),
  "1",
);
console.log(
  "Retail concurrency: six deterministic lock barriers passed: last Basic question, weekly mock, last Pro daily mock, identical lost-response retry, grant expiry and live preview revocation. No overspending, duplicate starts or quota reset.",
);
