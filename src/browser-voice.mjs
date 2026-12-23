import { cardForId } from './data.mjs';
import { spokenAnswer } from './presentation.mjs';

export function createBrowserVoice({ onState, onError }) {
  const synth = globalThis.speechSynthesis;
  let active;
  function stop() {
    if (!active) return;
    active = null;
    synth.cancel();
    onState({ key: null, preparing: false });
  }
  function play({ verbId, cardId }, key) {
    const toggle = active?.key === key;
    stop();
    if (toggle) return;
    const unavailable = () => onError('Enable an Italian voice on your device to hear pronunciation.');
    if (!synth || !globalThis.SpeechSynthesisUtterance) return unavailable();
    try {
      const utterance = new SpeechSynthesisUtterance(verbId || spokenAnswer(cardForId(cardId)));
      utterance.lang = 'it-IT';
      const voices = synth.getVoices().filter(v => /^it([-_]|$)/i.test(v.lang));
      const voice = voices.find(v => v.localService) || voices[0];
      if (voice) utterance.voice = voice;
      const finish = failed => {
        if (active?.utterance !== utterance) return;
        active = null;
        onState({ key: null, preparing: false });
        if (failed) unavailable();
      };
      utterance.onend = () => finish(false);
      utterance.onerror = () => finish(true);
      active = { key, utterance };
      onState({ key, preparing: false });
      synth.speak(utterance);
    } catch {
      stop();
      unavailable();
    }
  }
  return { play, stop };
}
