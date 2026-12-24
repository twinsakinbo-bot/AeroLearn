/** The saved subject names must match main e19e974 (lib/constants.ts,
 * lib/learner-profile.ts and mock-subject-catalog.ts). IBASS display labels
 * remain intact; unsupported names cannot silently disappear at signup. */
export type Board='JAMB'|'WAEC'|'NECO'|'BECE';
export type Department='Science'|'Art'|'Commercial';
export type Setup={track:'school'|'exam';classLevel?:string;department?:Department;boards?:Board[];chosen?:Record<string,string[]>;studyEmailsEnabled?:boolean};
export const validClasses=['JSS 1','JSS 2','JSS 3','SS 1','SS 2','SS 3'];
export const departmentSubjects:Record<Department,string[]>={
 Science:['English Language','Mathematics','Physics','Chemistry','Biology','Further Mathematics','Agricultural Science','Computer Science','Geography','Civic Education'],
 Art:['English Language','Mathematics','Literature-in-English','Government','History','Christian Religious Studies','Islamic Religious Studies','Yoruba','Igbo','Hausa','Fine Art','Music','Civic Education'],
 Commercial:['English Language','Mathematics','Economics','Accounting','Commerce','Government','Civic Education','Geography','Computer Science','Yoruba']};
export const junior=['English Language','Mathematics','Basic Science','Basic Technology','Social Studies','Civic Education','Agricultural Science','French Language','CRS / IRK','Creative Arts','Computer Studies','Physical & Health Education','Yoruba'];
export const senior=['English Language','Mathematics','Physics','Chemistry','Biology','Further Mathematics','Agricultural Science','Computer Science','Geography','Economics','Accounting','Commerce','Government','Civic Education','Literature-in-English','History','Christian Religious Studies','Islamic Religious Studies','French Language','Fine Art','Music','Yoruba','Igbo','Hausa'];
export const officialJamb=['Use of English','Agriculture science','Arabic','Art','Biology','Chemistry','Christian religious studies','Commerce','Computer studies','Economics','French','Geography','Government','Hausa','History','Home-Economics','Igbo','Islamic-Studies','Literature-In-English','Mathematics','Music','Physics','Physical and Health Education','Principles of Accounts','Yoruba'];
const aliases:Record<string,string>={'Use of English':'English Language','Agriculture science':'Agricultural Science','Art':'Fine Art','Christian religious studies':'Christian Religious Studies','Computer studies':'Computer Science','French':'French Language','Islamic-Studies':'Islamic Religious Studies','Literature-In-English':'Literature-in-English','Physical and Health Education':'Physical & Health Education','Principles of Accounts':'Accounting'};
export function canonicalSubject(label:string):string|null{const canonical=aliases[label]||label;return junior.includes(canonical)||senior.includes(canonical)?canonical:null;}
export function visibleBoards(s:Setup):Board[]{return s.track==='exam'?['JAMB','WAEC','NECO']:s.classLevel==='SS 3'?['WAEC','NECO']:s.classLevel==='JSS 3'?['BECE']:[];}
export function groups(s:Setup):string[]{const boards=[...new Set(s.boards||[])].filter(b=>visibleBoards(s).includes(b));return s.track==='school'?['Class',...boards]:boards;}
export function subjectsForGroup(s:Setup,g:string):string[]{return g==='JAMB'?officialJamb:g==='BECE'||(g==='Class'&&s.classLevel?.startsWith('JSS'))?junior:g==='Class'&&s.department?departmentSubjects[s.department]:senior;}
export function validateAndBuildSetup(s:Setup){
 if(!['exam','school'].includes(s.track))throw new Error('Choose your learning track.');
 if(s.track==='school'&&!validClasses.includes(s.classLevel||''))throw new Error('Choose your school class.');
 if(s.track==='school'&&s.classLevel?.startsWith('SS')&&(!s.department||!departmentSubjects[s.department]))throw new Error('Choose your department.');
 const gs=groups(s);if(!gs.length)throw new Error('Choose at least one exam.');
 if((s.boards||[]).some(b=>!visibleBoards(s).includes(b)))throw new Error('An exam does not match your class or study track.');
 const picked:Record<string,string[]>={};
 for(const g of gs){const selections=[...new Set(s.chosen?.[g]||[])];const options=subjectsForGroup(s,g);if(!selections.length||selections.some(v=>!options.includes(v)))throw new Error('Choose subjects for '+g+'.');if(g==='JAMB'&&(selections.length!==4||!selections.includes('Use of English')))throw new Error('JAMB needs Use of English and three electives.');
 const mapped=selections.map(canonicalSubject);if(mapped.some(v=>!v))throw new Error('Some subjects are not supported by the current AeroLearn backend. Please choose a supported subject or contact support.');
 picked[g]=[...new Set(mapped as string[])];if(g==='JAMB'&&picked[g].length!==4)throw new Error('Choose four different subjects.');}
 const subjects=[...new Set(Object.values(picked).flat())];const examBoards=gs.filter(b=>['JAMB','WAEC','NECO'].includes(b)) as Exclude<Board,'BECE'>[];
 const limit=s.track==='exam'&&examBoards.length===1&&examBoards[0]==='JAMB'?4:9;
 if(subjects.length>limit)throw new Error('This setup supports at most '+limit+' saved subjects. Reduce the number of subjects.');
 const subjectsByBoard=Object.fromEntries(examBoards.map(b=>[b,picked[b]]));
 return {learningMode:s.track,schoolName:'',classLevel:s.track==='school'?s.classLevel||'':'',department:s.track==='school'&&s.classLevel?.startsWith('SS')?s.department||'':'',examType:s.track==='exam'?examBoards[0]||'':'',examBoards,juniorExitPrep:s.track==='school'&&s.classLevel==='JSS 3'&&gs.includes('BECE'),subjects,subjectsByBoard,studyEmailsEnabled:s.studyEmailsEnabled===true};
}
export function passwordOkay(v:string){return v.length>=6&&/[A-Z]/.test(v)&&/[a-z]/.test(v)&&/[0-9]/.test(v)&&/[^A-Za-z0-9]/.test(v);}
export function validEmail(v:string){return v.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);}
export function requiresLearningSetup(p:Record<string,any>|null){if(p?.role==='admin')return false;if(!p||p.onboardingCompleted!==true||!['school','exam','self_learning'].includes(p.learningMode)||!Array.isArray(p.subjects)||!p.subjects.some((x:unknown)=>typeof x==='string'&&!!x.trim()))return true;if(p.learningMode==='school'&&!p.classLevel)return true;if(p.learningMode==='exam'&&!p.examType&&!(Array.isArray(p.examBoards)&&p.examBoards.some((x:string)=>['JAMB','WAEC','NECO'].includes(x))))return true;return false;}
