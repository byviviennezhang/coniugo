import { verbs, tenses, makeCards, cardForId, defaultSettings } from "./data.mjs";
import { eligibleForPractice, makeSession, refreshSession } from "./scheduler.mjs";
import { levels, levelForTenses, validTenses } from './levels.mjs';
import { rotationMemory, rememberCard, mixVerbs, scheduledMix } from './rotation.mjs';

export const intake = { daily: 6, maxUnpassed: 6, loadBudget: 12, newVerbsPerDay: 3, formsPerVerb: 6, timeZone: "America/Los_Angeles" };
export const newVerbLimits = Array.from({ length: 31 }, (_, n) => n);
const introducedCards = progress => Object.keys(progress).map(cardForId).filter(Boolean);
// Filters apply to every card source. Keep full history for FSRS and daily limits.
const matchesForm = (s, c) => s.tenses.includes(c.tense) && s.people.includes(c.person);
const matchesSelection = (s, c) => matchesForm(s, c) &&
  (s.studyMode === 'auto' ? !s.pausedVerbs.includes(c.verb) : s.verbs.includes(c.verb));
const verbIds = new Set(verbs.map(v => v.id));
const dayFormat = new Intl.DateTimeFormat("en-CA", { timeZone: intake.timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
export const studyDay = now => dayFormat.format(new Date(now));
export function nextStudyDay(now) {
  const today = studyDay(now); let low = Number(now), high = low + 27 * 3600000;
  while (high - low > 1000) { const middle = Math.floor((low + high) / 2); if (studyDay(middle) === today) low = middle; else high = middle; }
  return high;
}
export function normalizeSettings(settings = {}) {
  const chosen = validTenses(settings.tenses) ? [...settings.tenses] : [...defaultSettings.tenses];
  const level = levelForTenses(chosen, settings.level);
  return { ...structuredClone(defaultSettings), ...settings,
    tenses: chosen, level,
    customTenses: level === 'custom' ? [...chosen] : validTenses(settings.customTenses) ? [...settings.customTenses] : [...defaultSettings.tenses],
    studyMode: settings.studyMode === "custom" ? "custom" : "auto",
    newPerDay: [3, 6, 12].includes(settings.newPerDay) ? settings.newPerDay : intake.daily,
    newVerbsPerDay: newVerbLimits.includes(settings.newVerbsPerDay) ? settings.newVerbsPerDay : intake.newVerbsPerDay,
    priorityVerbs: (Array.isArray(settings.priorityVerbs) ? settings.priorityVerbs : []).filter(v => verbIds.has(v)),
    pausedVerbs: (Array.isArray(settings.pausedVerbs) ? settings.pausedVerbs : []).filter(v => verbIds.has(v)) };
}
export function validSettings(s) {
  const list = (value, valid) => Array.isArray(value) && value.length > 0 && value.every(valid);
  const optionalVerbs = value => value === undefined || (Array.isArray(value) && value.length <= verbs.length && value.every(v => verbIds.has(v)));
  return !!s && list(s.verbs, v => verbIds.has(v)) && list(s.tenses, t => Object.hasOwn(tenses, t))
    && list(s.people, p => Number.isInteger(p) && p >= 0 && p < 6) && [10, 20, 30].includes(s.size)
    && ["recall", "type"].includes(s.mode) && (s.studyMode === undefined || ["auto", "custom"].includes(s.studyMode))
    && (s.newPerDay === undefined || [3, 6, 12].includes(s.newPerDay))
    && (s.newVerbsPerDay === undefined || newVerbLimits.includes(s.newVerbsPerDay))
    && (s.level === undefined || Object.hasOwn(levels, s.level))
    && (s.customTenses === undefined || validTenses(s.customTenses))
    && optionalVerbs(s.priorityVerbs) && optionalVerbs(s.pausedVerbs);
}

export function automaticPlan(settings, events, progress, now = Date.now(), size = settings.size, excludeEarly = [], rotation = rotationMemory(null, events), offset = 0) {
  const s = normalizeSettings(settings), paused = new Set(s.pausedVerbs), excluded = new Set(excludeEarly);
  // Build cards only for the learner's history and the next introductions, not
  // the entire dictionary. A larger reference library must not slow every tap.
  const active = introducedCards(progress).filter(c => !paused.has(c.verb) && matchesForm(s,c));
  const first = new Map(), firstVerb = new Map(), firstTense = new Map(), passed = new Set(), passedVerbs = new Set();
  for (const event of events) {
    const at = Date.parse(event.at), card = cardForId(event.cardId);
    if (!card || !Number.isFinite(at)) continue;
    if (!first.has(card.id) || at < first.get(card.id)) first.set(card.id, at);
    if (!firstVerb.has(card.verb) || at < firstVerb.get(card.verb)) {
      firstVerb.set(card.verb, at); firstTense.set(card.verb, card.tense);
    }
    if (!event.again) { passed.add(card.id); passedVerbs.add(card.verb); }
  }
  const day = studyDay(now), introducedToday = [...first.values()].filter(at => studyDay(at) === day).length;
  const novelToday = new Set([...firstVerb].filter(([, at]) => studyDay(at) === day).map(([verb]) => verb));
  const novelForms = new Map();
  for (const [id, at] of first) {
    const verb = cardForId(id).verb;
    if (studyDay(at) === day && novelToday.has(verb)) novelForms.set(verb, (novelForms.get(verb) || 0) + 1);
  }
  let load = 0, unpassed = 0;
  for (const card of active) {
    const p = progress[card.id];
    if (![1, 3].includes(p.state)) continue;
    if (!passed.has(card.id)) unpassed++;
    load += passed.has(card.id) ? 0.6 : 1;
  }
  const formLimit = s.newVerbsPerDay * intake.formsPerVerb;
  const dailyRoom = Math.max(0, formLimit - introducedToday);
  const order = [...new Set([...s.priorityVerbs, ...verbs.map(v => v.id)])].filter(v => !paused.has(v));
  const selectedTenses = Object.keys(tenses).filter(t => s.tenses.includes(t));
  const people = [...s.people].sort();
  const firstGroup = (verb, tense = null) => {
    for (const t of tense ? selectedTenses.filter(t => t === tense) : selectedTenses) {
      const cards = makeCards({ verbs: [verb], tenses: [t], people }).filter(c => !progress[c.id] && !first.has(c.id));
      if (cards.length) return cards;
    }
    return [];
  };
  const selectedNovel = new Set(novelToday), novelGroups = [];
  for (const verb of [...order.filter(v => novelToday.has(v)), ...order]) {
    if (firstVerb.has(verb) && !novelToday.has(verb)) continue;
    if (!selectedNovel.has(verb) && selectedNovel.size >= s.newVerbsPerDay) continue;
    if (novelGroups.some(g => g.verb === verb)) continue;
    const allowance = Math.max(0, intake.formsPerVerb - (novelForms.get(verb) || 0));
    if (!allowance) continue;
    const group = firstGroup(verb, selectedTenses.includes(firstTense.get(verb)) ? firstTense.get(verb) : null).slice(0, allowance);
    if (!group.length) continue;
    selectedNovel.add(verb); novelGroups.push({ verb, cards: group, done: novelForms.get(verb) || 0 });
  }
  // Reserve one small group for a familiar verb. It shares the existing daily
  // form budget with novel verbs, so widening the tense mix does not add a flood.
  const knownOrder = order.filter(v => firstVerb.has(v) && studyDay(firstVerb.get(v)) !== day && passedVerbs.has(v));
  const knownSet = new Set(knownOrder), coverage = new Map(selectedTenses.map(t => [t, 0])), touched = new Map();
  let familiarIntroducedToday = 0;
  for (const [id, at] of first) {
    const c = cardForId(id);
    if (!knownSet.has(c.verb)) continue;
    if (coverage.has(c.tense)) coverage.set(c.tense, coverage.get(c.tense) + 1);
    if (studyDay(at) === day) {
      familiarIntroducedToday++;
      const key = c.verb + ':' + c.tense;
      if (matchesForm(s,c) && (!touched.has(key) || at < touched.get(key).at)) touched.set(key, { verb: c.verb, tense: c.tense, at });
    }
  }
  let familiar = [];
  const minimumNovelRoom = novelGroups.filter(g => !firstVerb.has(g.verb)).length;
  const familiarRoom = Math.max(0, Math.min(intake.formsPerVerb - familiarIntroducedToday, Math.floor(dailyRoom / 2), dailyRoom - minimumNovelRoom));
  if (familiarRoom > 0 && unpassed < intake.maxUnpassed) {
    const rankedTenses = s.level === 'b1'
      ? [...levels.b1.tenses.filter(t => !levels.a2.tenses.includes(t)), ...levels.a2.tenses]
      : selectedTenses;
    const tenseRank = new Map(rankedTenses.map((t, i) => [t, i]));
    let groups;
    if (touched.size) {
      groups = [...touched.values()].sort((a,b) => a.at-b.at).slice(0,1).map(g => ({ ...g, cards: firstGroup(g.verb, g.tense) }));
    } else {
      groups = knownOrder.flatMap((verb, rank) => selectedTenses.flatMap(tense => {
        const cards = firstGroup(verb, tense); if (!cards.length) return [];
        const started = [...s.people].some(person => first.has(verb + ':' + tense + ':' + person));
        return [{ verb, tense, rank, cards, started }];
      })).sort((a,b) => coverage.get(a.tense)-coverage.get(b.tense) || Number(b.started)-Number(a.started)
        || (tenseRank.get(a.tense) ?? 99)-(tenseRank.get(b.tense) ?? 99) || a.rank-b.rank);
    }
    familiar = (groups.find(g => g.cards.length)?.cards || []).slice(0, familiarRoom);
  }
  // Water-fill the novel groups by total forms seen today. Every requested new
  // verb gets a turn before a familiar new tense can use the rest of the budget.
  const allocations = novelGroups.map(() => 0);
  for (let room = dailyRoom - familiar.length; room > 0; room--) {
    let pick = -1;
    for (let i = 0; i < novelGroups.length; i++) {
      if (allocations[i] >= novelGroups[i].cards.length) continue;
      if (pick < 0 || novelGroups[i].done + allocations[i] < novelGroups[pick].done + allocations[pick]) pick = i;
    }
    if (pick < 0) break;
    allocations[pick]++;
  }
  const fresh = [...familiar, ...novelGroups.flatMap((g, i) => g.cards.slice(0, allocations[i]))];
  const due = active.filter(c => Date.parse(progress[c.id].due) <= now)
    .sort((a, b) => Date.parse(progress[a.id].due) - Date.parse(progress[b.id].due) || a.id.localeCompare(b.id));
  const used = new Set([...due, ...fresh].map(c => c.id));
  const ahead = active.filter(c => !used.has(c.id) && !excluded.has(c.id) && eligibleForPractice(c, progress, now))
    .sort((a, b) => Number(!!progress[b.id].againCount) - Number(!!progress[a.id].againCount) || Date.parse(progress[a.id].last_review || 0) - Date.parse(progress[b.id].last_review || 0) || a.id.localeCompare(b.id));
  const queue = scheduledMix(due, fresh, ahead, Math.max(0, size), rotation, c => !firstVerb.has(c.verb) ? 0 : novelToday.has(c.verb) ? 1 : 2, offset);
  const pending = active.filter(c => !eligibleForPractice(c, progress, now));
  const nextDue = active.map(c => Date.parse(progress[c.id].due)).filter(at => at > now);
  const midnight = nextStudyDay(now), canLearnTomorrow = s.newVerbsPerDay > 0;
  return { queue, pending, introducedToday, newLimit: formLimit, newVerbLimit: s.newVerbsPerDay, room: fresh.length, load, unpassed, novelToday: novelToday.size,
    nextAt: Math.min(midnight, ...nextDue), nextCardsAt: Math.min(canLearnTomorrow ? midnight : Infinity, ...nextDue), nextVerb: fresh[0]?.verb || null };
}

export function newStudySession(settings, events, progress, now = Date.now(), previous = null) {
  const s = normalizeSettings(settings);
  const rotation = rotationMemory(previous, events);
  const customCards = s.studyMode === 'custom' ? makeSession(makeCards(s), progress, Infinity, Math.random, now) : [];
  const plan = s.studyMode === "auto" ? automaticPlan(s, events, progress, now, s.size, previous?.seen || [], rotation)
    : { queue: [
      ...mixVerbs(customCards.filter(c => progress[c.id] && Date.parse(progress[c.id].due) <= now), { rotation, size: s.size }),
      ...mixVerbs(customCards.filter(c => !progress[c.id] || Date.parse(progress[c.id].due) > now), { rotation, size: s.size }),
    ].slice(0, s.size), pending: [] };
  return { schedulerVersion: 2, autoVersion: s.studyMode === "auto" ? 4 : undefined, ...plan, rotation,
    done: 0, good: 0, again: 0, seen: [], total: plan.queue.length, startedAt: new Date(now).toISOString() };
}

// Extra practice is always available for introduced forms. Its answers are local
// session feedback, never review events or an early change to an FSRS deadline.
export function newPracticeSession(settings, progress, now = Date.now(), previous = null) {
  const s = normalizeSettings(settings), paused = new Set(s.pausedVerbs);
  const known = introducedCards(progress).filter(c => !paused.has(c.verb)
    && (s.studyMode === "auto" || s.verbs.includes(c.verb)));
  let selected = known.filter(c => matchesForm(s,c));
  // After a filter change, practise the requested forms on familiar verbs
  // without advancing their schedules or introducing additional verbs.
  if (!selected.length && known.length && s.level === 'custom') {
    const familiar = [...new Set(known.map(c => c.verb))];
    selected = makeCards({ ...s, verbs: familiar });
  }
  const rotation = rotationMemory(previous);
  const recent = new Map(rotation.cards.map((id, i) => [id, i]));
  const candidates = selected.sort((a,b) => (recent.get(a.id) ?? -1) - (recent.get(b.id) ?? -1)
    || Date.parse(progress[a.id]?.last_review || 0) - Date.parse(progress[b.id]?.last_review || 0));
  const queue = mixVerbs(candidates, { size: s.size, rotation });
  return { schedulerVersion: 2, practice: true, rotation, queue, pending: [], done: 0, good: 0,
    again: 0, seen: [], total: queue.length, startedAt: new Date(now).toISOString() };
}

export function continueStudySession(settings, events, progress, now = Date.now(), previous = null) {
  const scheduled = newStudySession(settings, events, progress, now, previous);
  return scheduled.queue.length ? scheduled : newPracticeSession(settings, progress, now, { ...previous, rotation: scheduled.rotation });
}

export function answerPractice(session, again) {
  const current = session?.queue?.[0];
  if (!session?.practice || !current) return session;
  return { ...session, queue: session.queue.slice(1), done: session.done + 1,
    good: session.good + Number(!again), again: session.again + Number(again), rotation: rememberCard(rotationMemory(session), current),
    seen: [...new Set([...(session.seen || []), current.id])] };
}

export function refreshStudySession(session, settings, events, progress, now = Date.now(), preserveCurrent = true) {
  if (!session) return session;
  const s = normalizeSettings(settings);
  if (session.practice) {
    const rotation = rotationMemory(session), seen = new Set(session.seen || []);
    const remaining = Math.max(0, s.size - (session.done || 0));
    const plan = newPracticeSession(s, progress, now, { rotation });
    const current = session.queue[0];
    const carry = preserveCurrent && remaining && current && plan.queue.some(c => c.id === current.id) && !seen.has(current.id);
    const candidates = plan.queue.filter(c => !seen.has(c.id) && (!carry || c.id !== current.id));
    const queue = [...(carry ? [current] : []), ...mixVerbs(candidates, { size: Math.max(0, remaining - Number(!!carry)), rotation,
      lastVerb: carry ? current.verb : rotation.verbs.at(-1) })].slice(0, remaining);
    return { ...session, rotation, queue, pending: [], total: (session.done || 0) + queue.length };
  }
  if (s.studyMode === "custom") {
    const allowed = c => matchesSelection(s, c);
    const filtered = { ...session, queue: session.queue.filter(allowed), pending: (session.pending || []).filter(allowed) };
    return refreshSession(filtered, progress, now);
  }
  const seen = [...new Set([...(session.seen || []), ...events.filter(e => e.at >= session.startedAt).map(e => e.cardId)])];
  const remaining = Math.max(0, s.size - (session.done || 0));
  const rotation = rotationMemory(session, events);
  const plan = automaticPlan(s, events, progress, now, remaining, seen, rotation, session.done || 0);
  const current = session.queue[0], migrating = session.autoVersion !== 4;
  // A legacy session keeps only its active unanswered card, not its old unrestricted intake.
  const carry = preserveCurrent && remaining > 0 && current && matchesSelection(s,current)
    && !seen.includes(current.id) && eligibleForPractice(current, progress, now)
    && (plan.queue.some(c => c.id === current.id) || !!progress[current.id] || ((migrating || session.carryId === current.id) && !progress[current.id]));
  const queue = carry ? [current, ...plan.queue.filter(c => c.id !== current.id)].slice(0, remaining) : plan.queue;
  return { ...session, ...plan, queue, seen, carryId: carry && !progress[current.id] && (migrating || session.carryId === current.id) ? current.id : null,
    rotation, autoVersion: 4, total: (session.done || 0) + queue.length };
}
