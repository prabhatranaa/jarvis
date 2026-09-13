/**
 * tts.js
 * ----------------------------------------------------------------------
 * Speech OUTPUT for JARVIS. Tries the real backend /api/tts route
 * (ElevenLabs) first; if that isn't configured or fails, falls back to
 * the browser's built-in speechSynthesis so the app never goes silent
 * or crashes. Never puts an API key in this file — audio comes back
 * from our own backend, already synthesized.
 *
 * Whichever path is used, this module analyses real playback amplitude
 * via the Web Audio API (AnalyserNode) and reports it through the
 * "level" event so three-scene.js can drive the 3D core off actual
 * audio rather than a fake/random animation. For the browser-TTS
 * fallback there is no accessible audio stream to analyse (browsers do
 * not expose one), so a gentle synthetic envelope is used instead —
 * documented here rather than pretended to be real analysis.
 * ----------------------------------------------------------------------
 */

(function () {
  let enabled = true;
  let audioCtx = null;
  let analyser = null;
  let sourceNode = null;
  let currentAudioEl = null;
  let lastText = "";
  let speaking = false;
  let fallbackRaf = null;

  const listeners = { start: [], end: [], level: [], error: [] };
  function on(event, cb) {
    if (listeners[event]) listeners[event].push(cb);
  }
  function emit(event, payload) {
    (listeners[event] || []).forEach((cb) => {
      try {
        cb(payload);
      } catch (e) {
        console.error(`[JARVIS tts] listener for "${event}" threw:`, e);
      }
    });
  }

  function ensureAudioContext() {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) audioCtx = new Ctx();
    }
    return audioCtx;
  }

  function stop(emitEnd = true) {
  speaking = false;

  if (window.speechSynthesis) {
    window.speechSynthesis.cancel();
  }

  if (currentAudioEl) {
    currentAudioEl.pause();
    currentAudioEl.currentTime = 0;
  }

  cancelAnimationFrame(fallbackRaf);
  emit("level", 0);

  if (emitEnd) {
    emit("end");
  }
}

  function replay() {
    if (lastText) speak(lastText, { isReplay: true });
  }
function cleanTextForSpeech(text) {
  return String(text || "")
    // Markdown bold / italic
    .replace(/\*\*\*(.*?)\*\*\*/g, "$1")
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/\*(.*?)\*/g, "$1")
    // Markdown headings
    .replace(/^#{1,6}\s*/gm, "")
    // Markdown bullets
    .replace(/^\s*[-*+]\s+/gm, "")
    // Markdown code
    .replace(/`([^`]+)`/g, "$1")
    // Markdown links: [text](url) -> text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    // Em dash / en dash -> natural pause
    .replace(/[—–]/g, ", ")
    // Remove remaining decorative symbols
    .replace(/[*_~]/g, "")
    // Remove emojis
.replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2300}-\u{23FF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}\u{1F3FB}-\u{1F3FF}]/gu, "")
    // Clean repeated punctuation/spaces
    .replace(/\s+/g, " ")
    .trim();
}
  async function speak(text, opts = {}) {
  if (!text) return;

  const speechText = cleanTextForSpeech(text);
  if (!speechText) return;

  lastText = text;
    if (!enabled) return;

    stop(false); // stop previous audio without telling app that new speech ended

    const playedViaElevenLabs = await tryElevenLabs(speechText).catch((err) => {
      console.warn("[JARVIS tts] ElevenLabs path failed, falling back:", err.message);
      return false;
    });

    if (!playedViaElevenLabs) speakWithBrowserTts(speechText);
  }

  async function tryElevenLabs(text) {
    const apiBase = (window.JARVIS_CONFIG && window.JARVIS_CONFIG.apiBase) || "";
    const res = await fetch(`${apiBase}/api/tts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    });

    if (!res.ok) {
      // 501/502 with a JSON explanation means "not configured" or
      // "failed" — both are expected, honest fallback triggers.
      return false;
    }

    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const audioEl = new Audio(url);
    currentAudioEl = audioEl;

    const ctx = ensureAudioContext();
    if (ctx) {
      if (ctx.state === "suspended") await ctx.resume().catch(() => {});
      sourceNode = ctx.createMediaElementSource(audioEl);
      analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      sourceNode.connect(analyser);
      analyser.connect(ctx.destination);
      runRealAnalyser();
    }

    speaking = true;
    emit("start");
    audioEl.play().catch((err) => {
      console.warn("[JARVIS tts] Audio playback blocked:", err.message);
    });
    audioEl.onended = () => {
      URL.revokeObjectURL(url);
      speaking = false;
      cancelAnimationFrame(fallbackRaf);
      emit("level", 0);
      emit("end");
    };
    return true;
  }

  function runRealAnalyser() {
    if (!analyser) return;
    const data = new Uint8Array(analyser.frequencyBinCount);
    const tick = () => {
      if (!speaking) return;
      analyser.getByteFrequencyData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i++) sum += data[i];
      const level = Math.min(1, sum / data.length / 140); // normalize roughly to 0..1
      emit("level", level);
      fallbackRaf = requestAnimationFrame(tick);
    };
    tick();
  }

  function speakWithBrowserTts(text) {
    const synth = window.speechSynthesis;
    if (!synth) {
      emit("error", { message: "No speech synthesis available in this browser." });
      return;
    }
    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const voices = synth.getVoices();
    const voice =
      voices.find((v) => /en-GB/i.test(v.lang) && /male/i.test(v.name)) ||
      voices.find((v) => /en/i.test(v.lang)) ||
      voices[0] ||
      null;
    if (voice) utterance.voice = voice;
    utterance.rate = 1.02;
    utterance.pitch = 0.92;
    utterance.volume = 1;

    speaking = true;
    emit("start");
    utterance.onend = () => {
      speaking = false;
      cancelAnimationFrame(fallbackRaf);
      emit("level", 0);
      emit("end");
    };
    utterance.onerror = () => {
      speaking = false;
      emit("level", 0);
      emit("end");
    };
    synth.speak(utterance);

    // Synthetic amplitude envelope — browsers don't expose a real audio
    // stream for speechSynthesis, so this is a documented approximation,
    // not fake data pretending to be a live analysis.
    const start = performance.now();
    const tick = () => {
      if (!speaking) return;
      const t = (performance.now() - start) / 1000;
      const level = 0.35 + Math.abs(Math.sin(t * 6)) * 0.5;
      emit("level", level);
      fallbackRaf = requestAnimationFrame(tick);
    };
    tick();
  }

  function setEnabled(value) {
    enabled = value;
    if (!enabled) stop();
  }

  window.JarvisTts = {
    speak,
    stop,
    replay,
    setEnabled,
    on,
    get speaking() {
      return speaking;
    },
  };
})();
