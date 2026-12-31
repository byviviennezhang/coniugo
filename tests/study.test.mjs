import test from "node:test";
import assert from "node:assert/strict";
import { defaultSettings, makeCards, verbs } from "../src/data.mjs";
import { reviewCard } from "../src/scheduler.mjs";
import { automaticPlan, newStudySession, refreshStudySession, normalizeSettings, validSettings, studyDay, nextStudyDay, continueStudySession, answerPractice, newPracticeSession } from "../src/study.mjs";

const now = Date.parse("2026-10-26T18:00:00Z");
const settings = { ...normalizeSettings(defaultSettings), newVerbsPerDay: 1 };
function grade(events, progress, card, again = false, at = now) {
  events.push({ id: `event-${events.length}`, cardId: card.id, again, at: new Date(at).toISOString() });
  progress[card.id] = reviewCard(progress[card.id], again, new Date(at));
}

test("automatic study starts with one small logical group, never all 90 starter forms", () => {
  const plan = automaticPlan(settings, [], {}, now);
  assert.equal(plan.queue.length, 6);
  assert.deepEqual(plan.queue.map(c => c.id), [0,1,2,3,4,5].map(p => `essere:presente:${p}`));
  assert.equal(plan.introducedToday, 0);
});

test("daily intake survives repeated sessions, serialization and duplicate/offline sync", () => {
  const events = [], progress = {}, cards = automaticPlan(settings, events, progress, now).queue;
  for (const card of cards) grade(events, progress, card);
  const before = JSON.stringify({ events, progress });
  for (let i = 0; i < 3; i++) {
    const plan = automaticPlan(settings, JSON.parse(JSON.stringify([...events, ...events])), JSON.parse(JSON.stringify(progress)), now + 60000);
    assert.equal(plan.introducedToday, 6); assert.equal(plan.queue.length, 0);
  }
  assert.equal(JSON.stringify({ events, progress }), before);
  const tomorrow = automaticPlan(settings, events, progress, now + 24 * 3600000);
  assert.equal(tomorrow.introducedToday, 0);
  assert.equal(tomorrow.queue.filter(c => !progress[c.id]).length, 6);
  assert.ok(tomorrow.queue.some(c => c.verb === "avere" && c.tense === "presente"));
  assert.ok(tomorrow.queue.some(c => c.verb === "essere" && c.tense === "passato"));
});

test("due reviews wait until their tense and person are selected again", () => {
  const events = [], progress = {};
  const old = makeCards({ verbs: ["bere"], tenses: ["futuro"], people: [5] })[0];
  grade(events, progress, old, true, now - 86400000);
  const s = { ...settings, tenses: ["imperativo"], people: [1] };
  const plan = automaticPlan(s, events, progress, now);
  assert.deepEqual(plan.queue.map(c => c.id), ["essere:imperativo:1"]);
  const restored = automaticPlan({...s, tenses:["futuro"], people:[5]},events,progress,now);
  assert.equal(restored.queue[0].id, old.id);
});

test("reviews lead while bounded novel intake remains visible despite an old backlog", () => {
  const events = [], progress = {}, cards = makeCards(defaultSettings);
  for (const card of cards.slice(0, 6)) grade(events, progress, card, true, now - 86400000);
  let plan = automaticPlan(settings, events, progress, now);
  assert.equal(plan.room, 6); assert.equal(plan.queue.length, 12);
  assert.ok(plan.queue.slice(0, 4).every(c => progress[c.id]));
  assert.equal(plan.queue.filter(c => progress[c.id]).length,6);
  const passedEvents = [], passedProgress = {};
  for (const card of cards.slice(0, 30)) grade(passedEvents, passedProgress, card, false, now - 86400000);
  plan = automaticPlan(settings, passedEvents, passedProgress, now);
  assert.equal(plan.room, 6); assert.ok(plan.queue.slice(0,4).every(c => passedProgress[c.id]));
  assert.ok(plan.queue.some(c => !passedProgress[c.id]));
  assert.ok(plan.queue.filter(c => passedProgress[c.id]).length >= 27);
});

test("Again cannot return at a card count or one-minute shortcut, but returns at its FSRS deadline", () => {
  const events = [], progress = {}, card = automaticPlan(settings, events, progress, now).queue[0];
  grade(events, progress, card, true);
  assert.equal(automaticPlan(settings, events, progress, now + 60000).queue.some(c => c.id === card.id), false);
  const deadline = Date.parse(progress[card.id].due);
  assert.equal(automaticPlan(settings, events, progress, deadline - 1).queue.some(c => c.id === card.id), false);
  assert.equal(automaticPlan(settings, events, progress, deadline).queue[0].id, card.id);
});

test("automatic progression reaches verbs beyond the five starters without adding them manually", () => {
  const events = [], progress = {};
  for (const card of makeCards(defaultSettings)) {
    grade(events, progress, card, false, now - 4 * 86400000);
    grade(events, progress, card, false, now - 3 * 86400000);
  }
  const plan = automaticPlan(settings, events, progress, now);
  const fresh = plan.queue.filter(c => !progress[c.id]);
  assert.equal(fresh.length, 6); assert.ok(fresh.every(c => c.verb === "finire" && c.tense === "presente"));
});

test("prioritized verbs, paused verbs, chosen tenses and person limits work without changing memory", () => {
  const s = { ...settings, priorityVerbs: ["andare"], tenses: ["presente"], people: [0, 1], pausedVerbs: ["essere"] };
  const plan = automaticPlan(s, [], {}, now);
  assert.deepEqual(plan.queue.map(c => c.id), ["andare:presente:0", "andare:presente:1"]);
  const paused = automaticPlan({ ...s, pausedVerbs: ["essere", "andare"] }, [], {}, now);
  assert.ok(paused.queue.every(c => c.verb === "avere"));
  assert.ok(verbs.length > 600);
});

test("custom mode retains exact manual selection and the automatic daily count still includes its introductions", () => {
  const s = { ...settings, studyMode: "custom", verbs: ["mangiare"], tenses: ["presente"], people: [0,1] };
  const session = newStudySession(s, [], {}, now);
  assert.equal(session.queue.length, 2); assert.ok(session.queue.every(c => c.verb === "mangiare"));
  const events = [], progress = {};
  for (const card of session.queue) grade(events, progress, card);
  const plan = automaticPlan(settings, events, progress, now);
  assert.equal(plan.room, 4); assert.equal(plan.queue.length, 4);
});

test("legacy migration preserves the active card only, never old unrestricted queues or review mutations", () => {
  const events = [], progress = {}, cards = makeCards(defaultSettings);
  for (const card of cards.slice(0, 20)) grade(events, progress, card);
  const before = JSON.stringify({ events, progress });
  const legacy = { queue: cards.slice(20, 40), pending: [], done: 10, startedAt: new Date(now - 1000).toISOString() };
  let migrated = refreshStudySession(legacy, settings, events, progress, now);
  assert.deepEqual(migrated.queue.map(c => c.id), [cards[20].id]);
  migrated = refreshStudySession(migrated, settings, events, progress, now);
  assert.equal(migrated.queue[0].id, cards[20].id);
  assert.equal(JSON.stringify({ events, progress }), before);
  grade(events, progress, cards[20]);
  migrated.queue.shift(); migrated.done++;
  migrated = refreshStudySession(migrated, settings, events, progress, now, false);
  assert.equal(migrated.queue.length, 0);
});

test("late sync drops already-reviewed new cards; quota cannot be reset by restarting a session", () => {
  const events = [], progress = {}, session = newStudySession(settings, events, progress, now);
  for (const card of session.queue) grade(events, progress, card, false, now + 1000);
  const resumed = refreshStudySession(JSON.parse(JSON.stringify(session)), settings, events, progress, now + 2000);
  assert.equal(resumed.queue.length, 0);
  assert.equal(newStudySession(settings, events, progress, now + 2000).queue.length, 0);
});

test("day boundary is consistent across devices and daylight-saving changes", () => {
  assert.equal(studyDay(Date.parse("2026-10-27T06:59:59Z")), "2026-10-26");
  assert.equal(studyDay(Date.parse("2026-10-27T07:00:00Z")), "2026-10-27");
  for (const time of ["2026-03-08T08:00:00Z", "2026-11-01T07:00:00Z"]) {
    const at = Date.parse(time), next = nextStudyDay(at);
    assert.notEqual(studyDay(next), studyDay(at)); assert.equal(studyDay(next - 1000), studyDay(at));
  }
});

test("legacy preferences migrate safely, new preference values are validated", () => {
  const { studyMode, newPerDay, priorityVerbs, pausedVerbs, ...legacy } = settings;
  assert.equal(validSettings(legacy), true); assert.equal(normalizeSettings(legacy).studyMode, "auto");
  assert.equal(validSettings({ ...settings, newPerDay: 500 }), false);
  assert.equal(validSettings({ ...settings, pausedVerbs: ["fake"] }), false);
  assert.equal(validSettings({ ...settings, tenses: ["__proto__"] }), false);
  assert.deepEqual(normalizeSettings({ ...legacy, priorityVerbs: "bad" }).priorityVerbs, []);
});

test("Continue permits immediate practice during an FSRS wait without changing any review or deadline", () => {
  const events = [], progress = {};
  for (const [i, card] of makeCards(defaultSettings).slice(0, 30).entries()) grade(events, progress, card, i % 3 === 0);
  const before = JSON.stringify({ events, progress });
  assert.equal(newStudySession(settings, events, progress, now + 60000).queue.length, 0);
  let session = continueStudySession(settings, events, progress, now + 60000);
  assert.equal(session.practice, true);
  assert.equal(session.queue.length, 30);
  const first = session.queue[0].id;
  session = answerPractice(session, true);
  session = refreshStudySession(JSON.parse(JSON.stringify(session)), settings, events, progress, now + 120000);
  assert.equal(session.done, 1); assert.equal(session.queue.length, 29);
  assert.ok(session.queue.every(c => c.id !== first));
  while (session.queue.length) session = answerPractice(session, false);
  assert.equal(session.done, 30); assert.equal(session.again, 1);
  assert.ok(continueStudySession(settings, events, progress, now + 180000, session).queue.length);
  assert.equal(JSON.stringify({ events, progress }), before);
});

test("Continue prioritizes real scheduled reviews as soon as due, and retains normal new-card intake", () => {
  const fresh = continueStudySession(settings, [], {}, now);
  assert.equal(fresh.practice, undefined); assert.equal(fresh.queue.length, 6);
  const events = [], progress = {}, card = fresh.queue[0];
  for (const c of fresh.queue) grade(events, progress, c, true);
  const deadline = Date.parse(progress[card.id].due), before = JSON.stringify({ events, progress });
  assert.equal(continueStudySession(settings, events, progress, deadline - 1).practice, true);
  const due = continueStudySession(settings, events, progress, deadline);
  assert.equal(due.practice, undefined); assert.equal(due.queue.length, 6);
  assert.ok(due.queue.every(c => Date.parse(progress[c.id].due) <= deadline));
  assert.equal(JSON.stringify({ events, progress }), before);
});

test("extra practice respects chosen forms, paused verbs and custom selection and survives sync", () => {
  const progress = {}, events = [];
  for (const c of makeCards(defaultSettings)) grade(events, progress, c);
  const s = { ...settings, tenses: ["presente"], people: [1], pausedVerbs: ["essere"] };
  let session = newPracticeSession(s, progress, now);
  assert.equal(session.queue.length, 4);
  assert.ok(session.queue.every(c => c.verb !== "essere" && c.tense === "presente" && c.person === 1));
  const first = session.queue[0];
  session = refreshStudySession(session, s, events, progress, now + 60000);
  assert.equal(session.queue[0].id, first.id); assert.equal(session.practice, true);
  session = refreshStudySession(session, { ...s, pausedVerbs: ["essere", first.verb] }, events, progress, now + 60000);
  assert.ok(session.queue.every(c => c.verb !== first.verb));
  const custom = newPracticeSession({ ...s, studyMode: "custom", verbs: ["partire"] }, progress, now);
  assert.equal(custom.queue.length, 1); assert.equal(custom.queue[0].id, "partire:presente:1");
  assert.equal(newPracticeSession(settings, {}, now).queue.length, 0);
});

test("a single tense and person restrict due, ahead, pending, extra practice and restored queues", () => {
  const events = [], progress = {};
  const cards = makeCards({verbs:["essere","avere"], tenses:["presente","futuro","congiuntivo"], people:[0,1]});
  for (const card of cards) grade(events, progress, card, false, now - 86400000);
  const old = newStudySession({...settings, tenses:["presente"]}, events, progress, now);
  const snapshot = JSON.stringify({events,progress});
  for (const tense of ["congiuntivo","futuro"]) {
    const s = {...settings, level:"custom", tenses:[tense], people:[1], newVerbsPerDay:0};
    const matches = c => c.tense === tense && c.person === 1;
    for (const round of [automaticPlan(s,events,progress,now), newPracticeSession(s,progress,now),
      continueStudySession(s,events,progress,now), refreshStudySession(old,s,events,progress,now),
      refreshStudySession({...old,practice:true},s,events,progress,now),
      refreshStudySession({...old,autoVersion:1},s,events,progress,now)]) {
      assert.ok(round.queue.length);
      assert.ok([...round.queue,...round.pending].every(matches));
    }
    const manual = {...s,studyMode:"custom",verbs:["essere"]};
    const resumed = refreshStudySession({...old,queue:cards,pending:cards},manual,events,progress,now);
    assert.deepEqual(resumed.queue.map(c=>c.id),["essere:"+tense+":1"]);
  }
  assert.equal(JSON.stringify({events,progress}),snapshot);
});
test("a new tense can be practised after today's intake without leaking old forms or changing progress", () => {
  const events=[], progress={};
  for(const card of makeCards({...settings,verbs:["essere"],tenses:["presente"]}))grade(events,progress,card,true);
  const before=JSON.stringify(progress);
  const s={...settings,level:"custom",tenses:["congiuntivo"],people:[1]};
  const plan=automaticPlan(s,events,progress,now);
  assert.deepEqual(plan.pending,[]);
  assert.deepEqual(plan.queue,[]);
  const extra=continueStudySession(s,events,progress,now);
  assert.equal(extra.practice,true);
  assert.deepEqual(extra.queue.map(c=>c.id),["essere:congiuntivo:1"]);
  assert.deepEqual(refreshStudySession(extra,s,events,progress,now).queue,extra.queue);
  assert.equal(JSON.stringify(progress),before);
});
