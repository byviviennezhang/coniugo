import test from 'node:test';import assert from 'node:assert/strict';
import {verbs,verbById,answersFor,makeCards,defaultSettings,checkAnswer,tenses} from '../src/data.mjs';
import {reviewCard,makeSession,nextQueue,refreshSession,eligibleForPractice} from '../src/scheduler.mjs';
test('A2 starter pack has 90 independent, stable card identities',()=>{const c=makeCards(defaultSettings);assert.equal(c.length,90);assert.equal(new Set(c.map(c=>c.id)).size,90);assert.deepEqual(verbs.slice(0,5).map(v=>v.id),defaultSettings.verbs);});
test('irregular forms, spelling and accents are retained',()=>{const cases=[['essere','imperfetto',3,'eravamo'],['fare','imperfetto',0,'facevo'],['bere','futuro',0,'berrò'],['bere','condizionale',5,'berrebbero'],['mangiare','futuro',0,'mangerò'],['finire','presente',0,'finisco'],['capire','congiuntivo',5,'capiscano'],['dare','presente',2,'dà'],['dire','imperativo',1,'di’'],['volere','imperativo',1,'vogli'],['svegliarsi','presente',0,'mi sveglio'],['svegliarsi','imperativo',1,'svegliati']];for(const [v,t,p,f] of cases)assert.ok(answersFor(verbById[v],t,p).includes(f),`${v}:${t}:${p}`);});
test('compound forms include auxiliary, gender and reflexive agreement',()=>{assert.deepEqual(answersFor(verbById.andare,'passato',0),['sono andato','sono andata']);assert.deepEqual(answersFor(verbById.andare,'passato',3),['siamo andati','siamo andate']);assert.deepEqual(answersFor(verbById.svegliarsi,'passato',0),['mi sono svegliato','mi sono svegliata']);assert.deepEqual(answersFor(verbById.perdere,'passato',2),['ha perso','ha perduto']);});
test('answer check tolerates subject, case and apostrophe style but preserves accents',()=>{assert.equal(checkAnswer({answers:['è']},'Lei è'),true);assert.equal(checkAnswer({answers:['è']},'e'),false);assert.equal(checkAnswer({answers:['va’','vai']},"va'"),true);assert.equal(checkAnswer({answers:['ho parlato']},'io HO PARLATO.'),true);assert.equal(checkAnswer({answers:['ho parlato']},'parlato'),false);});
test('unsupported commands are omitted rather than invented',()=>{assert.equal(makeCards({verbs:['potere','dovere'],tenses:['imperativo'],people:[0,1,2,3,4,5]}).length,0);});
test('FSRS survives serialization and preserves half of mature stability on a lapse',()=>{const now=new Date('2026-10-23T16:00:00Z');const first=reviewCard(null,false,now);assert.equal(first.reps,1);const second=reviewCard(first,false,new Date('2026-10-24T16:00:00Z'));assert.equal(second.reps,2);const mature={...second,state:2,stability:30,difficulty:5,last_review:'2026-10-01T00:00:00Z'};const again=reviewCard(mature,true,now);assert.ok(again.stability>=15);assert.equal(again.reps,3);});

test('due forms lead; failed and learning forms cannot fill sessions before due',()=>{
 const cards=makeCards(defaultSettings),now=Date.parse('2026-10-23T16:00:00Z');
 const progress={
  [cards[0].id]:{due:'2020-01-01',state:2,lastRating:3},
  [cards[1].id]:{due:'2099-01-01',state:3,lastRating:1,againCount:2},
  [cards[2].id]:{due:'2099-01-01',state:1,lastRating:3},
  [cards[3].id]:{due:'2099-01-01',state:2,lastRating:3,againCount:2}
 };
 const before=JSON.stringify(progress),q=makeSession(cards,progress,30,()=>0.5,now);
 assert.equal(q.length,30);assert.equal(q[0].id,cards[0].id);assert.equal(q[1].id,cards[3].id);
 assert.ok(!q.some(c=>[cards[1].id,cards[2].id].includes(c.id)));assert.equal(JSON.stringify(progress),before);
});
test('three other answers and one minute cannot return Again; exact FSRS deadline can',()=>{
 const [a,b,c,d,e]=makeCards(defaultSettings),now=Date.parse('2026-10-23T16:00:00Z');
 const failed=reviewCard(null,true,new Date(now)),progress={[a.id]:failed};
 assert.equal(Date.parse(failed.due)-now,15*60*1000);
 assert.deepEqual(nextQueue([b,c,d,e],a,true,progress,now).map(c=>c.id),[b.id,c.id,d.id,e.id]);
 assert.equal(makeSession([a],progress,30,()=>0.5,now+60000).length,0);
 assert.equal(makeSession([a],progress,30,()=>0.5,Date.parse(failed.due)-1).length,0);
 assert.equal(makeSession([a],progress,30,()=>0.5,Date.parse(failed.due)).length,1);
});
test('session resume removes old count-based retries without altering reviews',()=>{
 const [a,b]=makeCards(defaultSettings),now=Date.parse('2026-10-23T16:00:00Z');
 const progress={[a.id]:reviewCard(null,true,new Date(now))},before=JSON.stringify(progress);
 let session=refreshSession({queue:[{...a,isRetry:true},b],done:1},progress,now+60000);
 assert.deepEqual(session.queue.map(c=>c.id),[b.id]);assert.equal(session.pending[0].id,a.id);
 assert.equal(JSON.stringify(progress),before);
 session=refreshSession(session,progress,Date.parse(progress[a.id].due));
 assert.deepEqual(session.queue.map(c=>c.id),[b.id,a.id]);assert.equal(session.pending.length,0);
});
test('an updated FSRS deadline supersedes a stale in-session deadline',()=>{
 const [a]=makeCards(defaultSettings),now=Date.parse('2026-10-23T16:00:00Z');
 const first=reviewCard(null,true,new Date(now)),later=reviewCard(first,true,new Date(now+5*60*1000));
 assert.equal(eligibleForPractice(a,{[a.id]:later},Date.parse(first.due)),false);
 const session=refreshSession({queue:[],pending:[a]}, {[a.id]:later},Date.parse(first.due));assert.equal(session.queue.length,0);
 assert.equal(eligibleForPractice(a,{[a.id]:{lastRating:1,state:3}},now),false);
});
