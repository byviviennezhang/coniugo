import test from "node:test";
import assert from "node:assert/strict";
import { defaultSettings, makeCards } from "../src/data.mjs";
import { reviewCard } from "../src/scheduler.mjs";
import { automaticPlan, newStudySession, refreshStudySession, normalizeSettings, validSettings } from "../src/study.mjs";
const now = Date.parse("2026-10-27T18:00:00Z");
const settings = normalizeSettings(defaultSettings);
function grade(events, progress, card, again = false, at = now) {
  events.push({ id: "variety-"+events.length, cardId: card.id, again, at: new Date(at).toISOString() });
  progress[card.id] = reviewCard(progress[card.id], again, new Date(at));
}
const fresh = (plan,progress) => plan.queue.filter(c => !progress[c.id]);
const distinct = cards => [...new Set(cards.map(c=>c.verb))];
test("three means three distinct new verbs, each with one tense group; old form preference cannot reduce it", () => {
  const s = { ...settings, newPerDay: 3 };
  const plan = automaticPlan(s,[],{},now);
  assert.equal(plan.newVerbLimit,3);assert.equal(plan.queue.length,18);
  assert.deepEqual(distinct(plan.queue),['essere','avere','parlare']);
  assert.ok(plan.queue.every(c=>c.tense==='presente'));
});
test("finite sessions, partial answers, reload and offline duplicates cannot introduce a fourth verb", () => {
  const events=[],progress={};
  let session=newStudySession(settings,events,progress,now);
  const all=[];
  for(let i=0;i<18;i++){
    const card=session.queue[0];assert.ok(card);all.push(card);
    grade(events,progress,card,i%4===0);
    session.done++;session.queue.shift();
    session=refreshStudySession(JSON.parse(JSON.stringify(session)),settings,[...events,...events],progress,now+1000,false);
  }
  assert.deepEqual(distinct(all),['essere','avere','parlare']);
  const before=JSON.stringify({events,progress});
  const plan=automaticPlan(settings,[...events,...events],progress,now+60000);
  assert.equal(plan.introducedToday,18);assert.equal(plan.novelToday,3);assert.equal(plan.room,0);
  assert.equal(fresh(newStudySession(settings,events,progress,now+60000),progress).length,0);
  assert.equal(JSON.stringify({events,progress}),before);
});
test("tomorrow rotates to the next three verbs and never catches up missed days", () => {
  const events=[],progress={};
  for(const c of automaticPlan(settings,[],{},now).queue)grade(events,progress,c);
  for(const offset of [86400000,7*86400000]){
    const cards=fresh(automaticPlan(settings,events,progress,now+offset,100),progress);
    assert.equal(cards.length,18);assert.deepEqual(distinct(cards.filter(c=>!['essere','avere','parlare'].includes(c.verb))),['credere','partire','finire']);
  }
});
test("the requested three-verb allowance works with a large old passed or failed backlog, due work first", () => {
  for(const again of [false,true]){
    const events=[],progress={},old=makeCards(defaultSettings);
    for(const v of defaultSettings.verbs)for(const c of old.filter(c=>c.verb===v).slice(0,11))grade(events,progress,c,again,now-86400000);
    const before=JSON.stringify({events,progress});
    const plan=automaticPlan({...settings,priorityVerbs:['partire']},events,progress,now,100);
    assert.ok(plan.load>12);assert.equal(plan.room,18);
    assert.deepEqual(distinct(fresh(plan,progress).filter(c=>!defaultSettings.verbs.includes(c.verb))),['finire','andare','fare']);
    assert.ok(plan.queue.slice(0,4).every(c=>progress[c.id]));
    assert.equal(plan.queue.filter(c=>progress[c.id]).length,55);
    assert.equal(JSON.stringify({events,progress}),before);
    for(const c of fresh(plan,progress))grade(events,progress,c,again);
    assert.equal(automaticPlan(settings,events,progress,now,100).room,0);
  }
});
test("every whole-number pace through 30 is adjustable, and changing it never resets introductions", () => {
  for(const n of Array.from({length:31},(_,n)=>n)){
    const s={...settings,newVerbsPerDay:n};assert.ok(validSettings(s));
    assert.equal(distinct(automaticPlan(s,[],{},now,200).queue).length,n);
  }
  const events=[],progress={};
  for(const c of automaticPlan({...settings,newVerbsPerDay:1},[],{},now).queue)grade(events,progress,c);
  assert.equal(automaticPlan({...settings,newVerbsPerDay:0},events,progress,now).room,0);
  const raised=automaticPlan(settings,events,progress,now);
  assert.deepEqual(distinct(fresh(raised,progress)),['avere','parlare']);
  assert.equal(raised.room,12);
  for(const n of [-1, 3.5, 31, 99, "30", null]) {
    assert.equal(validSettings({...settings,newVerbsPerDay:n}),false);
    assert.equal(normalizeSettings({...settings,newVerbsPerDay:n}).newVerbsPerDay,3);
  }
  const {newVerbsPerDay,...legacy}=settings;assert.equal(normalizeSettings(legacy).newVerbsPerDay,3);
});
test("priority, selected persons and unsupported forms do not turn three verbs into three cards", () => {
  const plan=automaticPlan({...settings,priorityVerbs:['cucinare'],people:[1],tenses:['imperativo']},[],{},now);
  assert.deepEqual(distinct(plan.queue),['cucinare','essere','avere']);
  assert.equal(plan.queue.length,3);
  assert.ok(plan.queue.every(c=>c.person===1&&c.tense==='imperativo'));
});

test("30 new verbs can span six finite sessions without a 31st, across reloads and duplicate sync", () => {
  const s={...settings,newVerbsPerDay:30},events=[],progress={},seen=[];
  for(let batch=0;batch<6;batch++){
    let session=newStudySession(s,events,progress,now);
    assert.equal(session.queue.length,30);
    for(let answer=0;answer<30;answer++){
      const card=session.queue[0];assert.ok(card);assert.equal(progress[card.id],undefined);
      seen.push(card);grade(events,progress,card,answer%5===0);
      session.done++;session.queue.shift();
      session=refreshStudySession(JSON.parse(JSON.stringify(session)),s,[...events,...events],progress,now+1000,false);
    }
    assert.equal(session.queue.length,0);
  }
  assert.equal(seen.length,180);assert.equal(distinct(seen).length,30);
  const exhausted=automaticPlan(s,events,progress,now+60000,200);
  assert.equal(exhausted.room,0);assert.equal(exhausted.novelToday,30);
  const before=JSON.stringify({events,progress});
  assert.equal(automaticPlan({...s,newVerbsPerDay:3},events,progress,now+60000,200).room,0);
  assert.equal(JSON.stringify({events,progress}),before);
});
