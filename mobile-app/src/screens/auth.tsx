import React, {useState} from 'react';
import {Pressable, StyleSheet, View, Text} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import {Body, Button, C, Field, Glass, Heading, Icon, Label, Page, Pill, Progress, subjectIcon, ScreenProps, ScreenSpec} from '../ui';

type Track = 'school' | 'exam';
type Board = 'JAMB' | 'WAEC' | 'NECO' | 'BECE';
type Setup = {track:Track; classLevel?:string; boards?:Board[]; chosen?:Record<string,string[]>};
const classes = ['JSS 1','JSS 2','JSS 3','SS 1','SS 2','SS 3'];
const links = ['JAMB','WAEC','NECO'] as const;
const senior = ['Mathematics','Physics','Chemistry','Biology','Economics','Government','Literature','Commerce','Geography','CRS'];
const junior = ['English Language','Mathematics','Basic Science','Basic Technology','Social Studies','Civic Education','Business Studies','Computer Studies'];
const boardIcons:Record<Board,string>={JAMB:'target', WAEC:'document', NECO:'shield', BECE:'school'};
const textFor:Record<Board,string> = {JAMB:'UTME preparation',WAEC:'WASSCE preparation',NECO:'Senior school certificate',BECE:'Junior school certificate'};
const paramsOf = (p:ScreenProps['params'], defaults:Partial<Setup> = {}):Setup => ({track:'school', ...defaults, ...(p || {})});
const styles=StyleSheet.create({
  stack:{gap:12}, small:{gap:8}, row:{flexDirection:'row', alignItems:'center', gap:12}, flex:{flex:1},
  hero:{padding:23,gap:14, minHeight:230, marginTop:2, overflow:'hidden'},
  mark:{width:52,height:52,borderRadius:17,backgroundColor:'#FFFFFF27',alignItems:'center',justifyContent:'center',borderWidth:1,borderColor:'#FFFFFF55'},
  orbit:{position:'absolute',width:214,height:214,borderRadius:107,borderWidth:1,borderColor:'#FFFFFF28',right:-65,top:-73},
  orbit2:{position:'absolute',width:260,height:260,borderRadius:130,borderWidth:1,borderColor:'#FFFFFF20',right:-88,top:-96},
  notice:{padding:15,gap:5},
  step:{gap:8,marginBottom:1},
  stepRow:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:12},
  option:{minHeight:58,flexDirection:'row',alignItems:'center',gap:12,paddingHorizontal:13,paddingVertical:10,borderRadius:19,backgroundColor:'#FFFFFFB8',borderColor:'#D9E2F2',borderWidth:1},
  selected:{backgroundColor:'#E4EDFF',borderColor:'#7595FF'},
  symbol:{width:36,height:36,borderRadius:12,alignItems:'center',justifyContent:'center',backgroundColor:'#E7EFFF'},
  box:{width:22,height:22,borderRadius:7,borderColor:'#BAC9E1',borderWidth:1,alignItems:'center',justifyContent:'center'},
  checked:{backgroundColor:'#2455E6',borderColor:'#2455E6'},
  pair:{flexDirection:'row',flexWrap:'wrap',gap:10},
  tile:{minWidth:85,flexBasis:'30%',flexGrow:1,padding:13,minHeight:76,alignItems:'center',justifyContent:'center',borderRadius:21,borderWidth:1,borderColor:'#D9E2F2',backgroundColor:'#FFFFFFB8'},
  tabs:{flexDirection:'row',flexWrap:'wrap',gap:8},
  chip:{minHeight:44,borderRadius:18,borderColor:'#D9E2F2',backgroundColor:'#FFFFFFB8',borderWidth:1,paddingHorizontal:14,alignItems:'center',justifyContent:'center'},
  avatar:{width:44,height:44,alignItems:'center',justifyContent:'center',backgroundColor:'#E8F3FF',borderRadius:15},
  summarySubject:{flexDirection:'row',alignItems:'center',gap:7,minHeight:34,paddingHorizontal:9,paddingVertical:6,borderRadius:12,backgroundColor:'#E4EDFF'},
  summarySubjects:{flexDirection:'row',flexWrap:'wrap',gap:7}
});
function Intro({step,total=4,description}:{step:number;total?:number;description:string}){
  return <View style={styles.step}><View style={styles.stepRow}><Label>LEARNING SETUP</Label><Pill label={`Step ${step} / ${total}`} tone="blue"/></View><Progress value={step/total}/><Body size={13}>{description}</Body></View>;
}
function Choice({title,subtitle,icon,selected,onPress,locked=false}:{title:string;subtitle?:string;icon?:string;selected:boolean;onPress?:()=>void;locked?:boolean}){
  return <Pressable accessibilityRole="checkbox" accessibilityLabel={title} accessibilityState={{checked:selected,disabled:locked}} disabled={locked} onPress={onPress} style={[styles.option,selected&&styles.selected]}>
    {!!icon&&<View style={styles.symbol}><Icon name={icon} size={18} color={C.blue}/></View>}
    <View style={styles.flex}><Heading size="sm">{title}</Heading>{!!subtitle&&<Body size={12}>{subtitle}</Body>}</View>
    <View style={[styles.box,selected&&styles.checked]}>{selected&&<Icon name={locked?'lock':'check'} size={13} color={C.white}/>}</View>
  </Pressable>;
}
function Demo({children}:{children:React.ReactNode}){
  return <Glass style={styles.notice}><Label>DESIGN PREVIEW</Label><Body size={13}>{children}</Body></Glass>;
}
function Welcome({go}:ScreenProps){
  return <Page>
    <View style={{gap:14,paddingTop:34}}>
      <View style={{gap:6,alignItems:'flex-start'}}>
        <Pill label="NIGERIA · NG" tone="neutral"/>
        <Heading size="lg">Get started</Heading>
        <Body>Choose how to access your AeroLearn account.</Body>
      </View>
      <Glass style={{gap:10,padding:13}}>
        <Button label="Create an account" icon="arrow" onPress={()=>go('signup')}/>
        <Button label="Sign in" variant="secondary" onPress={()=>go('login')}/>
      </Glass>
      <Body size={12}>Design preview · no account is created.</Body>
    </View>
  </Page>;
}
function SocialButton({provider,onPress}:{provider:'Google'|'Apple';onPress:()=>void}){
  const apple=provider==='Apple';
  return <Pressable accessibilityRole="button" accessibilityLabel={'Continue with '+provider} onPress={onPress} style={({pressed})=>[{minHeight:46,borderRadius:15,borderWidth:1,borderColor:apple?'#151820':'#CCD8EB',backgroundColor:apple?'#151820':'#FFFFFF',paddingHorizontal:12,paddingVertical:9,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:10,opacity:pressed?.8:1}]}>
    <Ionicons name={apple?'logo-apple':'logo-google'} color={apple?'#FFFFFF':'#4285F4'} size={21} accessibilityElementsHidden/>
    <Text style={{fontSize:14,fontWeight:'700',color:apple?'#FFFFFF':C.ink}}>Continue with {provider}</Text>
  </Pressable>;
}
function Login({go,back,platform}:ScreenProps){
  const [email,setEmail]=useState(''), [password,setPassword]=useState('');
  const [provider,setProvider]=useState<'Google'|'Apple'|null>(null);
  return <Page back={back} eyebrow="AEROLEARN ACCOUNT" title="Sign in" subtitle="Access your saved subjects and progress.">
    <View style={{gap:10}}>
      <Glass style={{padding:13,gap:8}}>
        <Field label="Email address" placeholder="ada@example.com" value={email} onChangeText={setEmail} keyboardType="email-address"/>
        <Field label="Password" placeholder="Enter your password" value={password} onChangeText={setPassword} secureTextEntry/>
        <Button label="Sign in" icon="arrow" onPress={()=>go('home')}/>
        <Pressable accessibilityRole="button" accessibilityLabel="Forgot password?" onPress={()=>go('forgot')} style={{minHeight:44,justifyContent:'center',alignItems:'center'}}><Body color={C.blueDeep} size={13}>Forgot password?</Body></Pressable>
      </Glass>
      <View style={{flexDirection:'row',alignItems:'center',gap:10}}><View style={{height:1,flex:1,backgroundColor:C.line}}/><Label>OR CONTINUE WITH</Label><View style={{height:1,flex:1,backgroundColor:C.line}}/></View>
      <SocialButton provider="Google" onPress={()=>setProvider('Google')}/>
      {platform==='ios'&&<SocialButton provider="Apple" onPress={()=>setProvider('Apple')}/>}
      {provider&&<Glass style={{padding:10}}><Body size={12}>{provider} sign-in is a design preview; no external authentication is initiated.</Body><Button label="Dismiss" variant="ghost" onPress={()=>setProvider(null)}/></Glass>}
      <Button label="New to AeroLearn? Create an account" variant="ghost" onPress={()=>go('signup')}/>
      <Body size={12}>Design preview · use sample details only. Nothing is sent.</Body>
    </View>
  </Page>;
}
function SignUp({go,back}:ScreenProps){
  const [name,setName]=useState(''), [email,setEmail]=useState(''), [password,setPassword]=useState('');
  return <Page back={back} eyebrow="AEROLEARN ACCOUNT" title="Create an account" subtitle="Start with an email, then set up your study track." footer={<Button label="Preview verification" icon="arrow" onPress={()=>go('verify',{email:email||'ada@example.com'})}/>}>
    <View style={styles.stack}>
      <Glass style={styles.notice}><View style={styles.stack}><Field label="First name" placeholder="Ada" value={name} onChangeText={setName}/><Field label="Email address" placeholder="ada@example.com" value={email} onChangeText={setEmail} keyboardType="email-address"/><Field label="Password" placeholder="Use 8 or more characters" value={password} onChangeText={setPassword} secureTextEntry/></View></Glass>
      <Button label="Already registered? Sign in" variant="ghost" onPress={()=>go('login')}/>
      <Demo>No account is created. Don't enter a real password.</Demo>
    </View>
  </Page>;
}
function Forgot({go,back}:ScreenProps){
  const [email,setEmail]=useState(''), [preview,setPreview]=useState(false);
  return <Page back={back} eyebrow="ACCOUNT RECOVERY" title={preview?'Reset requested':'Reset password'} subtitle={preview?'In the app, we would email a private reset link.':'Enter the email address you use for AeroLearn.'} footer={<Button label={preview?'Back to sign in':'Preview reset request'} icon={preview?'arrow':'mail'} onPress={()=>preview?go('login'):setPreview(true)}/>}>
    <View style={styles.stack}>
      {preview?<Glass style={styles.notice}><View style={styles.avatar}><Icon name="mail" size={22} color={C.blue}/></View><Heading size="sm">{email||'ada@example.com'}</Heading><Body size={13}>No reset email was sent in this preview.</Body></Glass>:<Glass style={styles.notice}><Field label="Email address" placeholder="ada@example.com" value={email} onChangeText={setEmail} keyboardType="email-address"/></Glass>}
    </View>
  </Page>;
}
function Verify({go,back,params}:ScreenProps){
  const [resent,setResent]=useState(false);
  return <Page back={back} eyebrow="ONE LAST STEP" title="Verify your email" subtitle="Confirm your address before setting up your subjects." footer={<Button label="Continue as verified" onPress={()=>go('onboard-track')} icon="arrow"/>}>
    <View style={styles.stack}>
      <Glass tone="blue" style={styles.hero}>
        <View style={styles.avatar}><Icon name="mail" size={25} color={C.blue}/></View>
        <Heading size="lg">Check your inbox</Heading>
        <Body>In the live app, a verification link goes to:</Body>
        <Heading size="sm">{String(params?.email||'ada@example.com')}</Heading>
      </Glass>
      <Button label={resent?'Resend previewed':'Preview resending email'} onPress={()=>setResent(true)} variant="secondary"/>
      <Demo>No email was sent. Continue to see the onboarding flow.</Demo>
    </View>
  </Page>;
}
function TrackPick({go,back,params}:ScreenProps){
  const [track,setTrack]=useState<Track>(paramsOf(params).track);
  return <Page back={back} title="What are you studying for?" subtitle="Choose your main study track." footer={<Button label="Continue" icon="arrow" onPress={()=>go(track==='school'?'onboard-class':'onboard-exams',{track})}/>}>
    <View style={styles.stack}><Intro step={1} total={track==='school'?5:4} description="This sets up the subjects and tools on your home screen."/>
    <Choice title="School lessons" subtitle="Follow your JSS or SS curriculum and add eligible exams." icon="book" selected={track==='school'} onPress={()=>setTrack('school')}/>
    <Choice title="Exam preparation only" subtitle="Prepare for JAMB, WAEC or NECO without class lessons." icon="target" selected={track==='exam'} onPress={()=>setTrack('exam')}/>
    <Glass style={styles.notice}><Label>YOUR HOME SCREEN</Label><Body size={13}>{track==='exam'?'Exam topics and practice only. No JSS or SS class work.':'Lessons, practice, and progress for your current school class.'}</Body></Glass></View>
  </Page>;
}
function ClassPick({go,back,params}:ScreenProps){
  const p=paramsOf(params);
  const [classLevel,setClass]=useState(p.classLevel||'SS 3');
  const available=classLevel==='SS 3'||classLevel==='JSS 3';
  return <Page back={back} title="Choose your class" subtitle="We’ll use the Nigerian curriculum for this level." footer={<Button label="Continue" icon="arrow" onPress={()=>go(available?'onboard-exams':'onboard-subjects',{track:'school',classLevel,boards:[]})}/>}>
    <View style={styles.stack}><Intro step={2} total={available?5:4} description="You can change your class later in settings."/>
      <Label>JUNIOR SECONDARY</Label><View style={styles.pair}>{classes.slice(0,3).map(c=><Pressable key={c} accessibilityRole="button" accessibilityState={{selected:c===classLevel}} style={[styles.tile,c===classLevel&&styles.selected]} onPress={()=>setClass(c)}><Heading size="sm">{c}</Heading></Pressable>)}</View>
      <Label>SENIOR SECONDARY</Label><View style={styles.pair}>{classes.slice(3).map(c=><Pressable key={c} accessibilityRole="button" accessibilityState={{selected:c===classLevel}} style={[styles.tile,c===classLevel&&styles.selected]} onPress={()=>setClass(c)}><Heading size="sm">{c}</Heading></Pressable>)}</View>
      <Glass style={styles.notice}><Label>WHAT YOU’LL SEE</Label><Body size={13}>{available?'Class lessons, plus an option to add exams available to this class.':'Class lessons and practice. No timed mock exams at this level.'}</Body></Glass>
    </View>
  </Page>;
}
function ExamPick({go,back,params}:ScreenProps){
  const p=paramsOf(params,{track:'exam'});
  const options:readonly Board[]=p.track==='exam'?links:p.classLevel==='JSS 3'?['BECE']:p.classLevel==='SS 3'?['WAEC','NECO']:[];
  const [boards,setBoards]=useState<Board[]>((p.boards|| (p.track==='exam'?['JAMB']:[])).filter(x=>options.includes(x)) as Board[]);
  const step=p.track==='exam'?2:3;
  return <Page back={back} title="Choose your exams" subtitle={p.track==='exam'?'Choose every exam you’re preparing for.':'Add the exams you plan to sit, if any.'} footer={<Button label="Continue to subjects" icon="arrow" disabled={p.track==='exam'&&!boards.length} onPress={()=>go('onboard-subjects',{...p,boards})}/>}>
    <View style={styles.stack}><Intro step={step} total={p.track==='exam'?4:5} description={p.track==='exam'?'You can add WAEC or NECO alongside JAMB.':'Leaving all options unchecked keeps class lessons only.'}/>
      {options.map(b=><Choice key={b} title={b==='BECE'?'BECE / Junior WAEC':b} subtitle={textFor[b]} icon={boardIcons[b]} selected={boards.includes(b)} onPress={()=>setBoards(prev=>prev.includes(b)?prev.filter(x=>x!==b):[...prev,b])}/>)}
      {!!boards.length&&<Glass style={styles.notice}><Label>SELECTED EXAMS</Label><Body size={13}>{boards.join(' · ')}</Body></Glass>}
    </View>
  </Page>;
}
function SubjectsPick({go,back,params}:ScreenProps){
  const p=paramsOf(params,{track:'exam',boards:['JAMB']});
  const boards=p.boards||[];
  const groups=p.track==='school'?['Class',...boards]:boards.length?boards:['JAMB'];
  const [active,setActive]=useState<string>(groups[0]);
  const [chosen,setChosen]=useState<Record<string,string[]>>(p.chosen||{JAMB:['Use of English']});
  const isJamb=active==='JAMB';
  const isJunior=active==='BECE'||(active==='Class'&&(p.classLevel||'').startsWith('JSS'));
  const selected=chosen[active]||(isJamb?['Use of English']:[]);
  const options=isJamb?['Use of English',...senior]:isJunior?junior:['English Language',...senior];
  const allReady=groups.every(g=>g==='JAMB'?(chosen[g]||[]).length===4:(chosen[g]||[]).length>0);
  const step=p.track==='school'&&['JSS 3','SS 3'].includes(p.classLevel||'')?4:3;
  return <Page back={back} title="Pick your subjects" subtitle="Only your chosen subjects appear in your study plan." footer={<Button label={allReady?'Review setup':'Choose subjects to continue'} icon="arrow" disabled={!allReady} onPress={()=>go('onboard-finish',{...p,boards,chosen})}/>}>
    <View style={styles.stack}><Intro step={step} total={step+1} description="Tap each tab to choose its subjects."/>
    {groups.length>1&&<View style={styles.tabs}>{groups.map(g=><Pressable key={g} accessibilityRole="button" accessibilityState={{selected:g===active}} onPress={()=>setActive(g)} style={[styles.chip,g===active&&styles.selected]}><Label>{g}</Label></Pressable>)}</View>}
    <Glass tone="blue" style={styles.notice}><View style={styles.stepRow}><Label>{active.toUpperCase()} SUBJECTS</Label><Pill tone="blue" label={isJamb?`${selected.length}/4 chosen`:`${selected.length} chosen`}/></View><Body size={13}>{isJamb?'Use of English is required. Choose three other subjects.':'Select the subjects you want to study.'}</Body></Glass>
    {options.map(s=><Choice key={s} title={s} subtitle={s==='Use of English'?'Required for JAMB':undefined} icon={subjectIcon(s)} selected={selected.includes(s)} locked={s==='Use of English'||(isJamb&&selected.length===4&&!selected.includes(s))} onPress={()=>setChosen(prev=>({...prev,[active]:selected.includes(s)?selected.filter(x=>x!==s):[...selected,s]}))}/>)}</View>
  </Page>;
}
function Finish({go,back,params}:ScreenProps){
  const p=paramsOf(params,{track:'exam',boards:['JAMB'],chosen:{JAMB:['Use of English','Mathematics','Physics','Chemistry']}});
  const n=p.track==='school'&&['JSS 3','SS 3'].includes(p.classLevel||'')?5:4;
  return <Page back={back} title="Your setup is ready" subtitle="Review it before you start studying." footer={<Button label="Open my study space" onPress={()=>go('home',{track:p.track==='school'?'school':(p.boards||[]).includes('JAMB')?'jamb':'exam',grade:p.classLevel?.replace(' ',''),exams:p.boards||[],subjects:[...new Set(Object.values(p.chosen||{}).flat())],subjectGroups:p.chosen||{}})} icon="arrow"/>}>
    <View style={styles.stack}>
      <Intro step={n} total={n} description="Your profile is only stored for this preview session."/>
      <Glass tone="blue" style={styles.notice}>
        <View style={styles.row}><View style={styles.avatar}><Icon name="check" color={C.blue} size={23}/></View><View style={styles.flex}><Heading size="md">{p.track==='exam'?'Exam preparation':`${p.classLevel||'SS 3'} school lessons`}</Heading><Body size={13}>{p.track==='exam'?'Class lessons stay hidden.':'Your class lessons remain available.'}</Body></View></View>
      </Glass>
      {Object.entries(p.chosen||{}).map(([group,subjects])=><Glass key={group} style={styles.notice}><Label>{group.toUpperCase()}</Label><View style={styles.summarySubjects}>{subjects.length?subjects.map(subject=><View key={subject} style={styles.summarySubject}><Icon name={subjectIcon(subject)} size={16}/><Body size={12} color={C.ink}>{subject}</Body></View>):<Body>No subjects selected</Body>}</View></Glass>)}
      <Button label="Change subjects" variant="secondary" onPress={()=>go('onboard-subjects',p)}/>
    </View>
  </Page>;
}
export const authScreens:ScreenSpec[]=[
  {id:'welcome',title:'Welcome',component:Welcome},
  {id:'login',title:'Sign in',component:Login},
  {id:'signup',title:'Create an account',component:SignUp},
  {id:'forgot',title:'Reset password',component:Forgot},
  {id:'verify',title:'Email verification',component:Verify},
  {id:'onboard-track',title:'Learning track',component:TrackPick},
  {id:'onboard-class',title:'Class selection',component:ClassPick},
  {id:'onboard-exams',title:'Exam selection',component:ExamPick},
  {id:'onboard-subjects',title:'Subject selection',component:SubjectsPick},
  {id:'onboard-finish',title:'Review setup',component:Finish},
];
