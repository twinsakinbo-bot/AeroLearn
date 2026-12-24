// Run by learning-local-stack.sh. Only a fresh, local PostgREST instance.
const assert=require('node:assert/strict');
const {PostgrestClient}=require('@supabase/postgrest-js');
const ts=require('typescript'),fs=require('node:fs'),path=require('node:path');
const code=ts.transpileModule(fs.readFileSync(path.join(__dirname,'../src/backend/learning-contract.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const mod={exports:{}};new Function('module','exports',code)(mod,mod.exports);
const c=mod.exports;
const local=process.env.LEARN_LOCAL_REST;
if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(local||''))throw new Error('Local test only');
const uid='00000000-0000-4000-8000-000000000001',other='00000000-0000-4000-8000-000000000002';
const client=new PostgrestClient(local,{headers:{Authorization:'Bearer '+process.env.LEARN_LOCAL_JWT}});
async function check(){
 let res=await client.from('users').select('data,version').eq('id',uid).maybeSingle();assert.equal(res.error,null);assert.ok(res.data);const p=res.data.data;
 const query=()=>client.from('lessons').select('id,data').or('data->>isPublished.eq.true,data->>isPublished.is.null').or('data->>status.eq.published,data->>status.is.null');
 res=await query().contains('data',{subject:'Mathematics',classLevel:'SS 3'}).order('id').range(0,200);assert.equal(res.error,null);assert.deepEqual(res.data.map(r=>r.id),['legacy-math','published-math']);
 assert.deepEqual(res.data.map(r=>c.normalizeLesson(r,p).id),['legacy-math','published-math']);
 console.log('PASS real PostgREST exact lesson list and publication filters: no draft, wrong subject or wrong track fetched');
 res=await query().eq('id','waec-english').eq('data->>classLevel','WAEC').in('data->>subject',c.subjectsForTrack(p,'WAEC')).maybeSingle();assert.equal(res.error,null);assert.equal(res.data,null);
 res=await query().eq('id','legacy-math').eq('data->>classLevel','SS 3').in('data->>subject',c.subjectsForTrack(p,'SS 3')).maybeSingle();assert.equal(res.error,null);const lesson=c.normalizeLesson(res.data,p);assert.ok(lesson);
 console.log('PASS direct detail requires matching board-specific subjects');
 res=await client.from('homework').select('id,data').contains('data',{classLevel:'SS 3',status:'published'}).in('data->>subject',c.savedSubjects(p)).limit(100);assert.equal(res.error,null);assert.deepEqual(res.data.map(r=>r.id),['own-homework']);assert(c.homeworkVisible(res.data[0],p));
 res=await client.from('homework_submissions').select('data').contains('data',{studentId:uid}).limit(100);assert.equal(res.error,null);assert.equal(res.data.length,1);assert.equal(res.data[0].data.status,'completed');
 res=await client.from('homework_submissions').select('data').contains('data',{studentId:other});assert.equal(res.error,null);assert.deepEqual(res.data,[]);
 console.log('PASS real homework publication/class/subject and own submission RLS');
 let writes=0;
 const port={currentUser:async()=>uid,readOwnProfile:async id=>{const r=await client.from('users').select('data,version').eq('id',id).maybeSingle();if(r.error)throw r.error;return r.data},patch:async(id,version,ops)=>{writes++;const r=await client.rpc('doc_patch',{p_table:'users',p_id:id,p_parent:null,p_set:{},p_ops:ops,p_replace:false,p_expected_version:version,p_require_exists:true});return !r.error&&r.data.length===1?'ok':r.error?.code==='PT409'?'conflict':'error'}};
 await c.saveOwnLessonCompletion(port,uid,lesson);await c.saveOwnLessonCompletion(port,uid,lesson);assert.equal(writes,1);
 res=await client.from('users').select('data').eq('id',uid).maybeSingle();assert.equal(res.error,null);assert.deepEqual(res.data.data.completedLessons,['legacy-math']);assert.deepEqual(res.data.data.subjectsStudied,['Mathematics']);for(const field of ['xp','coins','role','subscription','proExpiresAt'])assert.equal(res.data.data[field],p[field]);assert.equal(await port.readOwnProfile(other),null);
 console.log('PASS candidate row-locked completion RPC stores idempotent arrays only, no reward/permission/plan changes or foreign profile access');
}
check().catch(e=>{console.error(e);process.exitCode=1});
