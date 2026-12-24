import React,{useCallback,useEffect,useRef,useState} from 'react';
import {View,Text,Pressable,StyleSheet,Linking,Alert} from 'react-native';
import {C,Page,Heading,Body,Label,Button,Pill,Icon,Row,Progress,subjectIcon,Glass,type ScreenProps,type ScreenSpec} from '../ui';
import {apiRequest,useBackend} from '../backend/client';
import {VERIFIED_BANK_POLICY,LETTERS,verifiedSelection,ownedActive,ownedReview,safeAiQuestions,type Board,type Letter,type Availability,type Overview,type Attempt,type Review,type Question,type PracticeQuestion} from '../backend/exam-contract';
const ROUTE='/api/mock-exams/sittings';
const AI_PRACTICE_ENABLED=process.env.EXPO_PUBLIC_ENABLE_AI_PRACTICE==='1';
const errorMessage=(e:unknown)=>e instanceof Error?e.message:'Could not reach AeroLearn. Try again.';
const post=<T,>(path:string,body:unknown)=>apiRequest<T>(path,{method:'POST',body});
const availability=(board?:Board)=>post<Availability>('/api/mock-exams/availability',{...(board?{board}:{}),policy:VERIFIED_BANK_POLICY});
const overview=(attemptId?:string)=>apiRequest<Overview>(ROUTE+(attemptId?'?attemptId='+encodeURIComponent(attemptId):''));
const timeLabel=(seconds:number)=>{const t=Math.max(0,Math.floor(seconds));return Math.floor(t/60).toString().padStart(2,'0')+':'+(t%60).toString().padStart(2,'0')};
const board=(value:unknown):Board|undefined=>['JAMB','WAEC','NECO','BECE'].includes(String(value))?value as Board:undefined;
function Panel({children,tone='neutral'}:{children:React.ReactNode;tone?:'neutral'|'blue'|'green'|'orange'}){return <View style={[s.panel,{backgroundColor:{neutral:'#FFFFFF',blue:'#F0F4FB',green:'#EAF6F0',orange:'#FFF5E8'}[tone]}]}>{children}</View>}
function Option({letter,text,selected,onPress,correct,wrong}:{letter:Letter;text:string;selected:boolean;onPress?:()=>void;correct?:boolean;wrong?:boolean}){
 const active=selected||correct||wrong,accent=correct?C.green:wrong?C.red:C.blueDeep;
 return <Pressable accessibilityRole="button" accessibilityLabel={'Option '+letter.toUpperCase()+', '+text} accessibilityState={{selected,disabled:!onPress}} disabled={!onPress} onPress={onPress} style={[s.option,active&&{borderColor:accent,backgroundColor:correct?C.softGreen:wrong?'#FFEAEE':C.softBlue}]}><View style={[s.optionLetter,active&&{backgroundColor:accent}]}><Text style={[s.letter,active&&{color:C.white}]}>{letter.toUpperCase()}</Text></View><View style={s.flex}><Body size={16} color={C.ink}>{text}</Body></View>{correct?<Icon name="check" color={accent}/>:wrong?<Icon name="close" color={accent}/>:<View style={[s.radio,selected&&{borderColor:accent}]}>{selected&&<View style={[s.radioDot,{backgroundColor:accent}]}/>}</View>}</Pressable>
}
function Status({error,loading,retry}:{error?:string|null;loading?:boolean;retry?:()=>void}){return loading?<Panel><Body>Loading AeroLearn…</Body></Panel>:error?<Panel tone="orange"><Heading size="sm">Could not load</Heading><Body>{error}</Body>{retry&&<Button label="Try again" variant="secondary" onPress={retry}/>}</Panel>:null}
function useRemote<T>(load:()=>Promise<T>,key:string){
 const [value,setValue]=useState<T|null>(null),[error,setError]=useState<string|null>(null),[loading,setLoading]=useState(true);
 const [refresh,setRefresh]=useState(0);const retry=useCallback(()=>setRefresh(v=>v+1),[]);
 useEffect(()=>{let mounted=true;setValue(null);setLoading(true);setError(null);void load().then(v=>{if(mounted)setValue(v)}).catch(e=>{if(mounted)setError(errorMessage(e))}).finally(()=>{if(mounted)setLoading(false)});return()=>{mounted=false}},[key,refresh]);
 return {value,error,loading,retry}
}
function QuestionBlock({q}:{q:Question}){return <View style={s.question}><View style={s.inline}><Icon name={subjectIcon(q.subjectLabel)} size={17}/><Label color={C.blueDeep}>{q.subjectLabel.toUpperCase()}</Label></View>{q.passage?.text&&<Panel><Label>READ THE PASSAGE</Label><Body color={C.ink}>{q.passage.text}</Body></Panel>}<Heading size="md" style={{fontSize:22,lineHeight:30}}>{q.text}</Heading></View>}
function Timer({remaining}:{remaining:number}){const urgent=remaining<=30;return <View accessibilityLabel={timeLabel(remaining)+' time left'} style={[s.timer,urgent&&{backgroundColor:'#FFEAEE'}]}><Icon name="clock" size={18} color={urgent?C.red:C.blueDeep}/><View><Body size={10}>TIME LEFT</Body><Text style={[s.timerText,urgent&&{color:C.red}]}>{timeLabel(remaining)}</Text></View></View>}
type CalcOp='+'|'−'|'×'|'÷';
type CalcState={display:string; total:number|null; op:CalcOp|null; fresh:boolean};
const resetCalc=():CalcState=>({display:'0',total:null,op:null,fresh:true});
const calcOps:CalcOp[]=['+','−','×','÷'];
const calcNames:Record<string,string>={'AC':'Clear','⌫':'Backspace','÷':'Divide','×':'Multiply','−':'Subtract','+':'Add','=':'Equals','.':'Decimal point'};
function calculate(a:number,b:number,op:CalcOp):number{
  switch(op){case '+':return a+b;case '−':return a-b;case '×':return a*b;case '÷':return b===0?NaN:a/b;}
}
const resultText=(n:number)=>Number.isFinite(n)?String(Number(n.toPrecision(12))):'Error';
function calcInput(c:CalcState,key:string):CalcState{
  if(key==='AC')return resetCalc();
  if(c.display==='Error'){if(/^[0-9.]$/.test(key))c=resetCalc();else return c;}
  if(key==='⌫'){if(c.fresh)return c;const display=c.display.slice(0,-1);return {...c,display:display===''||display==='−'||display==='-'?'0':display};}
  if(calcOps.includes(key as CalcOp)||key==='='){
    if(key==='='&&(!c.op||c.fresh))return c;
    const n=c.op&&c.total!==null&&!c.fresh?calculate(c.total,Number(c.display),c.op):Number(c.display);
    const display=resultText(n);
    if(display==='Error')return {...resetCalc(),display};
    return {display,total:key==='='?null:Number(display),op:key==='='?null:key as CalcOp,fresh:true};
  }
  if(/^[0-9.]$/.test(key)){
    let display=c.fresh?'0':c.display;
    if(key==='.')display=display.includes('.')?display:display+'.';
    else if(display.length<15)display=display==='0'?key:display+key;
    return {...c,display,fresh:false};
  }
  return c;
}
function Calculator({close}:{close:()=>void}){
  const [calc,setCalc]=useState(resetCalc);
  const rows=[['AC','⌫','÷','×'],['7','8','9','−'],['4','5','6','+'],['1','2','3','='],['0','.']];
  return <View style={s.calcPanel}>
    <View style={s.cardTitle}><View style={s.flex}><Heading size="sm">Calculator</Heading><Body size={10}>Timer keeps running</Body></View><Pressable accessibilityRole="button" accessibilityLabel="Close calculator" onPress={close} style={s.calcToggle}><Icon name="close" color={C.blueDeep}/></Pressable></View>
    <View style={s.calcDisplay}><Text style={s.calcPending}>{calc.op?String(calc.total)+' '+calc.op:' '}</Text><Text accessibilityRole="text" accessibilityLabel={'Calculator display: '+calc.display} accessibilityLiveRegion="polite" style={s.calcResult} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={.65}>{calc.display}</Text></View>
    {rows.map((row,i)=><View key={i} style={s.calcRow}>{row.map(key=><Pressable key={key} accessibilityRole="button" accessibilityLabel={calcNames[key]??key} onPress={()=>setCalc(c=>calcInput(c,key))} style={({pressed})=>[s.calcKey,(calcOps.includes(key as CalcOp)||key==='=')&&s.calcOperator,key==='AC'&&s.calcClear,key==='='&&s.calcEquals,key==='0'&&{flex:3},pressed&&{opacity:.75}]}><Text style={[s.calcKeyText,key==='='&&{color:C.white},key==='AC'&&{color:C.red}]}>{key}</Text></Pressable>)}</View>)}
  </View>;
}

const s=StyleSheet.create({
  flex:{flex:1,minWidth:0},
  inline:{flexDirection:'row',alignItems:'center',gap:9},
  cardTitle:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:8},
  section:{gap:7,paddingBottom:12,borderBottomWidth:1,borderBottomColor:C.line},
  panel:{borderWidth:1,borderColor:'#E1E8F4',borderRadius:18,padding:13,gap:9},
  question:{gap:8,paddingVertical:5},
  progressTrack:{gap:5},
  option:{minHeight:52,borderRadius:15,borderWidth:1,borderColor:C.line,backgroundColor:C.white,flexDirection:'row',alignItems:'center',paddingVertical:9,paddingHorizontal:11,gap:10},
  subjectSymbol:{width:36,height:36,borderRadius:12,backgroundColor:C.softBlue,alignItems:'center',justifyContent:'center'},
  subjectMeta:{flexDirection:'row',alignItems:'center',flexWrap:'wrap',gap:4},
  pickMarker:{width:18,height:18,borderRadius:6,borderWidth:1,borderColor:C.line,alignItems:'center',justifyContent:'center'},pickedMarker:{backgroundColor:C.blue,borderColor:C.blue},
  optionLetter:{width:32,height:32,borderRadius:11,alignItems:'center',justifyContent:'center',backgroundColor:'#F0F4FB'},
  letter:{fontSize:14,fontWeight:'800',color:C.blueDeep},radio:{width:18,height:18,borderRadius:9,borderWidth:1.5,borderColor:C.muted,alignItems:'center',justifyContent:'center'},radioDot:{width:9,height:9,borderRadius:5},
  resultIcon:{width:44,height:44,borderRadius:14,alignItems:'center',justifyContent:'center'},
  hint:{flexDirection:'row',alignItems:'flex-start',gap:8,paddingVertical:8},
  tile:{flex:1,minWidth:0,paddingHorizontal:4},stats:{flexDirection:'row',gap:6,paddingVertical:4},
  footerControls:{width:'100%',flexDirection:'row',alignItems:'center',gap:9},
  sessionTop:{flexDirection:'row',alignItems:'center',gap:8},
  timer:{flexDirection:'row',alignItems:'center',gap:8,backgroundColor:'#F0F4FB',borderRadius:14,paddingHorizontal:11,paddingVertical:7},
  timerText:{fontSize:24,fontWeight:'800',color:C.ink,fontVariant:['tabular-nums']},
  calcToggle:{minWidth:44,minHeight:44,alignItems:'center',justifyContent:'center',gap:1,borderWidth:1,borderColor:C.line,borderRadius:13,backgroundColor:C.white,padding:5},
  calcToggleText:{fontSize:10,color:C.blueDeep,fontWeight:'700'},
  sessionWrap:{flex:1,minHeight:0,position:'relative'},
  calcOverlay:{position:'absolute',top:167,right:18,width:224,zIndex:30,elevation:12},
  calcPanel:{padding:8,gap:4,borderRadius:15,backgroundColor:'#FFFFFF',borderWidth:1,borderColor:'#BDCCE5',shadowColor:'#102653',shadowOpacity:.24,shadowRadius:14,shadowOffset:{width:0,height:7},elevation:12},
  calcDisplay:{paddingHorizontal:10,paddingVertical:5,backgroundColor:'#F0F4FB',borderRadius:10,alignItems:'flex-end'},
  calcPending:{fontSize:11,color:C.muted,fontVariant:['tabular-nums']},
  calcResult:{fontSize:27,color:C.ink,fontWeight:'800',fontVariant:['tabular-nums']},
  calcRow:{flexDirection:'row',gap:4},
  calcKey:{flex:1,minHeight:44,alignItems:'center',justifyContent:'center',backgroundColor:'#F0F4FB',borderRadius:9},
  calcOperator:{backgroundColor:C.softBlue},calcClear:{backgroundColor:'#FFEAEE'},calcEquals:{backgroundColor:C.blue},
  calcKeyText:{fontSize:17,fontWeight:'700',color:C.blueDeep},
  jumpArea:{gap:6,paddingTop:3},
  jump:{flexDirection:'row',alignItems:'center',gap:8},number:{width:46,height:44,borderRadius:13,borderWidth:1,borderColor:C.line,alignItems:'center',justifyContent:'center',backgroundColor:C.white,flexDirection:'row',gap:2},
  currentIndex:{borderColor:C.blue,backgroundColor:C.blue},answeredIndex:{backgroundColor:C.softBlue,borderColor:'#8EA7F5'},
  pause:{minHeight:44,flexDirection:'row',alignItems:'center',gap:5,paddingHorizontal:4},
  reviewItem:{gap:7,borderBottomWidth:1,borderBottomColor:C.line,paddingVertical:9}
});


function Practice({go,params}:ScreenProps){
 const {profile,session}=useBackend();
 const subjects:string[]=Array.isArray(profile?.subjects)?[...new Set<string>(profile.subjects.filter((v:unknown)=>typeof v==='string'&&v.trim()))]:[];
 const [subject,setSubject]=useState<string>(subjects.includes(params?.subject)?params!.subject:subjects[0]??'');
 const [difficulty,setDifficulty]=useState('Medium'),[busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null);
 const lock=useRef(false);
 const start=async()=>{
  if(!AI_PRACTICE_ENABLED||!session||!subjects.includes(subject)||lock.current)return;lock.current=true;setBusy(true);setError(null);
  try{
   const result=await post<{questions:unknown}>('/api/ai-quiz',{subject,difficulty:difficulty.toLowerCase(),numQuestions:5});
   const questions=safeAiQuestions(result.questions,subject);
   if(!questions.length)throw new Error('No complete practice questions came back. Try again later.');
   go('practice-question',{practice:{ownerId:session.user.id,questions,index:0,answers:{}}});
  }catch(e){setError(errorMessage(e))}
  finally{setBusy(false);lock.current=false}
 };
 if(!AI_PRACTICE_ENABLED)return <Page title="Practice" subtitle="Revise your saved subjects.">
  <Panel tone="blue"><View style={s.inline}><View style={s.subjectSymbol}><Icon name="target" color={C.blueDeep}/></View><View style={s.flex}><Heading size="md">Practise on AeroLearn</Heading><Body size={13}>Open the website to use the available practice tools with your account.</Body></View></View><Button label="Open web practice" icon="arrow" onPress={()=>void Linking.openURL('https://aerolearn.name.ng/app/practice').catch(()=>Alert.alert('Could not open AeroLearn','Open aerolearn.name.ng in your browser.'))}/></Panel>
  <Row title="Learn a topic" subtitle="Review lessons and their quick checks" icon="book" onPress={()=>go('learn')}/>
 </Page>;
 return <Page eyebrow="TRAINING GROUND" title="Practise a skill" subtitle="Choose one of your saved subjects.">
  <Panel tone="blue"><Heading size="md">AI-generated practice</Heading><Body>Original revision questions with worked answers. These are not official exam past questions. Generating a set uses your server-side practice allowance.</Body></Panel>
  <Label>YOUR SUBJECTS</Label>{!subjects.length?<Body>No saved subjects yet. Finish your study setup first.</Body>:subjects.map(name=><Pressable key={name} accessibilityRole="radio" accessibilityState={{checked:subject===name}} disabled={busy} onPress={()=>setSubject(name)} style={[s.option,subject===name&&{borderColor:C.blue,backgroundColor:C.softBlue}]}><View style={s.subjectSymbol}><Icon name={subjectIcon(name)}/></View><View style={s.flex}><Heading size="sm">{name}</Heading></View><View style={[s.radio,subject===name&&{backgroundColor:C.blue,borderColor:C.blue}]}/></Pressable>)}
  <Label>DIFFICULTY</Label><View style={s.inline}>{['Easy','Medium','Hard'].map(level=><View key={level} style={s.flex}><Button label={level} variant={difficulty===level?'primary':'secondary'} disabled={busy} onPress={()=>setDifficulty(level)}/></View>)}</View>
  <Status error={error}/><Button label={busy?'Generating…':'Generate 5 questions'} disabled={!AI_PRACTICE_ENABLED||busy||!session||!subjects.includes(subject)} onPress={start} icon="arrow"/>
 </Page>
}
type PracticeRun={ownerId:string;questions:PracticeQuestion[];index:number;answers:Record<string,Letter>};
function PracticeQuestionScreen({go,back,params}:ScreenProps){
 const {session}=useBackend();const run=params?.practice as PracticeRun|undefined;
 const [answer,setAnswer]=useState<Letter|null>(null);
 const [checked,setChecked]=useState(false);
 useEffect(()=>{setAnswer(null);setChecked(false)},[run?.index,run?.ownerId]);
 if(!run||run.ownerId!==session?.user.id||!Array.isArray(run.questions)||!run.questions[run.index])return <Page title="Practice" back={back}><Body>Start a new practice set.</Body><Button label="Choose subject" onPress={()=>go('practice')}/></Page>;
 const q=run.questions[run.index];
 const advance=()=>{if(!answer)return;const answers={...run.answers,[q.id]:answer};const next={...run,answers,index:run.index+1};setAnswer(null);setChecked(false);go(next.index>=run.questions.length?'practice-result':'practice-question',{practice:next})};
 return <Page title="Quick practice" eyebrow="AI-GENERATED PRACTICE" back={back} footer={<Button label={checked?(run.index+1===run.questions.length?'See results':'Next question'):'Check answer'} disabled={!answer} icon={checked?'arrow':'check'} onPress={()=>checked?advance():setChecked(true)}/>}>
  <Label>QUESTION {run.index+1} OF {run.questions.length}</Label><Progress value={(run.index+1)/run.questions.length}/><QuestionBlock q={{id:q.id,subjectLabel:q.subject,topicTitle:'',text:q.question,options:q.options}}/>
  {LETTERS.map(letter=><Option key={letter} letter={letter} text={q.options[letter]} selected={answer===letter} onPress={checked?undefined:()=>setAnswer(letter)} correct={checked&&letter===q.correct} wrong={checked&&answer===letter&&letter!==q.correct}/>)}
  {checked&&<Panel tone={answer===q.correct?'green':'orange'}><Heading size="md">{answer===q.correct?'Correct!':'Keep going'}</Heading><Body color={C.ink}>{q.explanation}</Body></Panel>}
 </Page>
}
function PracticeResultScreen({go,back,params}:ScreenProps){
 const {session}=useBackend();const run=params?.practice as PracticeRun|undefined;
 if(!run||run.ownerId!==session?.user.id||!Array.isArray(run.questions)||!run.questions.length)return <Page title="Practice result" back={back}><Body>No completed practice in this session.</Body><Button label="Practise" onPress={()=>go('practice')}/></Page>;
 const score=run.questions.filter(q=>run.answers[q.id]===q.correct).length;
 return <Page title="Practice complete" eyebrow="AI-GENERATED PRACTICE" back={back}>
 <Panel tone="blue"><Heading size="xl" color={C.blueDeep}>{score}/{run.questions.length}</Heading><Progress value={score/run.questions.length}/><Body>This practice result is for this session only; it has not been saved to your progress history.</Body></Panel>
 {run.questions.map((q,i)=><Panel key={q.id}><Heading size="sm">{i+1}. {q.question}</Heading><Pill label={run.answers[q.id]===q.correct?'Correct':'Review'} tone={run.answers[q.id]===q.correct?'green':'orange'}/><Body>Answer: {q.correct.toUpperCase()}. {q.options[q.correct]}</Body><Body color={C.ink}>{q.explanation}</Body></Panel>)}
 <Button label="Choose another practice" onPress={()=>go('practice')} icon="arrow"/>
 </Page>
}
function MockHome({go}:ScreenProps){
 const {session}=useBackend();const uid=session?.user.id||'';
 const a=useRemote(()=>availability(),uid);
 const o=useRemote(()=>overview(),uid);
 return <Page title="Mock exams" eyebrow="EXAM PREP" subtitle="Prepare with your saved subjects and timed sittings.">
  <Status loading={o.loading} error={o.error} retry={o.retry}/>
  {o.value?.quota&&<Panel tone="blue"><Label color={C.blueDeep}>WEEKLY MOCKS</Label><Heading color={C.blueDeep} size="xl">{o.value.quota.isPro?'Pro':String(o.value.quota.remaining)}</Heading><Body>{o.value.quota.isPro?'Pro allowance':`of ${o.value.quota.limit} remaining · ${o.value.quota.resetsLabel}`}</Body>{!o.value.quota.isPro&&<Progress value={o.value.quota.limit?o.value.quota.remaining/o.value.quota.limit:0}/>}</Panel>}
  {ownedActive(o.value?.activeAttempt,uid)&&<Row title="Resume your sitting" subtitle={o.value!.activeAttempt!.board+(o.value!.activeAttempt!.verifiedBank?' mock':' timed practice · source unverified')} icon="clock" onPress={()=>go('mock-session',{attemptId:o.value!.activeAttempt!.attemptId})}/>}
  <Status loading={a.loading} error={a.error} retry={a.retry}/>
  {a.value?.eligibility?.eligible?<><Label>YOUR EXAM BOARDS</Label>{a.value.eligibility.eligibleBoards.map(b=><Row key={b} title={b==='JAMB'?'JAMB · UTME':b} subtitle="Check saved subject availability" icon="document" onPress={()=>go('mock-subjects',{board:b})}/>)}</>:a.value?<Panel tone="orange"><Heading size="sm">{a.value.eligibility?.title||'Mocks not available for this profile'}</Heading><Body>{a.value.eligibility?.detail||'Mock access depends on your exam setup.'}</Body></Panel>:null}
  {o.value&&<Button label="Mock history" variant="secondary" icon="chart" onPress={()=>go('mock-history')}/>}
  <Button label="Untimed practice" variant="secondary" onPress={()=>go('practice')}/>
 </Page>
}
function MockSubjects({go,back,params}:ScreenProps){
 const {session}=useBackend();const b=board(params?.board);
 const a=useRemote(()=>availability(b),[session?.user.id,b].join(':'));
 const [selected,setSelected]=useState<string[]>([]);
 useEffect(()=>{const items=a.value?.match?.items||[];const usable=items.filter(i=>i.status==='available'&&i.selectableForMock);setSelected(b==='JAMB'?usable.filter(i=>i.isCompulsory).map(i=>i.savedName):[])},[a.value,b])
 const verified=a.value?.catalogSource==='live_bank'&&a.value?.startPolicy===VERIFIED_BANK_POLICY;
 const items=a.value?.activeBoard===b?a.value?.match?.items||[]:[];
 const ready=!!b&&verifiedSelection(a.value,b,selected)
 const toggle=(name:string)=>{setSelected(prev=>prev.includes(name)?prev.filter(x=>x!==name):b==='WAEC'?[name]:prev.length<4?[...prev,name]:prev)}
 return <Page title={(b||'Exam')+' subjects'} eyebrow="EXAM SETUP" subtitle="Choose from your saved subjects." back={back} footer={<Button label="Review setup" disabled={!ready} onPress={()=>go('mock-ready',{board:b,selected})} icon="arrow"/>}>
 <Status error={a.error} loading={a.loading} retry={a.retry}/><Panel tone="blue"><Heading size="sm">{b==='JAMB'?'Use of English + three electives':b==='WAEC'?'One subject':'Exam preparation'}</Heading><Body>{verified?'Only verified bank inventory can start a mock.':'Verified question availability could not be established. No attempt will be used.'}</Body></Panel>
 {items.map(i=>{const on=selected.includes(i.savedName);const disabled=!verified||i.status!=='available'||!i.selectableForMock||(b==='JAMB'&&i.isCompulsory);return <Pressable key={i.savedName} accessibilityRole="checkbox" accessibilityLabel={i.savedName} accessibilityState={{checked:on,disabled}} disabled={disabled} onPress={()=>toggle(i.savedName)} style={[s.option,on&&{borderColor:C.blue,backgroundColor:C.softBlue}]}><View style={s.subjectSymbol}><Icon name={subjectIcon(i.savedName)}/></View><View style={s.flex}><Heading size="sm">{i.savedName}</Heading><Body size={12}>{verified?i.statusLabel:"Couldn't check"}{verified&&i.questionCount!==null?' · '+i.questionCount+' items':''}</Body></View><View style={[s.pickMarker,on&&s.pickedMarker]}>{on&&<Icon name={i.isCompulsory?'lock':'check'} color={C.white} size={12}/>}</View></Pressable>})}
 {a.value&&!items.length&&<Body>No saved subject availability could be established for this board.</Body>}
 {!ready&&<Body>Select a complete verified sitting before starting. Saved subjects and quota remain unchanged.</Body>}
 </Page>
}
function MockReady({go,back,params}:ScreenProps){
 const {session}=useBackend();const b=board(params?.board);const selected:string[]=Array.isArray(params?.selected)?params!.selected.filter((s:unknown)=>typeof s==='string'):[];
 const uid=session?.user.id||'';
 const a=useRemote(()=>availability(b),[uid,b].join(':'));const o=useRemote(()=>overview(),uid);
 const [busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null);const lock=useRef(false);
 const key=useRef('mobile-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2));
 const ready=!!b&&verifiedSelection(a.value,b,selected)&&o.value?.startPolicy===VERIFIED_BANK_POLICY&&!!o.value?.quota&&(o.value.quota.isPro||o.value.quota.remaining>0)&&!o.value.activeAttempt;
 const start=async()=>{if(!ready||lock.current)return;lock.current=true;setBusy(true);setError(null);try{
   const result=await post<{ok:boolean;attempt:Attempt}>(ROUTE,{action:'start',board:b,selectedSavedNames:selected,mode:'full',policy:VERIFIED_BANK_POLICY,idempotencyKey:key.current});
   if(!result.ok||!ownedActive(result.attempt,uid))throw new Error('Could not verify your started sitting. Open mock exams to check your status.');
   if(result.attempt.verifiedBank!==true)throw new Error('A verified sitting could not be established. Check your active attempt before trying again.');
   go('mock-session',{attemptId:result.attempt.attemptId});
 }catch(e){setError(errorMessage(e))}finally{setBusy(false);lock.current=false}}
 return <Page title="Ready to begin?" eyebrow={b||'MOCK EXAM'} back={back} footer={<Button label={busy?'Starting…':'Start timed mock'} onPress={start} disabled={!ready||busy} icon="arrow"/>}>
 <Status loading={a.loading||o.loading} error={a.error||o.error} retry={()=>{a.retry();o.retry()}}/>
 <Panel tone="blue"><Heading size="md">{b==='JAMB'?'180 questions · 120 minutes':b==='WAEC'?'50 objective questions':'Mock availability'}</Heading><Body>{b==='WAEC'?'The paper and time are admitted by the server.':'Server timed sitting, no hints until submission.'}</Body></Panel>
 <Label>SELECTED SUBJECTS</Label>{selected.map(name=><Row key={name} title={name} icon={subjectIcon(name)}/>)}
 {o.value?.activeAttempt&&<Button label="Resume active sitting" variant="secondary" onPress={()=>go('mock-session',{attemptId:o.value!.activeAttempt!.attemptId})}/>}
 <Status error={error}/>{!ready&&!o.loading&&!a.loading&&<Body>No verified full sitting can start right now. Check subject availability or your weekly allowance.</Body>}
 </Page>
}
function MockSession({go,back,params}:ScreenProps){
 const {session}=useBackend();const uid=session?.user.id||'';const attemptId=typeof params?.attemptId==='string'?params.attemptId:'';
 const o=useRemote(()=>overview(attemptId||undefined),uid+':'+attemptId);
 const [attempt,setAttempt]=useState<Attempt|null>(null),[index,setIndex]=useState(0),[deadline,setDeadline]=useState(0),[remaining,setRemaining]=useState(0),[busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null),[calc,setCalc]=useState(false),[confirm,setConfirm]=useState(false);
 const lock=useRef(false),auto=useRef(false),alive=useRef(true);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false}},[]);
 useEffect(()=>{if(!o.value)return;if(attemptId&&ownedReview(o.value.requestedReview,uid,attemptId)){go('mock-review',{attemptId});return}if(ownedActive(o.value.activeAttempt,uid,attemptId||undefined)){const a=o.value.activeAttempt;setAttempt(a);setRemaining(a.remainingSeconds);setDeadline(Date.now()+a.remainingSeconds*1000);setIndex(0)}},[o.value,uid,attemptId]);
 useEffect(()=>{if(!deadline)return;const update=()=>setRemaining(Math.max(0,Math.ceil((deadline-Date.now())/1000)));const timer=setInterval(update,250);update();return()=>clearInterval(timer)},[deadline]);
 const complete=async()=>{
  if(!attempt||lock.current)return;lock.current=true;setBusy(true);setError(null);
  try{const data=await post<{ok:boolean;review:Review}>(ROUTE,{action:'submit',attemptId:attempt.attemptId});
   if(!data.ok||!ownedReview(data.review,uid,attempt.attemptId))throw new Error('Could not verify the submitted result.');
   if(alive.current)go('mock-review',{attemptId:attempt.attemptId});
  }catch(e){if(alive.current)setError(errorMessage(e))}finally{lock.current=false;if(alive.current)setBusy(false)}
 };
 useEffect(()=>{if(attempt&&deadline&&remaining===0&&!busy&&!auto.current){auto.current=true;setCalc(false);void complete()}},[attempt,deadline,remaining,busy]);
 const save=async(letter:Letter)=>{
  if(!attempt||lock.current||remaining<=0||confirm)return;const q=attempt.questions[index];if(!q)return;
  lock.current=true;setBusy(true);setError(null);
  try{const data=await post<{ok:boolean;expired:boolean;savedAnswers:Record<string,Letter>;savedCount:number;remainingSeconds:number;review?:Review}>(ROUTE,{action:'save',attemptId:attempt.attemptId,answers:{[q.id]:letter}});
   if(!data.ok)throw new Error('Answer was not saved.');
   if(data.expired&&ownedReview(data.review,uid,attempt.attemptId)){if(alive.current)go('mock-review',{attemptId:attempt.attemptId});return}
   if(data.expired||!data.savedAnswers||!Number.isFinite(data.remainingSeconds))throw new Error('Could not verify your saved answer.');
   if(alive.current){setAttempt(a=>a?{...a,savedAnswers:data.savedAnswers,savedCount:data.savedCount}:a);setRemaining(data.remainingSeconds);setDeadline(Date.now()+data.remainingSeconds*1000)}
  }catch(e){if(alive.current)setError(errorMessage(e))}finally{lock.current=false;if(alive.current)setBusy(false)}
 };
 if(!attempt)return <Page title="Timed mock" back={back}><Status loading={o.loading} error={o.error} retry={o.retry}/>{!o.loading&&!o.error&&<Body>No active sitting is available.</Body>}<Button label="Mock exams" onPress={()=>go('mock-home')}/></Page>
 const q=attempt.questions[index];const count=Object.keys(attempt.savedAnswers).length;
 return <View style={s.sessionWrap}><Page title={attempt.verifiedBank?'Timed mock':'Timed practice'} eyebrow={attempt.board} back={busy?undefined:()=>go('mock-home')} footer={<View style={s.footerControls}>{index>0&&<Button label="Previous" variant="secondary" disabled={busy||remaining===0||confirm} onPress={()=>{setIndex(i=>i-1);setCalc(false)}}/>}<View style={s.flex}><Button label={remaining===0?'Submit expired sitting':confirm?'Submit answers':index===attempt.questions.length-1?'Review submission':'Next question'} disabled={busy} onPress={()=>remaining===0||confirm?complete():index===attempt.questions.length-1?(setConfirm(true),setCalc(false)):setIndex(i=>i+1)} icon="arrow"/></View></View>}>
 {!attempt.verifiedBank&&<Pill label="Unverified source · existing sitting" tone="orange"/>}
 <View style={s.sessionTop}><View style={s.flex}><Label color={C.blueDeep}>QUESTION {index+1} OF {attempt.questions.length}</Label><Body size={12}>{count} saved</Body></View><Timer remaining={remaining}/>{remaining>0&&!confirm&&<Pressable accessibilityRole="button" accessibilityLabel={calc?'Hide calculator':'Open calculator'} accessibilityState={{expanded:calc}} style={s.calcToggle} onPress={()=>setCalc(v=>!v)}><Icon name="math" color={C.blueDeep}/><Text style={s.calcToggleText}>Calc</Text></Pressable>}</View>
 <Progress value={count/attempt.questions.length}/><QuestionBlock q={q}/>
 {LETTERS.map(letter=><Option key={letter} letter={letter} text={q.options[letter]} selected={attempt.savedAnswers[q.id]===letter} onPress={busy||remaining===0||confirm?undefined:()=>save(letter)}/>)}
 <Body size={12}>{busy?'Saving securely…':'Answers are saved on the server. The timer continues when you leave.'}</Body><Status error={error}/>
 {remaining>0&&!confirm&&<><Label>JUMP TO QUESTION</Label><View style={[s.jump,{flexWrap:'wrap'}]}>{attempt.questions.map((item,i)=><Pressable key={item.id} accessibilityRole="button" accessibilityLabel={'Question '+(i+1)} disabled={busy} onPress={()=>{setIndex(i);setCalc(false)}} style={[s.number,attempt.savedAnswers[item.id]&&s.answeredIndex,index===i&&s.currentIndex]}><Text style={[s.letter,index===i&&{color:C.white}]}>{i+1}</Text></Pressable>)}</View><Button label="Leave and resume later" variant="secondary" disabled={busy} onPress={()=>go('mock-home')}/></>}
 {confirm&&<Panel tone="blue"><Heading size="sm">Submit this sitting?</Heading><Body>{count} of {attempt.questions.length} saved. Submission is final.</Body><Button label="Keep reviewing" variant="secondary" disabled={busy} onPress={()=>setConfirm(false)}/></Panel>}
 </Page>{calc&&remaining>0&&!confirm&&<View style={s.calcOverlay} pointerEvents="box-none"><Calculator close={()=>setCalc(false)}/></View>}</View>
}
function MockReview({go,back,params}:ScreenProps){
 const {session}=useBackend();const uid=session?.user.id||'',id=typeof params?.attemptId==='string'?params.attemptId:'';
 const o=useRemote(()=>id?overview(id):Promise.reject(new Error('Select a submitted sitting from your history.')),uid+':'+id);
 const r=o.value?.requestedReview;
 return <Page title="Worked answers" eyebrow="MOCK REVIEW" back={back}><Status loading={o.loading} error={o.error} retry={o.retry}/>
 {ownedReview(r,uid,id)?<><Panel tone="blue"><Label color={C.blueDeep}>{r.board}{r.verifiedBank?'':' · SOURCE UNVERIFIED'}</Label><Heading size="xl" color={C.blueDeep}>{r.correctCount}/{r.totalQuestions}</Heading><Progress value={r.percentage/100}/><Body>{r.percentage}% · {r.unansweredCount} unanswered{r.expiredAutoSubmit?' · Submitted when time expired':''}</Body></Panel>
 {r.items.map((q,i)=><Panel key={q.id}><Label>QUESTION {i+1}</Label><QuestionBlock q={q}/>{LETTERS.map(letter=><Option key={letter} letter={letter} text={q.options[letter]} selected={q.selectedOption===letter} correct={q.correctOption===letter} wrong={q.selectedOption===letter&&letter!==q.correctOption}/>)}<Body color={C.ink}>{q.explanation}</Body></Panel>)}</>:!o.loading&&!o.error?<Body>No submitted review available.</Body>:null}
 <Button label="Mock history" variant="secondary" onPress={()=>go('mock-history')}/></Page>
}
function MockHistory({go,back}:ScreenProps){
 const {session}=useBackend();const uid=session?.user.id||'';const o=useRemote(()=>overview(),uid);
 return <Page title="Mock history" back={back} subtitle="Your saved attempts."><Status loading={o.loading} error={o.error} retry={o.retry}/>{o.value?.history?.map(item=><Row key={item.attemptId} title={item.board+(item.verifiedBank?' timed mock':' timed practice')} subtitle={(item.verifiedBank?'':'Unverified source · ')+item.totalQuestions+' questions'} icon="document" right={<Pill label={item.status==='active'?'Active':String(item.percentage??'–')+'%'} tone={item.status==='active'?'blue':'green'}/>} onPress={()=>go(item.status==='active'?'mock-session':'mock-review',{attemptId:item.attemptId})}/>)}
 {o.value&&!o.value.history.length&&<Body>No saved mock attempts yet.</Body>}<Button label="Mock exams" variant="secondary" onPress={()=>go('mock-home')}/></Page>
}
function MockUnavailable({go,back}:ScreenProps){return <Page title="Mock unavailable" back={back}><Panel tone="orange"><Heading size="md">No complete verified sitting is available.</Heading><Body>Try checking the saved subjects again. No attempt is started from this page.</Body></Panel><Button label="Mock exams" onPress={()=>go('mock-home')}/><Button label="Untimed practice" variant="secondary" onPress={()=>go('practice')}/></Page>}
export const connectedExamScreens:ScreenSpec[]=[
 {id:'practice',title:'Practice topics',component:Practice},{id:'practice-question',title:'Practice question',component:PracticeQuestionScreen},{id:'practice-result',title:'Practice feedback',component:PracticeResultScreen},
 {id:'mock-home',title:'Mock exams',component:MockHome},{id:'mock-subjects',title:'Mock subject availability',component:MockSubjects},{id:'mock-ready',title:'Mock ready',component:MockReady},{id:'mock-session',title:'Timed mock',component:MockSession},{id:'mock-review',title:'Mock worked answers',component:MockReview},{id:'mock-history',title:'Mock history',component:MockHistory},{id:'mock-unavailable',title:'Mock unavailable',component:MockUnavailable},
];
