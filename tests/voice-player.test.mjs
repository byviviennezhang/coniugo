import test from "node:test";
import assert from "node:assert/strict";
import { createVoicePlayer } from "../src/voice-player.mjs";

const until = async (ready) => {
  const deadline = Date.now() + 1000;
  while (!ready() && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 2));
  assert.ok(ready(), "Expected playback state was not reached");
};
const id = "a".repeat(64);
function harness(fetcher) {
  const elements = [], states = [], errors = [], revoked = [];
  class Audio {
    src = ""; plays = []; pauses = 0;
    constructor() { elements.push(this); }
    setAttribute() {}
    play() { this.plays.push(this.src); return Promise.resolve(); }
    pause() { this.pauses++; }
  }
  const player = createVoicePlayer({ Audio, fetch: fetcher, URL: { createObjectURL: () => "blob:clip", revokeObjectURL: (u) => revoked.push(u) }, onState: (s) => states.push(s), onError: (e) => errors.push(e) });
  return { player, elements, states, errors, revoked };
}

test("speaker unlocks during the tap, reuses one element, plays only after prepare and supports stop", async () => {
  const requests = [];
  const h = harness(async (url, options) => {
    requests.push({ url, options });
    return url.endsWith("prepare") ? new Response(JSON.stringify({ id })) : new Response(new Blob(["wave"]));
  });
  const first = h.player.play({ cardId: "essere:passato:3" }, "first");
  assert.equal(h.elements[0].plays.length, 1);
  assert.match(h.elements[0].plays[0], /^data:audio\/wav/);
  await until(() => h.elements[0].onended);
  assert.equal(h.elements[0].plays[1], "blob:clip");
  assert.equal(JSON.parse(requests[0].options.body).cardId, "essere:passato:3");
  h.elements[0].onended(); await first;
  assert.deepEqual(h.states.at(-1), { key: null, preparing: false });
  const second = h.player.play({ verbId: "fare" }, "second");
  await until(() => h.elements[0].onended);
  assert.equal(h.elements.length, 1);
  await h.player.play({ verbId: "fare" }, "second");
  await second;
  assert.equal(h.elements[0].onended, null);
  assert.equal(h.revoked.length, 2);
  assert.deepEqual(h.errors, []);
});

test("stopping during preparation invalidates a late response and cannot resume old audio", async () => {
  let resolveFirst;
  const requests = [];
  const h = harness((url, options) => {
    requests.push({ url, options });
    if (requests.length === 1) return new Promise((resolve) => { resolveFirst = resolve; });
    return Promise.resolve(url.endsWith("prepare") ? new Response(JSON.stringify({ id })) : new Response(new Blob(["wave"])));
  });
  const first = h.player.play({ verbId: "essere" }, "old");
  h.player.stop();
  assert.equal(requests[0].options.signal.aborted, true);
  const second = h.player.play({ verbId: "fare" }, "new");
  await until(() => h.elements[0].onended);
  resolveFirst(new Response(JSON.stringify({ id: "b".repeat(64) })));
  await first;
  assert.equal(requests.filter((r) => r.url.includes("audio/")).length, 1);
  assert.deepEqual(h.states.at(-1), { key: "new", preparing: false });
  h.player.stop(); await second;
  assert.deepEqual(h.errors, []);
});

test("failed synthesis resets the control and allows a fresh attempt without device speech", async () => {
  let fail = true;
  const h = harness(async (url) => fail ? new Response("unavailable", { status: 503 }) : url.endsWith("prepare") ? new Response(JSON.stringify({ id })) : new Response(new Blob(["wave"])));
  await h.player.play({ verbId: "fare" }, "word");
  assert.equal(h.errors.length, 1);
  assert.deepEqual(h.states.at(-1), { key: null, preparing: false });
  fail = false;
  const retry = h.player.play({ verbId: "fare" }, "word");
  await until(() => h.elements[0].onended); h.elements[0].onended(); await retry;
  assert.equal(h.errors.length, 1);
});
