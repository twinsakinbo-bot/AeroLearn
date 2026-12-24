import React,{useEffect,useState,useRef} from 'react';
import {View,Text,Pressable,StyleSheet,TextInput,ActivityIndicator,Linking,Alert} from 'react-native';
import {Page,Body,Heading,Label,Glass,Button,Row,Pill,Icon,C,Field,subjectIcon,type ScreenProps,type ScreenSpec} from '../ui';
import {getBackend,apiRequest,useBackend} from '../backend/client';
import {tracks,subjectsForTrack,savedSubjects,savedBoards,classOf,strings,canReadLesson,normalizeLesson,sortLessons,saveOwnLessonCompletion,type Data,type LessonRecord} from '../backend/learning-contract';

const st=StyleSheet.create({
 surface:{borderWidth:1,borderColor:'#E4ECF8',backgroundColor:'#FFFFFFEE',borderRadius:18,padding:14,gap:10},
 homeGlass:{borderColor:'#FFFFFF',backgroundColor:'#F6FAFFE5',borderRadius:22,padding:16,gap:10},
 homeAccent:{backgroundColor:'#E8F0FFDF',borderColor:'#FFFFFF'},
 accent:{backgroundColor:C.softBlue,borderColor:'#D5E2FC'},
 line:{flexDirection:'row',gap:9,alignItems:'center'},
 symbol:{width:40,height:40,borderRadius:13,backgroundColor:C.softBlue,alignItems:'center',justifyContent:'center'},
 flex:{flex:1,minWidth:0,gap:4},
 grid:{flexDirection:'row',flexWrap:'wrap',gap:9},
 cell:{width:'48%',flexGrow:1,minHeight:70,borderWidth:1,borderColor:C.line,backgroundColor:C.white,borderRadius:14,padding:12,gap:6},
 choice:{borderWidth:1,borderColor:C.line,borderRadius:13,backgroundColor:C.white,padding:11,minHeight:45,flexDirection:'row',alignItems:'center',gap:10},
 letter:{width:29,height:29,borderRadius:10,backgroundColor:C.softBlue,justifyContent:'center',alignItems:'center'},
 note:{minHeight:100,textAlignVertical:'top',padding:13,borderWidth:1,borderColor:C.line,borderRadius:15,backgroundColor:C.white,color:C.ink,fontSize:15},
});
const nonNegative=(raw:unknown):number|null=>typeof raw==='number'&&Number.isFinite(raw)&&raw>=0?raw:null;
const LESSON_TUTOR_ENABLED=process.env.EXPO_PUBLIC_ENABLE_LESSON_TUTOR==='1';
function openWebsite(path:'/app/messages'|'/app/essay-grader'){
 void Linking.openURL('https://aerolearn.name.ng'+path).catch(()=>Alert.alert('Could not open AeroLearn','Open aerolearn.name.ng in your browser.'));
}
const trimmed=(raw:unknown)=>typeof raw==='string'?raw.trim():'';
function Notice({title,body,action,onPress}:{title:string;body:string;action?:string;onPress?:()=>void}){
 return <View style={st.surface}><Heading size="sm">{title}</Heading><Body size={13}>{body}</Body>{action&&<Button label={action} variant="secondary" onPress={onPress}/>}</View>;
}
function Wait({label='Loading your study space…'}:{label?:string}){return <View style={[st.surface,st.line]}><ActivityIndicator color={C.blue}/><Body>{label}</Body></View>;}
function Card({title,subtitle,icon,onPress}:{title:string;subtitle:string;icon:string;onPress:()=>void}){
 return <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onPress} style={({pressed})=>[{width:'48%',flexGrow:1},pressed&&{opacity:.72}]}><Glass enhanced style={[st.homeGlass,{minHeight:112,justifyContent:'space-between'}]}><View style={st.line}><Icon name={icon} size={20} color={C.blueDeep}/><Heading size="sm">{title}</Heading></View><Body size={12}>{subtitle}</Body></Glass></Pressable>;
}
function NoProfile(p:ScreenProps){const {loading,profile}=useBackend();return <Page title="Your study space" back={p.back}>{loading?<Wait/>:<Notice title="Finish your setup" body={profile?'Choose your subjects and class or exam before opening lessons.':'Sign in and load your saved profile first.'} action="Continue" onPress={()=>p.go(profile?'onboard-track':'login')}/>}</Page>}
type Async<T>={key:string;loading:boolean;value:T|null;error:boolean};
function useData<T>(key:string,loader:()=>Promise<T>){const [state,setState]=useState<Async<T>>({key:'',loading:false,value:null,error:false});const [attempt,setAttempt]=useState(0);
 useEffect(()=>{if(!key)return;let active=true;setState({key,loading:true,value:null,error:false});loader().then(value=>{if(active)setState({key,loading:false,value,error:false})}).catch(()=>{if(active)setState({key,loading:false,value:null,error:true})});return()=>{active=false};},[key,attempt]);
 return {loading:!!key&&(state.key!==key||state.loading),value:state.key===key?state.value:null,error:state.key===key&&state.error,retry:()=>setAttempt(n=>n+1)};
}
async function fetchLessons(profile:Data,subject:string,track:string){
 if(!canReadLesson(profile,subject,track))return {list:[] as LessonRecord[],more:false};
 // Exact stored subject/track filter is sent to PostgREST; do not download other subjects.
 const {data,error}=await getBackend().from('lessons').select('id,data').contains('data',{subject,classLevel:track}).or('data->>isPublished.eq.true,data->>isPublished.is.null').or('data->>status.eq.published,data->>status.is.null').order('id').range(0,200);
 if(error)throw error;
 const rows=Array.isArray(data)?data:[];
 return {list:rows.slice(0,200).map(row=>normalizeLesson(row,profile)).filter((x):x is LessonRecord=>!!x).sort(sortLessons),more:rows.length>200};
}
async function fetchLesson(profile:Data,id:string){
 if(!/^[a-zA-Z0-9_-]{1,128}$/.test(id))return null;
 // Fetch only rows from the selected student's saved tracks and subjects; validate again on receipt.
 const allowedTracks=tracks(profile),db=getBackend();
 for(const track of allowedTracks){
  const allowedSubjects=subjectsForTrack(profile,track);if(!allowedSubjects.length)continue;
  const {data,error}=await db.from('lessons').select('id,data').eq('id',id).eq('data->>classLevel',track).in('data->>subject',allowedSubjects).or('data->>isPublished.eq.true,data->>isPublished.is.null').or('data->>status.eq.published,data->>status.is.null').maybeSingle();
  if(error)throw error;
  const lesson=normalizeLesson(data,profile);if(lesson)return lesson;
 }
 return null;
}
function useLesson(id:unknown){
 const {profile,session}=useBackend();const uid=session?.user.id;
 const lessonId=typeof id==='string'?id:'';
 const key=uid&&profile?.onboardingCompleted===true&&lessonId?JSON.stringify([uid,lessonId,tracks(profile),savedSubjects(profile),profile.subjectsByBoard]):'';
 return useData(key,()=>fetchLesson(profile!,lessonId));
}
function Home(p:ScreenProps){
 const {profile,loading}=useBackend();if(loading||!profile||profile.onboardingCompleted!==true)return <NoProfile {...p}/>;
 const subjects=savedSubjects(profile),availableTracks=tracks(profile),boards=savedBoards(profile);
 const name=trimmed(profile.fullName)||trimmed(profile.displayName)||trimmed(profile.name);
 const streak=nonNegative(profile.streak),completed=Array.isArray(profile.completedLessons)?strings(profile.completedLessons).length:null,xp=nonNegative(profile.xp);
 const primary=availableTracks[0]||'Study space';
 const mockEligible=profile.learningMode==='exam'?boards.some(b=>['JAMB','WAEC','NECO'].includes(b)):profile.learningMode==='school'&&classOf(profile)==='SS 3'&&boards.some(b=>b==='WAEC'||b==='NECO');
 return <Page eyebrow={primary.toUpperCase()} title={name?'Hi, '+name.split(/\s+/)[0]+'!':'Welcome to AeroLearn!'} subtitle="Ready for your next study session?">
  <Glass enhanced style={[st.homeGlass,{paddingVertical:12,flexDirection:'row',alignItems:'center',gap:10}]}>{[{label:'Streak',value:streak===null?'—':streak+' days',icon:'flame',color:C.orange},{label:'Lessons',value:completed===null?'—':String(completed),icon:'book',color:C.blue},{label:'XP',value:xp===null?'—':String(xp),icon:'star',color:C.green}].map(x=><View key={x.label} style={st.flex}><View style={st.line}><Icon name={x.icon} color={x.color} size={16}/><Body size={11}>{x.label}</Body></View><Heading size="md">{x.value}</Heading></View>)}</Glass>
  <Glass enhanced luminous tone="blue" style={[st.homeGlass,st.homeAccent]}><View style={st.line}><View style={st.symbol}><Icon name="book" color={C.blueDeep}/></View><View style={st.flex}><Label color={C.blueDeep}>YOUR LEARNING PATH</Label><Heading size="md">Continue learning</Heading><Body size={12}>{subjects.length?subjects.length+' saved '+(subjects.length===1?'subject':'subjects'):'Choose your subjects first.'}</Body></View></View><Button label={subjects.length?'Open lessons':'Choose subjects'} icon="arrow" onPress={()=>p.go(subjects.length?'learn':'onboard-track')}/></Glass>
  <Heading size="md">Keep learning</Heading><View style={st.grid}><Card title="Practice" subtitle="Revise your subjects" icon="target" onPress={()=>p.go('practice')}/>{mockEligible&&<Card title="Mock exams" subtitle="Check your eligibility and subjects" icon="clock" onPress={()=>p.go('mock-home')}/>}<Card title="Timetable" subtitle="Plan your study sessions" icon="calendar" onPress={()=>p.go('timetable')}/><Card title="Progress" subtitle="See your saved activity" icon="chart" onPress={()=>p.go('progress')}/></View>
 </Page>;
}
function TracksControl({choices,value,onChange}:{choices:string[];value:string;onChange:(x:string)=>void}){
 return choices.length>1?<View style={st.grid}>{choices.map(t=><Pressable key={t} accessibilityRole="button" accessibilityLabel={'Study track '+t} accessibilityState={{selected:t===value}} onPress={()=>onChange(t)} style={[st.choice,t===value&&{borderColor:C.blue,backgroundColor:C.softBlue}]}><Body color={t===value?C.blueDeep:C.ink}>{t}</Body></Pressable>)}</View>:value?<Pill label={value} tone="blue"/>:null;
}
function SubjectList(p:ScreenProps){
 const {profile,loading}=useBackend();const allowed=tracks(profile);const [selection,setSelection]=useState(typeof p.params?.classLevel==='string'?p.params.classLevel:'');const [search,setSearch]=useState('');
 const track=allowed.includes(selection)?selection:allowed[0]||'';
 const subjects=subjectsForTrack(profile,track).filter(s=>s.toLowerCase().includes(search.trim().toLowerCase()));
 if(loading||!profile||profile.onboardingCompleted!==true)return <NoProfile {...p}/>;
 return <Page title="Your subjects" eyebrow={track||'LEARN'} subtitle="Subjects from your saved study setup." back={p.back}><TracksControl choices={allowed} value={track} onChange={setSelection}/><Field label="Find a subject" placeholder="Search your subjects…" value={search} onChangeText={setSearch}/><Label>{subjects.length} {subjects.length===1?'SUBJECT':'SUBJECTS'}</Label>{subjects.map(s=><Row key={s} title={s} icon={subjectIcon(s)} onPress={()=>p.go('subject',{subject:s,classLevel:track})}/>)}{!subjects.length&&<Notice title="No subjects to show" body="Choose subjects in your study setup, or change the search."/>}</Page>;
}
function Learn(p:ScreenProps){
 const {profile,loading,session}=useBackend();const allowed=tracks(profile);const [choice,setChoice]=useState('');const track=allowed.includes(choice)?choice:allowed[0]||'';const own=subjectsForTrack(profile,track);const [chosen,setChosen]=useState('');const subject=own.includes(chosen)?chosen:own[0]||'';
 const key=session?.user.id&&subject&&track?JSON.stringify([session.user.id,subject,track,own]):'';
 const content=useData(key,()=>fetchLessons(profile!,subject,track));
 if(loading||!profile||profile.onboardingCompleted!==true)return <NoProfile {...p}/>;
 const rows=content.value?.list||[],done=new Set(strings(profile.completedLessons));const next=rows.find(x=>!done.has(x.id))||rows[0];
 return <Page title="Learn" eyebrow={track||'YOUR SUBJECTS'} subtitle="Choose a subject and follow its learning path.">
  <TracksControl choices={allowed} value={track} onChange={setChoice}/><Heading size="md">Your subjects</Heading><View style={st.grid}>{own.map(s=><Pressable key={s} accessibilityRole="button" accessibilityLabel={'Select '+s} accessibilityState={{selected:subject===s}} onPress={()=>setChosen(s)} style={[st.cell,subject===s&&{borderColor:C.blue,backgroundColor:C.softBlue}]}><Icon name={subjectIcon(s)} color={C.blueDeep}/><Heading size="sm">{s}</Heading></Pressable>)}</View>
  {!subject?<Notice title="No subjects chosen" body="Set your curriculum and subjects before opening a lesson." action="Study setup" onPress={()=>p.go('onboard-track')}/>:content.loading?<Wait label="Loading your lessons…"/>:content.error?<Notice title="Lessons could not load" body="Check your internet connection and try again." action="Try again" onPress={content.retry}/>:next?<View style={[st.surface,st.accent]}><Label color={C.blueDeep}>{subject.toUpperCase()}</Label><Heading size="md">{next.topicTitle}</Heading><Body>{next.term} · {track}</Body><Button label={done.has(next.id)?'Review lesson':'Open lesson'} icon="arrow" onPress={()=>p.go('lesson',{lessonId:next.id})}/></View>:<Notice title="No published lessons yet" body="There are no lessons available for this subject and study track right now."/>}
  {subject&&<><Heading size="md">Topic path</Heading>{rows.slice(0,3).map(item=><Row key={item.id} title={item.topicTitle} subtitle={item.term} icon={done.has(item.id)?'check':'book'} onPress={()=>p.go('topic',{lessonId:item.id})}/>)}<Button label={'See all '+subject+' topics'} variant="ghost" onPress={()=>p.go('subject',{subject,classLevel:track})}/></>}
  <Heading size="md">Get unstuck</Heading><Row title="AI tutor" subtitle={LESSON_TUTOR_ENABLED?'Ask a question from a published lesson':'Continue on AeroLearn web'} icon="spark" onPress={()=>LESSON_TUTOR_ENABLED?p.go('tutor',next?{lessonId:next.id}:{}):openWebsite('/app/messages')}/><Row title="Essay coach" subtitle="Pro · AeroLearn web" icon="book" onPress={()=>openWebsite('/app/essay-grader')}/>
 </Page>;
}
function Subject(p:ScreenProps){
 const {profile,session}=useBackend();const subject=trimmed(p.params?.subject),track=trimmed(p.params?.classLevel)||tracks(profile).find(t=>canReadLesson(profile,subject,t))||'';
 const valid=canReadLesson(profile,subject,track);const key=valid&&session?.user.id?JSON.stringify([session.user.id,subject,track,subjectsForTrack(profile,track)]):'';
 const state=useData(key,()=>fetchLessons(profile!,subject,track));const done=new Set(strings(profile?.completedLessons)),rows=state.value?.list||[];
 return <Page title={valid?subject:'Subject unavailable'} eyebrow={valid?track:'LEARN'} back={p.back} subtitle={valid?'Topics from your study track.':undefined}>{!valid?<Notice title="Outside your study setup" body="Only your saved subjects and selected class or exam syllabus are available." action="Your subjects" onPress={()=>p.go('subjects')}/>:state.loading?<Wait label="Loading your lessons…"/>:state.error?<Notice title="Could not load lessons" body="Please try again." action="Retry" onPress={state.retry}/>:!rows.length?<Notice title="No published lessons yet" body="When lessons are available they will appear here."/>:<><Label>{rows.length} LESSONS{state.value?.more?' · FIRST 200':''}</Label>{rows.map(l=><Row key={l.id} title={l.topicTitle} subtitle={l.term} icon={done.has(l.id)?'check':'book'} onPress={()=>p.go('topic',{lessonId:l.id})}/>)}</>}</Page>;
}
function LessonState({loading,error,retry,back,go}:{loading:boolean;error:boolean;retry:()=>void;back:()=>void;go:ScreenProps['go']}){
 return <Page title="Lesson" back={back}>{loading?<Wait label="Loading the lesson…"/>:error?<Notice title="Could not load lesson" body="Try again after checking your connection." action="Retry" onPress={retry}/>:<Notice title="Lesson unavailable" body="This lesson may be unpublished or outside your selected subjects and syllabus." action="Open my lessons" onPress={()=>go('learn')}/>}</Page>;
}
function Topic(p:ScreenProps){
 const item=useLesson(p.params?.lessonId);if(!item.value)return <LessonState {...item} go={p.go} back={p.back}/>;
 const lesson=item.value;
 return <Page title={lesson.topicTitle} eyebrow={lesson.subject.toUpperCase()} subtitle={lesson.classLevel+' · '+lesson.term} back={p.back}><View style={[st.surface,st.accent]}><Label color={C.blueDeep}>YOUR NEXT TOPIC</Label><Heading size="sm">{lesson.topicTitle}</Heading><Body size={13}>Lesson notes{lesson.examples.length?' · Worked examples':''}{lesson.homework.length?' · Quick check':''}</Body><Button label="Start lesson" icon="arrow" onPress={()=>p.go('lesson',{lessonId:lesson.id})}/></View><Row title="AI tutor" subtitle={LESSON_TUTOR_ENABLED?'Ask about this lesson':'Continue on AeroLearn web'} icon="spark" onPress={()=>LESSON_TUTOR_ENABLED?p.go('tutor',{lessonId:lesson.id}):openWebsite('/app/messages')}/></Page>;
}
function Formatted({text}:{text:string}){
 // Native text rendering only. Strip purely presentational markdown delimiters;
 // never interpret arbitrary HTML, links, scripts or inline remote media.
 return <View style={{gap:12}}>{text.split(/\n\s*\n/g).map((str,i)=>{const heading=/^#{1,4}\s+/.test(str);const plain=str.replace(/^#{1,4}\s+/gm,'').replace(/\*\*([^*]+)\*\*/g,'$1');return heading?<Heading size="md" key={i}>{plain}</Heading>:<Body key={i} size={15} color={C.ink}>{plain}</Body>})}</View>;
}
async function markLessonComplete(uid:string,l:LessonRecord){
 const db=getBackend();
 await saveOwnLessonCompletion({
  currentUser:async()=>{const r=await db.auth.getSession();return r.error?null:r.data.session?.user.id||null;},
  readOwnProfile:async(id)=>{const {data,error}=await db.from('users').select('data,version').eq('id',id).maybeSingle();if(error)throw Error('Unable to load progress.');return data;},
  patch:async(id,version,ops)=>{const {data,error}=await db.rpc('doc_patch',{p_table:'users',p_id:id,p_parent:null,p_set:{},p_ops:ops,p_replace:false,p_expected_version:version,p_require_exists:true});if(!error&&Array.isArray(data)&&data.length===1)return 'ok';return error?.code==='PT409'||error?.code==='40001'?'conflict':'error';}
 },uid,l);
}
function Lesson(p:ScreenProps){
 const {profile,session,refreshProfile}=useBackend();const item=useLesson(p.params?.lessonId);
 const [saved,setSaved]=useState('');const [busy,setBusy]=useState(false);const [error,setError]=useState(false);const saving=useRef(false);
 if(!item.value)return <LessonState {...item} back={p.back} go={p.go}/>;
 const l=item.value,uid=session?.user.id,complete=saved===l.id||strings(profile?.completedLessons).includes(l.id);
 // Existing web doc_patch performs its final UPDATE by id rather than a
 // row-locked version check. Enable writes only after a separately verified
 // backend concurrency fix; the read-only mobile default cannot lose updates.
 const writable=process.env.EXPO_PUBLIC_ENABLE_LESSON_COMPLETION==='1';
 const save=async()=>{if(!writable||!uid||complete||saving.current)return;saving.current=true;setBusy(true);setError(false);try{await markLessonComplete(uid,l);setSaved(l.id);await refreshProfile();}catch{setError(true);}finally{saving.current=false;setBusy(false);}};
 return <Page title={l.topicTitle} eyebrow={l.subject.toUpperCase()} subtitle={l.classLevel+' · '+l.term} back={p.back}><Pill label={complete?'Completed':'Lesson notes'} tone={complete?'green':'blue'}/><View style={st.surface}><Formatted text={l.content}/></View>
 {l.examples.map((e,i)=><View key={i} style={[st.surface,st.accent]}><Label color={C.blueDeep}>WORKED EXAMPLE {i+1}</Label>{e.title&&<Heading size="sm">{e.title}</Heading>}<Formatted text={e.content}/></View>)}
 {l.homework.length>0&&<Row title="Quick check" subtitle={l.homework.length+' questions from this lesson'} icon="target" onPress={()=>p.go('lesson-check',{lessonId:l.id})}/>}
 <Row title="Ask AI tutor" subtitle={LESSON_TUTOR_ENABLED?'Get help with this lesson':'Continue on AeroLearn web'} icon="spark" onPress={()=>LESSON_TUTOR_ENABLED?p.go('tutor',{lessonId:l.id}):openWebsite('/app/messages')}/>{error&&<Notice title="Progress was not confirmed" body="You can retry safely."/>}{!writable&&!complete&&<Body size={12}>Saving lesson completion is not enabled in this app build.</Body>}<Button label={complete?'Lesson completed':busy?'Saving…':'Mark lesson complete'} disabled={complete||busy||!uid||!writable} onPress={save} icon="check"/></Page>;
}
function LessonCheck(p:ScreenProps){
 const state=useLesson(p.params?.lessonId);const [i,setIndex]=useState(0),[answers,setAnswers]=useState<Record<number,string>>({}),[marked,setMarked]=useState<Record<number,boolean>>({});
 if(!state.value)return <LessonState {...state} back={p.back} go={p.go}/>;
 const l=state.value,q=l.homework[i];if(!q)return <Page title="Quick check" back={p.back}><Notice title="No valid check questions" body="Check questions are not available for this lesson." action="Return to lesson" onPress={()=>p.go('lesson',{lessonId:l.id})}/></Page>;
 const answer=answers[i],checked=marked[i],correct=answer===q.correctAnswer;
 return <Page title="Quick check" eyebrow={l.topicTitle} subtitle={'Question '+(i+1)+' of '+l.homework.length} back={p.back}><Heading size="md">{q.question}</Heading>{Object.entries(q.options).map(([letter,value])=><Pressable key={letter} disabled={checked} accessibilityRole="button" accessibilityLabel={letter+'. '+value} accessibilityState={{selected:answer===letter,disabled:checked}} onPress={()=>setAnswers(x=>({...x,[i]:letter}))} style={[st.choice,answer===letter&&{borderColor:C.blue,backgroundColor:C.softBlue},checked&&letter===q.correctAnswer&&{borderColor:C.green,backgroundColor:C.softGreen}]}><View style={st.letter}><Body color={C.blueDeep}>{letter}</Body></View><Body style={{flex:1}} color={C.ink}>{value}</Body></Pressable>)}{checked&&<View style={[st.surface,{backgroundColor:correct?C.softGreen:C.softOrange}]}><Heading size="sm">{correct?'Correct!':'Not quite.'}</Heading><Body>{q.explanation||'Correct answer: '+q.correctAnswer+'. '+q.options[q.correctAnswer]}</Body></View>}{!checked?<Button label="Check answer" disabled={!answer} onPress={()=>setMarked(x=>({...x,[i]:true}))}/>:<Button label={i+1<l.homework.length?'Next question':'Back to lesson'} icon="arrow" onPress={()=>i+1<l.homework.length?setIndex(i+1):p.go('lesson',{lessonId:l.id})}/>}<Body size={12}>This is a study check, not a scored mock or saved assessment.</Body></Page>;
}
function Tutor(p:ScreenProps){
 const {session}=useBackend();const state=useLesson(p.params?.lessonId);const [question,setQuestion]=useState('');const [reply,setReply]=useState('');const [busy,setBusy]=useState(false);const [error,setError]=useState('');const inFlight=useRef(false);
 const l=state.value;
 const enabled=LESSON_TUTOR_ENABLED;
 if(!enabled)return <Page title="AI tutor" back={p.back}><Notice title="Continue on the web" body="Use your AeroLearn account in the browser." action="Open AeroLearn web" onPress={()=>openWebsite('/app/messages')}/></Page>;
 if(!l)return <Page title="AI tutor" back={p.back}>{state.loading?<Wait/>:<Notice title="Open a lesson first" body="The tutor responds to questions about the published lesson you are reading." action="Choose a lesson" onPress={()=>p.go('learn')}/>}</Page>;
 const send=async()=>{if(!enabled||!session?.user.id||inFlight.current||!question.trim())return;inFlight.current=true;setBusy(true);setError('');setReply('');try{const payload=await apiRequest<{reply?:string}>('/api/ai-chat',{method:'POST',body:JSON.stringify({lessonId:l.id,userMessage:question.trim().slice(0,2000),topicTitle:l.topicTitle,subject:l.subject,content:l.content.slice(0,3000)})});if(!payload.reply?.trim())throw Error('No reply');setReply(payload.reply.slice(0,12000));}catch{setError('The lesson tutor is temporarily unavailable. Please try again later.');}finally{inFlight.current=false;setBusy(false);}};
 return <Page title="AI tutor" eyebrow={l.subject.toUpperCase()} subtitle={l.topicTitle} back={p.back}><View style={[st.surface,st.accent]}><Heading size="sm">What are you stuck on?</Heading><Body>Ask about this lesson. AI answers can make mistakes; always check the lesson notes.</Body></View><Label color={C.ink}>Your question</Label><TextInput accessibilityLabel="Your question" value={question} onChangeText={setQuestion} multiline maxLength={2000} placeholder="Type your question…" style={st.note}/><Body size={12}>Do not include personal information, names, contact details or private school records. Your question and lesson context will be sent to the AI service when you tap Ask.</Body><Button label={busy?'Thinking…':'Ask tutor'} disabled={!session?.user.id||busy||!question.trim()} icon="spark" onPress={send}/>{error&&<Notice title="Tutor unavailable" body={error}/>} {!!reply&&<View style={st.surface}><Label color={C.blueDeep}>AI TUTOR</Label><Formatted text={reply}/></View>}</Page>;
}
export const connectedLearnScreens:ScreenSpec[]=[
 {id:'home',title:'Home',component:Home},{id:'learn',title:'Learn',component:Learn},{id:'subjects',title:'Your subjects',component:SubjectList},{id:'subject',title:'Subject',component:Subject},{id:'topic',title:'Topic',component:Topic},{id:'lesson',title:'Lesson',component:Lesson},{id:'lesson-check',title:'Quick check',component:LessonCheck},{id:'tutor',title:'AI tutor',component:Tutor},
];
