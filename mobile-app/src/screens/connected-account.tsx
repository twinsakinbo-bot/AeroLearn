import React,{useEffect,useState} from 'react';
import {ActivityIndicator,Linking,Pressable,StyleSheet,Text,View,type ViewStyle} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import {Page,Heading,Body,Label,Button,Pill,Icon,Field,C,type ScreenSpec,type ScreenProps} from '../ui';
import {apiRequest,getBackend,useBackend} from '../backend/client';
import {type AccountProfile,type HolidayStatus,cataloguePricing,dateValue,formatNaira,isOwnMember,numberValue,ownPreferencePatch,planDisplay,plans,storeItems,textValue} from '../backend/account-contract';
import {isDisposableEmailDomain} from '../backend/account-email-canonical';

const SITE='https://aerolearn.name.ng';
const styles=StyleSheet.create({
 card:{padding:12,borderRadius:14,backgroundColor:'#FFFFFF',borderColor:'#E1E6EF',borderWidth:1,gap:8},emphasis:{backgroundColor:'#F1F5FD',borderColor:'#DAE3F2'},
 summary:{flexDirection:'row',justifyContent:'space-between',gap:12,alignItems:'center',padding:12,backgroundColor:'#EEF3FC',borderColor:'#DDE5F2',borderWidth:1,borderRadius:13},
 row:{flexDirection:'row',alignItems:'center',gap:11,minHeight:56,paddingVertical:8,borderBottomColor:'#DFE5EE',borderBottomWidth:StyleSheet.hairlineWidth},
 symbol:{width:34,height:34,borderRadius:10,backgroundColor:'#EFF3FB',alignItems:'center',justifyContent:'center'},
 flex:{flex:1,minWidth:0},section:{marginTop:10,marginBottom:5},split:{flexDirection:'row',alignItems:'center',gap:10},
 avatar:{width:56,height:56,borderRadius:28,backgroundColor:'#DEE8FF',borderColor:'#CDDCF7',borderWidth:1,alignItems:'center',justifyContent:'center'},
 option:{minHeight:54,paddingHorizontal:8,paddingVertical:8,borderRadius:10,borderBottomColor:'#DFE5EE',borderBottomWidth:StyleSheet.hairlineWidth,flexDirection:'row',alignItems:'center',gap:10},
 selected:{backgroundColor:'#EAF0FF',borderBottomColor:'#CEDBFA'},radio:{borderWidth:2,borderColor:'#879BBF',width:19,height:19,borderRadius:10},radioOn:{borderWidth:5,borderColor:'#2455E6',backgroundColor:'#fff'},
 toggle:{height:27,width:47,borderRadius:16,backgroundColor:'#9CAEC7',justifyContent:'center',padding:3},knob:{height:21,width:21,borderRadius:11,backgroundColor:'#fff'},
});
function Card({children,blue=false,style}:{children:React.ReactNode;blue?:boolean;style?:ViewStyle}){return <View style={[styles.card,blue&&styles.emphasis,style]}>{children}</View>}
function Row({title,subtitle,icon,onPress}:{title:string;subtitle?:string;icon?:string;onPress?:()=>void}){
 const content=<View style={styles.row}>{icon&&<View style={styles.symbol}>{icon==='shopping-bag'||icon==='people'?<Ionicons name={icon==='shopping-bag'?'bag-outline':'people-outline'} color={C.blueDeep} size={21}/>:<Icon name={icon} color={C.blueDeep} size={21}/>}</View>}<View style={[styles.flex,{gap:3}]}><Heading size="sm">{title}</Heading>{subtitle&&<Body size={12}>{subtitle}</Body>}</View>{onPress&&<Icon name="chevron" size={16} color={C.muted}/>}</View>;
 return onPress?<Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onPress}>{content}</Pressable>:content;
}
function Section({children}:{children:React.ReactNode}){return <View style={styles.section}><Label>{children}</Label></View>}
function Notice({title,detail}:{title:string;detail:string}){return <Card><Heading size="sm">{title}</Heading><Body size={13}>{detail}</Body></Card>}
function ErrorText({message}:{message:string}){return <Body color={C.red} size={13}>{message}</Body>}
function Loading(){return <ActivityIndicator accessibilityLabel="Loading account information" color={C.blue}/>}
function openSite(path:string){return Linking.openURL(SITE+path)}
function useWebsite(){const [error,setError]=useState('');return {error,open:(path:string)=>{setError('');void openSite(path).catch(()=>setError('Could not open the AeroLearn website.'))}}}

type AsyncState<T>={key:string;loading:boolean;error:string;value:T|null};
function useOwnRead<T>(key:string,load:()=>Promise<T>,message:string){
 const [revision,setRevision]=useState(0);
 const [state,setState]=useState<AsyncState<T>>({key:'',loading:true,error:'',value:null});
 useEffect(()=>{let alive=true;setState({key,loading:true,error:'',value:null});if(key)load().then(value=>{if(alive)setState({key,loading:false,error:'',value})}).catch(()=>{if(alive)setState({key,loading:false,error:message,value:null})});else setState({key,loading:false,error:'Sign in to continue.',value:null});return()=>{alive=false}},[key,revision]);
 const current=state.key===key?state:{key,loading:true,error:'',value:null};
 return {...current,retry:()=>setRevision(v=>v+1)};
}
async function patchOwn(uid:string,input:unknown){
 const fields=ownPreferencePatch(input),client=getBackend();
 const auth=await client.auth.getUser();if(auth.error||auth.data.user?.id!==uid)throw new Error('Session changed.');
 const existing=await client.from('users').select('id,version,data').eq('id',uid).maybeSingle();if(existing.error||!existing.data)throw new Error('Profile unavailable.');
 const version=existing.data.version,current=existing.data.data;if(!Number.isSafeInteger(version)||version<1||version>=Number.MAX_SAFE_INTEGER||!current||typeof current!=='object'||Array.isArray(current))throw new Error('Invalid profile version.');
 const confirmed=await client.auth.getUser();if(confirmed.error||confirmed.data.user?.id!==uid)throw new Error('Session changed.');
 // A filter on the currently-read version makes the update an atomic CAS.
 // Do not retry a stale write: the learner can refresh and choose again.
 const result=await client.from('users').update({data:{...current,...fields},version:version+1}).eq('id',uid).eq('version',version).select('id');
 if(result.error||!Array.isArray(result.data)||result.data.length!==1||result.data[0]?.id!==uid)throw new Error('Preference did not save.');
}
function Person({name,detail}:{name:string;detail:string}){const initials=name.split(/\s+/).slice(0,2).map(x=>x[0]?.toUpperCase()).join('')||'A';return <View style={styles.split}><View style={styles.avatar}><Text style={{fontSize:19,fontWeight:'800',color:C.ink}}>{initials}</Text></View><View style={styles.flex}><Heading size="sm">{name}</Heading><Body size={12}>{detail}</Body></View></View>}
function AccountSummary(){const {profile}=useBackend();const p=planDisplay(profile);return <View style={styles.summary}><View style={styles.flex}><Label color={C.blueDeep}>CURRENT PLAN</Label><Heading size="md">{p.name}</Heading><Body size={12}>{p.detail}</Body></View>{!p.active&&profile?.subscription==='free'&&<Heading size="lg" color={C.blueDeep}>₦0</Heading>}</View>}
// Mirrors the eligible learner destinations in the live website navigation.
function More({go}:ScreenProps){
 const {profile,session}=useBackend();const web=useWebsite();
 const name=textValue(profile?.displayName,textValue(session?.user?.email,'Your account'));
 const grade=textValue(profile?.classLevel).replace(/\s+/g,'').toUpperCase();
 const examBoards=Array.isArray(profile?.examBoards)?profile.examBoards:profile?.learningMode==='school'&&grade==='SS3'?['WAEC','NECO']:[];
 const eligibleMock=(profile?.learningMode==='exam'&&[...examBoards,profile?.examType].some(e=>e==='JAMB'||e==='WAEC'||e==='NECO'))||(profile?.learningMode==='school'&&grade==='SS3'&&examBoards.some(e=>e==='WAEC'||e==='NECO'));
 type MenuRow={id:string;title:string;icon:string;subtitle?:string;url?:string};
 const menus:{label:string;rows:MenuRow[]}[]=[
  {label:'Study',rows:[{id:'learn',title:'Learn',icon:'book'},{id:'practice',title:'Practice',icon:'edit'},...(eligibleMock?[{id:'mock-home',title:'Mock Exams',icon:'clock'}]:[]),{id:'timetable',title:'Timetable',icon:'calendar'},{id:'downloads',title:'Downloads',icon:'download',subtitle:'Open on website',url:'/app/downloads'}]},
  {label:'Progress',rows:[{id:'progress',title:'Progress',icon:'chart'},{id:'challenges',title:'Challenges',icon:'trophy'},{id:'store',title:'Aero Store',icon:'shopping-bag'}]},
  {label:'Social',rows:[{id:'community',title:'Community',icon:'people'},{id:'messages',title:'Messages',icon:'message'}]},
  {label:'Account',rows:[{id:'settings',title:'Settings',icon:'settings'},{id:'subscription',title:'Plan & billing',icon:'wallet'}]}
 ];
 return <Page title="More"><Card><Pressable accessibilityRole="button" accessibilityLabel="Open profile" onPress={()=>go('profile')} style={styles.split}><View style={styles.flex}><Person name={name} detail={planDisplay(profile).name}/></View><Icon name="chevron" size={16} color={C.muted}/></Pressable></Card>{menus.map(({label,rows})=><View key={label}><Section>{label}</Section><Card style={{paddingVertical:0,gap:0}}>{rows.map(({id,title,subtitle,icon,url})=><Row key={id} title={title} subtitle={subtitle} icon={icon} onPress={()=>url?web.open(url):go(id)}/>)}</Card></View>)}{web.error&&<ErrorText message={web.error}/>}</Page>
}
function Profile({go,back}:ScreenProps){
 const {session,profile,refreshProfile}=useBackend();const uid=session?.user?.id??'';const saved=textValue(profile?.displayName);const [name,setName]=useState(saved);const [busy,setBusy]=useState(false);const [message,setMessage]=useState('');const [error,setError]=useState('');
 useEffect(()=>{setName(saved);setMessage('');setError('')},[uid,saved]);
 const valid=name.trim().length>0&&name.trim().length<=80&&name.trim()!==saved;
 async function save(){if(!uid||!profile||!valid||busy)return;setBusy(true);setMessage('');setError('');try{await patchOwn(uid,{displayName:name});await refreshProfile();setMessage('Display name saved.')}catch{setError('Could not save your name. Refresh your profile and try again.')}finally{setBusy(false)}}
 const track=profile?.learningMode==='school'?textValue(profile?.classLevel,'School learning'):profile?.learningMode==='exam'?textValue(profile?.examType,'Exam preparation'):'Learning preferences';
 const web=useWebsite();
 return <Page title="Your profile" subtitle="Manage the details shown on your account." back={back} footer={<Button label={busy?'Saving…':'Save changes'} disabled={!valid||busy||!uid||!profile} onPress={()=>void save()}/>}>
 <Person name={saved||textValue(session?.user?.email,'Your account')} detail={track}/>
 <Section>Personal details</Section><Field label="Display name" value={name} onChangeText={setName}/><Body size={12}>Up to 80 characters.</Body>
 <Card><Label>Email address</Label><Body color={C.ink}>{textValue(session?.user?.email,'Unavailable')}</Body></Card>
 {error&&<ErrorText message={error}/>} {message&&<Pill tone="green" label={message}/>}
 <Section>Learning setup</Section><Row title={track} subtitle="Update learning settings on the website" icon="target" onPress={()=>web.open('/app/settings')}/>
 {Array.isArray(profile?.subjects)&&profile.subjects.filter((x:unknown)=>typeof x==='string').length>0&&<Card><Label>Selected subjects</Label><Body>{profile.subjects.filter((x:unknown)=>typeof x==='string').join(', ')}</Body></Card>}
 <Section>Your account</Section><Row title="Plan & billing" icon="star" onPress={()=>go('subscription')}/><Row title="Settings" icon="settings" onPress={()=>go('settings')}/>{web.error&&<ErrorText message={web.error}/>}</Page>
}
function Settings({go,back}:ScreenProps){
 const {signOut}=useBackend();const web=useWebsite();const [busy,setBusy]=useState(false);const [error,setError]=useState('');
 const logout=async()=>{if(busy)return;setBusy(true);try{await signOut();go('welcome')}catch{setError('Could not sign out. Please try again.')}finally{setBusy(false)}};
 return <Page title="Settings" subtitle="Make AeroLearn work for you." back={back}><Section>Preferences</Section><Row title="Notifications" subtitle="Study reminder emails" icon="bell" onPress={()=>go('notifications')}/><Row title="Privacy & data" subtitle="Account and privacy information" icon="shield" onPress={()=>go('privacy')}/>
 <Section>Accessibility</Section><Card><Heading size="sm">Text size</Heading><Body>Text size follows your device accessibility settings where supported.</Body></Card>
 <Section>App & account</Section><Row title="Contact support" subtitle="Open on website" icon="message" onPress={()=>web.open('/contact')}/><Row title="About & policies" icon="book" onPress={()=>go('legal')}/><Button label={busy?'Signing out…':'Sign out'} variant="secondary" disabled={busy} onPress={()=>void logout()}/>{error&&<ErrorText message={error}/>} {web.error&&<ErrorText message={web.error}/>}</Page>
}
function Privacy({go,back}:ScreenProps){
 const web=useWebsite();return <Page title="Privacy & data" subtitle="Choose what you share." back={back}><Card blue><Heading size="sm">Your study is yours.</Heading><Body>Read how AeroLearn handles your account and learning information.</Body></Card><Section>Account controls</Section><Row title="View privacy policy" icon="book" onPress={()=>go('legal',{policy:'Privacy policy'})}/><Row title="Data access or deletion" subtitle="Use the account controls on the website or contact support" icon="shield" onPress={()=>web.open('/app/profile')}/><Row title="Study emails" icon="bell" onPress={()=>go('notifications')}/><Body size={13}>Optional website cookie preferences are separate from the mobile app. For a privacy request, contact support@aerolearn.name.ng.</Body>{web.error&&<ErrorText message={web.error}/>}</Page>
}
function Notifications({back}:ScreenProps){
 const {profile,session,refreshProfile}=useBackend();const uid=session?.user?.id??'';const actual=profile?.studyEmailsEnabled!==false;const [enabled,setEnabled]=useState(actual);const [saving,setSaving]=useState(false);const [error,setError]=useState('');const [notice,setNotice]=useState('');
 useEffect(()=>{setEnabled(actual);setError('');setNotice('')},[uid,actual]);
 async function save(){if(saving||!uid||!profile||enabled===actual)return;setSaving(true);setError('');setNotice('');try{await patchOwn(uid,{studyEmailsEnabled:enabled});await refreshProfile();setNotice('Email preference saved.')}catch{setError('Could not save your preference. Refresh and try again.')}finally{setSaving(false)}}
 return <Page title="Notifications" subtitle="Pick the updates you want to receive." back={back} footer={<Button label={saving?'Saving…':'Save preference'} disabled={!profile||!uid||saving||enabled===actual} onPress={()=>void save()}/>}><Section>Study alerts</Section><Card><Pressable accessibilityRole="switch" accessibilityLabel="Study reminder emails" accessibilityState={{checked:enabled,disabled:saving||!profile}} disabled={saving||!profile} onPress={()=>setEnabled(!enabled)} style={styles.split}><View style={styles.flex}><Heading size="sm">Study reminder emails</Heading><Body size={13}>Learning tips and study reminders. Account and plan expiry emails still arrive.</Body></View><View style={[styles.toggle,enabled&&{backgroundColor:C.blue}]}><View style={[styles.knob,enabled&&{alignSelf:'flex-end'}]}/></View></Pressable></Card>{error&&<ErrorText message={error}/>} {notice&&<Pill tone="green" label={notice}/>}</Page>
}
type ReceiptRow={id:string;planName:string|null;planId:string|null;amount:string|null;status:string|null;created_at:string|null};
function Subscription({go,back}:ScreenProps){
 const {session}=useBackend();const uid=session?.user?.id??'';
 const history=useOwnRead<ReceiptRow[]>(uid,async()=>{const r=await getBackend().from('verification_requests').select('id,planName:data->>planName,planId:data->>planId,amount:data->>amount,status:data->>status,created_at').eq('data->>userId',uid).order('created_at',{ascending:false}).limit(20);if(r.error)throw r.error;return (r.data??[]) as unknown as ReceiptRow[]},'Could not load your billing history.');
 return <Page title="Plan & billing" subtitle="See your access and compare plans." back={back}><AccountSummary/><Section>Billing history</Section>{history.loading?<Loading/>:history.error?<><ErrorText message={history.error}/><Button label="Retry" variant="secondary" onPress={history.retry}/></>:history.value?.length?history.value.map(r=><Card key={r.id}><View style={styles.split}><View style={styles.flex}><Heading size="sm">{textValue(r.planName,plans.find(p=>p.id===r.planId)?.name||'Submitted receipt')}</Heading><Body size={12}>{dateValue(r.created_at)?.toLocaleDateString('en-NG')||'Date unavailable'}{r.amount?' · '+r.amount:''}</Body></View><Pill label={textValue(r.status,'Unknown')} tone={r.status==='approved'?'green':r.status==='pending'?'orange':'neutral'}/></View></Card>):<Notice title="No receipts" detail="No submitted payment receipts were found for your signed-in account."/>}<Button label="Explore Pro plans" icon="spark" onPress={()=>go('plans')}/></Page>
}
function usePlanPricing(){
 const {session,profile}=useBackend();const uid=session?.user?.id??'';
 const status=useOwnRead<HolidayStatus>(uid,()=>apiRequest<HolidayStatus>('/api/subscription/holiday-trial',{method:'GET'}),'Could not check the current offer.');
 const verified=Boolean(session?.user?.email_confirmed_at);const email=session?.user?.email||'';
 return {...status,catalogue:cataloguePricing(status.value,verified,isDisposableEmailDomain(email),profile)};
}
function Plans({go,back}:ScreenProps){
 const [choice,setChoice]=useState('monthly');const result=usePlanPricing();const selected=result.catalogue.find(p=>p.id===choice)!;
 const option=(p:typeof result.catalogue[number])=><Pressable key={p.id} onPress={()=>setChoice(p.id)} accessibilityRole="radio" accessibilityLabel={p.name+', '+formatNaira(p.displayAmount)} accessibilityState={{checked:choice===p.id}} style={[styles.option,choice===p.id&&styles.selected]}><View style={styles.flex}><View style={{flexDirection:'row',flexWrap:'wrap',gap:6,alignItems:'center'}}><Heading size="sm">{p.name}</Heading>{p.free&&<Pill tone="green" label="FREE"/>}</View><Body size={12}>{p.displayNote}</Body></View><View style={{alignItems:'flex-end'}}><Heading size="sm" color={p.free?C.green:C.blueDeep}>{formatNaira(p.displayAmount)}</Heading><Body size={11}>{p.period}</Body></View><View style={[styles.radio,choice===p.id&&styles.radioOn]}/></Pressable>;
 return <Page title="Explore Pro" subtitle="Choose from AeroLearn’s plan catalogue." back={back} footer={<Button label={result.loading?'Checking plans…':selected.free?'Review free month':'Review plan'} disabled={result.loading} onPress={()=>go('checkout',{planId:selected.id})}/>}><AccountSummary/>{result.loading&&<Loading/>}<Heading size="md">Regular plans</Heading>{result.catalogue.filter(p=>!('season' in p)).map(option)}<Heading size="md">Exam season plans</Heading>{result.catalogue.filter(p=>'season' in p).map(option)}<Body size={12}>{result.error?'Standard prices shown; current offers could not be checked. ':' '}The website confirms final price and access. No payment is collected in the mobile app.</Body></Page>
}
function Checkout({go,back,params}:ScreenProps){
 const pricing=usePlanPricing(),p=pricing.catalogue.find(x=>x.id===params?.planId);const web=useWebsite();
 if(!p)return <Page title="Checkout" back={back}><Notice title="Choose a plan" detail="Select a plan from the current catalogue."/><Button label="Explore Pro plans" onPress={()=>go('plans')}/></Page>;
 return <Page title="Checkout" subtitle="Review the selected plan." back={back}><Card blue><Label>PLAN SUMMARY</Label><Heading size="md">{p.name}</Heading>{pricing.loading?<Loading/>:<Heading size="lg" color={p.free?C.green:C.blueDeep}>{formatNaira(p.displayAmount)}</Heading>}<Body size={13}>{p.period} · {p.free?'Free-month offer, subject to website eligibility confirmation':'One purchase'}</Body></Card><Notice title="Continue on AeroLearn website" detail="The website handles offer confirmation, payment instructions and receipt review. No plan is activated and no payment has been taken here."/><Button label="Open AeroLearn plans" variant="secondary" onPress={()=>web.open('/app/upgrade')}/><Button label="View billing history" variant="ghost" onPress={()=>go('subscription')}/>{web.error&&<ErrorText message={web.error}/>}</Page>
}
function Store({back}:ScreenProps){
 const web=useWebsite();const {profile}=useBackend();const coins=numberValue(profile?.coins);const inventory=Array.isArray(profile?.inventory)?profile.inventory.filter((x:unknown)=>typeof x==='string'):[];
 return <Page title="Aero Store" subtitle="Your Aero coins and study rewards." back={back}><View style={styles.summary}><View><Label>AERO COINS</Label><Heading size="lg">{coins===null?'Unavailable':coins+' coins'}</Heading></View><Icon name="coin" size={29} color={C.orange}/></View><Section>Rewards</Section>{storeItems.map(([id,name,price,note])=><Card key={id}><View style={styles.split}><View style={styles.flex}><Heading size="sm">{name}</Heading></View><Pill tone={inventory.includes(id)?'green':'orange'} label={inventory.includes(id)?'Owned':price+' coins'}/></View><Body size={13}>{note}</Body></Card>)}<Button label="Manage rewards on website" variant="secondary" onPress={()=>web.open('/app/store')}/>{web.error&&<ErrorText message={web.error}/>}</Page>
}
type ChatRow={id:string;data:AccountProfile;updated_at?:string};
function readConversations(uid:string){
 return getBackend().from('conversations').select('id,data,updated_at').contains('data',{participants:[uid]}).order('updated_at',{ascending:false}).limit(100);
}
function Messages({go}:ScreenProps){
 const web=useWebsite();const {session}=useBackend();const uid=session?.user?.id??'';const [search,setSearch]=useState('');
 const history=useOwnRead<ChatRow[]>(uid,async()=>{const r=await readConversations(uid);if(r.error)throw r.error;return ((r.data??[]) as ChatRow[]).filter(r=>isOwnMember(r.data,uid))},'Could not load your conversations.');
 const title=(r:ChatRow)=>r.data.type==='group'?textValue(r.data.name,'Study group'):(r.data.participants as unknown[]).includes('ai-bot')?'AeroLearn AI Assistant':'Direct chat';
 return <Page title="Messages" subtitle="Your conversations."><Field label="Find a conversation" value={search} onChangeText={setSearch}/>{history.loading?<Loading/>:history.error?<><ErrorText message={history.error}/><Button label="Retry" variant="secondary" onPress={history.retry}/></>:history.value?.length?history.value.filter(r=>title(r).toLowerCase().includes(search.trim().toLowerCase())).map(r=><Row key={r.id} title={title(r)} subtitle={r.data.type==='group'?'Your study group':'Direct conversation'} icon="message" onPress={()=>go('chat-group',{conversationId:r.id})}/>):<Notice title="No conversations" detail="No existing conversations were found for this account."/>}<Button label="Open messages on website" variant="secondary" onPress={()=>web.open('/app/messages')}/><Body size={12}>To send a message or create a study group, continue on the AeroLearn website.</Body>{web.error&&<ErrorText message={web.error}/>}</Page>
}
type MessageRow={id:string;data:AccountProfile};
function ChatGroup({back,params}:ScreenProps){
 const web=useWebsite();const {session}=useBackend();const uid=session?.user?.id??'';const id=typeof params?.conversationId==='string'?params.conversationId:'';
 const conversation=useOwnRead<{title:string;messages:MessageRow[]}>(uid&&id?uid+':'+id:'',async()=>{
  const r=await getBackend().from('conversations').select('id,data').eq('id',id).contains('data',{participants:[uid]}).maybeSingle();if(r.error||!r.data||!isOwnMember(r.data.data,uid))throw new Error('Membership not confirmed.');
  const data=r.data.data as AccountProfile;const title=data.type==='group'?textValue(data.name,'Study group'):(data.participants as unknown[]).includes('ai-bot')?'AeroLearn AI Assistant':'Direct chat';
  const messages=await getBackend().from('messages').select('id,data').eq('parent_id',id).order('created_at',{ascending:false}).limit(80);if(messages.error)throw messages.error;
  return {title,messages:((messages.data??[]) as MessageRow[]).reverse()};
 },'Could not confirm access or load this conversation.');
 return <Page title={conversation.value?.title||'Conversation'} subtitle="Read-only conversation history." back={back} footer={<Button label="Open messages on website" variant="secondary" onPress={()=>web.open('/app/messages')}/>}>{conversation.loading?<Loading/>:conversation.error?<><ErrorText message={conversation.error}/><Button label="Retry" variant="secondary" onPress={conversation.retry}/></>:conversation.value?.messages.length?conversation.value.messages.map(r=><Card key={r.id} blue={r.data.senderId===uid}><Label>{r.data.senderId===uid?'YOU':r.data.senderId==='ai-bot'?'AEROLEARN ASSISTANT':'MEMBER'}</Label><Body color={C.ink}>{textValue(r.data.text,r.data.mediaUrl?'Attachment unavailable in mobile app.':'')}</Body></Card>):<Notice title="No messages yet" detail="No messages were found in this conversation."/>}<Body size={12}>Continue on the AeroLearn website to send messages or manage your conversations.</Body>{web.error&&<ErrorText message={web.error}/>}</Page>
}
const policyLinks:Record<string,string>={'Privacy policy':'/legal/privacy','Terms of use':'/legal/terms','Refund policy':'/legal/refunds','Cookie information':'/legal/cookies'};
function Legal({back,params}:ScreenProps){const web=useWebsite();return <Page title="About & policies" subtitle="Read the published AeroLearn policies." back={back}><Card blue><Heading size="sm">AeroLearn</Heading><Body size={12}>Study tools for Nigerian learners.</Body></Card><Section>Policies</Section>{Object.entries(policyLinks).map(([name,path])=><Row key={name} title={name} subtitle={params?.policy===name?'Open full policy':'View on AeroLearn website'} icon="book" onPress={()=>web.open(path)}/>)}{web.error&&<ErrorText message={web.error}/>}</Page>}

export const connectedAccountScreens:ScreenSpec[]=[
 {id:'more',title:'More',component:More},{id:'profile',title:'Your profile',component:Profile},{id:'settings',title:'Settings',component:Settings},
 {id:'privacy',title:'Privacy & data',component:Privacy},{id:'notifications',title:'Notifications',component:Notifications},{id:'subscription',title:'Plan & billing',component:Subscription},
 {id:'plans',title:'Explore Pro',component:Plans},{id:'checkout',title:'Checkout',component:Checkout},
 {id:'store',title:'Aero Store',component:Store},{id:'messages',title:'Messages',component:Messages},
 {id:'chat-group',title:'Study group',component:ChatGroup},
 {id:'legal',title:'About & policies',component:Legal}
];
