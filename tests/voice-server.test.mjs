import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { spawn } from "node:child_process";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

test("voice API is owner-only, validates forms, caches WAV and preserves learner data", async () => {
  const dir = await mkdtemp(join(tmpdir(), "verb-voice-api-"));
  const audio = Buffer.alloc(100); audio.write("RIFF"); audio.write("WAVE", 8);
  const calls = [];
  const runtime = http.createServer(async (req, res) => {
    let body = ""; for await (const chunk of req) body += chunk;
    calls.push({ path: req.url, auth: req.headers.authorization, body: JSON.parse(body) });
    res.writeHead(200, { "Content-Type": "audio/wav" }); res.end(audio);
  });
  await new Promise((resolve) => runtime.listen(0, "127.0.0.1", resolve));
  const secret = "private-test-runtime-key-00000000";
  const configFile = join(dir, "local.json"), ownerFile = join(dir, "owner.json");
  await writeFile(configFile, JSON.stringify({ url: `http://127.0.0.1:${runtime.address().port}`, key: secret, model: "magpie-test", voice: "Sofia" }));
  await writeFile(ownerFile, JSON.stringify({ user: "owner@example.test" }));
  const port = 14324, base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ["server.mjs"], { env: { ...process.env, PORT: String(port), VERB_DATA_DIR: dir, VERB_IDENTITY_FILE: ownerFile, VERB_VOICE_CONFIG_FILE: configFile }, stdio: "pipe" });
  let output = ""; child.stdout.on("data", (s) => output += s); child.stderr.on("data", (s) => output += s);
  const headers = { "Content-Type": "application/json", "tailscale-user-login": "owner@example.test" };
  const prepare = (body, extra = {}) => fetch(base + "/api/voice/prepare", { method: "POST", headers: { ...headers, ...extra }, body: JSON.stringify(body) });
  try {
    let ready = false;
    for (let i = 0; i < 50; i++) { try { if ((await fetch(base + "/health")).ok) { ready = true; break; } } catch {} await delay(100); }
    assert.equal(ready, true, output);
    const before = await (await fetch(base + "/api/sync", { headers })).json();
    assert.equal((await prepare({ verbId: "essere" }, { "tailscale-user-login": "intruder@example.test" })).status, 403);
    assert.equal((await prepare({ verbId: "essere" }, { Origin: "https://other.example" })).status, 403);
    assert.equal((await prepare({ text: "arbitrary request" })).status, 400);
    assert.equal((await prepare({ cardId: "fake:presente:0" })).status, 400);
    assert.equal((await prepare({ verbId: "x".repeat(1100) })).status, 413);
    assert.equal(calls.length, 0);
    const first = await prepare({ cardId: "essere:passato:3" });
    assert.equal(first.status, 200);
    assert.match(first.headers.get("content-security-policy"), /media-src 'self' blob: data:/);
    const { id } = await first.json();
    assert.equal((await (await prepare({ cardId: "essere:passato:3" })).json()).id, id);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].path, "/v1/audio/speech"); assert.equal(calls[0].auth, `Bearer ${secret}`);
    assert.deepEqual(calls[0].body, { input: "siamo state. siamo stati.", model: "magpie-test", voice: "Sofia", language: "it", response_format: "wav" });
    assert.equal((await fetch(base + "/api/voice/audio/" + id)).status, 403);
    const clip = await fetch(base + "/api/voice/audio/" + id, { headers });
    assert.equal(clip.headers.get("content-type"), "audio/wav");
    assert.equal(clip.headers.get("cache-control"), "private, max-age=86400");
    assert.deepEqual(Buffer.from(await clip.arrayBuffer()), audio);
    assert.equal((await fetch(base + "/api/voice/audio/" + "0".repeat(64), { headers })).status, 404);
    assert.equal((await fetch(base + "/private/voice/local.json", { headers })).status, 404);
    assert.deepEqual(await (await fetch(base + "/api/sync", { headers })).json(), before);
    assert.equal(output.includes(secret), false);
  } finally {
    const exited = new Promise((resolve) => child.once("exit", resolve)); child.kill(); await exited;
    await new Promise((resolve) => runtime.close(resolve)); await rm(dir, { recursive: true, force: true });
  }
});
