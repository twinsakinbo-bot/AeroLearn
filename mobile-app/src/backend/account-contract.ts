/** Display-only mirror of the AeroLearn web plan and store contracts at e19e974.
 * Never use these client functions as authorization or payment admission. */
export const plans = [
  {id:'weekly',name:'Weekly',amount:800,promo:600,days:7,period:'7 days',note:'A focused week of revision'},
  {id:'monthly',name:'Monthly',amount:2500,promo:2000,days:30,period:'30 days',note:'Standard monthly plan'},
  {id:'term',name:'One Term',amount:4000,promo:3200,days:90,period:'90 days',note:'One school term'},
  {id:'annual',name:'Full Year',amount:15000,promo:12000,days:365,period:'365 days',note:'Study across the school year'},
  {id:'jamb_sprint',name:'JAMB Sprint',amount:5000,promo:4000,days:42,period:'42 days',note:'Six weeks of JAMB preparation',season:'JAMB'},
  {id:'waec_final',name:'WAEC Final Lap',amount:6000,promo:4800,days:70,period:'70 days',note:'Ten weeks of WAEC preparation',season:'WAEC'},
  {id:'jamb_waec',name:'Both Exams',amount:9000,promo:7200,days:210,period:'210 days',note:'JAMB and WAEC preparation',season:'JAMB + WAEC'},
  {id:'lifetime',name:'Lifetime',amount:25000,promo:20000,days:null,period:'One payment',note:'No renewal period'},
] as const;
export type AccountProfile=Record<string,unknown>;
export type HolidayStatus={available:boolean;eligible:boolean;alreadyClaimed:boolean;isPro:boolean;trialDays?:number;promoEndsLabel?:string};
export function formatNaira(n:number){return '₦'+n.toLocaleString('en-NG')}
export function textValue(raw:unknown, fallback=''){return typeof raw==='string'&&raw.trim()?raw.trim():fallback}
export function numberValue(raw:unknown){return typeof raw==='number'&&Number.isFinite(raw)&&raw>=0?raw:null}
export function dateValue(raw:unknown):Date|null{
 if(raw==null)return null;
 let value:Date|undefined;
 if(raw instanceof Date)value=raw;
 else if(typeof raw==='string')value=new Date(raw);
 else if(typeof raw==='object'){
  const obj=raw as Record<string,unknown>;const ts=obj.__ts;
  if(ts&&typeof ts==='object'&&typeof (ts as Record<string,unknown>).s==='number')value=new Date(Number((ts as Record<string,unknown>).s)*1000);
  else if(typeof obj.seconds==='number')value=new Date(obj.seconds*1000);
 }
 return value&&Number.isFinite(value.getTime())?value:null;
}
export function planDisplay(profile:AccountProfile|null|undefined,now=Date.now()){
 if(!profile)return {name:'Plan unavailable',active:false,detail:'Your plan could not be loaded.'};
 const id=profile.subscription;const plan=plans.find(p=>p.id===id);const paid=id==='pro'||!!plan;
 const expiry=dateValue(profile.proExpiresAt);
 if(paid&&(id==='lifetime'||profile.proExpiresAt==null||(expiry&&expiry.getTime()>now))){
  return {name:id==='pro'?'Pro':(plan!.name+' Pro'),active:true,detail:id==='lifetime'?'Lifetime access':profile.proExpiresAt==null?'Active Pro access':('Access until '+expiry!.toLocaleDateString('en-NG'))};
 }
 if(paid)return {name:'Basic · Free',active:false,detail:expiry?'Your previous Pro access has expired.':'Current access could not be confirmed. Check your account on the website.'};
 if(id==='free'||id==='pending')return {name:'Basic · Free',active:false,detail:id==='pending'?'Your transfer is awaiting review.':'You are on the Basic plan.'};
 return {name:'Plan unavailable',active:false,detail:'Your plan could not be confirmed.'};
}
/** GET indicates provisional offer eligibility only; the website claim route
 * still validates device, canonical email hash, verified auth account, and caps.
 * Showing ₦0 here is NOT a promise to grant access. */
export function cataloguePricing(status:HolidayStatus|null,emailVerified:boolean,disposable:boolean,profile:AccountProfile|null|undefined,now=Date.now()){
 const active=!!status&&status.trialDays===30&&status.promoEndsLabel==='15 January 2027'&&now<=Date.parse('2027-01-15T22:59:59Z');
 const free=active&&status?.available===true&&status.eligible===true&&status.alreadyClaimed===false&&status.isPro===false&&emailVerified&&!disposable&&profile?.subscription==='free'&&!profile?.holidayTrialClaimedAt&&!profile?.trustPassRequestId;
 return plans.map(p=>({...p,free:free&&p.id==='monthly',displayAmount:free&&p.id==='monthly'?0:active?p.promo:p.amount,displayNote:free&&p.id==='monthly'?'First month free · confirm on website':active?'Holiday offer · standard '+formatNaira(p.amount):p.note}));
}
/** Strict allowlist for own user-document patch (not entitlement, wallet or role). */
export function ownPreferencePatch(input:unknown):Record<string,string|boolean>{
 if(!input||typeof input!=='object'||Array.isArray(input))throw new Error('Invalid preferences.');
 const out:Record<string,string|boolean>={};
 for(const [k,v] of Object.entries(input)){
  if(k==='displayName'&&typeof v==='string'&&v.trim().length>=1&&v.trim().length<=80)out.displayName=v.trim();
  else if(k==='studyEmailsEnabled'&&typeof v==='boolean')out.studyEmailsEnabled=v;
  else throw new Error('Unsupported preference.');
 }
 if(!Object.keys(out).length)throw new Error('No preferences to save.');
 return out;
}
export const storeItems=[
 ['streak_freeze','Streak freeze',200,'Covers one missed day.'],
 ['gold_frame','Gold frame',500,'A gold ring around your profile photo.'],
 ['sapphire_frame','Sapphire frame',450,'A blue ring around your profile photo.'],
 ['emerald_frame','Emerald frame',450,'A green ring around your profile photo.'],
 ['title_math_genius','Math Genius title',300,'Shown on your profile.'],
 ['title_jamb_scholar','JAMB Scholar title',400,'Shown on your profile.'],
 ['title_speed_demon','Speed Demon title',300,'Shown on your profile.'],
 ['title_science_explorer','Science Explorer title',350,'Shown on your profile.'],
 ['title_chemistry_whiz','Chemistry Whiz title',350,'Shown on your profile.'],
 ['title_problem_solver','Problem Solver title',350,'Shown on your profile.'],
] as const;
export function isOwnMember(data:unknown,uid:string):data is AccountProfile {
 return !!data&&typeof data==='object'&&Array.isArray((data as AccountProfile).participants)&&((data as AccountProfile).participants as unknown[]).includes(uid);
}
