import test from 'node:test';
import assert from 'node:assert/strict';
import {verbs,makeCards,defaultSettings} from '../src/data.mjs';
import {reviewCard} from '../src/scheduler.mjs';
import {mixVerbs,rotationMemory,rememberCard} from '../src/rotation.mjs';
import {automaticPlan,newStudySession,newPracticeSession,answerPractice,refreshStudySession} from '../src/study.mjs';
const now=Date.parse('2026-11-15T18:00:00Z');
const distinct=cards=>new Set(cards.map(c=>c.verb));
function review(events,progress,c,at=now,again=false){events.push({id:'rotation-'+events.length,cardId:c.id,at:new Date(at).toISOString(),again});progress[c.id]=reviewCard(progress[c.id],again,new Date(at));}

test('forms alternate between available verbs instead of clumping by lemma',()=>{
 const cards=makeCards({...defaultSettings,verbs:['essere','avere','parlare'],tenses:['presente']});
 const mixed=mixVerbs(cards);
 assert.equal(distinct(mixed.slice(0,3)).size,3);
 assert.equal(mixed.length,cards.length);assert.equal(new Set(mixed.map(c=>c.id)).size,cards.length);
 assert.ok(mixed.slice(1).every((c,i)=>c.verb!==mixed[i].verb));
});
test('a review-heavy round includes all three daily novel verbs early, without changing FSRS or adding a fourth',()=>{
 const events=[],progress={};
 for(const c of makeCards(defaultSettings))review(events,progress,c,now-3*86400000);
 const before=JSON.stringify({events,progress}),session=newStudySession(defaultSettings,events,progress,now);
 assert.equal(session.queue.length,30);
 const novel=session.queue.filter(c=>!progress[c.id]);
 assert.equal(novel.length,3);assert.deepEqual([...distinct(novel)],['finire','andare','fare']);
 assert.ok(session.queue.slice(0,4).every(c=>progress[c.id]));
 assert.ok([4,9,14].every(i=>!progress[session.queue[i].id]));
 assert.equal(JSON.stringify({events,progress}),before);
 for(const c of session.queue){review(events,progress,c);session.rotation=rememberCard(session.rotation,c);session.seen.push(c.id);}
 const next=newStudySession(defaultSettings,events,progress,now+60000,session);
 assert.ok(next.queue.every(c=>!session.seen.includes(c.id)));
 const known=new Set(events.map(e=>e.cardId.split(':')[0]));
 assert.ok(next.queue.every(c=>known.has(c.verb)));
 assert.equal(automaticPlan(defaultSettings,events,progress,now+60000).novelToday,3);
});
test('practice rotates across at least three rounds and reloads before recycling earlier verbs',()=>{
 const cards=makeCards({...defaultSettings,verbs:verbs.slice(0,70).map(v=>v.id),tenses:['presente'],people:[0]});
 const progress=Object.fromEntries(cards.map(c=>[c.id,{state:2,due:new Date(now+86400000).toISOString(),last_review:new Date(now-86400000).toISOString(),lastRating:3}]));
 const s={...defaultSettings,tenses:['presente'],people:[0]},before=JSON.stringify(progress),rounds=[];let previous=null;
 for(let batch=0;batch<3;batch++){
  let session=newPracticeSession(s,progress,now,previous);assert.equal(session.queue.length,30);assert.equal(distinct(session.queue).size,30);
  rounds.push([...session.queue]);
  while(session.queue.length)session=answerPractice(session,false);
  previous=JSON.parse(JSON.stringify(session));
 }
 assert.equal(distinct([...rounds[0],...rounds[1]]).size,60);
 const used=new Set([...rounds[0],...rounds[1]].map(c=>c.verb));
 assert.ok(rounds[2].slice(0,10).every(c=>!used.has(c.verb)));
 assert.equal(JSON.stringify(progress),before);
 assert.ok(previous.rotation.cards.length<=300);assert.ok(previous.rotation.verbs.length<=60);
});
test('answer-by-answer refresh keeps introductions at their positions in a review-heavy round',()=>{
 const events=[],progress={};
 for(const c of makeCards(defaultSettings))review(events,progress,c,now-3*86400000);
 const original=new Set(events.map(e=>e.cardId.split(':')[0]));
 let session=newStudySession(defaultSettings,events,progress,now);const novel=[];
 for(let i=0;i<30&&session.queue.length;i++){
  const c=session.queue[0];if(!original.has(c.verb))novel.push({verb:c.verb,position:i});
  review(events,progress,c,now+i*1000);
  session={...session,queue:session.queue.slice(1),done:session.done+1,seen:[...session.seen,c.id],rotation:rememberCard(session.rotation,c)};
  session=refreshStudySession(session,defaultSettings,events,progress,now+i*1000,false);
 }
 assert.deepEqual(novel.map(c=>c.position),[4,9,14]);
 assert.equal(new Set(novel.map(c=>c.verb)).size,3);
 assert.equal(session.done,30);
});
test('an old clumped practice session migrates while preserving its active card and answered count',()=>{
 const cards=makeCards({...defaultSettings,verbs:verbs.slice(0,40).map(v=>v.id),tenses:['presente']});
 const progress=Object.fromEntries(cards.map(c=>[c.id,{state:2,due:new Date(now+86400000).toISOString(),lastRating:3}]));
 const old={practice:true,queue:cards.slice(0,30),seen:[],done:0,good:0,again:0,total:30,startedAt:new Date(now).toISOString()};
 const migrated=refreshStudySession(old,{...defaultSettings,tenses:['presente']},[],progress,now);
 assert.equal(migrated.queue[0].id,old.queue[0].id);assert.equal(migrated.done,0);
 assert.equal(distinct(migrated.queue).size,30);assert.notEqual(migrated.queue[1].verb,migrated.queue[0].verb);
});
test('manual sessions stay within the chosen verbs, tenses and people',()=>{
 const s={...defaultSettings,studyMode:'custom',verbs:['andare','venire'],tenses:['imperfetto'],people:[0,1]};
 const session=newStudySession(s,[],{},now);
 assert.equal(session.queue.length,4);assert.equal(distinct(session.queue.slice(0,2)).size,2);
 assert.ok(session.queue.every(c=>s.verbs.includes(c.verb)&&c.tense==='imperfetto'&&s.people.includes(c.person)));
});
test('rotation history stays local session metadata and falls back safely for legacy sessions',()=>{
 const card=makeCards({...defaultSettings,tenses:['presente'],people:[0]})[0];
 const memory=rotationMemory({seen:[card.id]});assert.deepEqual(memory.cards,[card.id]);assert.deepEqual(memory.verbs,[card.verb]);
 const again=rememberCard(memory,card);assert.deepEqual(again.cards,[card.id]);assert.equal(again.verbs.length,2);
});
