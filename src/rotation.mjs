import { cardForId, verbById } from './data.mjs';

const limits = { cards: 300, verbs: 60 };
export function rotationMemory(previous = null, events = []) {
  if (previous?.rotation) return {
    cards: (previous.rotation.cards || []).filter(id => cardForId(id)).slice(-limits.cards),
    verbs: (previous.rotation.verbs || []).filter(id => Object.hasOwn(verbById, id)).slice(-limits.verbs),
  };
  const seed = previous?.seen?.length ? previous.seen : events.slice(-limits.verbs).map(e => e.cardId);
  let memory = { cards: [], verbs: [] };
  for (const id of seed) { const card = cardForId(id); if (card) memory = rememberCard(memory, card); }
  return memory;
}

export function rememberCard(memory, card) {
  return {
    cards: [...(memory?.cards || []).filter(id => id !== card.id), card.id].slice(-limits.cards),
    verbs: [...(memory?.verbs || []), card.verb].slice(-limits.verbs),
  };
}

// One form per verb per pass, with recent verbs behind other available choices.
// Input order still decides ties and preserves the order of forms within a verb.
export function mixVerbs(cards, { size = cards.length, rotation = { cards: [], verbs: [] }, lastVerb = rotation.verbs?.at(-1), priority = () => 0 } = {}) {
  const groups = new Map(), counts = new Map(), lastSeen = new Map();
  (rotation.verbs || []).forEach((verb, i) => { counts.set(verb, (counts.get(verb) || 0) + 1); lastSeen.set(verb, i); });
  cards.forEach((card, i) => {
    if (!groups.has(card.verb)) groups.set(card.verb, { verb: card.verb, cards: [], index: 0, used: 0, rank: i, priority: priority(card) });
    groups.get(card.verb).cards.push(card);
  });
  const result = [];
  while (result.length < size && groups.size) {
    let choices = [...groups.values()];
    if (choices.length > 1) choices = choices.filter(g => g.verb !== lastVerb);
    choices.sort((a, b) => a.used - b.used || a.priority - b.priority
      || (counts.get(a.verb) || 0) - (counts.get(b.verb) || 0)
      || (lastSeen.get(a.verb) ?? -1) - (lastSeen.get(b.verb) ?? -1) || a.rank - b.rank);
    const group = choices[0], card = group.cards[group.index++];
    result.push(card); group.used++; lastVerb = group.verb;
    if (group.index === group.cards.length) groups.delete(group.verb);
  }
  return result;
}

export function scheduledMix(due, fresh, ahead, size, rotation, priority = () => 0, offset = 0) {
  const distinctFresh = new Set(fresh.map(c => c.verb)).size;
  // Positions belong to the whole round. Rebuilding after each answer must not
  // push the first introduction another four reviews into the future.
  const positions = [4, 9, 14].filter(i => i >= offset && i < offset + size).map(i => i - offset);
  const reserve = Math.min(distinctFresh, positions.length);
  const freshSlots = Math.min(fresh.length, Math.max(size - due.length, reserve));
  const reviews = mixVerbs(due, { size: Math.max(0, size - freshSlots), rotation });
  const introductions = mixVerbs(fresh, { size: freshSlots, rotation, priority });
  const queue = [], newCards = [...introductions], reviewCards = [...reviews];
  while (reviewCards.length || newCards.length) {
    queue.push(newCards.length && (!reviewCards.length || positions.includes(queue.length)) ? newCards.shift() : reviewCards.shift());
  }
  if (queue.length < size) queue.push(...mixVerbs(ahead, { size: size - queue.length, rotation, lastVerb: queue.at(-1)?.verb }));
  return queue.slice(0, Math.max(0, size));
}
