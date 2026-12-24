export const VERIFIED_BANK_POLICY='verified_bank_v1' as const
export type Board='JAMB'|'WAEC'|'NECO'|'BECE'
export type Letter='a'|'b'|'c'|'d'
export const LETTERS:Letter[]=['a','b','c','d']
export type AvailabilityItem={savedName:string;alocSlug:string|null;canonicalLabel:string|null;isCompulsory:boolean;status:'available'|'unavailable'|'unverified';selectableForMock:boolean;statusLabel:string;questionCount:number|null;requiredQuestions:number|null;detail:string}
export type Availability={eligibility:{eligible:boolean;eligibleBoards:Board[];title?:string;detail?:string};activeBoard:Board|null;catalogSource?:string;startPolicy?:string|null;match:null|{board:Board;catalogState:string;items:AvailabilityItem[];formatSummary:string}}
export type Quota={limit:number;used:number;remaining:number;isPro:boolean;resetsLabel:string}
export type Question={id:string;subjectLabel:string;topicTitle:string;text:string;options:Record<Letter,string>;passage?:{text:string;category:string}}
export type Attempt={attemptId:string;ownerId:string;board:'JAMB'|'WAEC';mode:'full'|'quick_demo';status:'active';verifiedBank?:boolean;remainingSeconds:number;questions:Question[];savedAnswers:Record<string,Letter>;savedCount:number;contentLabel:string}
export type Summary={attemptId:string;board:'JAMB'|'WAEC';status:'active'|'submitted';verifiedBank?:boolean;totalQuestions:number;percentage:number|null;correctCount:number|null;startedAtIso:string}
export type Review={attemptId:string;ownerId:string;board:'JAMB'|'WAEC';status:'submitted';verifiedBank?:boolean;totalQuestions:number;percentage:number;correctCount:number;incorrectCount:number;unansweredCount:number;items:(Question&{selectedOption:Letter|null;correctOption:Letter;isCorrect:boolean;explanation:string})[];expiredAutoSubmit:boolean}
export type Overview={ok:boolean;startPolicy?:string;quota:Quota;activeAttempt:Attempt|null;requestedReview:Review|null;history:Summary[]}
export function verifiedSelection(a:Availability|null,board:Board,selected:string[]):boolean{
 if(!a?.eligibility?.eligible||!a.eligibility.eligibleBoards.includes(board)||a.activeBoard!==board||a.startPolicy!==VERIFIED_BANK_POLICY||a.catalogSource!=='live_bank'||a.match?.catalogState!=='checked'||a.match.board!==board||!Array.isArray(a.match.items)||new Set(selected).size!==selected.length)return false
 const items=selected.map(name=>a.match!.items.find(i=>i.savedName===name))
 if(items.some(i=>!i||i.status!=='available'||i.selectableForMock!==true||!i.alocSlug||typeof i.questionCount!=='number'||!Number.isInteger(i.questionCount)||!Number.isInteger(i.requiredQuestions)||i.questionCount<(i.requiredQuestions??Infinity)))return false
 if(board==='WAEC')return items.length===1&&items[0]?.requiredQuestions===50
 if(board!=='JAMB'||items.length!==4||new Set(items.map(i=>i!.alocSlug)).size!==4)return false
 return items.filter(i=>i!.isCompulsory&&i!.alocSlug==='english'&&i!.requiredQuestions===60).length===1&&items.filter(i=>!i!.isCompulsory&&i!.alocSlug!=='english'&&i!.requiredQuestions===40).length===3
}
const isQuestion=(q:Question)=>!!q&&typeof q.id==='string'&&!!q.id&&typeof q.subjectLabel==='string'&&typeof q.text==='string'&&!!q.options&&LETTERS.every(k=>typeof q.options[k]==='string'&&!!q.options[k].trim())&&(!q.passage||typeof q.passage.text==='string')
export function ownedActive(a:Attempt|null|undefined,uid:string,attemptId?:string):a is Attempt{
 if(!a||!uid||a.ownerId!==uid||(attemptId&&a.attemptId!==attemptId)||a.status!=='active'||!['JAMB','WAEC'].includes(a.board)||!Number.isFinite(a.remainingSeconds)||a.remainingSeconds<0||!Array.isArray(a.questions)||a.questions.length<1||a.questions.length>180||!a.questions.every(q=>isQuestion(q)&&!('correctOption' in q)&&!('explanation' in q)&&!('correctAnswer' in q))||!a.savedAnswers||typeof a.savedAnswers!=='object'||Array.isArray(a.savedAnswers))return false
 const ids=new Set(a.questions.map(q=>q.id))
 return ids.size===a.questions.length&&Object.entries(a.savedAnswers).every(([id,answer])=>ids.has(id)&&LETTERS.includes(answer))
}
export function ownedReview(r:Review|null|undefined,uid:string,attemptId:string):r is Review{
 return !!r&&!!uid&&r.ownerId===uid&&r.attemptId===attemptId&&r.status==='submitted'&&Array.isArray(r.items)&&r.items.length===r.totalQuestions&&r.totalQuestions>=1&&r.totalQuestions<=180&&r.items.every(q=>isQuestion(q)&&LETTERS.includes(q.correctOption)&&(q.selectedOption===null||LETTERS.includes(q.selectedOption))&&typeof q.explanation==='string')&&Number.isFinite(r.percentage)
}
export type PracticeQuestion={id:string;question:string;options:Record<Letter,string>;correct:Letter;explanation:string;subject:string}
export function safeAiQuestions(raw:unknown,subject:string):PracticeQuestion[]{
 if(!Array.isArray(raw))return []
 return raw.slice(0,20).flatMap((q,i)=>{
   if(!q||typeof q!=='object'||typeof q.question!=='string'||!q.question.trim()||q.subject!==subject||!q.options||typeof q.options!=='object')return []
   const options={} as Record<Letter,string>;for(const k of LETTERS){const v=q.options[k]??q.options[k.toUpperCase()];if(typeof v!=='string'||!v.trim())return [];options[k]=v}
   const correct=String(q.correctAnswer||'').toLowerCase() as Letter
   if(!LETTERS.includes(correct)||new Set(Object.values(options)).size!==4||typeof q.explanation!=='string'||!q.explanation.trim())return []
   return [{id:'practice-'+i,question:q.question,options,correct,explanation:q.explanation,subject}]
 })
}
