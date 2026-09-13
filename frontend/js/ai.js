/**
 * ai.js
 * ----------------------------------------------------------------------
 * Talks to the JARVIS backend's /api/chat endpoint, which is the only
 * place a real AI provider key ever lives (see backend/ai/gemini.js).
 * This file never contains a provider API key and never fabricates a
 * response on its own — if the backend is unreachable or misconfigured
 * it surfaces that honestly instead of pretending to think.
 * ----------------------------------------------------------------------
 */

const JARVIS_CONFIG = {
  // Same-origin by default: the backend (backend/server.js) also serves
  // this frontend, so relative paths work whether you open
  // http://localhost:3000 or deploy frontend + backend together.
  // If you host the frontend separately from the backend, set this to
  // the backend's full URL, e.g. "https://api.your-domain.com".
  apiBase: "http://localhost:3000",

  // How many prior turns to send for conversation context.
  historyWindow: 12,
};

/**
 * Sends a user message (plus recent history) to the backend.
 * @param {string} message
 * @param {Array<{role: "user"|"assistant", text: string}>} history
 * @returns {Promise<{reply: string, toolsUsed: Array}>}
 */
async function sendToAI(message, history = []) {
  const trimmedHistory = history
    .slice(-JARVIS_CONFIG.historyWindow)
    .map((m) => ({ role: m.role, text: m.text }));

  try {
    const response = await fetch(`${JARVIS_CONFIG.apiBase}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message, history: trimmedHistory }),
    });

    const data = await response.json().catch(() => null);

    if (!data) {
      throw new Error("Malformed response from backend.");
    }

    if (!response.ok) {
      throw new Error(data.error || `Backend responded with ${response.status}`);
    }

    if (typeof data.reply !== "string") {
      throw new Error("Backend response did not include a reply.");
    }

    return { reply: data.reply, toolsUsed: data.toolsUsed || [] };
  } catch (err) {
    console.error("[JARVIS] Backend chat error:", err);
    return {
      reply: "I can't reach my backend right now. Make sure the JARVIS server is running (node backend/server.js) and try again.",
      toolsUsed: [],
      failed: true,
    };
  }
}

window.sendToAI = sendToAI;
window.JARVIS_CONFIG = JARVIS_CONFIG;
