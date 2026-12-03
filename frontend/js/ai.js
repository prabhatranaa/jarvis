const JARVIS_CONFIG = {
  apiBase: "",
  historyWindow: 12,
};

async function sendMessage(message, history = []) {
  const trimmedHistory = history
    .slice(-JARVIS_CONFIG.historyWindow)
    .map((m) => ({ role: m.role, text: m.text }));

  try {
    const response = await fetch(`${JARVIS_CONFIG.apiBase}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message, history: trimmedHistory }),
    });

    let data;
    try {
      data = await response.json();
    } catch (err) {
      if (err instanceof SyntaxError) {
        throw new Error("Malformed response from backend.");
      }
      throw err;
    }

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

window.sendMessage = sendMessage;
window.sendToAI = sendMessage;
window.JARVIS_CONFIG = JARVIS_CONFIG;
