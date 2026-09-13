/**
 * routes/tts.js
 * POST /api/tts  { text: string }
 * -> audio/mpeg stream on success
 * -> 501 JSON { error, configured: false } if ElevenLabs isn't set up,
 *    so the frontend can fall back to browser speech synthesis instead
 *    of crashing or faking audio.
 */

const MAX_TTS_CHARS = 2000;

async function handleTts(req, res, body) {
  let parsed;
  try {
    parsed = JSON.parse(body || "{}");
  } catch {
    return sendJson(res, 400, { error: "Malformed JSON body." });
  }

  const text = (parsed.text || "").toString().trim();
  if (!text) return sendJson(res, 400, { error: "A non-empty 'text' string is required." });

  const apiKey = process.env.ELEVENLABS_API_KEY;
  const voiceId = process.env.ELEVENLABS_VOICE_ID;

  if (!apiKey || !voiceId) {
    return sendJson(res, 501, {
      error:
        "ElevenLabs isn't configured on this server (missing ELEVENLABS_API_KEY or ELEVENLABS_VOICE_ID). Falling back to browser speech synthesis.",
      configured: false,
    });
  }

  try {
    const upstream = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "audio/mpeg",
        "xi-api-key": apiKey,
      },
      body: JSON.stringify({
        text: text.slice(0, MAX_TTS_CHARS),
        model_id: "eleven_multilingual_v2",
        voice_settings: { stability: 0.55, similarity_boost: 0.75, style: 0.15, use_speaker_boost: true },
      }),
    });

    if (!upstream.ok || !upstream.body) {
      const errText = await upstream.text().catch(() => "");
      console.error("[tts] ElevenLabs error:", upstream.status, errText.slice(0, 300));
      return sendJson(res, 502, {
        error: "The voice service failed to generate audio. Falling back to browser speech synthesis.",
        configured: true,
      });
    }

    res.writeHead(200, { "Content-Type": "audio/mpeg", "Cache-Control": "no-store" });
    const reader = upstream.body.getReader();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      res.write(Buffer.from(value));
    }
    res.end();
  } catch (err) {
    console.error("[tts] Unexpected error:", err.message);
    if (!res.headersSent) {
      sendJson(res, 502, { error: "Voice synthesis failed unexpectedly.", configured: true });
    } else {
      res.end();
    }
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

module.exports = { handleTts };
