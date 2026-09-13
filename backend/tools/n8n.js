/**
 * n8n.js
 * Forwards a tool/workflow request to an n8n webhook, if one is
 * configured via N8N_WEBHOOK_URL. This is the seam described in the
 * project spec:
 *
 *   JARVIS -> Gemini -> tool decision -> n8n webhook -> workflow -> result -> Gemini -> JARVIS
 *
 * n8n is entirely optional — basic AI conversation and the built-in
 * tools (weather, time) work without it. This module never fakes a
 * result: if the webhook isn't configured or the call fails, it throws
 * a clear error for the caller to surface honestly.
 */

async function runN8nWorkflow({ action, payload } = {}) {
  const url = process.env.N8N_WEBHOOK_URL;
  if (!url) {
    throw new Error(
      "n8n is not configured on this server. Set N8N_WEBHOOK_URL in .env to enable workflow/automation tools (Gmail, Calendar, Sheets, GitHub, etc.)."
    );
  }

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, payload }),
  });

  if (!res.ok) {
    throw new Error(`n8n webhook returned an error (${res.status}).`);
  }

  const contentType = res.headers.get("content-type") || "";
  return contentType.includes("application/json") ? res.json() : { raw: await res.text() };
}

module.exports = { runN8nWorkflow };
