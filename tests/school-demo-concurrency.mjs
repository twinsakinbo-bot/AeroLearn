/** Real PostgreSQL sessions with explicit lock barriers. No timing-based race guesses. */
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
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
const network = "a".repeat(64);
const submit = (id, email, hash = network, school = "Synthetic School") =>
  `select public.school_demo_submit('${id}','${school}','teacher','${email}',null,true,'${hash}');`;
const reset = () =>
  sql(
    "truncate school_partnership.requests,school_partnership.counters,school_partnership.audit,school_partnership.deleted_ids;update school_partnership.controls set enabled=true;",
  );
async function race(name, first, second, expected = "54000") {
  const a = session(name + "-first"),
    b = session(name + "-second");
  try {
    a.write("begin;" + first + "select 'FIRST_HELD';");
    await a.marker("FIRST_HELD");
    b.write(second);
    b.end();
    await blocked(name + "-second");
    a.write("commit;");
    a.end();
    const [left, right] = await Promise.all([a.done, b.done]);
    assert.equal(left.code, 0, left.err);
    if (expected) {
      assert.notEqual(right.code, 0);
      assert.match(right.err, new RegExp(expected));
    } else assert.equal(right.code, 0, right.err);
  } finally {
    a.end();
    b.end();
  }
}
reset();
for (let i = 0; i < 4; i++)
  sql(submit(crypto.randomUUID(), `network${i}@school.example.invalid`));
await race(
  "demo-network",
  submit(crypto.randomUUID(), "fifth@school.example.invalid"),
  submit(crypto.randomUUID(), "sixth@school.example.invalid"),
);
assert.equal(sql("select count(*) from school_partnership.requests"), "5");
reset();
for (let i = 0; i < 2; i++)
  sql(
    submit(
      crypto.randomUUID(),
      "same@school.example.invalid",
      String(i).padStart(64, "0"),
    ),
  );
await race(
  "demo-email",
  submit(crypto.randomUUID(), "same@school.example.invalid", "b".repeat(64)),
  submit(
    crypto.randomUUID(),
    "same@school.example.invalid",
    "c".repeat(64),
    "Other Synthetic School",
  ),
);
assert.equal(sql("select count(*) from school_partnership.requests"), "3");
reset();
for (let i = 0; i < 49; i++)
  sql(
    submit(
      crypto.randomUUID(),
      `global${i}@school.example.invalid`,
      i.toString(16).padStart(64, "0"),
    ),
  );
await race(
  "demo-global",
  submit(
    crypto.randomUUID(),
    "global50@school.example.invalid",
    "b".repeat(64),
  ),
  submit(
    crypto.randomUUID(),
    "global51@school.example.invalid",
    "c".repeat(64),
    "Other Synthetic School",
  ),
);
assert.equal(sql("select count(*) from school_partnership.requests"), "50");
reset();
const id = crypto.randomUUID();
await race(
  "demo-retry",
  submit(id, "retry@school.example.invalid"),
  submit(id, "retry@school.example.invalid"),
  null,
);
assert.equal(sql("select count(*) from school_partnership.requests"), "1");
assert.equal(sql("select sum(hits) from school_partnership.counters"), "3");
const operator = "cb000000-0000-4000-8000-000000000001";
sql(
  `insert into auth.users(id,email) values('${operator}','synthetic-op@school.example.invalid');insert into institutional_private.operators(user_id) values('${operator}');update institutional_private.controls set enabled=true;`,
);
await race(
  "demo-revocation",
  `update institutional_private.operators set active=false where user_id='${operator}';`,
  `set role authenticated;select set_config('request.jwt.claim.sub','${operator}',false);select public.school_demo_review(0);`,
  "42501",
);
reset();
sql("update school_partnership.controls set enabled=false;");
console.log(
  "School demonstration concurrency: five explicit lock barriers passed: network, mailbox and global last-slot quotas, idempotent retry and live operator revocation. No delivery or external requests.",
);
