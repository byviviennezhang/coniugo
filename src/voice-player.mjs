// One reusable element, unlocked in the original tap before Magpie prepares audio.
const SILENCE = "data:audio/wav;base64,UklGRiQCAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQACAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==";

export function createVoicePlayer({ Audio = globalThis.Audio, fetch = globalThis.fetch, URL = globalThis.URL, onState = () => {}, onError = () => {} } = {}) {
  let audio, objectUrl, generation = 0, active = null, controller, finish;
  function stop() {
    generation++;
    controller?.abort();
    controller = null;
    audio?.pause();
    if (audio) { audio.onended = null; audio.onerror = null; }
    finish?.();
    finish = null;
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = null;
    active = null;
    onState({ key: null, preparing: false });
  }
  async function play(selection, key) {
    if (active === key) { stop(); return; }
    stop();
    const ticket = generation;
    const current = () => ticket === generation;
    controller = new AbortController();
    active = key;
    onState({ key, preparing: true });
    try {
      audio ??= new Audio();
      audio.setAttribute("playsinline", "");
      audio.src = SILENCE;
      // This call must happen synchronously during the speaker-button gesture.
      void audio.play().then(() => { if (current() && audio.src === SILENCE) audio.pause(); }).catch(() => {});
      const response = await fetch("./api/voice/prepare", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(selection),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(60_000)]),
      });
      if (!current()) return;
      if (!response.ok) throw Error("Audio is unavailable. Try again shortly.");
      const clip = await response.json();
      if (!current()) return;
      if (!/^[a-f0-9]{64}$/.test(clip.id)) throw Error("Audio is unavailable.");
      const file = await fetch(`./api/voice/audio/${clip.id}`, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20_000)]) });
      if (!file.ok) throw Error("Audio is unavailable. Try again shortly.");
      const blob = await file.blob();
      if (!current()) return;
      objectUrl = URL.createObjectURL(blob);
      audio.src = objectUrl;
      onState({ key, preparing: false });
      await new Promise((resolve, reject) => {
        finish = resolve;
        audio.onended = resolve;
        audio.onerror = () => reject(Error("Audio could not play. Tap again."));
        void audio.play().catch(() => { if (current()) reject(Error("Tap the speaker again to allow audio.")); });
      });
    } catch (error) {
      if (current()) onError(error.message || "Audio is unavailable. Try again shortly.");
    } finally { if (current()) stop(); }
  }
  return { play, stop };
}
