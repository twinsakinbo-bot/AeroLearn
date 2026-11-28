import assert from 'node:assert/strict'
import fs from 'node:fs'
const x=JSON.parse(fs.readFileSync('docs/evidence/schools/gates/after/observed.json','utf8'))
assert.equal(x.mode,'development')
assert.deepEqual(x.failures,[])
assert.deepEqual(x.backendCalls,[])
const labels=['preview-absent','mode-absent','live-mode','production-marker']
const modes=['anonymous','no-javascript','cached-session']
const targets=['/schools','/app/institutional/partnership']
assert.equal(x.observations.length,48)
for(const l of labels)for(const m of modes)for(const w of [360,1280])for(const p of targets){
 const xs=x.observations.filter(o=>o.case===l&&o.mode===m&&o.width===w&&o.path===p)
 assert.equal(xs.length,1)
 const [o]=xs
 assert.equal(o.pathname,p)
 assert.ok(o.headings.some(h=>/unavailable|not found/i.test(h)))
 assert.equal(o.forms,0); assert.equal(o.p1,0); assert.equal(o.overflow,false)
 assert.deepEqual(o.controls,[])
 assert.doesNotMatch(o.text,/Staff demonstration request|Refresh private queue|review demonstration requests|SYNTHETIC_BACKEND_MUST_NOT_BE_READ/i)
}
assert.equal(x.apiObservations.length,12)
for(const l of labels)assert.equal(x.apiObservations.filter(o=>o.case===l&&o.status===404).length,3)
const msg='Supplemental isolated Next dev browser evidence: 48/48 combinations, stable visible closure on both routes, zero P1 controls/exposure, 12 API 404s and zero loopback backend calls.'
console.log(msg)
if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,'## Supplemental browser (not additional criteria)\n\n'+msg+'\n')
