import { people, tenses, verbById } from './data.mjs';

export function personLabel(card) {
  if (card.tense === 'imperativo' && card.person === 2) return 'Lei';
  return card.person === 2 ? 'lei / lui' : people[card.person];
}

export const cardCue = card => `${personLabel(card)} · ${tenses[card.tense].label.toLocaleLowerCase('it')}`;

// Keep the canonical answers and card identities intact. Present both attested
// agreement forms instead of silently choosing the first (masculine) answer.
export function visibleForms(card) {
  const first = card.answers[0];
  if (!['passato', 'trapassato', 'anteriore'].includes(card.tense)
    || !verbById[card.verb]?.aux.split(' / ').includes('essere')) return [first];
  const masculine = card.person < 3 ? 'o' : 'i', feminine = card.person < 3 ? 'a' : 'e';
  if (!first.endsWith(masculine)) return [first];
  const other = first.slice(0, -1) + feminine;
  return card.answers.includes(other) ? [other, first] : [first];
}

export function displayAnswer(card) {
  const forms = visibleForms(card);
  if (forms.length === 1) return forms[0];
  const feminine = forms[0].split(' '), masculine = forms[1].split(' ');
  return `${feminine.join(' ')} / ${masculine.at(-1)}`;
}

export function spokenAnswer(card) {
  const forms = visibleForms(card);
  return forms.length === 1 ? forms[0] : forms.join('. ') + '.';
}
