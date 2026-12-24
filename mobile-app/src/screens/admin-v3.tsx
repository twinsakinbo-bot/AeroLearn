import React, {useState} from 'react';
import {View, Pressable, Text, StyleSheet, StyleProp, ViewStyle} from 'react-native';
import {Page, Heading, Body, Label, Button, Pill, Icon, Row as SharedRow, Field, Progress, Grid, C, ScreenSpec, ScreenProps} from '../ui';

const s=StyleSheet.create({
 flex:{flex:1,minWidth:0}, row:{flexDirection:'row',alignItems:'center',gap:9}, split:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:10},
 stack:{gap:10}, card:{gap:7}, halo:{width:36,height:36,backgroundColor:'#EDF2FF',borderRadius:12,alignItems:'center',justifyContent:'center'},
 panel:{padding:12,gap:9,borderRadius:15,borderWidth:1,borderColor:'#E1E6ED',backgroundColor:'#FFFFFF'},
 bluePanel:{backgroundColor:'#F8FAFF',borderColor:'#E0E7F6'}, summary:{gap:6,paddingVertical:9}, heroLabel:{color:C.blueDeep,fontWeight:'800',letterSpacing:.85,fontSize:10},
 tab:{paddingHorizontal:12,minHeight:44,alignItems:'center',justifyContent:'center',borderRadius:11,backgroundColor:'#FFFFFF',borderColor:'#E1E6ED',borderWidth:1},
 tabOn:{backgroundColor:C.blue,borderColor:C.blue}, chart:{height:98,flexDirection:'row',alignItems:'flex-end',gap:8,marginTop:5},
 barWrap:{flex:1,gap:6,alignItems:'center',justifyContent:'flex-end'}, bar:{width:'80%',maxWidth:28,borderRadius:3}, metric:{fontSize:25,lineHeight:29,fontWeight:'800',letterSpacing:-.65},
 metricCard:{flex:1,minWidth:0,gap:4,paddingHorizontal:12,paddingVertical:11,borderRadius:13,borderWidth:1,borderColor:'#E1E6ED',backgroundColor:'#FFFFFF'},
 inline:{flexDirection:'row',flexWrap:'wrap',gap:6}, name:{flex:1,minWidth:0}, list:{gap:0}, listRow:{borderBottomWidth:StyleSheet.hairlineWidth,borderBottomColor:'#DBE2EC'},
 learnerRow:{minHeight:58,flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:9,paddingVertical:8,borderBottomWidth:StyleSheet.hairlineWidth,borderBottomColor:'#DBE2EC'},
 reviewRow:{minHeight:48,flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8,paddingVertical:4}, detailText:{flex:1,minWidth:0}, detailValue:{flex:1,textAlign:'right'},
 note:{flexDirection:'row',gap:8,alignItems:'flex-start',paddingVertical:10,paddingHorizontal:11,borderRadius:12,backgroundColor:'#F7F9FD',borderWidth:1,borderColor:'#E5E9F1'}, noteBody:{flex:1,minWidth:0,gap:3},
});
type Tone='blue'|'orange'|'green'|'neutral'|'red';
const work=[
 {id:'admin-students',title:'Students',hint:'Profiles and study tracks',icon:'user'},
 {id:'admin-subscriptions',title:'Subscriptions',hint:'Demo plans and receipt review',icon:'shield'},
 {id:'admin-moderation',title:'Chat safety',hint:'Review study group reports',icon:'shield'},
 {id:'admin-curriculum',title:'Curriculum',hint:'Syllabus mapping',icon:'target'},
 {id:'admin-lessons',title:'Lessons',hint:'Author and review drafts',icon:'book'},
 {id:'admin-questions',title:'Question bank',hint:'Provenance and review',icon:'check'},
 {id:'admin-aloc',title:'ALOC sync',hint:'Provider status',icon:'download'},
 {id:'admin-automation',title:'Automation',hint:'Jobs and activity',icon:'settings'},
 {id:'admin-reports',title:'Reports',hint:'Usage and quality',icon:'chart'},
];
const students=[
 {name:'Adaeze Nwosu',initial:'AN',detail:'UTME • 4 subjects',plan:'Basic',tone:'blue' as Tone,progress:64},
 {name:'Tomi Balogun',initial:'TB',detail:'SS3 • WAEC',plan:'Pro',tone:'green' as Tone,progress:81},
 {name:'Ibrahim Lawal',initial:'IL',detail:'JSS2 • Class work',plan:'Basic',tone:'blue' as Tone,progress:43},
 {name:'Mariam Yusuf',initial:'MY',detail:'UTME • 4 subjects',plan:'Basic',tone:'blue' as Tone,progress:56},
];
function Panel({children,style,tone='plain'}:{children:React.ReactNode;style?:StyleProp<ViewStyle>;tone?:'plain'|'blue'}){return <View style={[s.panel,tone==='blue'&&s.bluePanel,style]}>{children}</View>}
function Row(props:React.ComponentProps<typeof SharedRow>){return <View style={s.listRow}><SharedRow {...props}/></View>}
function Section({title,children}:{title:string;children:React.ReactNode}){return <View style={{gap:6}}><Heading size="md">{title}</Heading><View style={s.list}>{children}</View></View>}
function Note({children}:{children?:React.ReactNode}){return <View style={s.note}><Icon name="shield" color={C.blue} size={18}/><View style={s.noteBody}><Label color={C.blueDeep}>DESIGN PREVIEW</Label><Body size={12}>{children??'Fictional data only. Staff permissions must be verified by the server before launch.'}</Body></View></View>}
function Filter({options,active,set}:{options:string[];active:string;set:(x:string)=>void}){return <View style={s.inline}>{options.map(x=><Pressable accessibilityRole="button" accessibilityState={{selected:x===active}} accessibilityLabel={x} key={x} style={[s.tab,x===active&&s.tabOn]} onPress={()=>set(x)}><Body size={13} color={x===active?'#FFFFFF':C.ink}>{x}</Body></Pressable>)}</View>}
function Metric({label,value,color=C.blue}:{label:string;value:string;color?:string}){return <View style={s.metricCard}><Body size={11}>{label}</Body><Text style={[s.metric,{color}]}>{value}</Text></View>}
function Detail({label,value}:{label:string;value:string}){return <View style={s.split}><Body size={13} style={s.detailText}>{label}</Body><Body size={13} color={C.ink} style={s.detailValue}>{value}</Body></View>}
function StateButton({label,doneLabel='Preview updated',details}:{label:string;doneLabel?:string;details:string}){
 const[confirmed,setConfirmed]=useState(false);const[armed,setArmed]=useState(false);
 return <View style={s.stack}>{confirmed?<Pill tone="green" label={doneLabel}/>:armed?<Panel tone="blue"><Heading size="sm">Confirm preview action?</Heading><Body size={13}>{details}</Body><Button label="Confirm in demo" onPress={()=>{setConfirmed(true);setArmed(false)}}/><Button label="Cancel" variant="ghost" onPress={()=>setArmed(false)}/></Panel>:<Button label={label} onPress={()=>setArmed(true)}/>}</View>;
}
function Home({go,back}:ScreenProps){return <Page title="Admin workspace" eyebrow="STAFF PREVIEW" back={back}>
 <View style={s.summary}><View style={s.row}><Icon name="shield" color={C.blue} size={18}/><Text style={s.heroLabel}>ROLE‑GATED WORKSPACE</Text></View><Heading size="md">Operations overview</Heading><Body size={13}>Review learning content, support students and keep the platform running.</Body></View>
 <Grid><Metric label="Sample learners" value="128"/><Metric label="Receipts to review" value="4" color={C.orange}/></Grid>
 <Section title="Workspace">{work.map(x=><Row key={x.id} title={x.title} subtitle={x.hint} icon={x.icon} onPress={()=>go(x.id)}/>)}</Section>
 <Note/>
 </Page>}
function Students({go,back}:ScreenProps){const [filter,set]=useState('All'),[query,q]=useState('');return <Page title="Students" subtitle="Find a fictional learner profile." eyebrow="STAFF PREVIEW" back={back}>
 <Field label="Search demo learners" placeholder="Search by name" value={query} onChangeText={q}/><Filter options={['All','Basic','Pro']} active={filter} set={set}/>
 <Section title="Learner directory">{students.filter(x=>(filter==='All'||x.plan===filter)&&x.name.toLowerCase().includes(query.toLowerCase())).map(x=><Pressable key={x.name} accessibilityRole="button" accessibilityLabel={x.name} onPress={()=>go('admin-student',{student:x.name})} style={({pressed})=>[s.learnerRow,pressed&&{opacity:.7}]}><View style={[s.row,s.flex]}><View style={s.halo}><Label color={C.blue}>{x.initial}</Label></View><View style={s.name}><Heading size="sm">{x.name}</Heading><Body size={12}>{x.detail}</Body></View></View><Pill label={x.plan} tone={x.tone}/><Icon name="chevron" size={15} color={C.muted}/></Pressable>)}
 {students.every(x=>!((filter==='All'||x.plan===filter)&&x.name.toLowerCase().includes(query.toLowerCase())))&&<Panel><Body>No sample learners match that search.</Body></Panel>}</Section><Note/>
 </Page>}
function Student({params,back}:ScreenProps){const x=students.find(x=>x.name===params?.student)??students[0];return <Page title="Learner profile" eyebrow="STAFF PREVIEW" back={back}>
 <View style={s.learnerRow}><View style={s.row}><View style={s.halo}><Label color={C.blue}>{x.initial}</Label></View><View><Heading size="md">{x.name}</Heading><Body size={12}>{x.detail}</Body></View></View><Pill label={x.plan} tone={x.tone}/></View>
 <Section title="Learning overview"><Panel><Detail label="Weekly study goal" value={x.progress+'%'}/><Progress value={x.progress}/><Detail label="Recent activity" value="Number bases"/><Detail label="Sample status" value="Active"/></Panel></Section>
 <Note>No real account or private learner information is shown here.</Note></Page>}
function Subscriptions({go,back}:ScreenProps){const[filter,set]=useState('Pending');return <Page title="Subscriptions" subtitle="Inspect plan status and payment review." eyebrow="STAFF PREVIEW" back={back}>
 <Grid><Metric label="Active Pro" value="26"/><Metric label="Pending receipts" value="4" color={C.orange}/></Grid><Filter options={['Pending','Reviewed','All']} active={filter} set={set}/>
 <Section title="Receipt queue">{filter!=='Reviewed'&&<Row title="Tomi Balogun" subtitle="Monthly Pro • ₦2,500 • Demo receipt" icon="coin" right={<Pill label="Pending" tone="orange"/>} onPress={()=>go('admin-receipt')}/>}
 {filter!=='Pending'&&<Row title="Chidinma Okeke" subtitle="Pro Term • Reviewed example" icon="check" right={<Pill label="Reviewed" tone="green"/>}/>}</Section>
 <Note>No transactions can be approved, charged or refunded in this prototype.</Note></Page>}
function Receipt({back}:ScreenProps){return <Page title="Receipt review" subtitle="Demo reference • AL‑0142" eyebrow="STAFF PREVIEW" back={back}>
 <Panel style={s.stack}><View style={s.split}><Heading size="sm">Monthly Pro</Heading><Pill label="Pending" tone="orange"/></View><Detail label="Fictional learner" value="Tomi Balogun"/><Detail label="Expected transfer" value="₦2,500"/><Detail label="Submitted amount" value="₦2,500"/></Panel>
 <Panel tone="blue"><View style={s.row}><View style={s.halo}><Icon name="lock" color={C.blue} size={19}/></View><View style={s.name}><Heading size="sm">Receipt not loaded</Heading><Body size={12}>Only a placeholder is shown.</Body></View></View><Body size={12}>An authorised review flow will require a protected, screened file.</Body></Panel>
 <StateButton label="Preview approval flow" doneLabel="Demo review complete" details="This changes only the design preview. No plan or payment will change."/><Note/></Page>}
type ModerationStatus='Pending'|'Reviewed';
type ReviewAction='Block'|'Mute'|'Close report';
const sampleReports=[
 {id:'DEMO-001',group:'JAMB study group',reason:'Unwanted contact',detail:'Synthetic safety report; message content hidden.',initial:'Pending' as ModerationStatus},
 {id:'DEMO-002',group:'Maths study circle',reason:'Repeated off-topic posts',detail:'Synthetic group report; no personal details.',initial:'Pending' as ModerationStatus},
 {id:'DEMO-003',group:'Physics study circle',reason:'Spam',detail:'Synthetic report previously reviewed.',initial:'Reviewed' as ModerationStatus},
];
function Moderation({back}:ScreenProps){
 const [filter,setFilter]=useState('Pending'),[selected,setSelected]=useState('DEMO-001');
 const [choice,setChoice]=useState<ReviewAction|null>(null),[results,setResults]=useState<Record<string,ReviewAction>>({});
 const status=(id:string,initial:ModerationStatus):ModerationStatus=>results[id]?'Reviewed':initial;
 const visible=sampleReports.filter(r=>filter==='All'||status(r.id,r.initial)===filter);
 const outstanding=sampleReports.filter(r=>status(r.id,r.initial)==='Pending').length;
 return <Page title="Chat safety" subtitle="Review study-group reports and preview a safe response." eyebrow="STAFF PREVIEW" back={back}>
 <Grid><Metric label="Sample reports pending" value={String(outstanding)} color={C.orange}/><Metric label="Sample reports reviewed" value={String(sampleReports.length-outstanding)} color={C.green}/></Grid>
 <Filter options={['Pending','Reviewed','All']} active={filter} set={v=>{setFilter(v);setSelected('');setChoice(null)}}/>
 <Section title="Report queue">
 {visible.map(r=>{
  const reviewed=status(r.id,r.initial)==='Reviewed';
  return <View key={r.id} style={s.listRow}>
   <Pressable accessibilityRole="button" accessibilityLabel={'Review '+r.group+', '+r.reason} accessibilityState={{expanded:selected===r.id}} onPress={()=>{setSelected(selected===r.id?'':r.id);setChoice(null)}} style={s.reviewRow}>
    <View style={s.name}><Heading size="sm">{r.group}</Heading><Body size={12}>{r.reason} · {r.id}</Body></View>
    <Pill label={reviewed?'Reviewed':'Pending'} tone={reviewed?'green':'orange'}/>
   </Pressable>
   {selected===r.id&&<Panel style={{marginBottom:8}}>
    <Body size={13}>{r.detail}</Body>
    {reviewed?<Pill label={results[r.id]?results[r.id]+' previewed':'Review completed (sample)'} tone="green"/>:<>
     <Label>PREVIEW DISPOSITION</Label>
     <Filter options={['Block','Mute','Close report']} active={choice??''} set={v=>setChoice(v as ReviewAction)}/>
     <Body size={12}>{choice==='Block'?'Illustrates restricting contact.':choice==='Mute'?'Illustrates limiting posting.':choice==='Close report'?'Illustrates dismissing a report after review.':'Choose an example review outcome.'} No live action occurs.</Body>
     <Button label="Confirm demo review" disabled={!choice} onPress={()=>{if(choice){setResults(prev=>({...prev,[r.id]:choice}));setChoice(null)}}}/>
    </>}
   </Panel>}
  </View>
 })}
 {!visible.length&&<Panel><Body>No sample reports in this view.</Body></Panel>}
 </Section>
 <Note>All reports are fictional. No chat content, account restrictions, notifications or moderation records are connected to a live system.</Note>
 </Page>
}
function Curriculum({go,back}:ScreenProps){const[filter,set]=useState('UTME');return <Page title="Curriculum" subtitle="Work with mapped topics and source evidence." eyebrow="STAFF PREVIEW" back={back}>
 <Filter options={['UTME','WAEC','NECO','School']} active={filter} set={set}/>
 <Panel tone="blue" style={s.stack}><Label color={C.blue}>SOURCE STATUS</Label><Heading size="md">{filter==='UTME'?'Current IBASS topics':'Review needed'}</Heading><Body>{filter==='UTME'?'The mapping example does not claim to be a complete 2027 syllabus.':'No official topic mapping is asserted in this preview.'}</Body></Panel>
 <Section title="Mapped subjects">{(filter==='UTME'?['Use of English','Mathematics','Physics']:['Mathematics','English Language']).map((x,i)=><Row key={x} title={x} subtitle={i===0?'Source linked in preview':'Draft mapping'} icon="book" onPress={()=>go('admin-lessons',{subject:x})}/>)}</Section><Note/></Page>}
function Lessons({go,back,params}:ScreenProps){const[filter,set]=useState('All');return <Page title="Lessons" subtitle={params?.subject?String(params.subject):'Review and prepare learning material.'} eyebrow="STAFF PREVIEW" back={back}>
 <Filter options={['All','Drafts','Reviewed']} active={filter} set={set}/>
 <Section title="Lesson queue">{filter!=='Reviewed'&&<Row title="Introduction to number bases" subtitle="Mathematics • Draft, not published" icon="book" right={<Pill label="Draft" tone="orange"/>} onPress={()=>go('admin-lesson-edit')}/>}
 {filter!=='Drafts'&&<Row title="Solving linear equations" subtitle="Mathematics • Original demo lesson" icon="check" right={<Pill label="Reviewed" tone="green"/>} onPress={()=>go('admin-lesson-edit',{lesson:'Solving linear equations'})}/>}</Section>
 <Section title="Create a draft"><Row title="Generate a lesson draft" subtitle="AI authoring workflow preview" icon="spark" onPress={()=>go('admin-lesson-generate')}/><Row title="Import lesson material" subtitle="Check source and format" icon="download" onPress={()=>go('admin-lesson-import')}/></Section></Page>}
function LessonEdit({back,params}:ScreenProps){const[title,set]=useState(String(params?.lesson??'Introduction to number bases'));const[body,setBody]=useState('Convert whole numbers between base two and base ten.');return <Page title="Edit lesson" subtitle="Write or review a draft without publishing." eyebrow="STAFF PREVIEW" back={back}>
 <Panel style={s.stack}><Pill label="Unpublished draft" tone="orange"/><Field label="Lesson title" value={title} onChangeText={set}/><Field label="Learning objective" value={body} onChangeText={setBody}/></Panel>
 <Panel style={s.stack}><Label color={C.blue}>WORKED EXAMPLE</Label><Heading size="md">1011₂ = 11₁₀</Heading><Body>8 + 0 + 2 + 1 = 11 in base ten.</Body></Panel>
 <StateButton label="Save draft preview" doneLabel="Demo draft saved" details="This does not store or publish any lesson."/><Note>Content must be checked for correctness, accessible formatting and source rights before publication.</Note></Page>}
function Generate({go,back}:ScreenProps){const[topic,set]=useState('Number bases'),[ready,r]=useState(false);return <Page title="Generate lesson" subtitle="Create a clearly marked draft for staff review." eyebrow="STAFF PREVIEW" back={back}>
 <Panel style={s.stack}><Field label="Syllabus topic" value={topic} onChangeText={set}/><Detail label="Track" value="UTME Maths"/><Detail label="Output" value="Objective, example, quick check"/></Panel>
 <Button label="Show sample draft" icon="spark" onPress={()=>r(true)} disabled={!topic.trim()}/>
 {ready&&<Panel tone="blue" style={s.stack}><Pill label="Sample only" tone="blue"/><Heading size="sm">{topic}</Heading><Body>This fixed demo is not an AI output. It shows how an unapproved draft would appear.</Body><Button label="Open draft editor" variant="secondary" onPress={()=>go('admin-lesson-edit',{lesson:topic})}/></Panel>}
 <Note>No AI model, provider credits or learner information are used.</Note></Page>}
function ImportScreen({back,kind}:{back:()=>void;kind:'lesson'|'question'}){const[checked,set]=useState(false);return <Page title={kind==='lesson'?'Import lessons':'Import questions'} subtitle="Validate an example without uploading a file." eyebrow="STAFF PREVIEW" back={back}>
 <Panel><View style={s.row}><View style={s.halo}><Icon name="download" size={21} color={C.blue}/></View><Heading size="sm">Select sample import</Heading></View><Body size={13}>{kind==='question'?'CSV or JSON • board, subject, prompt, options, answer and source':'CSV or JSON • title, subject, lesson body and source'}</Body><Button label="Check demo file" variant="secondary" onPress={()=>set(true)}/></Panel>
 {checked&&<Panel style={s.stack}><Label color={C.blue}>VALIDATION EXAMPLE</Label><Detail label="Ready for review" value="3 rows"/><Detail label="Missing source" value="1 row not imported"/><Pill label="No records written" tone="orange"/></Panel>}
 <Note>No file picker or cloud upload is connected. Usage rights and review must be verified before importing.</Note></Page>}
function Questions({go,back}:ScreenProps){const[filter,set]=useState('All');return <Page title="Question bank" subtitle="Review provenance and answer quality." eyebrow="STAFF PREVIEW" back={back}>
 <Grid><Metric label="Demo questions" value="24"/><Metric label="Awaiting review" value="6" color={C.orange}/></Grid>
 <Filter options={['All','Original','Past paper']} active={filter} set={set}/>
 <Section title="Question records">{filter!=='Past paper'?<Panel style={s.stack}><Pill label="Original practice" tone="blue"/><Heading size="sm">Convert 1011₂ to base ten.</Heading><Body>Mathematics • Draft • Not an official past question</Body></Panel>:<Panel><Body>No licensed past paper data is loaded into this preview.</Body></Panel>}</Section>
 <Button label="Open import preview" icon="download" onPress={()=>go('admin-question-import')}/><Note/></Page>}
function Aloc({back}:ScreenProps){return <Page title="ALOC sync" subtitle="View provider status and import checks." eyebrow="STAFF PREVIEW" back={back}>
 <Panel><View style={s.row}><Icon name="cloud" size={20} color={C.blue}/><Text style={s.heroLabel}>PROVIDER STATUS</Text></View><Heading size="md">Not connected</Heading><Body size={13}>No calls made. Coverage and licence not verified here.</Body></Panel>
 <Section title="Source checks"><Panel style={s.stack}><Detail label="Credential" value="Not configured"/><Detail label="Bank coverage" value="Not checked"/><Detail label="New records saved" value="0"/></Panel></Section>
 <Button label="Sync disabled in preview" disabled/><Note>Availability, rights and quotas must be confirmed separately before running a sync.</Note></Page>}
function Automation({back}:ScreenProps){const[filter,set]=useState('All');return <Page title="Automation" subtitle="Watch learning operations in one place." eyebrow="STAFF PREVIEW" back={back}>
 <Filter options={['All','Paused','Needs review']} active={filter} set={set}/>
 <Section title="Job queue">{filter!=='Needs review'&&<Row title="Question source refresh" subtitle="Example schedule • No provider calls" icon="clock" right={<Pill label="Paused" tone="neutral"/>}/>}
 {filter!=='Paused'&&<Row title="Lesson draft review" subtitle="2 fictional drafts • Staff decision needed" icon="spark" right={<Pill label="Review" tone="orange"/>}/>}</Section>
 <Panel tone="blue" style={s.stack}><Label color={C.blue}>RUN HISTORY</Label><Detail label="Preview events" value="2 examples"/><Detail label="Production runs" value="Not connected"/></Panel><Note/></Page>}
function Reports({back}:ScreenProps){const[f,set]=useState('7 days');const vals=f==='7 days'?[35,54,42,72,59,84,74]:[44,39,58,67,61,79,87];return <Page title="Reports" subtitle="Understand learning activity and review load." eyebrow="STAFF PREVIEW" back={back}>
 <Filter options={['7 days','30 days']} active={f} set={set}/><Grid><Metric label="Practice attempts" value={f==='7 days'?'192':'736'}/><Metric label="Content reviewed" value={f==='7 days'?'14':'39'} color={C.green}/></Grid>
 <Panel style={s.stack}><Heading size="md">Practice activity</Heading><Body size={13}>Fictional sample trend</Body><View accessible accessibilityLabel="Illustrative sample activity over seven points" style={s.chart}>{vals.map((v,i)=><View key={i} style={s.barWrap}><View style={[s.bar,{height:v*.79,backgroundColor:i===5?C.blue:'#BBD2FF'}]}/><Body size={10}>{(f==='7 days'?['M','T','W','T','F','S','S']:['01','05','10','15','20','25','30'])[i]}</Body></View>)}</View></Panel>
 <Note>Aggregated sample metrics. No learner export or personal data is available.</Note></Page>}
export const adminV3Screens:ScreenSpec[]=[
 {id:'admin-home',title:'Admin workspace',component:Home},{id:'admin-students',title:'Students',component:Students},{id:'admin-student',title:'Learner profile',component:Student},
 {id:'admin-subscriptions',title:'Subscriptions',component:Subscriptions},{id:'admin-receipt',title:'Receipt review',component:Receipt},{id:'admin-moderation',title:'Chat safety',component:Moderation},
 {id:'admin-curriculum',title:'Curriculum',component:Curriculum},{id:'admin-lessons',title:'Lessons',component:Lessons},{id:'admin-lesson-edit',title:'Edit lesson',component:LessonEdit},
 {id:'admin-lesson-generate',title:'Generate lesson',component:Generate},
 {id:'admin-lesson-import',title:'Import lessons',component:({back})=><ImportScreen back={back} kind="lesson"/>},
 {id:'admin-questions',title:'Question bank',component:Questions},{id:'admin-question-import',title:'Import questions',component:({back})=><ImportScreen back={back} kind="question"/>},
 {id:'admin-aloc',title:'ALOC sync',component:Aloc},{id:'admin-automation',title:'Automation',component:Automation},{id:'admin-reports',title:'Reports',component:Reports},
];
