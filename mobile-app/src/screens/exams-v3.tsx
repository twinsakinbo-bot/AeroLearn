import React, {useEffect, useState} from 'react';
import {Pressable, View, StyleSheet, Text} from 'react-native';
import {C, Page, Heading, Body, Label, Button, Pill, Icon, Row, Progress, subjectIcon, type ScreenProps, type ScreenSpec} from '../ui';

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
type Attempt = {index:number; answers:Record<number,number>; remaining:number; board:Board; selected:string[]};
let pausedAttempt:Attempt|undefined;
let completedAttempt:Record<number,number>|undefined;
let completedBoard:Board="JAMB";
const cleanAttempt=(board:Board,selected:string[]):Attempt=>({index:0,answers:{},remaining:180,board,selected});
const merge=(p:ScreenProps['params'],v:Record<string,any>)=>({...p,...v});

// Content panels are deliberately opaque. Reserve glass for floating app controls.
function Panel({children,tone='neutral'}:{children:React.ReactNode;tone?:'neutral'|'blue'|'green'|'orange'}){
  const palettes={neutral:'#FFFFFF',blue:'#F0F4FB',green:'#EAF6F0',orange:'#FFF5E8'};
  return <View style={[s.panel,{backgroundColor:palettes[tone]}]}>{children}</View>;
}
function Option({index,label,selected,onPress,mark}:{index:number;label:string;selected:boolean;onPress?:()=>void;mark?:'correct'|'wrong'}){
  const accent=mark==='correct'?C.green:mark==='wrong'?C.red:C.blueDeep;
  const active=selected||!!mark;
  return <Pressable accessibilityRole="button" accessibilityLabel={`Option ${letters[index]}, ${label}`} accessibilityState={{selected,disabled:!onPress}} disabled={!onPress} onPress={onPress}
    style={({pressed})=>[s.option,active&&{borderColor:accent,backgroundColor:mark==='correct'?C.softGreen:mark==='wrong'?'#FFEAEE':C.softBlue},pressed&&onPress&&{opacity:.84}]}>
    <View style={[s.optionLetter,active&&{backgroundColor:accent}]}><Text style={[s.letter,active&&{color:C.white}]}>{letters[index]}</Text></View>
    <View style={s.flex}><Body color={C.ink} size={16}>{label}</Body></View>
    {mark==='correct'?<Icon name="check" color={accent} size={19}/>:mark==='wrong'?<Icon name="close" color={accent} size={19}/>:<View style={[s.radio,selected&&{borderColor:accent}]}>{selected&&<View style={[s.radioDot,{backgroundColor:accent}]}/>}</View>}
  </Pressable>;
}
function Tile({label,value,accent=C.blueDeep}:{label:string;value:string;accent?:string}){
  return <View style={s.tile}><Heading size="md" color={accent}>{value}</Heading><Body size={11}>{label}</Body></View>;
}
function Hint({children}:{children:React.ReactNode}){
  return <View style={s.hint}><Icon name="shield" size={17} color={C.muted}/><View style={s.flex}><Body size={12}>{children}</Body></View></View>;
}
function QuestionHeading({q,showTopic=true}:{q:Entry;showTopic?:boolean}){
  return <View style={s.question}><View style={s.inline}><Icon name={subjectIcon(q.subject)} size={17} color={C.blueDeep}/><Label color={C.blueDeep}>{(showTopic?q.topic:q.subject).toUpperCase()}</Label></View><Heading size="md" style={{fontSize:22,lineHeight:30}}>{q.prompt}</Heading></View>;
}
function Timer({remaining}:{remaining:number}){
  const urgent=remaining<=30;
  return <View accessibilityLabel={`${timeLabel(remaining)} time left`} style={[s.timer,urgent&&{backgroundColor:'#FFEAEE'}]}>
    <Icon name="clock" size={19} color={urgent?C.red:C.blueDeep}/><View><Body size={11} color={urgent?C.red:C.muted}>TIME LEFT</Body><Text style={[s.timerText,urgent&&{color:C.red}]}>{timeLabel(remaining)}</Text></View>
  </View>;
}
function Practice({go,params}:ScreenProps){
  const [topic,setTopic]=useState(0);
  return <Page eyebrow="TRAINING GROUND" title="Practise a skill" subtitle="A few questions go a long way.">
    <View style={s.inline}><View style={s.subjectSymbol}><Icon name="math" size={23} color={C.blueDeep}/></View><View style={s.flex}><Heading size="md">Maths warm-up</Heading><Body size={12}>One question per topic · No timer</Body></View></View>
    <Label>CHOOSE A TOPIC</Label>
    {questions.map((q,i)=><Pressable key={q.topic} accessibilityRole="radio" accessibilityLabel={q.topic} accessibilityState={{selected:topic===i,checked:topic===i}} aria-checked={topic===i} onPress={()=>setTopic(i)} style={[s.option,topic===i&&{borderColor:C.blue,backgroundColor:C.softBlue}]}><View style={s.subjectSymbol}><Icon name={subjectIcon(q.subject)} size={20} color={C.blueDeep}/></View><View style={s.flex}><Heading size="sm">{q.topic}</Heading><Body size={12}>Mathematics · 1 demo question</Body></View><View style={[s.radio,topic===i&&{backgroundColor:C.blue,borderColor:C.blue}]}/></Pressable>)}
    <Button label="Start practice" onPress={()=>go('practice-question',merge(params,{topic}))} icon="arrow"/>
    <Hint>{specimen}.</Hint>
  </Page>;
}
function PracticeQuestion({go,back,params}:ScreenProps){
  const topic=Number.isInteger(params?.topic)&&questions[params!.topic]?params!.topic as number:0;
  const q=questions[topic];
  const [choice,setChoice]=useState<number>();
  return <Page title="Quick practice" eyebrow="ORIGINAL SAMPLE • 1 OF 1" back={back} footer={<Button label="Check answer" disabled={choice===undefined} onPress={()=>go('practice-result',merge(params,{topic,choice}))} icon="check"/>}>
    <View style={s.progressTrack}><Body size={12}>Question 1 of 1</Body><Progress value={100}/></View>
    <QuestionHeading q={q}/>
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
    <Panel tone={ok?'green':'orange'}><View style={s.inline}><View style={[s.resultIcon,{backgroundColor:ok?C.softGreen:C.softOrange}]}><Icon name={ok?'check':'book'} color={ok?C.green:'#9A5017'} size={25}/></View><View style={s.flex}><Heading size="md" color={ok?C.green:C.ink}>{ok?'Nicely done.':'Now you know.'}</Heading><Body size={12}>{q.topic} · {ok?'1 of 1 correct':'0 of 1 correct'} · Demo result</Body></View></View></Panel>
    <Heading size="sm">{q.prompt}</Heading>
    {q.options.map((label,i)=><Option key={label} index={i} label={label} selected={choice===i} mark={i===q.correct?'correct':i===choice?'wrong':undefined}/>)}
    <Panel tone="blue"><View style={s.inline}><Icon name="book" size={17} color={C.blueDeep}/><Label color={C.blueDeep}>STEP BY STEP</Label></View><Body color={C.ink}>{q.working}</Body></Panel>
    <Hint>{specimen}.</Hint>
  </Page>;
}

function MockHome({go,params}:ScreenProps){
  const {allowed}=profile(params);
  const eligible=allowed.length>0;
  const available=eligible&&!!pausedAttempt&&allowed.includes(pausedAttempt.board);
  return <Page title="Mock exams" eyebrow="EXAM PREP" subtitle={eligible?'Rehearse the flow before exam day.':'This profile is not eligible for timed mocks.'}>
    <Panel tone="blue"><View style={s.inline}><View style={s.flex}><Label color={C.blueDeep}>FREE PLAN · WEEKLY MOCKS</Label><View style={s.inline}><Heading size="xl" color={C.blueDeep}>2</Heading><Body>of 2 remaining</Body></View></View><Icon name="clock" size={28} color={C.blueDeep}/></View><Progress value={100}/><Body size={12}>Demo balance · Nigeria-time week. Preview attempts never use it.</Body></Panel>
    {eligible?<><Label>YOUR EXAM BOARDS</Label>{allowed.map(b=><Row key={b} title={b==='JAMB'?'JAMB · UTME':b} subtitle={b==='JAMB'?'2026-style format overview':b==='WAEC'?'Original Maths design sample':'No verified paper in this preview'} icon={boardIcons[b]} right={<Pill label={b==='JAMB'||b==='WAEC'?'Sample':'Not checked'} tone={b==='JAMB'||b==='WAEC'?'green':'neutral'}/>} onPress={()=>go('mock-subjects',merge(params,{board:b}))}/>)}</>:<Hint>Class-track mocks require an eligible JSS3 or SS3 profile and a selected board. Exam-only learners see their selected boards.</Hint>}
    {available&&pausedAttempt?<Row title="Resume sample" subtitle="Answers are kept in this open preview only" icon="clock" onPress={()=>go('mock-session',merge(params,{board:pausedAttempt?.board,resume:true,selected:pausedAttempt?.selected}))}/>:null}
    {eligible?<><Button label="Mock history" variant="secondary" onPress={()=>go('mock-history',params)} icon="chart"/><Hint>Only the boards selected during onboarding are shown.</Hint></>:<Button label="Back to study" onPress={()=>go('home',params)} icon="home"/>}
  </Page>;
}
function statusFor(board:Board,subject:string):Availability{
  return (board==='JAMB'&&standardSubjects.includes(subject))||(board==='WAEC'&&subject==='Mathematics')?'sample':subject==='Economics'?'unavailable':'unknown';
}
function validSample(p:ScreenProps['params'],board:Board,selected:unknown[]){
 const {allowed,saved}=profile(p,board);
 return allowed.includes(board)&&selected.every(x=>typeof x==='string'&&saved.includes(x))&&(board==='JAMB'?selected.length===4&&new Set(selected).size===4&&selected.includes('Use of English')&&selected.every(x=>statusFor(board,String(x))==='sample'):board==='WAEC'&&selected.length===1&&selected[0]==='Mathematics');
}
function MockSubjects({go,back,params}:ScreenProps){
  const {allowed}=profile(params);
  const board=boardOf(params?.board ?? allowed[0]);
  const {saved}=profile(params,board);
  const eligible=allowed.includes(board);
  const english=saved.find(x=>x.toLowerCase()==='use of english'||x.toLowerCase()==='english language');
  const initial=board==='WAEC'?saved.filter(v=>v==='Mathematics'):board==='JAMB'&&english?[english,...saved.filter(v=>v!==english).slice(0,3)]:saved.slice(0,4);
  const [selected,setSelected]=useState<string[]>(initial);
  const valid=validSample(params,board,selected);
  function toggle(su:string){ if(su===english&&board==='JAMB')return;setSelected(v=>v.includes(su)?v.filter(x=>x!==su):v.length<4?[...v,su]:v);}
  return <Page title={`${board} subjects`} eyebrow="EXAM SETUP" subtitle="See how your saved subjects match the preview." back={back}
    footer={<Button label={valid?'Review sample setup':'See availability details'} onPress={()=>go(valid?'mock-ready':'mock-unavailable',merge(params,{board,selected}))} icon={valid?'arrow':'shield'}/>}>
    <Panel tone="blue"><Heading size="sm">{board==='JAMB'?'Use of English + 3 electives':'Subjects from your study profile'}</Heading><Body size={12}>{board==='JAMB'?'Reference format. Only a short original Maths sample can run here.':board==='WAEC'?'Choose Mathematics for a 3-question design sample, not a WAEC paper.':'No official paper or provider availability is asserted in this prototype.'}</Body></Panel>
    <Label>YOUR SAVED SUBJECTS</Label>
    {saved.map(su=>{const st=statusFor(board,su);const on=selected.includes(su);const locked=board==='JAMB'&&su===english;const disabled=locked||st!=='sample'||!eligible;return <Pressable key={su} accessibilityRole="checkbox" accessibilityLabel={su} accessibilityState={{checked:on,disabled}} aria-checked={on} aria-disabled={disabled} disabled={disabled} onPress={()=>toggle(su)} style={[s.option,on&&{borderColor:C.blue,backgroundColor:C.softBlue}]}><View style={s.subjectSymbol}><Icon name={subjectIcon(su)} size={20} color={C.blueDeep}/></View><View style={s.flex}><Heading size="sm">{su}</Heading><View style={s.subjectMeta}>{locked&&<Icon name="lock" size={12} color={C.muted}/>}<Body size={11}>{locked?'Required for JAMB':'From your profile'}</Body><Pill label={st==='sample'?'Sample':st==='unavailable'?'Unavailable':'Not checked'} tone={st==='sample'?'green':st==='unavailable'?'orange':'neutral'}/></View></View><View style={[s.pickMarker,on&&s.pickedMarker]}>{on&&<Icon name="check" size={12} color={C.white}/>}</View></Pressable>;})}
    {!saved.length?<Hint>No saved subjects yet. Pick subjects during onboarding before trying a sample.</Hint>:null}
    <Hint>“Sample” describes this design only. ALOC has not been queried and no paid provider content is shown.</Hint>
  </Page>;
}
function MockReady({go,back,params}:ScreenProps){
  const board=boardOf(params?.board);
  const {saved}=profile(params,board);
  const selected=Array.isArray(params?.selected)?params.selected:board==='WAEC'?saved.filter(v=>v==='Mathematics'):saved;
  const valid=validSample(params,board,selected);
  return <Page title="Ready to begin?" eyebrow={board==='WAEC'?'WAEC • DESIGN SAMPLE':'JAMB • 2026-STYLE REFERENCE'} subtitle="Review the difference between the format and this sample." back={back}
    footer={<Button label={valid?'Start 3-question sample':'View availability'} onPress={()=>{if(valid)pausedAttempt=undefined;go(valid?'mock-session':'mock-unavailable',merge(params,{resume:false}));}} icon="arrow"/>}>
    {board==='JAMB'&&<View style={s.section}><Label>REFERENCE SITTING · 2026 STYLE</Label><View style={s.stats}><Tile value="180" label="questions"/><Tile value="120 min" label="full timer"/><Tile value="4" label="subjects"/></View><Body size={12}>Use of English: 60. Three electives: 40 each.</Body></View>}
    <Panel tone="blue"><View style={s.inline}><View style={s.subjectSymbol}><Icon name="play" color={C.blueDeep} size={20}/></View><View style={s.flex}><Label color={C.blueDeep}>DESIGN PREVIEW ONLY</Label><Heading size="md">3 original Maths questions</Heading></View></View><Body size={12}>3-minute demo timer. No full {board} paper is available in this preview.</Body></Panel>
    <Row title="No hints while the timer runs" subtitle="Worked answers are available after submission." icon="lock"/>
    <Row title="Pause and resume in this session" subtitle="No account activity or stored results." icon="clock"/>
    <Hint>Preview starts do not use your free mock allowance.</Hint>
  </Page>;
}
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
function MockSession({go,back,params,platform}:ScreenProps){
  const board=boardOf(params?.board);
  const {saved}=profile(params,board);
  const selected=Array.isArray(params?.selected)?params.selected:board==='WAEC'?saved.filter(v=>v==='Mathematics'):saved;
  const eligible=validSample(params,board,selected);
  const [attempt,setAttempt]=useState<Attempt>(()=>params?.resume&&pausedAttempt?.board===board?pausedAttempt:cleanAttempt(board,selected));
  const [confirm,setConfirm]=useState(false);
  const [calculatorOpen,setCalculatorOpen]=useState(false);
  const {index,answers,remaining}=attempt;
  const answered=Object.keys(answers).length;
  const expiry=remaining===0;
  const q=questions[index];
  useEffect(()=>{ if(!eligible||expiry)return;const id=setInterval(()=>setAttempt(a=>({...a,remaining:Math.max(a.remaining-1,0)})),1000);return ()=>clearInterval(id);},[eligible,expiry]);
  function pause(){pausedAttempt=attempt;go('mock-home',params)}
  function submit(){completedBoard=board;completedAttempt=answers;pausedAttempt=undefined;go('mock-review',merge(params,{answers}));}
  if(!eligible)return <MockUnavailable go={go} back={back} params={params} platform={platform}/>;
  return <View style={s.sessionWrap}><Page title="Timed sample" eyebrow={board==='WAEC'?'WAEC DESIGN SAMPLE':'JAMB FORMAT PREVIEW'} back={pause} footer={<View style={s.footerControls}>{index>0?<Pressable accessibilityRole="button" accessibilityLabel="Previous question" style={s.number} onPress={()=>setAttempt(a=>({...a,index:a.index-1}))}><Text style={s.letter}>‹</Text></Pressable>:null}<View style={s.flex}><Button label={expiry?'Review expired sample':index<questions.length-1?'Next question':'Review submission'} onPress={()=>expiry?submit():index<questions.length-1?setAttempt(a=>({...a,index:a.index+1})):setConfirm(true)} icon="arrow"/></View></View>}>
    <View style={s.sessionTop}><View style={s.flex}><Label color={C.blueDeep}>QUESTION {index+1} OF {questions.length}</Label><Body size={12}>{answered} of {questions.length} answered</Body></View><Timer remaining={remaining}/>{!expiry&&!confirm&&<Pressable accessibilityRole="button" accessibilityLabel={calculatorOpen?"Hide calculator":"Open calculator"} accessibilityState={{expanded:calculatorOpen}} onPress={()=>setCalculatorOpen(v=>!v)} style={[s.calcToggle,calculatorOpen&&{backgroundColor:C.softBlue}]}><Icon name="math" size={22} color={C.blueDeep}/><Text style={s.calcToggleText}>Calc</Text></Pressable>}</View>
    <Progress value={answered/questions.length*100}/>
    <QuestionHeading q={q} showTopic={false}/>
    {q.options.map((label,i)=><Option index={i} key={label} label={label} selected={answers[index]===i} onPress={expiry?undefined:()=>setAttempt(a=>({...a,answers:{...a.answers,[index]:i}}))}/>)}
    <View style={s.jumpArea}><Label>JUMP TO QUESTION</Label><View style={s.jump}>{questions.map((_,i)=>{const done=answers[i]!==undefined,here=i===index;return <Pressable key={i} accessibilityRole="button" accessibilityLabel={`Question ${i+1}${done?', answered':''}`} accessibilityState={{selected:here}} onPress={()=>setAttempt(a=>({...a,index:i}))} style={[s.number,done&&s.answeredIndex,here&&s.currentIndex]}><Text style={[s.letter,here&&{color:C.white}]}>{i+1}</Text>{done&&<Icon name="check" size={12} color={here?C.white:C.blueDeep}/>}</Pressable>})}<View style={s.flex}/>{!confirm&&<Pressable accessibilityRole="button" accessibilityLabel="Pause sample" style={s.pause} onPress={pause}><Icon name="clock" size={17} color={C.blueDeep}/><Body size={12} color={C.blueDeep}>Pause sample</Body></Pressable>}</View></View>
    {confirm?<Panel tone="blue"><Heading size="sm">Submit this sample?</Heading><Body>{answered} of {questions.length} answered. Answers are locked at submission.</Body><Button label="Submit and see worked answers" onPress={submit} icon="check"/><Button label="Keep reviewing" variant="ghost" onPress={()=>setConfirm(false)}/></Panel>:null}
  </Page>{!expiry&&!confirm&&calculatorOpen&&<View style={s.calcOverlay} pointerEvents="box-none"><Calculator close={()=>setCalculatorOpen(false)}/></View>}</View>;
}
function MockReview({go,back,params}:ScreenProps){
  const answers:Record<number,number>=params?.answers??completedAttempt??{0:2,1:1,2:1};
  const score=questions.filter((q,i)=>answers[i]===q.correct).length;
  return <Page title="Mock review" eyebrow="SAMPLE COMPLETE" back={back} footer={<Button label="View mock history" onPress={()=>go('mock-history',params)} icon="chart"/>}>
    <Panel tone="blue"><View style={s.inline}><Label color={C.blueDeep}>DEMO RESULT</Label><View style={s.flex}/><Icon name="chart" color={C.blueDeep}/></View><View style={s.stats}><Tile value={`${score}/3`} label="correct"/><Tile value={`${Math.round(score/3*100)}%`} label="sample score"/><Tile value={String(3-Object.keys(answers).length)} label="unanswered"/></View></Panel>
    <Label>WORKED ANSWERS</Label>
    {questions.map((q,i)=><View key={q.topic} style={s.reviewItem}><View style={s.cardTitle}><Label>{`0${i+1} · ${q.topic.toUpperCase()}`}</Label><Pill label={answers[i]===q.correct?'Correct':answers[i]===undefined?'Skipped':'Review'} tone={answers[i]===q.correct?'green':'orange'}/></View><Heading size="sm">{q.prompt}</Heading><Body size={13}>Your answer: {answers[i]===undefined?'Not answered':q.options[answers[i]]} · Correct: {q.options[q.correct]}</Body><Body color={C.ink}>{q.working}</Body></View>)}
    <Hint>{specimen}. No XP or mock attempt was used.</Hint>
  </Page>;
}
function MockHistory({go,back,params}:ScreenProps){
  const {allowed}=profile(params);
  const has=!!completedAttempt&&allowed.includes(completedBoard);
  const historyBoard=has?completedBoard:allowed.includes('JAMB')?'JAMB':allowed.includes('WAEC')?'WAEC':undefined;
  const score=has?questions.filter((q,i)=>completedAttempt![i]===q.correct).length:2;
  return <Page title="Mock history" eyebrow="PROGRESS LOG" subtitle="See what a saved result would look like." back={back}>
    <View style={s.section}><Label color={C.blueDeep}>DEMO HISTORY</Label><Heading size="md">Practice makes progress.</Heading><Body size={13}>Production history will show your past attempts when connected. This preview keeps changes only while it is open.</Body></View>
    {pausedAttempt&&allowed.includes(pausedAttempt.board)?<Row title={"Paused "+pausedAttempt.board+" sample"} subtitle={`${Object.keys(pausedAttempt.answers).length}/3 answered · In memory only`} icon="clock" onPress={()=>go('mock-session',merge(params,{board:pausedAttempt?.board,resume:true,selected:pausedAttempt?.selected}))}/>:null}
    <Label>{has?'THIS PREVIEW SESSION':'EXAMPLE RESULT'}</Label>
    {historyBoard?<Row title={historyBoard==='JAMB'?'JAMB-format Maths sample':'WAEC Maths design sample'} subtitle={has?'Just finished · 3 original questions':'Example only · 3 original questions'} icon="math" right={<Pill label={`${score}/3`} tone="green"/>} onPress={()=>go('mock-review',merge(params,{board:historyBoard,answers:has?completedAttempt:{0:2,1:1,2:1}}))}/>:<Body>No completed sample yet.</Body>}
    <Button label="Back to mock exams" variant="secondary" onPress={()=>go('mock-home',params)}/>
  </Page>;
}
function MockUnavailable({go,back,params}:ScreenProps){
  const board=boardOf(params?.board);
  const {allowed}=profile(params);
  return <Page title="Sample unavailable" eyebrow="AVAILABILITY CHECK" back={back} footer={<Button label="Try untimed practice" onPress={()=>go('practice',params)} icon="arrow"/>}>
    <Panel tone="orange"><View style={s.inline}><Icon name="warning" size={20} color="#9A5017"/><Label color="#9A5017">{allowed.includes(board)?'NO VERIFIED PAPER':'TRACK RESTRICTION'}</Label></View><Heading size="md">{allowed.includes(board)?`No complete ${board} sample for these subjects.`:`${board} isn't on this learner's eligible track.`}</Heading><Body>{allowed.includes(board)?'An unavailable or unchecked subject cannot start an exam. Your saved choices do not change.':'Choose an eligible board in onboarding before starting its sample.'}</Body></Panel>
    <Row title="No attempt used" subtitle="The free mock allowance is unchanged." icon="check"/>
    <Row title="Provider not connected" subtitle="No real-time ALOC inventory was checked." icon="shield"/>
    <Button label="Return to mock exams" variant="secondary" onPress={()=>go('mock-home',params)}/>
  </Page>;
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
export const examV3Screens:ScreenSpec[] = [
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
