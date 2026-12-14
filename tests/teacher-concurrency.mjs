/** Real PostgreSQL sessions with explicit lock barriers. No timing-based race guesses. */
import assert from "node:assert/strict";
import { spawn, execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
const container = process.argv[2];
assert.match(container, /^aerolearn-db-test-\d+$/);
const org = "d1000000-0000-4000-8000-000000000001";
const sql = (q) =>
  execFileSync(
    "docker",
    [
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
    ],
    { input: q, encoding: "utf8" },
  ).trim();
function session(name) {
  const p = spawn(
    "docker",
    [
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
    ],
    { stdio: ["pipe", "pipe", "pipe"] },
  );
  let out = "",
    err = "";
  p.stdout.on("data", (x) => (out += x));
  p.stderr.on("data", (x) => (err += x));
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
        await delay(20);
      }
      throw Error("Missing barrier " + mark + err);
    },
  };
}
async function blocked(name) {
  for (let i = 0; i < 150; i++) {
    const n = sql(
      `select count(*) from pg_stat_activity where application_name='${name}' and cardinality(pg_blocking_pids(pid))>0`,
    );
    if (n === "1") return;
    await delay(20);
  }
  throw Error("Writer did not reach row-lock barrier: " + name);
}
const uid = (n) => `d0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const auth = (n) =>
  `set role authenticated;select set_config('request.jwt.claim.sub','${uid(n)}',false);`;
const command = (action, payload) =>
  `select public.institutional_teaching_command('${org}','${action}','${JSON.stringify(payload)}'::jsonb)`;
let fixture = readFileSync("tests/fixtures/licensing-fixture.sql", "utf8");
for (const p of ["b0000000", "b1000000", "b2000000", "b3000000"])
  fixture = fixture.replaceAll(p, p.replace("b", "d"));
sql(
  fixture +
    `update institutional_reporting.controls set enabled=true;insert into public.practice_questions(id,data) select 'race-report-'||n,jsonb_build_object('publicationStatus','approved','exam','WAEC','subject','Economics','question','Synthetic race fixture '||n,'options',jsonb_build_object('A','Correct','B','B','C','C','D','D'),'correctAnswer','A','explanation','Synthetic explanation, not teaching content','source','Software fixture') from generate_series(1,10)n;`,
);
const term = crypto.randomUUID(),
  program = crypto.randomUUID(),
  cohort = "d2000000-0000-4000-8000-000000000001";
const lic = (action, p) =>
  `select public.institutional_licensing_command('${action}','${org}','${JSON.stringify(p)}'::jsonb)`;
sql(
  auth(1) +
    `select public.institutional_licensing_command('draft_term','${org}',jsonb_build_object('id','${term}','cohort_id','${cohort}','starts_at',clock_timestamp()-interval '1 day','ends_at',clock_timestamp()+interval '10 days','seat_cap',2,'quoted_minor',0,'renewal_of',null));` +
    lic("approve_term", {
      id: term,
      approval_ref: "TEACHER-CONCURRENCY-TERM",
    }) +
    ";" +
    lic("activate_term", { id: term }),
);
const activities = [
  {
    title: "Race one",
    question_ids: [1, 2, 3, 4, 5].map((n) => "race-report-" + n),
  },
  {
    title: "Race two",
    question_ids: [6, 7, 8, 9, 10].map((n) => "race-report-" + n),
  },
];
sql(
  auth(1) +
    `select public.institutional_teaching_command('${org}','create_program',jsonb_build_object('id','${program}','term_id','${term}','opens_at',clock_timestamp(),'closes_at',clock_timestamp()+interval '1 day','activities','${JSON.stringify(activities)}'::jsonb));`,
);
const acts = JSON.parse(
  sql(
    `select jsonb_agg(id order by slot) from institutional_reporting.activities where institution_id='${org}' and program_id='${program}'`,
  ),
);
const objects = (out) =>
  out
    .split("\n")
    .filter((x) => x.startsWith("{"))
    .map((x) => JSON.parse(x));
const delivery = objects(
  sql(
    auth(1) +
      lic("issue_batch", {
        id: crypto.randomUUID(),
        term_id: term,
        quantity: 2,
        expires_at: new Date(Date.now() + 3600000).toISOString(),
      }),
  ),
)[0];
for (const n of [4, 5])
  sql(auth(n) + lic("redeem", { code: delivery.codes[n - 4].code }));
async function race(label, whoA, operationA, whoB, operationB, expected = 0) {
  const a = session("teacher-" + label + "-a"),
    b = session("teacher-" + label + "-b");
  a.write(`begin;${auth(whoA)}${operationA};select 'LOCKED';`);
  await a.marker("LOCKED");
  b.write(auth(whoB) + operationB + ";");
  b.end();
  await blocked("teacher-" + label + "-b");
  a.write("commit;");
  a.end();
  assert.equal((await a.done).code, 0);
  const br = await b.done;
  assert.equal(br.code, expected, br.err);
  return objects(br.out);
}
let r = await race(
  "start",
  4,
  command("start", { activity_id: acts[0], request_id: crypto.randomUUID() }),
  4,
  command("start", { activity_id: acts[0], request_id: crypto.randomUUID() }),
);
assert.equal(
  sql(
    `select count(*) from institutional_reporting.attempts where institution_id='${org}'`,
  ),
  "1",
);
const attempt = r[0].id;
const correct = Object.fromEntries(
    [1, 2, 3, 4, 5].map((n) => ["race-report-" + n, "A"]),
  ),
  wrong = Object.fromEntries(
    [1, 2, 3, 4, 5].map((n) => ["race-report-" + n, "B"]),
  );
r = await race(
  "submit",
  4,
  command("submit", { attempt_id: attempt, answers: correct }),
  4,
  command("submit", { attempt_id: attempt, answers: wrong }),
);
assert.equal(r[0].result.score, 5);
assert.equal(
  sql(
    `select count(*) from institutional_reporting.submissions where institution_id='${org}'`,
  ),
  "1",
);
await race(
  "revocation",
  1,
  `select public.institutional_command('revoke_member','${org}','{"id":"d3000000-0000-4000-8000-000000000005"}')`,
  5,
  command("start", { activity_id: acts[1], request_id: crypto.randomUUID() }),
  3,
);
assert.equal(
  sql(
    `select count(*) from institutional_reporting.attempts where institution_id='${org}'`,
  ),
  "1",
);
const report = `select public.institutional_cohort_report('${org}','${cohort}','${program}')`;
await race(
  "report-revocation",
  3,
  report,
  2,
  `select public.institutional_command('remove_from_cohort','${org}','{"membership_id":"d3000000-0000-4000-8000-000000000003","cohort_id":"${cohort}"}')`,
);
const denied = spawnSync(
  "docker",
  [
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
  ],
  { input: "\\set VERBOSITY verbose\n" + auth(3) + report, encoding: "utf8" },
);
assert.equal(denied.status, 3);
assert.match(denied.stderr, /42501/);
assert.equal(
  sql(`select data->>'coins' from public.users where id='${uid(4)}'`),
  "4321",
);
assert.equal(
  sql(`select data->>'xp' from public.users where id='${uid(4)}'`),
  "1234",
);
console.log(
  "Teacher activity concurrency: four explicit barriers passed: start retry, immutable first submit, learner revocation, shared report snapshot versus teacher removal. Retail balances unchanged.",
);
