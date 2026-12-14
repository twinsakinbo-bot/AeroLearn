/** SIMULATION ONLY. No receipt decoding, sanitization or malware engine exists. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
const { base64 } = JSON.parse(readFileSync(new URL('./receipt-security-derivative.json', import.meta.url), 'utf8'));
export const fixture = Buffer.from(base64,'base64');
export const fixtureSha = createHash('sha256').update(fixture).digest('hex');
export async function simulateVerdict(admin, apiUrl, actor, lease, result='simulated_clear') {
 assert.equal(apiUrl,'http://127.0.0.1:59321');
 assert.ok(['simulated_clear','simulated_reject'].includes(result));
 const {data,error}=await admin.rpc('receipt_security_command',{p_actor:actor,p_action:'verdict',p_id:lease.id,p_payload:{leaseToken:lease.lease_token,generation:lease.generation,originalSha256:lease.sha256,result,derivativeSha256:fixtureSha,derivativeBytes:fixture.length}});
 assert.equal(error,null,JSON.stringify(error));assert.equal(data.simulated,true);assert.equal(data.approvalsBlocked,true);
 if(data.path){
  const bucket=admin.storage.from('receipt-safe-fixtures');
  const upload=await bucket.upload(data.path,fixture,{contentType:'image/png',upsert:false,cacheControl:'0'});
  if(upload.error){const old=await bucket.download(data.path);assert.equal(old.error,null);const b=Buffer.from(await old.data.arrayBuffer());assert.equal(createHash('sha256').update(b).digest('hex'),fixtureSha);}
 }
 return data;
}
