import test from 'node:test';
import assert from 'node:assert/strict';
import {cardForId,checkAnswer} from '../src/data.mjs';
import {cardCue,personLabel,displayAnswer,spokenAnswer} from '../src/presentation.mjs';

test('tense and person form one compact cue, with both third-person pronouns',()=>{
 assert.equal(cardCue(cardForId('credere:imperfetto:2')),'lei / lui · imperfetto');
 assert.equal(cardCue(cardForId('parlare:presente:0')),'io · presente');
 assert.equal(personLabel(cardForId('parlare:imperativo:2')),'Lei');
 assert.equal(cardCue(cardForId('partire:passato:5')),'loro · passato prossimo');
});
test('singular, plural and reflexive answers visibly include both attested gender forms',()=>{
 for(const [id,display,spoken] of [
  ['andare:passato:2','è andata / andato','è andata. è andato.'],
  ['andare:passato:5','sono andate / andati','sono andate. sono andati.'],
  ['svegliarsi:trapassato:0','mi ero svegliata / svegliato','mi ero svegliata. mi ero svegliato.'],
  ['partire:anteriore:3','saremo partite / partiti','saremo partite. saremo partiti.'],
 ]){
  const card=cardForId(id),before=JSON.stringify(card);
  assert.equal(displayAnswer(card),display);assert.equal(spokenAnswer(card),spoken);
  for(const answer of card.answers)assert.ok(checkAnswer(card,answer));
  assert.equal(JSON.stringify(card),before);
 }
});
test('presentation does not invent agreement for avere or expand unrelated dictionary alternatives',()=>{
 assert.equal(displayAnswer(cardForId('perdere:passato:2')),'ha perso');
 assert.equal(displayAnswer(cardForId('andare:presente:2')),'va');
 assert.equal(spokenAnswer(cardForId('credere:imperfetto:1')),'credevi');
});
