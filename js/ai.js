/**
 * ai.js
 * ----------------------------------------------------------------------
 * Integration layer between the AEGIS interface and any AI backend.
 *
 * TODAY: sendToAI() resolves with a safe, local mock response so the
 * full experience works with zero configuration and no API key.
 *
 * LATER: point AEGIS_CONFIG.endpoint at a real backend (an n8n
 * webhook, a small server that calls OpenAI/Gemini, or any REST API)
 * and flip AEGIS_CONFIG.mode to "remote". No other file needs to
 * change — app.js only ever calls sendToAI(message).
 *
 * SECURITY NOTE: never put a provider API key in this file or any
 * other frontend code. Keys belong on a server/webhook that this
 * file calls over HTTPS; the browser should only ever see your own
 * endpoint URL.
 * ----------------------------------------------------------------------
 */

const AEGIS_CONFIG = {
  // "mock" — local canned/rule-based responses (default, no setup needed)
  // "remote" — calls AEGIS_CONFIG.endpoint with { message, history }
  mode: "mock",

  // Your own backend/webhook URL. Example targets:
  //   n8n:        "https://your-n8n-host/webhook/aegis"
  //   custom API: "https://your-api.example.com/assistant"
  // The backend is responsible for holding the real provider API key
  // (OpenAI, Gemini, Claude, etc.) and returning { reply: string }.
  endpoint: "",

  // Optional extra headers for the remote call (e.g. a shared secret
  // your own backend checks — still not a provider key).
  headers: {
    "Content-Type": "application/json",
  },

  // How much conversation history to send with each remote request.
  historyWindow: 8,
};

/**
 * Sends a user message to the AI backend and resolves with plain text.
 * @param {string} message - the user's utterance or typed command
 * @param {Array<{role: "user"|"assistant", text: string}>} history
 * @returns {Promise<string>}
 */
async function sendToAI(message, history = []) {
  if (AEGIS_CONFIG.mode === "remote" && AEGIS_CONFIG.endpoint) {
    return sendToRemoteBackend(message, history);
  }
  return sendToMockBrain(message, history);
}

/* ------------------------------------------------------------------ */
/* Remote backend (disabled until AEGIS_CONFIG.endpoint is set)        */
/* ------------------------------------------------------------------ */

async function sendToRemoteBackend(message, history) {
  try {
    const response = await fetch(AEGIS_CONFIG.endpoint, {
      method: "POST",
      headers: AEGIS_CONFIG.headers,
      body: JSON.stringify({
        message,
        history: history.slice(-AEGIS_CONFIG.historyWindow),
      }),
    });

    if (!response.ok) throw new Error(`Backend responded with ${response.status}`);

    const data = await response.json();
    if (typeof data.reply !== "string") throw new Error("Malformed backend response");
    return data.reply;
  } catch (err) {
    console.error("[AEGIS] Remote backend error:", err);
    return "I'm unable to reach my connected systems right now. Falling back to local reasoning isn't configured for this request — please check the backend connection.";
  }
}

/* ------------------------------------------------------------------ */
/* Mock brain — lightweight, deterministic, no network required        */
/* ------------------------------------------------------------------ */

const MOCK_RULES = [
  {
    test: /\b(hello|hi|hey)\b.*\b(aegis|jarvis)?\b|^(hello|hi|hey)$/i,
    replies: [
      "Good to see you. How may I assist you?",
      "Online and listening. What do you need?",
      "Hello. Systems are nominal — go ahead.",
    ],
  },
  {
    test: /what can you do|capabilit|help me/i,
    replies: [
      "I can assist with information, quick calculations, reminders, and connected automation once a backend is linked. Ask me anything.",
    ],
  },
  {
    test: /\btime\b/i,
    dynamic: () => `The local time is ${new Date().toLocaleTimeString()}.`,
  },
  {
    test: /\bdate\b|today/i,
    dynamic: () => `Today is ${new Date().toLocaleDateString(undefined, { weekday: "long", year: "numeric", month: "long", day: "numeric" })}.`,
  },
  {
    test: /who (are|r) you|your name/i,
    replies: ["I'm AEGIS — an interface built to demonstrate an autonomous assistant architecture. Currently running on local logic until a live model is connected."],
  },
  {
    test: /\bthank(s| you)\b/i,
    replies: ["Anytime.", "Of course.", "Glad to help."],
  },
  {
    test: /\b(status|diagnostic|system check)\b/i,
    replies: ["All systems nominal. Core stable, signal strong, no faults detected."],
  },
  {
    test: /\bjoke\b/i,
    replies: ["I calculated the odds of that being funny. They were not favorable — but here goes: a query walks into a database and asks for a table for two."],
  },
  {
    test: /\bweather\b/i,
    replies: ["I don't have a live weather feed wired up yet — connect a weather API in ai.js and I'll report conditions on request."],
  },
  {
    test: /\bstop|cancel|never mind\b/i,
    replies: ["Understood. Standing by."],
  },
];

const FALLBACK_REPLIES = [
  "Noted. I don't have a live reasoning model connected yet, but that request has been logged for when one is.",
  "I can hold that request — once an AI backend is linked in ai.js, I'll respond with full reasoning instead of this local placeholder.",
  "Acknowledged. Running in local mode right now, so responses are limited — connect a model to unlock full capability.",
];

function sendToMockBrain(message) {
  const delay = 650 + Math.random() * 550;
  return new Promise((resolve) => {
    setTimeout(() => {
      const trimmed = message.trim();
      for (const rule of MOCK_RULES) {
        if (rule.test.test(trimmed)) {
          if (rule.dynamic) return resolve(rule.dynamic());
          const options = rule.replies;
          return resolve(options[Math.floor(Math.random() * options.length)]);
        }
      }
      resolve(FALLBACK_REPLIES[Math.floor(Math.random() * FALLBACK_REPLIES.length)]);
    }, delay);
  });
}

window.sendToAI = sendToAI;
window.AEGIS_CONFIG = AEGIS_CONFIG;
