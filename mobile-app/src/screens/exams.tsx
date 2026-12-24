import React, {useEffect, useState} from 'react';
import {Pressable, View, StyleSheet, Text} from 'react-native';
import {C, Page, Heading, Body, Label, Glass, Button, Pill, Icon, Row, Progress, Spacer, subjectIcon, type ScreenProps, type ScreenSpec} from '../ui';

type Entry = {subject:string; topic:string; prompt:string; options:string[]; correct:number; working:string};
const questions:Entry[] = [
  {subject:'Mathematics',topic:'Number bases',prompt:'What is 1011₂ in base ten?',options:['9','10','11','13'],correct:2,working:'Use the place values 8, 4, 2 and 1. Multiply each place by its digit: 8 + 0 + 2 + 1 = 11.'},
  {subject:'Mathematics',topic:'Linear equations',prompt:'If 3x + 5 = 20, what is x?',options:['4','5','6','8'],correct:1,working:'Subtract 5 from both sides to get 3x = 15. Then divide both sides by 3: x = 5.'},
  {subject:'Mathematics',topic:'Probability',prompt:'A bag has three blue pens and two black pens. What is the probability of drawing a blue pen?',options:['2/5','1/2','3/5','3/2'],correct:2,working:'There are 5 pens in total and 3 favourable outcomes. The probability is 3 ÷ 5 = 3/5.'},
];
type Availability = 'sample' | 'unavailable' | 'unknown';
type Board = 'JAMB' | 'WAEC' | 'NECO' | 'BECE';
const boardIcons:Record<Board,string>={JAMB:'target', WAEC:'document', NECO:'shield', BECE:'school'};
const boards:Board[] = ['JAMB','WAEC','NECO','BECE'];
const standardSubjects = ['Use of English','Mathematics','Physics','Chemistry'];
const letters = ['A','B','C','D'];
const specimen = 'Original practice · Not an official exam item';
const boardOf = (v:unknown):Board => boards.includes(v as Board) ? v as Board : 'JAMB';
function profile(p:ScreenProps['params'], board:Board='JAMB'){
  const raw = p?.exams ?? p?.boards;
  const grade = String(p?.grade ?? p?.classLevel ?? '').toUpperCase().replace(/\s/g,'');
  const track = String(p?.track ?? '').toUpperCase();
  const examBoards = (Array.isArray(raw) ? raw : typeof raw==='string' ? [raw] : []).map(v=>String(v).toUpperCase()).filter(v=>boards.includes(v as Board)) as Board[];
  const hasProfile = !!(grade || track || raw !== undefined);
  const allowed = !hasProfile ? ['JAMB'] as Board[]
    : grade==='JSS3' ? examBoards.filter(b=>b==='BECE')
    : grade==='SS3' ? examBoards.filter(b=>b==='WAEC'||b==='NECO')
    : !grade&&track!=='SCHOOL' ? examBoards.filter(b=>b!=='BECE')
    : [];
  const grouped = p?.subjectGroups ?? p?.chosen;
  const source = grouped ? grouped[board] ?? [] : p?.subjects;
  const saved = Array.isArray(source) ? [...new Set(source.filter((x):x is string=>typeof x==='string' && !!x.trim()))] : hasProfile ? [] : board==='JAMB'?standardSubjects:[];
  return {allowed,saved};
}
const timeLabel = (s:number)=> `${Math.floor(s/60).toString().padStart(2,'0')}:${(s%60).toString().padStart(2,'0')}`;
type Attempt = {index:number; answers:Record<number,number>; remaining:number};
let pausedAttempt:Attempt|undefined;
let completedAttempt:Record<number,number>|undefined;
const cleanAttempt=():Attempt=>({index:0,answers:{},remaining:180});
const merge=(p:ScreenProps['params'],v:Record<string,any>)=>({...p,...v});

function Option({index,label,selected,onPress,mark}:{index:number;label:string;selected:boolean;onPress?:()=>void;mark?:'correct'|'wrong'}){
  const accent=mark==='correct'?C.green:mark==='wrong'?C.red:C.blueDeep;
  const active = selected || !!mark;
  return <Pressable accessibilityRole="button" accessibilityLabel={`Option ${letters[index]}, ${label}`} accessibilityState={{selected,disabled:!onPress}} disabled={!onPress} onPress={onPress}
    style={[s.option,active&&{borderColor:accent,backgroundColor:mark==='correct'?C.softGreen:mark==='wrong'?C.softOrange:C.softBlue}]}>
    <View style={[s.optionLetter,active&&{backgroundColor:accent}]}><Text style={[s.letter,active&&{color:C.white}]}>{letters[index]}</Text></View>
    <View style={s.flex}><Body color={C.ink} size={16}>{label}</Body></View>
    {mark==='correct'?<Icon name="check" color={accent}/>:<View style={[s.radio,active&&{borderColor:accent,backgroundColor:accent}]}/>}
  </Pressable>;
}
function Tile({label,value,accent=C.blueDeep}:{label:string;value:string;accent?:string}){
  return <View style={s.tile}><Heading size="md" color={accent}>{value}</Heading><Body size={12}>{label}</Body></View>;
}
function Hint({children}:{children:React.ReactNode}){
  return <View style={s.hint}><Icon name="shield" size={17} color={C.blueDeep}/><View style={s.flex}><Body size={12}>{children}</Body></View></View>;
}
function Practice({go,params}:ScreenProps){
  const [topic,setTopic]=useState(0);
  return <Page eyebrow="TRAINING GROUND" title="Practise a skill" subtitle="A few questions go a long way.">
    <Glass tone="blue"><View style={s.cardTitle}><Pill label="QUICK SET" tone="blue"/><Icon name="math" color={C.blueDeep}/></View><Heading size="md">Maths warm-up</Heading><Body>Pick a topic and solve an original sample question at your own pace.</Body></Glass>
    <Label>CHOOSE A TOPIC</Label>
    {questions.map((q,i)=><Pressable key={q.topic} accessibilityRole="radio" accessibilityLabel={q.topic} accessibilityState={{selected:topic===i}} onPress={()=>setTopic(i)} style={[s.option,topic===i&&{borderColor:C.blue,backgroundColor:C.softBlue}]}><View style={s.subjectSymbol}><Icon name={subjectIcon(q.subject)} size={20} color={C.blueDeep}/></View><View style={s.flex}><Body size={15}>{q.topic}</Body><Body size={12}>Mathematics · 1 demo question</Body></View><View style={[s.radio,topic===i&&{backgroundColor:C.blue,borderColor:C.blue}]}/></Pressable>)}
    <Button label="Start practice" onPress={()=>go('practice-question',merge(params,{topic}))} icon="arrow"/>
    <Hint>{specimen}.</Hint>
  </Page>;
}
function PracticeQuestion({go,back,params}:ScreenProps){
  const topic=Number.isInteger(params?.topic)&&questions[params!.topic]?params!.topic as number:0;
  const q=questions[topic];
  const [choice,setChoice]=useState<number>();
  return <Page title="Quick practice" eyebrow="ORIGINAL SAMPLE • 1 OF 1" back={back} footer={<Button label="Check answer" disabled={choice===undefined} onPress={()=>go('practice-result',merge(params,{topic,choice}))} icon="check"/>}>
    <Progress value={100}/>
    <Glass tone="blue"><View style={s.cardTitle}><Pill label={q.topic} tone="blue"/><Icon name={subjectIcon(q.subject)} size={21} color={C.blueDeep}/></View><Spacer size={10}/><Heading size="md">{q.prompt}</Heading></Glass>
    <Label>SELECT ONE ANSWER</Label>
    {q.options.map((label,i)=><Option key={label} index={i} label={label} selected={choice===i} onPress={()=>setChoice(i)}/>)}
    <Hint>There is no timer in practice. Worked steps appear after you check your answer.</Hint>
  </Page>;
}
function PracticeResult({go,back,params}:ScreenProps){
  const q=questions[params?.topic]??questions[0];
  const choice=params?.choice??q.correct;
  const ok=choice===q.correct;
  return <Page title="Practice feedback" eyebrow="WORKED ANSWER" back={back} footer={<Button label="Practise another topic" onPress={()=>go('practice',params)} icon="arrow"/>}>
    <Glass tone="blue"><Pill label={ok?'CORRECT':'KEEP GOING'} tone={ok?'green':'orange'}/><Spacer size={10}/><Heading size="md">{ok?'Nicely done.':'Now you know.'}</Heading><Body>{q.topic} · {ok?'1 of 1 correct':'0 of 1 correct'} · Demo result</Body></Glass>
    <Heading size="sm">{q.prompt}</Heading>
    {q.options.map((label,i)=><Option key={label} index={i} label={label} selected={choice===i} mark={i===q.correct?'correct':i===choice?'wrong':undefined}/>)}
    <Glass><Label>STEP BY STEP</Label><Spacer size={6}/><Body>{q.working}</Body></Glass>
    <Hint>{specimen}.</Hint>
  </Page>;
}

function MockHome({go,params}:ScreenProps){
  const {allowed}=profile(params);
  const eligible=allowed.length>0;
  const available=eligible&&allowed.includes('JAMB');
  return <Page title="Mock exams" eyebrow="EXAM PREP" subtitle={eligible?'Rehearse the flow before exam day.':'This profile is not eligible for timed mocks.'}>
    <Glass tone="blue"><View style={s.cardTitle}><Pill label="FREE PLAN" tone="blue"/><Icon name="clock" color={C.blueDeep}/></View><Heading size="md">2 mocks each week</Heading><Body>The free-plan allowance follows the Nigeria-time week. Preview attempts never use it.</Body><Spacer size={10}/><Progress value={100}/><Spacer size={6}/><Body size={12}>Demo balance: 2 of 2 · WAT</Body></Glass>
    {eligible?<><Label>YOUR EXAM BOARDS</Label>{allowed.map(b=><Row key={b} title={b==='JAMB'?'JAMB · UTME':b} subtitle={b==='JAMB'?'2026-style format overview':'No verified paper in this preview'} icon={boardIcons[b]} right={<Pill label={b==='JAMB'?'Sample':'Not checked'} tone={b==='JAMB'?'green':'neutral'}/>} onPress={()=>go('mock-subjects',merge(params,{board:b}))}/>)}</>:<Hint>Class-track mocks require an eligible JSS3 or SS3 profile and a selected board. Exam-only learners see their selected boards.</Hint>}
    {available&&pausedAttempt?<Row title="Resume sample" subtitle="Answers are kept in this open preview only" icon="clock" onPress={()=>go('mock-session',merge(params,{resume:true}))}/>:null}
    {eligible?<><Button label="Mock history" variant="secondary" onPress={()=>go('mock-history',params)} icon="chart"/><Hint>Only the boards selected during onboarding are shown.</Hint></>:<Button label="Back to study" onPress={()=>go('home',params)} icon="home"/>}
  </Page>;
}
function statusFor(board:Board,subject:string):Availability{
  return board==='JAMB'&&standardSubjects.includes(subject)?'sample':subject==='Economics'?'unavailable':'unknown';
}
function MockSubjects({go,back,params}:ScreenProps){
  const {allowed}=profile(params);
  const board=boardOf(params?.board ?? allowed[0]);
  const {saved}=profile(params,board);
  const eligible=allowed.includes(board);
  const english=saved.find(x=>x.toLowerCase()==='use of english'||x.toLowerCase()==='english language');
  const initial=(board==='JAMB'&&english?[english,...saved.filter(v=>v!==english).slice(0,3)]:saved.slice(0,4));
  const [selected,setSelected]=useState<string[]>(initial);
  const allDemo=selected.every(x=>statusFor(board,x)==='sample');
  const valid=eligible&&board==='JAMB'&&!!english&&selected.includes(english)&&selected.length===4&&allDemo;
  function toggle(su:string){ if(su===english&&board==='JAMB')return;setSelected(v=>v.includes(su)?v.filter(x=>x!==su):v.length<4?[...v,su]:v);}
  return <Page title={`${board} subjects`} eyebrow="EXAM SETUP" subtitle="See how your saved subjects match the preview." back={back}
    footer={<Button label={valid?'Review sample setup':'See availability details'} onPress={()=>go(valid?'mock-ready':'mock-unavailable',merge(params,{board,selected}))} icon={valid?'arrow':'shield'}/>}>
    <Glass tone="blue"><Heading size="sm">{board==='JAMB'?'Use of English + 3 electives':'Subjects from your study profile'}</Heading><Body>{board==='JAMB'?'The real format is shown for context. Only a short original Maths sample can run here.':'No official paper or provider availability is asserted in this prototype.'}</Body></Glass>
    <Label>YOUR SAVED SUBJECTS</Label>
    {saved.map(su=>{const st=statusFor(board,su);const on=selected.includes(su);const locked=board==='JAMB'&&su===english;const disabled=locked||st!=='sample'||!eligible;return <Pressable key={su} accessibilityRole="checkbox" accessibilityLabel={su} accessibilityState={{checked:on,disabled}} disabled={disabled} onPress={()=>toggle(su)} style={[s.option,on&&{borderColor:C.blue,backgroundColor:C.softBlue}]}><View style={s.subjectSymbol}><Icon name={subjectIcon(su)} size={20} color={C.blueDeep}/></View><View style={s.flex}><Body size={15}>{su}</Body><View style={s.subjectMeta}>{locked&&<Icon name="lock" size={12} color={C.muted}/>}<Body size={12}>{locked?'Required for JAMB':'From your profile'}</Body></View></View><Pill label={st==='sample'?'Sample':st==='unavailable'?'Unavailable':'Not checked'} tone={st==='sample'?'green':st==='unavailable'?'orange':'neutral'}/><View style={[s.pickMarker,on&&s.pickedMarker]}>{on&&<Icon name="check" size={12} color={C.white}/>}</View></Pressable>;})}
    {!saved.length?<Hint>No saved subjects yet. Pick subjects during onboarding before trying a sample.</Hint>:null}
    <Hint>“Sample” describes this design only. ALOC has not been queried and no paid provider content is shown.</Hint>
  </Page>;
}
function MockReady({go,back,params}:ScreenProps){
  const {saved,allowed}=profile(params);
  const selected=(params?.selected??saved) as string[];
  const valid=allowed.includes('JAMB')&&boardOf(params?.board)==='JAMB'&&selected.length===4&&selected.includes('Use of English')&&selected.every(x=>statusFor('JAMB',x)==='sample');
  return <Page title="Ready to begin?" eyebrow="JAMB • 2026-STYLE REFERENCE" subtitle="Review the difference between the format and this sample." back={back}
    footer={<Button label={valid?'Start 3-question sample':'View availability'} onPress={()=>{if(valid)pausedAttempt=undefined;go(valid?'mock-session':'mock-unavailable',merge(params,{resume:false}));}} icon="arrow"/>}>
    <Glass tone="blue"><Label>REFERENCE SITTING</Label><View style={s.stats}><Tile value="180" label="questions"/><Tile value="120 min" label="full timer"/><Tile value="4" label="subjects"/></View><Spacer size={8}/><Body size={13}>Use of English: 60. Three electives: 40 each.</Body></Glass>
    <Glass><Pill label="DESIGN PREVIEW ONLY" tone="orange"/><Spacer size={9}/><Heading size="sm">3 original Maths questions</Heading><Body>3-minute demo timer. The full JAMB paper is not available in this preview.</Body></Glass>
    <Row title="No hints while the timer runs" subtitle="Worked answers are available after submission." icon="lock"/>
    <Row title="Pause and resume in this session" subtitle="No account activity or stored results." icon="clock"/>
    <Hint>Preview starts do not use your free mock allowance.</Hint>
  </Page>;
}
function MockSession({go,back,params,platform}:ScreenProps){
  const {allowed,saved}=profile(params);
  const selected=Array.isArray(params?.selected)?params.selected:saved;
  const eligible=allowed.includes('JAMB')&&boardOf(params?.board)==='JAMB'&&selected.length===4&&selected.includes('Use of English')&&selected.every(x=>statusFor('JAMB',x)==='sample');
  const [attempt,setAttempt]=useState<Attempt>(()=>params?.resume&&pausedAttempt?pausedAttempt:cleanAttempt());
  const [confirm,setConfirm]=useState(false);
  const {index,answers,remaining}=attempt;
  const answered=Object.keys(answers).length;
  const expiry=remaining===0;
  const q=questions[index];
  useEffect(()=>{ if(!eligible||expiry)return;const id=setInterval(()=>setAttempt(a=>({...a,remaining:Math.max(a.remaining-1,0)})),1000);return ()=>clearInterval(id);},[eligible,expiry]);
  function pause(){pausedAttempt=attempt;go('mock-home',params)}
  function submit(){completedAttempt=answers;pausedAttempt=undefined;go('mock-review',merge(params,{answers}));}
  if(!eligible)return <MockUnavailable go={go} back={back} params={params} platform={platform}/>;
  return <Page title="Timed sample" eyebrow="JAMB FORMAT PREVIEW" back={pause} footer={<View style={s.footerControls}>{index>0?<Pressable accessibilityRole="button" accessibilityLabel="Previous question" style={s.number} onPress={()=>setAttempt(a=>({...a,index:a.index-1}))}><Text style={s.letter}>‹</Text></Pressable>:null}<View style={s.flex}><Button label={expiry?'Review expired sample':index<questions.length-1?'Next question':'Review submission'} onPress={()=>expiry?submit():index<questions.length-1?setAttempt(a=>({...a,index:a.index+1})):setConfirm(true)} icon="arrow"/></View></View>}>
    <View style={s.cardTitle}><Pill label={`QUESTION ${index+1} OF ${questions.length}`} tone="blue"/><Pill label={`${timeLabel(remaining)} LEFT`} tone={remaining<=30?'red':'orange'}/></View>
    <Progress value={answered/questions.length*100}/>
    <Glass tone="blue"><View style={s.cardTitle}><Label>{q.subject.toUpperCase()}</Label><Icon name={subjectIcon(q.subject)} size={21} color={C.blueDeep}/></View><Spacer size={8}/><Heading size="md">{q.prompt}</Heading></Glass>
    {q.options.map((label,i)=><Option index={i} key={label} label={label} selected={answers[index]===i} onPress={expiry?undefined:()=>setAttempt(a=>({...a,answers:{...a.answers,[index]:i}}))}/>)}
    <View style={s.jump}>{questions.map((_,i)=><Pressable key={i} accessibilityRole="button" accessibilityLabel={`Question ${i+1}${answers[i]!==undefined?', answered':''}`} accessibilityState={{selected:i===index}} onPress={()=>setAttempt(a=>({...a,index:i}))} style={[s.number,(i===index||answers[i]!==undefined)&&{backgroundColor:C.softBlue,borderColor:C.blue}]}><Text style={s.letter}>{i+1}</Text></Pressable>)}</View>
    {confirm?<Glass><Heading size="sm">Submit this sample?</Heading><Body>{answered} of {questions.length} answered. Answers are locked at submission.</Body><Spacer size={8}/><Button label="Submit and see worked answers" onPress={submit} icon="check"/><Button label="Keep reviewing" variant="ghost" onPress={()=>setConfirm(false)}/></Glass>:<Button label="Pause sample" variant="ghost" onPress={pause}/>}
  </Page>;
}
function MockReview({go,back,params}:ScreenProps){
  const answers:Record<number,number>=params?.answers??completedAttempt??{0:2,1:1,2:1};
  const score=questions.filter((q,i)=>answers[i]===q.correct).length;
  return <Page title="Mock review" eyebrow="SAMPLE COMPLETE" back={back} footer={<Button label="View mock history" onPress={()=>go('mock-history',params)} icon="chart"/>}>
    <Glass tone="blue"><View style={s.cardTitle}><Pill label="DEMO RESULT" tone="green"/><Icon name="chart" color={C.blueDeep}/></View><View style={s.stats}><Tile value={`${score}/3`} label="correct"/><Tile value={`${Math.round(score/3*100)}%`} label="sample score"/><Tile value={String(3-Object.keys(answers).length)} label="unanswered"/></View></Glass>
    <Label>WORKED ANSWERS</Label>
    {questions.map((q,i)=><Glass key={q.topic}><View style={s.cardTitle}><Label>{`0${i+1} · ${q.topic.toUpperCase()}`}</Label><Pill label={answers[i]===q.correct?'Correct':answers[i]===undefined?'Skipped':'Review'} tone={answers[i]===q.correct?'green':'orange'}/></View><Heading size="sm">{q.prompt}</Heading><Body size={13}>Your answer: {answers[i]===undefined?'Not answered':q.options[answers[i]]} · Correct: {q.options[q.correct]}</Body><Spacer size={7}/><Body>{q.working}</Body></Glass>)}
    <Hint>{specimen}. No XP or mock attempt was used.</Hint>
  </Page>;
}
function MockHistory({go,back,params}:ScreenProps){
  const has=!!completedAttempt;
  const score=has?questions.filter((q,i)=>completedAttempt![i]===q.correct).length:2;
  return <Page title="Mock history" eyebrow="PROGRESS LOG" subtitle="See what a saved result would look like." back={back}>
    <Glass tone="blue"><Pill label="DEMO HISTORY" tone="blue"/><Spacer size={8}/><Heading size="md">Practice makes progress.</Heading><Body>Production history will show your past attempts when connected. This preview keeps changes only while it is open.</Body></Glass>
    {pausedAttempt?<Row title="Paused JAMB-format sample" subtitle={`${Object.keys(pausedAttempt.answers).length}/3 answered · In memory only`} icon="clock" onPress={()=>go('mock-session',merge(params,{resume:true}))}/>:null}
    <Label>{has?'THIS PREVIEW SESSION':'EXAMPLE RESULT'}</Label>
    <Row title="JAMB-format Maths sample" subtitle={has?'Just finished · 3 original questions':'Example only · 3 original questions'} icon="math" right={<Pill label={`${score}/3`} tone="green"/>} onPress={()=>go('mock-review',merge(params,{answers:has?completedAttempt:{0:2,1:1,2:1}}))}/>
    <Button label="Back to mock exams" variant="secondary" onPress={()=>go('mock-home',params)}/>
  </Page>;
}
function MockUnavailable({go,back,params}:ScreenProps){
  const board=boardOf(params?.board);
  const {allowed}=profile(params);
  return <Page title="Sample unavailable" eyebrow="AVAILABILITY CHECK" back={back} footer={<Button label="Try untimed practice" onPress={()=>go('practice',params)} icon="arrow"/>}>
    <Glass tone="blue"><Pill label={allowed.includes(board)?'NO VERIFIED PAPER':'TRACK RESTRICTION'} tone="orange"/><Spacer size={9}/><Heading size="md">{allowed.includes(board)?`No complete ${board} sample for these subjects.`:`${board} isn't on this learner's eligible track.`}</Heading><Body>{allowed.includes(board)?'An unavailable or unchecked subject cannot start an exam. Your saved choices do not change.':'Choose an eligible board in onboarding before starting its sample.'}</Body></Glass>
    <Row title="No attempt used" subtitle="The free mock allowance is unchanged." icon="check"/>
    <Row title="Provider not connected" subtitle="No real-time ALOC inventory was checked." icon="shield"/>
    <Button label="Return to mock exams" variant="secondary" onPress={()=>go('mock-home',params)}/>
  </Page>;
}
const s=StyleSheet.create({
  flex:{flex:1}, cardTitle:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:8,marginBottom:8},
  option:{minHeight:50,borderRadius:17,borderWidth:1,borderColor:C.line,backgroundColor:'rgba(255,255,255,0.74)',flexDirection:'row',alignItems:'center',paddingVertical:8,paddingHorizontal:12,gap:10},
  subjectSymbol:{width:33,height:33,borderRadius:11,backgroundColor:C.softBlue,alignItems:'center',justifyContent:'center'},
  subjectMeta:{flexDirection:'row',alignItems:'center',gap:3},
  pickMarker:{width:18,height:18,borderRadius:6,borderWidth:1,borderColor:C.line,alignItems:'center',justifyContent:'center'},pickedMarker:{backgroundColor:C.blue,borderColor:C.blue},
  optionLetter:{width:30,height:30,borderRadius:15,alignItems:'center',justifyContent:'center',backgroundColor:C.softBlue},letter:{fontSize:14,fontWeight:'800',color:C.blueDeep},radio:{width:16,height:16,borderRadius:8,borderWidth:1.5,borderColor:C.muted},
  hint:{backgroundColor:'rgba(255,255,255,0.5)',padding:12,borderRadius:15,flexDirection:'row',alignItems:'flex-start',gap:8},
  tile:{flex:1,minWidth:0},stats:{flexDirection:'row',gap:9,marginTop:11},footerControls:{width:'100%',flexDirection:'row',alignItems:'center',gap:9},
  jump:{flexDirection:'row',gap:8},number:{width:46,height:44,borderRadius:14,borderWidth:1,borderColor:C.line,alignItems:'center',justifyContent:'center',backgroundColor:'rgba(255,255,255,0.74)'},
});
export const examScreens:ScreenSpec[] = [
  {id:'practice',title:'Practice topics',component:Practice},
  {id:'practice-question',title:'Practice question',component:PracticeQuestion},
  {id:'practice-result',title:'Practice feedback',component:PracticeResult},
  {id:'mock-home',title:'Mock exams',component:MockHome},
  {id:'mock-subjects',title:'Mock subject availability',component:MockSubjects},
  {id:'mock-ready',title:'Mock ready',component:MockReady},
  {id:'mock-session',title:'Timed sample',component:MockSession},
  {id:'mock-review',title:'Mock worked answers',component:MockReview},
  {id:'mock-history',title:'Mock history',component:MockHistory},
  {id:'mock-unavailable',title:'Unavailable sample',component:MockUnavailable},
];
