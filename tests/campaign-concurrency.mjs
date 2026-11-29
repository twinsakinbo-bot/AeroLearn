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
const uid = (n) => `cc000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const admin = uid(1),
  cid = "cc100000-0000-4000-8000-000000000011";
const command = (actor, action, payload = {}, id = cid) =>
  `select public.campaign_command('${actor}','${action}',${id ? `'${id}'` : "null"},'${JSON.stringify(payload)}');`;
const hash = (n) => String(n).padStart(64, "0");
const claim = (n) => command(uid(n), "claim", { tokenHash: hash(n) }, null);
sql("\\i /tmp/aerolearn-campaign-fixture.sql");
sql(
  command(admin, "create", {
    slug: "synthetic-races",
    name: "Synthetic races",
    description: "Disposable synthetic lock-barrier tests",
    opens_at: new Date(Date.now() - 3600000).toISOString(),
    closes_at: new Date(Date.now() + 86400000).toISOString(),
    duration_days: 30,
    cap: 1,
    batches: [1],
    unit_estimate: 480,
    budget: 480,
  }),
);
sql(command(admin, "state", { state: "active" }));
for (const n of [2, 3])
  sql(command(admin, "invite", { userId: uid(n), tokenHash: hash(n) }));
async function pair(label, first, second, error) {
  const a = session(`campaign-${label}-a`),
    b = session(`campaign-${label}-b`);
  a.write(`begin;${first}\n\\echo HOLDER_READY`);
  await a.marker("HOLDER_READY");
  b.write(`begin;${second}commit;`);
  b.end();
  await blocked(`campaign-${label}-b`);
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
await pair("last-place", claim(2), claim(3), "54000");
assert.equal(
  sql(
    `select count(*) from campaign_private.grants where campaign_id='${cid}'`,
  ),
  "1",
);
await pair("idempotent", claim(2), claim(2));
assert.equal(
  sql(
    `select count(*) from campaign_private.events where campaign_id='${cid}' and kind='claim'`,
  ),
  "1",
);
// A second campaign keeps race cases independent of the full final-place one.
const next = "cc100000-0000-4000-8000-000000000012";
sql(
  command(
    admin,
    "create",
    {
      slug: "synthetic-eligibility-races",
      name: "Synthetic eligibility races",
      description: "Disposable eligibility lock barrier tests",
      opens_at: new Date(Date.now() - 3600000).toISOString(),
      closes_at: new Date(Date.now() + 86400000).toISOString(),
      duration_days: 30,
      cap: 12,
      batches: [12],
      unit_estimate: 480,
      budget: 12000,
    },
    next,
  ),
);
sql(command(admin, "state", { state: "active" }, next));
for (const n of [4, 5, 6, 7, 8, 9, 10])
  sql(command(admin, "invite", { userId: uid(n), tokenHash: hash(n) }, next));
await pair(
  "paused",
  command(admin, "state", { state: "paused" }, next),
  claim(4),
  "22023",
);
sql(command(admin, "state", { state: "active" }, next));
await pair(
  "consent-revoked",
  `update campaign_private.eligibility set eligible=false where user_id='${uid(5)}';`,
  claim(5),
  "22023",
);
await pair(
  "paid-first",
  `update public.users set data=data||'{"subscription":"annual","proExpiresAt":null}' where id='${uid(6)}';`,
  claim(6),
  "22023",
);
await pair(
  "paid-core-first",
  `insert into retail_private.core_grants(user_id,plan_id,starts_at,expires_at,source) values('${uid(7)}','monthly',now(),now()+interval '1 day','synthetic_preview');`,
  claim(7),
  "22023",
);
sql(
  "insert into public.institutions(id,name) values('cc200000-0000-4000-8000-000000000011','Synthetic concurrency school')",
);
await pair(
  "school-first",
  `insert into public.institution_memberships(institution_id,user_id,role,alias) values('cc200000-0000-4000-8000-000000000011','${uid(8)}','learner','Synthetic_learner');`,
  claim(8),
  "22023",
);
await pair(
  "retail-revoked",
  `update retail_private.accounts set enabled=false where user_id='${uid(9)}';`,
  claim(9),
  "22023",
);
// Grant first then pause: no retroactive removal.
await pair(
  "grant-before-pause",
  claim(10),
  command(admin, "state", { state: "paused" }, next),
);
assert.equal(
  sql(`select retail_private.entitlement('${uid(10)}')->>'source'`),
  "promotion",
);
assert.equal(
  sql(
    `select count(*) from campaign_private.grants where campaign_id='${next}'`,
  ),
  "1",
);
console.log(
  "Campaign concurrency: nine deterministic row-lock barriers passed: final place, idempotent retry, pause, consent, paid legacy, paid core, school enrollment, retail revocation, earned grant retained after pause.",
);
