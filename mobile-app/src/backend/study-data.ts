// Adapter for the exact AeroLearn web document schema (main e19e974).
// No network access or entitlement/progress mutations from these helpers.
export type RecordData = Record<string, unknown>;
export type DocRow = {id:string;data:RecordData;created_at?:string;version?:number};
export const days=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'] as const;
export const shortDays=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
export const WAT_OFFSET=60*60*1000;
const MS_DAY=86400000;
export const isRecord=(v:unknown):v is RecordData=>!!v && typeof v==='object' && !Array.isArray(v);
export const nonnegative=(v:unknown):number=>typeof v==='number'&&Number.isFinite(v)?Math.max(0,Math.floor(v)):0;
export const textValue=(v:unknown):string=>typeof v==='string'?v:'';
export const uniqueStrings=(v:unknown):string[]=>Array.isArray(v)?[...new Set(v.filter((x):x is string=>typeof x==='string'&&!!x.trim()).map(x=>x.trim()))]:[];
export const subjectsOf=(profile:RecordData|null|undefined):string[]=>uniqueStrings(profile?.subjects);
export const subjectAllowed=(subjects:string[],subject:unknown)=>typeof subject==='string'&&subjects.some(s=>s.toLowerCase()===subject.trim().toLowerCase());
export const canonicalSubject=(subjects:string[],subject:unknown)=>typeof subject==='string'?subjects.find(s=>s.toLowerCase()===subject.trim().toLowerCase()):undefined;
const validClass=(raw:unknown):string|null=>{const m=/^(JSS|SS)\s*([123])$/i.exec(textValue(raw).trim());return m?m[1].toUpperCase()+' '+m[2]:null;};
export function lessonTracks(profile:RecordData|null|undefined):string[]{
 if(!profile)return [];
 const mode=profile.learningMode, classLevel=validClass(profile.classLevel);
 let boards=uniqueStrings(profile.examBoards).filter(x=>['JAMB','WAEC','NECO'].includes(x));
 if(!Array.isArray(profile.examBoards)){
   boards=mode==='exam'&&['JAMB','WAEC','NECO'].includes(String(profile.examType))?[String(profile.examType)]:mode==='school'&&classLevel==='SS 3'?['WAEC','NECO']:[];
 }
 const mapped=boards.map(b=>b==='JAMB'?'JAMB':'WAEC');
 if(mode==='school')return classLevel?[...new Set([classLevel,...(classLevel==='SS 3'?mapped:[])])]:[];
 if(mode==='exam')return mapped.length?[...new Set(mapped)]:classLevel?[classLevel]:[];
 if(mode==='self_learning')return [...new Set([...(classLevel?[classLevel]:[]),...mapped])];
 return [];
}
export function timestampMs(value:unknown):number|null{
 if(isRecord(value)&&isRecord(value.__ts)){const {s,n}=value.__ts;return typeof s==='number'&&Number.isFinite(s)?s*1000+(typeof n==='number'&&Number.isFinite(n)?n/1000000:0):null;}
 if(typeof value==='string'){const parsed=Date.parse(value);return Number.isFinite(parsed)?parsed:null;}
 return null;
}
export function weekStartWat(nowMs:number=Date.now(),ago=0){
 const local=new Date(nowMs+WAT_OFFSET);
 const shift=(local.getUTCDay()+6)%7+ago*7;
 return Date.UTC(local.getUTCFullYear(),local.getUTCMonth(),local.getUTCDate()-shift)-WAT_OFFSET;
}
export function chartByWeek(rows:DocRow[],uid:string,weekStart:number){
 const vals=Array(7).fill(0) as number[];let attempted=0,correct=0,quizzes=0;
 for(const row of rows){
  if(row.data.userId!==uid)continue;
  const ts=timestampMs(row.data.createdAt)??timestampMs(row.created_at);
  if(ts===null||ts<weekStart||ts>=weekStart+7*MS_DAY)continue;
  const total=nonnegative(row.data.totalQuestions),score=Math.min(total,nonnegative(row.data.score));
  const day=Math.floor((ts-weekStart)/MS_DAY);
  if(total<=0)continue;
  vals[day]+=total;attempted+=total;correct+=score;quizzes++;
 }
 return {vals,attempted,correct,quizzes,accuracy:attempted?Math.round(correct/attempted*100):null};
}
export function focusRows(rows:DocRow[],uid:string,subjects:string[]){
 const totals=new Map(subjects.map(s=>[s,{subject:s,attempted:0,correct:0}]));
 for(const row of rows){
   if(row.data.userId!==uid)continue;
   const subject=canonicalSubject(subjects,row.data.subject);if(!subject)continue;
   const t=totals.get(subject)!;const total=nonnegative(row.data.totalQuestions);
   t.attempted+=total;t.correct+=Math.min(total,nonnegative(row.data.score));
 }
 return Array.from(totals.values()).map(r=>{const accuracy=r.attempted?Math.round(r.correct/r.attempted*100):0;return {...r,accuracy,status:r.attempted<5?'Not enough answers':accuracy<40?'Needs work':accuracy<70?'Getting there':'Strong'};}).sort((a,b)=>(a.attempted<5?2:a.accuracy<40?0:a.accuracy<70?1:3)-(b.attempted<5?2:b.accuracy<40?0:b.accuracy<70?1:3)||a.accuracy-b.accuracy);
}
export type Slot={subject:string;day:string;time:string;duration:number};
export function parseMinutes(value:unknown):number|null{
 if(typeof value!=='string')return null;const m=/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i.exec(value.trim());
 if(!m)return null;let h=+m[1],min=+m[2];if(min>59)return null;
 if(m[3]){if(h<1||h>12)return null;h=h%12+(m[3].toUpperCase()==='PM'?12:0);}else if(h>23)return null;
 return h*60+min;
}
export function time24(value:unknown){const m=parseMinutes(value);return m===null?'':String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');}
export function timeForWeb(value:unknown){const m=parseMinutes(value);if(m===null)return null;const h=Math.floor(m/60);return (h%12||12)+':'+String(m%60).padStart(2,'0')+' '+(h>=12?'PM':'AM');}
export function validSlot(raw:unknown):raw is Slot{
 if(!isRecord(raw))return false;const minute=parseMinutes(raw.time);return typeof raw.subject==='string'&&!!raw.subject.trim()&&typeof raw.day==='string'&&days.includes(raw.day as typeof days[number])&&minute!==null&&typeof raw.duration==='number'&&Number.isFinite(raw.duration)&&raw.duration>=0.25&&raw.duration<=8&&minute+raw.duration*60<=1440;
}
export function readTimetable(value:unknown):Slot[]|null{
 if(value===undefined||value===null)return [];
 if(!Array.isArray(value)||value.length>100||value.some(v=>!validSlot(v)))return null;
 return value as Slot[];
}
export function slotKey(slot:Slot){return JSON.stringify([slot.subject,slot.day,slot.time,slot.duration]);}
export function applySlot(slots:Slot[],index:number|null,expectedKey:string|null,next:Slot|null,subjects:string[]):Slot[]{
 if(index!==null && (!Number.isInteger(index)||index<0||index>=slots.length||slotKey(slots[index])!==expectedKey))throw new Error('Your timetable changed. Reload before editing.');
 if(next&&(!validSlot(next)||!subjectAllowed(subjects,next.subject)))throw new Error('Choose a saved subject, a valid West Africa Time and duration.');
 if(next){const start=parseMinutes(next.time)!,end=start+next.duration*60;if(slots.some((s,i)=>i!==index&&s.day===next.day&&parseMinutes(s.time)!<end&&parseMinutes(s.time)!+s.duration*60>start))throw new Error('This overlaps another session. Choose another time.');}
 const result=slots.filter((_,i)=>i!==index);if(next){if(result.length>=100)throw new Error('Your weekly timetable is full.');result.push(next);}
 return result;
}
export function noteContent(value:unknown):string[] {
 if(typeof value==='string')return value.trim()?[value]:[];
 if(!Array.isArray(value))return [];
 return value.flatMap(x=>isRecord(x)&&typeof x.content==='string'&&x.content.trim()?[x.content]:[]);
}
