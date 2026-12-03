(function () {
  const SpeechRecognitionImpl = window.SpeechRecognition || window.webkitSpeechRecognition;
  const isRecognitionSupported = !!SpeechRecognitionImpl;

  const WAKE_PATTERN = /\b(hey\s+)?jarvis\b[,:]?\s*/i;
  const MAX_RESTART_BACKOFF_MS = 8000;
  const MAX_RAPID_ERRORS = 6;

  let recognition = null;
  let listening = false;
  let mode = "idle";
  let restartTimer = null;
  let restartBackoff = 500;
  let rapidErrorCount = 0;
  let lastErrorAt = 0;
  let stoppedIntentionally = false;

  const listeners = { start: [], result: [], wake: [], end: [], error: [] };

  function on(event, cb) {
    if (listeners[event]) listeners[event].push(cb);
  }

  function emit(event, payload) {
    (listeners[event] || []).forEach((cb) => {
      try {
        cb(payload);
      } catch (e) {
        console.error(`[JARVIS voice] listener for "${event}" threw:`, e);
      }
    });
  }

  function startRecognition() {
    try {
      recognition.start();
    } catch (err) {
      if (err instanceof DOMException && err.name === "InvalidStateError") return;
      console.warn("[JARVIS voice] Could not restart recognition:", err.message || err);
    }
  }

  function handleWakeWord(final, interim) {
    const probe = `${final} ${interim}`;
    if (!WAKE_PATTERN.test(probe)) return false;

    if (window.JarvisTts && window.JarvisTts.speaking) {
      window.JarvisTts.stop();
    }

    const afterWake = final.replace(WAKE_PATTERN, "").trim();
    emit("wake");

    if (afterWake) {
      emit("result", { interim: "", final: afterWake, isFinal: true });
    } else {
      mode = "command";
      emit("result", { interim: "Listening…", final: "", isFinal: false });
    }
    return true;
  }

  if (isRecognitionSupported) {
    recognition = new SpeechRecognitionImpl();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = "en-US";
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      listening = true;
      rapidErrorCount = 0;
      restartBackoff = 500;
      emit("start", { mode });
    };

    recognition.onresult = (event) => {
      let interim = "";
      let final = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcript = event.results[i][0].transcript;
        if (event.results[i].isFinal) final += transcript;
        else interim += transcript;
      }

      if (mode === "standby") {
        handleWakeWord(final, interim);
        return;
      }

      const shown = final || interim;
      emit("result", { interim: shown, final, isFinal: !!final.trim() });
      if (final.trim()) {
        mode = "idle";
        stopListening();
      }
    };

    recognition.onerror = (event) => {
      let message = "Voice input encountered an error.";
      let fatal = false;

      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        message = "Microphone access was denied. Enable it in your browser settings to use voice input.";
        fatal = true;
      } else if (event.error === "no-speech") {
        message = mode === "standby" ? "" : "No speech detected.";
      } else if (event.error === "network") {
        message = "Voice recognition network error.";
      } else if (event.error === "audio-capture") {
        message = "No microphone was found.";
        fatal = true;
      }

      const now = Date.now();
      if (now - lastErrorAt < 2000) rapidErrorCount++;
      else rapidErrorCount = 0;
      lastErrorAt = now;

      if (fatal || rapidErrorCount > MAX_RAPID_ERRORS) {
        mode = "idle";
        stoppedIntentionally = true;
      }

      if (message) emit("error", { error: event.error, message, fatal });
    };

    recognition.onend = () => {
      listening = false;
      emit("end", { mode });

      if (mode !== "idle" && !stoppedIntentionally && document.visibilityState !== "hidden") {
        clearTimeout(restartTimer);
        restartTimer = setTimeout(() => {
          startRecognition();
        }, restartBackoff);
        restartBackoff = Math.min(restartBackoff * 1.6, MAX_RESTART_BACKOFF_MS);
      }
    };

    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && mode !== "idle" && !listening && !stoppedIntentionally) {
        startRecognition();
      }
    });
  }

  function enableWakeWordStandby() {
    if (!isRecognitionSupported) {
      emit("error", {
        error: "unsupported",
        message: "Wake-word listening isn't supported in this browser. Chrome or Edge on desktop/Android work best; use the mic button or text input instead.",
        fatal: true,
      });
      return false;
    }
    stoppedIntentionally = false;
    mode = "standby";
    if (!listening) {
      startRecognition();
    }
    return true;
  }

  function startListening() {
    if (!isRecognitionSupported) {
      emit("error", { error: "unsupported", message: "Speech recognition isn't supported in this browser. Try Chrome or Edge, or use text input instead.", fatal: true });
      return false;
    }
    stoppedIntentionally = false;
    mode = "command";
    if (listening) {
      recognition.stop();
      setTimeout(() => {
        startRecognition();
      }, 120);
      return true;
    }
    try {
      recognition.start();
      return true;
    } catch (err) {
      emit("error", { error: "start-failed", message: "Could not start voice input.", fatal: false });
      return false;
    }
  }

  function stopListening() {
    if (recognition && listening) recognition.stop();
  }

  function disableWakeWordStandby() {
    stoppedIntentionally = true;
    mode = "idle";
    clearTimeout(restartTimer);
    if (recognition && listening) recognition.stop();
  }

  window.JarvisVoice = {
    isRecognitionSupported,
    enableWakeWordStandby,
    disableWakeWordStandby,
    startListening,
    stopListening,
    on,
    get listening() {
      return listening;
    },
    get mode() {
      return mode;
    },
  };
})();
