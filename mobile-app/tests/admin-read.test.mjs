import test from 'node:test';
import assert from 'node:assert/strict';
import {AdminReadDenied,afterAdminGate,automationSummary,knownCount,countLabel,cleanLabel,configLabel} from '../src/backend/admin-read.ts';

test('staff read is only invoked after exact server true',async()=>{
 const events=[];
 const result=await afterAdminGate(async()=>{events.push('server-gate');return{data:true,error:null}},async()=>{events.push('read');return 27});
 assert.equal(result,27);assert.deepEqual(events,['server-gate','read']);
});
test('non-staff and malformed gate responses never read data',async()=>{
 let reads=0;
 for(const data of [false,null,undefined,'true',1,{},[],{role:'admin'},[true]]){
  await assert.rejects(()=>afterAdminGate(async()=>({data,error:null}),async()=>++reads),AdminReadDenied);
 }
 assert.equal(reads,0);
});
test('RPC rejection and error do not proceed even with true data',async()=>{
 let reads=0;
 await assert.rejects(()=>afterAdminGate(async()=>({data:true,error:{message:'db failure'}}),async()=>++reads));
 await assert.rejects(()=>afterAdminGate(async()=>{throw new Error('offline')},async()=>++reads));
 assert.equal(reads,0);
});
test('counts fail closed for absent, malformed and invalid data',()=>{
 assert.equal(countLabel(0),'0');
 assert.equal(countLabel(17),'17');
 for(const bad of [undefined,null,-1,1.5,NaN,Infinity,'0',true,{},[]])assert.equal(knownCount(bad),null);
 assert.equal(countLabel(undefined),'Not checked');
});
test('automation response projection drops rich diagnostics and personal fields',()=>{
 const result=automationSummary({
 counts:{published:5,awaitingReview:2,needsRevision:0,pendingReceipts:4,openReports:3},
 alocJob:{paused:false,lastResult:{student:'synthetic-only',credential:'example-secret'}},
 lessonJob:{history:[{message:'private synthetic detail'}]},
 email:{lastSentDay:'2026-12-24',sentAt:'synthetic detail'},
 holidayTrial:{claimed:1,limit:25},configured:{lessons:true,aloc:false,email:true,secret:'secret'},
 schedules:[{path:'/api/automation/aloc',schedule:'synthetic'}]
 });
 assert.deepEqual(result,{published:5,awaitingReview:2,needsRevision:0,pendingReceipts:4,openReports:3,
 lessonConfig:'Configured',alocConfig:'Not configured',emailConfig:'Configured',alocScheduled:true,lastEmailDay:'2026-12-24',trialClaimed:1,trialLimit:25});
 assert.equal(JSON.stringify(result).includes('secret'),false);
 assert.equal(JSON.stringify(result).includes('synthetic'),false);
});
test('unknown configuration and scheduling do not become false claims',()=>{
 const result=automationSummary({});
 assert.equal(result.published,null);assert.equal(result.alocConfig,'Not checked');assert.equal(result.alocScheduled,null);
 assert.equal(result.lastEmailDay,null);assert.equal(configLabel('true'),'Not checked');
 assert.equal(automationSummary({email:{lastSentDay:'example@example.test'}}).lastEmailDay,null);
});
test('display text is bounded and does not coerce unexpected objects',()=>{
 assert.equal(cleanLabel({email:'synthetic@example.test'}),'');
 assert.equal(cleanLabel(' hello\nworld '),'hello world');
 assert.equal(cleanLabel('x'.repeat(1000)).length,120);
});
