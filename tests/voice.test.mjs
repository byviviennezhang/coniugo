import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, readFile, readdir, stat, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { VoiceService, synthesizeLocal, voiceText } from "../src/voice.mjs";

const config = { url: "http://127.0.0.1:4320", key: "private-test-voice-key-00000000", model: "magpie-v2607", voice: "Sofia" };
export function wave() {
  const audio = Buffer.alloc(204);
  audio.write("RIFF"); audio.writeUInt32LE(audio.length - 8, 4); audio.write("WAVEfmt ", 8);
  audio.writeUInt32LE(16, 16); audio.writeUInt16LE(1, 20); audio.writeUInt16LE(1, 22);
  audio.writeUInt32LE(8000, 24); audio.writeUInt32LE(16000, 28); audio.writeUInt16LE(2, 32);
  audio.writeUInt16LE(16, 34); audio.write("data", 36); audio.writeUInt32LE(audio.length - 44, 40);
  return audio;
}

test("voice resolves exact displayed words/forms and rejects arbitrary text", () => {
  assert.equal(voiceText({ verbId: "essere" }), "essere");
  assert.equal(voiceText({ cardId: "essere:presente:2" }), "è");
  assert.equal(voiceText({ cardId: "essere:passato:3" }), "siamo state. siamo stati.");
  assert.equal(voiceText({ cardId: "svegliarsi:passato:0" }), "mi sono svegliata. mi sono svegliato.");
  for (const input of [{ text: "untrusted text" }, { verbId: "fake" }, { cardId: "potere:imperativo:0" }, { verbId: "essere", text: "extra" }, null])
    assert.throws(() => voiceText(input), (e) => e.status === 400);
});

test("local voice uses the installed Italian Magpie contract and never a remote fallback", async () => {
  let calls = 0;
  const fetcher = async (url, options) => {
    calls++;
    assert.equal(String(url), config.url + "/v1/audio/speech");
    assert.equal(options.headers.Authorization, `Bearer ${config.key}`);
    assert.deepEqual(JSON.parse(options.body), { model: config.model, input: "è", voice: "Sofia", language: "it", response_format: "wav" });
    return new Response(wave());
  };
  assert.deepEqual(await synthesizeLocal("è", config, fetcher), wave());
  await assert.rejects(synthesizeLocal("è", { ...config, url: "https://example.com" }, fetcher));
  assert.equal(calls, 1);
  for (const response of [new Response("not audio"), new Response("unavailable", { status: 503 }), new Response(Buffer.alloc(4_000_001))]) {
    await assert.rejects(synthesizeLocal("è", config, async () => { calls++; return response; }), (e) => e.status === 503 && !e.message.includes(config.key));
  }
  assert.equal(calls, 4);
});

test("private cache coalesces identical synthesis, bounds concurrency and retries failed clips", async () => {
  const dir = await mkdtemp(join(tmpdir(), "verb-voice-")), file = join(dir, "local.json");
  await writeFile(file, JSON.stringify(config));
  let calls = 0, release;
  const service = new VoiceService(file, join(dir, "audio"), async (text) => {
    calls++;
    assert.equal(text, "siamo state. siamo stati.");
    await new Promise((resolve) => { release = resolve; });
    return wave();
  });
  try {
    const first = service.prepare({ cardId: "essere:passato:3" });
    while (!release) await new Promise(setImmediate);
    const second = service.prepare({ cardId: "essere:passato:3" });
    await assert.rejects(service.prepare({ verbId: "fare" }), (e) => e.status === 429);
    release();
    const id = await first;
    assert.equal(await second, id); assert.equal(calls, 1);
    assert.equal(await service.prepare({ cardId: "essere:passato:3" }), id);
    assert.deepEqual(await service.audio(id), wave());
    assert.equal((await stat(join(dir, "audio", id + ".wav"))).mode & 0o777, 0o600);
    await assert.rejects(service.audio("../../local.json"), (e) => e.status === 404);
    const failed = new VoiceService(file, join(dir, "bad-audio"), async () => { throw Error(config.key); });
    await assert.rejects(failed.prepare({ verbId: "fare" }), (e) => e.status === 503 && !e.message.includes(config.key));
    failed.synthesize = async () => wave();
    await failed.prepare({ verbId: "fare" });
    assert.equal((await readdir(join(dir, "bad-audio"))).length, 1);
    await writeFile(file, JSON.stringify({ ...config, voice: "different-voice" }));
    service.synthesize = async () => wave();
    assert.notEqual(await service.prepare({ cardId: "essere:passato:3" }), id);
    assert.equal((await readFile(file, "utf8")).includes(config.key), true);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
