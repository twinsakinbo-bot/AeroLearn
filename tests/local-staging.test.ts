import test from "node:test";
import assert from "node:assert/strict";
// @ts-expect-error local executable JS helper has no declaration file
import {
  validateStatus,
  safeEnvironment,
} from "../scripts/local-staging/guards.mjs";
const local = {
  API_URL: "http://127.0.0.1:55421",
  DB_URL: "postgresql://postgres:local@127.0.0.1:55422/postgres",
  ANON_KEY: "local-public",
  SERVICE_ROLE_KEY: "local-secret",
};
test("local staging refuses hosted, alternate and disguised endpoints", () => {
  for (const API_URL of [
    "https://production.supabase.co",
    "http://127.0.0.1.evil.test:55421",
    "http://localhost:55421",
    "http://127.0.0.1:54321",
  ])
    assert.throws(() => validateStatus({ ...local, API_URL }));
  for (const DB_URL of [
    "postgresql://postgres:p@production.supabase.co:55422/postgres",
    "postgresql://postgres:p@127.0.0.1:54322/postgres",
    "postgresql://postgres:p@127.0.0.1:55422/postgres?host=production.supabase.co",
  ])
    assert.throws(() => validateStatus({ ...local, DB_URL }));
  assert.equal(validateStatus(local), local);
});
test("local app environment cannot inherit production credentials or Node injection", () => {
  const env = safeEnvironment(
    {
      PATH: "safe",
      SUPABASE_SERVICE_ROLE_KEY: "production",
      NEXT_PUBLIC_SUPABASE_URL: "https://production.supabase.co",
      NODE_OPTIONS: "--require evil",
      COARENA_API_KEY: "paid",
      RESEND_API_KEY: "real",
      CRON_SECRET: "live",
      DATABASE_URL: "production",
    },
    local,
  );
  assert.equal(env.SUPABASE_SERVICE_ROLE_KEY, "local-secret");
  assert.equal(env.MOCK_DRAFT_REVIEW_ENABLED, "false");
  assert.equal(env.INSTITUTIONAL_LICENSING_ENABLED, "true");
  assert.equal(env.INSTITUTIONAL_REPORTS_ENABLED, "true");
  assert.equal(env.AI_PROVIDER_MODE, "stub");
  assert.equal(env.SCHOOL_PARTNERSHIP_PREVIEW_ENABLED, "false");
  assert.equal(env.SCHOOL_DEMO_MODE, "dry-run");
  assert.equal("SCHOOL_DEMO_HASH_KEY" in env, false);
  assert.equal(env.INSTITUTIONAL_AI_ENABLED, "false");
  assert.equal(env.AI_COST_REPORTS_ENABLED, "true");
  for (const key of [
    "NODE_OPTIONS",
    "COARENA_API_KEY",
    "RESEND_API_KEY",
    "CRON_SECRET",
    "DATABASE_URL",
  ])
    assert.equal(env[key], undefined);
});

test("synthetic AI seeding rejects production, URL overrides and a different pool before any write", async () => {
  const { seedSyntheticAiCosts } = await import(
    "../scripts/local-staging/seed-ai-costs.mjs"
  );
  let writes = 0;
  for (const DB_URL of [
    "postgresql://postgres:p@production.supabase.co:55422/postgres",
    "postgresql://postgres:p@127.0.0.1:55422/postgres?host=production.supabase.co",
    "postgresql://postgres:p@127.0.0.1:59322/postgres",
  ]) {
    const pool = {
      options: { connectionString: DB_URL },
      query: async () => {
        writes++;
      },
    };
    await assert.rejects(
      seedSyntheticAiCosts(pool, "synthetic-operator", { ...local, DB_URL }),
    );
  }
  await assert.rejects(
    seedSyntheticAiCosts(
      {
        options: { connectionString: "postgresql://production" },
        query: async () => {
          writes++;
        },
      },
      "synthetic-operator",
      local,
    ),
  );
  assert.equal(writes, 0);
});
