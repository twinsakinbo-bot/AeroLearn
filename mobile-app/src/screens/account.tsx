import React, {useState} from 'react';
import {View, Pressable, StyleSheet, Text} from 'react-native';
import {Page, Heading, Body, Label, Glass, Button, Pill, Icon, Row, Field, C, type ScreenSpec, type ScreenProps} from '../ui';

const audience = {name:'Ada Okafor', email:'ada@example.test'};
// Static design-review catalogue copied from AeroLearn web lib/plans.ts.
// No live DB read or entitlement synchronization is performed in this prototype.
const planList = [
  {id:'weekly',name:'Weekly',price:'₦800',period:'7 days',note:'A focused week of revision'},
  {id:'monthly',name:'Monthly',price:'₦2,000',period:'30 days',note:'Holiday offer · standard ₦2,500'},
  {id:'term',name:'One Term',price:'₦4,000',period:'90 days',note:'One school term'},
  {id:'annual',name:'Full Year',price:'₦15,000',period:'365 days',note:'Study across the school year'},
  {id:'jamb_sprint',name:'JAMB Sprint',price:'₦5,000',period:'42 days',note:'Six weeks of JAMB preparation',season:'JAMB'},
  {id:'waec_final',name:'WAEC Final Lap',price:'₦6,000',period:'70 days',note:'Ten weeks of WAEC preparation',season:'WAEC'},
  {id:'jamb_waec',name:'Both Exams',price:'₦9,000',period:'210 days',note:'JAMB and WAEC preparation',season:'JAMB + WAEC'},
  {id:'lifetime',name:'Lifetime',price:'₦25,000',period:'One payment',note:'No renewal period'},
];
const Ink = '#12203D';
function Section({children}:{children:React.ReactNode}) {
  return <View style={s.section}><Label>{children}</Label></View>;
}
function Preview({children='Preview only. No changes leave this device.'}:{children?:React.ReactNode}) {
  return <View style={s.note}><Icon name="shield" color={C.blue} size={16}/><Body size={13} color={C.muted} style={s.flex}>{children}</Body></View>;
}
function Person({name=audience.name, detail='Student account', size=50}:{name?:string;detail?:string;size?:number}) {
  const initials=name.trim().split(/\s+/).filter(Boolean).slice(0,2).map(n=>n[0]?.toUpperCase()).join('') || 'A';
  return <View style={s.person}><View style={[s.avatar,{width:size,height:size,borderRadius:size/2}]}><Text style={[s.initials,{fontSize:size*.32}]}>{initials}</Text></View><View style={s.flex}><Heading size="sm">{name.trim() || 'Student'}</Heading><Body color={C.muted} size={13}>{detail}</Body></View></View>;
}
function Toggle({label,detail,value,onChange}:{label:string;detail:string;value:boolean;onChange:()=>void}) {
  return <Pressable accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{checked:value}} onPress={onChange} style={({pressed})=>[s.toggleRow,pressed&&s.press]}><View style={s.flex}><Heading size="sm">{label}</Heading><Body size={13} color={C.muted}>{detail}</Body></View><View style={[s.switch,value&&{backgroundColor:C.blue}]}><View style={[s.knob,value&&s.knobOn]}/></View></Pressable>;
}
function More({go,params}:ScreenProps) {
  const name=typeof params?.name==='string'?params.name:audience.name;
  const menus=[
    {label:'Your account',links:[['profile','Profile','Name and study preferences','user'],['settings','Settings','Reminders, privacy and display','settings'],['subscription','Plan & billing','Basic plan · explore Pro','star']]},
    {label:'Study tools',links:[['notes','Notes','Keep a revision notebook','book'],['downloads','Downloads','Preview saved lessons','download'],['timetable','Timetable','Plan your study week','calendar'],['homework','Homework','Review sample assignments','book'],['essay','Essay coach','Preview feedback on your writing','spark'],['weak-topics','Weak topics','Choose what to revise next','target'],['challenges','Challenges','Try a short study goal','star'],['leaderboard','Leaderboard','Explore example rankings','chart'],['store','Aero Store','Explore demo coin rewards','coin'],['referral','Refer a friend','See how invites could work','plus']]},
    {label:'Chat & support',links:[['messages','Chat','Exam groups and private study circles','message'],['inbox','Inbox','AeroLearn announcements and support updates','mail'],['help','Help centre','Answers about plans and practice','shield'],['legal','About & policies','Privacy, terms and refunds','book']]},
  ];
  return <Page title="Account" subtitle="Your account and study tools.">
    <Glass onPress={()=>go('profile')}><View style={s.split}><Person name={name} detail="AeroLearn · Basic"/><Icon name="chevron" color={C.blue} size={18}/></View></Glass>
    {menus.map(m=><View key={m.label}><Section>{m.label}</Section>{m.links.filter(([id])=>id!=='homework'||params?.track==='school').map(([id,title,subtitle,icon])=><Row key={id} title={title} subtitle={subtitle} icon={icon} onPress={()=>go(id)}/>)}</View>)}
  </Page>;
}
function Profile({go,back,params}:ScreenProps) {
  const initial=typeof params?.name==='string'?params.name:audience.name;
  const [name,setName]=useState(initial); const [saved,setSaved]=useState(initial);
  const [edited,setEdited]=useState(false);
  const track=params?.track==='school'?String(params?.grade || 'School learner'):'JAMB preparation';
  return <Page title="Your profile" subtitle="Manage the details shown on your account." back={back} footer={<Button label="Save preview changes" disabled={!name.trim() || name.trim()===saved} onPress={()=>{setSaved(name.trim());setEdited(true);}}/>}>
    <Glass tone="blue"><Person name={saved} detail={track} size={64}/></Glass>
    <Section>Personal details</Section>
    <Field label="Display name" value={name} onChangeText={setName} placeholder="e.g. Ada Okafor"/>
    <Glass><Label>Email address</Label><Body>{audience.email}</Body><Body size={13} color={C.muted}>Fictional account for design review.</Body></Glass>
    <Section>Learning setup</Section>
    <Row title={track} subtitle="Preview subject selection" icon="target" onPress={()=>go('onboard-track')}/>
    {edited&&<Pill tone="green" label="Saved in this preview"/>}
    <Section>Your account</Section><Glass><Row title="Plan & billing" icon="star" onPress={()=>go('subscription')}/><Row title="Settings" icon="settings" onPress={()=>go('settings')}/><Row title="All study tools" icon="grid" onPress={()=>go('more')}/></Glass>
  </Page>;
}
function Settings({go,back}:ScreenProps) {
  const [reduced,setReduced]=useState(false);
  const [large,setLarge]=useState(false);
  return <Page title="Settings" subtitle="Make AeroLearn work for you." back={back}>
    <Section>Preferences</Section>
    <Row title="Notifications" subtitle="Study reminders and app updates" icon="bell" onPress={()=>go('notifications')}/>
    <Row title="Privacy & data" subtitle="Access, preferences and data controls" icon="shield" onPress={()=>go('privacy')}/>
    <Section>Accessibility</Section>
    <Glass><Toggle label="Reduced motion" detail="Preview how the preference is presented." value={reduced} onChange={()=>setReduced(!reduced)}/><View style={s.line}/><Toggle label="Larger text" detail="Preview preference; device settings apply to the real app." value={large} onChange={()=>setLarge(!large)}/></Glass>
    {large&&<Glass><Body size={20}>A larger text sample for easy reading.</Body></Glass>}
    <Section>App & account</Section>
    <Row title="Help centre" icon="message" onPress={()=>go('help')}/><Row title="About & policies" icon="book" onPress={()=>go('legal')}/>
    <Preview>These settings are local and reset when the preview reloads.</Preview>
  </Page>;
}
function Privacy({go,back}:ScreenProps) {
  const [memory,setMemory]=useState(false);
  const [show,setShow]=useState(false);
  return <Page title="Privacy & data" subtitle="Choose what you share." back={back}>
    <Glass tone="blue"><Label>YOUR DATA</Label><Heading size="md">Your study is yours.</Heading><Body color={C.muted}>Manage optional information separately from the details needed to run your account.</Body></Glass>
    <Section>Optional preferences</Section>
    <Glass><Toggle label="Remember study preferences" detail="Preview a setting for optional account memory." value={memory} onChange={()=>setMemory(!memory)}/></Glass>
    <Section>Account controls</Section>
    <Row title="View privacy policy" subtitle="Preview our policy links" icon="book" onPress={()=>go('legal',{policy:'Privacy policy'})}/>
    <Row title="Account data request" subtitle="See the request confirmation screen" icon="shield" onPress={()=>setShow(!show)}/>
    {show&&<Glass><Heading size="sm">Data requests</Heading><Body color={C.muted}>This preview cannot export or delete account data. No request has been submitted.</Body></Glass>}
    <Preview>No personal information is collected by this prototype.</Preview>
  </Page>;
}
function Notifications({back}:ScreenProps) {
  const [study,setStudy]=useState(true),[mock,setMock]=useState(true),[news,setNews]=useState(false);
  return <Page title="Notifications" subtitle="Pick the updates you want to see." back={back}>
    <Glass tone="blue"><View style={s.split}><Heading size="md">Stay on track</Heading><Icon name="bell" color={C.blue} size={23}/></View><Body color={C.muted}>A reminder for your next study session, not a flood of alerts.</Body></Glass>
    <Section>Study alerts</Section>
    <Glass><Toggle label="Timetable reminders" detail="Before a planned study session." value={study} onChange={()=>setStudy(!study)}/><View style={s.line}/><Toggle label="Mock progress alerts" detail="Updates about your own practice." value={mock} onChange={()=>setMock(!mock)}/></Glass>
    <Section>Optional alerts</Section>
    <Glass><Toggle label="Product updates" detail="New features and AeroLearn offers." value={news} onChange={()=>setNews(!news)}/></Glass>
    <Preview>No push permissions are requested in this preview.</Preview>
  </Page>;
}
function Subscription({go,back}:ScreenProps) {
  return <Page title="Plan & billing" subtitle="See your access and compare plans." back={back}>
    <Glass tone="blue"><View style={s.split}><Pill label="CURRENT PLAN" tone="blue"/><Icon name="star" color={C.blue} size={23}/></View><Heading size="lg">AeroLearn Basic</Heading><Body color={C.muted}>Free to start. No active paid subscription on this demo account.</Body></Glass>
    <Section>Included</Section>
    <Glass><Feature text="Starter lessons and practice"/><Feature text="Saved progress for your subjects"/><Feature text="Up to two mocks weekly where eligible"/></Glass>
    <Section>Billing history</Section>
    <Glass><Heading size="sm">No payments yet</Heading><Body color={C.muted}>Your receipts would appear here after payment review.</Body></Glass>
    <Button label="Explore Pro plans" icon="spark" onPress={()=>go('plans')}/>
    <Preview>Plan names and rates use the current website catalogue snapshot. Your subscription and payment history are fictional; the app is not connected to the database.</Preview>
  </Page>;
}
function Feature({text}:{text:string}) {
  return <View style={s.feature}><Icon name="check" color={C.green} size={17}/><Body size={14} style={s.flex}>{text}</Body></View>;
}
function Plans({go,back}:ScreenProps) {
  const [choice,setChoice]=useState('monthly');
  const selected=planList.find(p=>p.id===choice)!;
  return <Page title="Explore Pro" subtitle="Choose from AeroLearn’s existing plan catalogue." back={back} footer={<Button label={'Preview checkout · '+selected.price} onPress={()=>go('checkout',{planId:choice})}/>}>
    <Glass tone="blue"><View style={s.split}><View style={s.flex}><Pill label="CURRENT PLAN" tone="blue"/><Heading size="md">Basic · Free</Heading><Body size={13}>Stay on Basic, or explore paid plans.</Body></View><Heading size="lg" color={C.blue}>₦0</Heading></View></Glass>
    <Glass tone="dark" style={{padding:12}}><View style={s.split}><Pill label="HOLIDAY OFFER" tone="orange"/><Heading size="sm" color="#FFFFFF">₦2,000 Monthly</Heading></View><Body color="#E4EDFF" size={12}>20% off ₦2,500 through 15 Jan 2027. Eligible new students can claim one free month; limited availability, one per student.</Body></Glass>
    <Section>REGULAR PLANS</Section>
    {planList.filter(p=>!p.season).map(p=><Pressable key={p.id} onPress={()=>setChoice(p.id)} accessibilityRole="radio" accessibilityLabel={p.name+', '+p.price} accessibilityState={{checked:choice===p.id}} style={({pressed})=>[s.option,choice===p.id&&s.selected,pressed&&s.press]}><View style={s.flex}><Heading size="sm">{p.name}</Heading><Body color={C.muted} size={12}>{p.note}</Body></View><View><Heading size="sm" color={C.blue}>{p.price}</Heading><Body size={11} color={C.muted}>{p.period}</Body></View><View style={[s.radio,choice===p.id&&s.radioOn]}/></Pressable>)}
    <Section>EXAM SEASON PLANS</Section>
    {planList.filter(p=>p.season).map(p=><Pressable key={p.id} onPress={()=>setChoice(p.id)} accessibilityRole="radio" accessibilityLabel={p.name+', '+p.price} accessibilityState={{checked:choice===p.id}} style={({pressed})=>[s.option,choice===p.id&&s.selected,pressed&&s.press]}><View style={s.flex}><Heading size="sm">{p.name}</Heading><Body color={C.muted} size={12}>{p.note}</Body></View><View><Heading size="sm" color={C.blue}>{p.price}</Heading><Body size={11} color={C.muted}>{p.period}</Body></View><View style={[s.radio,choice===p.id&&s.radioOn]}/></Pressable>)}
    <Preview>Existing web catalogue snapshot (lib/plans.ts, plus holiday display price). Live database verification and account-specific eligibility are pending; no invented plans, payment, or renewal in this prototype.</Preview>
  </Page>;
}
function Checkout({go,back,params}:ScreenProps) {
  const p=planList.find(item=>item.id===params?.planId)??planList[1];
  return <Page title="Checkout" subtitle="Review the selected plan." back={back} footer={<Button label="Preview receipt screen" onPress={()=>go('receipt',{planId:p.id})}/>}>
    <Glass tone="blue"><View style={s.split}><View style={s.flex}><Label>ORDER SUMMARY</Label><Heading size="md">{p.name}</Heading><Body color={C.muted}>{p.period} · one purchase</Body>{p.id==='monthly'&&<Body size={13} color={C.muted}>Holiday price · normally ₦2,500</Body>}</View><Heading size="lg" color={C.blue}>{p.price}</Heading></View></Glass>
    <Section>Payment method</Section>
    <Glass><View style={s.split}><Heading size="sm">Bank transfer</Heading><Pill label="PREVIEW" tone="neutral"/></View><Body color={C.muted}>The finished flow can show verified payment instructions and a receipt upload after backend approval. No bank details are included here.</Body></Glass>
    <Preview>Do not send money. This design does not process payments or grant Pro.</Preview>
  </Page>;
}
function Receipt({go,back,params}:ScreenProps) {
  const p=planList.find(item=>item.id===params?.planId)??planList[1];
  return <Page title="Payment receipt" subtitle="Review the proposed verification flow." back={back}>
    <Glass tone="blue"><View style={s.split}><Label>EXAMPLE RECEIPT</Label><Pill label="NOT SUBMITTED" tone="orange"/></View><Heading size="md">{p.name}</Heading><Body color={C.muted}>Example amount · {p.price}</Body>{p.id==='monthly'&&<Body size={13} color={C.muted}>Holiday price · normally ₦2,500</Body>}</Glass>
    <Section>Upload</Section>
    <Glass><Icon name="plus" color={C.blue} size={25}/><Heading size="sm">Attach transfer receipt</Heading><Body size={14} color={C.muted}>File selection stays disabled until the secure payment flow is approved.</Body><Button label="Choose receipt" disabled variant="secondary"/></Glass>
    <Preview>No files were uploaded and no payment was taken.</Preview>
    <Button label="Back to your plan" variant="secondary" onPress={()=>go('subscription')}/>
  </Page>;
}
const rewards=[{id:'badge',name:'Focus badge',price:40,note:'A little reward for a steady study streak.',icon:'star'},{id:'theme',name:'Midnight theme',price:80,note:'A darker look for late-night study.',icon:'spark'}];
function Store({back}:ScreenProps) {
  const [items,setItems]=useState<string[]>([]);
  const coins=120-rewards.reduce((n,r)=>n+(items.includes(r.id)?r.price:0),0);
  return <Page title="Aero Store" subtitle="Preview rewards for consistent study." back={back}>
    <Glass tone="blue"><View style={s.split}><View><Label>DEMO AERO COINS</Label><Heading size="lg">{coins} coins</Heading></View><Icon name="coin" color={C.orange} size={32}/></View></Glass>
    <Section>Available rewards</Section>
    {rewards.map(r=><Glass key={r.id}><View style={s.split}><Heading size="sm">{r.name}</Heading><Pill label={r.price+' coins'} tone="orange"/></View><Body color={C.muted} size={14}>{r.note}</Body><Button label={items.includes(r.id)?'Added to preview':'Try reward'} disabled={items.includes(r.id)||coins<r.price} variant="secondary" onPress={()=>setItems([...items,r.id])}/></Glass>)}
    <Preview>Demo coins and rewards reset when you leave this screen.</Preview>
  </Page>;
}
function Referral({back}:ScreenProps) {
  const [shown,setShown]=useState(false);
  return <Page title="Refer a friend" subtitle="Studying is better together." back={back}>
    <Glass tone="blue"><Icon name="user" color={C.blue} size={28}/><Heading size="lg">Bring a study buddy.</Heading><Body color={C.muted}>Preview how invites can appear in the app. No referrals are sent or tracked here.</Body></Glass>
    <Section>Example invite</Section>
    <Glass><Label>DEMO REFERRAL CODE</Label><Heading size="md">ADA–STUDY</Heading><Button label={shown?'Hide example invite':'Preview invite message'} variant="secondary" onPress={()=>setShown(!shown)}/>{shown&&<Body size={14} color={C.muted}>I’m using AeroLearn to keep my revision on track. Want to study together?</Body>}</Glass>
    <Preview>This code is fictional and cannot be redeemed.</Preview>
  </Page>;
}
type StudyGroup={id:string;name:string;topic:string;detail:string;kind:'official'|'private';initial:string;color:string;bg:string};
const examGroups:StudyGroup[]=[
  {id:'jamb',name:'JAMB preparation',topic:'Study tips and UTME practice',detail:'AeroLearn-run exam group',kind:'official',initial:'J',color:'#2555D7',bg:'#DCE8FF'},
  {id:'waec',name:'WAEC revision',topic:'Subject revision and WASSCE practice',detail:'AeroLearn-run exam group',kind:'official',initial:'W',color:'#087B68',bg:'#D8F5ED'},
  {id:'neco',name:'NECO study room',topic:'Revision plans and practice routines',detail:'AeroLearn-run exam group',kind:'official',initial:'N',color:'#7245B0',bg:'#EEE2FF'},
  {id:'bece',name:'BECE study circle',topic:'Junior secondary exam preparation',detail:'AeroLearn-run exam group',kind:'official',initial:'B',color:'#A45B18',bg:'#FFE6CD'},
];
const privateGroup:StudyGroup={id:'maths-demo',name:'Maths Problem Club',topic:'Explain a method, learn another',detail:'Private · Invite only',kind:'private',initial:'∑',color:'#B15D19',bg:'#FFEDD7'};
function GroupAvatar({g}:{g:StudyGroup}){return <View style={[s.groupAvatar,{backgroundColor:g.bg}]}><Text style={{fontSize:23,fontWeight:'800',color:g.color}}>{g.initial}</Text></View>}
function GroupRow({g,onPress}:{g:StudyGroup;onPress:()=>void}){return <Pressable accessibilityRole="button" accessibilityLabel={g.name} onPress={onPress} style={({pressed})=>[s.groupRow,pressed&&s.press]}><GroupAvatar g={g}/><View style={s.flex}><View style={{flexDirection:'row',gap:5,alignItems:'center'}}><Heading size="sm" style={{flexShrink:1}}>{g.name}</Heading>{g.kind==='private'?<Icon name="lock" size={13} color={C.muted}/>:<Icon name="shield" size={13} color={C.blue}/>}</View><Body size={12}>{g.topic}</Body><Body color={g.color} size={11}>{g.detail}</Body></View><Icon name="chevron" size={17} color={C.muted}/></Pressable>}
function Messages({go,params}:ScreenProps) {
  const [filter,setFilter]=useState<'all'|'official'|'private'>('all');
  const [query,setQuery]=useState('');
  const matched=Array.isArray(params?.exams)?params.exams.map((x:any)=>String(x).toUpperCase()):params?.track==='jamb'?['JAMB']:[];
  const official=examGroups.filter(g=>matched.includes(g.id.toUpperCase()));
  const nameMatches=(g:StudyGroup)=>(g.name+' '+g.topic).toLowerCase().includes(query.trim().toLowerCase());
  const created=typeof params?.createdName==='string'&&params.createdName.trim()?{...privateGroup,id:'created-demo',name:params.createdName.trim(),topic:typeof params.createdGoal==='string'&&params.createdGoal.trim()?params.createdGoal.trim():'New local group preview',detail:'Your private group · Preview only',initial:params.createdName.trim().charAt(0).toUpperCase()}:null;
  const privateGroups=(created?[created,privateGroup]:[privateGroup]).filter(nameMatches);
  return <Page title="Chat" eyebrow="STUDY TOGETHER" subtitle="Exam groups and study circles, all in one place.">
    <Glass tone="blue" style={s.chatIntro}><View style={s.split}><View style={s.flex}><Label color={C.blueDeep}>AEROLEARN CHAT · DEMO</Label><Heading size="md">Learn with your people</Heading><Body size={12}>Your exam rooms and private circles.</Body></View><View style={s.chatIcon}><Icon name="message" size={27} color={C.blue}/></View></View></Glass>
    <Field label="Find a group" placeholder="Search your groups" value={query} onChangeText={setQuery}/>
    <Glass style={s.segment}>{([{key:'all',title:'All chats'},{key:'official',title:'Exam groups'},{key:'private',title:'Private'}] as const).map(f=><Pressable key={f.key} accessibilityRole="button" accessibilityLabel={f.title} accessibilityState={{selected:filter===f.key}} onPress={()=>setFilter(f.key)} style={[s.segmentTab,filter===f.key&&s.segmentOn]}><Text style={{fontSize:11,fontWeight:'800',color:filter===f.key?C.blueDeep:C.muted,textAlign:'center'}}>{f.title}</Text></Pressable>)}</Glass>
    {filter!=='private'&&<View><Section>AEROLEARN EXAM ROOMS</Section><Glass style={s.groupList}>{official.filter(nameMatches).map((g,i)=><React.Fragment key={g.id}>{i>0&&<View style={s.line}/>}<GroupRow g={g} onPress={()=>go('chat-group',{group:g})}/></React.Fragment>)}{!official.filter(nameMatches).length&&<Body size={13}>{official.length?'No groups match your search.':'Exam groups appear here when you select an eligible exam.'}</Body>}</Glass></View>}
    {filter!=='official'&&<View><View style={s.split}><Section>PRIVATE STUDY CIRCLES</Section><Pressable accessibilityRole="button" accessibilityLabel="Create a study circle" onPress={()=>go('chat-create')} style={s.addCircle}><Icon name="plus" size={20} color={C.blue}/></Pressable></View><Glass style={s.groupList}>{privateGroups.map((g,i)=><React.Fragment key={g.id}>{i>0&&<View style={s.line}/>}<GroupRow g={g} onPress={()=>go('chat-group',{group:g})}/></React.Fragment>)}{!privateGroups.length&&<Body size={13}>No private circles match your search.</Body>}</Glass><View style={{marginTop:10}}><Button label="Create a private circle" icon="plus" variant="secondary" onPress={()=>go('chat-create')}/></View></View>}
    <Preview>Fictional AeroLearn-run study rooms, not exam-board groups. No memberships, invitations or messages are transmitted.</Preview>
  </Page>;
}
function ChatGroup({go,back,params}:ScreenProps){
  const g:StudyGroup=(params?.group&&typeof params.group.name==='string')?params.group:examGroups[0];
  const privateCircle=g.kind==='private';
  const [blocked,setBlocked]=useState(false),[reportOpen,setReportOpen]=useState(false),[reason,setReason]=useState(''),[reported,setReported]=useState(false);
  return <Page title={g.name} subtitle={privateCircle?'Student-created · Private circle':'AeroLearn-run exam space'} back={back} footer={<View style={s.compose}><Icon name="lock" color={C.muted} size={18}/><Body size={12} style={s.flex}>Messaging is disabled in this preview</Body></View>}>
    <Glass tone="blue"><View style={s.split}><GroupAvatar g={g}/><View style={s.flex}><Heading size="sm">{g.topic}</Heading><Pill label={privateCircle?'INVITE ONLY':'MODERATED DESIGN'} tone="blue"/></View></View><Body size={13}>{privateCircle?'Members would need an approved invitation.':'Only students preparing for the matching exam would be eligible. Not affiliated with the exam board.'} Keep discussion about study and do not share personal information.</Body></Glass>
    <Label color={C.muted} style={{textAlign:'center',marginVertical:4}}>SAMPLE CONVERSATION · FICTIONAL</Label>
    <Glass style={s.chatBubble}><Label color={C.blueDeep}>AEROLEARN · PINNED</Label><Body color={C.ink}>Share a useful revision step and encourage other learners. Keep your school, phone number and location private.</Body></Glass>
    {!blocked?<Glass style={s.chatBubble}><Label color={C.muted}>Study buddy · Demo</Label><Body color={C.ink}>I spent 15 minutes revising one weak topic before practising. Breaking it into smaller steps helped.</Body><View style={{flexDirection:'row',flexWrap:'wrap',gap:14,marginTop:4}}><Pressable accessibilityRole="button" accessibilityLabel="Report study buddy" onPress={()=>setReportOpen(!reportOpen)}><Body color={C.blueDeep} size={12}>Report</Body></Pressable><Pressable accessibilityRole="button" accessibilityLabel="Block study buddy" onPress={()=>{setBlocked(true);setReportOpen(false);}}><Body color={C.blueDeep} size={12}>Block</Body></Pressable></View>{reported&&<Pill label="Demo report recorded" tone="green"/>}</Glass>:<Glass style={s.chatBubble}><Body size={12}>Example message hidden. Study buddy blocked in this preview.</Body><Button label="Undo sample block" variant="secondary" onPress={()=>setBlocked(false)}/></Glass>}
    {reportOpen&&<Glass><Heading size="sm">Report this example message</Heading><Body size={12}>Choose a reason for the design preview. No report is transmitted.</Body>{['Harassment','Sharing personal information','Spam','Other safety concern'].map(r=><Pressable key={r} accessibilityRole="radio" accessibilityLabel={r} accessibilityState={{checked:reason===r}} onPress={()=>setReason(r)} style={[s.option,{minHeight:43,padding:8},r===reason&&s.selected]}><Body color={C.ink} style={s.flex}>{r}</Body><View style={[s.radio,r===reason&&s.radioOn]}/></Pressable>)}<Button label="Preview report" disabled={!reason} onPress={()=>{setReported(true);setReportOpen(false);}}/><Button label="Cancel" variant="ghost" onPress={()=>setReportOpen(false)}/></Glass>}
    <Glass tone="blue" style={s.myBubble}><Label color={C.blueDeep}>YOU · EXAMPLE</Label><Body color={C.ink}>I'm trying that routine this week too.</Body></Glass>
    <Preview>No messages, participants or invitations are real. Reporting and moderation would require an approved backend.</Preview>
  </Page>;
}
function ChatCreate({go,back}:ScreenProps){
  const [name,setName]=useState('');
  const [description,setDescription]=useState('');
  const valid=name.trim().length>=3&&name.trim().length<=40&&description.trim().length<=120;
  return <Page title="Create a study circle" subtitle="A private space for invited study buddies." back={back} footer={<Button label="Preview your group" disabled={!valid} onPress={()=>go('messages',{createdName:name.trim(),createdGoal:description.trim()})}/>}>
    <Glass tone="blue"><View style={s.split}><Heading size="md" style={s.flex}>Study together, privately.</Heading><Icon name="lock" color={C.blue} size={28}/></View><Body size={13}>Your circle would be invitation-only with safety and moderation controls.</Body></Glass>
    <Field label="Circle name" placeholder="e.g. Weekend Maths revision" value={name} onChangeText={setName}/>
    <Body size={12}>{name.trim().length}/40 characters · at least 3 characters</Body>
    <Field label="Study goal (optional)" placeholder="What will your circle revise?" value={description} onChangeText={setDescription}/>
    <Body size={12}>{description.trim().length}/120 characters</Body>
    <Glass><Row title="Private circle" subtitle="Invite-only, not searchable by strangers" icon="lock"/><Row title="Study conduct" subtitle="No contact details, harassment or spam" icon="shield"/></Glass>
    <Preview>Creates a local design preview only. Nothing is published and no students are invited.</Preview>
  </Page>;
}
const inbox=[{id:'support',title:'Support update',date:'Today',body:'This is how an AeroLearn support team reply would appear here. Your example question has been marked as resolved.',category:'Support',icon:'message',tone:'blue'},{id:'study',title:'Weekly study reminder',date:'Today',body:'Set aside 20 minutes for your next revision session. Open your timetable to review the plan.',category:'Study',icon:'calendar',tone:'green'},{id:'welcome',title:'Welcome to AeroLearn',date:'Yesterday',body:'Pick the subjects you are working on. You can change your study track from your profile.',category:'App',icon:'bell',tone:'orange'}];
function Inbox({go,back}:ScreenProps) {
  const [open,setOpen]=useState<string|null>(null),[read,setRead]=useState<string[]>(['welcome']);
  const [filter,setFilter]=useState<'all'|'unread'>('all');
  const messages=inbox.filter(m=>filter==='all'||!read.includes(m.id)||open===m.id);
  return <Page title="Inbox" subtitle="Official app notices and support replies." back={back}>
    <Glass tone="blue"><View style={s.split}><View style={s.flex}><Label color={C.blueDeep}>APP INBOX</Label><Heading size="md">{inbox.length-read.length} unread</Heading></View><View style={s.chatIcon}><Icon name="mail" size={25}/></View></View><Body size={13}>Updates from AeroLearn, separate from student study chats.</Body><Button label="Mark all as read" variant="secondary" disabled={read.length===inbox.length} onPress={()=>{setRead(inbox.map(m=>m.id));setOpen(null);}}/></Glass>
    <Glass style={s.segment}>{(['all','unread'] as const).map(f=><Pressable key={f} accessibilityRole="button" accessibilityLabel={f==='all'?'All updates':'Unread updates'} accessibilityState={{selected:filter===f}} onPress={()=>setFilter(f)} style={[s.segmentTab,filter===f&&s.segmentOn]}><Text style={{fontSize:12,fontWeight:'800',color:filter===f?C.blueDeep:C.muted}}>{f==='all'?'All updates':'Unread'}</Text></Pressable>)}</Glass>
    {messages.map(m=><Glass key={m.id} style={{padding:11}}><Pressable accessibilityRole="button" accessibilityLabel={m.title} onPress={()=>{setRead(prev=>prev.includes(m.id)?prev:[...prev,m.id]);setOpen(open===m.id?null:m.id);}}><View style={s.split}><View style={s.chatIcon}><Icon name={m.icon} size={20}/></View><View style={s.flex}><Label>{m.category.toUpperCase()} · {m.date}</Label><Heading size="sm">{m.title}</Heading></View>{!read.includes(m.id)&&<View style={s.unread}/>}<Icon name="chevron" size={15} color={C.muted}/></View></Pressable>{open===m.id&&<Body color={C.ink}>{m.body}</Body>}</Glass>)}
    {!messages.length&&<Glass><Heading size="sm">You’re all caught up.</Heading><Body size={13}>There are no unread sample updates.</Body></Glass>}
    <Row title="Need help?" subtitle="Browse the help centre" icon="shield" onPress={()=>go('help')}/>
    <Preview>Fictional messages only. No actual support request or notification was sent.</Preview>
  </Page>;
}
const faqs=[{q:'Who can use mocks?',a:'Mock access depends on your class and selected exam. JAMB candidates see JAMB; eligible school candidates see the boards they choose.'},{q:'How does Pro renew?',a:'A paid period is a single transfer. AeroLearn’s current plan flow does not charge automatically.'},{q:'How do I sync a timetable?',a:'Timetable sync is optional. The prototype shows controls without issuing a subscription link or connecting to a calendar.'}];
function Help({go,back}:ScreenProps) {
  const [search,setSearch]=useState(''),[open,setOpen]=useState<string|null>('Who can use mocks?');
  const results=faqs.filter(x=>(x.q+' '+x.a).toLowerCase().includes(search.trim().toLowerCase()));
  return <Page title="Help centre" subtitle="Find a quick answer about AeroLearn." back={back}>
    <Field label="Search help" placeholder="Try “mocks” or “Pro”" value={search} onChangeText={setSearch}/>
    <Section>Common questions</Section>
    {results.map(f=><View key={f.q}><Row title={f.q} icon="message" onPress={()=>setOpen(open===f.q?null:f.q)}/>{open===f.q&&<Glass><Body>{f.a}</Body></Glass>}</View>)}
    {!results.length&&<Glass><Heading size="sm">No matching help topics</Heading><Body color={C.muted}>Try a different word.</Body></Glass>}
    <Row title="About & policies" subtitle="Privacy, terms and refunds" icon="book" onPress={()=>go('legal')}/>
    <Preview>This preview does not contact support.</Preview>
  </Page>;
}
const policies:Record<string,string>={'Privacy policy':'See what information is needed for an AeroLearn account and which preferences are optional.','Terms of use':'Review the rules for practising, participating and accessing study content.','Refund policy':'Read how to request a review of a payment made on AeroLearn.','Cookie information':'Learn how optional preferences and essential settings work on the AeroLearn website.'};
function Legal({back,params}:ScreenProps) {
  const [active,setActive]=useState<string|null>(typeof params?.policy==='string'?params.policy:null);
  return <Page title="About & policies" subtitle="Legal screens shown here for design review." back={back}>
    <Glass tone="blue"><Heading size="md">AeroLearn</Heading><Body color={C.muted}>Study tools for Nigerian learners.</Body><Pill label="Mobile prototype" tone="blue"/></Glass>
    <Section>Policies</Section>
    {Object.entries(policies).map(([name,body])=><View key={name}><Row title={name} icon="book" onPress={()=>setActive(active===name?null:name)}/>{active===name&&<Glass><Body>{body}</Body><Body size={13} color={C.muted}>Summary only. Use the published website for the full policy.</Body></Glass>}</View>)}
    <Preview>The mobile app does not collect or transmit data in this preview.</Preview>
  </Page>;
}

export const accountScreens:ScreenSpec[]=[
 {id:'more',title:'Account & study tools',component:More},{id:'profile',title:'Your profile',component:Profile},{id:'settings',title:'Settings',component:Settings},
 {id:'privacy',title:'Privacy & data',component:Privacy},{id:'notifications',title:'Notifications',component:Notifications},{id:'subscription',title:'Plan & billing',component:Subscription},
 {id:'plans',title:'Explore Pro',component:Plans},{id:'checkout',title:'Checkout',component:Checkout},{id:'receipt',title:'Payment receipt',component:Receipt},
 {id:'store',title:'Aero Store',component:Store},{id:'referral',title:'Refer a friend',component:Referral},
 {id:'messages',title:'Chat',component:Messages},{id:'chat-group',title:'Study group',component:ChatGroup},{id:'chat-create',title:'Create a study circle',component:ChatCreate},{id:'inbox',title:'App inbox',component:Inbox},{id:'help',title:'Help centre',component:Help},{id:'legal',title:'About & policies',component:Legal},
];
const s=StyleSheet.create({
 section:{marginTop:16,marginBottom:5,marginLeft:2},
 person:{flexDirection:'row',alignItems:'center',gap:12,flex:1},
 avatar:{backgroundColor:'#DEE8FF',borderWidth:1,borderColor:'#FFFFFF',alignItems:'center',justifyContent:'center'},
 initials:{fontWeight:'800',color:Ink},
 split:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10},
 flex:{flex:1,minWidth:0},
 note:{flexDirection:'row',gap:9,alignItems:'flex-start',backgroundColor:'rgba(233,240,254,0.84)',borderWidth:1,borderColor:'#D7E2FA',borderRadius:16,padding:12,marginTop:7},
 feature:{flexDirection:'row',alignItems:'center',gap:10,minHeight:31},
 line:{height:StyleSheet.hairlineWidth,backgroundColor:'#C9D6E9'},
 toggleRow:{minHeight:54,flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:12,paddingVertical:4},
 switch:{height:27,width:47,borderRadius:16,backgroundColor:'#9CAEC7',justifyContent:'center',padding:3},
 knob:{height:21,width:21,borderRadius:11,backgroundColor:'#fff'},
 knobOn:{alignSelf:'flex-end'},
 option:{minHeight:74,padding:13,borderRadius:19,backgroundColor:'rgba(255,255,255,0.78)',borderWidth:1,borderColor:'#FFFFFF',flexDirection:'row',alignItems:'center',gap:12},
 selected:{backgroundColor:'#EAF0FF',borderColor:'#6489F6'},
 radio:{borderWidth:2,borderColor:'#879BBF',width:19,height:19,borderRadius:10},
 radioOn:{borderWidth:5,borderColor:'#2455E6',backgroundColor:'#fff'},
 chatIntro:{padding:12,borderRadius:25},
 chatIcon:{height:42,width:42,borderRadius:15,backgroundColor:'#E0EBFFB8',borderColor:'#FFFFFF',borderWidth:1,justifyContent:'center',alignItems:'center'},
 groupAvatar:{height:52,width:52,borderRadius:19,borderWidth:1,borderColor:'#FFFFFF',alignItems:'center',justifyContent:'center'},
 groupRow:{flexDirection:'row',alignItems:'center',gap:11,minHeight:72,paddingVertical:6},groupList:{paddingHorizontal:12,paddingVertical:6,gap:2},
 segment:{flexDirection:'row',gap:3,padding:4,borderRadius:19},segmentTab:{flex:1,minHeight:36,borderRadius:14,alignItems:'center',justifyContent:'center',paddingHorizontal:2},segmentOn:{backgroundColor:'#E1EBFF',borderWidth:1,borderColor:'#FFFFFF'},
 addCircle:{height:34,width:34,borderRadius:13,backgroundColor:'#FFFFFF9E',borderColor:'#FFFFFF',borderWidth:1,alignItems:'center',justifyContent:'center'},
 chatBubble:{maxWidth:'92%',alignSelf:'flex-start',borderBottomLeftRadius:5,padding:12},myBubble:{maxWidth:'86%',alignSelf:'flex-end',borderBottomRightRadius:5,padding:12},
 compose:{flexDirection:'row',gap:10,alignItems:'center',minHeight:48,paddingHorizontal:14,borderRadius:22,backgroundColor:'#FFFFFFB8',borderColor:'#FFFFFF',borderWidth:1},
 unread:{width:8,height:8,borderRadius:4,backgroundColor:C.blue},
 press:{opacity:0.8}
});
