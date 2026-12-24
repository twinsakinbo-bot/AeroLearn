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
function Home(p: ScreenProps) {
  const school = isSchool(p);
  const exam = school ? String(p.params?.grade || p.params?.classLevel || 'SS3') + ' STUDY' : examLabel(p);
  const hasMath = subjectsFor(p).includes('Mathematics');
  const first = subjectsFor(p)[0] || 'Use of English';
  return <Page eyebrow={'AEROLEARN  /  ' + exam} title="Hey, Ada 👋🏽" subtitle="One topic today goes a long way.">
    <Glass tone="dark" style={s.hero}>
      <View style={s.heroOrbit} pointerEvents="none"/>
      <View style={s.heroLabel}><Icon name={subjectData(hasMath ? 'Mathematics' : first).icon} color="#BBD1FF" size={16}/><Label color="#DDE8FF">CONTINUE LEARNING</Label></View>
      <Heading size="md" color={C.white}>{hasMath ? 'Number bases' : first}</Heading>
      <Body color="#DDE8FF" size={12}>{hasMath ? 'Mathematics · Convert binary to decimal.' : 'Choose your next topic.'}</Body>
      {hasMath && <View style={s.heroMeter}><Progress value={2 / 3} color="#82A5FF"/></View>}
      <View style={s.heroBottom}>
        <Pressable accessibilityRole="button" onPress={() => hasMath ? p.go('lesson',{resumeStep:1}) : p.go('subject',{subject:first})} style={s.heroAction}>
          <Body color={C.blueDeep} size={13}>{hasMath ? 'Resume lesson' : 'Open subject'}</Body><Icon name="arrow" size={16} color={C.blueDeep}/>
        </Pressable>{hasMath && <Body color="#DDE8FF" size={12}>Step 2 of 3</Body>}
      </View>
    </Glass>
    <View style={s.statStrip}>
      <Glass style={s.stat}><Label color={C.orange}>STREAK</Label><Heading size="sm">4 days</Heading></Glass>
      <Glass style={s.stat}><Label color={C.blue}>THIS WEEK</Label><Heading size="sm">3 topics</Heading></Glass>
      <Glass style={s.stat}><Label color={C.green}>ACCURACY</Label><Heading size="sm">75%</Heading></Glass>
    </View>
    <StudyHeader title="Your next move"/>
    <View style={s.actionGrid}>
      <LinkCard title="Practice" subtitle="Quick questions" icon="target" onPress={() => p.go('practice')}/>
      {allowsMocks(p)
        ? <LinkCard title="Timed mock" subtitle="Check availability" icon="clock" onPress={() => p.go('mock-home')}/>
        : <LinkCard title="Timetable" subtitle="Plan study time" icon="calendar" onPress={() => p.go('timetable')}/>}
    </View>
    <StudyHeader title="Study tools" right={<Pressable accessibilityRole="button" accessibilityLabel="All study tools and account" onPress={()=>p.go('more')} style={s.seeAll}><Body color={C.blueDeep} size={12}>See all</Body><Icon name="chevron" size={14} color={C.blueDeep}/></Pressable>}/>
    <Row title="Timetable" icon="calendar" subtitle="Your next study block" onPress={() => p.go('timetable')}/>
    <Row title="Progress" icon="chart" subtitle="See what you are getting right" onPress={() => p.go('progress')}/>
    <Row title="Leaderboard" icon="trophy" subtitle="View your study rankings" onPress={() => p.go('leaderboard')}/>
    {school && <Row title="Homework" icon="book" subtitle="School activities" onPress={() => p.go('homework')}/>}
  </Page>;
}

function Learn(p: ScreenProps) {
  const hasMath = subjectsFor(p).includes('Mathematics');
  return <Page title="Learn" eyebrow={isSchool(p) ? 'CLASSROOM' : examLabel(p)} subtitle="Choose what to study, then check what you know.">
    <Glass tone="blue" style={s.card}>
      <Pill label={hasMath ? 'PICK UP WHERE YOU LEFT OFF' : 'YOUR LEARNING PATH'} tone="blue"/>
      <Heading size="md">{hasMath ? 'Number bases' : 'Choose a subject'}</Heading>
      <Body size={14} color={C.muted}>{hasMath ? 'Mathematics · 8-minute worked lesson' : 'Continue with the subjects you chose.'}</Body>
      <Button label={hasMath ? 'Open lesson' : 'See your subjects'} icon="arrow" onPress={() => p.go(hasMath ? 'lesson' : 'subjects')}/>
    </Glass>
    <StudyHeader title="Your subjects"/>
    {subjectsFor(p).map(subject => <Row key={subject} title={subject} subtitle={subjectData(subject).subtitle} icon={subjectData(subject).icon} tone={subjectTone(subject)} onPress={() => p.go('subject',{subject})}/>)}
    <Button label="Browse subjects" variant="secondary" onPress={() => p.go('subjects')}/>
    <StudyHeader title="Get unstuck"/>
    <Row title="AI tutor" subtitle="A guided example with working" icon="spark" onPress={() => p.go('tutor')}/>
    <Row title="Essay coach" subtitle="Preview feedback on a sample" icon="book" onPress={() => p.go('essay')}/>
    {isSchool(p) && <Row title="Homework" subtitle="View your class activities" icon="calendar" onPress={() => p.go('homework')}/>}
  </Page>;
}

function Subjects(p: ScreenProps) {
  const [query,setQuery] = useState('');
  const school = isSchool(p);
  const shown = subjectsFor(p).filter(x => x.toLowerCase().includes(query.trim().toLowerCase()));
  return <Page title="Your subjects" eyebrow={school ? 'CLASSROOM' : examLabel(p)} subtitle={school ? 'Subjects selected for your class.' : p.params?.track === 'exam' ? 'Your selected exam subjects.' : 'Your selected subjects for JAMB.'} back={p.back}>
    <Field label="Find a subject" placeholder="Search your subjects…" value={query} onChangeText={setQuery}/>
    {shown.map(subject => <Glass key={subject} style={s.subjectCard} onPress={() => p.go('subject',{subject})}>
      <View style={[s.miniIcon,subjectTone(subject)==='green'&&{backgroundColor:C.softGreen},subjectTone(subject)==='orange'&&{backgroundColor:C.softOrange}]}><Icon name={subjectData(subject).icon} color={subjectTone(subject)==='green'?C.green:subjectTone(subject)==='orange'?'#9A5017':C.blue} size={20}/></View>
      <View style={s.subjectText}><Heading size="sm">{subject}</Heading><Body size={12} color={C.muted}>{subjectData(subject).subtitle}</Body></View>
      <Icon name="chevron" size={16} color={C.muted}/>
    </Glass>)}
    {!shown.length && <Glass style={s.card}><Heading size="sm">No matching subjects</Heading><Body color={C.muted}>Try a shorter search.</Body></Glass>}
  </Page>;
}

function Subject(p: ScreenProps) {
  const subject = subjectOf(p);
  const d = subjectData(subject);
  return <Page title={subject} eyebrow="SUBJECT" subtitle={d.subtitle} back={p.back}>
    <Glass tone="blue" style={s.card}>
      <View style={s.inline}><View style={s.miniIcon}><Icon name={d.icon} size={20}/></View><Pill label="DEMO LEARNING PATH" tone="blue"/></View>
      <Heading size="md">Start with the basics</Heading>
      <Body size={14} color={C.muted}>{subject === 'Mathematics' ? 'Learn place value in binary, then answer a quick check.' : 'Explore a sample topic outline in this design preview.'}</Body>
      <Button label={subject === 'Mathematics' ? 'Continue Number bases' : 'Open first topic'} onPress={() => p.go('topic',{subject,topic:d.units[0]})}/>
    </Glass>
    <StudyHeader title="Topics"/>
    {d.units.map((topic,i) => <Row key={topic} title={topic} subtitle={subject === 'Mathematics' && i === 0 ? 'Worked example + quick check' : 'Topic outline preview'} icon={d.icon} tone={subjectTone(subject)} right={<Pill label={i===0?'Start':'Explore'} tone={i===0?'blue':'neutral'}/>} onPress={() => p.go('topic',{subject,topic})}/>)}
  </Page>;
}

function Topic(p: ScreenProps) {
  const subject=subjectOf(p), topic=topicOf(p), sample=subject==='Mathematics'&&topic==='Number bases';
  return <Page title={topic} eyebrow={subject.toUpperCase()} subtitle={sample?'From place values to base-ten answers.':'An outline for your selected topic.'} back={p.back}>
    <Glass style={s.card}>
      <View style={s.inline}><View style={s.miniIcon}><Icon name={subjectData(subject).icon} size={20}/></View><Pill label="TOPIC OVERVIEW" tone="blue"/></View>
      <Heading size="md">{sample?'What you’ll learn':'Study this topic'}</Heading>
      {sample ? <>
        <Body size={15}>1. Read the base written beside a number.</Body>
        <Body size={15}>2. Find the value of each position.</Body>
        <Body size={15}>3. Add place values to convert to base ten.</Body>
      </> : <Body color={C.muted}>This route previews the topic layout. Only Number bases includes a worked sample in this prototype.</Body>}
    </Glass>
    {sample ? <><Row title="Binary to decimal" subtitle="Worked lesson · 8 min" icon="book" onPress={() => p.go('lesson')}/>
    <Row title="Quick check" subtitle="Original practice question · 2 min" icon="check" onPress={() => p.go('lesson-check')}/></> 
    : <Button label="Preview a worked lesson" variant="secondary" onPress={() => p.go('lesson')}/>}
    <Row title="Ask the tutor" subtitle="Preview a guided example" icon="spark" onPress={() => p.go('tutor')}/>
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
  return <Page title="Binary to decimal" eyebrow="MATHEMATICS  /  NUMBER BASES" subtitle="A worked example, one step at a time." back={p.back}
    footer={<Button label={step === 2 ? 'Try the quick check' : 'Next step'} icon="arrow" onPress={() => step===2 ? p.go('lesson-check') : setStep(step+1)}/>}>
    <View style={s.inline}><Pill label={'STEP '+(step+1)+' OF 3'} tone="blue"/><Body size={13} color={C.muted}>Worked example</Body></View>
    <Progress value={(step+1)/3}/>
    <Glass tone="dark" style={s.card}>
      <Label color="#ABC2FF">CONVERT TO BASE TEN</Label>
      <Heading size="xl" color={C.white}>101101₂</Heading>
      <Body size={14} color="#DDE8FF">Each position is a different power of two.</Body>
    </Glass>
    <Glass style={s.card}>
      <Heading size="md">{active.title}</Heading>
      <Body size={15} color={C.muted}>{active.text}</Body>
      <View style={s.math}><Heading size="sm" color={C.blueDeep}>{active.formula}</Heading></View>
    </Glass>
    {step > 0 && <Button label="Previous step" variant="ghost" onPress={() => setStep(step-1)}/>}
  </Page>;
}

function QuickCheck(p: ScreenProps) {
  const [selected,setSelected]=useState<number|null>(null),[submitted,setSubmitted]=useState(false);
  const correct=selected===1;
  return <Page title="Quick check" eyebrow="NUMBER BASES" subtitle="Original AeroLearn practice · Not an official exam item" back={p.back}
    footer={<Button label={submitted ? 'Back to learning' : 'Check answer'} disabled={selected===null} onPress={() => submitted ? p.go('learn') : setSubmitted(true)}/>}>
    <Glass tone="blue" style={s.card}>
      <Label>QUESTION 1 OF 1</Label><Heading size="md">What is 1101₂ in base ten?</Heading>
      <Body size={14} color={C.muted}>Choose one answer.</Body>
    </Glass>
    {[11,13,14,15].map((answer,i) => <Pressable key={answer} accessibilityRole="radio" accessibilityState={{selected:i===selected,disabled:submitted}} disabled={submitted} onPress={() => setSelected(i)}
      style={[s.choice, i===selected && s.chosen, submitted && i===1 && {backgroundColor:C.softGreen,borderColor:C.green}]}>
      <View style={s.miniIcon}><Body color={C.blueDeep} size={14}>{String.fromCharCode(65+i)}</Body></View>
      <Heading size="sm">{answer}</Heading>
      {(selected===i || (submitted && i===1)) && <View style={s.choiceEnd}><Icon name="check" size={18} color={submitted && i===1 ? C.green : C.blue}/></View>}
    </Pressable>)}
    {submitted && <Glass style={s.card}>
      <Pill label={correct?'CORRECT':'LET’S WORK IT OUT'} tone={correct?'green':'orange'}/>
      <Heading size="sm">{correct?'Nice work.':'The answer is 13.'}</Heading>
      <Body color={C.muted} size={14}>Read the place values from left to right: 8, 4, 2, 1. Add the values with a digit of 1: 8 + 4 + 1 = 13.</Body>
    </Glass>}
  </Page>;
}

function Tutor(p: ScreenProps) {
  const [question,setQuestion]=useState(''),[message,setMessage]=useState('');
  const [example,setExample]=useState(false);
  return <Page title="AI tutor" eyebrow="STUDY SUPPORT" subtitle="Demo conversation · No messages are sent." back={p.back}>
    <View style={s.inline}><Pill label="DESIGN PREVIEW" tone="blue"/><Body size={13} color={C.muted}>Mathematics</Body></View>
    <Glass tone="blue" style={s.rightBubble}>
      <Label>YOU</Label><Body size={15}>Why do binary place values double?</Body>
    </Glass>
    <Glass style={s.card}>
      <View style={s.inline}><View style={s.miniIcon}><Icon name="spark" color={C.blue} size={18}/></View><Heading size="sm">AeroLearn tutor</Heading></View>
      <Body size={15}>Binary is base 2. Each time you move one position left, you multiply the place value by 2.</Body>
      <View style={s.math}><Heading size="sm" color={C.blueDeep}>1 → 2 → 4 → 8</Heading></View>
      <Body size={14} color={C.muted}>Try 101₂: use the 4 and the 1, skip the 2. The total is 5.</Body>
    </Glass>
    <Button label={example?'Hide another example':'Show another example'} variant="secondary" onPress={() => setExample(!example)}/>
    {example && <Glass style={s.card}><Label>PREWRITTEN EXAMPLE</Label><Body size={15}>111₂ uses all three places: 4 + 2 + 1 = 7.</Body></Glass>}
    {message && <Glass style={s.card}><Label>LOCAL PREVIEW</Label><Body color={C.muted}>Your question stays on this screen. No AI reply is generated in the prototype.</Body></Glass>}
    <Field label="Try a question" placeholder="Ask about a step…" value={question} onChangeText={setQuestion}/>
    <Button label="Preview send" icon="message" disabled={!question.trim()} onPress={() => {setMessage(question);setQuestion('');}}/>
  </Page>;
}

function Essay(p: ScreenProps) {
  const sample='A school garden can help students understand science. It also teaches teamwork when classes share the work.';
  const [draft,setDraft]=useState(''), [feedback,setFeedback]=useState(false);
  return <Page title="Essay coach" eyebrow="WRITING PRACTICE" subtitle="Feedback preview · Not an official grade." back={p.back}>
    <Glass style={s.card}>
      <Label>WRITING PROMPT</Label>
      <Heading size="md">Should schools grow their own gardens?</Heading>
      <Body size={14} color={C.muted}>Give a clear position, one reason and a specific example.</Body>
    </Glass>
    <Field label="Your practice paragraph" placeholder="Write your opening…" value={draft} onChangeText={setDraft}/>
    <Button label="Load sample paragraph" variant="secondary" onPress={() => {setDraft(sample);setFeedback(false);}}/>
    <Button label={feedback?'Hide sample feedback':'View sample feedback'} icon="spark" onPress={() => setFeedback(!feedback)}/>
    {feedback && <Glass style={s.card}>
      <Pill label="PREWRITTEN FEEDBACK" tone="blue"/>
      <Heading size="md">Clear opening</Heading>
      <Body size={15}>The sample gives two concrete reasons. Build on them with a specific example, such as measuring plant growth in a Biology lesson.</Body>
      <Body size={13} color={C.muted}>Feedback is for the sample, not your draft. No essay is uploaded.</Body>
    </Glass>}
  </Page>;
}

function Homework(p: ScreenProps) {
  const [filter,setFilter]=useState<'assigned'|'done'>('assigned'),[detail,setDetail]=useState(false);
  const unavailable = p.params?.track === 'jamb' || p.params?.track === 'exam';
  return <Page title="Homework" eyebrow="SCHOOL ACTIVITIES" subtitle={unavailable?'Not part of your exam-only track.':'Fictional classroom · SS3 Mathematics'} back={p.back}>
    {unavailable
      ? <Glass style={s.card}><Pill label="EXAM-ONLY TRACK" tone="blue"/><Heading size="md">Keep your focus on exam prep.</Heading><Body color={C.muted}>School homework does not appear on your JAMB dashboard.</Body><Button label="Open exam practice" onPress={() => p.go('practice')}/></Glass>
      : <>
        <View style={s.statStrip}>
          <Pressable accessibilityRole="button" accessibilityState={{selected:filter==='assigned'}} onPress={() => {setFilter('assigned');setDetail(false);}} style={[s.segment,filter==='assigned'&&s.chosen]}><Body color={C.blueDeep} size={14}>Assigned</Body></Pressable>
          <Pressable accessibilityRole="button" accessibilityState={{selected:filter==='done'}} onPress={() => {setFilter('done');setDetail(false);}} style={[s.segment,filter==='done'&&s.chosen]}><Body color={C.blueDeep} size={14}>Completed</Body></Pressable>
        </View>
        <Glass style={s.card}>
          <Pill label={filter==='assigned'?'ASSIGNED ACTIVITY':'COMPLETED EXAMPLE'} tone={filter==='assigned'?'orange':'green'}/>
          <Heading size="md">{filter==='assigned'?'Number bases: quick review':'Linear equations: recap'}</Heading>
          <Body color={C.muted} size={14}>{filter==='assigned'?'Sample due date: Friday · 5 min':'Sample result: 4 of 5 correct'}</Body>
          <Button label={detail?'Hide details':'View details'} variant="secondary" onPress={() => setDetail(!detail)}/>
          {detail&&<Body size={15}>{filter==='assigned'?'Convert binary numbers to base ten. Show your place values before adding.':'You correctly isolated the unknown in four of the five sample questions.'}</Body>}
        </Glass>
        <Body size={13} color={C.muted}>Design preview only. No teacher or classroom is connected.</Body>
      </>}
  </Page>;
}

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

export const learnScreens: ScreenSpec[]=[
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
