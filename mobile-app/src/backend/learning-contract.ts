/** Native learning adapter; derived from web main learner-profile.ts and lesson types.
 * No fabricated default subjects, classes or lessons. Legacy imported catalog rows
 * may omit isPublished and status (the web importer writes published content to
 * lessons directly); explicit draft/hidden content is never shown.
 */
export type Data = Record<string, any>;
export type LessonRecord = { id: string; subject: string; classLevel: string; topicTitle: string; term: string; content: string; chapter: number; examples: {title?:string;content:string}[]; homework: Question[] };
export type Question = {question:string;options:Record<string,string>;correctAnswer:string;explanation:string};
export const classLevels=['JSS 1','JSS 2','JSS 3','SS 1','SS 2','SS 3'];
const examBoards=['JAMB','WAEC','NECO'];
const clean=(x:unknown)=>typeof x==='string'?x.trim():'';
export const strings=(x:unknown):string[]=>Array.isArray(x)?[...new Set(x.map(clean).filter(Boolean))]:[];
export const classOf=(profile:Data|null|undefined):string=>classLevels.find(c=>c.replace(/ /g,'')===clean(profile?.classLevel).toUpperCase().replace(/\s/g,''))||'';
export const savedSubjects=(p:Data|null|undefined)=>strings(p?.subjects);
export function savedBoards(p:Data|null|undefined):string[]{
 if(!p||p.onboardingCompleted!==true)return [];
 const cls=classOf(p);
 let boards=Array.isArray(p.examBoards)?strings(p.examBoards).filter(x=>examBoards.includes(x)):p.learningMode==='exam'&&examBoards.includes(p.examType)?[p.examType]:p.learningMode==='school'&&cls==='SS 3'?['WAEC','NECO']:[];
 if(p.learningMode==='school')boards=cls==='SS 3'?boards:[];
 if(p.learningMode==='exam'&&examBoards.includes(p.examType))boards=[...new Set([p.examType,...boards])];
 if(p.learningMode!=='school'&&p.learningMode!=='exam'&&p.learningMode!=='self_learning')return [];
 return boards;
}
export function tracks(p:Data|null|undefined):string[]{
 if(!p||p.onboardingCompleted!==true)return [];
 const cls=classOf(p), boards=savedBoards(p), examTracks=[...new Set(boards.map(b=>b==='JAMB'?'JAMB':'WAEC'))];
 if(p.learningMode==='school')return cls?[cls,...(cls==='SS 3'?examTracks:[])]:[];
 if(p.learningMode==='exam')return examTracks.length?examTracks:cls?[cls]:[];
 if(p.learningMode==='self_learning')return [...new Set([cls,...examTracks].filter(Boolean))];
 return [];
}
export function subjectsForTrack(p:Data|null|undefined, track:string):string[]{
 if(!tracks(p).includes(track))return [];
 const own=savedSubjects(p);
 const groups=p?.subjectsByBoard;
 if(track==='JAMB'&&groups&&Array.isArray(groups.JAMB)){
  const allowed=strings(groups.JAMB);return own.filter(x=>allowed.includes(x));
 }
 if(track==='WAEC'&&groups){
  const boards=savedBoards(p).filter(x=>x==='WAEC'||x==='NECO');
  const groupSets=boards.map(b=>groups[b]);
  if(groupSets.length&&groupSets.every(x=>Array.isArray(x))){
   const allowed=[...new Set(groupSets.flatMap(strings))];return own.filter(x=>allowed.includes(x));
  }
 }
 return own;
}
export function canReadLesson(p:Data|null|undefined, subject:string, track:string):boolean{
 return !!subject&&subjectsForTrack(p,track).includes(subject);
}
export function normalizeQuestion(q:any):Question|null{
 if(!q||typeof q!=='object'||!clean(q.question)||!['A','B','C','D'].includes(q.correctAnswer)||!q.options||!['A','B','C','D'].every(k=>!!clean(q.options[k])))return null;
 if(Object.keys(q.options).some(k=>!['A','B','C','D'].includes(k)&&clean(q.options[k])))return null;
 return {question:clean(q.question),options:Object.fromEntries(['A','B','C','D'].map(k=>[k,clean(q.options[k])])),correctAnswer:q.correctAnswer,explanation:clean(q.explanation)};
}
export function normalizeLesson(row:any,p:Data|null|undefined):LessonRecord|null{
 const d=row?.data;
 if(typeof row?.id!=='string'||!row.id||!d||typeof d!=='object'||('isPublished'in d&&d.isPublished!==true)||('status'in d&&d.status!=='published')||!canReadLesson(p,clean(d.subject),clean(d.classLevel))||!clean(d.topicTitle)||!clean(d.content))return null;
 return {id:row.id,subject:clean(d.subject),classLevel:clean(d.classLevel),topicTitle:clean(d.topicTitle),term:clean(d.term)||'General',chapter:typeof d.chapter==='number'&&Number.isFinite(d.chapter)?d.chapter:0,content:clean(d.content),
  examples:Array.isArray(d.examples)?d.examples.flatMap((e:any)=>e&&clean(e.content)?[{title:clean(e.title)||undefined,content:clean(e.content)}]:[]):[],
  homework:Array.isArray(d.homework)?d.homework.map(normalizeQuestion).filter((x:Question|null):x is Question=>!!x):[]};
}
const termRank=(t:string)=>/first|1|beginner/i.test(t)?1:/second|2|intermediate/i.test(t)?2:/third|3|advanced/i.test(t)?3:4;
export const sortLessons=(a:LessonRecord,b:LessonRecord)=>termRank(a.term)-termRank(b.term)||a.chapter-b.chapter||a.topicTitle.localeCompare(b.topicTitle);
export function optionalDate(raw:any):Date|null{
 if(raw==null)return null;const ms=typeof raw==='object'?typeof raw?.__ts?.s==='number'?raw.__ts.s*1000:typeof raw.seconds==='number'?raw.seconds*1000:NaN:typeof raw==='string'?Date.parse(raw):NaN;
 const d=new Date(ms);return Number.isFinite(d.getTime())?d:null;
}
export function homeworkVisible(row:any,p:Data|null|undefined):boolean{
 const d=row?.data;return !!d&&p?.onboardingCompleted===true&&p.learningMode==='school'&&!!classOf(p)&&d.classLevel===classOf(p)&&d.status==='published'&&typeof d.subject==='string'&&savedSubjects(p).includes(d.subject);
}

export type ProgressPort={
 currentUser:()=>Promise<string|null>;
 readOwnProfile:(uid:string)=>Promise<{data:Data;version:number}|null>;
 patch:(uid:string,version:number,ops:{f:string;op:'arrayUnion';v:string[]}[])=>Promise<'ok'|'conflict'|'error'>;
 pause?:(ms:number)=>Promise<void>;
};
/** User-owned existing progress arrays only. Version assertion makes repeated
 * attempts idempotent, with three bounded retries instead of a runaway loop.
 * The client must not award XP/coins, mutate permissions or claim assessment
 * scores: those require a trusted server-side reward contract. */
export async function saveOwnLessonCompletion(port:ProgressPort,uid:string,l:Pick<LessonRecord,'id'|'subject'|'classLevel'>):Promise<void>{
 if(!uid||!/^[a-zA-Z0-9_-]{1,128}$/.test(l.id))throw Error('Invalid lesson.');
 for(let n=0;n<3;n++){
  if(await port.currentUser()!==uid)throw Error('Sign in again.');
  const row=await port.readOwnProfile(uid);
  if(!row||!Number.isSafeInteger(row.version)||!canReadLesson(row.data,l.subject,l.classLevel))throw Error('Unable to load lesson progress.');
  if(strings(row.data.completedLessons).includes(l.id))return;
  if(await port.currentUser()!==uid)throw Error('Sign in again.');
  const result=await port.patch(uid,row.version,[{f:'completedLessons',op:'arrayUnion',v:[l.id]},{f:'subjectsStudied',op:'arrayUnion',v:[l.subject]}]);
  if(result==='ok')return;
  if(result==='conflict'){if(n<2)await (port.pause||((ms)=>new Promise(resolve=>setTimeout(resolve,ms))))(75*(n+1));continue;}
  throw Error('Unable to save progress.');
 }
 throw Error('Progress changed. Please retry.');
}
