const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const source=fs.readFileSync(require('node:path').join(__dirname,'../src/screens/connected-study.tsx'),'utf8');
test('study routes match live website, with community instead of notes or leaderboard',()=>{
 const routeBlock=source.slice(source.indexOf('export const connectedStudyScreens:'));
 assert.deepEqual([...routeBlock.matchAll(/id:'([^']+)'/g)].map(m=>m[1]),['progress','weak-topics','timetable','timetable-edit','calendar-sync','downloads','challenges','community']);
 assert.doesNotMatch(source,/go\('(?:notes|note-detail|leaderboard)'/);
 assert.match(source,/path="\/app\/community"/);
 assert.match(source,/path="\/app\/downloads"/);
 assert.match(source,/path="\/app\/challenges"/);
});
test('community only reads saved friend IDs and selected display names, not other private profiles',()=>{
 const section=source.slice(source.indexOf('function friendIds'),source.indexOf('export const connectedStudyScreens:'));
 assert.match(section,/profile\.friends\.filter/);
 assert.match(section,/\.slice\(0,50\)/);
 assert.match(section,/if\(!ids\.length\)return \[\]/);
 assert.match(section,/\.from\('public_profiles'\)\.select\('id,displayName:data->>displayName'\)\.in\('id',ids\)\.limit\(ids\.length\)/);
 assert.match(section,/ids\.includes\(row\.id\)/);
 assert.doesNotMatch(section,/\.from\('users'\)/);
});
