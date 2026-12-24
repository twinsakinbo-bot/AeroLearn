// Run by study-local-stack.sh. Only a local ephemeral PostgREST test origin.
const assert=require('node:assert/strict');
const {PostgrestClient}=require('@supabase/postgrest-js');
const local=process.env.STUDY_LOCAL_REST;
if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(local||''))throw new Error('Local test only');
const uid='00000000-0000-4000-8000-000000000001',other='00000000-0000-4000-8000-000000000002';
const client=new PostgrestClient(local,{headers:{Authorization:'Bearer '+process.env.STUDY_LOCAL_JWT}});
async function check(){
 let response=await client.from('quiz_results').select('id,data,created_at').eq('data->>userId',uid).order('created_at',{ascending:false}).limit(500);
 assert.equal(response.error,null);assert.equal(response.data.length,1);assert.equal(response.data[0].data.userId,uid);
 response=await client.from('quiz_results').select('id,data').eq('data->>userId',other);
 assert.equal(response.error,null);assert.deepEqual(response.data,[]);
 response=await client.from('notes').select('id,data').contains('data',{isPublished:true}).in('data->>classLevel',['JAMB']).in('data->>subject',['Mathematics']).order('created_at',{ascending:false}).limit(300);
 assert.equal(response.error,null);assert.deepEqual(response.data.map(r=>r.id),['published-note']);
 response=await client.from('users').select('data,version').eq('id',uid).maybeSingle();
 assert.equal(response.error,null);assert(response.data);const base=response.data;
 const timetable=[{subject:'Mathematics',day:'Monday',time:'3:00 PM',duration:25/60}];
 const change={data:{...base.data,timetable},version:Number(base.version)+1};
 response=await client.from('users').update(change).eq('id',uid).eq('version',base.version).select('id').maybeSingle();
 assert.equal(response.error,null);assert.equal(response.data.id,uid);
 response=await client.from('users').update(change).eq('id',uid).eq('version',base.version).select('id').maybeSingle();
 assert.equal(response.error,null);assert.equal(response.data,null);
 response=await client.from('users').select('data,version').eq('id',uid).maybeSingle();
 assert.equal(response.error,null);assert.deepEqual(response.data.data.timetable,timetable);assert.equal(response.data.data.role,base.data.role);assert.equal(response.data.data.subscription,base.data.subscription);
 response=await client.from('users').select('data,version').eq('id',other).maybeSingle();
 assert.equal(response.error,null);assert.equal(response.data,null);
 response=await client.from('users').update(change).eq('id',other).eq('version',base.version).select('id').maybeSingle();
 assert.equal(response.error,null);assert.equal(response.data,null);
 console.log('PASS: real local PostgREST JSON filters, scoped notes/result RLS, guarded timetable CAS and stale/cross-user denial.');
}
check().catch(e=>{console.error(e);process.exitCode=1});
