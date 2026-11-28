/** Real PostgreSQL sessions with explicit lock barriers. No timing-based race guesses. */
import assert from "node:assert/strict";
import { spawn, execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
const container = process.argv[2];
assert.match(container, /^aerolearn-db-test-\d+$/);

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
// Dedicated f* actors/policies keep every previous race fixture intact.
let fixture = readFileSync(
  "tests/fixtures/ai-cost-fixture.sql",
  "utf8",
).replace(
  "\\i /tmp/aerolearn-licensing-fixture.sql",
  readFileSync("tests/fixtures/licensing-fixture.sql", "utf8"),
);
for (const [a, b] of [
  ["b0000000", "f0000000"],
  ["b1000000", "f1000000"],
  ["b2000000", "f2000000"],
  ["b3000000", "f3000000"],
  ["e0000000", "f4000000"],
  ["e1000000", "f5000000"],
  ["e2000000", "f6000000"],
])
  fixture = fixture.replaceAll(a, b);
sql(fixture);
const policy = "f5000000-0000-4000-8000-000000000001",
  uid = "f0000000-0000-4000-8000-000000000008";
const reserve = (id, model = "stub-ok") =>
  `select public.ai_cost_reserve('${uid}',null,null,false,'${id}','tutor','stub','${model}','chat',100,200,0,10);`;
const transition = (id, action, units = {}) =>
  `select public.ai_cost_transition('${id}','${action}','${uid}',null,null,false,'${JSON.stringify(units)}');` +
  (action === "dispatch"
    ? `select public.ai_cost_transition('${id}','observe','${uid}',null,null,false,'{"model_evidence":{"body-model":"stub-ok"}}');`
    : "");
const assertCounter = (reserved, settled, flight) =>
  assert.equal(
    sql(
      `select reserved||','||settled||','||in_flight from ai_finance.term_counters where policy_id='${policy}'`,
    ),
    `${reserved},${settled},${flight}`,
  );
// Barrier 1: last daily/term funds shared by two separate DB transactions.
sql(
  `update ai_finance.policies set daily_micros=1020,term_micros=1020 where id='${policy}'`,
);
const first = crypto.randomUUID(),
  second = crypto.randomUUID(),
  a = session("ai-last-a"),
  b = session("ai-last-b");
a.write("begin;" + reserve(first) + "select 'FIRST_RESERVED';");
await a.marker("FIRST_RESERVED");
b.write(reserve(second));
b.end();
await blocked("ai-last-b");
a.write("commit;");
a.end();
assert.equal((await a.done).code, 0);
const rejected = await b.done;
assert.notEqual(rejected.code, 0);
assert.match(rejected.err, /54000/);
assertCounter(1020, 0, 1);
// Barrier 2: concurrent same-event reservation returns replay, no second debit.
const c = session("ai-retry-a"),
  d = session("ai-retry-b");
c.write(
  `begin;select 1 from ai_finance.policies where id='${policy}' for update;select 'POLICY_LOCK';`,
);
await c.marker("POLICY_LOCK");
d.write(reserve(first));
d.end();
await blocked("ai-retry-b");
c.write("commit;");
c.end();
assert.equal((await c.done).code, 0);
const replay = await d.done;
assert.equal(replay.code, 0);
assert.match(replay.out, /"replayed": true/);
assertCounter(1020, 0, 1);
// Barrier 3: identical final usage settles once, including cached pricing.
sql(transition(first, "dispatch"));
const e = session("ai-settle-a"),
  f = session("ai-settle-b"),
  usage = { input: 80, output: 10, cached: 10 };
e.write(
  "begin;" + transition(first, "settle", usage) + "select 'SETTLED_LOCK';",
);
await e.marker("SETTLED_LOCK");
f.write(transition(first, "settle", usage));
f.end();
await blocked("ai-settle-b");
e.write("commit;");
e.end();
assert.equal((await e.done).code, 0);
assert.equal((await f.done).code, 0);
assertCounter(0, 95, 0);
assert.equal(
  sql(`select count(*) from ai_finance.settlements where event_id='${first}'`),
  "1",
);
// Uncertain primary exposure remains held; an alternate model cannot overspend.
sql(
  `update ai_finance.policies set daily_micros=2500,term_micros=2500 where id='${policy}'`,
);
const primary = crypto.randomUUID();
sql(
  reserve(primary) +
    transition(primary, "dispatch") +
    transition(primary, "uncertain", { outcome: "timeout" }),
);
const alternate = spawnSync(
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
  { input: reserve(crypto.randomUUID(), "stub-backup"), encoding: "utf8" },
);
assert.notEqual(alternate.status, 0);
assert.match(alternate.stderr, /cap reached/);
assertCounter(1020, 95, 1);
// Barrier 4: same-JWT school-cohort revocation wins before queued dispatch.
const org = "f1000000-0000-4000-8000-000000000001",
  term = "f4000000-0000-4000-8000-000000000001",
  teacher = "f0000000-0000-4000-8000-000000000003",
  schoolEvent = crypto.randomUUID();
sql(
  `select public.ai_cost_reserve('${teacher}','${org}','${term}',false,'${schoolEvent}','tutor','stub','stub-ok','chat',100,200,0,10)`,
);
const g = session("ai-revoke-a"),
  h = session("ai-revoke-b");
g.write(
  `begin;select 1 from public.institutions where id='${org}' for update;delete from public.cohort_memberships where membership_id='f3000000-0000-4000-8000-000000000003';select 'REVOKED_LOCK';`,
);
await g.marker("REVOKED_LOCK");
h.write(
  `select public.ai_cost_transition('${schoolEvent}','dispatch','${teacher}','${org}','${term}',false,'{}');`,
);
h.end();
await blocked("ai-revoke-b");
g.write("commit;");
g.end();
assert.equal((await g.done).code, 0);
const revoked = await h.done;
assert.notEqual(revoked.code, 0);
assert.match(revoked.err, /42501/);
assert.equal(
  sql(`select state from ai_finance.events where id='${schoolEvent}'`),
  "reserved",
);
// Barrier 5: two different cohort/term policies share one school daily cap.
sql(
  `select public.ai_cost_transition('${schoolEvent}','release','${teacher}','${org}','${term}',false,'{}');update ai_finance.school_limits set daily_micros=1020 where institution_id='${org}'`,
);
const term2 = crypto.randomUUID(),
  policy2 = crypto.randomUUID(),
  admin = "f0000000-0000-4000-8000-000000000002";
sql(
  `insert into public.institutional_terms(institution_id,id,cohort_id,starts_at,ends_at,seat_cap,quoted_minor,state,approval_ref,approved_by,approved_at,created_by) values('${org}','${term2}','f2000000-0000-4000-8000-000000000001',now()-interval '1 day',now()+interval '30 days',4,0,'active','AI-CROSS-TERM-SYNTHETIC','f0000000-0000-4000-8000-000000000001',now(),'f0000000-0000-4000-8000-000000000001');insert into ai_finance.policies(id,institution_id,term_id,starts_at,ends_at,enabled,currency,learner_daily_calls,learner_daily_micros,daily_micros,term_micros,max_concurrent,approved_by,approval_ref) values('${policy2}','${org}','${term2}',now()-interval '1 day',now()+interval '30 days',true,'USD',20,10000,10000,10000,10,'f0000000-0000-4000-8000-000000000001','AI-SYNTHETIC-TERM2');insert into ai_finance.approved_models select '${policy2}',provider,model,modality,price_id,features,enabled from ai_finance.approved_models where policy_id='f5000000-0000-4000-8000-000000000002'`,
);
const schoolReserve = (id, t) =>
  `select public.ai_cost_reserve('${admin}','${org}','${t}',false,'${id}','tutor','stub','stub-ok','chat',100,200,0,10);`;
const i = session("ai-school-total-a"),
  j = session("ai-school-total-b"),
  schoolOne = crypto.randomUUID();
i.write(
  "begin;" + schoolReserve(schoolOne, term) + "select 'SCHOOL_DAILY_HELD';",
);
await i.marker("SCHOOL_DAILY_HELD");
j.write(schoolReserve(crypto.randomUUID(), term2));
j.end();
await blocked("ai-school-total-b");
i.write("commit;");
i.end();
assert.equal((await i.done).code, 0);
const shared = await j.done;
assert.notEqual(shared.code, 0);
assert.match(shared.err, /54000/);
assert.equal(
  sql(
    `select reserved from ai_finance.school_counters where institution_id='${org}' and subject=''`,
  ),
  "1020",
);
sql(
  `select public.ai_cost_transition('${schoolOne}','release','${admin}','${org}','${term}',false,'{}');update ai_finance.school_limits set daily_micros=10000,learner_daily_calls=1 where institution_id='${org}'`,
);
const userBypass = spawnSync(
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
  { input: schoolReserve(crypto.randomUUID(), term2), encoding: "utf8" },
);
assert.notEqual(userBypass.status, 0);
assert.match(userBypass.stderr, /account cap reached/);
// Barrier 6: report authorization holds the active operator row until completion.
const op = "f0000000-0000-4000-8000-000000000001",
  k = session("ai-report-op-a"),
  l = session("ai-report-op-b");
k.write(
  `begin;set role authenticated;select set_config('request.jwt.claim.sub','${op}',true);select public.ai_cost_report();select 'REPORT_AUTH_HELD';`,
);
await k.marker("REPORT_AUTH_HELD");
l.write(
  `update institutional_private.operators set active=false where user_id='${op}';`,
);
l.end();
await blocked("ai-report-op-b");
k.write("commit;");
k.end();
assert.equal((await k.done).code, 0);
assert.equal((await l.done).code, 0);
const revokedOp = spawnSync(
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
  {
    input: `set role authenticated;select set_config('request.jwt.claim.sub','${op}',false);select public.ai_cost_report();`,
    encoding: "utf8",
  },
);
assert.notEqual(revokedOp.status, 0);
assert.match(revokedOp.stderr, /Operator required/);
sql(
  `update institutional_private.operators set active=true where user_id='${op}'`,
);
// Late settlement is charged to its original WAT day, never today's allowance.
const originalDay = sql(
  `select day from ai_finance.events where id='${primary}'`,
);
sql(
  `update ai_finance.events set day=day-1 where id='${primary}';insert into ai_finance.daily_counters select policy_id,day-1,subject,reserved,0,1 from ai_finance.daily_counters where policy_id='${policy}';update ai_finance.daily_counters set reserved=0 where policy_id='${policy}' and day='${originalDay}';`,
);
sql(transition(primary, "settle", { input: 100, output: 10, cached: 0 }));
assert.equal(
  sql(
    `select settled from ai_finance.daily_counters where policy_id='${policy}' and day='${originalDay}' and subject=''`,
  ),
  "95",
);
assert.equal(
  sql(
    `select settled from ai_finance.daily_counters where policy_id='${policy}' and day=date '${originalDay}'-1 and subject=''`,
  ),
  "120",
);
assertCounter(0, 215, 0);
// Barrier 7: correlation observation/settlement versus duplicate uncertainty.
const correlated = crypto.randomUUID(),
  ref = "req-raceSynthetic12345";
sql(reserve(correlated) + transition(correlated, "dispatch"));
const m = session("ai-correlation-a"),
  n = session("ai-correlation-b"),
  meta = { provider_refs: { "x-coarena-request-id": ref } };
m.write(
  "begin;" +
    transition(correlated, "observe", meta) +
    transition(correlated, "settle", { input: 80, output: 10, cached: 0 }) +
    "select 'CORRELATED_SETTLED';",
);
await m.marker("CORRELATED_SETTLED");
n.write(transition(correlated, "uncertain", { ...meta, outcome: "timeout" }));
n.end();
await blocked("ai-correlation-b");
m.write("commit;");
m.end();
assert.equal((await m.done).code, 0);
assert.equal((await n.done).code, 0);
assertCounter(0, 315, 0);
assert.equal(
  sql(
    `select provider_ref||','||state from ai_finance.events where id='${correlated}'`,
  ),
  ref + ",settled",
);
console.log(
  "AI finance concurrency: seven explicit row-lock barriers passed; last funds, event replay, once-only cached settlement, live school revocation, cross-term school/account caps, operator revocation, duplicate correlation/settlement; fallback liability held and original-WAT-day late settlement reconciled. No provider network calls.",
);
