/**
 * voice.js
 * ----------------------------------------------------------------------
 * Wraps the Web Speech API (SpeechRecognition) behind a small
 * event-driven interface, adding:
 *
 *  1. A "standby" continuous-listening mode that watches for the wake
 *     phrase ("jarvis", "hey jarvis", "jarvis, ...") and only then
 *     emits a "wake" / "command" event — so the mic doesn't need to be
 *     clicked every time.
 *  2. A manual push-to-talk fallback (the mic button) that always
 *     works, wake-word support or not.
 *  3. Honest, documented browser limitations: true OS-level always-on
 *     wake-word detection is not possible from a web page. This is the
 *     best foreground (tab must be open, mic permission granted)
 *     approximation using the standard SpeechRecognition API, with
 *     graceful auto-restart and backoff so it doesn't loop forever on
 *     failure.
 *
 * Speech OUTPUT (text-to-speech) lives in tts.js, which this file does
 * not touch — voice.js is input-only.
 * ----------------------------------------------------------------------
 */

(function () {
  const SpeechRecognitionImpl = window.SpeechRecognition || window.webkitSpeechRecognition;
  const isRecognitionSupported = !!SpeechRecognitionImpl;

  const WAKE_PATTERN = /\b(hey\s+)?jarvis\b[,:]?\s*/i;
  const MAX_RESTART_BACKOFF_MS = 8000;
  const MAX_RAPID_ERRORS = 6; // stop auto-restarting after this many quick failures

  let recognition = null;
  let listening = false; // recognition engine is actively running
  let mode = "idle"; // "idle" | "standby" (wake-word) | "command" (push-to-talk or post-wake capture)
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
  const probe = `${final} ${interim}`;

  if (WAKE_PATTERN.test(probe)) {
    // Immediately stop JARVIS speech when the wake word is detected.
    if (window.JarvisTts && window.JarvisTts.speaking) {
      window.JarvisTts.stop();
    }

    // Wake word heard. If a command trails it in the same
    // utterance ("Jarvis, explain AI agents"), capture that
    // immediately; otherwise switch to command mode and wait
    // for the next utterance.
    const afterWake = final.replace(WAKE_PATTERN, "").trim();

    emit("wake");

    if (afterWake) {
      emit("result", {
        interim: "",
        final: afterWake,
        isFinal: true
      });
    } else {
      mode = "command";
      emit("result", {
        interim: "Listening…",
        final: "",
        isFinal: false
      });
    }
  }

  return;
}
      // command mode (post-wake capture or manual push-to-talk)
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

      // Auto-restart while standing by for the wake word, with backoff,
      // unless the user (or a fatal error) intentionally stopped it.
      if (mode !== "idle" && !stoppedIntentionally && document.visibilityState !== "hidden") {
        clearTimeout(restartTimer);
        restartTimer = setTimeout(() => {
          try {
            recognition.start();
          } catch {
            /* already running or briefly unavailable — next onend retries */
          }
        }, restartBackoff);
        restartBackoff = Math.min(restartBackoff * 1.6, MAX_RESTART_BACKOFF_MS);
      }
    };

    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && mode !== "idle" && !listening && !stoppedIntentionally) {
        try {
          recognition.start();
        } catch {
          /* ignore */
        }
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
      try {
        recognition.start();
      } catch {
        /* already starting */
      }
    }
    return true;
  }

  function startListening() {
    // Manual push-to-talk: works even without wake-word standby.
    if (!isRecognitionSupported) {
      emit("error", { error: "unsupported", message: "Speech recognition isn't supported in this browser. Try Chrome or Edge, or use text input instead.", fatal: true });
      return false;
    }
    stoppedIntentionally = false;
    mode = "command";
    if (listening) {
      // Restart cleanly so onresult's fresh resultIndex logic applies.
      recognition.stop();
      setTimeout(() => {
        try {
          recognition.start();
        } catch {
          /* ignore */
        }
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
