import assert from 'node:assert/strict';import{execFileSync}from'node:child_process';
const fake=JSON.parse(execFileSync(process.execPath,['--import','tsx','tests/qa/provider-contract.mjs'],{encoding:'utf8'}).trim().split('\n').at(-1));
const expect=(name,v,w)=>assert.deepEqual(v,w,'QA: '+name+' expected '+JSON.stringify(w)+' observed '+JSON.stringify(v));
const check=async(id,fn)=>{await fn();console.log('PASS independent provider '+id)};
  await check('X01',async()=>{
    assert.ok(fake,'QA: no fake-adapter result')
    expect('header-only success still settles verified usage',[fake.header.state,fake.header.final,fake.header.held],['settled',120000,0])
    assert.equal(fake.header.ref,fake.header.expected_ref,'QA: fake response with valid usage settled 120,000, but its header-only opaque request ID was not retained.')
    return 'Exact usage and header-only opaque ID retained.'
  })
  await check('X02',async()=>{
    assert.ok(fake,'QA: no fake-adapter result')
    expect('late HTTP 200 error is not accepted or automatically released',[fake.late.accepted,fake.late.state,fake.late.held,fake.late.final],[false,'uncertain',180000,0])
    return 'One 200 with late error and no usage was not returned as success: one dispatch, uncertain 180,000 held, zero settlement/release. Header correlation separately assessed in X01/X07.'
  })
  await check('X07',async()=>{
    assert.ok(fake,'QA: no fake-adapter result')
    assert.equal(fake.late.ref,fake.late.expected_ref,'QA: late HTTP 200 correctly held 180,000, but the uncertain event had no returned opaque header correlation ID.')
    return 'Late-error opaque correlation preserved for manual reconciliation.'
  })
  await check('X03',async()=>{
    assert.ok(fake,'QA: no fake-adapter result')
    for(const k of ['missing','incomplete'])expect(k+' categories hold exact pending amount',[fake[k].state,fake[k].held,fake[k].final],['uncertain',180000,0])
    return 'Missing usage and incomplete cached-token detail each left the full 180,000 held, without guessed billing or refund.'
  })
  await check('X04',async()=>{
    assert.ok(fake,'QA: no fake-adapter result')
    assert.ok(!fake.substitute.accepted&&fake.substitute.state==='uncertain'&&fake.substitute.held===180000,'QA: unexpected served-model substitution was accepted and settled '+fake.substitute.final+' at the requested model rate instead of holding for review.')
    return 'Unexpected served model was not accepted or charged at the requested-model rate.'
  })
  await check('D18',async()=>{
    assert.ok(fake,'QA: no fake-adapter result')
    expect('verified bill retained on provider HTTP failure',[fake.billedFailure.accepted,fake.billedFailure.state,fake.billedFailure.final,fake.billedFailure.held],[false,'settled',120000,0])
    return 'One fake HTTP 502 with complete billable usage was unaccepted by caller but settled 120,000 (released 60,000); documented separate-fallback reserve exercised against an existing hold.'
  })
