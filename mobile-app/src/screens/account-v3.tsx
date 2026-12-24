import React, {useState} from 'react';
import {View, Pressable, StyleSheet, Text, type StyleProp, type ViewStyle} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import {Page, Heading, Body, Label, Button, Pill, Icon, Field, C, type ScreenSpec, type ScreenProps} from '../ui';

const audience = {name:'Ada Okafor', email:'ada@example.test'};
// Static design-review catalogue copied from AeroLearn web lib/plans.ts.
// No live DB read or entitlement synchronization is performed in this prototype.
const planList = [
  {id:'weekly',name:'Weekly',price:'₦800',period:'7 days',note:'A focused week of revision'},
  {id:'monthly',name:'Monthly',price:'₦2,500',period:'30 days',note:'Standard monthly plan'},
  {id:'term',name:'One Term',price:'₦4,000',period:'90 days',note:'One school term'},
  {id:'annual',name:'Full Year',price:'₦15,000',period:'365 days',note:'Study across the school year'},
  {id:'jamb_sprint',name:'JAMB Sprint',price:'₦5,000',period:'42 days',note:'Six weeks of JAMB preparation',season:'JAMB'},
  {id:'waec_final',name:'WAEC Final Lap',price:'₦6,000',period:'70 days',note:'Ten weeks of WAEC preparation',season:'WAEC'},
  {id:'jamb_waec',name:'Both Exams',price:'₦9,000',period:'210 days',note:'JAMB and WAEC preparation',season:'JAMB + WAEC'},
  {id:'lifetime',name:'Lifetime',price:'₦25,000',period:'One payment',note:'No renewal period'},
];
type TrialEligibility = 'eligible' | 'ineligible' | 'unknown';
// Explicit prototype scenario only; never derive actual eligibility from a profile or grant access.
const HOLIDAY_END = Date.parse('2027-01-15T22:59:59Z');
function trialScenario(params?:ScreenProps['params']) {
  const eligibility:TrialEligibility = params?.trialEligibility==='eligible'||params?.trialEligibility==='ineligible'?params.trialEligibility:'unknown';
  const now=typeof params?.promoDate==='string'?Date.parse(params.promoDate):Date.now();
  const promoActive=Number.isFinite(now)&&now<=HOLIDAY_END;
  const offerTrial=promoActive&&eligibility==='eligible';
  return {eligibility, promoActive, offerTrial, params:{trialEligibility:eligibility,promoDate:typeof params?.promoDate==='string'?params.promoDate:undefined}};
}
function priceCatalogue(params?:ScreenProps['params']) {
  const scenario=trialScenario(params);
  return planList.map(p=>p.id==='monthly'?{...p,price:scenario.offerTrial?'₦0':scenario.promoActive?'₦2,000':'₦2,500',note:scenario.offerTrial?'First month free':scenario.promoActive?'Holiday offer · standard ₦2,500':'Standard monthly plan'}:p);
}
const Ink = '#12203D';
// V3: solid study surface. Native/frosted glass is reserved for navigation and floating controls.
function Surface({children,style,onPress,tone='light'}:{children:React.ReactNode;style?:StyleProp<ViewStyle>;onPress?:()=>void;tone?:'light'|'blue'|'dark'|'plain'}) {
  const body=<View style={[s.surface,tone==='blue'&&s.emphasis,tone==='dark'&&s.offer,style]}>{children}</View>;
  return onPress?<Pressable accessibilityRole="button" onPress={onPress} style={({pressed})=>pressed&&s.press}>{body}</Pressable>:body;
}
function AccountRow({title,subtitle,icon,onPress}:{title:string;subtitle?:string;icon?:string;onPress?:()=>void}){
  const child=<View style={s.listRow}>{icon&&<View style={s.listIcon}>{icon==='shopping-bag'?<Ionicons name="bag-outline" color={C.blueDeep} size={21}/>:<Icon name={icon} color={C.blueDeep} size={21}/>}</View>}<View style={{flex:1,minWidth:0,gap:3}}><Heading size="sm">{title}</Heading>{subtitle&&<Body size={12}>{subtitle}</Body>}</View>{onPress&&<Icon name="chevron" color={C.muted} size={16}/>}</View>;
  return onPress?<Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onPress} style={({pressed})=>pressed&&s.press}>{child}</Pressable>:child;
}
function InlineAction({label,onPress,disabled=false}:{label:string;onPress:()=>void;disabled?:boolean}){return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{disabled}} disabled={disabled} onPress={onPress} style={({pressed})=>[s.inlineAction,pressed&&s.press]}><Body style={{fontWeight:'700'}} color={disabled?C.muted:C.blueDeep} size={12}>{label}</Body></Pressable>}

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
  return <Pressable accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{checked:value}} aria-checked={value} onPress={onChange} style={({pressed})=>[s.toggleRow,pressed&&s.press]}><View style={s.flex}><Heading size="sm">{label}</Heading><Body size={13} color={C.muted}>{detail}</Body></View><View style={[s.switch,value&&{backgroundColor:C.blue}]}><View style={[s.knob,value&&s.knobOn]}/></View></Pressable>;
}
function More({go,params}:ScreenProps) {
  const name=typeof params?.name==='string'?params.name:audience.name;
  const menus=[
    {label:'Your account',links:[['profile','Profile','Name and study preferences','user'],['settings','Settings','Reminders, privacy and display','settings'],['subscription','Plan & billing','Basic plan · explore Pro','star']]},
    {label:'Study tools',links:[['notes','Notes','Keep a revision notebook','book'],['downloads','Downloads','Preview saved lessons','download'],['timetable','Timetable','Plan your study week','calendar'],['homework','Homework','Review sample assignments','book'],['essay','Essay coach','Preview feedback on your writing','spark'],['weak-topics','Weak topics','Choose what to revise next','target'],['challenges','Challenges','Try a short study goal','star'],['leaderboard','Leaderboard','Explore example rankings','chart'],['store','Aero Store','Explore demo coin rewards','shopping-bag'],['referral','Refer a friend','See how invites could work','plus']]},
    {label:'Chat & support',links:[['messages','Chat','Exam groups and private study circles','message'],['inbox','Inbox','AeroLearn announcements and support updates','mail'],['help','Help centre','Answers about plans and practice','shield'],['legal','About & policies','Privacy, terms and refunds','book']]},
  ];
  return <Page title="Account" subtitle="Your account and study tools.">
    <Surface style={s.plainProfile} onPress={()=>go('profile')}><View style={s.split}><Person name={name} detail="AeroLearn · Basic"/><Icon name="chevron" color={C.blue} size={18}/></View></Surface>
    {menus.map(m=><View key={m.label}><Section>{m.label}</Section>{m.links.filter(([id])=>id!=='homework'||params?.track==='school').map(([id,title,subtitle,icon])=><AccountRow key={id} title={title} subtitle={subtitle} icon={icon} onPress={()=>go(id)}/>)}</View>)}
  </Page>;
}
function Profile({go,back,params}:ScreenProps) {
  const initial=typeof params?.name==='string'?params.name:audience.name;
  const [name,setName]=useState(initial); const [saved,setSaved]=useState(initial);
  const [edited,setEdited]=useState(false);
  const track=params?.track==='school'?String(params?.grade || 'School learner'):'JAMB preparation';
  return <Page title="Your profile" subtitle="Manage the details shown on your account." back={back} footer={<Button label="Save preview changes" disabled={!name.trim() || name.trim()===saved} onPress={()=>{setSaved(name.trim());setEdited(true);}}/>}>
    <View style={s.plainProfile}><Person name={saved} detail={track} size={68}/></View>
    <Section>Personal details</Section>
    <Field label="Display name" value={name} onChangeText={setName} placeholder="e.g. Ada Okafor"/>
    <View style={s.inset}><Label>Email address</Label><Body color={C.ink}>{audience.email}</Body><Body size={12}>Fictional account for design review.</Body></View>
    <Section>Learning setup</Section>
    <AccountRow title={track} subtitle="Preview subject selection" icon="target" onPress={()=>go('onboard-track')}/>
    {edited&&<Pill tone="green" label="Saved in this preview"/>}
    <Section>Your account</Section><View style={{gap:0}}><AccountRow title="Plan & billing" icon="star" onPress={()=>go('subscription')}/><AccountRow title="Settings" icon="settings" onPress={()=>go('settings')}/><AccountRow title="All study tools" icon="grid" onPress={()=>go('more')}/></View>
  </Page>;
}
function Settings({go,back}:ScreenProps) {
  const [reduced,setReduced]=useState(false);
  const [large,setLarge]=useState(false);
  return <Page title="Settings" subtitle="Make AeroLearn work for you." back={back}>
    <Section>Preferences</Section>
    <AccountRow title="Notifications" subtitle="Study reminders and app updates" icon="bell" onPress={()=>go('notifications')}/>
    <AccountRow title="Privacy & data" subtitle="Access, preferences and data controls" icon="shield" onPress={()=>go('privacy')}/>
    <Section>Accessibility</Section>
    <Surface><Toggle label="Reduced motion" detail="Preview how the preference is presented." value={reduced} onChange={()=>setReduced(!reduced)}/><View style={s.line}/><Toggle label="Larger text" detail="Preview preference; device settings apply to the real app." value={large} onChange={()=>setLarge(!large)}/></Surface>
    {large&&<Surface><Body size={20}>A larger text sample for easy reading.</Body></Surface>}
    <Section>App & account</Section>
    <AccountRow title="Help centre" icon="message" onPress={()=>go('help')}/><AccountRow title="About & policies" icon="book" onPress={()=>go('legal')}/>
    <Preview>These settings are local and reset when the preview reloads.</Preview>
  </Page>;
}
function Privacy({go,back}:ScreenProps) {
  const [memory,setMemory]=useState(false);
  const [show,setShow]=useState(false);
  return <Page title="Privacy & data" subtitle="Choose what you share." back={back}>
    <View style={s.infoStrip}><Icon name="shield" color={C.blueDeep} size={23}/><View style={s.flex}><Heading size="sm">Your study is yours.</Heading><Body size={12}>Decide which optional information is remembered.</Body></View></View>
    <Section>Optional preferences</Section>
    <Surface><Toggle label="Remember study preferences" detail="Preview a setting for optional account memory." value={memory} onChange={()=>setMemory(!memory)}/></Surface>
    <Section>Account controls</Section>
    <AccountRow title="View privacy policy" subtitle="Preview our policy links" icon="book" onPress={()=>go('legal',{policy:'Privacy policy'})}/>
    <AccountRow title="Account data request" subtitle="See the request confirmation screen" icon="shield" onPress={()=>setShow(!show)}/>
    {show&&<Surface><Heading size="sm">Data requests</Heading><Body color={C.muted}>This preview cannot export or delete account data. No request has been submitted.</Body></Surface>}
    <Preview>No personal information is collected by this prototype.</Preview>
  </Page>;
}
function Notifications({back}:ScreenProps) {
  const [study,setStudy]=useState(true),[mock,setMock]=useState(true),[news,setNews]=useState(false);
  return <Page title="Notifications" subtitle="Pick the updates you want to see." back={back}>
    <View style={s.infoStrip}><Icon name="bell" color={C.blueDeep} size={22}/><View style={s.flex}><Heading size="sm">Study reminders</Heading><Body size={12}>Choose only updates that help you stay on track.</Body></View></View>
    <Section>Study alerts</Section>
    <Surface><Toggle label="Timetable reminders" detail="Before a planned study session." value={study} onChange={()=>setStudy(!study)}/><View style={s.line}/><Toggle label="Mock progress alerts" detail="Updates about your own practice." value={mock} onChange={()=>setMock(!mock)}/></Surface>
    <Section>Optional alerts</Section>
    <Surface><Toggle label="Product updates" detail="New features and AeroLearn offers." value={news} onChange={()=>setNews(!news)}/></Surface>
    <Preview>No push permissions are requested in this preview.</Preview>
  </Page>;
}
function Subscription({go,back,params}:ScreenProps) {
  return <Page title="Plan & billing" subtitle="See your access and compare plans." back={back}>
    <View style={s.accountSummary}><View style={s.flex}><Label color={C.blueDeep}>CURRENT PLAN</Label><Heading size="md">AeroLearn Basic</Heading><Body size={12}>No active paid subscription on this demo account.</Body></View><Heading size="lg" color={C.blueDeep}>₦0</Heading></View>
    <Section>Included</Section>
    <Surface><Feature text="Starter lessons and practice"/><Feature text="Saved progress for your subjects"/><Feature text="Up to two mocks weekly where eligible"/></Surface>
    <Section>Billing history</Section>
    <Surface><Heading size="sm">No payments yet</Heading><Body color={C.muted}>Your receipts would appear here after payment review.</Body></Surface>
    <Button label="Explore Pro plans" icon="spark" onPress={()=>go('plans',trialScenario(params).params)}/>
    <Preview>Plan names and rates use the current website catalogue snapshot. Your subscription and payment history are fictional; the app is not connected to the database.</Preview>
  </Page>;
}
function Feature({text}:{text:string}) {
  return <View style={s.feature}><Icon name="check" color={C.green} size={17}/><Body size={14} style={s.flex}>{text}</Body></View>;
}
function Plans({go,back,params}:ScreenProps) {
  const [choice,setChoice]=useState('monthly');
  const scenario=trialScenario(params), catalogue=priceCatalogue(params);
  const selected=catalogue.find(p=>p.id===choice)!;
  const trialSelected=selected.id==='monthly'&&scenario.offerTrial;
  function planOption(p:typeof catalogue[number]){const free=p.id==='monthly'&&scenario.offerTrial;return <Pressable key={p.id} onPress={()=>setChoice(p.id)} accessibilityRole="radio" accessibilityLabel={p.name+', '+p.price} accessibilityState={{checked:choice===p.id}} aria-checked={choice===p.id} style={({pressed})=>[s.option,choice===p.id&&s.selected,pressed&&s.press]}><View style={s.flex}><View style={{flexDirection:'row',flexWrap:'wrap',alignItems:'center',gap:6}}><Heading size="sm">{p.name}</Heading>{free&&<Pill label="FREE" tone="green"/>}</View><Body color={C.muted} size={12}>{p.note}</Body></View><View style={{alignItems:'flex-end'}}><Heading size="sm" color={free?C.green:C.blueDeep}>{p.price}</Heading><Body size={11}>{p.period}</Body></View><View style={[s.radio,choice===p.id&&s.radioOn]}/></Pressable>}
  return <Page title="Explore Pro" subtitle="Choose from AeroLearn’s existing plan catalogue." back={back} footer={<Button label={trialSelected?'Preview free month · ₦0':'Preview checkout · '+selected.price} onPress={()=>go('checkout',{planId:choice,...scenario.params})}/>}>
    <View style={s.accountSummary}><View style={s.flex}><Label color={C.blueDeep}>CURRENT PLAN</Label><Heading size="md">Basic · Free</Heading><Body size={12}>Keep Basic or choose Pro access.</Body></View><Heading size="lg" color={C.blueDeep}>₦0</Heading></View>
    <Heading size="md">Regular plans</Heading>
    <View style={{gap:1}}>{catalogue.filter(p=>!p.season).map(planOption)}</View>
    <Heading size="md">Exam season plans</Heading>
    <View style={{gap:1}}>{catalogue.filter(p=>p.season).map(planOption)}</View>
  </Page>;
}
function Checkout({go,back,params}:ScreenProps) {
  const scenario=trialScenario(params),catalogue=priceCatalogue(params);
  const p=catalogue.find(item=>item.id===params?.planId)??catalogue[1];
  const free=p.id==='monthly'&&scenario.offerTrial;
  return <Page title={free?'Free month preview':'Checkout'} subtitle={free?'Review the eligible demo trial.':'Review the selected plan.'} back={back} footer={<Button label={free?'Preview trial summary':'Preview receipt screen'} onPress={()=>go('receipt',{planId:p.id,...scenario.params})}/>}>
    <Surface tone="blue"><View style={s.split}><View style={s.flex}><Label>{free?'TRIAL SUMMARY':'ORDER SUMMARY'}</Label><Heading size="md">{free?'Monthly Pro · Trial':p.name}</Heading><Body color={C.muted}>{p.period} · {free?'one free month':'one purchase'}</Body>{p.id==='monthly'&&!free&&scenario.promoActive&&<Body size={13} color={C.muted}>Holiday price · normally ₦2,500</Body>}</View><Heading size="lg" color={free?C.green:C.blue}>{p.price}</Heading></View></Surface>
    {free?<><Section>Payment</Section><Surface><View style={s.split}><Heading size="sm">No payment required</Heading><Pill label="FREE · DEMO" tone="green"/></View><Body size={13}>No payment details or transfer receipt are needed for the sample free month. Trial access is not activated; real qualification must be validated by the finished backend.</Body></Surface><Preview>No free access has been granted, no payment has been taken, and the demo does not auto-renew.</Preview></>:<><Section>Payment method</Section><Surface><View style={s.split}><Heading size="sm">Bank transfer</Heading><Pill label="PREVIEW" tone="neutral"/></View><Body color={C.muted}>The finished flow can show verified payment instructions and a receipt upload after backend approval. No bank details are included here.</Body></Surface><Preview>Do not send money. This design does not process payments or grant Pro.</Preview></>}
  </Page>;
}
function Receipt({go,back,params}:ScreenProps) {
  const scenario=trialScenario(params),catalogue=priceCatalogue(params);
  const p=catalogue.find(item=>item.id===params?.planId)??catalogue[1];
  const free=p.id==='monthly'&&scenario.offerTrial;
  if(free)return <Page title="Trial summary" subtitle="A preview of the one-month offer." back={back}>
    <Surface tone="blue"><View style={s.split}><Label>EXAMPLE TRIAL</Label><Pill label="NOT ACTIVATED" tone="neutral"/></View><Heading size="md">Monthly Pro · Free trial</Heading><Heading size="lg" color={C.green}>₦0</Heading><Body size={13}>30-day sample period · no automatic renewal.</Body></Surface>
    <Surface><Heading size="sm">No payment receipt needed</Heading><Body size={13}>No bank transfer or receipt upload is requested. The trial remains unclaimed and the account remains Basic in this preview.</Body></Surface>
    <Preview>This screen does not grant Pro, change a subscription, or take payments.</Preview>
    <Button label="Back to your plan" variant="secondary" onPress={()=>go('subscription',scenario.params)}/>
  </Page>;
  return <Page title="Payment receipt" subtitle="Review the proposed verification flow." back={back}>
    <Surface tone="blue"><View style={s.split}><Label>EXAMPLE RECEIPT</Label><Pill label="NOT SUBMITTED" tone="orange"/></View><Heading size="md">{p.name}</Heading><Body color={C.muted}>Example amount · {p.price}</Body>{p.id==='monthly'&&scenario.promoActive&&<Body size={13} color={C.muted}>Holiday price · normally ₦2,500</Body>}</Surface>
    <Section>Upload</Section>
    <Surface><Icon name="plus" color={C.blue} size={25}/><Heading size="sm">Attach transfer receipt</Heading><Body size={14} color={C.muted}>File selection stays disabled until the secure payment flow is approved.</Body><Button label="Choose receipt" disabled variant="secondary"/></Surface>
    <Preview>No files were uploaded and no payment was taken.</Preview>
    <Button label="Back to your plan" variant="secondary" onPress={()=>go('subscription',scenario.params)}/>
  </Page>;
}
const rewards=[{id:'badge',name:'Focus badge',price:40,note:'A little reward for a steady study streak.',icon:'star'},{id:'theme',name:'Midnight theme',price:80,note:'A darker look for late-night study.',icon:'spark'}];
function Store({back}:ScreenProps) {
  const [items,setItems]=useState<string[]>([]);
  const coins=120-rewards.reduce((n,r)=>n+(items.includes(r.id)?r.price:0),0);
  return <Page title="Aero Store" subtitle="Preview rewards for consistent study." back={back}>
    <View style={s.accountSummary}><View><Label>DEMO AERO COINS</Label><Heading size="lg">{coins} coins</Heading></View><Icon name="coin" color={C.orange} size={29}/></View>
    <Section>Available rewards</Section>
    {rewards.map(r=><Surface key={r.id}><View style={s.split}><Heading size="sm">{r.name}</Heading><Pill label={r.price+' coins'} tone="orange"/></View><Body color={C.muted} size={14}>{r.note}</Body><Button label={items.includes(r.id)?'Added to preview':'Try reward'} disabled={items.includes(r.id)||coins<r.price} variant="secondary" onPress={()=>setItems([...items,r.id])}/></Surface>)}
    <Preview>Demo coins and rewards reset when you leave this screen.</Preview>
  </Page>;
}
function Referral({back}:ScreenProps) {
  const [shown,setShown]=useState(false);
  return <Page title="Refer a friend" subtitle="Studying is better together." back={back}>
    <View style={s.infoStrip}><Icon name="user" color={C.blueDeep} size={23}/><View style={s.flex}><Heading size="sm">Bring a study buddy</Heading><Body size={12}>No invites are sent or tracked in this preview.</Body></View></View>
    <Section>Example invite</Section>
    <Surface><Label>DEMO REFERRAL CODE</Label><Heading size="md">ADA–STUDY</Heading><Button label={shown?'Hide example invite':'Preview invite message'} variant="secondary" onPress={()=>setShown(!shown)}/>{shown&&<Body size={14} color={C.muted}>I’m using AeroLearn to keep my revision on track. Want to study together?</Body>}</Surface>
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
  return <Page title="Chat" subtitle="Your exam rooms and private study circles.">
    <Field label="Find a group" placeholder="Search your groups" value={query} onChangeText={setQuery}/>
    <View style={s.segment}>{([{key:'all',title:'All chats'},{key:'official',title:'Exam groups'},{key:'private',title:'Private'}] as const).map(f=><Pressable key={f.key} accessibilityRole="button" accessibilityLabel={f.title} accessibilityState={{selected:filter===f.key}} onPress={()=>setFilter(f.key)} style={[s.segmentTab,filter===f.key&&s.segmentOn]}><Text style={{fontSize:11,fontWeight:'800',color:filter===f.key?C.blueDeep:C.muted,textAlign:'center'}}>{f.title}</Text></Pressable>)}</View>
    {filter!=='private'&&<View><Section>AEROLEARN EXAM ROOMS</Section><View style={s.groupList}>{official.filter(nameMatches).map((g,i)=><React.Fragment key={g.id}>{i>0&&<View style={s.line}/>}<GroupRow g={g} onPress={()=>go('chat-group',{group:g})}/></React.Fragment>)}{!official.filter(nameMatches).length&&<Body size={13}>{official.length?'No groups match your search.':'Exam groups appear here when you select an eligible exam.'}</Body>}</View></View>}
    {filter!=='official'&&<View><View style={s.split}><Section>PRIVATE STUDY CIRCLES</Section><Pressable accessibilityRole="button" accessibilityLabel="Create a study circle" onPress={()=>go('chat-create')} style={s.addCircle}><Icon name="plus" size={20} color={C.blue}/></Pressable></View><View style={s.groupList}>{privateGroups.map((g,i)=><React.Fragment key={g.id}>{i>0&&<View style={s.line}/>}<GroupRow g={g} onPress={()=>go('chat-group',{group:g})}/></React.Fragment>)}{!privateGroups.length&&<Body size={13}>No private circles match your search.</Body>}</View><View style={{marginTop:10}}><Button label="Create a private circle" icon="plus" variant="secondary" onPress={()=>go('chat-create')}/></View></View>}
    <Preview>Fictional AeroLearn-run study rooms, not exam-board groups. No memberships, invitations or messages are transmitted.</Preview>
  </Page>;
}
function ChatGroup({go,back,params}:ScreenProps){
  const g:StudyGroup=(params?.group&&typeof params.group.name==='string')?params.group:examGroups[0];
  const privateCircle=g.kind==='private';
  const [blocked,setBlocked]=useState(false),[reportOpen,setReportOpen]=useState(false),[reason,setReason]=useState(''),[reported,setReported]=useState(false);
  return <Page title={g.name} subtitle={privateCircle?'Student-created · Private circle':'AeroLearn-run exam space'} back={back} footer={<View style={s.compose}><Icon name="lock" color={C.muted} size={18}/><Body size={12} style={s.flex}>Messaging is disabled in this preview</Body></View>}>
    <Surface tone="blue" style={s.groupInfo}><View style={s.split}><GroupAvatar g={g}/><View style={s.flex}><Heading size="sm">{g.topic}</Heading><Pill label={privateCircle?'INVITE ONLY':'MODERATED DESIGN'} tone="blue"/></View></View><Body size={13}>{privateCircle?'Members would need an approved invitation.':'Only students preparing for the matching exam would be eligible. Not affiliated with the exam board.'} Keep discussion about study and do not share personal information.</Body></Surface>
    <Label color={C.muted} style={{textAlign:'center',marginVertical:4}}>SAMPLE CONVERSATION · FICTIONAL</Label>
    <Surface style={s.chatBubble}><Label color={C.blueDeep}>AEROLEARN · PINNED</Label><Body color={C.ink}>Share a useful revision step and encourage other learners. Keep your school, phone number and location private.</Body></Surface>
    {!blocked?<Surface style={s.chatBubble}><Label color={C.muted}>Study buddy · Demo</Label><Body color={C.ink}>I spent 15 minutes revising one weak topic before practising. Breaking it into smaller steps helped.</Body><View style={{flexDirection:'row',flexWrap:'wrap',gap:14,marginTop:4}}><Pressable accessibilityRole="button" accessibilityLabel="Report study buddy" onPress={()=>setReportOpen(!reportOpen)}><Body color={C.blueDeep} size={12}>Report</Body></Pressable><Pressable accessibilityRole="button" accessibilityLabel="Block study buddy" onPress={()=>{setBlocked(true);setReportOpen(false);}}><Body color={C.blueDeep} size={12}>Block</Body></Pressable></View>{reported&&<Pill label="Demo report recorded" tone="green"/>}</Surface>:<Surface style={s.chatBubble}><Body size={12}>Example message hidden. Study buddy blocked in this preview.</Body><Button label="Undo sample block" variant="secondary" onPress={()=>setBlocked(false)}/></Surface>}
    {reportOpen&&<Surface><Heading size="sm">Report this example message</Heading><Body size={12}>Choose a reason for the design preview. No report is transmitted.</Body>{['Harassment','Sharing personal information','Spam','Other safety concern'].map(r=><Pressable key={r} accessibilityRole="radio" accessibilityLabel={r} accessibilityState={{checked:reason===r}} aria-checked={reason===r} onPress={()=>setReason(r)} style={[s.option,{minHeight:43,padding:8},r===reason&&s.selected]}><Body color={C.ink} style={s.flex}>{r}</Body><View style={[s.radio,r===reason&&s.radioOn]}/></Pressable>)}<Button label="Preview report" disabled={!reason} onPress={()=>{setReported(true);setReportOpen(false);}}/><Button label="Cancel" variant="ghost" onPress={()=>setReportOpen(false)}/></Surface>}
    <Surface tone="blue" style={s.myBubble}><Label color={C.blueDeep}>YOU · EXAMPLE</Label><Body color={C.ink}>I'm trying that routine this week too.</Body></Surface>
    <Preview>No messages, participants or invitations are real. Reporting and moderation would require an approved backend.</Preview>
  </Page>;
}
function ChatCreate({go,back}:ScreenProps){
  const [name,setName]=useState('');
  const [description,setDescription]=useState('');
  const valid=name.trim().length>=3&&name.trim().length<=40&&description.trim().length<=120;
  return <Page title="Create a study circle" subtitle="A private space for invited study buddies." back={back} footer={<Button label="Preview your group" disabled={!valid} onPress={()=>go('messages',{createdName:name.trim(),createdGoal:description.trim()})}/>}>
    <View style={s.infoStrip}><Icon name="lock" color={C.blueDeep} size={23}/><View style={s.flex}><Heading size="sm">Invite-only</Heading><Body size={12}>Safety and moderation controls before joining.</Body></View></View>
    <Field label="Circle name" placeholder="e.g. Weekend Maths revision" value={name} onChangeText={setName}/>
    <Body size={12}>{name.trim().length}/40 characters · at least 3 characters</Body>
    <Field label="Study goal (optional)" placeholder="What will your circle revise?" value={description} onChangeText={setDescription}/>
    <Body size={12}>{description.trim().length}/120 characters</Body>
    <Surface><AccountRow title="Private circle" subtitle="Invite-only, not searchable by strangers" icon="lock"/><AccountRow title="Study conduct" subtitle="No contact details, harassment or spam" icon="shield"/></Surface>
    <Preview>Creates a local design preview only. Nothing is published and no students are invited.</Preview>
  </Page>;
}
const inbox=[{id:'support',title:'Support update',date:'Today',body:'This is how an AeroLearn support team reply would appear here. Your example question has been marked as resolved.',category:'Support',icon:'message',tone:'blue'},{id:'study',title:'Weekly study reminder',date:'Today',body:'Set aside 20 minutes for your next revision session. Open your timetable to review the plan.',category:'Study',icon:'calendar',tone:'green'},{id:'welcome',title:'Welcome to AeroLearn',date:'Yesterday',body:'Pick the subjects you are working on. You can change your study track from your profile.',category:'App',icon:'bell',tone:'orange'}];
function Inbox({go,back}:ScreenProps) {
  const [open,setOpen]=useState<string|null>(null),[read,setRead]=useState<string[]>(['welcome']);
  const [filter,setFilter]=useState<'all'|'unread'>('all');
  const messages=inbox.filter(m=>filter==='all'||!read.includes(m.id)||open===m.id);
  return <Page title="Inbox" subtitle="Official app notices and support replies." back={back}>
    <View style={s.inboxSummary}><Heading size="md">{inbox.length-read.length} unread</Heading><InlineAction label="Mark all as read" disabled={read.length===inbox.length} onPress={()=>{setRead(inbox.map(m=>m.id));setOpen(null);}}/></View>
    <View style={s.segment}>{(['all','unread'] as const).map(f=><Pressable key={f} accessibilityRole="button" accessibilityLabel={f==='all'?'All updates':'Unread updates'} accessibilityState={{selected:filter===f}} onPress={()=>setFilter(f)} style={[s.segmentTab,filter===f&&s.segmentOn]}><Text style={{fontSize:12,fontWeight:'800',color:filter===f?C.blueDeep:C.muted}}>{f==='all'?'All updates':'Unread'}</Text></Pressable>)}</View>
    <View style={{gap:0}}>{messages.map(m=><View key={m.id} style={s.inboxItem}><Pressable accessibilityRole="button" accessibilityLabel={m.title} onPress={()=>{setRead(prev=>prev.includes(m.id)?prev:[...prev,m.id]);setOpen(open===m.id?null:m.id);}}><View style={s.split}><View style={s.chatIcon}><Icon name={m.icon} size={20}/></View><View style={s.flex}><Label>{m.category.toUpperCase()} · {m.date}</Label><Heading size="sm">{m.title}</Heading></View>{!read.includes(m.id)&&<View style={s.unread}/>}<Icon name="chevron" size={15} color={C.muted}/></View></Pressable>{open===m.id&&<Body color={C.ink} size={13} style={{paddingLeft:45,paddingTop:6}}>{m.body}</Body>}</View>)}</View>
    {!messages.length&&<Surface><Heading size="sm">You’re all caught up.</Heading><Body size={13}>There are no unread sample updates.</Body></Surface>}
    <AccountRow title="Need help?" subtitle="Browse the help centre" icon="shield" onPress={()=>go('help')}/>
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
    {results.map(f=><View key={f.q}><AccountRow title={f.q} icon="message" onPress={()=>setOpen(open===f.q?null:f.q)}/>{open===f.q&&<Surface><Body>{f.a}</Body></Surface>}</View>)}
    {!results.length&&<Surface><Heading size="sm">No matching help topics</Heading><Body color={C.muted}>Try a different word.</Body></Surface>}
    <AccountRow title="About & policies" subtitle="Privacy, terms and refunds" icon="book" onPress={()=>go('legal')}/>
    <Preview>This preview does not contact support.</Preview>
  </Page>;
}
const policies:Record<string,string>={'Privacy policy':'See what information is needed for an AeroLearn account and which preferences are optional.','Terms of use':'Review the rules for practising, participating and accessing study content.','Refund policy':'Read how to request a review of a payment made on AeroLearn.','Cookie information':'Learn how optional preferences and essential settings work on the AeroLearn website.'};
function Legal({back,params}:ScreenProps) {
  const [active,setActive]=useState<string|null>(typeof params?.policy==='string'?params.policy:null);
  return <Page title="About & policies" subtitle="Legal screens shown here for design review." back={back}>
    <View style={s.infoStrip}><Icon name="book" color={C.blueDeep} size={23}/><View style={s.flex}><Heading size="sm">AeroLearn</Heading><Body size={12}>Study tools for Nigerian learners · Mobile prototype</Body></View></View>
    <Section>Policies</Section>
    {Object.entries(policies).map(([name,body])=><View key={name}><AccountRow title={name} icon="book" onPress={()=>setActive(active===name?null:name)}/>{active===name&&<Surface><Body>{body}</Body><Body size={13} color={C.muted}>Summary only. Use the published website for the full policy.</Body></Surface>}</View>)}
    <Preview>The mobile app does not collect or transmit data in this preview.</Preview>
  </Page>;
}

export const accountV3Screens:ScreenSpec[]=[
 {id:'more',title:'Account & study tools',component:More},{id:'profile',title:'Your profile',component:Profile},{id:'settings',title:'Settings',component:Settings},
 {id:'privacy',title:'Privacy & data',component:Privacy},{id:'notifications',title:'Notifications',component:Notifications},{id:'subscription',title:'Plan & billing',component:Subscription},
 {id:'plans',title:'Explore Pro',component:Plans},{id:'checkout',title:'Checkout',component:Checkout},{id:'receipt',title:'Payment receipt',component:Receipt},
 {id:'store',title:'Aero Store',component:Store},{id:'referral',title:'Refer a friend',component:Referral},
 {id:'messages',title:'Chat',component:Messages},{id:'chat-group',title:'Study group',component:ChatGroup},{id:'chat-create',title:'Create a study circle',component:ChatCreate},{id:'inbox',title:'App inbox',component:Inbox},{id:'help',title:'Help centre',component:Help},{id:'legal',title:'About & policies',component:Legal},
];
const s=StyleSheet.create({
 section:{marginTop:10,marginBottom:5,marginLeft:0},
 surface:{padding:12,borderRadius:14,backgroundColor:'#FFFFFF',borderColor:'#E1E6EF',borderWidth:1,gap:8,overflow:'hidden'},
 emphasis:{backgroundColor:'#F1F5FD',borderColor:'#DAE3F2'},offer:{backgroundColor:'#FFF5E7',borderColor:'#F1DFCA'},
 plainProfile:{paddingVertical:10,gap:10,borderWidth:0,backgroundColor:'transparent'},
 infoStrip:{flexDirection:'row',alignItems:'center',gap:11,paddingVertical:9,paddingHorizontal:11,borderRadius:12,backgroundColor:'#F1F5FD',borderWidth:1,borderColor:'#DFE6F0'},
 accountSummary:{flexDirection:'row',justifyContent:'space-between',gap:12,alignItems:'center',paddingVertical:12,paddingHorizontal:12,backgroundColor:'#EEF3FC',borderColor:'#DDE5F2',borderWidth:1,borderRadius:13},
 promoStrip:{backgroundColor:'#FFF5E7',borderColor:'#F1DFCA',borderWidth:1,borderRadius:12,padding:10,gap:7},
 inset:{paddingVertical:9,paddingHorizontal:1,gap:4,borderBottomColor:'#DEE4EC',borderBottomWidth:StyleSheet.hairlineWidth},
 listRow:{flexDirection:'row',alignItems:'center',gap:11,minHeight:56,paddingVertical:8,borderBottomColor:'#DFE5EE',borderBottomWidth:StyleSheet.hairlineWidth},
 listIcon:{width:34,height:34,borderRadius:10,backgroundColor:'#EFF3FB',alignItems:'center',justifyContent:'center'},
 person:{flexDirection:'row',alignItems:'center',gap:12,flex:1},
 avatar:{backgroundColor:'#DEE8FF',borderWidth:1,borderColor:'#CDDCF7',alignItems:'center',justifyContent:'center'},
 initials:{fontWeight:'800',color:Ink},
 split:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10},
 flex:{flex:1,minWidth:0},
 note:{flexDirection:'row',gap:8,alignItems:'flex-start',borderTopWidth:StyleSheet.hairlineWidth,borderTopColor:'#D6DDE8',paddingVertical:10,paddingHorizontal:0,marginTop:3},
 feature:{flexDirection:'row',alignItems:'center',gap:10,minHeight:30},
 line:{height:StyleSheet.hairlineWidth,backgroundColor:'#DEE4EC'},
 toggleRow:{minHeight:50,flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:11,paddingVertical:4},
 switch:{height:27,width:47,borderRadius:16,backgroundColor:'#9CAEC7',justifyContent:'center',padding:3},
 knob:{height:21,width:21,borderRadius:11,backgroundColor:'#fff'},
 knobOn:{alignSelf:'flex-end'},
 option:{minHeight:54,paddingHorizontal:8,paddingVertical:8,borderRadius:10,backgroundColor:'transparent',borderBottomWidth:StyleSheet.hairlineWidth,borderBottomColor:'#DFE5EE',flexDirection:'row',alignItems:'center',gap:10},
 selected:{backgroundColor:'#EAF0FF',borderBottomColor:'#CEDBFA'},
 radio:{borderWidth:2,borderColor:'#879BBF',width:19,height:19,borderRadius:10},
 radioOn:{borderWidth:5,borderColor:'#2455E6',backgroundColor:'#fff'},
 chatIntro:{padding:0},
 chatIcon:{height:36,width:36,borderRadius:10,backgroundColor:'#ECF1F9',justifyContent:'center',alignItems:'center'},
 groupAvatar:{height:44,width:44,borderRadius:14,alignItems:'center',justifyContent:'center'},
 groupRow:{flexDirection:'row',alignItems:'center',gap:11,minHeight:66,paddingVertical:8},groupList:{paddingHorizontal:0,paddingVertical:2,gap:1},groupInfo:{gap:6,padding:10},
 segment:{flexDirection:'row',gap:2,padding:3,borderRadius:10,backgroundColor:'#EDF1F7'},segmentTab:{flex:1,minHeight:38,borderRadius:8,alignItems:'center',justifyContent:'center',paddingHorizontal:2},segmentOn:{backgroundColor:'#FFFFFF',borderWidth:1,borderColor:'#DCE3EE'},
 addCircle:{height:44,width:44,borderRadius:12,backgroundColor:'#EDF3FD',alignItems:'center',justifyContent:'center'},
 chatBubble:{maxWidth:'94%',alignSelf:'flex-start',borderBottomLeftRadius:4,padding:11},myBubble:{maxWidth:'88%',alignSelf:'flex-end',borderBottomRightRadius:4,padding:11,backgroundColor:'#E7EFFC'},
 compose:{flexDirection:'row',gap:10,alignItems:'center',minHeight:48,paddingHorizontal:12,borderRadius:14,backgroundColor:'#F4F6FA',borderColor:'#DFE5EE',borderWidth:1},
 inboxSummary:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:9,paddingVertical:3},
 inlineAction:{paddingHorizontal:5,minHeight:42,justifyContent:'center',alignItems:'center'},
 inboxItem:{minHeight:64,paddingVertical:12,borderBottomWidth:StyleSheet.hairlineWidth,borderBottomColor:'#DFE5EE',gap:3},
 unread:{width:8,height:8,borderRadius:4,backgroundColor:C.blue},
 press:{opacity:0.75}
});
