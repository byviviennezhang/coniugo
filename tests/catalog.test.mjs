import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { verbs, verbById, answersFor, makeCards, tenses, cardForId } from "../src/data.mjs";
import { voiceText } from "../src/voice.mjs";
const provenance = JSON.parse(readFileSync(new URL("../data/catalog-provenance.json", import.meta.url)));
const previousLibrary = JSON.parse(readFileSync(new URL("./fixtures/library-141-digest.json", import.meta.url)));
const originalTenses = previousLibrary.tenses;
const legacy = JSON.parse(readFileSync(new URL("./fixtures/legacy-cards.json", import.meta.url)));

test("complete Italian library is attributed, unique and preserves unavailable cells", () => {
  assert.equal(verbs.length, provenance.totalVerbs);
  assert.equal(verbs.length, 12825);
  assert.equal(provenance.fullLibrary, true);
  assert.equal(provenance.excluded && Object.keys(provenance.excluded).length, 0);
  assert.equal(new Set(verbs.map(v => v.id)).size, verbs.length);
  for (const verb of verbs.slice(36)) {
    assert.ok(verb.en && verb.en.length < 125);
    assert.match(verb.source, /^https:\/\/en\.wiktionary\.org\//);
    assert.ok(!verb.aux || ["avere", "essere"].includes(verb.aux.split(" / ")[0]));
    for (const tense of ["presente", "imperfetto", "futuro", "condizionale", "congiuntivo", "imperativo"]) {
      assert.equal(verb.forms[tense].length, 6);
      for (const cell of verb.forms[tense]) if (cell) {
        assert.match(cell, /^[a-zàèéìòù' /]+$/u, verb.id + ":" + tense);
        assert.doesNotMatch(cell, /(?:\bundefined\b|\bnull\b|<|>|[0-9])/);
      }
    }
    assert.equal(answersFor(verb, "imperativo", 0).length, 0);
  }
});

test("all 1466 pre-existing card identities and answer alternatives remain unchanged", () => {
  const cards = makeCards({ verbs: verbs.slice(0, 36).map(v => v.id), tenses: originalTenses, people: [0,1,2,3,4,5] });
  assert.equal(cards.length, 1466);
  assert.deepEqual(Object.fromEntries(cards.map(c => [c.id, c.answers])), legacy);
});

test("new tables preserve spelling changes and difficult irregulars", () => {
  const cases = [
    ["cercare", "presente", 1, "cerchi"], ["pagare", "futuro", 0, "pagherò"],
    ["giocare", "congiuntivo", 2, "giochi"], ["scegliere", "presente", 0, "scelgo"],
    ["scegliere", "imperativo", 2, "scelga"], ["rimanere", "futuro", 0, "rimarrò"],
    ["tradurre", "presente", 0, "traduco"], ["tradurre", "imperfetto", 0, "traducevo"],
    ["porre", "presente", 0, "pongo"], ["condurre", "passato", 0, "ho condotto"],
    ["spegnere", "presente", 3, "spegniamo"], ["morire", "passato", 0, "sono morto"],
    ["notare", "presente", 3, "notiamo"], ["notare", "presente", 5, "notano"],
    ["sedersi", "imperativo", 1, "siediti"], ["lavarsi", "imperativo", 3, "laviamoci"],
  ];
  for (const [v, t, p, expected] of cases) assert.ok(answersFor(verbById[v], t, p).includes(expected), v+":"+t+":"+p+" = "+expected);
});

test("new reflexive compounds use essere and agreement, without double clitics", () => {
  assert.deepEqual(answersFor(verbById.lavarsi, "passato", 0), ["mi sono lavato", "mi sono lavata"]);
  assert.deepEqual(answersFor(verbById.sedersi, "passato", 3), ["ci siamo seduti", "ci siamo sedute"]);
  assert.ok(answersFor(verbById.opporsi, "passato", 2).includes("si è opposta"));
  assert.deepEqual(answersFor(verbById.lavorare, "passato", 0), ["ho lavorato"]);
  assert.equal(answersFor(verbById.accadere, "presente", 0).length, 0);
  assert.equal(answersFor(verbById.accadere, "passato", 0).length, 0);
  assert.ok(answersFor(verbById.accadere, "passato", 2).includes("è accaduto"));
});

test("every new card has valid answers and is accepted by the existing voice resolver", () => {
  const cards = makeCards({ verbs: verbs.slice(36).map(v => v.id), tenses: Object.keys(tenses), people: [0,1,2,3,4,5] });
  assert.ok(cards.length > 20000);
  assert.equal(new Set(cards.map(c => c.id)).size, cards.length);
  for (const card of cards) {
    assert.ok(card.answers.length);
    assert.ok(card.answers.every(a => typeof a === "string" && a.length > 0));
    const spoken=voiceText({ cardId: card.id });
    assert.ok(spoken.split(". ").map(s => s.replace(/\.$/, "")).every(form => card.answers.includes(form)), card.id);
  }
});


test("all 29481 cards from the prior 720-verb release retain exact identities, order and answers", () => {
  const fixture = JSON.parse(readFileSync(new URL("./fixtures/bank-720-digest.json", import.meta.url)));
  assert.deepEqual(verbs.slice(0,720).map(v=>v.id), fixture.ids);
  const cards = makeCards({ verbs: fixture.ids, tenses: originalTenses, people: [0,1,2,3,4,5] });
  assert.equal(cards.length, fixture.cards);
  assert.equal(createHash('sha256').update(JSON.stringify(cards)).digest('hex'), fixture.sha256);
});
test("dictionary-only headwords remain searchable without invented cards; direct card lookup is strict", () => {
  assert.ok(verbById.abbandonar);
  assert.equal(makeCards({verbs:['abbandonar'],tenses:Object.keys(tenses),people:[0,1,2,3,4,5]}).length,0);
  assert.equal(cardForId('abbandonar:presente:0'), null);
  for(const id of ['constructor:presente:0','essere:constructor:0','essere:presente:00','essere:presente:6','essere:presente:0:extra',null])assert.equal(cardForId(id),null);
  assert.equal(cardForId('abbellire:presente:0').answers[0], 'abbellisco');
});

test("all 504242 earlier library cards remain byte-for-byte identical", () => {
 const cards=makeCards({verbs:verbs.map(v=>v.id),tenses:originalTenses,people:[0,1,2,3,4,5]});
 assert.equal(cards.length,previousLibrary.cards);
 assert.equal(createHash('sha256').update(JSON.stringify(cards)).digest('hex'),previousLibrary.sha256);
});
