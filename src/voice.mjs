import { createHash, randomUUID } from "node:crypto";
import { readFile, mkdir, writeFile, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { verbs, cardForId } from "./data.mjs";
import { spokenAnswer } from "./presentation.mjs";

export class VoiceError extends Error {
  constructor(message, status = 503) {
    super(message);
    this.status = status;
  }
}

const words = new Set(verbs.map((v) => v.id));

// Resolve only existing verbs/forms on the server, never arbitrary client text.
export function voiceText(selection) {
  if (!selection || typeof selection !== "object" || Object.keys(selection).length !== 1)
    throw new VoiceError("Choose a verb or form.", 400);
  if (words.has(selection.verbId)) return selection.verbId;
  const card = cardForId(selection.cardId);
  if (card) return spokenAnswer(card);
  throw new VoiceError("This verb or form is unavailable.", 400);
}

function validConfig(value) {
  try {
    const url = new URL(value.url);
    return url.protocol === "http:" && ["127.0.0.1", "[::1]", "localhost"].includes(url.hostname)
      && !url.username && !url.password && url.pathname === "/" && !url.search && !url.hash
      && typeof value.key === "string" && value.key.length >= 24
      && typeof value.model === "string" && !!value.model && value.model.length < 200
      && typeof value.voice === "string" && !!value.voice && value.voice.length < 100;
  } catch { return false; }
}

function validWave(audio) {
  return audio.length >= 44 && audio.length <= 4_000_000
    && audio.subarray(0, 4).toString() === "RIFF"
    && audio.subarray(8, 12).toString() === "WAVE";
}

export async function synthesizeLocal(text, config, fetcher = fetch) {
  if (!validConfig(config)) throw new VoiceError("The Mac mini voice is unavailable.");
  try {
    const response = await fetcher(new URL("/v1/audio/speech", config.url), {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${config.key}` },
      body: JSON.stringify({ model: config.model, input: text, voice: config.voice, language: "it", response_format: "wav" }),
      signal: AbortSignal.timeout(45_000),
    });
    if (!response.ok || !response.body) throw Error("Voice unavailable");
    const reader = response.body.getReader(), chunks = [];
    let size = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 4_000_000) throw Error("Audio too large");
        chunks.push(Buffer.from(value));
      }
    } catch (error) {
      await reader.cancel().catch(() => {});
      throw error;
    }
    const audio = Buffer.concat(chunks);
    if (!validWave(audio)) throw Error("Invalid audio");
    return audio;
  } catch {
    throw new VoiceError("Audio is unavailable. Try again shortly.");
  }
}

// Reuse Library's private Magpie configuration, with an independent private cache.
export class VoiceService {
  running = new Map();
  constructor(configFile, directory, synthesize = synthesizeLocal) {
    this.configFile = configFile;
    this.directory = directory;
    this.synthesize = synthesize;
  }
  async prepare(selection) {
    const text = voiceText(selection);
    let config;
    try { config = JSON.parse(await readFile(this.configFile, "utf8")); } catch {}
    if (!validConfig(config)) throw new VoiceError("The Mac mini voice is unavailable.");
    const id = createHash("sha256").update(`${config.model}:${config.voice}:it:${text}`).digest("hex");
    try { await this.audio(id); return id; } catch (error) { if (error.status !== 404) throw error; }
    if (this.running.has(id)) return this.running.get(id);
    if (this.running.size) throw new VoiceError("Audio is being prepared. Try again shortly.", 429);
    const operation = this.generate(id, text, config).finally(() => this.running.delete(id));
    this.running.set(id, operation);
    return operation;
  }
  async generate(id, text, config) {
    const temporary = join(this.directory, `${id}.${randomUUID()}.tmp`);
    try {
      const audio = await this.synthesize(text, config);
      if (!validWave(audio)) throw Error("Invalid audio");
      await mkdir(this.directory, { recursive: true, mode: 0o700 });
      await writeFile(temporary, audio, { mode: 0o600, flag: "wx" });
      await rename(temporary, join(this.directory, id + ".wav"));
      return id;
    } catch {
      throw new VoiceError("Audio is unavailable. Try again shortly.");
    } finally { await rm(temporary, { force: true }).catch(() => {}); }
  }
  async audio(id) {
    if (!/^[a-f0-9]{64}$/.test(id)) throw new VoiceError("Audio not found.", 404);
    let audio;
    try { audio = await readFile(join(this.directory, id + ".wav")); }
    catch { throw new VoiceError("Audio not found.", 404); }
    if (!validWave(audio)) throw new VoiceError("Audio not found.", 404);
    return audio;
  }
}
