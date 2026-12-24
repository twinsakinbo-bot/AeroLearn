import 'react-native-url-polyfill/auto';
import React,{createContext,useCallback,useContext,useEffect,useRef,useState} from 'react';
import {AppState,Platform} from 'react-native';
import * as SecureStore from 'expo-secure-store';
import * as WebBrowser from 'expo-web-browser';
import {createClient,processLock,type Session,type SupabaseClient} from '@supabase/supabase-js';

const rawUrl=process.env.EXPO_PUBLIC_SUPABASE_URL;
const rawKey=process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY||process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
const rawApi=process.env.EXPO_PUBLIC_AEROLEARN_API_URL;
const localTest=process.env.EXPO_PUBLIC_ALLOW_INSECURE_LOCAL_TEST==='1';

function validateOrigin(raw?:string){if(!raw)return null;try{const u=new URL(raw);if(u.username||u.password||u.pathname!=='/'||u.search||u.hash)return null;if(u.protocol==='https:'|| (localTest&&u.protocol==='http:'&&['localhost','127.0.0.1','10.0.2.2'].includes(u.hostname)))return u.origin;}catch{}return null;}
function publicKey(key?:string){if(!key)return false;if(/^sb_publishable_[A-Za-z0-9_-]+$/.test(key))return true;try{const parts=key.split('.');if(parts.length!==3)return false;const base64=parts[1].replace(/-/g,'+').replace(/_/g,'/');const json=JSON.parse(atob(base64.padEnd(Math.ceil(base64.length/4)*4,'=')));return json.role==='anon';}catch{return false;}}
const authOrigin=validateOrigin(rawUrl),apiOrigin=validateOrigin(rawApi);
export const backendConfigured=Boolean(authOrigin&&apiOrigin&&publicKey(rawKey));
export const isBackendConfigured=()=>backendConfigured;
export const backendConfigError=backendConfigured?'':'Backend is not configured. A Supabase public key and the approved AeroLearn API origin are required.';
export const oauthEnabled=(provider:'google'|'apple')=>backendConfigured&&provider==='google'&&process.env.EXPO_PUBLIC_ENABLE_GOOGLE_OAUTH==='1';

/* Keep native session + PKCE verifier in the OS keychain/keystore. Chunk to
 * avoid iOS SecureStore per-value limits; stage new chunks, commit a manifest,
 * then remove old chunks. No password, token, or profile logging. */
const opts:SecureStore.SecureStoreOptions={keychainAccessible:SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY};
type Manifest={generation:'a'|'b';count:number};
const manifestKey=(k:string)=>k+'.manifest';
const chunkKey=(k:string,g:string,i:number)=>k+'.'+g+'.'+i;
function parseManifest(raw:string|null):Manifest|null{if(!raw)return null;try{const p=JSON.parse(raw);return (p.generation==='a'||p.generation==='b')&&Number.isSafeInteger(p.count)&&p.count>0&&p.count<=256?p:null;}catch{return null;}}
const readManifest=async(k:string)=>parseManifest(await SecureStore.getItemAsync(manifestKey(k),opts));
const clearChunks=async(k:string,m:Manifest|null)=>{if(m)await Promise.all(Array.from({length:m.count},(_,i)=>SecureStore.deleteItemAsync(chunkKey(k,m.generation,i),opts)));};
const nativeStorage={
 async getItem(k:string){const m=await readManifest(k);if(!m)return null;const parts=await Promise.all(Array.from({length:m.count},(_,i)=>SecureStore.getItemAsync(chunkKey(k,m.generation,i),opts)));return parts.some(p=>p===null)?null:parts.join('');},
 async setItem(k:string,value:string){const old=await readManifest(k);const generation=old?.generation==='a'?'b':'a';const chunks=Array.from({length:Math.max(1,Math.ceil(value.length/600))},(_,i)=>value.slice(i*600,(i+1)*600));if(chunks.length>256)throw new Error('Session could not be stored securely.');for(let i=0;i<chunks.length;i++)await SecureStore.setItemAsync(chunkKey(k,generation,i),chunks[i],opts);await SecureStore.setItemAsync(manifestKey(k),JSON.stringify({generation,count:chunks.length}),opts);await clearChunks(k,old);},
 async removeItem(k:string){const m=await readManifest(k);await SecureStore.deleteItemAsync(manifestKey(k),opts);await clearChunks(k,m);}
};
/* Browser preview stores no sessions on disk. In native builds only encrypted OS
 * storage is used. OAuth web is disabled rather than persisting a verifier. */
const browserMemory=new Map<string,string>();
let client:SupabaseClient|null=null;
export function getBackend():SupabaseClient{
 if(!backendConfigured||!authOrigin||!rawKey)throw new Error(backendConfigError);
 if(!client)client=createClient(authOrigin,rawKey,{auth:{storage:Platform.OS==='web'?{getItem:(k)=>browserMemory.get(k)??null,setItem:(k,v)=>{browserMemory.set(k,v)},removeItem:(k)=>{browserMemory.delete(k)}}:nativeStorage,persistSession:true,autoRefreshToken:true,detectSessionInUrl:false,flowType:'pkce',lock:processLock}});
 return client;
}
export class BackendApiError extends Error{constructor(message:string,public status:number,public code?:string){super(message);this.name='BackendApiError';}}
export type ApiOptions={method?:string;body?:unknown;public?:boolean;signal?:AbortSignal;headers?:Record<string,string>};
export async function apiRequest<T>(path:string,options:ApiOptions={}):Promise<T>{
 if(!apiOrigin||!backendConfigured)throw new Error(backendConfigError);
 if(!path.startsWith('/api/')||path.includes('\\')||path.startsWith('//'))throw new Error('Only AeroLearn API paths are permitted.');
 const url=new URL(path,apiOrigin);if(url.origin!==apiOrigin||!url.pathname.startsWith('/api/'))throw new Error('Invalid AeroLearn API path.');
 const headers:Record<string,string>={Accept:'application/json'};
 // Only explicitly public endpoints are allowed to omit authentication.
 const publicPath=['/api/auth/signup','/api/auth/reset-password','/api/auth/verify-email','/api/demo-questions'].includes(url.pathname);
 if(options.public&&!publicPath)throw new Error('This API requires sign-in.');
 for(const [key,value] of Object.entries(options.headers||{})){if(['authorization','cookie','host','origin'].includes(key.toLowerCase()))throw new Error('Unsupported request header.');headers[key]=value;}
 if(!options.public){const {data,error}=await getBackend().auth.getSession();if(error||!data.session?.access_token)throw new BackendApiError('Sign in to continue.',401);headers.Authorization='Bearer '+data.session.access_token;}
 if(options.body!==undefined)headers['Content-Type']='application/json';
 const result=await fetch(url.href,{method:options.method||(options.body===undefined?'GET':'POST'),headers,body:options.body===undefined?undefined:(typeof options.body==='string'?options.body:JSON.stringify(options.body)),signal:options.signal,credentials:'omit',redirect:'error'});
 const body=await result.json().catch(()=>null);
 if(!result.ok)throw new BackendApiError(typeof body?.error==='string'?body.error.slice(0,350):'The request could not be completed.',result.status,typeof body?.code==='string'?body.code:undefined);
 if(body===null)throw new BackendApiError('AeroLearn returned an unexpected response.',result.status);
 return body as T;
}
export async function getUserDocument():Promise<Record<string,any>|null>{
 const sb=getBackend();const {data:auth,error:authError}=await sb.auth.getUser();
 if(authError){if(authError.status===401||authError.status===403)throw new BackendApiError('Your session has expired. Sign in again.',401);throw new Error('Could not verify your session. Check your connection and try again.');}
 if(!auth.user)throw new BackendApiError('Your session has expired. Sign in again.',401);
 const {data,error}=await sb.from('users').select('data').eq('id',auth.user.id).maybeSingle();
 if(error)throw new Error('Could not read your profile. Check your connection and try again.');
 return data?.data&&typeof data.data==='object'&&!Array.isArray(data.data)?data.data:null;
}
export async function signInWithProvider(provider:'google'|'apple'){
 if(!oauthEnabled(provider)||Platform.OS==='web')throw new Error('This sign-in provider is not configured for this build.');
 const sb=getBackend();
 if(provider!=='google')throw new Error('This sign-in provider is not supported.');
 const redirectTo='aerolearn://auth/callback';
 const {data,error}=await sb.auth.signInWithOAuth({provider,options:{redirectTo,skipBrowserRedirect:true}});if(error||!data.url)throw new Error('Could not start sign-in.');
 const start=new URL(data.url);if(start.origin!==authOrigin)throw new Error('Unexpected sign-in origin.');
 const result=await WebBrowser.openAuthSessionAsync(data.url,redirectTo);
 if(result.type!=='success')return false;
 const callback=new URL(result.url);if(callback.protocol!=='aerolearn:'||callback.hostname!=='auth'||callback.pathname!=='/callback')throw new Error('Unexpected authentication callback.');
 const code=callback.searchParams.get('code');if(!code||callback.searchParams.has('error'))throw new Error('Authentication did not complete.');
 const {error:exchange}=await sb.auth.exchangeCodeForSession(code);if(exchange)throw new Error('Could not complete sign-in. Try again.');
 return true;
}

type BackendContextValue={configured:boolean;session:Session|null;profile:Record<string,any>|null;loading:boolean;error:string|null;refreshProfile:()=>Promise<Record<string,any>|null>;signOut:()=>Promise<void>};
const Context=createContext<BackendContextValue|null>(null);
export function BackendProvider({children}:{children:React.ReactNode}){
 const [session,setSession]=useState<Session|null>(null),[profile,setProfile]=useState<Record<string,any>|null>(null),[loading,setLoading]=useState(backendConfigured),[error,setError]=useState<string|null>(backendConfigured?null:backendConfigError);
 const generation=useRef(0),latestRequest=useRef(0),current=useRef<Session|null>(null),initialLoading=useRef(backendConfigured),signOutFailed=useRef(false);
 const refreshProfile=useCallback(async(retainOnFailure=false)=>{
  const snapshot=generation.current,id=current.current?.user.id,request=++latestRequest.current;
  if(!id||signOutFailed.current)return null;
  const stillCurrent=()=>snapshot===generation.current&&request===latestRequest.current&&id===current.current?.user.id&&!signOutFailed.current;
  try{const result=await getUserDocument();if(stillCurrent()){setProfile(result);setError(result?null:'Your profile is not yet available. Sign in again or contact support.');return result;}return null;}
  catch(e){if(stillCurrent()){if(!retainOnFailure||(e instanceof BackendApiError&&e.status===401))setProfile(null);setError(e instanceof Error?e.message:'Could not load your profile.');}return null;}
 },[]);
 useEffect(()=>{
  if(!backendConfigured)return;
  const sb=getBackend();let active=true,timer:ReturnType<typeof setTimeout>|undefined,eventSerial=0;
  const publish=(next:Session|null)=>{
    if(!active)return;
    const serial=++eventSerial,old=current.current,changed=old?.user.id!==next?.user.id;
    current.current=next;setSession(next);if(timer)clearTimeout(timer);
    if(changed||!next){generation.current++;latestRequest.current++;setProfile(null);setError(null);initialLoading.current=!!next;signOutFailed.current=false;}
    if(!next){initialLoading.current=false;setLoading(false);return;}
    // Same-owner access-token rotation refreshes profile in the background.
    // Do not unmount a live mock/notes/timetable form on TOKEN_REFRESHED.
    if(signOutFailed.current)return;
    const blocking=initialLoading.current;
    if(blocking)setLoading(true);
    timer=setTimeout(()=>{void refreshProfile(!blocking).finally(()=>{if(active&&serial===eventSerial&&current.current?.user.id===next.user.id&&blocking){initialLoading.current=false;setLoading(false);}});},0);
  };
  const {data:{subscription}}=sb.auth.onAuthStateChange((_event,next)=>publish(next));let sub:ReturnType<typeof AppState.addEventListener>|undefined;
  if(Platform.OS!=='web'){if(AppState.currentState==='active')sb.auth.startAutoRefresh();sub=AppState.addEventListener('change',state=>state==='active'?sb.auth.startAutoRefresh():sb.auth.stopAutoRefresh());}
  return()=>{active=false;generation.current++;latestRequest.current++;clearTimeout(timer);subscription.unsubscribe();sub?.remove();if(Platform.OS!=='web')sb.auth.stopAutoRefresh();};
 },[refreshProfile]);
 const signOut=useCallback(async()=>{
  // Keep the account locked if local keychain cleanup or server revocation
  // fails. Do not falsely report that persistent credentials were deleted.
  generation.current++;latestRequest.current++;signOutFailed.current=true;setProfile(null);setLoading(true);
  try{
    const {error}=await getBackend().auth.signOut({scope:'local'});
    if(error)throw error;
  }catch{
    setLoading(false);setError('Could not sign out securely. Please try again.');
    throw new Error('Could not sign out securely. Please try again.');
  }
  generation.current++;latestRequest.current++;signOutFailed.current=false;current.current=null;initialLoading.current=false;setSession(null);setProfile(null);setLoading(false);setError(null);
 },[]);
 return <Context.Provider value={{configured:backendConfigured,session,profile,loading,error,refreshProfile,signOut}}>{children}</Context.Provider>;
}
export function useBackend(){const value=useContext(Context);if(!value)throw new Error('BackendProvider is required.');return value;}
