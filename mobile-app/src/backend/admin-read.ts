/** Pure checks for the mobile read-only staff workspace. Never trust a role
 * supplied by a route, cached profile, session metadata or a string "true". */
export type AdminGateResult = {data:unknown;error:unknown};
export class AdminReadDenied extends Error {
 constructor(){super('An authorised AeroLearn staff account is required.');this.name='AdminReadDenied';}
}
export async function afterAdminGate<T>(verify:()=>PromiseLike<AdminGateResult>,read:()=>Promise<T>):Promise<T>{
 const result=await verify();
 if(result.error)throw new Error('Could not confirm staff access. Try again.');
 if(result.data!==true)throw new AdminReadDenied();
 return read();
}
export const knownCount=(value:unknown):number|null=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0?value:null;
export const countLabel=(value:unknown):string=>{const count=knownCount(value);return count===null?'Not checked':String(count);};
export function cleanLabel(value:unknown,limit=120):string{
 return typeof value==='string'?value.trim().replace(/[\x00-\x1f\x7f]/g,' ').slice(0,limit):'';
}
export const configLabel=(value:unknown)=>value===true?'Configured':value===false?'Not configured':'Not checked';
export const reportStatus=(status:unknown)=>status==='resolved'?'Resolved':status==='dismissed'?'Dismissed':status==='open'?'Open':'Status unknown';
export function automationSummary(raw:any){
 // Deliberately don't store job payload/history, source errors, receipt paths,
 // provider credentials or identity data from the existing aggregate route.
 const counts=raw?.counts??{};
 const configured=raw?.configured??{};
 return {
  published:knownCount(counts.published),awaitingReview:knownCount(counts.awaitingReview),
  needsRevision:knownCount(counts.needsRevision),pendingReceipts:knownCount(counts.pendingReceipts),
  openReports:knownCount(counts.openReports),lessonConfig:configLabel(configured.lessons),
  alocConfig:configLabel(configured.aloc),emailConfig:configLabel(configured.email),
  alocScheduled:Array.isArray(raw?.schedules)?raw.schedules.some((x:any)=>x?.path==='/api/automation/aloc'):null,
  lastEmailDay:/^\d{4}-\d{2}-\d{2}$/.test(String(raw?.email?.lastSentDay??''))?String(raw.email.lastSentDay):null,
  trialClaimed:knownCount(raw?.holidayTrial?.claimed),trialLimit:knownCount(raw?.holidayTrial?.limit),
 };
}
