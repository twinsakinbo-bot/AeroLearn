import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateAndBuildSetup,canonicalSubject,passwordOkay,validEmail,requiresLearningSetup,officialJamb} from '../src/backend/auth-setup.ts';
test('official JAMB names map to exact saved subject labels and maintain per-board selections',()=>{
  assert.equal(officialJamb.length,25);
  const x=validateAndBuildSetup({track:'exam',boards:['JAMB','WAEC'],chosen:{JAMB:['Use of English','Physics','Chemistry','Principles of Accounts'],WAEC:['Economics','Mathematics']}});
  assert.deepEqual(x.subjects,['English Language','Physics','Chemistry','Accounting','Economics','Mathematics']);
  assert.deepEqual(x.subjectsByBoard,{JAMB:['English Language','Physics','Chemistry','Accounting'],WAEC:['Economics','Mathematics']});
  assert.equal(x.examType,'JAMB');
});
test('unsupported labels are not silently saved or discarded',()=>{
 assert.equal(canonicalSubject('Arabic'),null);assert.equal(canonicalSubject('Home-Economics'),null);
 assert.throws(()=>validateAndBuildSetup({track:'exam',boards:['JAMB'],chosen:{JAMB:['Use of English','Arabic','Biology','Physics']}}),/not supported/);
});
test('compulsory English, exact electives, and permitted board/class guards',()=>{
 assert.throws(()=>validateAndBuildSetup({track:'exam',boards:['JAMB'],chosen:{JAMB:['Use of English','Physics','Chemistry']}}),/three electives/);
 assert.throws(()=>validateAndBuildSetup({track:'school',classLevel:'SS 2',department:'Science',boards:['JAMB'],chosen:{Class:['Mathematics']}}),/exam does not match/);
 assert.throws(()=>validateAndBuildSetup({track:'school',classLevel:'SS 3',chosen:{Class:['Mathematics']}}),/department/);
 assert.throws(()=>validateAndBuildSetup({track:'school',classLevel:'SS 2',department:'Science',chosen:{Class:['Yoruba']}}),/Choose subjects/);
});
test('JSS stores class-only/optional BECE intent without a false supported mock board',()=>{
 const x=validateAndBuildSetup({track:'school',classLevel:'JSS 3',boards:['BECE'],chosen:{Class:['Basic Science'],BECE:['Mathematics']}});
 assert.deepEqual(x.examBoards,[]);assert.equal(x.juniorExitPrep,true);assert.equal(x.studyEmailsEnabled,false);
});
test('free setup cap enforced before server post',()=>{
 assert.throws(()=>validateAndBuildSetup({track:'exam',boards:['WAEC'],chosen:{WAEC:['English Language','Mathematics','Physics','Chemistry','Biology','Further Mathematics','Agricultural Science','Computer Science','Geography','Economics']}}),/at most 9/);
});
test('password and email validation matches signup route minimum',()=>{
 assert.equal(passwordOkay('Aa1!aa'),true);assert.equal(passwordOkay('abcdef'),false);
 assert.equal(validEmail('test@example.com'),true);assert.equal(validEmail('invalid'),false);
});
test('onboarding cannot be bypassed via malformed profile or incomplete flag',()=>{
 assert.equal(requiresLearningSetup({role:'admin'}),false);
 assert.equal(requiresLearningSetup({onboardingCompleted:true,learningMode:'exam',subjects:[]}),true);
 assert.equal(requiresLearningSetup({onboardingCompleted:true,learningMode:'exam',subjects:['Physics']}),true);
 assert.equal(requiresLearningSetup({onboardingCompleted:true,learningMode:'exam',examBoards:['JAMB'],subjects:['English Language','Physics','Chemistry','Mathematics']}),false);
});
