import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {View,Text,Pressable,Image,StyleSheet,Platform,StatusBar,AccessibilityInfo,ActivityIndicator,Animated,Easing,LayoutChangeEvent} from 'react-native';
import {SafeAreaProvider,SafeAreaView} from 'react-native-safe-area-context';
import {LinearGradient} from 'expo-linear-gradient';
import {BackendProvider,getBackend,useBackend} from './src/backend/client';
import {requiresLearningSetup} from './src/backend/auth-setup';
import {connectedAuthScreens} from './src/screens/connected-auth';
import {connectedLearnScreens} from './src/screens/connected-learn';
import {connectedExamScreens} from './src/screens/connected-exams';
import {connectedStudyScreens} from './src/screens/connected-study';
import {connectedAccountScreens} from './src/screens/connected-account';
import {connectedAdminScreens} from './src/screens/connected-admin';
import {C,Icon,LiquidDock,Body,Heading,Button,Page,GlassPreferences,ConceptChrome,FloatingNav,GlassControl,ScreenProps,MotionPreferences} from './src/ui';

const screens=new Map([...connectedAuthScreens,...connectedLearnScreens,...connectedExamScreens,...connectedStudyScreens,...connectedAccountScreens,...connectedAdminScreens].map(s=>[s.id,s]));
const authIds=new Set(['welcome','login','signup','forgot','verify','onboard-track','onboard-class','onboard-exams','onboard-subjects','onboard-finish']);
const safePublic=new Set(['welcome','login','signup','forgot','verify','onboard-track','onboard-class','onboard-exams','onboard-subjects','onboard-finish']);
type Route={id:string;params?:Record<string,any>};
function safeProfile(profile:Record<string,any>|null){
 const p=profile||{};
 const grade=typeof p.classLevel==='string'?p.classLevel.replace(/\s+/g,'').toUpperCase():'';
 const reported=Array.isArray(p.examBoards)?p.examBoards.filter((e:unknown)=>typeof e==='string'):(p.learningMode==='school'&&grade==='SS3'?['WAEC','NECO']:[]);
 const exams=Array.from(new Set([...reported,...(p.learningMode==='exam'&&typeof p.examType==='string'?[p.examType]:[])]));
 return {track:p.learningMode==='school'?'school':p.learningMode==='exam'?'exam':'self_learning',grade,exams,subjects:Array.isArray(p.subjects)?p.subjects:[],subjectGroups:p.subjectsByBoard||{}};
}
function Unavailable({go,back,params}:ScreenProps){return <Page title={String(params?.screenTitle||'Not available yet')} back={back}><Body>This feature is not connected to a verified AeroLearn service yet. Your account and learning data are unchanged.</Body><Button label="Back to home" onPress={()=>go('home')}/></Page>}

function ConnectedContent(){
 const {session,profile,loading,error,refreshProfile,signOut,configured}=useBackend();
 const uid=session?.user?.id||null;
 const verified=!!(session?.user?.email_confirmed_at||session?.user?.confirmed_at);
 const ready=!!uid&&!!profile&&!requiresLearningSetup(profile)&&verified;
 const [stack,setStack]=useState<Route[]>([{id:'welcome'}]);
 const [reduced,setReduced]=useState(false);
 const [reduceMotion,setReduceMotion]=useState(true);
 const [adminUid,setAdminUid]=useState<string|null>(null);
 const os=Platform.OS==='ios'?'ios':'android';
 useEffect(()=>{let live=true;AccessibilityInfo.isReduceTransparencyEnabled?.().then(v=>{if(live)setReduced(v)}).catch(()=>{});AccessibilityInfo.isReduceMotionEnabled?.().then(v=>{if(live)setReduceMotion(v)}).catch(()=>{});const sub=AccessibilityInfo.addEventListener?.('reduceMotionChanged',v=>{if(live)setReduceMotion(v)});return()=>{live=false;sub?.remove()};},[]);
 // Clear route parameters whenever account ownership changes. A signed-out
 // session can never inherit another learner's previous resource selection.
 useEffect(()=>{setStack([{id:uid?'home':'welcome'}]);setAdminUid(null)},[uid]);
 useEffect(()=>{let live=true;setAdminUid(null);
  if(ready&&uid&&profile?.role==='admin'){getBackend().rpc('is_admin').then(({data,error})=>{if(live&&!error&&data===true){setAdminUid(uid);setStack([{id:'admin-home'}]);}},()=>{});}
  return()=>{live=false};
 },[ready,uid,profile?.role]);
 const isAdmin=!!uid&&adminUid===uid;
 const p=safeProfile(profile);
 const route=stack[stack.length-1];
 const gateRoute=loading?'loading':uid&&!verified?'verify':uid&&!ready?(route.id.startsWith('onboard-')?route.id:'onboard-track'):!uid?(safePublic.has(route.id)?route.id:'welcome'):route.id.startsWith('onboard-')?route.id:authIds.has(route.id)?'home':route.id;
 const routeId=(gateRoute.startsWith('admin-')&&!isAdmin)||(!screens.has(gateRoute)&&gateRoute!=='loading')?(ready?'home':'welcome'):gateRoute;
 const screen=screens.get(routeId);
 const authorized=(id:string)=>screens.has(id)&&(id.startsWith('admin-')?isAdmin:authIds.has(id)||ready);
 const go=(id:string,params?:Record<string,any>)=>{
  if(!authorized(id)&&!(!!uid&&id==='home'))return;
  setStack(prev=>[...prev,{id,params}]);
 };
 const choose=(id:string)=>{if(authorized(id))setStack([{id}])};
 const back=()=>setStack(prev=>prev.length>1?prev.slice(0,-1):[{id:ready?'home':'welcome'}]);
 const admin=routeId.startsWith('admin-')&&isAdmin;
 const nav=ready&&!admin&&!authIds.has(routeId)&&!['mock-session','mock-ready','checkout','receipt','tutor','loading'].includes(routeId);
 // Mirrors the verified website primary navigation. Eligible mocks are
 // accessible from Home and More; Practice is never replaced by a mock tab.
 const tabs=[{id:'home',label:'Home',icon:'home'},{id:'learn',label:'Learn',icon:'book'},{id:'practice',label:'Practice',icon:'target'},{id:'progress',label:'Progress',icon:'chart'},{id:'more',label:'More',icon:'grid'}];
 const active=routeId==='home'?'home':routeId.startsWith('practice')?'practice':['learn','subjects','subject','topic','lesson','lesson-check','tutor'].includes(routeId)?'learn':['progress','weak-topics'].includes(routeId)?'progress':'more';
 const staffTabs=[{id:'admin-home',label:'Admin',icon:'grid'},{id:'admin-students',label:'Students',icon:'user'},{id:'admin-curriculum',label:'Content',icon:'book'},{id:'admin-reports',label:'Reports',icon:'chart'}];
 const staffActive=routeId.startsWith('admin-student')?'admin-students':routeId.startsWith('admin-lesson')||routeId.startsWith('admin-question')||routeId==='admin-curriculum'?'admin-curriculum':routeId==='admin-reports'?'admin-reports':'admin-home';
 const Screen=screen?.component||Unavailable;
 const displayError=!!uid&&!!error&&!ready;
 return <MotionPreferences value={reduceMotion}><GlassPreferences value={reduced}><ConceptChrome value={true}><FloatingNav value={nav||admin}><SafeAreaView style={s.phone} edges={Platform.OS==='web'?[]:['top','bottom']}>
  {!reduced&&<LinearGradient pointerEvents="none" colors={['#F7FAFF','#F0F5FF','#FBFCFE']} start={{x:0,y:0}} end={{x:1,y:1}} style={StyleSheet.absoluteFill}/>}
  <View style={s.brandbar}><Image source={require('./assets/wordmark.png')} style={s.brand} resizeMode="contain"/><View style={s.actions}>
   {isAdmin&&nav&&<Pressable accessibilityRole="button" accessibilityLabel="Open admin" onPress={()=>choose('admin-home')}><GlassControl style={s.headerIcon}><Icon name="shield" color={C.ink}/></GlassControl></Pressable>}
   {nav&&<Pressable accessibilityRole="button" accessibilityLabel="Open account and settings" onPress={()=>go('more')}><GlassControl style={s.headerIcon}><Icon name="user" color={C.ink}/></GlassControl></Pressable>}
   {admin&&<Pressable accessibilityRole="button" accessibilityLabel="Return to learning" onPress={()=>choose('home')}><GlassControl style={s.headerIcon}><Icon name="home" color={C.ink}/></GlassControl></Pressable>}
  </View></View>
  {!configured&&<View style={s.banner}><Body size={12}>Backend configuration is missing. Sign-in is unavailable.</Body></View>}
  <RouteMotion routeId={routeId} reduced={reduceMotion}>
    {loading?<View style={s.center}><ActivityIndicator color={C.blue}/><Body>Checking your account…</Body></View>:displayError?<Page title="Could not load your account"><Body>We could not confirm your profile. Nothing has been changed.</Body><Button label="Try again" onPress={()=>void refreshProfile()}/><Button label="Sign out" variant="secondary" onPress={()=>void signOut().catch(()=>{})}/></Page>:
    <Screen key={String(uid||'signed-out')+':'+routeId} go={go} back={back} params={authIds.has(routeId)?(route.id===routeId?route.params:undefined):{...(route.id===routeId?route.params:{}),...p,screenTitle:screen?.title||routeId}} platform={os}/>}
  </RouteMotion>
  {admin&&<MovingDock key="staff" tabs={staffTabs} active={staffActive} reduced={reduceMotion} solid={reduced} choose={choose}/>}
  {nav&&<MovingDock key="student" tabs={tabs} active={active} reduced={reduceMotion} solid={reduced} choose={choose}/>}
 </SafeAreaView></FloatingNav></ConceptChrome></GlassPreferences></MotionPreferences>;
}
// Native-driver transitions affect only presentation, not state or the
// timer. The initial screen is fully visible; reduced-motion uses no animation.
function RouteMotion({routeId,reduced,children}:{routeId:string;reduced:boolean;children:React.ReactNode}){
 const v=useRef(new Animated.Value(1)).current;
 const previous=useRef(routeId);
 useLayoutEffect(()=>{
  const changed=previous.current!==routeId;previous.current=routeId;
  v.stopAnimation();
  if(reduced||!changed||routeId==='mock-session'||routeId==='loading'){v.setValue(1);return}
  v.setValue(0);
  const animation=Animated.timing(v,{toValue:1,duration:190,easing:Easing.out(Easing.cubic),useNativeDriver:Platform.OS!=='web'});
  animation.start();return()=>animation.stop();
 },[routeId,reduced,v]);
 return <Animated.View testID="route-motion" style={{flex:1,minHeight:0,opacity:v.interpolate({inputRange:[0,1],outputRange:[.68,1]}),transform:[{translateY:v.interpolate({inputRange:[0,1],outputRange:[8,0]})}]}}>{children}</Animated.View>
}
type DockTab={id:string;label:string;icon:string};
function MovingDock({tabs,active,reduced,solid,choose}:{tabs:DockTab[];active:string;reduced:boolean;solid:boolean;choose:(id:string)=>void}){
 const [width,setWidth]=useState(0);
 const x=useRef(new Animated.Value(0)).current;
 const measured=useRef(false);
 const index=Math.max(0,tabs.findIndex(t=>t.id===active));const cell=width/tabs.length;
 useLayoutEffect(()=>{if(!width)return;x.stopAnimation();const to=index*cell;
  if(reduced||!measured.current){measured.current=true;x.setValue(to);return}
  const animation=Animated.spring(x,{toValue:to,stiffness:290,damping:31,mass:.72,useNativeDriver:Platform.OS!=='web'});animation.start();return()=>animation.stop()
 },[index,cell,width,reduced,x]);
 const layout=(e:LayoutChangeEvent)=>setWidth(e.nativeEvent.layout.width);
 return <LiquidDock><View style={s.dockInner} onLayout={layout}>
   {width>0&&<Animated.View testID="moving-tab-highlight" pointerEvents="none" style={[s.activeGlass,solid&&s.activeGlassSolid,{width:cell-4,transform:[{translateX:x}]}]}/>}
   {tabs.map(t=><DockItem key={t.id} {...t} active={active===t.id} onPress={()=>choose(t.id)}/>)}
 </View></LiquidDock>
}
function DockItem({label,icon,active,onPress}:{label:string;icon:string;active:boolean;onPress:()=>void}){return <Pressable accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{selected:active}} onPress={onPress} style={({pressed})=>[s.tab,pressed&&{opacity:.67}]}><Icon name={icon} size={21} color={active?C.blueDeep:C.muted}/><Text numberOfLines={1} style={{fontSize:11,fontWeight:active?'800':'600',color:active?C.blueDeep:C.muted}}>{label}</Text></Pressable>}
export default function ConnectedApp(){return <SafeAreaProvider><StatusBar barStyle="dark-content"/><BackendProvider><ConnectedContent/></BackendProvider></SafeAreaProvider>}
const s=StyleSheet.create({phone:{flex:1,minHeight:0,backgroundColor:'#F7FAFF',overflow:'hidden'},brandbar:{height:48,flexDirection:'row',alignItems:'center',justifyContent:'space-between',paddingHorizontal:18},brand:{width:128,height:35},actions:{flexDirection:'row',gap:7},headerIcon:{width:39,height:39},banner:{padding:10,backgroundColor:C.softOrange},center:{flex:1,alignItems:'center',justifyContent:'center',gap:12},tab:{minHeight:50,minWidth:46,flex:1,borderRadius:20,alignItems:'center',justifyContent:'center',gap:3,padding:3},dockInner:{flex:1,flexDirection:'row',alignItems:'center',position:'relative',minHeight:48},activeGlass:{position:'absolute',left:2,top:2,bottom:2,borderRadius:19,backgroundColor:'#FFFFFFD9',borderColor:'#FFFFFF',borderWidth:1,shadowColor:'#3D5690',shadowOffset:{width:0,height:2},shadowOpacity:.12,shadowRadius:5},activeGlassSolid:{backgroundColor:'#E8F0FF',borderColor:'#AFC6FA',shadowOpacity:0,elevation:0}});
