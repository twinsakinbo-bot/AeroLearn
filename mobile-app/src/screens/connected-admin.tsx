import React,{useCallback,useEffect,useState} from 'react';
import {ActivityIndicator,Linking,Pressable,StyleSheet,Text,View} from 'react-native';
import {Body,Button,C,Field,Grid,Heading,Icon,Label,Page,Pill,Row,ScreenProps,ScreenSpec} from '../ui';
import {getBackend,apiRequest,useBackend} from '../backend/client';
import {AdminReadDenied,afterAdminGate,automationSummary,cleanLabel,countLabel,knownCount} from '../backend/admin-read';

const styles=StyleSheet.create({
 panel:{padding:12,gap:9,borderRadius:15,borderWidth:1,borderColor:'#E1E6ED',backgroundColor:'#FFFFFF'},
 metric:{flex:1,minWidth:0,gap:4,paddingHorizontal:12,paddingVertical:11,borderRadius:13,borderWidth:1,borderColor:'#E1E6ED',backgroundColor:'#FFFFFF'},
 value:{fontSize:25,lineHeight:29,fontWeight:'800',letterSpacing:-.65},
 row:{borderBottomWidth:StyleSheet.hairlineWidth,borderBottomColor:'#DBE2EC'},
 note:{padding:11,gap:5,backgroundColor:'#F7F9FD',borderRadius:12,borderWidth:1,borderColor:'#E5E9F1'},
 inline:{flexDirection:'row',flexWrap:'wrap',gap:7},
 tab:{paddingHorizontal:12,minHeight:44,alignItems:'center',justifyContent:'center',borderRadius:11,backgroundColor:'#FFFFFF',borderColor:'#E1E6ED',borderWidth:1},
 tabOn:{borderColor:C.blue,backgroundColor:C.blue},
 detail:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:10},
});
type Status='loading'|'ready'|'denied'|'signed-out'|'unconfigured'|'error';
type ReadResult<T>={status:Status,value?:T,retry:()=>void};
function useAdminRead<T>(read:()=>Promise<T>):ReadResult<T>{
 const {configured,session,loading}=useBackend();
 const [attempt,setAttempt]=useState(0);
 // Bind the result to the exact authenticated session and operation. On a role
 // change, logout or switching users, previous data is not rendered even before
 // effect teardown. Each entry/retry re-verifies using auth.uid() on the server.
 const [result,setResult]=useState<{uid:string;token:string;read:()=>Promise<T>;attempt:number;status:Status;value?:T}|null>(null);
 const uid=session?.user.id??'',token=session?.access_token??'';
 useEffect(()=>{
  if(!configured||!uid||!token||loading)return;
  let current=true;
  const bound={uid,token,read,attempt};
  void afterAdminGate(()=>getBackend().rpc('is_admin'),async()=>{
   if(!current)throw new Error('Request no longer active.');
   return read();
  }).then(value=>{
   if(current)setResult({...bound,status:'ready',value});
  }).catch(error=>{
   if(current)setResult({...bound,status:error instanceof AdminReadDenied?'denied':'error'});
  });
  return ()=>{current=false;};
 },[configured,uid,token,loading,attempt,read]);
 const retry=()=>setAttempt(n=>n+1);
 if(!configured)return{status:'unconfigured',retry};
 if(loading)return{status:'loading',retry};
 if(!uid||!token)return{status:'signed-out',retry};
 if(!result||result.uid!==uid||result.token!==token||result.read!==read||result.attempt!==attempt)return{status:'loading',retry};
 return{status:result.status,value:result.value,retry};
}
function Panel({children}:{children:React.ReactNode}){return <View style={styles.panel}>{children}</View>}
function Note({children}:{children:React.ReactNode}){return <View style={styles.note}><Label color={C.blueDeep}>READ-ONLY STAFF ACCESS</Label><Body size={12}>{children}</Body></View>}
function Metric({label,value,color=C.blue}:{label:string,value:string,color?:string}){return <View style={styles.metric}><Body size={11}>{label}</Body><Text style={[styles.value,{color}]}>{value}</Text></View>}
function Detail({label,value}:{label:string,value:string}){return <View style={styles.detail}><Body size={13} style={{flex:1}}>{label}</Body><Body size={13} color={C.ink} style={{flex:1,textAlign:'right'}}>{value}</Body></View>}
function StaffRow(props:React.ComponentProps<typeof Row>){return <View style={styles.row}><Row {...props}/></View>}
function Filter({options,active,set}:{options:string[],active:string,set:(x:string)=>void}){return <View style={styles.inline}>{options.map(x=><Pressable key={x} accessibilityRole="button" accessibilityState={{selected:x===active}} style={[styles.tab,x===active&&styles.tabOn]} onPress={()=>set(x)}><Body color={x===active?C.white:C.ink} size={13}>{x}</Body></Pressable>)}</View>}
function Guard<T>({result,children}:{result:ReadResult<T>,children:(data:T)=>React.ReactNode}){
 if(result.status==='ready')return <>{children(result.value as T)}<Button label="Refresh" variant="secondary" onPress={result.retry}/></>;
 if(result.status==='loading')return <Panel><ActivityIndicator color={C.blue}/><Body>Verifying staff access and loading data…</Body></Panel>;
 const message=result.status==='denied'?'An authorised AeroLearn staff account is required.':result.status==='signed-out'?'Sign in with a staff account to continue.':result.status==='unconfigured'?'The backend is not configured for this build.':'Staff access or the data read could not be verified.';
 return <Panel><Icon name="shield" color={C.blue}/><Body>{message}</Body>{result.status==='error'&&<Button label="Retry" variant="secondary" onPress={result.retry}/>}</Panel>;
}
function unwrap<T>(data:T,error:unknown):T{if(error)throw new Error('Admin read failed.');return data;}
function rowsOnly<T>(data:unknown,error:unknown):T[]{
 if(error||!Array.isArray(data)||data.some(row=>!row||typeof row!=='object'||typeof row.id!=='string'))throw new Error('Admin list response was invalid.');
 return data as T[];
}
const readAutomation=async()=>automationSummary(await apiRequest<unknown>('/api/admin/automation',{method:'GET',headers:{'Cache-Control':'no-store'}}));
async function readHome(){
 // Exact count of the explicit student role, no row data.
 const [summary,{count,error}]=await Promise.all([readAutomation(),getBackend().from('users').select('id',{head:true,count:'exact'}).eq('data->>role','student')]);
 return{...summary,students:knownCount(unwrap(count,error))};
}
const work=[
 ['admin-students','Students','Student-role accounts','user'],
 ['admin-subscriptions','Payments','Receipt queue and plan metadata','shield'],
 ['admin-curriculum','Curriculum & lessons','Lesson metadata and publication status','book'],
 ['admin-questions','Question bank','Question metadata and provenance','check'],
 ['admin-aloc','ALOC sync','Server configuration and schedule','download'],
 ['admin-automation','Automation','Job configuration and counts','settings'],
 ['admin-reports','Student reports','Saved quiz records and reports','chart'],
];
// The fixed routes mirror the live staff workspace. No credentials, IDs or
// session tokens are sent to the website. Its own staff authentication applies.
const webTools=[
 ['AI lesson generator','/admin/lesson-generator'],
 ['Lesson editor','/admin/lesson-editor'],
 ['Import lessons','/admin/lesson-importer'],
 ['Import questions','/admin/question-importer'],
 ['Licence codes','/admin/licences'],
] as const;
function Home({go,back}:ScreenProps){
 const result=useAdminRead(readHome);
 const [linkError,setLinkError]=useState(false);
 const openWeb=async(path:typeof webTools[number][1])=>{
  setLinkError(false);
  try{await Linking.openURL('https://www.aerolearn.name.ng'+path);}
  catch{setLinkError(true);}
 };
 return <Page title="Admin workspace" eyebrow="STAFF WORKSPACE" back={back}><Guard result={result}>{data=><>
 <Heading size="md">Operations overview</Heading><Body>Review platform activity and content. Changes are handled in the web workspace.</Body>
 <Grid><Metric label="Student-role accounts" value={countLabel(data.students)}/><Metric label="Receipts to review" value={countLabel(data.pendingReceipts)} color={C.orange}/></Grid>
 <Heading size="md">Workspace</Heading>{work.map(([id,title,hint,icon])=><StaffRow key={id} title={title} subtitle={hint} icon={icon} onPress={()=>go(id)}/>)}
 <Heading size="md">Website staff tools</Heading>
 <Body size={12}>Open in your browser. Sign in to make changes using the authorised staff website.</Body>
 <Panel>{webTools.map(([title,path])=><StaffRow key={path} title={title} right="Website ↗" onPress={()=>void openWeb(path)}/>)}{linkError&&<Body color={C.orange}>Could not open the website. Try again.</Body>}</Panel>
 <Note>Counts are from the backend. This mobile workspace does not approve payments, edit records or run jobs.</Note>
 </>}</Guard></Page>;
}
const STUDENT_SELECT='id,displayName:data->>displayName,classLevel:data->>classLevel,learningMode:data->>learningMode,subscription:data->>subscription';
type StudentRow={id:string,displayName?:unknown,classLevel?:unknown,learningMode?:unknown,subscription?:unknown};
const studentTitle=(row:StudentRow)=>cleanLabel(row.displayName)||'Student';
const studentTrack=(row:StudentRow)=>[cleanLabel(row.classLevel),cleanLabel(row.learningMode)].filter(Boolean).join(' · ')||'Track not set';
const planMarker=(row:StudentRow)=>cleanLabel(row.subscription)||'Not set';
async function readStudents(page:number){
 // Bounded RLS-protected projection. No email, bank, receipt or full JSON.
 const start=page*25;
 const {data,error}=await getBackend().from('users').select(STUDENT_SELECT).eq('data->>role','student').order('created_at',{ascending:false}).order('id',{ascending:false}).range(start,start+24);
 return rowsOnly<StudentRow>(data,error);
}
function Students({go,back}:ScreenProps){
 const [page,setPage]=useState(0),[query,setQuery]=useState('');
 const read=useCallback(()=>readStudents(page),[page]);const result=useAdminRead(read);
 return <Page title="Students" subtitle="Browse student-role accounts, 25 at a time." eyebrow="STAFF WORKSPACE" back={back}><Guard result={result}>{rows=><>
 <Field label="Search this page" value={query} onChangeText={setQuery} placeholder="Student name"/>
 <Label>PAGE {page+1}</Label>
 {rows.filter(row=>studentTitle(row).toLowerCase().includes(query.toLowerCase())).map(row=><StaffRow key={row.id} title={studentTitle(row)} subtitle={studentTrack(row)} icon="user" right={<Pill label={planMarker(row)} tone="neutral"/>} onPress={()=>go('admin-student',{studentId:row.id})}/>)}
 {!rows.length?<Panel><Body>No student-role records on this page.</Body></Panel>:!rows.some(row=>studentTitle(row).toLowerCase().includes(query.toLowerCase()))?<Panel><Body>No matching names on this page.</Body></Panel>:null}
 <Grid><View style={{flex:1}}><Button label="Previous" variant="secondary" disabled={page===0} onPress={()=>setPage(p=>p-1)}/></View><View style={{flex:1}}><Button label="Next page" variant="secondary" disabled={rows.length<25} onPress={()=>setPage(p=>p+1)}/></View></Grid>
 <Note>Only display names, class, learning mode and stored plan labels are read. Plan labels are not proof of active paid entitlement.</Note></>}</Guard></Page>;
}
function Student({params,back}:ScreenProps){
 const id=typeof params?.studentId==='string'?params.studentId:'';
 const read=useCallback(async()=>{
  if(!id||id.length>100)return null;
  const {data,error}=await getBackend().from('users').select(STUDENT_SELECT).eq('data->>role','student').eq('id',id).maybeSingle();
  return unwrap(data,error) as unknown as StudentRow|null;
 },[id]);
 const result=useAdminRead(read);
 return <Page title="Learner profile" eyebrow="STAFF WORKSPACE" back={back}><Guard result={result}>{row=>row?<Panel><Heading size="md">{studentTitle(row)}</Heading><Detail label="Class and track" value={studentTrack(row)}/><Detail label="Stored plan" value={planMarker(row)}/><Note>Payment status and private information are not displayed.</Note></Panel>:<Body>Select a student from the directory.</Body>}</Guard></Page>;
}
type ReceiptRow={id:string,planId?:unknown,planName?:unknown,status?:unknown};
const RECEIPT_SELECT='id,planId:data->>planId,planName:data->>planName,status:data->>status';
async function readReceipts(){
 const {data,error,count}=await getBackend().from('verification_requests').select(RECEIPT_SELECT,{count:'exact'}).eq('data->>status','pending').order('created_at',{ascending:false}).limit(25);
 return{rows:rowsOnly<ReceiptRow>(data,error),count:knownCount(count)};
}
const receiptTitle=(row:ReceiptRow)=>cleanLabel(row.planName)||cleanLabel(row.planId)||'Plan not identified';
function Subscriptions({go,back}:ScreenProps){
 const result=useAdminRead(readReceipts);
 return <Page title="Payments" subtitle="Read-only pending receipt metadata." eyebrow="STAFF WORKSPACE" back={back}><Guard result={result}>{data=><>
 <Metric label="Pending receipts" value={countLabel(data.count)} color={C.orange}/>
 <Heading size="md">Recent pending requests (25 max)</Heading>
 {data.rows.map((row,index)=><StaffRow key={row.id} title={receiptTitle(row)} subtitle={'Pending request '+String(index+1)} icon="coin" right={<Pill label="Pending" tone="orange"/>} onPress={()=>go('admin-receipt',{receiptId:row.id})}/>)}
 {!data.rows.length&&<Body>No pending receipt records.</Body>}
 <Note>No receipt files, student details or payment approval actions are available in mobile.</Note></>}</Guard></Page>;
}
function Receipt({params,back}:ScreenProps){
 const id=typeof params?.receiptId==='string'?params.receiptId:'';
 const read=useCallback(async()=>{
  if(!id||id.length>100)return null;
  const {data,error}=await getBackend().from('verification_requests').select(RECEIPT_SELECT).eq('id',id).maybeSingle();
  return unwrap(data,error) as unknown as ReceiptRow|null;
 },[id]);const result=useAdminRead(read);
 return <Page title="Receipt review" eyebrow="STAFF WORKSPACE" back={back}><Guard result={result}>{row=>row?<><Panel><Heading size="sm">{receiptTitle(row)}</Heading><Detail label="Status" value={cleanLabel(row.status)||'Unknown'}/></Panel><Note>Protected receipt viewing and approval are not wired. Review in the authorised web workspace.</Note></>:<Body>Select a pending request from Payments.</Body>}</Guard></Page>;
}
async function readReportCounts(){
 const entries=await Promise.all(['open','resolved','dismissed'].map(status=>getBackend().from('reports').select('id',{count:'exact',head:true}).eq('data->>status',status)));
 const [open,resolved,dismissed]=entries.map(({count,error})=>knownCount(unwrap(count,error)));
 return{open,resolved,dismissed};
}
type LessonRow={id:string,topicTitle?:unknown,subject?:unknown,classLevel?:unknown,term?:unknown,isPublished?:unknown};
const LESSON_SELECT='id,topicTitle:data->>topicTitle,subject:data->>subject,classLevel:data->>classLevel,term:data->>term,isPublished:data->>isPublished';
const lessonName=(row:LessonRow)=>cleanLabel(row.topicTitle)||'Untitled lesson';
const lessonStatus=(row:LessonRow)=>row.isPublished==='true'||row.isPublished===true?'Published':row.isPublished==='false'||row.isPublished===false?'Unpublished':'Status not marked';
async function readLessons(page:number){
 const {data,error}=await getBackend().from('lessons').select(LESSON_SELECT).order('updated_at',{ascending:false}).order('id',{ascending:false}).range(page*25,page*25+24);
 return rowsOnly<LessonRow>(data,error);
}
function LessonList({go,back}:ScreenProps){
 const [query,setQuery]=useState(''),[page,setPage]=useState(0);
 const read=useCallback(()=>readLessons(page),[page]);const result=useAdminRead(read);
 return <Page title="Curriculum & lessons" subtitle="Browse saved lesson metadata, 25 at a time." eyebrow="STAFF WORKSPACE" back={back}><Guard result={result}>{rows=><>
 <Field label="Filter this page" placeholder="Subject or topic" value={query} onChangeText={setQuery}/>
 <Label>PAGE {page+1}</Label>
 {rows.filter(row=>[lessonName(row),cleanLabel(row.subject)].join(' ').toLowerCase().includes(query.toLowerCase())).map(row=><StaffRow key={row.id} title={lessonName(row)} subtitle={[cleanLabel(row.subject),cleanLabel(row.classLevel),cleanLabel(row.term)].filter(Boolean).join(' · ')} icon="book" right={<Pill label={lessonStatus(row)} tone={lessonStatus(row)==='Published'?'green':'neutral'}/>} onPress={()=>go('admin-lesson-edit',{lessonId:row.id})}/>)}
 {!rows.length?<Body>No lesson records on this page.</Body>:!rows.some(row=>[lessonName(row),cleanLabel(row.subject)].join(' ').toLowerCase().includes(query.toLowerCase()))?<Body>No matches on this page.</Body>:null}
 <Grid><View style={{flex:1}}><Button label="Previous" variant="secondary" disabled={page===0} onPress={()=>setPage(p=>p-1)}/></View><View style={{flex:1}}><Button label="Next page" variant="secondary" disabled={rows.length<25} onPress={()=>setPage(p=>p+1)}/></View></Grid>
 <Note>Metadata only. Lesson authoring, generation, publishing and importing are disabled in this mobile build.</Note>
 </>}</Guard></Page>;
}
function LessonView({params,back}:ScreenProps){
 const id=typeof params?.lessonId==='string'?params.lessonId:'';
 const read=useCallback(async()=>{
  if(!id||id.length>180)return null;
  const {data,error}=await getBackend().from('lessons').select(LESSON_SELECT).eq('id',id).maybeSingle();
  return unwrap(data,error) as unknown as LessonRow|null;
 },[id]);const result=useAdminRead(read);
 return <Page title="Lesson details" eyebrow="STAFF WORKSPACE" back={back}><Guard result={result}>{row=>row?<Panel><Heading size="md">{lessonName(row)}</Heading><Detail label="Subject" value={cleanLabel(row.subject)||'Not set'}/><Detail label="Class" value={cleanLabel(row.classLevel)||'Not set'}/><Detail label="Term" value={cleanLabel(row.term)||'Not set'}/><Detail label="Status" value={lessonStatus(row)}/><Note>Editing and publishing remain disabled.</Note></Panel>:<Body>Select a lesson from the curriculum directory.</Body>}</Guard></Page>;
}
type QuestionRow={id:string,exam?:unknown,subject?:unknown,topic?:unknown,year?:unknown,source?:unknown,reviewStatus?:unknown};
function Questions({back}:ScreenProps){
 const [page,setPage]=useState(0);
 const read=useCallback(async()=>{
  const {data,error,count}=await getBackend().from('practice_questions').select('id,exam:data->>exam,subject:data->>subject,topic:data->>topic,year:data->>year,source:data->>source,reviewStatus:data->>aiReviewStatus',{count:'exact'}).order('created_at',{ascending:false}).order('id',{ascending:false}).range(page*25,page*25+24);
  return {rows:rowsOnly<QuestionRow>(data,error),count:knownCount(count)};
 },[page]);const result=useAdminRead(read);
 return <Page title="Question bank" subtitle="Question metadata and source recorded by the backend." eyebrow="STAFF WORKSPACE" back={back}><Guard result={result}>{data=><>
 <Metric label="Stored records" value={countLabel(data.count)}/>
 <Label>PAGE {page+1}</Label>{data.rows.map(row=><Panel key={row.id}><Heading size="sm">{cleanLabel(row.subject)||'Subject not marked'}{cleanLabel(row.topic)?' · '+cleanLabel(row.topic):''}</Heading><Detail label="Board/year" value={[cleanLabel(row.exam),cleanLabel(row.year)].filter(Boolean).join(' · ')||'Not marked'}/><Detail label="Source" value={cleanLabel(row.source)||'Not recorded'}/><Pill label={cleanLabel(row.reviewStatus)||'Review status not marked'} tone="neutral"/></Panel>)}
 {!data.rows.length&&<Body>No question records on this page.</Body>}
 <Grid><View style={{flex:1}}><Button label="Previous" variant="secondary" disabled={!page} onPress={()=>setPage(p=>p-1)}/></View><View style={{flex:1}}><Button label="Next page" variant="secondary" disabled={data.rows.length<25} onPress={()=>setPage(p=>p+1)}/></View></Grid>
 <Note>Source labels are stored metadata, not proof of licensing or a verified complete exam bank. Question text, answers, editing and import are not exposed by this workspace.</Note>
 </>}</Guard></Page>;
}
function Aloc({back}:ScreenProps){
 const result=useAdminRead(readAutomation);
 return <Page title="ALOC sync" eyebrow="STAFF WORKSPACE" back={back}><Guard result={result}>{data=><>
 <Panel><Label color={C.blueDeep}>SERVER SETUP</Label><Heading size="md">{data.alocConfig}</Heading><Detail label="Scheduled job entry" value={data.alocScheduled===null?'Not checked':data.alocScheduled?'Present':'Not present'}/></Panel>
 <Note>Configuration does not confirm provider access, permitted exam inventory or current synchronization. No provider or sync calls are made from mobile.</Note></>}</Guard></Page>;
}
function Automation({back}:ScreenProps){
 const result=useAdminRead(readAutomation);
 return <Page title="Automation" subtitle="Current server configuration and review counts." eyebrow="STAFF WORKSPACE" back={back}><Guard result={result}>{data=><>
 <Grid><Metric label="Published pipeline drafts" value={countLabel(data.published)}/><Metric label="Awaiting review" value={countLabel(data.awaitingReview)} color={C.orange}/></Grid>
 <Metric label="Needs revision" value={countLabel(data.needsRevision)}/>
 <Panel><Detail label="Lesson automation" value={data.lessonConfig}/><Detail label="Question automation" value={data.alocConfig}/><Detail label="Status email job" value={data.emailConfig}/><Detail label="Last email day" value={data.lastEmailDay??'Not reported'}/></Panel>
 <Note>No job is started by this screen. Rich job payloads and diagnostics are not retained or shown.</Note></>}</Guard></Page>;
}
function Reports({back}:ScreenProps){
 const [days,setDays]=useState('7 days');
 const read=useCallback(async()=>{
  const since=new Date(Date.now()-(days==='30 days'?30:7)*86400000).toISOString();
  const [quiz,counts]=await Promise.all([getBackend().from('quiz_results').select('id',{head:true,count:'exact'}).gte('created_at',since),readReportCounts()]);
  return {quizzes:knownCount(unwrap(quiz.count,quiz.error)),...counts};
 },[days]);const result=useAdminRead(read);
 return <Page title="Student reports" subtitle="Saved quiz records and current report totals." eyebrow="STAFF WORKSPACE" back={back}>
 <Guard result={result}>{data=><>
 <Grid><Metric label={'Quiz records created in '+days} value={countLabel(data.quizzes)}/><Metric label="Open reports" value={countLabel(data.open)} color={C.orange}/></Grid>
 <Panel><Detail label="Resolved reports" value={countLabel(data.resolved)}/><Detail label="Dismissed reports" value={countLabel(data.dismissed)}/></Panel>
 <Note>Uses record creation dates for quiz counts and explicit report statuses. No personal data exports or fictional activity graphs.</Note></>}</Guard>
 <Filter options={['7 days','30 days']} active={days} set={setDays}/>
 </Page>;
}
export const connectedAdminScreens:ScreenSpec[]=[
 {id:'admin-home',title:'Admin workspace',component:Home},
 {id:'admin-students',title:'Students',component:Students},
 {id:'admin-student',title:'Learner profile',component:Student},
 {id:'admin-subscriptions',title:'Payments',component:Subscriptions},
 {id:'admin-receipt',title:'Receipt review',component:Receipt},
 {id:'admin-curriculum',title:'Curriculum & lessons',component:LessonList},
 {id:'admin-lesson-edit',title:'Lesson details',component:LessonView},
 {id:'admin-questions',title:'Question bank',component:Questions},
 {id:'admin-aloc',title:'ALOC sync',component:Aloc},
 {id:'admin-automation',title:'Automation',component:Automation},
 {id:'admin-reports',title:'Student reports',component:Reports},
];
