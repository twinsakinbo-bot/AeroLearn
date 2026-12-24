import React,{useState} from 'react';
import {View,Pressable,StyleSheet,Text} from 'react-native';
import {Page,Glass,Heading,Body,Label,Button,Icon,Pill,Field,Row,Grid,Progress,C,ScreenProps,ScreenSpec} from '../ui';
const st=StyleSheet.create({stack:{gap:10}, row:{flexDirection:'row',alignItems:'center',gap:9}, split:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:10}, flex:{flex:1,minWidth:0}, hero:{gap:9,paddingVertical:20}, metric:{fontWeight:'800',fontSize:29,letterSpacing:-1}, choice:{minHeight:44,padding:11,borderWidth:1,borderColor:'#DBE4F5',borderRadius:16}});
const eyebrow='SCHOOL PILOT · DESIGN ONLY';
const sizes=[{label:'SS3 Blue',subject:'Mathematics',teacher:'Ms. Amaka Eze',count:12},{label:'SS3 Gold',subject:'English Language',teacher:'Mr. Femi Dada',count:6}];
function Note({children}:{children?:React.ReactNode}){return <Glass tone="light" style={st.stack}><View style={st.row}><Icon name="shield" color={C.blue} size={17}/><Label color={C.blue}>FICTIONAL PILOT DATA</Label></View><Body size={13}>{children??'Nothing here is connected to a school account. Staff and class access must be enforced by the server before a pilot.'}</Body></Glass>}
function Metric({label,value,color=C.blue}:{label:string;value:string;color?:string}){return <Glass style={[st.flex,st.stack]}><Text style={[st.metric,{color}]}>{value}</Text><Body size={12}>{label}</Body></Glass>}
function Detail({label,value}:{label:string;value:string}){return <View style={st.split}><Body size={13}>{label}</Body><Body size={14} color={C.ink}>{value}</Body></View>}
function SchoolHome({go,back}:ScreenProps){return <Page title="School workspace" eyebrow={eyebrow} back={back}>
  <Glass tone="dark" style={st.hero}><Label color="#CEDDFF">FICTIONAL PARTNER</Label><Heading size="lg" color="#FFFFFF">Lagoon Grove Academy</Heading><Body color="#DCE6FF">Manage seats and organise classes for a proposed SS3 pilot.</Body></Glass>
  <Grid><Metric label="Redeemed seats" value="18"/><Metric label="Available" value="8" color={C.green}/></Grid>
  <Heading size="md">School operations</Heading><Row title="Seat management" subtitle="12 unredeemed, including 4 reserved" icon="lock" onPress={()=>go('school-seats')}/><Row title="Classes & staff" subtitle="2 fictional class groups" icon="user" onPress={()=>go('school-classes')}/><Row title="Teacher workspace" subtitle="Preview a separate teacher role" icon="book" onPress={()=>go('teacher-home')}/><Note/>
 </Page>}
function Seats({go,back}:ScreenProps){const [state,set]=useState<'idle'|'confirm'|'issued'>('idle');const issued=state==='issued';return <Page title="Licence seats" subtitle="One seat per learner · fictional licence" eyebrow={eyebrow} back={back}>
 <Glass style={st.stack}><Heading size="md">SS3 pilot licence</Heading><Detail label="Redeemed" value="18 of 30"/><Progress value={60}/><Detail label="Reserved" value={issued?'5':'4'}/><Detail label="Available to issue" value={issued?'7':'8'}/></Glass>
 <Glass tone="light" style={st.stack}><View style={st.split}><Heading size="sm">Demo reservation</Heading><Pill label="Not redeemed" tone="orange"/></View><Body size={13}>An issued seat is reserved until a learner redeems it. A preview never creates a real invite.</Body></Glass>
 {state==='confirm'?<Glass style={st.stack}><Heading size="sm">Reserve one example seat?</Heading><Body size={13}>This will only update the fictional counts on this screen.</Body><Button label="Confirm demo reservation" onPress={()=>set('issued')}/><Button label="Cancel" variant="ghost" onPress={()=>set('idle')}/></Glass>:issued?<Pill label="Demo seat reserved" tone="green"/>:<Button label="Preview issuing a seat" onPress={()=>set('confirm')}/>}
 <Button label="Preview learner redemption" variant="secondary" onPress={()=>go('redeem-seat')}/><Note/>
 </Page>}
function Classes({go,back}:ScreenProps){const [group,set]=useState(0),[changed,change]=useState(false);const x=sizes[group];return <Page title="Classes & staff" subtitle="Preview class scope and teacher allocation." eyebrow={eyebrow} back={back}>
  <View style={st.row}>{sizes.map((v,i)=><Pressable key={v.label} style={[st.choice,st.flex,{backgroundColor:i===group?'#DDE9FF':'#F9FBFF'}]} accessibilityRole="button" accessibilityState={{selected:i===group}} onPress={()=>{set(i);change(false)}}><Label color={C.ink}>{v.label}</Label></Pressable>)}</View>
  <Glass style={st.stack}><Heading size="md">{x.label}</Heading><Detail label="Subject" value={x.subject}/><Detail label="Demo learners" value={String(x.count)}/><Detail label="Assigned teacher" value={changed?'Ms. Zainab Ali':x.teacher}/></Glass>
  <Button label="Preview changing allocation" variant="secondary" onPress={()=>change(!changed)}/><Button label="View teacher workspace" onPress={()=>go('teacher-home',{schoolClass:x.label})}/><Note>Allocations on this screen are temporary. No staff invitations or permissions are created.</Note>
 </Page>}
function TeacherHome({go,back,params}:ScreenProps){const cls=String(params?.schoolClass??'SS3 Blue');return <Page title="Teacher workspace" subtitle={cls+' · fictional class'} eyebrow={eyebrow} back={back}>
 <Glass tone="dark" style={st.hero}><Label color="#CEDDFF">TEACHER ROLE PREVIEW</Label><Heading size="lg" color="#FFFFFF">Your class activities</Heading><Body color="#DCE6FF">Review draft activities and check class progress.</Body></Glass>
 <Glass style={st.stack}><Pill label="Draft · not assigned" tone="orange"/><Heading size="sm">Number bases quick check</Heading><Body size={13}>Mathematics · original sample activity</Body></Glass>
 <Row title="Create assignment draft" subtitle="Select sample content and save a local preview" icon="plus" onPress={()=>go('teacher-assign',{schoolClass:cls})}/><Row title="Class progress" subtitle="Aggregated fictional results" icon="chart" onPress={()=>go('teacher-progress',{schoolClass:cls})}/><Note/>
 </Page>}
function Assign({back,params}:ScreenProps){const [picked,pick]=useState(0),[saved,save]=useState(false);const options=['Number bases quick check','Linear equations practice'];return <Page title="Assignment draft" subtitle={String(params?.schoolClass??'SS3 Blue')+' · Mathematics'} eyebrow={eyebrow} back={back}>
  <Heading size="md">Choose original sample content</Heading>{options.map((name,i)=><Glass key={name} onPress={()=>{pick(i);save(false)}} style={st.stack}><View style={st.split}><View style={st.flex}><Heading size="sm">{name}</Heading><Body size={12}>Original practice · unapproved draft</Body></View><Pill label={picked===i?'Selected':'Draft'} tone={picked===i?'blue':'neutral'}/></View></Glass>)}
  <Glass style={st.stack}><Label color={C.blue}>RELEASE GATE</Label><Body>No reviewed question bank is loaded. Approval is required before assigning any activity to real learners.</Body></Glass>
  <Button label="Save draft preview" onPress={()=>save(true)}/>{saved&&<Pill label="Local preview saved · not assigned" tone="green"/>}<Button label="Assign to class — unavailable" disabled/><Note/>
 </Page>}
function ProgressScreen({back,params}:ScreenProps){return <Page title="Class progress" subtitle={String(params?.schoolClass??'SS3 Blue')+' · sample results'} eyebrow={eyebrow} back={back}>
  <Grid><Metric label="Demo submissions" value="9 / 12"/><Metric label="Mean score" value="72%" color={C.green}/></Grid>
  <Glass style={st.stack}><Heading size="md">Activity completion</Heading><Detail label="Example activity" value="Number bases"/><Progress value={75}/><Detail label="Submitted" value="9 learners"/><Detail label="Not yet submitted" value="3 learners"/></Glass>
  <Glass style={st.stack}><Heading size="md">Suggested review topic</Heading><Body>Converting from base two to base ten. This suggestion comes from fictional aggregate results.</Body></Glass><Note>No individual grades or learner records are displayed or loaded.</Note>
 </Page>}
function Redeem({back}:ScreenProps){const[code,set]=useState(''),[done,finish]=useState(false);return <Page title="Join a school pilot" subtitle="Learner seat redemption preview." eyebrow={eyebrow} back={back}>
  <Glass style={st.stack}><Icon name="lock" color={C.blue}/><Heading size="md">Enter an example code</Heading><Body>Use the sample below. Do not enter a real school or student code.</Body><Field label="Example seat code" value={code} placeholder="PREVIEW" onChangeText={x=>{set(x);finish(false)}}/><Button label="Use sample code" variant="secondary" onPress={()=>{set('PREVIEW');finish(false)}}/></Glass>
  <Button label="Show redemption preview" onPress={()=>finish(true)} disabled={code.trim().toUpperCase()!=='PREVIEW'}/>
  {done&&<Glass style={st.stack}><Pill label="Preview complete" tone="green"/><Heading size="sm">Example seat screen</Heading><Body>Nothing was validated. No seat was redeemed and no access was granted.</Body></Glass>}<Note/>
 </Page>}
export const schoolScreens:ScreenSpec[]=[
 {id:'school-home',title:'School workspace',component:SchoolHome},
 {id:'school-seats',title:'Licence seats',component:Seats},
 {id:'school-classes',title:'Classes & staff',component:Classes},
 {id:'teacher-home',title:'Teacher workspace',component:TeacherHome},
 {id:'teacher-assign',title:'Assignment draft',component:Assign},
 {id:'teacher-progress',title:'Class progress',component:ProgressScreen},
 {id:'redeem-seat',title:'Join a school pilot',component:Redeem},
];
