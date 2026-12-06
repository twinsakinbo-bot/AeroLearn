// Dan's f2ffbea fixture. Only ledger-protocol acknowledgements/observation added;
// provider payloads, amounts, call-count assertions and scenarios are unchanged.
import assert from 'node:assert/strict'
import Module,{createRequire} from 'node:module'
import {randomUUID} from 'node:crypto'

const require=createRequire(import.meta.url)
const original=Module._load
let work
const settings={actor:randomUUID(),system:false,org:null,term:null,feature:'tutor'}
const safeErr={name:'Error'}
const ledger=async (call,args)=>{
  const key=args.p_event
  if(call==='ai_cost_reserve'){
    assert(!work.events.has(key))
    work.events.set(key,{state:'reserved',held:180000,final:0})
    return {data:{state:'reserved',replayed:false,approved_model:'qa-model-approved',pricing_contract:'exact-model-v1'},error:null}
  }
  const e=work.events.get(key)
  if(!e) return {error:{code:'42501'}}
  if(args.p_action==='dispatch'){e.state='dispatched';return {data:{dispatch:true},error:null}}
  if(args.p_units?.provider_refs){for(const key of ['x-coarena-request-id','x-request-id','request-id','body-id'])if(args.p_units.provider_refs[key]&&!e.ref)e.ref=e.ref||args.p_units.provider_refs[key]}
  if(args.p_action==='observe'){
    const models=args.p_units.model_evidence||{};e.models={...e.models,...models};e.mismatch=Boolean(e.mismatch||args.p_units.model_mismatch);
    const verified=Boolean(e.models['x-coarena-model']||e.models['body-model'])&&!e.mismatch;
    if(e.mismatch){e.state='uncertain';e.paused=true}
    return {data:{state:e.state,model_verified:verified,integrity_failure:e.mismatch},error:null}
  }
  if(args.p_action==='settle'){
    e.state='settled';e.held=0
    e.final=(args.p_units.input-args.p_units.cached)*100+args.p_units.cached*50+args.p_units.output*400
    e.ref=e.ref||args.p_units.provider_ref
  }else if(args.p_action==='uncertain'&&e.state==='dispatched'){
    e.state='uncertain';e.ref=e.ref||args.p_units.provider_ref;e.outcome=args.p_units.outcome
  }
  return {data:{state:e.state},error:null}
}
let scope
Module._load=function(name,parent,...args){
  if(name==='server-only')return {}
  if(name==='./ai-execution'&&parent?.filename?.endsWith('/lib/ai-provider.ts'))
    return {currentAiScope:()=>{if(!scope)throw Error('Scope missing');return scope},financeLedger:ledger,localAiStub:()=>false}
  return original.call(this,name,parent,...args)
}
Object.assign(process.env,{AI_PROVIDER_MODE:'',COARENA_API_KEY:'synthetic-not-a-live-key',COARENA_MODEL:'qa-model-approved',COARENA_BACKUP_MODEL:'',AETHER_API_KEY:''})
const {chatCompletion,transcribeAudio}=require('../../lib/ai-provider.ts')
const calls=[]
// Entire provider-origin transport is replaced with in-memory Responses. There is
// intentionally no original fetch reference, no localhost forwarding, and no key.
globalThis.fetch=async(url,opts)=>{
  assert.equal(String(url),'https://coarena.ai/api/v1/chat/completions')
  assert.equal(JSON.parse(opts.body).model,'qa-model-approved')
  calls.push(work.name)
  const e=[...work.events.values()].at(-1)
  assert.equal(e.state,'dispatched')
  return new Response(JSON.stringify(work.body),{status:work.status,headers:{'x-coarena-request-id':work.requestId,'x-coarena-model':work.served}})
}
const usage={prompt_tokens:400,completion_tokens:200,total_tokens:600,prompt_tokens_details:{cached_tokens:0}}
const answer={choices:[{message:{content:'synthetic result'}}]}
const providerArgs={messages:[{role:'user',content:'software fixture only'}],max_tokens:300}
async function run(name,body,status=200,served='qa-model-approved'){
  const requestId='req-qaSynthetic'+name.replace(/[^a-z0-9]/gi,'')
  work={name,body,status,served,requestId,events:new Map()}
  scope={...settings,signal:new AbortController().signal}
  const n=calls.length
  let accepted=true
  try{await chatCompletion(providerArgs)}catch(e){accepted=false}
  assert.equal(calls.length-n,1)
  assert.equal(work.events.size,1)
  return {accepted,expected_ref:requestId,...[...work.events.values()][0]}
}
await assert.rejects(chatCompletion(providerArgs),/Scope missing/)
await assert.rejects(transcribeAudio(new File(['fake bytes'],'qa.wav')),/Scope missing/)
assert.equal(calls.length,0)
const header=await run('header', {...answer,usage})
const late=await run('lateerror',{error:{message:'synthetic late error'}})
const missing=await run('missing',answer)
const incomplete=await run('incomplete',{...answer,usage:{prompt_tokens:400,completion_tokens:200,total_tokens:600}})
const substitute=await run('substitution',{...answer,usage,model:'qa-model-unapproved'},200,'qa-model-unapproved')
const cachedUsage=await run('cachedusage',{...answer,usage:{...usage,prompt_tokens_details:{cached_tokens:100},completion_tokens_details:{reasoning_tokens:40}}})
const billedFailure=await run('billedfailure',{error:{message:'synthetic failed after usage'},usage},502)
console.log(JSON.stringify({header,late,missing,incomplete,substitute,billedFailure,cachedUsage,no_scope_sent:0}))
