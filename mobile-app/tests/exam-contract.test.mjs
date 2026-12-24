import test from 'node:test'
import assert from 'node:assert/strict'
import {verifiedSelection,ownedActive,ownedReview,safeAiQuestions,VERIFIED_BANK_POLICY} from '../src/backend/exam-contract.ts'
const subjects=[['Use of English','english',60],['Mathematics','mathematics',40],['Physics','physics',40],['Chemistry','chemistry',40]];
const items=subjects.map(([savedName,alocSlug,requiredQuestions],i)=>({savedName,alocSlug,isCompulsory:i===0,status:'available',selectableForMock:true,questionCount:requiredQuestions,requiredQuestions}));
const availability={eligibility:{eligible:true,eligibleBoards:['JAMB']},activeBoard:'JAMB',catalogSource:'live_bank',startPolicy:VERIFIED_BANK_POLICY,match:{board:'JAMB',catalogState:'checked',items}};
const selected=subjects.map(s=>s[0]);
test('only verified-bank capability and exact eligible four-subject sitting can enable start',()=>{
 assert.equal(verifiedSelection(availability,'JAMB',selected),true);
 for(const patch of [{catalogSource:'simulated'},{catalogSource:'unverified'},{startPolicy:undefined},{activeBoard:'WAEC'},{eligibility:{eligible:false,eligibleBoards:[]}},{match:{...availability.match,catalogState:'lookup_failed'}},{match:{...availability.match,items:items.map((i,n)=>n===2?{...i,questionCount:39}:i)}}]){
  assert.equal(verifiedSelection({...availability,...patch},'JAMB',selected),false);
 }
 assert.equal(verifiedSelection(availability,'JAMB',selected.slice(1)),false)
 assert.equal(verifiedSelection(availability,'JAMB',[...selected.slice(0,3),selected[0]]),false)
 const waec={...availability,activeBoard:'WAEC',eligibility:{eligible:true,eligibleBoards:['WAEC']},match:{board:'WAEC',catalogState:'checked',items:[{...items[1],questionCount:50,requiredQuestions:50}]}}
 assert.equal(verifiedSelection(waec,'WAEC',['Mathematics']),true)
 assert.equal(verifiedSelection(waec,'NECO',['Mathematics']),false)
});
test('reject missing/foreign attempts and reviews; no client answer key in timed data',()=>{
 const attempt={status:'active',ownerId:'user-a',attemptId:'test-sit',board:'JAMB',remainingSeconds:1,savedAnswers:{},questions:[{id:'q1',subjectLabel:'Mathematics',text:'Software test question',options:{a:'1',b:'2',c:'3',d:'4'}}]};
 assert.equal(ownedActive(attempt,'user-a','test-sit'),true);
 assert.equal(ownedActive(attempt,'user-b','test-sit'),false);
 assert.equal(ownedActive(attempt,'user-a','other'),false);
 assert.equal(ownedActive({...attempt,questions:[]},'user-a'),false);
 assert.equal(ownedActive({...attempt,questions:[{...attempt.questions[0],correctOption:'a'}]},'user-a'),false);
 const review={status:'submitted',ownerId:'user-a',attemptId:'test-sit',items:[{...attempt.questions[0],correctOption:'a',selectedOption:'a',explanation:'Fixture only'}],totalQuestions:1,percentage:100}
 assert.equal(ownedReview(review,'user-a','test-sit'),true)
 assert.equal(ownedReview(review,'user-b','test-sit'),false)
});
test('AI result requires exact saved subject, four distinct choices and worked explanation',()=>{
 const q={subject:'Mathematics',question:'Test fixture only',options:{A:'1',B:'2',C:'3',D:'4'},correctAnswer:'B',explanation:'Fixture explanation'};
 assert.equal(safeAiQuestions([q],'Mathematics').length,1);
 for(const patch of [{subject:'Physics'},{correctAnswer:'E'},{explanation:''},{options:{A:'1',B:'1',C:'3',D:'4'}}])assert.equal(safeAiQuestions([{...q,...patch}],'Mathematics').length,0);
})
