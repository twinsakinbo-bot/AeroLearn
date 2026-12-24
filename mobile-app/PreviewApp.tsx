import React,{useEffect,useMemo,useState} from 'react';
import {View,Text,Pressable,Image,ScrollView,StyleSheet,Platform,useWindowDimensions,StatusBar,TextInput,AccessibilityInfo} from 'react-native';
import {SafeAreaProvider,SafeAreaView} from 'react-native-safe-area-context';
import {LinearGradient} from 'expo-linear-gradient';
import {authScreens} from './src/screens/auth';
import {authV3Screens} from './src/screens/auth-v3';
import {learnScreens} from './src/screens/learn';
import {learnV3Screens} from './src/screens/learn-v3';
import {examScreens} from './src/screens/exams';
import {examV3Screens} from './src/screens/exams-v3';
import {studyScreens} from './src/screens/study';
import {studyV3Screens} from './src/screens/study-v3';
import {accountScreens} from './src/screens/account';
import {accountV3Screens} from './src/screens/account-v3';
import {adminScreens} from './src/screens/admin';
import {adminV3Screens} from './src/screens/admin-v3';
import {C,Icon,LiquidDock,Body,Label,Heading,Pill,ScreenSpec,GlassPreferences,ConceptChrome,FloatingNav,GlassControl} from './src/ui';
const groups=[{title:'01 · Account setup',items:authScreens},{title:'02 · Home & learning',items:learnScreens},{title:'03 · Practice & mock exams',items:examScreens},{title:'04 · Study & progress',items:studyScreens},{title:'05 · Account & features',items:accountScreens},{title:'06 · Admin console',items:adminScreens}];
const all=groups.flatMap(g=>g.items);const map=new Map(all.map(x=>[x.id,x]));
const v3Map=new Map([...authV3Screens,...learnV3Screens,...examV3Screens,...studyV3Screens,...accountV3Screens,...adminV3Screens].map(x=>[x.id,x]));

const authIds=new Set(authScreens.map(x=>x.id));const adminIds=new Set(adminScreens.map(x=>x.id));
const defaultProfile={track:'jamb',exams:['JAMB'],subjects:['Use of English','Mathematics','Physics','Chemistry'],subjectGroups:{JAMB:['Use of English','Mathematics','Physics','Chemistry']}};
const url=()=>Platform.OS==='web'&&typeof window!=='undefined'?new URLSearchParams(window.location.search):new URLSearchParams();
type Route={id:string;params?:Record<string,any>};
function AppContent(){
 const q=url();const initial=q.get('screen')&&map.has(q.get('screen')!)?q.get('screen')!:'welcome';
 const [stack,setStack]=useState<Route[]>([{id:initial}]);
 const trial=q.get('trial');const trialFixture=trial==='eligible'||trial==='ineligible'?trial:'unknown';const promoDate=q.get('promoDate')||undefined;
 const [profile,setProfile]=useState<Record<string,any>>(()=>q.get('profile')==='jss2'?{track:'school',grade:'JSS2',exams:[],subjects:['Mathematics','English Language','Basic Science']}:q.get('profile')==='jss3'?{track:'school',grade:'JSS3',exams:['BECE'],subjects:['Mathematics','English Language','Basic Science'],subjectGroups:{BECE:['Mathematics','English Language','Basic Science']}}:q.get('profile')==='ss3'?{track:'school',grade:'SS3',exams:['WAEC','NECO'],subjects:['Mathematics','English Language','Physics','Chemistry'],subjectGroups:{WAEC:['Mathematics','English Language','Physics','Chemistry'],NECO:['Mathematics']}}:defaultProfile);
 const [look,setLook]=useState(q.get('look')!=='v2');
 const [os,setOs]=useState<'ios'|'android'>(q.get('platform')==='android'||Platform.OS==='android'?'android':'ios');
 const [catalog,setCatalog]=useState(false);const [filter,setFilter]=useState('');const [reduced,setReduced]=useState(false);
 useEffect(()=>{AccessibilityInfo.isReduceTransparencyEnabled?.().then(setReduced).catch(()=>{});},[]);
 const {width,height}=useWindowDimensions();const desktop=Platform.OS==='web'&&width>=800&&q.get('capture')!=='1';const capture=q.get('capture')==='1';
 const route=stack[stack.length-1];const screen=map.get(route.id)||map.get('welcome')!;const concept=look;const Component=(concept?v3Map.get(route.id)?.component:undefined)||screen.component;
 const go=(id:string,params?:Record<string,any>)=>{if(!map.has(id)){console.warn('Unknown design route',id);return};if(id==='home'&&params?.track){setProfile({...defaultProfile,...params});}
   setStack(prev=>[...prev,{id,params}]);setCatalog(false);};
 const choose=(id:string)=>{setStack([{id}]);setCatalog(false);};
 const back=()=>setStack(p=>p.length>1?p.slice(0,-1):[{id:adminIds.has(route.id)?'admin-home':authIds.has(route.id)?'welcome':'home'}]);
 const grade=String(profile.grade||'').replace(/\s/g,'').toUpperCase();
 const mockEligible=profile.track!=='school'||(grade==='JSS3'&&profile.exams?.includes('BECE'))||(grade==='SS3'&&Array.isArray(profile.exams)&&profile.exams.some((e:string)=>['WAEC','NECO'].includes(e)));
 const tabs=[{id:'home',label:'Home',icon:'home'},{id:'learn',label:'Learn',icon:'book'},mockEligible?{id:'mock-home',label:'Mock',icon:'clock'}:{id:'practice',label:'Practice',icon:'target'},{id:'messages',label:'Chat',icon:'message'}];
 const active=route.id==='home'?'home':learnScreens.some(s=>s.id===route.id)?'learn':route.id.startsWith('mock-')?'mock-home':route.id.startsWith('practice')?(mockEligible?'learn':'practice'):['messages','chat-group','chat-create'].includes(route.id)?'messages':'';
 const admin=adminIds.has(route.id);const nav=!admin&&!authIds.has(route.id)&&!['mock-session','mock-ready','checkout','receipt','essay','tutor'].includes(route.id);
 const app=<GlassPreferences value={reduced}><ConceptChrome value={concept}><FloatingNav value={concept&&(admin||nav)&&!catalog}><View style={[st.phone,desktop&&{width:390,height:844,maxHeight:height-32,borderRadius:37,borderWidth:6,borderColor:'#20304C'}]}>
   {!concept&&<LinearGradient colors={reduced?['#ECF1FB','#ECF1FB']:['#C3DAFC','#E8F0FF','#DFE3FC']} style={StyleSheet.absoluteFill} start={{x:0,y:0}} end={{x:1,y:1}}/>}
   {concept&&<View pointerEvents="none" style={[StyleSheet.absoluteFill,{backgroundColor:"#FBFCFE"}]}/>}
   {!concept&&!reduced&&<><View pointerEvents="none" style={st.orb1}/><View pointerEvents="none" style={st.orb2}/><View pointerEvents="none" style={st.orb3}/></>}
   {Platform.OS==='web'&&<View style={st.status}><Text style={st.time}>{os==='ios'?'9:41':'9:41'}</Text>{os==='ios'&&desktop&&<View style={st.island}/>}<View style={{flexDirection:'row',gap:5,alignItems:'center'}}><IonStatus os={os}/></View></View>}
   <View style={st.brandbar}>
    <Image source={require('./assets/wordmark.png')} style={st.brand} resizeMode="contain"/>
    <View style={{flexDirection:'row',alignItems:'center',gap:6}}>{admin&&<Pill label="ADMIN" tone="orange"/>}<Pill label="DEMO" tone="blue"/>{route.id==='home'&&<Pressable accessibilityRole="button" accessibilityLabel="Open app inbox" onPress={()=>go('inbox')} style={[st.headerIcon,concept&&{backgroundColor:'transparent',borderWidth:0}]}>{concept?<GlassControl style={{width:39,height:39}}><Icon name="bell" color={C.ink} size={20}/><View style={st.unreadDot}/></GlassControl>:<><Icon name="bell" color={C.blueDeep} size={20}/><View style={st.unreadDot}/></>}</Pressable>}{nav&&<Pressable accessibilityRole="button" accessibilityLabel="Open account and settings" onPress={()=>go('more')} style={[st.headerIcon,concept&&{backgroundColor:'transparent',borderWidth:0}]}>{concept?<GlassControl style={{width:39,height:39}}><Icon name="user" color={C.ink} size={20}/></GlassControl>:<Icon name="user" color={C.blueDeep} size={20}/>}</Pressable>}{!capture&&!desktop&&<Pressable accessibilityRole="button" accessibilityLabel="Open design screen index" onPress={()=>setCatalog(p=>!p)} style={st.galleryButton}><Icon name="grid" size={18}/></Pressable>}</View>
   </View>
   <View style={{flex:1,minHeight:0}}>{catalog&&!desktop?<Catalog filter={filter} setFilter={setFilter} choose={choose} selected={route.id} compact/>:<Component key={route.id} go={go} back={back} params={authIds.has(route.id)?route.params:{...profile,trialEligibility:trialFixture,promoDate,...(capture&&route.id==='homework'?{track:'school',grade:'SS3'}:{}),...route.params}} platform={os}/>}</View>
   {admin&&!catalog&&<LiquidDock><DockItem label="Admin" icon="grid" active={route.id==='admin-home'} onPress={()=>choose('admin-home')}/><DockItem label="Students" icon="user" active={route.id.startsWith('admin-student')} onPress={()=>go('admin-students')}/><DockItem label="Content" icon="book" active={route.id.includes('lesson')||route.id.includes('question')} onPress={()=>go('admin-curriculum')}/><DockItem label="Reports" icon="chart" active={route.id==='admin-reports'} onPress={()=>go('admin-reports')}/></LiquidDock>}
   {nav&&!catalog&&<LiquidDock>{tabs.map(t=><DockItem key={t.id} {...t} active={active===t.id} onPress={()=>choose(t.id)}/>)}</LiquidDock>}
   {Platform.OS==='web'&&<View style={[st.homeIndicator,os==='android'&&{width:106,backgroundColor:'#6C7890'}]}/>}
 </View></FloatingNav></ConceptChrome></GlassPreferences>;
 if(desktop)return <View style={st.desktop}><View style={st.sidebar}><View style={{gap:8,paddingBottom:16}}><Image source={require('./assets/wordmark.png')} style={{width:175,height:46}} resizeMode="contain"/><Heading size="md">Mobile design review</Heading><Body size={12}>{all.length} screens · UI only · No backend</Body><View style={{flexDirection:'row',gap:7}}>{(['ios','android'] as const).map(x=><Pressable accessibilityRole="button" key={x} onPress={()=>setOs(x)} style={[st.platform,os===x&&st.platformActive]}><Text style={{fontWeight:'700',color:os===x?C.white:C.ink,fontSize:13}}>{x==='ios'?'iOS':'Android'}</Text></Pressable>)}</View></View><Pressable accessibilityRole="button" accessibilityLabel="Switch visual design" onPress={()=>setLook(p=>!p)} style={[st.platform,{marginBottom:8}]}><Text style={{fontWeight:"800",color:C.blueDeep}}>{look?"V3 design · switch to V2":"V2 design · switch to V3"}</Text></Pressable><Catalog filter={filter} setFilter={setFilter} selected={route.id} choose={choose}/></View><View style={st.stage}>{app}<View style={{width:390,marginTop:12,flexDirection:'row',justifyContent:'space-between'}}><Label>{os==='ios'?'iOS DESIGN PREVIEW':'ANDROID DESIGN PREVIEW'}</Label><Label>{screen.title}</Label></View></View></View>;
 return <SafeAreaView style={{flex:1,backgroundColor:concept?'#FBFCFE':C.bg}} edges={Platform.OS==='web'?[]:['top','bottom']}>{app}</SafeAreaView>
}
function IonStatus({os}:{os:'ios'|'android'}){return <><View style={{flexDirection:'row',alignItems:'flex-end',gap:2,height:14}}>{[4,7,10,13].map(h=><View key={h} style={{height:h,width:3,borderRadius:2,backgroundColor:C.ink}}/>)}</View><Icon name="cloud" size={15} color={C.ink}/><View style={{width:22,height:11,borderWidth:1.4,borderColor:C.ink,borderRadius:3,padding:1}}><View style={{height:'100%',width:'86%',borderRadius:1,backgroundColor:C.ink}}/></View></>}
function DockItem({label,icon,active,onPress}:{label:string;icon:string;active:boolean;onPress:()=>void}){return <Pressable accessibilityRole="tab" accessibilityState={{selected:active}} aria-selected={active} accessibilityLabel={label} onPress={onPress} style={[st.tab,active&&st.selectedTab]}><Icon name={icon} size={21} color={active?C.blueDeep:C.muted}/><Text style={{fontSize:10,fontWeight:active?'800':'600',color:active?C.blueDeep:C.muted}}>{label}</Text></Pressable>}
function Catalog({filter,setFilter,choose,selected,compact=false}:{filter:string;setFilter:(s:string)=>void;choose:(id:string)=>void;selected:string;compact?:boolean}){return <View style={{flex:1,paddingHorizontal:compact?18:0,minHeight:0}}><TextInput accessibilityLabel="Search screen previews" value={filter} onChangeText={setFilter} placeholder="Search screens" placeholderTextColor={C.muted} style={st.search}/><ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{gap:13,paddingVertical:9,paddingBottom:36}}>{groups.map(g=>{let items=g.items.filter(s=>(s.title+' '+s.id).toLowerCase().includes(filter.toLowerCase()));return items.length?<View key={g.title} style={{gap:3}}><Label color={C.blueDeep}>{g.title.toUpperCase()}</Label>{items.map(s=><Pressable key={s.id} accessibilityRole="button" accessibilityLabel={'Preview '+s.title} onPress={()=>choose(s.id)} style={[st.catalogRow,selected===s.id&&{backgroundColor:'#DDE8FF'}]}><Text style={{fontSize:13,fontWeight:selected===s.id?'800':'500',color:C.ink,flex:1}}>{s.title}</Text><Icon name="chevron" size={14}/></Pressable>)}</View>:null})}</ScrollView></View>}
export default function App(){return <SafeAreaProvider><StatusBar barStyle="dark-content"/><AppContent/></SafeAreaProvider>}
const st=StyleSheet.create({
 phone:{flex:1,minHeight:0,overflow:'hidden',backgroundColor:C.bg},orb1:{position:'absolute',top:-80,right:-95,height:310,width:310,borderRadius:180,backgroundColor:'#7DACF6',opacity:.34},orb2:{position:'absolute',left:-105,bottom:110,height:220,width:220,borderRadius:140,backgroundColor:'#A59DEB',opacity:.29},
 orb3:{position:'absolute',right:-62,bottom:-90,width:250,height:250,borderRadius:150,backgroundColor:'#78CEF0',opacity:.23},desktop:{flex:1,flexDirection:'row',backgroundColor:'#DCE4F2'},sidebar:{width:310,paddingHorizontal:18,paddingTop:22,backgroundColor:'#F5F8FE',borderRightWidth:1,borderColor:C.line},stage:{flex:1,alignItems:'center',justifyContent:'center',padding:16},
 status:{height:30,marginHorizontal:19,flexDirection:'row',justifyContent:'space-between',alignItems:'center'},time:{fontSize:12,fontWeight:'800',color:C.ink},island:{position:'absolute',top:1,left:'43%',width:58,height:14,borderRadius:20,backgroundColor:'#182033'},
 brandbar:{height:48,flexDirection:'row',alignItems:'center',justifyContent:'space-between',paddingHorizontal:18},brand:{width:128,height:35},headerIcon:{width:39,height:39,borderRadius:20,backgroundColor:'#FFFFFF82',borderWidth:1,borderColor:'#FFFFFF',alignItems:'center',justifyContent:'center'},unreadDot:{width:7,height:7,borderRadius:4,backgroundColor:C.orange,position:'absolute',top:7,right:8,borderWidth:1,borderColor:C.white},galleryButton:{width:37,height:37,borderRadius:13,backgroundColor:'#FFFFFFC9',alignItems:'center',justifyContent:'center'},
 tab:{minHeight:48,minWidth:46,flex:1,borderRadius:20,alignItems:'center',justifyContent:'center',gap:3,padding:3},selectedTab:{backgroundColor:'#FFFFFF99',borderColor:'#FFFFFF',borderWidth:1},homeIndicator:{width:114,height:4,borderRadius:4,backgroundColor:'#24304A',alignSelf:'center',marginBottom:5,marginTop:1},
 search:{minHeight:43,borderRadius:14,backgroundColor:C.white,borderColor:C.line,borderWidth:1,paddingHorizontal:12,color:C.ink,fontSize:14},
 catalogRow:{minHeight:36,paddingHorizontal:9,paddingVertical:7,borderRadius:10,flexDirection:'row',alignItems:'center',gap:4},platform:{paddingHorizontal:15,paddingVertical:9,borderRadius:14,backgroundColor:'#E6EDF8'},platformActive:{backgroundColor:C.blue},
});
