/**
 * voice.js
 * Wraps the Web Speech API (SpeechRecognition + SpeechSynthesis) behind
 * a small event-driven interface so app.js never touches browser APIs
 * directly. Degrades gracefully when a browser lacks support.
 */

(function () {
  const SpeechRecognitionImpl = window.SpeechRecognition || window.webkitSpeechRecognition;
  const synth = window.speechSynthesis;

  let recognition = null;
  let listening = false;
  let muted = false;
  let voicesCache = [];

  const listeners = {
    start: [],
    result: [],
    end: [],
    error: [],
    volume: [],
  };

  function on(event, cb) {
    if (listeners[event]) listeners[event].push(cb);
  }

  function emit(event, payload) {
    (listeners[event] || []).forEach((cb) => cb(payload));
  }

  const isRecognitionSupported = !!SpeechRecognitionImpl;
  const isSynthesisSupported = !!synth;

  if (isRecognitionSupported) {
    recognition = new SpeechRecognitionImpl();
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.lang = "en-US";
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      listening = true;
      emit("start");
    };

    recognition.onresult = (event) => {
      let interim = "";
      let final = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcript = event.results[i][0].transcript;
        if (event.results[i].isFinal) final += transcript;
        else interim += transcript;
      }
      emit("result", { interim, final, isFinal: !!final });
    };

    recognition.onerror = (event) => {
      let message = "Voice input encountered an error.";
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        message = "Microphone access was denied. Enable it in your browser settings to use voice input.";
      } else if (event.error === "no-speech") {
        message = "No speech detected.";
      } else if (event.error === "network") {
        message = "Voice recognition network error.";
      }
      emit("error", { error: event.error, message });
    };

    recognition.onend = () => {
      listening = false;
      emit("end");
    };
  }

  function startListening() {
    if (!isRecognitionSupported) {
      emit("error", { error: "unsupported", message: "Speech recognition isn't supported in this browser. Try Chrome or Edge, or use text input instead." });
      return false;
    }
    if (listening) return true;
    try {
      recognition.start();
      return true;
    } catch (err) {
      emit("error", { error: "start-failed", message: "Could not start voice input." });
      return false;
    }
  }

  function stopListening() {
    if (recognition && listening) recognition.stop();
  }

  function pickVoice() {
    if (!voicesCache.length) voicesCache = synth.getVoices();
    // Prefer a clear, neutral English voice if available.
    return (
      voicesCache.find((v) => /en-GB/i.test(v.lang) && /male/i.test(v.name)) ||
      voicesCache.find((v) => /en/i.test(v.lang)) ||
      voicesCache[0] ||
      null
    );
  }

  if (isSynthesisSupported) {
    synth.onvoiceschanged = () => {
      voicesCache = synth.getVoices();
    };
  }

  function speak(text) {
    if (!isSynthesisSupported || muted || !text) return;
    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const voice = pickVoice();
    if (voice) utterance.voice = voice;
    utterance.rate = 1.02;
    utterance.pitch = 0.92;
    utterance.volume = 1;
    synth.speak(utterance);
  }

  function setMuted(value) {
    muted = value;
    if (muted) synth && synth.cancel();
  }

  window.AegisVoice = {
    isRecognitionSupported,
    isSynthesisSupported,
    startListening,
    stopListening,
    speak,
    setMuted,
    on,
    get listening() {
      return listening;
    },
  };
})();
