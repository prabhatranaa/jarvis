# JARVIS - AI Voice Assistant

## About the Project

JARVIS is a browser-based AI assistant built for a BCA project. It accepts voice or text input and sends the request to a Node.js backend, where it can generate a reply using NVIDIA AI.

The project also includes live weather and time tools, optional n8n workflows, text-to-speech output, and saved chat history. It has an animated 3D interface made with Three.js.

JARVIS is mainly intended as a local student project and can be used through text or supported browser voice features.

## Features

- Voice input with the "Jarvis" wake word or a microphone button
- Text-based chat with the NVIDIA AI API
- Recent conversation history sent with each request
- Current weather and time information
- Optional n8n workflow requests
- ElevenLabs speech output with browser speech synthesis as a fallback
- Saved conversations using browser IndexedDB
- Three.js animated interface and system status states
- Systems and Projects panel with optional GitHub and LinkedIn links

## Technologies Used

- HTML, CSS, and JavaScript
- Three.js
- Node.js
- NVIDIA AI API
- Web Speech API
- ElevenLabs API
- Open-Meteo API
- n8n webhooks
- IndexedDB

No npm packages are required. The backend uses Node.js built-in modules and global `fetch`, which requires Node.js 18 or newer.

## How It Works

1. The user types a command or speaks to JARVIS in the browser.
2. The frontend sends the message and recent chat history to `/api/chat`.
3. The Node.js backend sends the request to NVIDIA AI.
4. If needed, NVIDIA AI can call a weather, time, or n8n workflow tool.
5. The reply is shown in the chat and can be read aloud through ElevenLabs or the browser's speech synthesis.

Chat conversations are stored locally in the browser with IndexedDB.

## Installation and Setup

### Requirements

- Node.js 18 or newer
- A browser that supports microphone access and Web Speech API for voice input
- An NVIDIA API key for AI responses

### Steps

1. Download or clone the project and open the project folder.

2. Copy `.env.example` to `.env`.

   Windows (PowerShell):

   ```powershell
   Copy-Item .env.example .env
   ```

   macOS/Linux:

   ```bash
   cp .env.example .env
   ```

3. Open `.env` and set `NVIDIA_API_KEY`. You can also add the optional ElevenLabs, n8n, GitHub, and LinkedIn values.

   ```env
   NVIDIA_API_KEY=your_api_key
   NVIDIA_MODEL=nvidia/nemotron-3.5-lightning-30b-a3b
   ELEVENLABS_API_KEY=
   ELEVENLABS_VOICE_ID=
   N8N_WEBHOOK_URL=
   GITHUB_URL=
   LINKEDIN_URL=
   PORT=3000
   ```

4. Start the server:

   ```bash
   node backend/server.js
   ```

   or:

   ```bash
   npm start
   ```

5. Open `http://localhost:3000` in the browser.

The server also serves the frontend files, so both parts run on the same local address.

### Python FastAPI backend

See [backend-py/README.md](backend-py/README.md) for API, configuration, local
run, and Docker instructions.

## Project Structure

```text
jarvis/
├── frontend/
│   ├── index.html
│   ├── css/
│   └── js/
├── backend/
│   ├── ai/
│   ├── lib/
│   ├── routes/
│   ├── tools/
│   └── server.js
├── backend-py/
│   ├── Dockerfile
│   ├── chat_service.py
│   ├── main.py
│   ├── requirements.txt
│   └── settings.py
├── .env.example
├── package.json
└── README.md
```

## Future Improvements

- Add login and per-user chat storage
- Add support for more languages
- Add rate limiting and a better security setup before public deployment
