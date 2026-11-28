import assert from 'node:assert/strict'
import Module,{createRequire} from 'node:module'
import {randomUUID} from 'node:crypto'

const require=createRequire(import.meta.url)
const original=Module._load
let work
const settings={actor:randomUUID(),system:false,org:null,term:null,feature:'tutor'}
const ledger=async (call,args)=>{
  const key=args.p_event
  if(call==='ai_cost_reserve'){
    assert(!work.events.has(key))
    work.events.set(key,{state:'reserved',held:180000,final:0})
    return {data:{state:'reserved',replayed:false,approved_model:args.p_model,pricing_contract:'exact-model-v1'},error:null}
  }
  const e=work.events.get(key)
  if(!e) return {error:{code:'42501'}}
  if(args.p_action==='dispatch'){e.state='dispatched';return {data:{dispatch:true},error:null}}
  if(args.p_action==='observe'){
    Object.assign(e.refs??={},args.p_units.provider_refs)
    e.ref??=e.refs['x-coarena-request-id']??e.refs['body-id']
    Object.assign(e.models??={},args.p_units.model_evidence)
    e.conflict=Boolean(e.conflict||args.p_units.model_mismatch||Object.values(e.models).some(m=>m!=='qa-model-approved'))
    const exact=Object.values(e.models).includes('qa-model-approved')
    if(args.p_units.model_complete&&!exact)e.conflict=true
    if(e.conflict)e.state='uncertain'
    return {data:{state:e.state,model_verified:exact&&!e.conflict,integrity_failure:e.conflict},error:null}
  }
  if(args.p_action==='settle'){
    assert.equal(e.conflict,false)
    assert.ok(Object.values(e.models).includes('qa-model-approved'))
    e.state='settled';e.held=0
    e.final=(args.p_units.input-args.p_units.cached)*100+args.p_units.cached*50+args.p_units.output*400
  }else if(args.p_action==='uncertain'&&e.state==='dispatched'){
    e.state='uncertain';e.outcome=args.p_units.outcome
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
Object.assign(process.env,{AI_PROVIDER_MODE:'',COARENA_API_KEY:'synthetic-not-a-live-key',COARENA_MODEL:'qa-model-approved',COARENA_BACKUP_MODEL:'qa-model-backup',AETHER_API_KEY:''})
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
  const h={'x-coarena-request-id':work.requestId,'x-coarena-model':work.served,...work.headers}
  if(work.kind==='badjson')return new Response('not JSON', {status:200,headers:h})
  if(work.kind==='timeout') {
    const response=new Response(null,{status:200,headers:h})
    Object.defineProperty(response,'body',{value:{getReader:()=>({read:async()=>{
      assert.equal(e.ref,work.requestId)
      throw new DOMException('synthetic body timeout','TimeoutError')
    }})}})
    return response
  }
  return new Response(JSON.stringify(work.body),{status:work.status,headers:h})
}
const usage={prompt_tokens:400,completion_tokens:200,total_tokens:600,prompt_tokens_details:{cached_tokens:0}}
const answer={choices:[{message:{content:'synthetic result'}}]}
const providerArgs={messages:[{role:'user',content:'software fixture only'}],max_tokens:300}
async function run(name,body,status=200,served='qa-model-approved',opts={}){
  const requestId='req-qaSynthetic'+name.replace(/[^a-z0-9]/gi,'')
  work={name,body,status,served,requestId,events:new Map(),...opts}
  scope={...settings,signal:new AbortController().signal}
  const n=calls.length
  let accepted=true
  let delivered=null, retryable=null
  try{delivered=(await chatCompletion(providerArgs,15000))?.choices?.[0]?.message?.content??null}catch(e){accepted=false;retryable=e.retryable}
  if(opts.repeat)for(let i=0;i<2;i++)await assert.rejects(chatCompletion(providerArgs,15000))
  assert.equal(calls.length-n,1)
  assert.equal(work.events.size,1)
  return {accepted,delivered,retryable,dispatches:calls.length-n,expected_ref:requestId,...[...work.events.values()][0]}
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
const badJSON=await run('jsonfail',null,200,'qa-model-approved',{kind:'badjson',repeat:true})
const bodyTimeout=await run('bodytimeout',null,200,'qa-model-approved',{kind:'timeout',repeat:true})
const badMeta=await run('badmetadata',{...answer,usage,id:'https://synthetic.invalid/private'},200,'qa-model-approved',{headers:{'x-coarena-request-id':'bad-ref,duplicate','x-request-id':'Bearer SYNTHETIC-NOT-A-CREDENTIAL','authorization':'SYNTHETIC-HIDDEN','request-id':'req-ValidSynthetic1234'}})
const conflict=await run('headerbodyconflict',{...answer,usage,model:'qa-model-unapproved'},200,'qa-model-approved',{repeat:true})
const deniedFallback=await run('billingdenial',{error:{code:'insufficient_balance',message:'synthetic denial'},usage},429,'qa-model-approved',{repeat:true})
console.log(JSON.stringify({header,late,missing,incomplete,substitute,billedFailure,cachedUsage,badJSON,bodyTimeout,badMeta,conflict,deniedFallback,no_scope_sent:0}))
