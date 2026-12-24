import React, {useState} from 'react';
import {Platform, Pressable, StyleSheet, View, Text, Image, ImageSourcePropType, StyleProp, ViewStyle} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import {Body, Button, C, Field, Glass, Heading, Icon, Label, Page, Pill, Progress, subjectIcon, ScreenProps, ScreenSpec} from '../ui';

type Track = 'school' | 'exam';
type Board = 'JAMB' | 'WAEC' | 'NECO' | 'BECE';
import {apiRequest,backendConfigured,getBackend,getUserDocument,oauthEnabled,signInWithProvider,useBackend} from '../backend/client';
import {canonicalSubject,groups,subjectsForGroup,validateAndBuildSetup,validEmail,passwordOkay,requiresLearningSetup,type Setup,type Department} from '../backend/auth-setup';
const classes = ['JSS 1','JSS 2','JSS 3','SS 1','SS 2','SS 3'];
const links = ['JAMB','WAEC','NECO'] as const;
const senior = ['Mathematics','Physics','Chemistry','Biology','Economics','Government','Literature','Commerce','Geography','CRS'];
// Current 25 subject labels listed on JAMB IBASS e-syllabus (all three pages),
// checked 23 Dec 2026: https://ibass.jamb.gov.ng/e-syllabus
// This is a catalogue snapshot, not a claim about a complete 2027 exam edition
// or individual programme subject-combination eligibility.
const jamb = ['Use of English','Agriculture science','Arabic','Art','Biology','Chemistry','Christian religious studies','Commerce','Computer studies','Economics','French','Geography','Government','Hausa','History','Home-Economics','Igbo','Islamic-Studies','Literature-In-English','Mathematics','Music','Physics','Physical and Health Education','Principles of Accounts','Yoruba'];

const junior = ['English Language','Mathematics','Basic Science','Basic Technology','Social Studies','Civic Education','Business Studies','Computer Studies'];
const boardIcons:Record<Board,string>={JAMB:'target', WAEC:'document', NECO:'shield', BECE:'school'};
// Official board marks used as reference identifiers in the design preview; no endorsement.
const boardMarks:Partial<Record<Board,ImageSourcePropType>>={JAMB:require('../../assets/exam-boards/jamb.png'),WAEC:require('../../assets/exam-boards/waec.png'),NECO:require('../../assets/exam-boards/neco.png')};
const textFor:Record<Board,string> = {JAMB:'UTME preparation',WAEC:'WASSCE preparation',NECO:'Senior school certificate',BECE:'Junior school certificate'};
const paramsOf = (p:ScreenProps['params'], defaults:Partial<Setup> = {}):Setup => ({track:'school', ...defaults, ...(p || {})});
// Keep preview choices scoped to the chosen track/board. Start JAMB with required English.
const groupNames=groups;
const groupOptions=subjectsForGroup;
const cleanChoices=(p:Setup, gs=groupNames(p)):Record<string,string[]>=>Object.fromEntries(gs.map(g=>{
  const available=groupOptions(p,g);
  const valid=[...new Set(p.chosen?.[g]||[])].filter(s=>available.includes(s)&&canonicalSubject(s));
  return [g,g==='JAMB'?['Use of English',...valid.filter(s=>s!=='Use of English').slice(0,3)]:valid];
}));
// Signup's password is kept only in process memory, never in navigation,
// storage, logs, profile metadata, or a URL.
let pendingSignup:{name:string;email:string;password:string}|null=null;
let signupTimer:ReturnType<typeof setTimeout>|undefined;
function clearSignup(){if(signupTimer)clearTimeout(signupTimer);signupTimer=undefined;pendingSignup=null;}
function setSignup(draft:NonNullable<typeof pendingSignup>){clearSignup();pendingSignup=draft;signupTimer=setTimeout(clearSignup,10*60_000);}
let reviewedSignup:{email:string;setup:Setup}|null=null;
function message(e:unknown){return e instanceof Error?e.message:'Could not complete your request.';}
async function routeAfterSignIn(go:ScreenProps['go']){
  const sb=getBackend();const {data,error}=await sb.auth.getUser();if(error||!data.user)throw new Error('Could not confirm your account.');
  if(!(data.user.email_confirmed_at||data.user.confirmed_at)){await sb.auth.signOut({scope:'local'});throw new Error('Verify your email address first.');}
  const profile=await getUserDocument();
  if(!profile)throw new Error('Your profile is unavailable. Try again or contact support.');
  if(profile.role==='admin'){clearSignup();reviewedSignup=null;go('admin-home');return;}
  if(requiresLearningSetup(profile)){
    if(reviewedSignup&&reviewedSignup.email===data.user.email?.toLowerCase()){go('onboard-finish',reviewedSignup.setup);return;}
    go('onboard-track');
  }else{reviewedSignup=null;go('home');}
  clearSignup();
}

const styles=StyleSheet.create({
  stack:{gap:14}, small:{gap:8}, row:{flexDirection:'row',alignItems:'center',gap:10}, flex:{flex:1,minWidth:0},
  surface:{padding:14,borderRadius:18,borderColor:'#F6FAFF',borderWidth:1,backgroundColor:'#F7FAFFE8',gap:8},
  welcomeFrame:{paddingVertical:5,paddingHorizontal:4,alignItems:'center',backgroundColor:'#EAF2FFB5',borderRadius:27},
  accentSurface:{backgroundColor:'#F2F6FF',borderColor:'#CBDBFD'},
  form:{gap:13,paddingVertical:2},
  notice:{padding:13,gap:5},
  infoRow:{flexDirection:'row',gap:10,alignItems:'flex-start',paddingVertical:7},
  step:{gap:7,paddingBottom:7},
  stepRow:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8},
  option:{minHeight:57,flexDirection:'row',alignItems:'center',gap:11,paddingHorizontal:12,paddingVertical:9,borderRadius:15,backgroundColor:'#FFFFFF',borderColor:'#DAE2EF',borderWidth:1},
  selected:{backgroundColor:'#EDF3FF',borderColor:'#7196F9'},
  unavailable:{backgroundColor:'#F7F9FC',borderColor:'#E2E7F0'},
  symbol:{width:36,height:36,borderRadius:11,alignItems:'center',justifyContent:'center',backgroundColor:'#EDF2FA'},
  box:{width:22,height:22,borderRadius:7,borderColor:'#B6C3D8',borderWidth:1.3,alignItems:'center',justifyContent:'center'},
  checked:{backgroundColor:'#2455E6',borderColor:'#2455E6'},
  pair:{flexDirection:'row',flexWrap:'wrap',gap:8},
  tile:{minWidth:83,flexBasis:'29%',flexGrow:1,padding:10,minHeight:60,alignItems:'center',justifyContent:'center',borderRadius:15,borderWidth:1,borderColor:'#DAE2EF',backgroundColor:'#FFFFFF',gap:5},
  classSelected:{backgroundColor:'#FFFFFF',borderColor:'#14775D',borderWidth:2},
  tabs:{flexDirection:'row',flexWrap:'wrap',gap:7},
  chip:{minHeight:44,borderRadius:999,borderColor:'#D9E2F2',backgroundColor:'#FFFFFF',borderWidth:1,paddingHorizontal:15,alignItems:'center',justifyContent:'center'},
  avatar:{width:44,height:44,alignItems:'center',justifyContent:'center',backgroundColor:'#E8F0FF',borderRadius:14},
  summarySubject:{flexDirection:'row',alignItems:'center',gap:6,minHeight:34,paddingHorizontal:9,paddingVertical:6,borderRadius:12,backgroundColor:'#EFF4FD'},
  summarySubjects:{flexDirection:'row',flexWrap:'wrap',gap:7},
});
function Surface({children,style,tone}:{children:React.ReactNode;style?:StyleProp<ViewStyle>;tone?:'light'|'blue'}){
  return <Glass enhanced tone={tone||'light'} style={[styles.surface,tone==='blue'&&styles.accentSurface,style]}>{children}</Glass>
}
function Intro({step,total=4,description}:{step:number;total?:number;description:string}){
  return <View style={styles.step}><View style={styles.stepRow}><Label>LEARNING SETUP</Label><Pill label={`Step ${step} / ${total}`} tone="blue"/></View><Progress value={step/total}/><Body size={13}>{description}</Body></View>;
}
function Choice({title,subtitle,icon,mark,selected,onPress,locked=false}:{title:string;subtitle?:string;icon?:string;mark?:ImageSourcePropType;selected:boolean;onPress?:()=>void;locked?:boolean}){
  return <Pressable accessibilityRole="checkbox" accessibilityLabel={title} accessibilityState={{checked:selected,disabled:locked}} aria-checked={selected} aria-disabled={locked} disabled={locked} onPress={onPress} style={[styles.option,selected&&styles.selected,locked&&!selected&&styles.unavailable]}>
    {mark?<View style={{width:42,height:42,borderRadius:10,backgroundColor:C.white,alignItems:"center",justifyContent:"center",padding:3}}><Image source={mark} resizeMode="contain" style={{width:36,height:36}} accessibilityElementsHidden/></View>:!!icon&&<View style={styles.symbol}><Icon name={icon} size={18} color={C.blue}/></View>}
    <View style={styles.flex}><Heading size="sm">{title}</Heading>{!!subtitle&&<Body size={12}>{subtitle}</Body>}</View>
    <View style={[styles.box,selected&&styles.checked]}>{selected?<Icon name={locked?'lock':'check'} size={13} color={C.white}/>:locked?<Icon name="lock" size={13} color={C.muted}/>:null}</View>
  </Pressable>;
}
function Demo({children}:{children:React.ReactNode}){
  return <View style={styles.infoRow}><Icon name="shield" color={C.muted} size={17}/><View style={{flex:1,gap:3}}><Label>DESIGN PREVIEW</Label><Body size={12}>{children}</Body></View></View>;
}
// Original, decorative study-flight artwork built from vector icons and native views.
function WelcomeArtwork(){
  const trail=[[75,48],[83,38],[94,30],[107,25],[122,23],[137,25],[150,30],[162,38]];
  return <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden style={{height:170,alignItems:'center',justifyContent:'center'}}>
    <View style={{width:282,height:170,position:'relative'}}>
      <View style={{position:'absolute',left:69,top:4,width:146,height:146,borderRadius:73,backgroundColor:'#E8F0FF'}}/>
      <View style={{position:'absolute',left:49,top:1,width:182,height:164,borderRadius:91,borderWidth:1,borderColor:'#D8E4F9',transform:[{rotate:'-16deg'}]}}/>
      <View style={{position:'absolute',left:12,top:47,width:44,height:15,borderRadius:10,backgroundColor:'#EAF1FC'}}/>
      <View style={{position:'absolute',left:27,top:39,width:26,height:17,borderRadius:12,backgroundColor:'#EAF1FC'}}/>
      <View style={{position:'absolute',right:10,top:111,width:46,height:14,borderRadius:10,backgroundColor:'#EAF1FC'}}/>
      <View style={{position:'absolute',right:23,top:102,width:23,height:15,borderRadius:10,backgroundColor:'#EAF1FC'}}/>
      {trail.map(([x,y],i)=><View key={i} style={{position:'absolute',left:x,top:y,width:5,height:5,borderRadius:3,backgroundColor:'#7999DE'}}/>)}
      <View style={{position:'absolute',left:38,top:101,width:100,height:61,borderRadius:11,backgroundColor:'#2447AD',transform:[{rotate:'-10deg'}]}}/>
      <View style={{position:'absolute',left:137,top:101,width:100,height:61,borderRadius:11,backgroundColor:'#2447AD',transform:[{rotate:'10deg'}]}}/>
      {[0,1].map(i=><View key={i} style={{position:'absolute',left:i?137:39,top:94,width:98,height:60,borderRadius:9,borderColor:'#CAD8EF',borderWidth:1,backgroundColor:'#FFFFFF',paddingHorizontal:14,paddingVertical:12,gap:7,transform:[{rotate:i?'10deg':'-10deg'}]}}>
        <View style={{height:5,width:i?'88%':'80%',borderRadius:3,backgroundColor:i?'#DCE8FF':'#A6BDF2'}}/>
        <View style={{height:5,width:'94%',borderRadius:3,backgroundColor:'#DCE8FF'}}/>
        <View style={{height:5,width:'68%',borderRadius:3,backgroundColor:'#DCE8FF'}}/>
      </View>)}
      <View style={{position:'absolute',left:136,top:114,width:4,height:36,borderRadius:2,backgroundColor:'#F1C36B'}}/>
      <View style={{position:'absolute',left:165,top:15,transform:[{rotate:'30deg'}]}}><Ionicons name="airplane" size={67} color={C.blue} accessibilityElementsHidden/></View>
      <View style={{position:'absolute',left:237,top:8}}><Ionicons name="star" size={25} color="#F2A33A" accessibilityElementsHidden/></View>
      <View style={{position:'absolute',left:248,top:45}}><Ionicons name="sparkles" size={16} color="#8EAAEC" accessibilityElementsHidden/></View>
      <View style={{position:'absolute',left:21,top:82}}><Ionicons name="sparkles" size={20} color="#F2A33A" accessibilityElementsHidden/></View>
    </View>
  </View>
}
function Welcome({go}:ScreenProps){
  return <Page>
    <View style={{gap:16,paddingTop:7}}>
      <Glass enhanced luminous tone="blue" style={styles.welcomeFrame}><WelcomeArtwork/></Glass>
      <View style={{gap:7,alignItems:'flex-start'}}>
        <Label color={C.blueDeep}>WELCOME TO AEROLEARN</Label>
        <Heading size="xl">Ready for take-off?</Heading>
        <Body>Big dreams begin with small steps. Let’s tackle your school lessons and exams together, one topic at a time.</Body>
      </View>
      <View style={{gap:10,paddingTop:3}}>
        <Button label="Create an account" icon="arrow" onPress={()=>go('signup')}/>
        <Button label="Sign in" variant="secondary" onPress={()=>go('login')}/>
      </View>
      <Body size={12}>Study at your pace. One subject at a time.</Body>
    </View>
  </Page>;
}
function SocialButton({provider,onPress,disabled=false}:{provider:'Google'|'Apple';onPress:()=>void;disabled?:boolean}){
  const apple=provider==='Apple';
  return <Pressable accessibilityRole="button" accessibilityLabel={'Continue with '+provider} accessibilityState={{disabled}} disabled={disabled} onPress={onPress} style={({pressed})=>[{minHeight:46,borderRadius:15,borderWidth:1,borderColor:apple?'#151820':'#CCD8EB',backgroundColor:apple?'#151820':'#FFFFFF',paddingHorizontal:12,paddingVertical:9,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:10,opacity:disabled?.5:pressed?.8:1}]}>
    <Ionicons name={apple?'logo-apple':'logo-google'} color={apple?'#FFFFFF':'#4285F4'} size={21} accessibilityElementsHidden/>
    <Text style={{fontSize:14,fontWeight:'700',color:apple?'#FFFFFF':C.ink}}>Continue with {provider}</Text>
  </Pressable>;
}
function Login({go,back,platform,params}:ScreenProps){
  const [email,setEmail]=useState(typeof params?.email==='string'?params.email:''), [password,setPassword]=useState('');
  const [error,setError]=useState(''),[busy,setBusy]=useState(false);
  const doLogin=async()=>{if(busy)return;setError('');if(!validEmail(email.trim())||!password){setError('Enter your email and password.');return;}setBusy(true);try{
    clearSignup();
    const {error}=await getBackend().auth.signInWithPassword({email:email.trim().toLowerCase(),password});
    if(error){if(error.code==='email_not_confirmed')throw new Error('Check your inbox and confirm your email first.');if(error.code==='invalid_credentials')throw new Error('Wrong email or password.');throw error;}
    setPassword('');await routeAfterSignIn(go);
  }catch(e){setError(message(e));}finally{setBusy(false);}};
  const provider=async(p:'google'|'apple')=>{if(busy)return;setError('');setBusy(true);try{clearSignup();if(await signInWithProvider(p))await routeAfterSignIn(go);}catch(e){setError(message(e));}finally{setBusy(false);}};
  const socialNative=Platform.OS!=='web';
  return <Page back={back} eyebrow="AEROLEARN ACCOUNT" title="Sign in" subtitle="Access your saved subjects and progress.">
    <View style={{gap:10}}>
      <View style={styles.form}>
        <Field label="Email address" placeholder="ada@example.com" value={email} onChangeText={setEmail} keyboardType="email-address"/>
        <Field label="Password" placeholder="Enter your password" value={password} onChangeText={setPassword} secureTextEntry/>
        <Button label={busy?'Signing in…':'Sign in'} icon="arrow" disabled={busy||!backendConfigured} onPress={doLogin}/>
        <Pressable accessibilityRole="button" accessibilityLabel="Forgot password?" onPress={()=>go('forgot',{email})} style={{minHeight:44,justifyContent:'center',alignItems:'center'}}><Body color={C.blueDeep} size={13}>Forgot password?</Body></Pressable>
      </View>
      {!!error&&<Body color={C.red}>{error}</Body>}
      {!backendConfigured&&<Body color={C.red} size={12}>Backend connection not configured for this build.</Body>}
      <View style={{flexDirection:'row',alignItems:'center',gap:10}}><View style={{height:1,flex:1,backgroundColor:C.line}}/><Label>OR CONTINUE WITH</Label><View style={{height:1,flex:1,backgroundColor:C.line}}/></View>
      <SocialButton provider="Google" disabled={busy||!socialNative||!oauthEnabled('google')} onPress={()=>provider('google')}/>
      {(!socialNative||!oauthEnabled('google'))&&<Body size={12}>Google sign-in needs the native app and configured OAuth callback.</Body>}

      <Button label="New to AeroLearn? Create an account" variant="ghost" onPress={()=>go('signup')}/>
    </View>
  </Page>;
}
function SignUp({go,back}:ScreenProps){
  const [name,setName]=useState(''), [email,setEmail]=useState(''), [password,setPassword]=useState(''),[error,setError]=useState('');
  const start=()=>{if(!name.trim()||!validEmail(email.trim())||!passwordOkay(password)){setError('Enter your name, a valid email, and a password with at least 6 characters, uppercase and lowercase letters, a number and a special character.');return;}
  setSignup({name:name.trim().slice(0,100),email:email.trim().toLowerCase(),password});reviewedSignup=null;setPassword('');go('onboard-track');};
  return <Page back={()=>{clearSignup();back();}} eyebrow="AEROLEARN ACCOUNT" title="Create an account" subtitle="Start with your email, then choose your subjects before verification." footer={<Button label="Continue to study setup" disabled={!backendConfigured} icon="arrow" onPress={start}/>}>
    <View style={styles.stack}>
      <View style={styles.form}><Field label="First name" placeholder="Ada" value={name} onChangeText={setName}/><Field label="Email address" placeholder="ada@example.com" value={email} onChangeText={setEmail} keyboardType="email-address"/><Field label="Password" placeholder="Use uppercase, lowercase, number and symbol" value={password} onChangeText={setPassword} secureTextEntry/></View>
      {!!error&&<Body color={C.red}>{error}</Body>}
      <Button label="Already registered? Sign in" variant="ghost" onPress={()=>{clearSignup();go('login');}}/>
    </View>
  </Page>;
}
function Forgot({go,back,params}:ScreenProps){
  const [email,setEmail]=useState(typeof params?.email==='string'?params.email:''), [sent,setSent]=useState(false),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const reset=async()=>{if(busy)return;setError('');if(!validEmail(email.trim())){setError('Enter a valid email address.');return;}setBusy(true);try{await apiRequest('/api/auth/reset-password',{public:true,method:'POST',body:{email:email.trim().toLowerCase()}});setSent(true);}catch(e){setError(message(e));}finally{setBusy(false);}};
  return <Page back={back} eyebrow="ACCOUNT RECOVERY" title={sent?'Reset requested':'Reset password'} subtitle={sent?'If an account exists, a private reset link will arrive by email.':'Enter the email address you use for AeroLearn.'} footer={<Button label={sent?'Back to sign in':busy?'Sending…':'Send reset link'} disabled={busy||!backendConfigured} icon={sent?'arrow':'mail'} onPress={()=>sent?go('login',{email}):reset()}/>}>
    <View style={styles.stack}>
      {sent?<Surface style={styles.notice}><View style={styles.avatar}><Icon name="mail" size={22} color={C.blue}/></View><Heading size="sm">{email}</Heading><Body size={13}>Open the official AeroLearn link in your inbox to set your password, then return to the app to sign in.</Body></Surface>:<View style={styles.form}><Field label="Email address" placeholder="ada@example.com" value={email} onChangeText={setEmail} keyboardType="email-address"/></View>}
      {!!error&&<Body color={C.red}>{error}</Body>}
    </View>
  </Page>;
}
function Verify({go,back,params}:ScreenProps){
  const email=typeof params?.email==='string'?params.email:'';
  const [notice,setNotice]=useState(params?.confirmationSent===false?'Your account was created, but the email could not be sent. Request a new link.':'');const [busy,setBusy]=useState(false);
  const resend=async()=>{if(busy||!validEmail(email))return;setBusy(true);try{const result=await apiRequest<{message?:string}>('/api/auth/verify-email',{method:'POST',public:true,body:{email}});setNotice(result.message||'If this address has an unconfirmed account, a new link is on its way.');}catch(e){setNotice(message(e));}finally{setBusy(false);}};
  return <Page back={back} eyebrow="ONE LAST STEP" title="Verify your email" subtitle="Confirm your address before accessing your study space." footer={<Button label="Back to sign in" onPress={()=>go('login',{email})} icon="arrow"/>}>
    <View style={styles.stack}>
      <Surface style={styles.notice}>
        <View style={styles.row}><View style={styles.avatar}><Icon name="mail" size={22} color={C.blue}/></View><View style={styles.flex}><Heading size="md">Check your inbox</Heading><Body size={12}>Open the verification link sent to:</Body></View></View>
        <View style={{paddingTop:5}}><Heading size="sm">{email||'Your email address'}</Heading></View>
      </Surface>
      <Button label={busy?'Sending…':'Resend email'} disabled={busy||!validEmail(email)} onPress={resend} variant="secondary"/>
      {!!notice&&<Body>{notice}</Body>}
      <Body size={12}>The secure AeroLearn verification page opens in your browser. After confirmation, return here and sign in. Verification cannot be skipped.</Body>
    </View>
  </Page>;
}
function TrackPick({go,back,params}:ScreenProps){
  const [track,setTrack]=useState<Track>(paramsOf(params).track);
  return <Page back={()=>{clearSignup();back();}} title="What are you studying for?" subtitle="Choose your main study track." footer={<Button label="Continue" icon="arrow" onPress={()=>go(track==='school'?'onboard-class':'onboard-exams',{track})}/>}>
    <View style={styles.stack}><Intro step={1} total={track==='school'?5:4} description="This sets up the subjects and tools on your home screen."/>
    <Choice title="School lessons" subtitle="Follow your JSS or SS curriculum and add eligible exams." icon="book" selected={track==='school'} onPress={()=>setTrack('school')}/>
    <Choice title="Exam preparation only" subtitle="Prepare for JAMB, WAEC or NECO without class lessons." icon="target" selected={track==='exam'} onPress={()=>setTrack('exam')}/>
    <Surface style={styles.notice}><Label>YOUR HOME SCREEN</Label><Body size={13}>{track==='exam'?'Exam topics and practice only. No JSS or SS class work.':'Lessons, practice, and progress for your current school class.'}</Body></Surface></View>
  </Page>;
}
function ClassPick({go,back,params}:ScreenProps){
  const p=paramsOf(params);
  const [classLevel,setClass]=useState(p.classLevel||'SS 3');
  const [department,setDepartment]=useState<Department|undefined>(p.department);
  const available=classLevel==='SS 3'||classLevel==='JSS 3';
  return <Page back={back} title="Choose your class" subtitle="We’ll use the Nigerian curriculum for this level." footer={<Button label="Continue" icon="arrow" disabled={classLevel.startsWith('SS')&&!department} onPress={()=>go(available?'onboard-exams':'onboard-subjects',{track:'school',classLevel,department:classLevel.startsWith('SS')?department:undefined,boards:[]})}/>}>
    <View style={styles.stack}><Intro step={2} total={available?5:4} description="You can change your class later in settings."/>
      <Label>JUNIOR SECONDARY</Label><View style={styles.pair}>{classes.slice(0,3).map(c=><Pressable key={c} accessibilityRole="button" accessibilityLabel={c} accessibilityState={{selected:c===classLevel}} aria-pressed={c===classLevel} style={[styles.tile,c===classLevel&&styles.classSelected]} onPress={()=>setClass(c)}><Heading size="sm" color={C.ink}>{c}</Heading></Pressable>)}</View>
      <Label>SENIOR SECONDARY</Label><View style={styles.pair}>{classes.slice(3).map(c=><Pressable key={c} accessibilityRole="button" accessibilityLabel={c} accessibilityState={{selected:c===classLevel}} aria-pressed={c===classLevel} style={[styles.tile,c===classLevel&&styles.classSelected]} onPress={()=>setClass(c)}><Heading size="sm" color={C.ink}>{c}</Heading></Pressable>)}</View>
      {classLevel.startsWith('SS')&&<><Label>YOUR DEPARTMENT</Label><View style={styles.pair}>{(['Science','Art','Commercial'] as const).map(d=><Pressable key={d} accessibilityRole="button" accessibilityLabel={d} accessibilityState={{selected:department===d}} aria-pressed={department===d} style={[styles.tile,department===d&&styles.classSelected]} onPress={()=>setDepartment(d)}><Heading size="sm">{d}</Heading></Pressable>)}</View></>}
      <Surface style={styles.notice}><Label>WHAT YOU’LL SEE</Label><Body size={13}>{available?'Class lessons, plus an option to add exams available to this class.':'Class lessons and practice. No timed mock exams at this level.'}</Body></Surface>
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
      {options.map(b=><Choice key={b} title={b==='BECE'?'BECE / Junior WAEC':b} subtitle={textFor[b]} icon={boardIcons[b]} mark={boardMarks[b]} selected={boards.includes(b)} onPress={()=>setBoards(prev=>prev.includes(b)?prev.filter(x=>x!==b):[...prev,b])}/>)}
      {!!boards.length&&<Surface style={styles.notice}><Label>SELECTED EXAMS</Label><Body size={13}>{boards.join(' · ')}</Body></Surface>}
      <Body size={11}>Board marks identify the exams only. AeroLearn is independent.</Body>
    </View>
  </Page>;
}
function SubjectsPick({go,back,params}:ScreenProps){
  const p=paramsOf(params,{track:'exam',boards:['JAMB']});
  const boards=p.boards||[];
  const groups=groupNames({...p,boards});
  const [active,setActive]=useState<string>(groups[0]||'JAMB');
  const [jambQuery,setJambQuery]=useState('');
  const [chosen,setChosen]=useState<Record<string,string[]>>(()=>cleanChoices(p,groups));
  const isJamb=active==='JAMB';
  const selected=chosen[active]||(isJamb?['Use of English']:[]);
  const allOptions=groupOptions(p,active);
  const normalizeSubject=(label:string)=>label.toLowerCase().replace(/[-\s]+/g,' ').trim();
  const options=isJamb&&jambQuery.trim()?allOptions.filter(subject=>selected.includes(subject)||normalizeSubject(subject).includes(normalizeSubject(jambQuery))):allOptions;
  const allReady=groups.length>0&&groups.every(g=>g==='JAMB'?(chosen[g]||[]).length===4:(chosen[g]||[]).length>0);
  let setupError='';if(allReady){try{validateAndBuildSetup({...p,boards,chosen});}catch(e){setupError=message(e);}}
  const step=p.track==='school'&&['JSS 3','SS 3'].includes(p.classLevel||'')?4:3;
  return <Page back={back} title="Pick your subjects" subtitle="Only your chosen subjects appear in your study plan." footer={<Button label={allReady?'Review setup':'Choose subjects to continue'} icon="arrow" disabled={!allReady||!!setupError} onPress={()=>go('onboard-finish',{...p,boards,chosen})}/>}>
    <View style={styles.stack}><Intro step={step} total={step+1} description={groups.length>1?'Tap each tab to choose its subjects.':'Select the subjects below.'}/>
    {groups.length>1&&<View style={styles.tabs}>{groups.map(g=><Pressable key={g} accessibilityRole="button" accessibilityState={{selected:g===active}} aria-pressed={g===active} onPress={()=>setActive(g)} style={[styles.chip,g===active&&styles.selected]}><Label>{g}</Label></Pressable>)}</View>}
    <Surface tone="blue" style={styles.notice}><View style={styles.stepRow}><Label>{active.toUpperCase()} SUBJECTS</Label><Pill tone="blue" label={isJamb?`${selected.length}/4 chosen`:`${selected.length} chosen`}/></View><Body size={13}>{isJamb?'Use of English is required. Choose three other subjects from the current IBASS list. Programme requirements are separate.':'Select the subjects you want to study.'}</Body></Surface>
    {isJamb&&<Field label="Find a JAMB subject" placeholder="Search all 25 official subjects" value={jambQuery} onChangeText={setJambQuery}/>}
    {isJamb&&jambQuery.trim()&&!allOptions.some(subject=>normalizeSubject(subject).includes(normalizeSubject(jambQuery)))&&<Body size={13}>No matching subject. Your chosen subjects are still shown.</Body>}
    {!!setupError&&<Body color={C.red}>{setupError}</Body>}
    {options.map(s=><Choice key={s} title={s} subtitle={s==='Use of English'?'Required for JAMB':!canonicalSubject(s)?'Not supported in the current question and lesson catalogue':undefined} icon={subjectIcon(s)} selected={selected.includes(s)} locked={!canonicalSubject(s)||(isJamb&&(s==='Use of English'||(selected.length>=4&&!selected.includes(s))))} onPress={()=>setChosen(prev=>{
      const current=prev[active]||(isJamb?['Use of English']:[]);
      if(!canonicalSubject(s)||!allOptions.includes(s)||(isJamb&&(s==='Use of English'||(!current.includes(s)&&current.length>=4))))return prev;
      return {...prev,[active]:current.includes(s)?current.filter(x=>x!==s):[...current,s]};
    })}/>)}</View>
  </Page>;
}
function Finish({go,back,params}:ScreenProps){
  const p=paramsOf(params,{track:'exam'});
  const chosen=cleanChoices(p);
  const backend=useBackend();
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[studyEmailsEnabled,setStudyEmailsEnabled]=useState(false);
  const n=p.track==='school'&&['JSS 3','SS 3'].includes(p.classLevel||'')?5:4;
  const complete=async()=>{if(busy)return;setBusy(true);setError('');try{
     const reviewSetup={...p,chosen,studyEmailsEnabled};const setup=validateAndBuildSetup(reviewSetup);
     if(pendingSignup&&!backend.session){
       const signup=pendingSignup;const response=await apiRequest<{confirmationSent:boolean}>('/api/auth/signup',{method:'POST',public:true,body:{email:signup.email,password:signup.password,fullName:signup.name,setup}});
       reviewedSignup={email:signup.email,setup:reviewSetup};clearSignup();
       go('verify',{email:signup.email,confirmationSent:response.confirmationSent});return;
     }
     if(!backend.session)throw new Error('Your setup session expired. Sign in or create an account again.');
     const sb=getBackend();const {data:auth,error:authError}=await sb.auth.getUser();
     const uid=auth.user?.id;if(authError||!uid||!(auth.user?.email_confirmed_at||auth.user?.confirmed_at))throw new Error('Verify your email and sign in before saving setup.');
     const {data:row,error:readError}=await sb.from('users').select('data,version').eq('id',uid).maybeSingle();
     if(readError||!row||!row.data||typeof row.data!=='object')throw new Error('Could not load your profile.');
     if(row.data.role==='admin')throw new Error('This is a student onboarding screen.');
     // CAS version check prevents a concurrent write from replacing other profile fields.
     // Keep server-managed role, plan, XP, and every unrelated field intact.
     const patch={...setup,schoolName:row.data.schoolName||null,classLevel:setup.classLevel||null,department:setup.department||null,examType:setup.examType||null,onboardingCompleted:true,updatedAt:{__ts:{s:Math.floor(Date.now()/1000),n:0}}};
     const {data:updated,error:updateError}=await sb.from('users').update({data:{...row.data,...patch},version:row.version+1}).eq('id',uid).eq('version',row.version).select('id').maybeSingle();
     if(updateError||!updated)throw new Error('Your profile changed before setup was saved. Try again.');
     await backend.refreshProfile();reviewedSignup=null;clearSignup();go('home');
  }catch(e){setError(message(e));}finally{setBusy(false);}};
  return <Page back={back} title="Your setup is ready" subtitle="Review it before you start studying." footer={<Button label={busy?'Saving…':pendingSignup&&!backend.session?'Create account and verify email':'Open my study space'} disabled={busy||!backend.configured} onPress={complete} icon="arrow"/>}>
    <View style={styles.stack}>
      <Intro step={n} total={n} description="Your subjects will be saved to your AeroLearn account."/>
      <Surface tone="blue" style={styles.notice}>
        <View style={styles.row}><View style={styles.avatar}><Icon name="check" color={C.blue} size={23}/></View><View style={styles.flex}><Heading size="md">{p.track==='exam'?'Exam preparation':`${p.classLevel||'School'} lessons`}</Heading><Body size={13}>{p.track==='exam'?'Class lessons stay hidden.':p.department||'Your class lessons remain available.'}</Body></View></View>
      </Surface>
      {Object.entries(chosen).map(([group,subjects])=><Surface key={group} style={styles.notice}><Label>{group.toUpperCase()}</Label><View style={styles.summarySubjects}>{subjects.length?subjects.map(subject=><View key={subject} style={styles.summarySubject}><Icon name={subjectIcon(subject)} size={16}/><Body size={12} color={C.ink}>{subject}</Body></View>):<Body>No subjects selected</Body>}</View></Surface>)}
      <Choice title="Study email updates" subtitle="Optional reminders from AeroLearn" selected={studyEmailsEnabled} onPress={()=>setStudyEmailsEnabled(v=>!v)}/>
      {!!error&&<Body color={C.red}>{error}</Body>}
      <Button label="Change subjects" variant="secondary" onPress={()=>go('onboard-subjects',p)}/>
    </View>
  </Page>;
}
export const connectedAuthScreens:ScreenSpec[]=[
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
