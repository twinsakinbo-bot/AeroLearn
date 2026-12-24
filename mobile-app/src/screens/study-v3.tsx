import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  C, Page, Heading, Body, Label, Button, Row, Pill, Icon, Field, Progress, subjectIcon,
  type ScreenProps, type ScreenSpec,
} from '../ui';

const sx = StyleSheet.create({
  group: { gap: 10 },
  surface: { borderRadius: 16, backgroundColor: C.white, borderColor: C.line, borderWidth: 1, padding: 13, gap: 9 },
  accentSurface: { borderRadius: 16, backgroundColor: '#F0F4FD', borderColor: C.line, borderWidth: 1, padding: 13, gap: 9 },
  flatList: { borderTopWidth: 1, borderBottomWidth: 1, borderColor: C.line, gap: 0 },
  flatRow: { paddingVertical: 6, minHeight: 60, justifyContent: 'center' },
  separator: { height: 1, backgroundColor: C.line },
  metricDivider: { borderLeftWidth: 1, borderColor: C.line, paddingLeft: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  spread: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  flex: { flex: 1, minWidth: 0 },
  label: { color: '#475674', fontSize: 12, fontWeight: '700' },
  chip: { minHeight: 44, paddingHorizontal: 12, borderRadius: 15, justifyContent: 'center', alignItems: 'center', borderWidth: 1 },
  metric: { flex: 1, minWidth: 0, gap: 3, paddingVertical: 3 },
  big: { fontSize: 27, lineHeight: 32, fontWeight: '800', color: '#12203D' },
  day: { minWidth: 33, flex: 1, minHeight: 55, borderRadius: 12, alignItems: 'center', justifyContent: 'center', gap: 3 },
  chart: { flexDirection: 'row', minHeight: 120, alignItems: 'flex-end', gap: 5 },
  barWrap: { flex: 1, alignItems: 'center', gap: 6 },
  barTrack: { height: 88, width: '70%', minWidth: 15, maxWidth: 26, borderRadius: 6, overflow: 'hidden', justifyContent: 'flex-end', backgroundColor: '#E6ECFD' },
  circle: { width: 40, height: 40, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: '#E8EEFF' },
  line: { height: 1, backgroundColor: '#DCE5F5', marginVertical: 9 },
  input: { minHeight: 140, borderRadius: 16, borderWidth: 1, borderColor: '#D4DEF1', backgroundColor: '#FFFFFF', color: '#12203D', padding: 12, fontSize: 16, textAlignVertical: 'top' },
});
const days = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
const dateNumbers = [21,22,23,24,25,26,27];
const subjects = ['Mathematics','Physics','Chemistry','Use of English'];
const subjectCode: Record<string,string> = { Mathematics:'MA', Physics:'PH', Chemistry:'CH', 'Use of English':'EN' };
type Session = { id: string; day: number; subject: string; title: string; time: string; duration: string };
let sessions: Session[] = [
  {id:'s1',day:0,subject:'Physics',title:'Current electricity',time:'16:30',duration:'25 min'},
  {id:'s2',day:2,subject:'Mathematics',title:'Number bases',time:'16:30',duration:'25 min'},
  {id:'s3',day:2,subject:'Chemistry',title:'Mole calculations',time:'17:15',duration:'20 min'},
  {id:'s4',day:4,subject:'Use of English',title:'Reading comprehension',time:'11:00',duration:'20 min'},
];
type Note = {id:string; title:string; subject:string; body:string};
let notes: Note[] = [
  {id:'n1',title:'Number bases',subject:'Mathematics',body:'Read a binary number from right to left. The place values are 1, 2, 4, 8…\n\nExample: 1011₂ = 8 + 0 + 2 + 1 = 11₁₀.'},
  {id:'n2',title:'Current vs. voltage',subject:'Physics',body:'Current is the rate of flow of charge. Voltage is energy transferred per unit charge.\n\nFor a fixed resistor: V = IR.'},
  {id:'n3',title:'The mole',subject:'Chemistry',body:'Use amount in mol = mass ÷ molar mass. Check the units before substituting numbers.'},
];
let calendarEnabled = false;
let challengeJoined = false;

function Select({label,chosen,onPress}:{label:string;chosen:boolean;onPress:()=>void}) {
  return <Pressable accessibilityRole="button" accessibilityState={{selected:chosen}} onPress={onPress}
    style={[sx.chip,{backgroundColor:chosen?C.blue:C.white,borderColor:chosen?C.blue:C.line}]}>
    <Text style={[sx.label,{color:chosen?C.white:C.ink}]}>{label}</Text>
  </Pressable>;
}
function Surface({children,accent=false}:{children:React.ReactNode;accent?:boolean}){
  return <View style={accent?sx.accentSurface:sx.surface}>{children}</View>;
}
function FlatRows({children}:{children:React.ReactNode}){
  const rows=React.Children.toArray(children);
  return <View style={sx.flatList}>{rows.map((child,i)=><React.Fragment key={i}>{i>0&&<View style={sx.separator}/>}<View style={sx.flatRow}>{child}</View></React.Fragment>)}</View>;
}
function Section({title,detail}:{title:string;detail?:string}) {
  return <View style={sx.spread}><Heading size="sm">{title}</Heading>{detail ? <Label>{detail}</Label> : null}</View>;
}
function NoteStatus({children}:{children:React.ReactNode}) {
  return <View style={[sx.row,{alignItems:'flex-start',gap:7,paddingTop:4}]}><Icon name="shield" color={C.muted} size={15}/><Body size={11} style={{flex:1}} color={C.muted}>{children}</Body></View>;
}

function StudyProgress({go,back}:ScreenProps) {
  const [window,setWindow] = useState(0);
  const vals = window ? [8,11,7,12,8,14,9] : [6,12,8,17,9,14,6];
  const stats = window ? ['69','67%','9'] : ['72','74%','11'];
  return <Page title="Your progress" subtitle="A little better, every week." eyebrow="Learning analytics" back={back}>
    <View style={sx.group}>
      <View style={sx.wrap}><Select label="This week" chosen={!window} onPress={()=>setWindow(0)}/><Select label="Last week" chosen={!!window} onPress={()=>setWindow(1)}/></View>
      <View style={sx.spread}><Label>WEEKLY SNAPSHOT</Label><Pill label="Sample data" tone="neutral"/></View>
      <View style={[sx.row,{paddingVertical:6,borderBottomWidth:1,borderColor:C.line}]}>
        {stats.map((n,i)=><View style={[sx.metric,i>0&&sx.metricDivider]} key={i}><Text style={sx.big}>{n}</Text><Body size={11} color={C.muted}>{['Practised','Accuracy','Lessons'][i]}</Body></View>)}
      </View>
      <Surface>
        <Heading size="sm">Practice activity</Heading>
        <Body size={12}>Questions answered per day</Body>
        <View style={sx.chart} accessibilityRole="image" accessibilityLabel={days.map((d,i)=>d+' '+vals[i]+' questions').join(', ')}>
          {vals.map((n,i)=><View style={sx.barWrap} key={days[i]}><Text style={sx.label}>{n}</Text><View style={sx.barTrack}><View style={{height:n*5,backgroundColor:n===Math.max(...vals)?C.blue:'#AFC4FA',borderRadius:6}}/></View><Text style={sx.label}>{days[i].slice(0,1)}</Text></View>)}
        </View>
      </Surface>
      <FlatRows><Row title="Focus areas" subtitle="A short list of topics to revisit" icon="target" onPress={()=>go('weak-topics')}/></FlatRows>
      <NoteStatus>Fictional practice history in this design preview.</NoteStatus>
    </View>
  </Page>;
}
const weakRows = [{subject:'Mathematics',title:'Number bases',score:45,tag:'4 of 9 right'},{subject:'Physics',title:'Current electricity',score:58,tag:'7 of 12 right'},{subject:'Chemistry',title:'Mole calculations',score:64,tag:'7 of 11 right'}];
function WeakTopics({go,back}:ScreenProps) {
  const [filter,setFilter]=useState('All');
  return <Page title="Focus areas" subtitle="Build confidence where you need it most." eyebrow="Study insights" back={back}>
    <View style={sx.group}>
      <View style={sx.wrap}>{['All','Mathematics','Physics','Chemistry'].map(f=><Select key={f} label={f} chosen={f===filter} onPress={()=>setFilter(f)}/>)}</View>
      <FlatRows>{weakRows.filter(t=>filter==='All'||filter===t.subject).map(t=><View key={t.title} style={{paddingVertical:8,gap:8}}>
        <View style={sx.row}><View style={sx.circle}><Icon name={subjectIcon(t.subject)} color={C.blueDeep} size={21}/></View><View style={sx.flex}><Label>{t.subject}</Label><Heading size="sm">{t.title}</Heading></View><Body size={12}>{t.tag}</Body></View>
        <Progress value={t.score/100} color={t.score<50?C.orange:C.blue}/>
        <Button label="Try a short practice" onPress={()=>go('practice')} variant="secondary" icon="target"/>
      </View>)}</FlatRows>
      <NoteStatus>These focus areas use fictional practice history. Personalised suggestions are not connected.</NoteStatus>
    </View>
  </Page>;
}

function Timetable({go,back,params}:ScreenProps) {
  const [day,setDay]=useState(typeof params?.day==='number' ? params.day : 2);
  const list=sessions.filter(s=>s.day===day).sort((a,b)=>a.time.localeCompare(b.time));
  return <Page title="Study timetable" subtitle="Make a little time for what matters." eyebrow="Your study plan" back={back}
    footer={<Button label="Add study session" icon="plus" onPress={()=>go('timetable-edit',{day})}/>}>
    <View style={sx.group}>
      <View style={sx.group}>
        <View style={sx.spread}><Heading size="sm">21–27 December</Heading><Pill label="WAT" tone="neutral"/></View>
        <View style={[sx.row,{gap:4}]}>{days.map((d,i)=><Pressable key={d} accessibilityRole="button" accessibilityLabel={d+' '+dateNumbers[i]+' December'} accessibilityState={{selected:day===i}} onPress={()=>setDay(i)} style={[sx.day,{backgroundColor:day===i?C.blue:C.white,borderWidth:1,borderColor:day===i?C.blue:C.line}]}>
          <Text style={[sx.label,{color:day===i?C.white:C.muted}]}>{d}</Text><Text style={{fontSize:16,fontWeight:'800',color:day===i?C.white:C.ink}}>{dateNumbers[i]}</Text>
        </Pressable>)}</View>
      </View>
      <Section title={days[day]+' '+dateNumbers[day]} detail={list.length+' scheduled'}/>
      {list.length ? <FlatRows>{list.map(s=><Pressable key={s.id} accessibilityRole="button" accessibilityLabel={s.title} onPress={()=>go('timetable-edit',{day,id:s.id})} style={[sx.row,{paddingVertical:8}]}>
        <View style={{width:58,gap:2}}><Heading size="sm">{s.time}</Heading><Body size={11}>{s.duration}</Body></View>
        <View style={{width:3,height:42,borderRadius:2,backgroundColor:C.blue}}/>
        <View style={sx.flex}><Label>{s.subject}</Label><Heading size="sm">{s.title}</Heading></View><Icon name="chevron" size={16} color={C.muted}/>
      </Pressable>)}</FlatRows> : <Surface><Body>No study sessions today. Add one or give yourself a break.</Body></Surface>}
      <Row title="Calendar sync" subtitle="Optional read-only subscription" icon="calendar" onPress={()=>go('calendar-sync')}/>
      <NoteStatus>Sample timetable, stored only for this preview. Times are WAT.</NoteStatus>
    </View>
  </Page>;
}
function TimetableEdit({go,back,params}:ScreenProps) {
  const current=sessions.find(s=>s.id===params?.id);
  const [day,setDay]=useState<number>(current?.day??(typeof params?.day==='number'?params.day:2));
  const [sub,setSub]=useState(current?.subject??subjects[0]);
  const [title,setTitle]=useState(current?.title??'');
  const [time,setTime]=useState(current?.time??'16:30');
  const [duration,setDuration]=useState(current?.duration??'25 min');
  const [error,setError]=useState('');
  const save=()=>{
    if(!title.trim()||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)){setError('Add a topic and a valid 24-hour time, such as 16:30.');return;}
    const minute=(v:string)=>Number(v.slice(0,2))*60+Number(v.slice(3));
    const start=minute(time), end=start+parseInt(duration,10);
    if(end>1440){setError('Choose a time that finishes before midnight.');return;}
    if(sessions.some(s=>s.day===day&&s.id!==current?.id&&minute(s.time)<end&&minute(s.time)+parseInt(s.duration,10)>start)){setError('This overlaps another session. Pick a different time.');return;}
    const next={id:current?.id??'s'+Date.now(),day,subject:sub,title:title.trim(),time,duration};
    sessions=[...sessions.filter(s=>s.id!==next.id),next]; go('timetable',{day});
  };
  return <Page title={current?'Edit study session':'New study session'} subtitle="Times are in West Africa Time." eyebrow="Timetable" back={back} footer={<Button label="Save session" icon="check" onPress={save}/>}>
    <View style={sx.group}>
      <Label>DAY</Label><View style={sx.wrap}>{days.map((d,i)=><Select key={d} label={d} chosen={i===day} onPress={()=>setDay(i)}/>)}</View>
      <View style={sx.separator}/><Label>SUBJECT</Label><View style={sx.wrap}>{subjects.map(s=><Select key={s} label={s} chosen={s===sub} onPress={()=>setSub(s)}/>)}</View>
      <Field label="Topic" value={title} placeholder="e.g. Number bases" onChangeText={setTitle}/>
      <Field label="Start time (WAT)" value={time} placeholder="16:30" onChangeText={setTime}/>
      <Label>DURATION</Label><View style={sx.wrap}>{['15 min','20 min','25 min','40 min'].map(d=><Select key={d} label={d} chosen={d===duration} onPress={()=>setDuration(d)}/>)}</View>
      {error?<Body color={C.red}>{error}</Body>:null}
      {current?<Button label="Remove sample session" variant="ghost" onPress={()=>{sessions=sessions.filter(s=>s.id!==current.id);go('timetable',{day});}}/>:null}
    </View>
  </Page>;
}

function CalendarSync({back}:ScreenProps) {
  const [enabled,setEnabled]=useState(calendarEnabled);
  const apply=(value:boolean)=>{calendarEnabled=value;setEnabled(value);};
  return <Page title="Calendar sync" subtitle="Your study timetable, in your own calendar." eyebrow="Optional connection" back={back}>
    <View style={sx.group}>
      <Surface accent><View style={sx.row}><View style={sx.circle}><Icon name="calendar" size={24} color={C.blue}/></View><View style={sx.flex}><Heading size="sm">Read-only subscription</Heading><Body size={12}>AeroLearn stays the source of truth.</Body></View></View></Surface>
      <View style={sx.group}>
        <View style={sx.spread}><Heading size="sm">Subscription status</Heading><Pill label={enabled?'Demo enabled':'Off'} tone={enabled?'green':'neutral'}/></View>
        <Body size={14} color={C.muted}>Your calendar provider chooses how often to refresh. AeroLearn does not read your personal calendar.</Body>
        <Button label={enabled?'Revoke demo subscription':'Enable demo subscription'} variant={enabled?'secondary':'primary'} onPress={()=>apply(!enabled)} icon={enabled?'lock':'calendar'}/>
        {enabled?<Button label="Copy link · unavailable in preview" variant="secondary" disabled/>:null}
      </View>
      <NoteStatus>No calendar account is connected. The preview will not create, copy, revoke, or export a real link.</NoteStatus>
    </View>
  </Page>;
}

function Notes({go,back}:ScreenProps) {
  const [search,setSearch]=useState('');
  const filtered=notes.filter(n=>(n.title+' '+n.subject).toLowerCase().includes(search.toLowerCase().trim()));
  return <Page title="My notes" subtitle="Your explanations, in your own words." eyebrow="Study tools" back={back}
    footer={<Button label="New note" icon="plus" onPress={()=>go('note-detail')}/>}>
    <View style={sx.group}>
      <Field label="Search notes" placeholder="Try Number bases" value={search} onChangeText={setSearch}/>
      <Section title="Saved notes" detail={String(filtered.length)}/>
      {filtered.length?<FlatRows>{filtered.map(n=><Row key={n.id} title={n.title} subtitle={n.subject} icon={subjectIcon(n.subject)} onPress={()=>go('note-detail',{id:n.id})}/>)}</FlatRows>:<Surface><Body>No notes match this search.</Body></Surface>}
      <NoteStatus>Sample notes are stored only in this preview session.</NoteStatus>
    </View>
  </Page>;
}
function NoteDetail({go,back,params}:ScreenProps) {
  const n=notes.find(x=>x.id===params?.id);
  const [title,setTitle]=useState(n?.title??'');
  const [subject,setSubject]=useState(n?.subject??subjects[0]);
  const [body,setBody]=useState(n?.body??'');
  return <Page title={n?'Edit note':'New note'} subtitle="Capture an explanation you’ll remember." eyebrow="My notes" back={back}
    footer={<Button label="Save note" disabled={!title.trim()||!body.trim()} icon="check" onPress={()=>{const next={id:n?.id??'n'+Date.now(),title:title.trim(),subject,body:body.trim()};notes=[next,...notes.filter(x=>x.id!==next.id)];go('notes');}}/>}>
    <View style={sx.group}>
      <View style={sx.group}>
        <Field label="Title" placeholder="e.g. The mole" value={title} onChangeText={setTitle}/>
        <Label>SUBJECT</Label><View style={sx.wrap}>{subjects.map(s=><Select key={s} label={s} chosen={s===subject} onPress={()=>setSubject(s)}/>)}</View>
        <Label>NOTE</Label><TextInput accessibilityLabel="Note body" placeholder="Write your note" placeholderTextColor={C.muted} value={body} onChangeText={setBody} multiline style={sx.input}/>
      </View>
      {n?<Button label="Delete sample note" variant="ghost" onPress={()=>{notes=notes.filter(x=>x.id!==n.id);go('notes');}}/>:null}
    </View>
  </Page>;
}

const packs=[{id:'math',name:'Number bases',sub:'Mathematics · 4 sample cards',subject:'Mathematics'},{id:'physics',name:'Current electricity',sub:'Physics · 3 sample cards',subject:'Physics'},{id:'chem',name:'Mole calculations',sub:'Chemistry · 4 sample cards',subject:'Chemistry'}];
let savedPacks=['math'];
function Downloads({back}:ScreenProps) {
  const [saved,setSaved]=useState(savedPacks);
  const [view,setView]=useState('All packs');
  function toggle(id:string){const next=saved.includes(id)?saved.filter(x=>x!==id):[...saved,id];savedPacks=next;setSaved(next);}
  const shown=packs.filter(p=>view==='All packs'||saved.includes(p.id));
  return <Page title="Downloads" subtitle="Keep your next study topic close." eyebrow="Study tools" back={back}>
    <View style={sx.group}>
      <View style={sx.wrap}>{['All packs','Saved'].map(v=><Select label={v} key={v} chosen={view===v} onPress={()=>setView(v)}/>)}</View>
      {shown.length?<FlatRows>{shown.map(p=><View key={p.id} style={{gap:8,paddingVertical:7}}>
        <View style={sx.row}><View style={sx.circle}><Icon name={subjectIcon(p.subject)} color={C.blueDeep}/></View><View style={sx.flex}><Heading size="sm">{p.name}</Heading><Body size={12}>{p.sub}</Body></View>{saved.includes(p.id)&&<Icon name="check" color={C.green} size={19}/>}</View>
        {saved.includes(p.id)&&<Body size={11} color={C.green}>Saved in preview</Body>}
        <Button label={saved.includes(p.id)?'Remove demo pack':'Save demo pack'} icon={saved.includes(p.id)?'check':'download'} variant="secondary" onPress={()=>toggle(p.id)}/>
      </View>)}</FlatRows>:<Surface><Body>No sample packs saved yet.</Body></Surface>}
      <NoteStatus>No files are downloaded and offline lesson access isn’t wired up yet.</NoteStatus>
    </View>
  </Page>;
}
function Challenges({go,back}:ScreenProps) {
  const [joined,setJoined]=useState(challengeJoined);
  return <Page title="Study challenges" subtitle="Small goals make great habits." eyebrow="Motivation" back={back}>
    <View style={sx.group}>
      <Surface accent>
        <View style={sx.row}><View style={[sx.circle,{backgroundColor:C.softOrange}]}><Icon name="flame" size={25} color={C.orange}/></View><View style={sx.flex}><Label>WEEKLY CHALLENGE</Label><Heading size="md">Three-day focus</Heading></View></View><Body>Practise on three different days this week.</Body>
        {joined?<><View style={sx.spread}><Label>DEMO PROGRESS</Label><Label>1 / 3 days</Label></View><Progress value={1/3}/></>:null}
        <Button label={joined?'Go to practice':'Join demo challenge'} icon="target" onPress={()=>{if(joined)go('practice');else{challengeJoined=true;setJoined(true);}}}/>
      </Surface>
      <Section title="More challenges"/>
      <View style={{gap:7,paddingVertical:5}}><View style={sx.spread}><Heading size="sm">Lesson explorer</Heading><Pill label="Sample" tone="neutral"/></View><Body size={13}>Finish two lessons in subjects you’re studying.</Body><Button label="Browse lessons" variant="secondary" onPress={()=>go('learn')}/></View>
      <FlatRows><Row title="Leaderboard" subtitle="See sample rankings" icon="star" onPress={()=>go('leaderboard')}/></FlatRows>
      <NoteStatus>These challenges and progress values are fictional preview data.</NoteStatus>
    </View>
  </Page>;
}

type RankRow = { alias:string; initials:string; xp:number; shade:string; ink:string; glyph:string; own?:boolean };
const profiles: Record<string,Omit<RankRow,'xp'>> = {
  nova:{alias:'Nova',initials:'N',shade:'#FCE5C9',ink:'#8B4E15',glyph:'star'},
  orbit:{alias:'Orbit',initials:'O',shade:'#DBE7FF',ink:'#234A98',glyph:'target'},
  sage:{alias:'Sage',initials:'S',shade:'#DAF1E8',ink:'#14674F',glyph:'book'},
  you:{alias:'You',initials:'Y',shade:'#E5D9FD',ink:'#633C9B',glyph:'person',own:true},
  river:{alias:'River',initials:'R',shade:'#D5EEF7',ink:'#1B6481',glyph:'wave'},
};
const rankPeriod=(period:string):RankRow[]=>{
  const entries: [string,number][] = period==='This week'?[['nova',1240],['orbit',1120],['sage',950],['you',820],['river',740]]:[['orbit',1170],['nova',1025],['you',910],['sage',850],['river',730]];
  return entries.map(([id,xp])=>({...profiles[id],xp}));
};
const xpText=(xp:number)=>xp.toLocaleString('en-US');
function RankAvatar({person,size=40,medal}:{person:RankRow;size?:number;medal?:string}) {
  return <View style={{position:'relative',width:size,height:size,alignItems:'center',justifyContent:'center'}}>
    <View style={{width:size,height:size,borderRadius:size,backgroundColor:person.shade,alignItems:'center',justifyContent:'center'}}>
      <Icon name={person.glyph} color={person.ink} size={Math.round(size*.46)}/>
    </View>
    {medal&&<View style={[lb.medal,{borderColor:'#FFFFFF',backgroundColor:medal==='1'?'#FFE9A7':medal==='2'?'#E4ECFA':'#FCE2CC'}]}><Text style={{fontSize:10,fontWeight:'900',color:'#4C412D'}}>{medal}</Text></View>}
  </View>;
}
function Leaderboard({back,go}:ScreenProps) {
  const [period,setPeriod]=useState('This week');
  const rows=rankPeriod(period), ownRank=rows.findIndex(r=>r.own)+1, own=rows[ownRank-1];
  return <Page title="Leaderboard" subtitle="Small wins add up. Keep showing up." eyebrow="STUDY STREAKS" back={back}>
    <View style={lb.segment}>
        {['This week','Last week'].map(w=><Pressable key={w} accessibilityRole="button" accessibilityState={{selected:w===period}} onPress={()=>setPeriod(w)} style={[lb.segmentItem,w===period&&lb.selectedSegment]}><Text style={[lb.segmentText,w===period&&{color:C.blueDeep}]}>{w}</Text></Pressable>)}
    </View>
    <Surface>
      <View style={sx.spread}><View style={[sx.flex,{gap:1}]}><Label color={C.blueDeep}>TOP LEARNERS</Label><Heading size="sm">{period==='This week'?'21–27 December':'14–20 December'}</Heading></View><Pill label="Preview" tone="blue"/></View>
      <View style={lb.podium} accessibilityLabel="Top three fictional learners">
        {[2,1,3].map(rank=>{const p=rows[rank-1],h=rank===1?45:rank===2?27:20;return <View key={rank} style={lb.podiumColumn} accessible accessibilityLabel={`${rank}. ${p.alias}, ${xpText(p.xp)} XP`}>
          <RankAvatar person={p} size={rank===1?58:46} medal={String(rank)}/>
          <Text numberOfLines={1} style={{color:C.ink,fontSize:13,fontWeight:'800',maxWidth:'100%'}}>{p.alias}</Text>
          <Text style={{color:C.muted,fontWeight:'700',fontSize:11}}>{xpText(p.xp)} XP</Text>
          <View style={[lb.podiumStep,{height:h,backgroundColor:rank===1?'#F9D985':rank===2?'#DCE7FA':'#F6D7BC'}]}><Text style={{fontSize:rank===1?20:15,fontWeight:'900',color:rank===1?'#85500C':rank===2?'#36558B':'#905022'}}>{rank}</Text></View>
        </View>})}
      </View>
    </Surface>
    <Surface accent>
      <View style={sx.row}><RankAvatar person={own} size={39}/><View style={[sx.flex,{gap:2}]}><Heading size="sm">Your position</Heading><Body size={12}>{xpText(own.xp)} XP · {period.toLowerCase()}</Body></View><View style={{alignItems:'flex-end'}}><Text style={{color:C.blueDeep,fontSize:23,fontWeight:'900',lineHeight:25}}>#{ownRank}</Text><Text style={{fontSize:10,fontWeight:'700',color:C.muted}}>sample rank</Text></View></View>
    </Surface>
    <View style={sx.spread}><Heading size="sm">Rankings</Heading><Label>XP EARNED</Label></View>
    <View style={sx.flatList}>{rows.map((p,i)=><View key={p.alias} accessible accessibilityLabel={`Rank ${i+1}, ${p.alias}, ${xpText(p.xp)} XP`} style={[lb.rankRow,p.own&&lb.ownRow,i===rows.length-1&&{borderBottomWidth:0}]}>
      <Text style={{fontSize:12,fontWeight:'800',color:p.own?C.blueDeep:C.muted,width:22,textAlign:'center'}}>{String(i+1).padStart(2,'0')}</Text><RankAvatar person={p} size={32}/><View style={sx.flex}><Heading size="sm">{p.alias}{p.own?' · Your position':''}</Heading></View><Text style={{color:p.own?C.blueDeep:C.ink,fontSize:13,fontWeight:'800'}}>{xpText(p.xp)}<Text style={{color:C.muted,fontSize:10}}> XP</Text></Text>
    </View>)}</View>
    <Button label="Continue practising" onPress={()=>go('practice')} variant="secondary" icon="target"/>
    <NoteStatus>Fictional aliases, ranks and XP for this design preview. No real learner information is shared.</NoteStatus>
  </Page>;
}
const lb = StyleSheet.create({
  segment:{flexDirection:'row',gap:4,backgroundColor:'#EAF0F8',padding:3,borderRadius:15},segmentItem:{flex:1,minHeight:44,alignItems:'center',justifyContent:'center',borderRadius:12,borderWidth:1,borderColor:'transparent'},selectedSegment:{backgroundColor:C.white,borderColor:C.line},segmentText:{fontSize:13,fontWeight:'800',color:C.muted},
  hero:{padding:12,gap:10,borderRadius:26},podium:{flexDirection:'row',alignItems:'flex-end',gap:7,paddingTop:5},podiumColumn:{flex:1,minWidth:0,alignItems:'center',gap:4},podiumStep:{borderRadius:8,width:'100%',justifyContent:'center',alignItems:'center'},medal:{position:'absolute',right:-3,bottom:-1,borderWidth:1.5,width:21,height:21,borderRadius:12,alignItems:'center',justifyContent:'center'},rankRow:{minHeight:46,paddingHorizontal:5,paddingVertical:5,flexDirection:'row',gap:9,alignItems:'center',borderBottomWidth:1,borderColor:'#DCE6F4'},ownRow:{backgroundColor:'#EEF3FE',borderRadius:8,borderBottomWidth:0},
});

export const studyV3Screens: ScreenSpec[] = [
  {id:'progress',title:'Progress',component:StudyProgress},
  {id:'weak-topics',title:'Focus areas',component:WeakTopics},
  {id:'timetable',title:'Study timetable',component:Timetable},
  {id:'timetable-edit',title:'Edit study session',component:TimetableEdit},
  {id:'calendar-sync',title:'Calendar sync',component:CalendarSync},
  {id:'notes',title:'My notes',component:Notes},
  {id:'note-detail',title:'Note editor',component:NoteDetail},
  {id:'downloads',title:'Downloads',component:Downloads},
  {id:'challenges',title:'Study challenges',component:Challenges},
  {id:'leaderboard',title:'Leaderboard',component:Leaderboard},
];
