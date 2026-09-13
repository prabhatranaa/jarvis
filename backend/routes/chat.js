/**
 * routes/chat.js
 * POST /api/chat  { message: string, history: [{role, text}] }
 * -> { reply: string, toolsUsed?: [...] }
 *
 * Never throws a raw 500 with a stack trace to the client; always
 * responds with a clear, non-secret-leaking JSON error the frontend
 * can display.
 */

const { getGeminiReply } = require("../ai/gemini");

async function handleChat(req, res, body) {
  let parsed;
  try {
    parsed = JSON.parse(body || "{}");
  } catch {
    return sendJson(res, 400, { error: "Malformed JSON body." });
  }

  const { message, history } = parsed;
  if (!message || typeof message !== "string" || !message.trim()) {
    return sendJson(res, 400, { error: "A non-empty 'message' string is required." });
  }
  const safeHistory = Array.isArray(history)
    ? history.filter((m) => m && typeof m.text === "string" && (m.role === "user" || m.role === "assistant"))
    : [];

  try {
    const { reply, toolsUsed } = await getGeminiReply(message.trim(), safeHistory);
    return sendJson(res, 200, { reply, toolsUsed });
  } catch (err) {
    if (err.code === "NOT_CONFIGURED") {
      return sendJson(res, 200, {
        reply:
          "My reasoning engine isn't configured yet — add GEMINI_API_KEY to the server's .env file to enable real responses.",
        configured: false,
      });
    }
    console.error("[chat] Gemini error:", err.message);
    return sendJson(res, 502, {
      error: "I couldn't reach the AI backend just now. Please try again in a moment.",
    });
  }
}

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Content-Length": Buffer.byteLength(body),
  });
  res.end(body);
}

module.exports = { handleChat };
