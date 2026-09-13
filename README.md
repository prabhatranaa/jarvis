# JARVIS — AI Assistant

A cinematic, voice-driven AI assistant: a Three.js-animated 3D core, a
ChatGPT-style persistent chat sidebar, real Gemini reasoning with tool
calling (live weather, real time, optional n8n automations), an
ElevenLabs voice, and hands-free "Jarvis" wake-word listening. Built to
be portfolio-quality and safe to show recruiters/clients without ever
exposing an API key client-side.

> **Original character, not a movie prop.** "JARVIS" here is used as a
> generic name for a personal AI assistant persona. No copyrighted
> character assets, logos, dialogue, or cloned voices are used anywhere
> in this project.

---

## 1. Architecture

```
Browser (frontend/)
   │  fetch("/api/chat")           fetch("/api/tts")
   ▼                                  ▼
Node backend (backend/server.js)  ──────────────┐
   │                                             │
   ├─ ai/gemini.js  ──► Google Gemini API        │
   │      │                                      │
   │      └─ function calls ──► tools/index.js   │
   │            ├─ tools/weather.js ──► Open-Meteo (free, no key)
   │            ├─ tools/time.js    ──► real server clock
   │            └─ tools/n8n.js     ──► your n8n webhook (optional)
   │                                             │
   └─ routes/tts.js ──► ElevenLabs API ──────────┘
```

- **Every secret lives only in `backend/`,** read from `.env` via
  `process.env`. The browser never sees `GEMINI_API_KEY`,
  `ELEVENLABS_API_KEY`, or `N8N_WEBHOOK_URL` — it only ever calls its
  own backend's `/api/chat` and `/api/tts`.
- **No fake data.** If a key is missing or a call fails, the backend
  says so plainly (`configured: false` / a clear error string) instead
  of inventing a weather forecast or a canned "AI" reply.
- **Zero required dependencies.** The backend is built entirely on
  Node's built-ins (`http`, `fs`, `path`, and the global `fetch` that's
  been in Node since v18) — `npm install` is optional, not required.

## 2. Features

- **Real Gemini AI** with conversation memory (recent turns only, so
  requests stay small) and native function calling.
- **Real tools, not simulations:** live weather via Open-Meteo,
  real current time/date, and an n8n webhook hook-up for
  Gmail/Calendar/Sheets/GitHub/etc. automations.
- **Persistent, ChatGPT-style chat history:** new chat, rename,
  delete, search (title + message content), stored in the browser via
  IndexedDB — survives refresh and browser restarts. No API keys are
  ever stored client-side.
- **Automatic chat titles** generated from the first message.
- **Hands-free voice:** say "Jarvis" (or "Hey Jarvis") to wake it,
  speak your command, and it answers out loud — no need to click the
  mic every time. The mic button remains as a manual fallback.
- **ElevenLabs voice** for JARVIS's spoken replies, with automatic,
  graceful fallback to the browser's built-in speech synthesis if
  ElevenLabs isn't configured or fails.
- **Audio-reactive 3D core:** while JARVIS speaks, real playback
  amplitude (via the Web Audio API `AnalyserNode`) drives the pulse,
  glow, and ring intensity of the 3D core — not a random loop.
- **Six-state machine** (`STANDBY → LISTENING → THINKING → EXECUTING →
  SPEAKING → STANDBY`, with `ERROR` reachable from anywhere) reflected
  in the HUD label, state dot color, and 3D core color/energy.
- **Systems & Projects panel** with real, working cards (project detail
  modals; GitHub/LinkedIn links pulled from your own `.env`, not
  hardcoded or dead).
- Responsive, accessible (keyboard nav, focus states, ARIA labels),
  and works over `prefers-reduced-motion`.

## 3. Tech stack

- **Frontend:** plain HTML/CSS/JS + Three.js (via CDN) — no build step,
  no framework.
- **Backend:** plain Node.js (`http` module) — no Express, no
  dependencies to install.
- **AI:** Google Gemini (`generateContent`, with function calling).
- **Voice:** Web Speech API (`SpeechRecognition`) for input, ElevenLabs
  for output with browser `speechSynthesis` as a fallback.
- **Storage:** IndexedDB in the browser for chat history.

## 4. Folder structure

```
jarvis/
├── frontend/
│   ├── index.html
│   ├── css/style.css
│   ├── js/
│   │   ├── app.js            State machine, DOM wiring, chat store, systems panel
│   │   ├── ai.js              Calls backend /api/chat (no keys here)
│   │   ├── voice.js           Wake-word + push-to-talk speech recognition
│   │   ├── tts.js              Calls backend /api/tts, drives audio-reactive core
│   │   └── three-scene.js     3D core / rings / particles (Three.js)
│   └── assets/
├── backend/
│   ├── server.js              HTTP server: API routes + serves frontend/
│   ├── lib/env.js             Minimal .env loader (no dependency)
│   ├── ai/gemini.js           Gemini call + function-calling tool loop
│   ├── tools/
│   │   ├── index.js           Tool registry/dispatcher + Gemini schemas
│   │   ├── weather.js         Open-Meteo (free, no key needed)
│   │   ├── time.js             Real current time
│   │   └── n8n.js              Forwards to your N8N_WEBHOOK_URL
│   └── routes/
│       ├── chat.js             POST /api/chat
│       └── tts.js              POST /api/tts
├── .env.example
├── .gitignore
├── package.json
└── README.md
```

## 5. Environment variables

Copy `.env.example` to `.env` in the project root and fill in what you
have. Everything is optional except `GEMINI_API_KEY` (without it, chat
still runs and tells you plainly that it isn't configured yet).

| Variable | Required | Purpose |
|---|---|---|
| `GEMINI_API_KEY` | For real AI replies | Google Gemini API key |
| `GEMINI_MODEL` | No | Defaults to `gemini-2.0-flash` |
| `ELEVENLABS_API_KEY` | No | Enables the JARVIS voice |
| `ELEVENLABS_VOICE_ID` | No | A real voice ID from your ElevenLabs library |
| `N8N_WEBHOOK_URL` | No | Enables the `run_workflow` tool |
| `GITHUB_URL` / `LINKEDIN_URL` | No | Populates the Systems panel links |
| `PORT` | No | Defaults to `3000` |

## 6. Configuring Gemini

1. Get a key at [aistudio.google.com/app/apikey](https://aistudio.google.com/app/apikey).
2. Put it in `.env` as `GEMINI_API_KEY=...`.
3. Restart the backend. `GET /api/health` will report `"gemini": true`.

## 7. Configuring ElevenLabs

1. Create an account at [elevenlabs.io](https://elevenlabs.io) and copy
   your API key.
2. In your ElevenLabs voice library, pick (or create) a calm, deep,
   professional voice and copy its **Voice ID** — don't guess one.
3. Set `ELEVENLABS_API_KEY` and `ELEVENLABS_VOICE_ID` in `.env`.
4. If either is missing, `/api/tts` returns a clear "not configured"
   response and the frontend automatically speaks with the browser's
   built-in voice instead — the app never breaks or goes silent.

## 8. Configuring the wake word

No configuration needed — it's on by default in any browser that
supports `SpeechRecognition` (Chrome/Edge, desktop or Android). The
first time the page loads, grant microphone access via the mic button
once; after that JARVIS automatically returns to listening for
**"Jarvis"** after every response.

### Honest browser limitations

- **This is a foreground, in-tab feature**, not an OS-level always-on
  assistant. The browser tab must be open (it can be in the
  background/minimized, but not closed) and microphone permission must
  be granted. True background wake-word detection like a phone
  assistant is not possible from a web page for privacy/security
  reasons — no web app can claim otherwise honestly.
- Safari and Firefox have little to no `SpeechRecognition` support;
  JARVIS detects this, disables the mic button with an explanatory
  tooltip, and text input keeps working fully.
- If the browser stops recognition (common after ~60s of silence in
  some browsers), it auto-restarts with backoff — capped so it never
  loops forever if the microphone is unavailable.
- If permission is denied, JARVIS shows a clear inline message and
  keeps working via text.

## 9. Configuring n8n

1. Build an n8n workflow with a **Webhook** trigger node.
2. Copy its production webhook URL into `.env` as `N8N_WEBHOOK_URL`.
3. Ask JARVIS to do something automation-shaped ("send an email about
   X", "add this to my calendar") — Gemini can call the `run_workflow`
   tool, which POSTs `{ action, payload }` to your webhook and returns
   whatever your workflow responds with.
4. n8n is entirely optional. Without it, JARVIS says the automation
   tool isn't configured rather than pretending to have done something.

## 10. Local setup (Windows, macOS, or Linux)

Requires only **Node.js 18+** — no `npm install` is required for the
backend itself.

```bash
# 1. Unzip/clone the project, then open a terminal in the jarvis/ folder

# 2. Create your environment file
copy .env.example .env        # Windows (PowerShell/cmd)
# cp .env.example .env        # macOS/Linux

# 3. Open .env in a text editor and add:
#    - your GEMINI_API_KEY
#    - (optional) ELEVENLABS_API_KEY and ELEVENLABS_VOICE_ID
#    - (optional) N8N_WEBHOOK_URL
#    - (optional) GITHUB_URL / LINKEDIN_URL

# 4. Start the backend (also serves the frontend)
node backend/server.js
#   or: npm start

# 5. Open the app
#    http://localhost:3000

# 6. Allow microphone access when prompted (for voice/wake-word)
```

That's it — one process, one port, no build step.

### Deploying frontend and backend separately

If you'd rather host them apart (e.g. `frontend/` on Netlify/Vercel/S3
and the backend on Render/Railway/Fly.io/a VPS):

- **Frontend hosting** (static file hosts: Netlify, Vercel, GitHub
  Pages, S3, plain Nginx/Apache) works for `frontend/` as-is — but it
  cannot run the backend. Set `JARVIS_CONFIG.apiBase` in
  `frontend/js/ai.js` (and the `fetch` URLs in `frontend/js/tts.js`) to
  your deployed backend's full URL.
- **Backend hosting** requires a platform that runs a persistent
  Node.js process (Render, Railway, Fly.io, a VPS, etc.) — ordinary
  static web hosting cannot run `backend/server.js`. Set the same
  environment variables there via that platform's dashboard/secrets
  manager, not in a committed `.env` file.

## 11. Security notes

- API keys are read only in `backend/` via `process.env` /
  `backend/lib/env.js`. They are never embedded in HTML, CSS, frontend
  JS, or IndexedDB.
- `.env` is git-ignored; `.env.example` contains no real values.
- Error responses never leak secrets, stack traces, or internal paths.
- If you fork/deploy this publicly, put reasonable rate limiting and
  your own auth in front of `/api/chat` and `/api/tts` — this project
  doesn't include either, since usage limits depend on your own Gemini
  / ElevenLabs plan and threat model.

## 12. Testing checklist

Run through this after any setup change:

1. `node backend/server.js` starts with no errors; console shows which
   integrations are configured.
2. Open `http://localhost:3000` — loads with no console errors.
3. Type "Hello Jarvis" — user message appears, THINKING shows, a real
   Gemini reply appears (or a clear "not configured" message if no
   key), and it's saved (refresh the page — the chat is still there).
4. Click **+ New Chat**, then reopen the previous chat from the
   sidebar — history loads and you can continue it.
5. Rename a chat via its **⋯** menu — title updates and persists.
6. Delete a chat — only that one disappears; if it was active, a fresh
   chat opens automatically.
7. Search the sidebar by a word from an old message — it filters
   correctly.
8. Ask **"What's the weather in [your city]?"** — verify it's a real
   Open-Meteo lookup (a wrong/unknown city returns an honest "no
   location found" message, not an invented forecast).
9. Grant microphone access, wait, then say **"Jarvis"** — it should
   enter LISTENING; say a command and confirm it's captured and
   answered.
10. With `ELEVENLABS_API_KEY`/`ELEVENLABS_VOICE_ID` set, confirm the
    reply is spoken in that voice and the 3D core visibly reacts to it;
    without them set, confirm it falls back to browser speech instead
    of failing.
11. Toggle voice off (speaker icon) — text replies keep working with no
    audio.
12. Deny microphone permission — the app stays fully usable via text,
    with a clear inline message instead of a silent failure.
13. Temporarily remove `GEMINI_API_KEY` — chat still responds, clearly
    stating it isn't configured, instead of crashing.
14. Open **Systems**, click each project card, test the GitHub/LinkedIn
    cards (configured and unconfigured), test `Escape` and
    outside-click to close.
15. Check the browser DevTools network tab — no API key ever appears
    in a request from the page (only `/api/chat` and `/api/tts` calls
    to your own backend).

## 13. Known limitations (stated plainly)

- Wake-word listening is a foreground, tab-open feature — see §8.
- The browser-speech-synthesis fallback's "audio-reactive" core motion
  is a documented approximate envelope, not a true frequency analysis,
  because browsers don't expose an analyzable audio stream for
  `speechSynthesis`. The ElevenLabs path *is* real Web Audio analysis.
- This project does not implement authentication or rate limiting on
  its own API routes — add your own before exposing it publicly.
