import assert from "node:assert/strict";
/** Guarded local software fixtures ONLY. No real prices/approvals or provider keys. */
export async function seedSyntheticAiCosts(pool, operator, cfg) {
  const db = new URL(cfg.DB_URL);
  assert.equal(db.hostname, "127.0.0.1");
  assert.equal(db.protocol, "postgresql:");
  assert.equal(db.pathname, "/postgres");
  assert.equal(db.username, "postgres");
  assert.equal(db.search, "");
  assert.equal(db.hash, "");
  assert.ok(
    pool.options.connectionString === cfg.DB_URL,
    "Pool must use the validated local status URL",
  );
  assert.ok(
    (cfg.API_URL === "http://127.0.0.1:59321" && db.port === "59322") ||
      (cfg.API_URL === "http://127.0.0.1:55421" && db.port === "55422"),
    "Local API/database ports must belong to the same isolated project",
  );

  assert.ok(["59322", "55422"].includes(db.port));
  assert.ok(
    ["http://127.0.0.1:59321", "http://127.0.0.1:55421"].includes(cfg.API_URL),
  );
  const policy = "ac100000-0000-4000-8000-000000000001",
    price = "ac200000-0000-4000-8000-000000000001";
  await pool.query(
    `insert into ai_finance.prices(id,provider,model,modality,version,currency,input_rate,output_rate,cached_rate,max_input_units,max_output_units,max_input_bytes,approved_by,approval_ref) values($1,'stub','stub-ok','chat','synthetic-v1','USD',1000000,2000000,500000,20000,16384,250000,$2,'SYNTHETIC-SOFTWARE-FIXTURE-NOT-A-REAL-PRICE') on conflict do nothing`,
    [price, operator],
  );
  await pool.query(
    `insert into ai_finance.policies(id,starts_at,ends_at,enabled,currency,learner_daily_calls,learner_daily_micros,daily_micros,term_micros,max_concurrent,warnings_enabled,approved_by,approval_ref) values($1,clock_timestamp()-interval '1 day',clock_timestamp()+interval '30 days',true,'USD',20,1000000,1000000,5000000,10,true,$2,'SYNTHETIC-SOFTWARE-FIXTURE-NOT-A-REAL-BUDGET') on conflict do nothing`,
    [policy, operator],
  );
  await pool.query(
    `insert into ai_finance.approved_models(policy_id,provider,model,modality,price_id,features,enabled) values($1,'stub','stub-ok','chat',$2,array['chat','quiz','flashcards','tutor','essay','lesson-draft','lesson-pipeline','question-review'],true) on conflict do nothing`,
    [policy, price],
  );
  // Existing decisions/counters/expiry are never reset by repeated Setup.
  await pool.query(
    `update ai_finance.controls set enabled=true,retail_policy_id=coalesce(retail_policy_id,$1),school_enabled=false,external_enabled=false,system_enabled=false`,
    [policy],
  );
  return { policy, price };
}
