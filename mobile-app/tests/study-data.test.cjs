const test=require('node:test'),assert=require('node:assert/strict');
const lib=require('../src/backend/study-data.ts');
const user='synthetic-A',other='synthetic-B';
const own=(data,created_at)=>({id:'fixture-'+Math.random(),data:{userId:user,...data},created_at});
test('WAT Monday boundary and other-user exclusion',()=>{
 const start=lib.weekStartWat(Date.parse('2026-12-20T23:30:00Z'));
 assert.equal(new Date(start).toISOString(),'2026-12-20T23:00:00.000Z');
 const rows=[own({totalQuestions:8,score:6,createdAt:'2026-12-20T22:59:59Z'}),own({totalQuestions:4,score:3,createdAt:{__ts:{s:Date.parse('2026-12-20T23:00:00Z')/1000,n:0}}}),own({totalQuestions:5,score:2},'2026-12-21T23:01:00Z'),own({userId:other,totalQuestions:100,score:100},'2026-12-21T23:01:00Z')];
 const got=lib.chartByWeek(rows,user,start);
 assert.deepEqual(got,{vals:[4,5,0,0,0,0,0],attempted:9,correct:5,quizzes:2,accuracy:56});
});
test('Saved subjects only, minimum sample, clamped score',()=>{
 const rows=[own({subject:'MATHEMATICS',totalQuestions:3,score:99}),own({subject:'Physics',totalQuestions:5,score:1}),own({subject:'Economics',totalQuestions:100,score:0}),own({userId:other,subject:'Physics',totalQuestions:20,score:20})];
 const got=lib.focusRows(rows,user,['Mathematics','Physics','Chemistry']);
 assert.equal(got.find(x=>x.subject==='Mathematics').status,'Not enough answers');
 assert.equal(got.find(x=>x.subject==='Mathematics').correct,3);
 assert.equal(got.find(x=>x.subject==='Physics').status,'Needs work');
 assert.equal(got.find(x=>x.subject==='Physics').attempted,5);
 assert(!got.some(x=>x.subject==='Economics'));
 assert.equal(got.find(x=>x.subject==='Chemistry').attempted,0);
});
test('Track scoping and fail-closed unknown profile',()=>{
 assert.deepEqual(lib.lessonTracks({learningMode:'school',classLevel:'JSS2',examBoards:['WAEC']}),['JSS 2']);
 assert.deepEqual(lib.lessonTracks({learningMode:'school',classLevel:'SS 3',examBoards:['JAMB','WAEC','NECO']}),['SS 3','JAMB','WAEC']);
 assert.deepEqual(lib.lessonTracks({learningMode:'exam',examBoards:['NECO']}),['WAEC']);
 assert.deepEqual(lib.lessonTracks({learningMode:'exam',examType:'JAMB'}),['JAMB']);
 assert.deepEqual(lib.lessonTracks({learningMode:'school',classLevel:'bogus'}),[]);
 assert.deepEqual(lib.lessonTracks({classLevel:'SS 3'}),[]);
});
test('timetable reads exact web shape, 12h and 24h conversion',()=>{
 assert.equal(lib.time24('3:00 PM'),'15:00');
 assert.equal(lib.timeForWeb('00:00'),'12:00 AM');
 assert.equal(lib.parseMinutes('12:00 PM'),720);
 assert.equal(lib.parseMinutes('99:10'),null);
 const slot={subject:'Physics',day:'Monday',time:'3:00 PM',duration:1};
 assert.deepEqual(lib.readTimetable([slot]),[slot]);
 assert.equal(lib.readTimetable([{...slot,duration:0.1}]),null);
 assert.equal(lib.readTimetable([{...slot,time:'11:55 PM'}]),null);
});
test('timetable update rejects stale keys, overlaps and unselected subjects',()=>{
 const a={subject:'Physics',day:'Monday',time:'3:00 PM',duration:1},b={subject:'Mathematics',day:'Monday',time:'4:00 PM',duration:0.5};
 assert.throws(()=>lib.applySlot([a,b],0,'stale',{...a,time:'9:00 AM'},['Physics','Mathematics']),/changed/);
 assert.throws(()=>lib.applySlot([a,b],0,lib.slotKey(a),{...a,time:'4:15 PM'},['Physics','Mathematics']),/overlaps/);
 assert.throws(()=>lib.applySlot([a,b],null,null,{...a,subject:'History',day:'Tuesday'},['Physics','Mathematics']),/saved subject/);
 assert.deepEqual(lib.applySlot([a,b],0,lib.slotKey(a),null,['Physics','Mathematics']),[b]);
 const c={...a,time:'9:00 AM'};assert.deepEqual(lib.applySlot([a,b],0,lib.slotKey(a),c,['Physics','Mathematics']),[b,c]);
});
test('published notes content remains text and unknown structures ignored',()=>{
 assert.deepEqual(lib.noteContent([{type:'heading',content:'Definition'}, {type:'paragraph',content:'Voltage is energy per charge.'},{type:'unknown',content:5}]),['Definition','Voltage is energy per charge.']);
 assert.deepEqual(lib.noteContent('A note'),['A note']);
 assert.deepEqual(lib.noteContent(null),[]);
});
