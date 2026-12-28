const JARVIS_CONFIG = {
  apiBase: "http://127.0.0.1:8000",
  historyWindow: 12,
};

async function sendMessage(message, history = []) {
  const trimmedHistory = history
    .slice(-JARVIS_CONFIG.historyWindow)
    .map((m) => ({ role: m.role, text: m.text }));

  try {
    const pdfActive = window.JARVIS_PDF_ACTIVE === true;
    const endpoint = pdfActive ? "/ask-pdf" : "/chat";
    const body = pdfActive
      ? { question: message }
      : { message, history: trimmedHistory };

    const response = await fetch(`${JARVIS_CONFIG.apiBase}${endpoint}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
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

    const reply = pdfActive ? data.answer : data.reply;
    if (typeof reply !== "string") {
      throw new Error("Backend response did not include an answer.");
    }

    const result = {
      reply,
      toolsUsed: data.toolsUsed || [],
      provider: data.provider || "unknown",
      latencyMs: typeof data.latency_ms === "number" ? data.latency_ms : null,
      sourcePages: pdfActive && Array.isArray(data.source_pages)
        ? data.source_pages
        : [],
    };
    console.log(
      `[JARVIS] ${result.provider} · ${result.latencyMs == null ? "latency unavailable" : `${Math.round(result.latencyMs)}ms`}`,
    );
    return result;
  } catch (err) {
    console.error("[JARVIS] Backend chat error:", err);
    return {
      reply: "I can't reach my FastAPI backend right now. Make sure the JARVIS server is running on port 8000 and try again.",
      toolsUsed: [],
      failed: true,
    };
  }
}

async function uploadPdf(file) {
  if (!file) return { failed: true, status: "No PDF selected." };

  const form = new FormData();
  form.append("file", file);

  try {
    const response = await fetch(`${JARVIS_CONFIG.apiBase}/upload-pdf`, {
      method: "POST",
      body: form,
    });
    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.detail || "PDF upload failed.");
    }

    window.JARVIS_PDF_ACTIVE = true;
    window.JARVIS_PDF_FILENAME = data.filename;
    console.log(
      `[JARVIS] PDF indexed: ${data.filename} · ${data.pages_indexed} pages · ${data.chunks_created} chunks`,
    );
    return { ...data, failed: false };
  } catch (err) {
    console.error("[JARVIS] PDF upload error:", err);
    return { failed: true, status: err.message };
  }
}

window.sendMessage = sendMessage;
window.sendToAI = sendMessage;
window.uploadPdf = uploadPdf;
window.JARVIS_CONFIG = JARVIS_CONFIG;
