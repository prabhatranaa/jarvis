/**
 * server.js
 * JARVIS backend — a dependency-free Node.js HTTP server. No `npm
 * install` is required to run it: it uses only Node's built-in http,
 * fs, path, and (Node 18+) global fetch. This keeps setup to
 * "node backend/server.js" with nothing to fail to install offline.
 *
 * Responsibilities:
 *  - POST /api/chat   -> Gemini (with real tool-calling: weather, time, n8n)
 *  - POST /api/tts    -> ElevenLabs speech synthesis (graceful fallback signal)
 *  - GET  /api/health -> quick config/status check
 *  - Serves the static frontend/ folder (so one command runs the whole app)
 *
 * Secrets (GEMINI_API_KEY, ELEVENLABS_API_KEY, etc.) are read from
 * process.env / .env here only — never sent to the browser.
 */

const http = require("http");
const fs = require("fs");
const path = require("path");
const { loadEnv } = require("./lib/env");
const { handleChat } = require("./routes/chat");
const { handleTts } = require("./routes/tts");

loadEnv();

const PORT = Number(process.env.PORT) || 3000;
const FRONTEND_DIR = path.join(__dirname, "..", "frontend");
const MAX_BODY_BYTES = 1024 * 1024; // 1MB — plenty for a chat message

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error("Request body too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function setCors(res) {
  // Same-origin by default since the backend also serves the frontend,
  // but this keeps local dev flexible (e.g. Live Server on another port).
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
}

function serveStatic(req, res) {
  const urlPath = decodeURIComponent(req.url.split("?")[0]);
  let filePath = path.join(FRONTEND_DIR, urlPath === "/" ? "index.html" : urlPath);

  // Prevent path traversal outside the frontend directory.
  if (!filePath.startsWith(FRONTEND_DIR)) {
    res.writeHead(403);
    return res.end("Forbidden");
  }

  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      // SPA-friendly fallback for the root app shell.
      filePath = path.join(FRONTEND_DIR, "index.html");
    }
    fs.readFile(filePath, (readErr, data) => {
      if (readErr) {
        res.writeHead(404);
        return res.end("Not found");
      }
      const ext = path.extname(filePath);
      res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
      res.end(data);
    });
  });
}

const server = http.createServer(async (req, res) => {
  setCors(res);

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    return res.end();
  }

  const urlPath = req.url.split("?")[0];

  try {
    if (req.method === "POST" && urlPath === "/api/chat") {
      const body = await readBody(req);
      return handleChat(req, res, body);
    }

    if (req.method === "POST" && urlPath === "/api/tts") {
      const body = await readBody(req);
      return handleTts(req, res, body);
    }

    if (req.method === "GET" && urlPath === "/api/health") {
      const status = {
        ok: true,
        gemini: Boolean(process.env.GEMINI_API_KEY),
        nvidia: Boolean(process.env.NVIDIA_API_KEY),
        elevenlabs: Boolean(process.env.ELEVENLABS_API_KEY && process.env.ELEVENLABS_VOICE_ID),
        n8n: Boolean(process.env.N8N_WEBHOOK_URL),
      };
      const bodyStr = JSON.stringify(status);
      res.writeHead(200, { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(bodyStr) });
      return res.end(bodyStr);
    }

    if (req.method === "GET" && urlPath === "/api/config") {
      // Public, non-secret configuration the frontend needs — never put
      // API keys here, only things safe to expose to any visitor.
      const config = {
        githubUrl: process.env.GITHUB_URL || "",
        linkedinUrl: process.env.LINKEDIN_URL || "",
      };
      const bodyStr = JSON.stringify(config);
      res.writeHead(200, { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(bodyStr) });
      return res.end(bodyStr);
    }

    if (req.method === "GET") {
      return serveStatic(req, res);
    }

    res.writeHead(404);
    res.end("Not found");
  } catch (err) {
    console.error("[server] Unhandled error:", err);
    if (!res.headersSent) {
      res.writeHead(500, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Internal server error." }));
    }
  }
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`\nJARVIS backend running on port ${PORT}`);
  console.log(`  NVIDIA AI configured:  ${Boolean(process.env.NVIDIA_API_KEY)}`);
  console.log(`  ElevenLabs configured: ${Boolean(process.env.ELEVENLABS_API_KEY && process.env.ELEVENLABS_VOICE_ID)}`);
  console.log(`  n8n configured:        ${Boolean(process.env.N8N_WEBHOOK_URL)}\n`);
});
