import test from "node:test";
import assert from "node:assert/strict";
import { receiptSecurityEnabled, SIMULATED_NOTICE } from "../lib/receipt-security/contracts";
import { createHash } from "node:crypto";
import sharp from "sharp";
import { readFileSync } from "node:fs";
const { base64 } = JSON.parse(readFileSync(new URL("./fixtures/receipt-security-derivative.json", import.meta.url), "utf8"));
const env = { RETAIL_ENTITLEMENTS_PREVIEW_ENABLED: "true", RETAIL_PREVIEW_MODE: "synthetic", CHECKOUT_PREVIEW_ENABLED: "true", CHECKOUT_PREVIEW_MODE: "synthetic", NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:59321", NEXT_PUBLIC_SITE_URL: "http://127.0.0.1:4341", RECEIPT_SECURITY_FOUNDATIONS_ENABLED: "true", RECEIPT_SECURITY_MODE: "synthetic" };
test("receipt foundations require every explicit local synthetic switch", () => {
 assert.equal(receiptSecurityEnabled(env),true);
 for(const k of Object.keys(env)) assert.equal(receiptSecurityEnabled({...env,[k]:undefined}),false,k);
 for(const hosted of ["VERCEL_ENV","VERCEL_URL","NETLIFY","DEPLOY_URL","CONTEXT","RENDER","RAILWAY_ENVIRONMENT","FLY_APP_NAME"]) assert.equal(receiptSecurityEnabled({...env,[hosted]:"preview"}),false);
 assert.equal(receiptSecurityEnabled({...env,NEXT_PUBLIC_SUPABASE_URL:"https://example.supabase.co"}),false);
 assert.equal(receiptSecurityEnabled({...env,NEXT_PUBLIC_SITE_URL:"https://example.test"}),false);
 assert.equal(receiptSecurityEnabled({...env,RECEIPT_SECURITY_MODE:"production"}),false);
});
test("known derivative is a bounded, decodable simulated image, never a source receipt", async () => {
 const b=Buffer.from(base64,"base64");
 assert.equal(b.length,8820);assert.equal(createHash("sha256").update(b).digest("hex"),"c9bde0e09c7acf8c95f3b99be4b8c991c9508d64b6ec89b45cb0f208bdf5b511");
 const info=await sharp(b).metadata();assert.equal(info.format,"png");assert.equal(info.width,580);assert.equal(info.height,100);
 await sharp(b).raw().toBuffer();assert.match(SIMULATED_NOTICE,/No malware screening/);assert.match(SIMULATED_NOTICE,/Payment decisions remain blocked/);
});

import { boundedBody } from "../lib/checkout/bounded-body";
function streamed(source: UnderlyingSource<Uint8Array>) {
  return new Request("http://127.0.0.1/synthetic", { method: "POST", body: new ReadableStream(source), duplex: "half" } as RequestInit);
}
test("bounded body retains exact bytes and refuses excess without waiting on cancellation", async () => {
  const good = streamed({ start(c) { c.enqueue(new Uint8Array([1,2,3])); c.close(); } });
  assert.deepEqual(await boundedBody(good,3),Buffer.from([1,2,3]));
  const bad = streamed({ start(c) { c.enqueue(new Uint8Array(5)); }, cancel() { return new Promise(()=>{}); } });
  await assert.rejects(boundedBody(bad,4),/too-large/);
});
test("bounded body terminates a stalled read", async () => {
  let cancelled=false;
  await assert.rejects(boundedBody(streamed({cancel(){cancelled=true;}}),100,10),/timed out/);
  assert.equal(cancelled,true);
});
test("bounded body deadline also covers a continuously ready drip stream", async () => {
  const request=streamed({pull(c){const until=Date.now()+3;while(Date.now()<until){}c.enqueue(new Uint8Array([1]));}});
  await assert.rejects(boundedBody(request,10000,10),/timed out/);
});
