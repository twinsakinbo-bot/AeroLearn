import React,{useEffect,useRef,useState} from 'react';
import {Linking,Pressable,StyleSheet,Text,View} from 'react-native';
import {C,Page,Heading,Body,Label,Button,Row,Pill,Icon,Field,Progress,subjectIcon,type ScreenProps,type ScreenSpec} from '../ui';
import {getBackend,apiRequest,useBackend} from '../backend/client';
import {type DocRow,type RecordData,type Slot,days,shortDays,nonnegative,textValue,subjectsOf,subjectAllowed,chartByWeek,weekStartWat,focusRows,readTimetable,slotKey,time24,timeForWeb,parseMinutes,applySlot,timestampMs,isRecord} from '../backend/study-data';

const sx=StyleSheet.create({
 group:{gap:10},surface:{borderRadius:16,backgroundColor:C.white,borderColor:C.line,borderWidth:1,padding:13,gap:9},
 accent:{borderRadius:16,backgroundColor:'#F0F4FD',borderColor:C.line,borderWidth:1,padding:13,gap:9},
 list:{borderTopWidth:1,borderBottomWidth:1,borderColor:C.line,gap:0},flatRow:{paddingVertical:6,minHeight:60,justifyContent:'center'},divider:{height:1,backgroundColor:C.line},
 row:{flexDirection:'row',alignItems:'center',gap:10},wrap:{flexDirection:'row',flexWrap:'wrap',gap:8},spread:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8},flex:{flex:1,minWidth:0},
 label:{color:'#475674',fontSize:12,fontWeight:'700'},chip:{minHeight:44,paddingHorizontal:12,borderRadius:15,justifyContent:'center',alignItems:'center',borderWidth:1},
 metric:{flex:1,minWidth:0,gap:3,paddingVertical:3},big:{fontSize:25,lineHeight:32,fontWeight:'800',color:C.ink},
 day:{minWidth:33,flex:1,minHeight:49,borderRadius:12,alignItems:'center',justifyContent:'center',gap:3},
 chart:{flexDirection:'row',minHeight:120,alignItems:'flex-end',gap:5},barWrap:{flex:1,alignItems:'center',gap:6},barTrack:{height:88,width:'70%',minWidth:15,maxWidth:26,borderRadius:6,overflow:'hidden',justifyContent:'flex-end',backgroundColor:'#E6ECFD'},
 circle:{width:40,height:40,borderRadius:15,alignItems:'center',justifyContent:'center',backgroundColor:'#E8EEFF'}
});
const officialSite='https://aerolearn.name.ng';
function Select({label,chosen,onPress}:{label:string;chosen:boolean;onPress:()=>void}){
 return <Pressable accessibilityRole="button" accessibilityState={{selected:chosen}} onPress={onPress} style={[sx.chip,{backgroundColor:chosen?C.blue:C.white,borderColor:chosen?C.blue:C.line}]}><Text style={[sx.label,{color:chosen?C.white:C.ink}]}>{label}</Text></Pressable>;
}
function Surface({children,accent=false}:{children:React.ReactNode;accent?:boolean}){return <View style={accent?sx.accent:sx.surface}>{children}</View>;}
function FlatRows({children}:{children:React.ReactNode}){const rows=React.Children.toArray(children);return <View style={sx.list}>{rows.map((child,i)=><React.Fragment key={i}>{i>0&&<View style={sx.divider}/>}<View style={sx.flatRow}>{child}</View></React.Fragment>)}</View>;}
function Status({children}:{children:React.ReactNode}){return <View style={[sx.row,{alignItems:'flex-start',gap:7,paddingTop:4}]}><Icon name="shield" color={C.muted} size={15}/><Body style={{flex:1}} size={12}>{children}</Body></View>;}
function WebAction({path,label}:{path:string;label:string}){const [error,setError]=useState(false);return <><Button label={label} variant="secondary" onPress={()=>{setError(false);Linking.openURL(officialSite+path).catch(()=>setError(true));}} icon="arrow"/>{error&&<Body color={C.red}>Could not open the AeroLearn website.</Body>}</>;}
type Resource<T>={key:string;status:'loading'|'ready'|'error';value?:T};
function useResource<T>(key:string,enabled:boolean,load:()=>Promise<T>){
 const ref=useRef(load);ref.current=load;const [seq,setSeq]=useState(0);const [state,setState]=useState<Resource<T>>({key:'',status:'loading'});
 useEffect(()=>{if(!enabled)return;let active=true;setState({key,status:'loading'});void ref.current().then(value=>{if(active)setState({key,status:'ready',value});}).catch(()=>{if(active)setState({key,status:'error'});});return()=>{active=false;};},[key,enabled,seq]);
 return {status:enabled&&state.key===key?state.status:'loading',value:enabled&&state.key===key&&state.status==='ready'?state.value:undefined,retry:()=>setSeq(v=>v+1)};
}
function ReadStatus({status,retry}:{status:string;retry:()=>void}){return status==='error'?<Surface><Heading size="sm">Couldn't load this information.</Heading><Body>Check your connection and try again.</Body><Button label="Try again" variant="secondary" onPress={retry}/></Surface>:<Surface><Body>Loading your saved information…</Body></Surface>;}
function uidOf(session:{user?:{id?:string}}|null|undefined){return session?.user?.id??'';}
async function ownResults(uid:string){const {data,error}=await getBackend().from('quiz_results').select('id,data,created_at').eq('data->>userId',uid).order('created_at',{ascending:false}).limit(500);if(error||!Array.isArray(data))throw Error();return (data as DocRow[]).filter(r=>isRecord(r.data)&&r.data.userId===uid);}
function StudyProgress({go,back}:ScreenProps){
 const {session,profile}=useBackend();const uid=uidOf(session);const [window,setWindow]=useState(0);const result=useResource(uid,!!uid&&!!profile,()=>ownResults(uid));
 const values=result.value?chartByWeek(result.value,uid,weekStartWat(Date.now(),window)):null;
 const lessons=Array.isArray(profile?.completedLessons)?profile.completedLessons.length:0;
 const total=nonnegative(profile?.totalQuestionsAnswered),correct=Math.min(total,nonnegative(profile?.totalQuestionsCorrect));
 return <Page title="Your progress" subtitle="A little better, every week." eyebrow="Learning analytics" back={back}>
  <View style={sx.wrap}><Select label="This week" chosen={!window} onPress={()=>setWindow(0)}/><Select label="Last week" chosen={!!window} onPress={()=>setWindow(1)}/></View>
  <Label>WEEKLY SNAPSHOT · SAVED QUIZZES</Label>
  {values?<><View style={sx.row}>{[[values.attempted,'Questions'],[values.accuracy===null?'—':values.accuracy+'%','Accuracy'],[values.quizzes,'Quizzes']].map(([n,l])=><View style={sx.metric} key={String(l)}><Text style={sx.big}>{n}</Text><Body size={11}>{l}</Body></View>)}</View>
    <Surface><Heading size="sm">Practice activity</Heading><Body size={12}>Saved quiz questions answered per day · WAT</Body><View style={sx.chart} accessibilityRole="image" accessibilityLabel={shortDays.map((d,i)=>d+' '+values.vals[i]+' questions').join(', ')}>{values.vals.map((n,i)=><View style={sx.barWrap} key={i}><Text style={sx.label}>{n}</Text><View style={sx.barTrack}><View style={{height:n*88/Math.max(1,...values.vals),backgroundColor:n===Math.max(...values.vals)?C.blue:'#AFC4FA',borderRadius:6}}/></View><Text style={sx.label}>{shortDays[i].slice(0,1)}</Text></View>)}</View>
    {!values.quizzes&&<Body size={12}>No saved quiz results in this week yet.</Body>}</Surface>
    {result.value!.length===500&&<Status>Weekly snapshot is based on the most recent 500 saved results.</Status>}</>:<ReadStatus status={result.status} retry={result.retry}/>}
  {profile&&<Surface accent><Label>ALL-TIME ACCOUNT TOTALS</Label><View style={sx.row}>{[[total,'Questions'],[total?Math.round(correct/total*100)+'%':'—','Accuracy'],[lessons,'Lessons']].map(([n,l])=><View style={sx.metric} key={String(l)}><Text style={sx.big}>{n}</Text><Body size={11}>{l}</Body></View>)}</View></Surface>}
  <FlatRows><Row title="Focus areas" subtitle="Your saved quiz performance by subject" icon="target" onPress={()=>go('weak-topics')}/></FlatRows>
 </Page>;
}
function WeakTopics({go,back}:ScreenProps){
 const {session,profile}=useBackend();const uid=uidOf(session),subjects=subjectsOf(profile);const [filter,setFilter]=useState('All');const result=useResource(uid,!!uid&&!!profile,()=>ownResults(uid));
 const rows=result.value?focusRows(result.value,uid,subjects):null;
 return <Page title="Focus areas" subtitle="Build confidence where you need it most." eyebrow="Study insights" back={back}>
  <View style={sx.wrap}>{['All',...subjects].map(f=><Select key={f} label={f} chosen={filter===f} onPress={()=>setFilter(f)}/>)}</View>
  {!rows?<ReadStatus status={result.status} retry={result.retry}/>:!rows.length?<Surface><Body>Choose subjects before viewing your study insights.</Body></Surface>:<FlatRows>{rows.filter(r=>filter==='All'||r.subject===filter).map(r=><View style={{gap:8,paddingVertical:8}} key={r.subject}>
   <View style={sx.row}><View style={sx.circle}><Icon name={subjectIcon(r.subject)} size={21}/></View><View style={sx.flex}><Heading size="sm">{r.subject}</Heading><Body size={12}>{r.attempted?r.correct+' of '+r.attempted+' correct':'No saved answers'}</Body></View><Pill tone={r.attempted<5?'neutral':r.accuracy<40?'orange':r.accuracy>=70?'green':'blue'} label={r.status}/></View>
   {r.attempted>=5&&<Progress value={r.accuracy/100} color={r.accuracy<40?C.orange:C.blue}/>}
   <Button label="Try a short practice" variant="secondary" icon="target" onPress={()=>go('practice',{subject:r.subject})}/>
  </View>)}</FlatRows>}
  <Status>These are subject-level insights from saved quizzes, not inferred topic weaknesses. At least five questions are required for an assessment.{result.value?.length===500?' Based on the most recent 500 results.':''}</Status>
 </Page>;
}
type ProfileSnapshot={data:RecordData;version:number};
async function snapshot(uid:string):Promise<ProfileSnapshot>{
 const {data,error}=await getBackend().from('users').select('data,version').eq('id',uid).maybeSingle();
 if(error||!data||!isRecord(data.data)||!Number.isSafeInteger(Number(data.version)))throw Error();
 return {data:data.data,version:Number(data.version)};
}
function Timetable({go,back,params}:ScreenProps){
 const {session,profile}=useBackend();const uid=uidOf(session);const [day,setDay]=useState(typeof params?.day==='number'&&params.day>=0&&params.day<7?params.day:(new Date(Date.now()+3600000).getUTCDay()+6)%7);
 const resource=useResource(uid,!!uid&&!!profile,()=>snapshot(uid));const available=resource.value?readTimetable(resource.value.data.timetable):undefined;
 const subjects=subjectsOf(resource.value?.data);
 const list=(available||[]).map((s,index)=>({s,index})).filter(({s})=>s.day===days[day]&&subjectAllowed(subjects,s.subject)).sort((a,b)=>parseMinutes(a.s.time)!-parseMinutes(b.s.time)!);
 return <Page title="Study timetable" subtitle="Make a little time for what matters." eyebrow="Your study plan" back={back} footer={<Button label="Add study session" icon="plus" disabled={!available||!subjects.length} onPress={()=>go('timetable-edit',{day})}/>}>
  <View style={sx.spread}><Heading size="sm">Weekly rota</Heading><Pill label="WAT" tone="neutral"/></View>
  <View style={[sx.row,{gap:4}]}>{shortDays.map((d,i)=><Pressable key={d} accessibilityRole="button" accessibilityLabel={days[i]} accessibilityState={{selected:day===i}} onPress={()=>setDay(i)} style={[sx.day,{backgroundColor:day===i?C.blue:C.white,borderWidth:1,borderColor:day===i?C.blue:C.line}]}><Text style={[sx.label,{color:day===i?C.white:C.muted}]}>{d}</Text></Pressable>)}</View>
  {available===undefined?<ReadStatus status={resource.status} retry={resource.retry}/>:available===null?<Surface><Body>Your saved timetable uses an unsupported format. Open the website to review it; no changes have been made.</Body><WebAction path="/app/timetable" label="Open study timetable"/></Surface>:<>
   <View style={sx.spread}><Heading size="sm">{days[day]}</Heading><Label>{list.length} scheduled</Label></View>
   {list.length?<FlatRows>{list.map(({s,index})=><Pressable accessibilityRole="button" accessibilityLabel={'Edit '+s.subject+' at '+time24(s.time)} key={index} onPress={()=>go('timetable-edit',{day,slotIndex:index,slotKey:slotKey(s)})} style={[sx.row,{paddingVertical:8}]}><View style={{width:61,gap:2}}><Heading size="sm">{time24(s.time)}</Heading><Body size={11}>{Math.round(s.duration*60)} min</Body></View><View style={{width:3,height:42,borderRadius:2,backgroundColor:C.blue}}/><View style={sx.flex}><Label>STUDY SESSION</Label><Heading size="sm">{s.subject}</Heading></View><Icon name="chevron" size={16} color={C.muted}/></Pressable>)}</FlatRows>:<Surface><Body>No study sessions on this day. Add one or give yourself a break.</Body></Surface>}
   {!subjects.length&&<Status>Choose subjects on your profile before adding sessions.</Status>}
  </>}
  <Row title="Calendar sync" subtitle="Optional read-only subscription" icon="calendar" onPress={()=>go('calendar-sync')}/>
  <Status>Sessions are saved on the same AeroLearn account as your web timetable. Times are West Africa Time.</Status>
 </Page>;
}
function TimetableEdit({go,back,params}:ScreenProps){
 const {session,profile}=useBackend();const uid=uidOf(session);const resource=useResource(uid,!!uid&&!!profile,()=>snapshot(uid));
 if(!resource.value)return <Page title="Study session" back={back}><ReadStatus status={resource.status} retry={resource.retry}/></Page>;
 const slots=readTimetable(resource.value.data.timetable);const index=typeof params?.slotIndex==='number'?params.slotIndex:null;
 if(slots===null||(index!==null&&(!slots[index]||slotKey(slots[index])!==params?.slotKey)))return <Page title="Study session" back={back}><Surface><Body>This timetable needs to be reloaded before editing.</Body><Button label="Reload timetable" onPress={()=>go('timetable')}/></Surface></Page>;
 return <EditSession key={uid+':'+resource.value.version} uid={uid} initial={resource.value} slots={slots} index={index} {...{go,back,params}}/>;
}
function EditSession({go,back,params,uid,initial,slots,index}:{go:ScreenProps['go'];back:ScreenProps['back'];params:ScreenProps['params'];uid:string;initial:ProfileSnapshot;slots:Slot[];index:number|null}){
 const {session,refreshProfile}=useBackend();const current=index===null?null:slots[index];const subjects=subjectsOf(initial.data);
 const [day,setDay]=useState(current?days.indexOf(current.day as typeof days[number]):typeof params?.day==='number'&&params.day>=0&&params.day<=6?params.day:0);
 const [sub,setSub]=useState(current?.subject||subjects[0]||'');const [time,setTime]=useState(current?time24(current.time):'16:30');
 const [duration,setDuration]=useState(current?Math.round(current.duration*60):25);const durations=[...new Set([15,20,25,40,60,duration])].filter(v=>v>=15&&v<=480).sort((a,b)=>a-b);
 const [error,setError]=useState(''),[busy,setBusy]=useState(false),[confirmRemove,setConfirmRemove]=useState(false);const lock=useRef(false);
 const save=async(remove=false)=>{
   if(lock.current||uidOf(session)!==uid)return;lock.current=true;setBusy(true);setError('');
   try{
    let next:Slot|null=null;if(!remove){const t=timeForWeb(time);if(!t||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time.trim()))throw Error('Choose a valid 24-hour time, such as 16:30.');next={subject:sub,day:days[day],time:t,duration:duration/60};}
    const {data:verified,error:verifyError}=await getBackend().auth.getUser();
    if(verifyError||verified.user?.id!==uid)throw Error('Your session changed. Sign in again before editing.');
    const versioned=await snapshot(uid);
    if(versioned.version!==initial.version)throw Error('Your profile changed. Reload your timetable to avoid overwriting it.');
    const latestSlots=readTimetable(versioned.data.timetable);
    if(!latestSlots||JSON.stringify(latestSlots)!==JSON.stringify(slots))throw Error('Your timetable changed. Reload before editing.');
    const timetable=applySlot(latestSlots,index,current?slotKey(current):null,next,subjectsOf(versioned.data));
    // PostgREST conditional UPDATE so concurrent updates cannot silently replace this
    // write's expected version. Only timetable is changed; all other fields are
    // copied verbatim from the user's current own row. No retry storm.
    const {data,error:updateError}=await getBackend().from('users').update({data:{...versioned.data,timetable},version:versioned.version+1}).eq('id',uid).eq('version',versioned.version).select('id').maybeSingle();
    if(updateError||!data)throw Error('Could not save safely. Reload your timetable and try again.');
    try{await refreshProfile();}catch{/* confirmed save, next screen reloads own row */}
    go('timetable',{day});
   }catch(e){const msg=e instanceof Error&&e.message?e.message:'Could not save the timetable.';setError(msg);}finally{lock.current=false;setBusy(false);}
 };
 return <Page title={current?'Edit study session':'New study session'} subtitle="Times are in West Africa Time." eyebrow="Timetable" back={back} footer={<Button label={busy?'Saving…':'Save session'} disabled={busy||!subjects.length||confirmRemove} icon="check" onPress={()=>void save()}/>}>
  <Label>DAY</Label><View style={sx.wrap}>{shortDays.map((d,i)=><Select key={d} label={d} chosen={i===day} onPress={()=>setDay(i)}/>)}</View>
  <View style={sx.divider}/><Label>SUBJECT</Label><View style={sx.wrap}>{subjects.map(s=><Select key={s} label={s} chosen={s===sub} onPress={()=>setSub(s)}/>)}</View>
  <Field label="Start time (WAT)" value={time} placeholder="16:30" onChangeText={setTime}/>
  <Label>DURATION</Label><View style={sx.wrap}>{durations.map(d=><Select key={d} label={d+' min'} chosen={d===duration} onPress={()=>setDuration(d)}/>)}</View>
  {error&&<Body color={C.red}>{error}</Body>}
  <Status>The shared web timetable stores subject, day, start time and duration. Topic titles are not stored in this schedule.</Status>
  {current&&(confirmRemove?<Surface><Heading size="sm">Remove this study session?</Heading><Body>This updates your AeroLearn timetable.</Body><Button label="Remove session" disabled={busy} onPress={()=>void save(true)}/><Button label="Keep session" disabled={busy} variant="ghost" onPress={()=>setConfirmRemove(false)}/></Surface>:<Button label="Remove session" disabled={busy} variant="ghost" onPress={()=>setConfirmRemove(true)}/>)}
 </Page>;
}
type CalendarStatus={available:boolean;active:boolean};
function CalendarSync({back}:ScreenProps){
 const {session}=useBackend();const uid=uidOf(session);
 const resource=useResource(uid,!!uid,async()=>{const info=await apiRequest<CalendarStatus>('/api/timetable-calendar');if(typeof info?.available!=='boolean'||typeof info.active!=='boolean')throw Error();return info;});
 const status=resource.value;
 return <Page title="Calendar sync" subtitle="Your study timetable, in your own calendar." eyebrow="Optional connection" back={back}>
  <Surface accent><View style={sx.row}><View style={sx.circle}><Icon name="calendar" size={24}/></View><View style={sx.flex}><Heading size="sm">Read-only subscription</Heading><Body size={12}>AeroLearn stays the source of truth.</Body></View></View></Surface>
  {status?<><View style={sx.spread}><Heading size="sm">Subscription status</Heading><Pill label={!status.available?'Unavailable':status.active?'Active':'Off'} tone={status.available&&status.active?'green':'neutral'}/></View><Body>{status.available?'Change your private subscription on the AeroLearn website.':'Calendar subscriptions are not enabled for your account right now.'}</Body></>:<ReadStatus status={resource.status} retry={resource.retry}/>}
  <Body size={13}>Your calendar provider chooses when it refreshes. AeroLearn does not read your personal calendar.</Body>
  {status?.available&&<WebAction path="/app/timetable" label="Manage calendar sync on website"/>}
 </Page>;
}
function Downloads({back}:ScreenProps){return <Page title="Downloads" subtitle="Keep your study materials close." back={back}><Surface><Heading size="sm">Offline materials</Heading><Body>Manage your downloads on the AeroLearn website.</Body><WebAction path="/app/downloads" label="Open downloads"/></Surface></Page>;}
type ChallengeItem={id:string;title:string;subject:string;description:string;completed?:{correct:number;total:number}};
async function challengeList(uid:string,subjects:string[]):Promise<ChallengeItem[]>{
 if(!subjects.length)return [];
 const [available,mine]=await Promise.all([
   getBackend().from('challenges').select('id,data').in('data->>subject',subjects).order('created_at',{ascending:false}).limit(50),
   getBackend().from('challenge_results').select('id,data').eq('data->>userId',uid).order('created_at',{ascending:false}).limit(200)
 ]);
 if(available.error||mine.error||!available.data||!mine.data)throw Error();
 const own=new Map<string,{correct:number;total:number}>();
 for(const r of mine.data as DocRow[]){if(isRecord(r.data)&&r.data.userId===uid&&typeof r.data.challengeId==='string'&&!own.has(r.data.challengeId)){const total=nonnegative(r.data.totalQuestions);own.set(r.data.challengeId,{correct:Math.min(total,nonnegative(r.data.score)),total});}}
 return (available.data as DocRow[]).flatMap(r=>{const d=r.data, end=timestampMs(d?.endDate);if(!isRecord(d)||!subjectAllowed(subjects,d.subject)||end===null||end<=Date.now()||!textValue(d.title))return [];return [{id:r.id,title:textValue(d.title),subject:textValue(d.subject),description:textValue(d.description),completed:own.get(r.id)}];});
}
function Challenges({go,back}:ScreenProps){
 const {session,profile}=useBackend();const uid=uidOf(session),subjects=subjectsOf(profile),key=uid+JSON.stringify(subjects);const resource=useResource(key,!!uid&&!!profile,()=>challengeList(uid,subjects));
 return <Page title="Study challenges" subtitle="Small goals make great habits." eyebrow="Motivation" back={back}>
  {resource.status!=='ready'?<ReadStatus status={resource.status} retry={resource.retry}/>:resource.value?.length?resource.value.map(c=><Surface key={c.id}><Label>{c.subject}</Label><Heading size="md">{c.title}</Heading><Body>{c.description}</Body>{c.completed?<Pill tone="green" label={'Completed · '+c.completed.correct+'/'+c.completed.total}/>:<WebAction path="/app/challenges" label="Open challenge on website"/>}</Surface>):<Surface><Body>No active challenges are available for your saved subjects.</Body></Surface>}
  <WebAction path="/app/challenges" label="All challenges and rewards"/>
  <Row title="Community" subtitle="Friends and rankings" icon="star" onPress={()=>go('community')}/>
 </Page>;
}
// Limit mobile reads to IDs already on the signed-in learner's friends list.
function friendIds(profile:RecordData|null,uid:string){
 if(!uid||!Array.isArray(profile?.friends))return [];
 return [...new Set(profile.friends.filter((id):id is string=>typeof id==='string'&&id!==uid&&/^[A-Za-z0-9_-]{1,128}$/.test(id)))].slice(0,50);
}
type FriendName={id:string;displayName:string};
async function loadFriends(ids:string[]):Promise<FriendName[]>{
 if(!ids.length)return [];
 const {data,error}=await getBackend().from('public_profiles').select('id,displayName:data->>displayName').in('id',ids).limit(ids.length);
 if(error||!Array.isArray(data))throw Error();
 return data.flatMap(row=>typeof row.id==='string'&&ids.includes(row.id)&&typeof row.displayName==='string'&&row.displayName.trim()?[{id:row.id,displayName:row.displayName.trim()}]:[]);
}
function Community({back,go}:ScreenProps){
 const {session,profile}=useBackend(),uid=uidOf(session),ids=friendIds(profile,uid);
 const friends=useResource(uid+':'+JSON.stringify(ids),!!uid&&!!profile,()=>loadFriends(ids));
 return <Page title="Community" subtitle="Learn together and celebrate progress." back={back}>
  <Surface accent><View style={sx.row}><View style={sx.circle}><Icon name="trophy" size={24}/></View><View style={sx.flex}><Label>YOUR XP</Label><Heading size="xl">{profile?nonnegative(profile.xp).toLocaleString('en-US'):'—'}</Heading></View></View></Surface>
  <Surface><Heading size="sm">Your friends</Heading>{friends.status!=='ready'?<ReadStatus status={friends.status} retry={friends.retry}/>:friends.value?.length?<FlatRows>{friends.value.map(person=><View style={sx.row} key={person.id}><View style={sx.circle}><Icon name="user" size={20}/></View><Body style={sx.flex}>{person.displayName}</Body></View>)}</FlatRows>:<Body>{ids.length?'Your saved friends are currently unavailable.':'No friends added yet.'}</Body>}<WebAction path="/app/community" label="Find or manage friends"/></Surface>
  <Surface><Heading size="sm">Leaderboard and messages</Heading><Body>See your school rankings and connect with friends.</Body><WebAction path="/app/community" label="Open community"/></Surface>
  <Button label="Continue practising" onPress={()=>go('practice')} variant="secondary" icon="target"/>
 </Page>;
}
export const connectedStudyScreens:ScreenSpec[]=[
 {id:'progress',title:'Progress',component:StudyProgress},
 {id:'weak-topics',title:'Focus areas',component:WeakTopics},
 {id:'timetable',title:'Study timetable',component:Timetable},
 {id:'timetable-edit',title:'Edit study session',component:TimetableEdit},
 {id:'calendar-sync',title:'Calendar sync',component:CalendarSync},
 {id:'downloads',title:'Downloads',component:Downloads},
 {id:'challenges',title:'Study challenges',component:Challenges},
 {id:'community',title:'Community',component:Community},
];
