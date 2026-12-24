import React, {useState} from 'react';
import {Pressable, StyleSheet, View} from 'react-native';
import {
  Body, Button, C, Field, Glass, Heading, Icon, Label, Page, Pill, Progress, Row,
  type ScreenProps, type ScreenSpec,
} from '../ui';

const baseSubjects = ['Use of English', 'Mathematics', 'Physics', 'Chemistry'];
const details: Record<string, { subtitle: string; icon: string; units: string[] }> = {
  'Use of English': {subtitle:'Comprehension, lexis and structure', icon:'english', units:['Comprehension', 'Lexis and structure', 'Oral forms']},
  'Mathematics': {subtitle:'Number bases, algebra and more', icon:'math', units:['Number bases', 'Algebraic expressions', 'Quadratic equations', 'Sequences and series', 'Probability']},
  'Physics': {subtitle:'Motion, electricity and waves', icon:'physics', units:['Measurement and units', 'Motion', 'Current electricity', 'Waves']},
  'Chemistry': {subtitle:'Matter, bonds and reactions', icon:'chemistry', units:['Atomic structure', 'Chemical bonding', 'Stoichiometry', 'Acids, bases and salts']},
  'Biology': {subtitle:'Living things and their environment', icon:'biology', units:['Cell structure', 'Nutrition', 'Ecology', 'Heredity']},
  'Economics': {subtitle:'Markets, resources and decisions', icon:'economics', units:['Scarcity and choice', 'Demand and supply', 'Production', 'Money and banking']},
};
const fallback = {subtitle:'Review your selected subject',icon:'book',units:['Study overview']};
const subjectAlias = (name:string) => {
  const n=name.toLowerCase();
  if (/mathematic|quantitative/.test(n)) return 'math';
  if (/physics/.test(n)) return 'physics';
  if (/chemistry/.test(n)) return 'chemistry';
  if (/biology|health/.test(n)) return 'biology';
  if (/english/.test(n)) return 'english';
  if (/economics/.test(n)) return 'economics';
  if (/government|civic|social studies|citizenship/.test(n)) return 'government';
  if (/geography/.test(n)) return 'geography';
  if (/commerce|business|account/.test(n)) return 'commerce';
  if (/computer|ict|data processing|technology|technical/.test(n)) return 'computer';
  if (/literature/.test(n)) return 'literature';
  if (/history|religious|^crs$|^irs$/.test(n)) return 'history';
  if (/agricultur/.test(n)) return 'agriculture';
  if (/art|design|drawing/.test(n)) return 'art';
  if (/music/.test(n)) return 'music';
  if (/language|french|arabic|hausa|igbo|yoruba/.test(n)) return 'language';
  if (/science|home economics/.test(n)) return 'science';
  return 'book';
};
const subjectData = (name: string) => details[name] || (name === 'English Language'
  ? {...details['Use of English'],subtitle:'Reading, grammar and writing'}
  : {...fallback,icon:subjectAlias(name)});
const subjectTone = (name: string) => ['math','physics','commerce','economics','geography'].includes(subjectData(name).icon)
  ? 'orange' : ['biology','science','agriculture','chemistry'].includes(subjectData(name).icon) ? 'green' : undefined;
const isSchool = (p: ScreenProps) => p.params?.track === 'school';
const examLabel = (p: ScreenProps) => p.params?.track === 'exam'
  ? ((Array.isArray(p.params?.exams) && p.params.exams.length ? p.params.exams.join(' / ') : 'EXAM') + ' PREP')
  : 'UTME PREP';
const allowsMocks = (p: ScreenProps) => {
  if (!isSchool(p)) return true;
  const grade = String(p.params?.grade || p.params?.classLevel || '').toUpperCase().replace(/\s+/g,'');
  const boards=Array.isArray(p.params?.exams)?p.params.exams.map((exam:unknown)=>String(exam).toUpperCase()):[];
  return (grade === 'JSS3' && boards.includes('BECE')) || (grade === 'SS3' && boards.some((exam:string)=>['WAEC','NECO'].includes(exam)));
};
const subjectsFor = (p: ScreenProps): string[] =>
  Array.isArray(p.params?.subjects) && p.params.subjects.length
    ? p.params.subjects.filter((s: unknown): s is string => typeof s === 'string')
    : isSchool(p) ? ['English Language', 'Mathematics', 'Biology', 'Economics'] : baseSubjects;
const subjectOf = (p: ScreenProps) => typeof p.params?.subject === 'string' ? p.params.subject : 'Mathematics';
const topicOf = (p: ScreenProps) => typeof p.params?.topic === 'string' ? p.params.topic : 'Number bases';

function LinkCard({title, subtitle, icon, onPress}: {title:string;subtitle:string;icon:string;onPress:()=>void}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onPress} style={({pressed})=>[s.actionTile,{opacity:pressed?.78:1}]}><Glass style={s.linkCard}>
    <View style={s.actionIcon}><Icon name={icon} size={18} color={C.blue}/></View>
    <View style={s.actionText}><Heading size="sm">{title}</Heading><Body size={11} color={C.muted}>{subtitle}</Body></View>
  </Glass></Pressable>;
}
function StudyHeader({title, right}: {title:string;right?:React.ReactNode}) {
  return <View style={s.sectionHeader}><Heading size="md">{title}</Heading>{right}</View>;
}
function CompactSubject({name,selected,onPress}:{name:string;selected:boolean;onPress:()=>void}) {
  const tone=subjectTone(name);
  return <Pressable accessibilityRole="button" accessibilityLabel={'Select '+name} accessibilityState={{selected}} onPress={onPress} style={({pressed})=>[v3.subjectOption,selected&&v3.subjectSelected,pressed&&{opacity:.72}]}>
    <View style={[v3.subjectMark,{backgroundColor: tone==='green'?C.softGreen:tone==='orange'?C.softOrange:C.softBlue}]}>
      <Icon name={subjectData(name).icon} color={tone==='green'?C.green:tone==='orange'?'#9A5017':C.blueDeep} size={20}/>
    </View>
    <Body color={selected?C.blueDeep:C.ink} size={12} style={{flex:1,fontWeight:'800'}}>{name}</Body>
    {selected&&<Icon name="check" color={C.blueDeep} size={15}/>}
  </Pressable>;
}
function CompactTool({name,icon,onPress}:{name:string;icon:string;onPress:()=>void}){
  return <Pressable accessibilityRole="button" accessibilityLabel={name} onPress={onPress} style={({pressed})=>[v3.tool,pressed&&{opacity:.68}]}>
    <View style={v3.toolMark}><Icon name={icon} size={22} color={C.blueDeep}/></View>
    <Body color={C.ink} size={12} style={{fontWeight:'700',textAlign:'center'}}>{name}</Body>
  </Pressable>;
}
function TopicPath({subject,units,onSelect}:{subject:string;units:string[];onSelect:(topic:string)=>void}) {
  return <View accessibilityLabel={subject+' sample topics'} style={{gap:0}}>
    {units.map((topic,i)=>{
      const sample=subject==='Mathematics'&&topic==='Number bases';
      return <Pressable key={topic} accessibilityRole="button" accessibilityLabel={topic+(sample?' · Worked sample':' · Outline preview')} onPress={()=>onSelect(topic)} style={({pressed})=>[v3.pathRow,pressed&&{backgroundColor:C.softBlue}]}>
        <View style={v3.pathRail}>
          {i!==units.length-1&&<View pointerEvents="none" style={v3.pathLine}/>}
          <View style={[v3.pathNode,sample&&v3.pathNodeActive]}><Icon name={sample?'play':subjectData(subject).icon} size={sample?17:16} color={sample?C.white:C.muted}/></View>
        </View>
        <View style={{flex:1,minWidth:0,gap:4,paddingVertical:4}}><Heading size="sm">{topic}</Heading><Body size={12}>{sample?'Worked example + quick check':'Topic outline preview'}</Body></View>
        <View style={{alignItems:'flex-end',gap:3}}><Body size={11} color={sample?C.blueDeep:C.muted} style={{fontWeight:'700'}}>{sample?'Start':'Explore'}</Body><Icon name="chevron" size={14} color={C.muted}/></View>
      </Pressable>;
    })}
  </View>;
}
function Home(p: ScreenProps) {
  const school = isSchool(p), selected=subjectsFor(p), hasMath=selected.includes('Mathematics'), first=selected[0]||'Use of English';
  const exam = school ? String(p.params?.grade || p.params?.classLevel || 'SS3') + ' STUDY' : examLabel(p);
  return <Page eyebrow={exam+' · STUDENT HOME'} title="Hey, Ada 👋🏽" subtitle="One topic today goes a long way.">
    <View style={v3.stats} accessibilityLabel="Fictional dashboard progress">
      {([{label:'STREAK',value:'4 days',icon:'flame',color:C.orange},{label:'THIS WEEK',value:'3 topics',icon:'calendar',color:C.blue},{label:'ACCURACY',value:'75%',icon:'target',color:C.green}]).map((x,i)=><View key={x.label} style={[v3.statCell,i!==0&&v3.statBorder]}><Icon name={x.icon} size={16} color={x.color}/><Heading size="sm">{x.value}</Heading><Label style={{fontSize:9,letterSpacing:0.35}}>{x.label}</Label></View>)}
    </View>
    <View style={v3.resume}>
      <Label color={C.blueDeep}>CONTINUE LEARNING</Label>
      <View style={{flexDirection:'row',alignItems:'center',gap:9}}>
        <View style={v3.resumeIcon}><Icon name={subjectData(hasMath?'Mathematics':first).icon} size={24} color={C.blueDeep}/></View>
        <View style={{flex:1,gap:3,minWidth:0}}><Heading size="md">{hasMath?'Number bases':first}</Heading><Body size={12}>{hasMath?'Mathematics · Step 2 of 3':'Choose your next topic.'}</Body></View>
      </View>
      {hasMath&&<Progress value={2/3}/>}
      <Button label={hasMath?'Resume lesson':'Open subject'} icon="arrow" onPress={()=>hasMath?p.go('lesson',{resumeStep:1}):p.go('subject',{subject:first})}/>
    </View>
    <StudyHeader title="Quick actions"/>
    <View style={v3.actions}>
      <Pressable accessibilityRole="button" accessibilityLabel="Practice" onPress={()=>p.go('practice')} style={({pressed})=>[v3.action,pressed&&{opacity:.68}]}><Icon name="target" size={23} color={C.blueDeep}/><View style={{flex:1,gap:3}}><Heading size="sm">Practice</Heading><Body size={11}>Quick questions</Body></View></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={allowsMocks(p)?'Timed mock':'Timetable'} onPress={()=>p.go(allowsMocks(p)?'mock-home':'timetable')} style={({pressed})=>[v3.action,pressed&&{opacity:.68}]}><Icon name={allowsMocks(p)?'clock':'calendar'} size={23} color={C.blueDeep}/><View style={{flex:1,gap:3}}><Heading size="sm">{allowsMocks(p)?'Timed mock':'Timetable'}</Heading><Body size={11}>{allowsMocks(p)?'Check availability':'Plan study time'}</Body></View></Pressable>
    </View>
    <StudyHeader title="Study tools" right={<Pressable accessibilityRole="button" accessibilityLabel="All study tools and account" onPress={()=>p.go('more')} style={s.seeAll}><Body color={C.blueDeep} size={12}>See all</Body><Icon name="chevron" size={14} color={C.blueDeep}/></Pressable>}/>
    <View style={v3.toolGrid}>
      <CompactTool name="Timetable" icon="calendar" onPress={()=>p.go('timetable')}/>
      <CompactTool name="Progress" icon="chart" onPress={()=>p.go('progress')}/>
      <CompactTool name="Leaderboard" icon="trophy" onPress={()=>p.go('leaderboard')}/>
    </View>
    {school&&<Row title="Homework" icon="book" subtitle="School activities" onPress={()=>p.go('homework')}/>}
    <Body size={11}>Fictional dashboard data for this design preview.</Body>
  </Page>;
}
function Learn(p: ScreenProps) {
  const available=subjectsFor(p);
  const initial=available.includes('Mathematics')?'Mathematics':available[0]||'Use of English';
  const [choice,setChoice]=useState(initial);
  const subject=available.includes(choice)?choice:initial, data=subjectData(subject);
  const hasSample=subject==='Mathematics';
  return <Page title="Learn" eyebrow={isSchool(p)?'CLASSROOM':examLabel(p)} subtitle="Choose a subject and follow its learning path.">
    <StudyHeader title="Your subjects" right={<Pressable accessibilityRole="button" accessibilityLabel="Browse subjects" onPress={()=>p.go('subjects')} style={s.seeAll}><Body color={C.blueDeep} size={12} style={{fontWeight:'700'}}>Browse all</Body><Icon name="chevron" color={C.blueDeep} size={15}/></Pressable>}/>
    <View style={v3.subjectGrid}>
      {available.map(name=><View key={name} style={{width:'48%',flexGrow:1}}><CompactSubject name={name} selected={subject===name} onPress={()=>setChoice(name)}/></View>)}
    </View>
    <View style={v3.resume}>
      <View style={{flexDirection:'row',alignItems:'center',gap:8}}>
        <Icon name={data.icon} color={C.blueDeep} size={19}/><Label color={C.blueDeep}>{subject.toUpperCase()}</Label>
      </View>
      <Heading size="md">{hasSample?'Number bases':'Start with '+data.units[0]}</Heading>
      <Body size={12}>{hasSample?'8-minute worked example · Sample lesson':'Topic outline preview'}</Body>
      <Button label={hasSample?'Resume lesson':'Open first topic'} icon="arrow" onPress={()=>hasSample?p.go('lesson',{resumeStep:1}):p.go('topic',{subject,topic:data.units[0]})}/>
    </View>
    <StudyHeader title="Topic path"/>
    <TopicPath subject={subject} units={data.units.slice(0,3)} onSelect={topic=>p.go('topic',{subject,topic})}/>
    <Pressable accessibilityRole="button" accessibilityLabel={'See all '+subject+' topics'} onPress={()=>p.go('subject',{subject})} style={v3.textAction}><Body size={13} color={C.blueDeep} style={{fontWeight:'700'}}>See all {subject} topics</Body><Icon name="chevron" size={15} color={C.blueDeep}/></Pressable>
    <StudyHeader title="Get unstuck"/>
    <Row title="AI tutor" subtitle="A guided example with working" icon="spark" onPress={()=>p.go('tutor')}/>
    <Row title="Essay coach" subtitle="Preview feedback on a sample" icon="book" onPress={()=>p.go('essay')}/>
    {isSchool(p)&&<Row title="Homework" subtitle="View your class activities" icon="calendar" onPress={()=>p.go('homework')}/>}
  </Page>;
}

function Subjects(p: ScreenProps) {
  const [query,setQuery] = useState('');
  const school = isSchool(p);
  const shown = subjectsFor(p).filter(x => x.toLowerCase().includes(query.trim().toLowerCase()));
  return <Page title="Your subjects" eyebrow={school ? 'CLASSROOM' : examLabel(p)} subtitle={school ? 'Subjects selected for your class.' : p.params?.track === 'exam' ? 'Your selected exam subjects.' : 'Your selected subjects for JAMB.'} back={p.back}>
    <Field label="Find a subject" placeholder="Search your subjects…" value={query} onChangeText={setQuery}/>
    <Label>{shown.length} {shown.length===1?'SUBJECT':'SUBJECTS'}</Label>
    <View style={v3.list}>
      {shown.map((subject,i)=><Pressable key={subject} accessibilityRole="button" accessibilityLabel={subject} onPress={()=>p.go('subject',{subject})} style={({pressed})=>[v3.listItem,i!==shown.length-1&&v3.listDivider,pressed&&{backgroundColor:C.softBlue}]}>
        <View style={[s.miniIcon,subjectTone(subject)==='green'&&{backgroundColor:C.softGreen},subjectTone(subject)==='orange'&&{backgroundColor:C.softOrange}]}><Icon name={subjectData(subject).icon} size={20} color={subjectTone(subject)==='green'?C.green:subjectTone(subject)==='orange'?'#9A5017':C.blueDeep}/></View>
        <View style={s.subjectText}><Heading size="sm">{subject}</Heading><Body size={12}>{subjectData(subject).subtitle}</Body></View>
        <Icon name="chevron" size={16} color={C.muted}/>
      </Pressable>)}
    </View>
    {!shown.length&&<View style={v3.notice}><Icon name="search" size={23} color={C.muted}/><Heading size="sm">No matching subjects</Heading><Body size={13}>Try a shorter search.</Body></View>}
  </Page>;
}

function Subject(p: ScreenProps) {
  const subject=subjectOf(p), d=subjectData(subject), sample=subject==='Mathematics';
  return <Page title={subject} eyebrow="SUBJECT · DESIGN PREVIEW" subtitle={d.subtitle} back={p.back}>
    <View style={v3.resume}>
      <View style={{flexDirection:'row',alignItems:'center',gap:9}}>
        <View style={v3.resumeIcon}><Icon name={d.icon} color={C.blueDeep} size={24}/></View>
        <View style={{flex:1,minWidth:0,gap:3}}><Label color={C.blueDeep}>SUGGESTED NEXT TOPIC</Label><Heading size="md">{d.units[0]}</Heading></View>
      </View>
      <Body size={13}>{sample?'Learn place value in binary, then answer a quick check.':'Explore a sample topic outline in this design preview.'}</Body>
      <Button label={sample?'Continue Number bases':'Open first topic'} icon="arrow" onPress={()=>p.go('topic',{subject,topic:d.units[0]})}/>
    </View>
    <StudyHeader title="Topics" right={<Pill tone="neutral" label={d.units.length+' sample topics'}/>}/>
    <Body size={12}>Open any topic. This path does not lock later topics or represent saved completion.</Body>
    <TopicPath subject={subject} units={d.units} onSelect={topic=>p.go('topic',{subject,topic})}/>
  </Page>;
}

function Topic(p: ScreenProps) {
  const subject=subjectOf(p), topic=topicOf(p), sample=subject==='Mathematics'&&topic==='Number bases';
  const objectives=['Read the base written beside a number.','Find the value of each position.','Add place values to convert to base ten.'];
  return <Page title={topic} eyebrow={subject.toUpperCase()} subtitle={sample?'From place values to base-ten answers.':'An outline for your selected topic.'} back={p.back}>
    <View style={v3.section}>
      <View style={s.inline}><View style={s.miniIcon}><Icon name={subjectData(subject).icon} size={20}/></View><Heading size="md">{sample?'What you’ll learn':'Study this topic'}</Heading></View>
      {sample?objectives.map((objective,i)=><View key={objective} style={v3.objective}><View style={v3.stepNumber}><Body size={13} color={C.blueDeep} style={{fontWeight:'800'}}>{i+1}</Body></View><Body size={15} style={{flex:1}}>{objective}</Body></View>):<Body>This route previews the topic layout. Only Number bases includes a worked sample in this prototype.</Body>}
    </View>
    <View style={v3.resume}>
      <Label color={C.blueDeep}>{sample?'WORKED LESSON · 8 MIN':'WORKED SAMPLE PREVIEW'}</Label>
      {sample&&<Heading size="md">Binary to decimal</Heading>}
      <Body size={13}>{sample?'Follow a worked example, then test what you know.':'Preview the existing Number bases example.'}</Body>
      <Button label={sample?'Binary to decimal':'Preview a worked lesson'} icon="arrow" onPress={()=>p.go('lesson')}/>
    </View>
    <View style={v3.list}>
      {sample&&<View style={v3.listDivider}><Row title="Quick check" subtitle="Original practice question · 2 min" icon="check" onPress={()=>p.go('lesson-check')}/></View>}
      <Row title="Ask the tutor" subtitle="Preview a guided example" icon="spark" onPress={()=>p.go('tutor')}/>
    </View>
  </Page>;
}

function Lesson(p: ScreenProps) {
  const [step,setStep] = useState(p.params?.resumeStep === 1 ? 1 : 0);
  const steps = [
    {title:'Assign place values',text:'Start at the right. The powers of 2 begin at 2⁰, then increase as you move left.',formula:'32   16   8   4   2   1'},
    {title:'Multiply each digit',text:'Match the digits of 101101₂ to their place values. A zero contributes nothing.',formula:'32 + 0 + 8 + 4 + 0 + 1'},
    {title:'Add the contributions',text:'The nonzero values add up to 45. The base-ten answer is 45₁₀.',formula:'101101₂ = 45₁₀'},
  ];
  const active=steps[step];
  return <Page title="Binary to decimal" eyebrow="MATHEMATICS / NUMBER BASES" subtitle="A worked example, one step at a time." back={p.back}
    footer={<Button label={step === 2 ? 'Try the quick check' : 'Next step'} icon="arrow" onPress={() => step===2 ? p.go('lesson-check') : setStep(step+1)}/>}>
    <View style={v3.stepHeader}><Label color={C.blueDeep}>{'STEP '+(step+1)+' OF 3'}</Label><Body size={12}>Worked example</Body></View>
    <Progress value={(step+1)/3}/>
    <View style={v3.formulaPanel}>
      <Label color={C.blueDeep}>CONVERT TO BASE TEN</Label>
      <Heading size="xl" color={C.ink} style={{textAlign:'center'}}>101101₂</Heading>
      <Body size={13} style={{textAlign:'center'}}>Each position is a different power of two.</Body>
    </View>
    <View style={v3.section}>
      <Heading size="md">{active.title}</Heading>
      <Body size={15}>{active.text}</Body>
      <View style={v3.mathLine}><Heading size="sm" color={C.blueDeep} style={{textAlign:'center'}}>{active.formula}</Heading></View>
    </View>
    {step>0&&<Pressable accessibilityRole="button" accessibilityLabel="Previous step" onPress={()=>setStep(step-1)} style={v3.textAction}><Icon name="back" color={C.blueDeep} size={16}/><Body color={C.blueDeep} size={13} style={{fontWeight:'700'}}>Previous step</Body></Pressable>}
  </Page>;
}

function QuickCheck(p: ScreenProps) {
  const [selected,setSelected]=useState<number|null>(null),[submitted,setSubmitted]=useState(false);
  const correct=selected===1;
  return <Page title="Quick check" eyebrow="NUMBER BASES" subtitle="Original AeroLearn practice · Not an official exam item" back={p.back}
    footer={<Button label={submitted?'Back to learning':'Check answer'} disabled={selected===null} onPress={()=>submitted?p.go('learn'):setSubmitted(true)}/>}>
    <View style={v3.stepHeader}><Label color={C.blueDeep}>QUESTION 1 OF 1</Label><Body size={12}>Practice</Body></View>
    <View style={v3.question}>
      <Heading size="md">What is 1101₂ in base ten?</Heading>
      <Body size={14}>Choose one answer.</Body>
    </View>
    {[11,13,14,15].map((answer,i)=>{
      const right=submitted&&i===1, wrong=submitted&&selected===i&&i!==1, active=i===selected;
      return <Pressable key={answer} accessibilityRole="radio" accessibilityLabel={String(answer)} accessibilityState={{selected:active,checked:active,disabled:submitted}} aria-checked={active} aria-disabled={submitted} disabled={submitted} onPress={()=>setSelected(i)}
        style={[v3.answer,active&&v3.answerSelected,right&&{backgroundColor:C.softGreen,borderColor:C.green},wrong&&{backgroundColor:'#FFF1EE',borderColor:C.red}]}>
        <View style={[v3.answerLetter,active&&{backgroundColor:C.softBlue},right&&{backgroundColor:C.white},wrong&&{backgroundColor:C.white}]}><Body color={right?C.green:wrong?C.red:C.blueDeep} size={13} style={{fontWeight:'800'}}>{String.fromCharCode(65+i)}</Body></View>
        <Heading size="sm">{answer}</Heading>
        <View style={{marginLeft:'auto',flexDirection:'row',alignItems:'center',gap:6}}>
          {right?<><Body size={11} color={C.green}>Correct</Body><Icon name="check" color={C.green} size={20}/></>:wrong?<><Body size={11} color={C.red}>Your answer</Body><Icon name="close" color={C.red} size={18}/></>:<View style={[v3.radio,active&&v3.radioActive]}>{active&&<View style={v3.radioDot}/>}</View>}
        </View>
      </Pressable>;
    })}
    {submitted&&<View style={[v3.feedback,correct&&{borderLeftColor:C.green,backgroundColor:C.softGreen}]}>
      <Label color={correct?C.green:'#9A5017'}>{correct?'CORRECT':'LET’S WORK IT OUT'}</Label>
      <Heading size="sm">{correct?'Nice work.':'The answer is 13.'}</Heading>
      <Body size={14}>Read the place values from left to right: 8, 4, 2, 1. Add the values with a digit of 1: 8 + 4 + 1 = 13.</Body>
    </View>}
  </Page>;
}

function Tutor(p: ScreenProps) {
  const [question,setQuestion]=useState(''),[message,setMessage]=useState('');
  const [example,setExample]=useState(false);
  return <Page title="AI tutor" eyebrow="STUDY SUPPORT" subtitle="Demo conversation · No messages are sent." back={p.back}
    footer={<View style={{gap:8}}><Field label="Try a question" placeholder="Ask about a step…" value={question} onChangeText={setQuestion}/><Button label="Preview send" icon="message" disabled={!question.trim()} onPress={()=>{setMessage(question);setQuestion('');}}/></View>}>
    <View style={s.inline}><Pill label="DESIGN PREVIEW" tone="blue"/><Body size={13}>Mathematics</Body></View>
    <View style={v3.questionBubble}>
      <Label color={C.blueDeep}>YOU</Label><Body size={15} color={C.ink}>Why do binary place values double?</Body>
    </View>
    <View style={v3.section}>
      <View style={s.inline}><View style={s.miniIcon}><Icon name="spark" color={C.blue} size={18}/></View><Heading size="sm">AeroLearn tutor</Heading></View>
      <Body size={15}>Binary is base 2. Each time you move one position left, you multiply the place value by 2.</Body>
      <View style={v3.mathLine}><Heading size="sm" color={C.blueDeep}>1 → 2 → 4 → 8</Heading></View>
      <Body size={14}>Try 101₂: use the 4 and the 1, skip the 2. The total is 5.</Body>
      <Pressable accessibilityRole="button" accessibilityLabel={example?'Hide another example':'Show another example'} onPress={()=>setExample(!example)} style={v3.textAction}><Icon name={example?'close':'plus'} size={17} color={C.blueDeep}/><Body color={C.blueDeep} style={{fontWeight:'700'}} size={13}>{example?'Hide another example':'Show another example'}</Body></Pressable>
    </View>
    {example&&<View style={v3.notice}><Label color={C.blueDeep}>PREWRITTEN EXAMPLE</Label><Body size={15}>111₂ uses all three places: 4 + 2 + 1 = 7.</Body></View>}
    {message&&<View style={v3.notice}><Label>LOCAL PREVIEW</Label><Body>Your question stays on this screen. No AI reply is generated in the prototype.</Body></View>}
  </Page>;
}

function Essay(p: ScreenProps) {
  const sample='A school garden can help students understand science. It also teaches teamwork when classes share the work.';
  const [draft,setDraft]=useState(''), [feedback,setFeedback]=useState(false);
  return <Page title="Essay coach" eyebrow="WRITING PRACTICE" subtitle="Feedback preview · Not an official grade." back={p.back}>
    <View style={v3.section}>
      <Label color={C.blueDeep}>WRITING PROMPT</Label>
      <Heading size="md">Should schools grow their own gardens?</Heading>
      <Body size={14}>Give a clear position, one reason and a specific example.</Body>
    </View>
    <Field label="Your practice paragraph" placeholder="Write your opening…" value={draft} onChangeText={setDraft}/>
    <Pressable accessibilityRole="button" accessibilityLabel="Load sample paragraph" onPress={()=>{setDraft(sample);setFeedback(false);}} style={v3.textAction}><Icon name="document" color={C.blueDeep} size={17}/><Body color={C.blueDeep} size={13} style={{fontWeight:'700'}}>Load sample paragraph</Body></Pressable>
    <Button label={feedback?'Hide sample feedback':'View sample feedback'} icon="spark" onPress={()=>setFeedback(!feedback)}/>
    {feedback&&<View style={v3.notice}>
      <Label color={C.blueDeep}>PREWRITTEN FEEDBACK</Label>
      <Heading size="sm">Clear opening</Heading>
      <Body size={15}>The sample gives two concrete reasons. Build on them with a specific example, such as measuring plant growth in a Biology lesson.</Body>
      <Body size={12}>Feedback is for the sample, not your draft. No essay is uploaded.</Body>
    </View>}
  </Page>;
}

function Homework(p: ScreenProps) {
  const [filter,setFilter]=useState<'assigned'|'done'>('assigned'),[detail,setDetail]=useState(false);
  const unavailable=p.params?.track==='jamb'||p.params?.track==='exam';
  return <Page title="Homework" eyebrow="SCHOOL ACTIVITIES" subtitle={unavailable?'Not part of your exam-only track.':'Fictional classroom · SS3 Mathematics'} back={p.back}>
    {unavailable?<View style={v3.section}>
      <Pill label="EXAM-ONLY TRACK" tone="blue"/><Heading size="md">Keep your focus on exam prep.</Heading>
      <Body>School homework does not appear on your JAMB dashboard.</Body><Button label="Open exam practice" onPress={()=>p.go('practice')}/>
    </View>:<>
      <View style={v3.segmentRow}>
        {([{id:'assigned',name:'Assigned'},{id:'done',name:'Completed'}] as const).map(tab=><Pressable accessibilityRole="button" accessibilityLabel={tab.name} accessibilityState={{selected:filter===tab.id}} key={tab.id} onPress={()=>{setFilter(tab.id);setDetail(false);}} style={[v3.segmentTab,filter===tab.id&&v3.segmentActive]}><Body color={filter===tab.id?C.blueDeep:C.muted} size={14} style={{fontWeight:'700'}}>{tab.name}</Body></Pressable>)}
      </View>
      <View style={v3.section}>
        <View style={s.inline}><View style={s.miniIcon}><Icon name={filter==='assigned'?'book':'check'} color={filter==='assigned'?C.blueDeep:C.green} size={20}/></View><Pill label={filter==='assigned'?'ASSIGNED ACTIVITY':'COMPLETED EXAMPLE'} tone={filter==='assigned'?'orange':'green'}/></View>
        <Heading size="md">{filter==='assigned'?'Number bases: quick review':'Linear equations: recap'}</Heading>
        <Body size={14}>{filter==='assigned'?'Sample due date: Friday · 5 min':'Sample result: 4 of 5 correct'}</Body>
        <Button label={detail?'Hide details':'View details'} onPress={()=>setDetail(!detail)}/>
        {detail&&<View style={v3.notice}><Body size={15}>{filter==='assigned'?'Convert binary numbers to base ten. Show your place values before adding.':'You correctly isolated the unknown in four of the five sample questions.'}</Body></View>}
      </View>
      <Body size={13}>Design preview only. No teacher or classroom is connected.</Body>
    </>}
  </Page>;
}

const v3=StyleSheet.create({
  list:{backgroundColor:C.white,borderWidth:1,borderColor:C.line,borderRadius:16,overflow:'hidden',paddingHorizontal:11},
  listItem:{flexDirection:'row',gap:10,alignItems:'center',paddingVertical:10,minHeight:60},
  listDivider:{borderBottomWidth:1,borderBottomColor:'#E7EDF6'},
  notice:{backgroundColor:'#F0F4FB',borderRadius:15,padding:13,gap:7},
  section:{gap:10,paddingVertical:9},
  objective:{flexDirection:'row',gap:10,alignItems:'center',minHeight:44},
  stepNumber:{height:30,width:30,borderRadius:15,backgroundColor:C.softBlue,alignItems:'center',justifyContent:'center'},
  stepHeader:{flexDirection:'row',justifyContent:'space-between',alignItems:'center'},
  formulaPanel:{backgroundColor:'#F0F4FB',borderRadius:16,paddingHorizontal:16,paddingVertical:14,alignItems:'center',gap:6},
  mathLine:{backgroundColor:'#EDF2FB',padding:12,borderRadius:12,alignItems:'center',justifyContent:'center'},
  question:{paddingVertical:5,gap:7},
  answer:{minHeight:54,borderWidth:1,borderColor:C.line,borderRadius:14,backgroundColor:C.white,flexDirection:'row',alignItems:'center',gap:13,paddingHorizontal:12,paddingVertical:7},
  answerSelected:{borderColor:C.blue,backgroundColor:'#EEF3FF'},
  answerLetter:{width:31,height:31,borderRadius:10,backgroundColor:'#F1F4FA',alignItems:'center',justifyContent:'center'},
  radio:{width:19,height:19,borderRadius:10,borderWidth:1.5,borderColor:'#ADBBD2',justifyContent:'center',alignItems:'center'},
  radioActive:{borderColor:C.blue},
  radioDot:{width:9,height:9,borderRadius:5,backgroundColor:C.blue},
  feedback:{backgroundColor:'#FFF3E9',borderLeftWidth:3,borderLeftColor:C.orange,borderRadius:12,padding:11,gap:5},
  questionBubble:{backgroundColor:'#EAF0FF',alignSelf:'flex-end',maxWidth:'91%',borderRadius:17,padding:13,gap:5},
  segmentRow:{flexDirection:'row',backgroundColor:'#EDF1F7',borderRadius:14,padding:4,gap:4},
  segmentTab:{flex:1,minHeight:44,borderRadius:10,alignItems:'center',justifyContent:'center'},
  segmentActive:{backgroundColor:C.white,borderWidth:1,borderColor:C.line},

  stats:{flexDirection:'row',alignItems:'center',paddingVertical:8,borderBottomWidth:1,borderBottomColor:C.line},
  statCell:{flex:1,minWidth:0,alignItems:'center',gap:4,paddingHorizontal:3},
  statBorder:{borderLeftWidth:1,borderLeftColor:C.line},
  resume:{backgroundColor:'#F0F4FB',borderRadius:20,padding:13,gap:10,borderWidth:1,borderColor:'#E1E8F4'},
  resumeIcon:{height:42,width:42,backgroundColor:C.softBlue,borderRadius:13,alignItems:'center',justifyContent:'center'},
  actions:{flexDirection:'row',gap:10},
  action:{flex:1,minWidth:0,minHeight:66,borderWidth:1,borderColor:C.line,borderRadius:16,padding:10,gap:9,alignItems:'center',flexDirection:'row',backgroundColor:C.white},
  toolGrid:{flexDirection:'row',gap:8},
  tool:{flex:1,minWidth:0,minHeight:72,alignItems:'center',justifyContent:'flex-start',gap:7,paddingVertical:3},
  toolMark:{width:39,height:39,borderRadius:13,backgroundColor:C.softBlue,alignItems:'center',justifyContent:'center'},
  subjectGrid:{flexDirection:'row',flexWrap:'wrap',gap:8},
  subjectOption:{minHeight:54,flexDirection:'row',alignItems:'center',gap:7,paddingHorizontal:8,paddingVertical:6,borderRadius:15,borderWidth:1,borderColor:C.line,backgroundColor:C.white},
  subjectSelected:{backgroundColor:'#E9F0FF',borderColor:'#8EA7F5'},
  subjectMark:{width:31,height:31,borderRadius:10,alignItems:'center',justifyContent:'center'},
  textAction:{minHeight:44,flexDirection:'row',alignItems:'center',gap:5,justifyContent:'flex-start'},
  pathRow:{flexDirection:'row',gap:11,alignItems:'center',minHeight:66,paddingHorizontal:2,borderRadius:12},
  pathRail:{alignSelf:'stretch',width:46,position:'relative',alignItems:'center',paddingTop:12},
  pathLine:{position:'absolute',top:36,bottom:-12,left:22,width:2,backgroundColor:'#DDE5F0'},
  pathNode:{width:38,height:38,borderRadius:19,borderWidth:2,borderColor:'#D5E1F2',backgroundColor:C.white,alignItems:'center',justifyContent:'center'},
  pathNodeActive:{backgroundColor:C.blue,borderColor:C.blue},
});
const s=StyleSheet.create({
  hero:{gap:5,padding:11,overflow:'hidden',position:'relative'},
  heroLabel:{flexDirection:'row',alignItems:'center',gap:6},
  heroOrbit:{position:'absolute',right:-48,top:-62,width:192,height:192,borderRadius:96,borderWidth:23,borderColor:'rgba(154,185,255,0.16)'},
  heroMeter:{marginTop:1,marginBottom:1},
  heroBottom:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8},
  heroAction:{minHeight:44,backgroundColor:'#F5F8FF',borderRadius:20,flexDirection:'row',alignItems:'center',paddingHorizontal:14,gap:8},
  statStrip:{flexDirection:'row',gap:8},
  stat:{flex:1,minWidth:0,gap:2,paddingHorizontal:8,paddingVertical:7,borderRadius:18},
  sectionHeader:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',marginTop:5},
  miniIcon:{width:35,height:35,alignItems:'center',justifyContent:'center',borderRadius:13,backgroundColor:'#E6EDFF'},
  actionGrid:{flexDirection:'row',gap:8},
  actionTile:{flex:1,minWidth:0},
  linkCard:{minHeight:63,minWidth:0,gap:7,paddingVertical:8,paddingHorizontal:8,borderRadius:18,flexDirection:'row',alignItems:'center'},
  actionIcon:{width:30,height:30,borderRadius:11,backgroundColor:'#E4EDFF',alignItems:'center',justifyContent:'center'},
  actionText:{flex:1,minWidth:0,gap:1},
  seeAll:{minHeight:44,flexDirection:'row',alignItems:'center',gap:3,paddingHorizontal:4},
  card:{gap:10},
  subjectCard:{flexDirection:'row',alignItems:'center',gap:10,minHeight:72},
  subjectText:{flex:1,minWidth:0,gap:4},
  inline:{flexDirection:'row',gap:10,alignItems:'center',flexWrap:'wrap'},
  math:{padding:12,borderRadius:16,backgroundColor:'#EAF0FF'},
  rightBubble:{marginLeft:35,gap:8},
  choice:{backgroundColor:'rgba(255,255,255,0.76)',minHeight:55,borderRadius:17,borderWidth:1,borderColor:'#D8E1F4',flexDirection:'row',alignItems:'center',gap:12,paddingHorizontal:12,paddingVertical:8},
  chosen:{borderColor:'#4E70E5',backgroundColor:'#E8EFFF'},
  choiceEnd:{marginLeft:'auto'},
  segment:{flex:1,minHeight:44,alignItems:'center',justifyContent:'center',borderRadius:17,borderColor:'#D8E1F4',borderWidth:1,backgroundColor:'rgba(255,255,255,0.76)'},
});

export const learnV3Screens: ScreenSpec[]=[
  {id:'home',title:'Student home',component:Home},
  {id:'learn',title:'Learn',component:Learn},
  {id:'subjects',title:'Your subjects',component:Subjects},
  {id:'subject',title:'Subject details',component:Subject},
  {id:'topic',title:'Topic overview',component:Topic},
  {id:'lesson',title:'Worked lesson',component:Lesson},
  {id:'lesson-check',title:'Lesson quick check',component:QuickCheck},
  {id:'tutor',title:'AI tutor',component:Tutor},
  {id:'essay',title:'Essay coach',component:Essay},
  {id:'homework',title:'Homework',component:Homework},
];
