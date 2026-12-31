import test from 'node:test';
import assert from 'node:assert/strict';
import { answersFor, verbById, defaultSettings, makeCards } from '../src/data.mjs';
import { levels, settingsForLevel } from '../src/levels.mjs';
import { normalizeSettings, validSettings, automaticPlan, newStudySession } from '../src/study.mjs';
import { reviewCard } from '../src/scheduler.mjs';
const now=Date.parse('2026-10-27T18:00:00Z');
function grade(events,progress,c,at=now,again=false){events.push({id:'level-'+events.length,cardId:c.id,at:new Date(at).toISOString(),again});progress[c.id]=reviewCard(progress[c.id],again,new Date(at));}
const ready=(at=now-86400000)=>{const events=[],progress={};for(const c of makeCards(defaultSettings))grade(events,progress,c,at);return {events,progress};};
test('B1 compounds use the correct auxiliaries, accents, gender and reflexive positions',()=>{
 const cases=[['parlare','trapassato',0,['avevo parlato']],['finire','anteriore',0,['avrò finito']],['andare','trapassato',1,['eri andato','eri andata']],['svegliarsi','trapassato',3,['ci eravamo svegliati','ci eravamo svegliate']],['lavarsi','anteriore',2,['si sarà lavato','si sarà lavata']],['essere','anteriore',5,['saranno stati','saranno state']]];
 for(const [v,t,p,expected] of cases)assert.deepEqual(answersFor(verbById[v],t,p),expected);
 assert.deepEqual(answersFor(verbById.abbandonar,'trapassato',0),[]);
 assert.deepEqual(answersFor(verbById.accadere,'anteriore',0),[]);
 assert.ok(answersFor(verbById.accadere,'anteriore',2).includes('sarà accaduto'));
});
test('A2, B1 and Custom are independent from daily pace and manual/automatic verb choice',()=>{
 const custom=normalizeSettings({...defaultSettings,studyMode:'auto',level:'custom',tenses:['futuro','imperativo'],newVerbsPerDay:17});
 const b1=normalizeSettings(settingsForLevel(custom,'b1'));assert.equal(b1.level,'b1');assert.equal(b1.newVerbsPerDay,17);assert.equal(b1.studyMode,'auto');assert.deepEqual(b1.tenses,levels.b1.tenses);assert.equal(validSettings(b1),true);
 const back=normalizeSettings(settingsForLevel(b1,'custom'));assert.deepEqual(back.tenses,custom.tenses);
 const chosen={...b1,studyMode:'custom',verbs:['andare'],tenses:['trapassato'],level:'custom',people:[1]};
 assert.deepEqual(newStudySession(chosen,[],{},now).queue.map(c=>c.id),['andare:trapassato:1']);
 assert.equal(normalizeSettings({...defaultSettings,tenses:['futuro']}).level,'custom');
 for(const level of ['b2','__proto__'])assert.equal(validSettings({...b1,level}),false);
});
test('B1 introduces one new tense group on familiar verbs without exceeding the existing form budget or starving three new verbs',()=>{
 const s=normalizeSettings(settingsForLevel(defaultSettings,'b1')),{events,progress}=ready();
 const before=JSON.stringify({events,progress}),plan=automaticPlan(s,events,progress,now,1000),fresh=plan.queue.filter(c=>!progress[c.id]);
 assert.equal(fresh.length,18);assert.ok(plan.load>12);
 const known=new Set(defaultSettings.verbs),familiar=fresh.filter(c=>known.has(c.verb)),novel=fresh.filter(c=>!known.has(c.verb));
 assert.equal(familiar.length,6);assert.ok(familiar.every(c=>c.tense==='futuro'));
 assert.equal(new Set(novel.map(c=>c.verb)).size,3);assert.equal(novel.length,12);
 assert.equal(JSON.stringify({events,progress}),before);
 for(const c of familiar)grade(events,progress,c);
 const again=automaticPlan(s,[...events,...events],progress,now,1000);
 assert.ok(again.queue.filter(c=>!progress[c.id]).every(c=>!known.has(c.verb)));
});
test('B1 rotates future, conditional, commands and compound/subjunctive groups over successive days',()=>{
 const s=normalizeSettings({...settingsForLevel(defaultSettings,'b1'),newVerbsPerDay:1}),{events,progress}=ready();
 const encountered=new Set();
 for(let day=0;day<24;day++){
  const at=now+day*86400000,plan=automaticPlan(s,events,progress,at,10000),oldVerbs=new Set(events.map(e=>e.cardId.split(':')[0]));
  const fresh=plan.queue.filter(c=>!progress[c.id]);assert.ok(fresh.length<=6);
  assert.ok(new Set(fresh.filter(c=>!oldVerbs.has(c.verb)).map(c=>c.verb)).size<=1);
  for(const c of fresh){if(oldVerbs.has(c.verb))encountered.add(c.tense);grade(events,progress,c,at);}
 }
 for(const t of ['futuro','condizionale','imperativo','trapassato','congiuntivo','anteriore'])assert.ok(encountered.has(t),t);
});
test('pausing new verbs pauses new tense introductions too, and changing level filters reviews without losing history',()=>{
 const {events,progress}=ready();const c=makeCards({verbs:['andare'],tenses:['trapassato'],people:[0]})[0];grade(events,progress,c,now-86400000);
 const before=JSON.stringify({events,progress});const s=normalizeSettings({...defaultSettings,newVerbsPerDay:0});const plan=automaticPlan(s,events,progress,now,1000);
 assert.equal(plan.room,0);assert.ok(!plan.queue.some(x=>x.id===c.id));assert.ok(automaticPlan(settingsForLevel(s,"b1"),events,progress,now,1000).queue.some(x=>x.id===c.id));assert.equal(JSON.stringify({events,progress}),before);
});
