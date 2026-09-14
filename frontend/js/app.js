/**
 * app.js
 * Orchestrates the JARVIS interface: system state machine, DOM wiring,
 * HUD readouts, and the exchange loop between voice/text input,
 * ai.js (Gemini backend), and tts.js (voice output). Depends on
 * window.JarvisScene, window.JarvisVoice, window.JarvisTts, and
 * window.sendToAI all being initialized first.
 *
 * State machine: STANDBY -> LISTENING -> THINKING -> EXECUTING (only if
 * a tool ran) -> SPEAKING -> STANDBY, with ERROR reachable from any
 * state and always recovering back to STANDBY.
 */

(function () {
  "use strict";

  const STATES = {
    STANDBY: "standby",
    LISTENING: "listening",
    THINKING: "thinking",
    EXECUTING: "executing",
    SPEAKING: "speaking",
    ERROR: "error",
  };

  const STATE_LABELS = {
    standby: "STANDBY",
    listening: "LISTENING",
    thinking: "THINKING",
    executing: "EXECUTING",
    speaking: "SPEAKING",
    error: "ERROR",
  };

  const els = {};
  let currentState = STATES.STANDBY;
  let errorRecoveryTimer = null;
  let history = [];
  let activeConversationId = null;
  let sessionStart = Date.now();
  let voiceOutputEnabled = true;
  let hasRequestedMicPermission = false;
  let isProcessing = false; // guards against duplicate submissions

  const PROJECTS = [
    {
      tag: "AI Agents",
      title: "Autonomous Task Agent",
      desc: "A goal-driven agent that plans and executes multi-step tasks across connected tools.",
      href: "#",
    },
    {
      tag: "AI Automation",
      title: "Workflow Orchestration Suite",
      desc: "n8n-based automation pipelines linking messaging, data, and AI reasoning steps.",
      href: "#",
    },
    {
      tag: "AI SaaS",
      title: "Applied AI Product",
      desc: "A production SaaS surface built around a fine-tuned LLM workflow for end users.",
      href: "#",
    },
    {
      tag: "Cybersecurity",
      title: "Threat Surface Scanner",
      desc: "Automated reconnaissance and vulnerability triage tooling for small infrastructures.",
      href: "#",
    },
    {
      tag: "GitHub",
      title: "View source & repositories",
      desc: "Browse the code behind this interface and other projects.",
      href: "", // filled in from /api/config (GITHUB_URL) before rendering
      configKey: "githubUrl",
    },
    {
      tag: "LinkedIn",
      title: "Connect professionally",
      desc: "Background, experience, and updates on current work.",
      href: "", // filled in from /api/config (LINKEDIN_URL) before rendering
      configKey: "linkedinUrl",
    },
  ];

  async function loadPublicConfig() {
    try {
      const apiBase = (window.JARVIS_CONFIG && window.JARVIS_CONFIG.apiBase) || "";
      const res = await fetch(`${apiBase}/api/config`);
      if (!res.ok) return;
      const config = await res.json();
      PROJECTS.forEach((p) => {
        if (p.configKey && config[p.configKey]) p.href = config[p.configKey];
      });
    } catch (err) {
      console.warn("[JARVIS] Could not load /api/config:", err.message);
    }
  }

  document.addEventListener("DOMContentLoaded", init);

  async function init() {
    cacheEls();
    bindEvents();
    buildWaveform();
    await loadPublicConfig();
    buildSystemsPanel();
    startClock();
    startUptime();
    animateMetrics();
    initChatStore().then(() => loadConversationList()).catch((err) => console.error("[JARVIS] chat store init failed:", err));

    if (window.JarvisScene) window.JarvisScene.init(els.canvas);
    setState(STATES.STANDBY);

    if (!window.JarvisVoice || !window.JarvisVoice.isRecognitionSupported) {
      els.micBtn.classList.add("is-disabled");
      els.micBtn.title = "Voice input isn't supported in this browser — use text instead.";
    }

    wireVoiceEvents();
    wireTtsEvents();
    setTranscript('Say "Jarvis" or type a command below.');

    // Best-effort: try to enter wake-word standby immediately. Many
    // browsers require a user gesture before granting microphone
    // access, so this silently no-ops (falling back to the mic button)
    // until the person interacts once.
    tryEnableStandby({ silent: true });
  }

  function cacheEls() {
    els.canvas = document.getElementById("scene");
    els.stateDot = document.getElementById("stateDot");
    els.stateText = document.getElementById("stateText");
    els.transcript = document.getElementById("transcript");
    els.waveform = document.getElementById("waveform");
    els.log = document.getElementById("log");
    els.micBtn = document.getElementById("micBtn");
    els.muteBtn = document.getElementById("muteBtn");
    els.composerForm = document.getElementById("composerForm");
    els.textInput = document.getElementById("textInput");
    els.clock = document.getElementById("clock");
    els.date = document.getElementById("date");
    els.uptime = document.getElementById("uptimeValue");
    els.coreMeter = document.getElementById("meterCore");
    els.coreValue = document.getElementById("coreValue");
    els.signalMeter = document.getElementById("meterSignal");
    els.signalValue = document.getElementById("signalValue");
    els.latencyValue = document.getElementById("latencyValue");
    els.systemsToggle = document.getElementById("systemsToggle");
    els.systemsPanel = document.getElementById("systemsPanel");
    els.closeSystems = document.getElementById("closeSystems");
    els.systemsGrid = document.getElementById("systemsGrid");
    els.sessionId = document.getElementById("sessionId");
    els.chatSidebar = document.getElementById("chatSidebar");
    els.chatToggle = document.getElementById("chatToggle");
    els.chatClose = document.getElementById("chatClose");
    els.chatBackdrop = document.getElementById("chatBackdrop");
    els.newChatBtn = document.getElementById("newChatBtn");
    els.chatSearch = document.getElementById("chatSearch");
    els.chatHistory = document.getElementById("chatHistory");
    els.stopSpeakBtn = document.getElementById("stopSpeakBtn");
    els.replayBtn = document.getElementById("replayBtn");
  }

  function bindEvents() {
    els.micBtn.addEventListener("click", onMicClick);
    els.muteBtn.addEventListener("click", onMuteClick);
    els.stopSpeakBtn.addEventListener("click", () => {
      if (window.JarvisTts) window.JarvisTts.stop();
    });
    els.replayBtn.addEventListener("click", () => {
      if (window.JarvisTts) window.JarvisTts.replay();
    });
    els.composerForm.addEventListener("submit", onComposerSubmit);
    els.systemsToggle.addEventListener("click", () => toggleSystems(true));
    els.chatToggle.addEventListener("click", () => toggleChatSidebar(true));
    els.chatClose.addEventListener("click", () => toggleChatSidebar(false));
    els.chatBackdrop.addEventListener("click", () => toggleChatSidebar(false));
    els.newChatBtn.addEventListener("click", createNewConversation);
    els.chatSearch.addEventListener("input", () => loadConversationList(els.chatSearch.value));
    els.closeSystems.addEventListener("click", () => toggleSystems(false));
    els.systemsPanel.addEventListener("click", (e) => {
      // Only close when the click lands on the overlay itself, not
      // when it bubbles up from the panel content inside it.
      if (e.target === els.systemsPanel) toggleSystems(false);
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !els.systemsPanel.hidden) toggleSystems(false);
    });
  }

  /* ---------------------------------------------------------------- */
  /* State machine                                                     */
  /* ---------------------------------------------------------------- */

  function setState(state) {
    currentState = state;
    els.stateText.textContent = STATE_LABELS[state];
    document.body.dataset.state = state;
    applyStateColor(state);

    if (window.JarvisScene) window.JarvisScene.setState(state);

    clearTimeout(errorRecoveryTimer);
    if (state === STATES.ERROR) {
      errorRecoveryTimer = setTimeout(() => setState(STATES.STANDBY), 4000);
    }
  }

  function applyStateColor(state) {
    const map = {
      standby: "--cyan",
      listening: "--green",
      thinking: "--amber",
      executing: "--violet",
      speaking: "--cyan",
      error: "--red",
    };
    const varName = map[state] || "--cyan";
    const value = getComputedStyle(document.documentElement).getPropertyValue(varName).trim();
    document.documentElement.style.setProperty("--state-color", value);
    document.documentElement.style.setProperty("--state-soft", value);
  }

  /* ---------------------------------------------------------------- */
  /* Voice input (wake word + push-to-talk)                            */
  /* ---------------------------------------------------------------- */

  function tryEnableStandby({ silent } = {}) {
    if (!window.JarvisVoice || !window.JarvisVoice.isRecognitionSupported) return;
    if (silent) {
      // Suppress the permission-denied message on this best-effort,
      // no-user-gesture attempt; the mic button remains the fallback.
      const suppressOnce = ({ fatal }) => {
        if (fatal) { /* swallow silently on the auto attempt */ }
      };
      window.JarvisVoice.on("error", suppressOnce);
    }
    window.JarvisVoice.enableWakeWordStandby();
  }

  function wireVoiceEvents() {
    if (!window.JarvisVoice) return;

    window.JarvisVoice.on("start", ({ mode }) => {
      hasRequestedMicPermission = true;
      els.micBtn.setAttribute("aria-pressed", "true");
      if (mode === "standby") {
        setTranscript('Standing by for "Jarvis"…');
      } else {
        setState(STATES.LISTENING);
        els.waveform.classList.add("is-active");
        setTranscript("Listening…", true);
      }
    });

    window.JarvisVoice.on("wake", () => {
  // Immediately interrupt any ongoing JARVIS speech.
  if (window.JarvisTts && window.JarvisTts.speaking) {
    window.JarvisTts.stop();
  }

  setState(STATES.LISTENING);
  els.waveform.classList.add("is-active");
  setTranscript("Yes?", true);
});

    window.JarvisVoice.on("result", ({ interim, final, isFinal }) => {
      const shown = final || interim;
      if (shown) setTranscript(shown, true);
      if (isFinal && final.trim()) {
        handleUserMessage(final.trim(), "voice");
      }
    });

    window.JarvisVoice.on("error", ({ message, fatal }) => {
      els.micBtn.setAttribute("aria-pressed", "false");
      els.waveform.classList.remove("is-active");
      if (message) {
        setState(STATES.ERROR);
   setTranscript("", false);
      }
      if (fatal) {
        els.micBtn.classList.add("is-disabled");
        els.micBtn.title = message || "Voice input unavailable — use text instead.";
      }
    });

    window.JarvisVoice.on("end", ({ mode }) => {
      els.micBtn.setAttribute("aria-pressed", "false");
      els.waveform.classList.remove("is-active");
      // After a manual push-to-talk capture completes, quietly return to
      // wake-word standby so the person doesn't need to click again.
      if (mode === "command" && hasRequestedMicPermission && currentState !== STATES.ERROR) {
        setTimeout(() => tryEnableStandby(), 400);
      }
    });
  }

  function onMicClick() {
    if (!window.JarvisVoice || !window.JarvisVoice.isRecognitionSupported) return;
    if (window.JarvisVoice.listening && window.JarvisVoice.mode === "command") {
      window.JarvisVoice.stopListening();
    } else {
      window.JarvisVoice.startListening();
    }
  }

  function wireTtsEvents() {
    if (!window.JarvisTts) return;

    window.JarvisTts.on("start", () => {
  if (window.JarvisVoice) {
    window.JarvisVoice.disableWakeWordStandby();
  }

  setState(STATES.SPEAKING);
  els.stopSpeakBtn.hidden = false;
});

    window.JarvisTts.on("level", (level) => {
      if (window.JarvisScene) window.JarvisScene.setVoiceLevel(level);
    });

    window.JarvisTts.on("end", () => {
      els.stopSpeakBtn.hidden = true;
      if (currentState === STATES.SPEAKING) setState(STATES.STANDBY);
      // Resume wake-word standby now that JARVIS is done talking, so it
      // doesn't pick up its own voice mid-response.
      if (hasRequestedMicPermission) tryEnableStandby();
    });

    window.JarvisTts.on("error", ({ message }) => {
      console.warn("[JARVIS] tts:", message);
    });
  }

  function onMuteClick() {
    voiceOutputEnabled = !voiceOutputEnabled;
    els.muteBtn.setAttribute("aria-pressed", String(!voiceOutputEnabled));
    els.muteBtn.title = voiceOutputEnabled ? "Turn voice response off" : "Turn voice response on";
    if (window.JarvisTts) window.JarvisTts.setEnabled(voiceOutputEnabled);
  }

  /* ---------------------------------------------------------------- */
  /* Text composer                                                     */
  /* ---------------------------------------------------------------- */

  function onComposerSubmit(e) {
    e.preventDefault();
    if (isProcessing) return; // guard against duplicate submissions
    const value = els.textInput.value.trim();
    if (!value) return;
    els.textInput.value = "";
    handleUserMessage(value, "text");
  }

  /* ---------------------------------------------------------------- */
  /* Exchange loop                                                     */
  /* ---------------------------------------------------------------- */

  async function handleUserMessage(message, source) {
    if (isProcessing) return;
    isProcessing = true;
    els.composerForm.querySelector(".send-btn").disabled = true;

    // While a wake-word/command capture is briefly active, pause standby
    // so JARVIS doesn't try to listen to itself think.
    if (window.JarvisVoice) window.JarvisVoice.disableWakeWordStandby();

    appendLog("user", message);
    history.push({ role: "user", text: message, timestamp: Date.now() });
    await ensureConversation(message);
    await saveActiveConversation();
    setTranscript(message, true);
    setState(STATES.THINKING);

    const start = performance.now();
    const { reply, toolsUsed, failed } = await window.sendToAI(message, history);
    const elapsed = Math.round(performance.now() - start);
    els.latencyValue.textContent = `${elapsed}ms`;

    // If a real tool actually ran (weather, time, n8n), reflect that
    // honestly in the UI for a beat before the spoken response.
    if (!failed && toolsUsed && toolsUsed.length) {
      setState(STATES.EXECUTING);
      await wait(280);
    }

    history.push({ role: "assistant", text: reply, timestamp: Date.now() });
    await saveActiveConversation();
    appendLog("assistant", reply);
setTranscript("", false);

    isProcessing = false;
    els.composerForm.querySelector(".send-btn").disabled = false;

    if (failed) {
      setState(STATES.ERROR);
      if (hasRequestedMicPermission) tryEnableStandby();
      return;
    }

    if (voiceOutputEnabled && window.JarvisTts) {
      window.JarvisTts.speak(reply); // wireTtsEvents drives SPEAKING -> STANDBY
    } else {
      setState(STATES.STANDBY);
      if (hasRequestedMicPermission) tryEnableStandby();
    }
  }

  function wait(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /* ---------------------------------------------------------------- */
  /* DOM helpers                                                       */
  /* ---------------------------------------------------------------- */

  function setTranscript(text, live) {
    els.transcript.textContent = text;
    els.transcript.classList.toggle("is-live", !!live);
  }

  function appendLog(role, text) {
    const entry = document.createElement("div");
    entry.className = `log-entry ${role}`;
    const who = document.createElement("span");
    who.className = "who";
    who.textContent = role === "user" ? "YOU" : "JARVIS";
    const body = document.createElement("span");
    body.textContent = text;
    entry.appendChild(who);
    entry.appendChild(body);
    els.log.appendChild(entry);
    els.log.scrollTop = els.log.scrollHeight;

    // keep the log from growing unbounded
    while (els.log.children.length > 30) {
      els.log.removeChild(els.log.firstChild);
    }
  }

  function buildWaveform() {
    const barCount = 24;
    for (let i = 0; i < barCount; i++) {
      const bar = document.createElement("span");
      bar.style.animationDelay = `${(i * 40) % 900}ms`;
      els.waveform.appendChild(bar);
    }
  }

  /* ---------------------------------------------------------------- */
  /* HUD chrome: clock, uptime, metrics, systems panel                 */
  /* ---------------------------------------------------------------- */

  function startClock() {
    function tick() {
      const now = new Date();
      els.clock.textContent = now.toLocaleTimeString(undefined, { hour12: false });
      els.date.textContent = now.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
    }
    tick();
    setInterval(tick, 1000);
  }

  function startUptime() {
    function tick() {
      const diff = Date.now() - sessionStart;
      const h = String(Math.floor(diff / 3600000)).padStart(2, "0");
      const m = String(Math.floor((diff % 3600000) / 60000)).padStart(2, "0");
      const s = String(Math.floor((diff % 60000) / 1000)).padStart(2, "0");
      els.uptime.textContent = `${h}:${m}:${s}`;
    }
    tick();
    setInterval(tick, 1000);
  }

  function animateMetrics() {
    // Gentle, believable drift on the HUD meters — cosmetic telemetry.
    setInterval(() => {
      const core = 68 + Math.round(Math.random() * 10);
      const signal = 86 + Math.round(Math.random() * 12);
      els.coreMeter.style.setProperty("--v", `${core}%`);
      els.coreValue.textContent = `${core}%`;
      els.signalMeter.style.setProperty("--v", `${Math.min(signal, 99)}%`);
      els.signalValue.textContent = `${Math.min(signal, 99)}%`;
    }, 4000);

    els.sessionId.textContent = `SES–${String(Math.floor(1000 + Math.random() * 9000))}`;
  }

  function buildSystemsPanel() {
    PROJECTS.forEach((p, index) => {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "system-card";
      card.innerHTML = `
        <span class="tag">${escapeHtml(p.tag)}</span>
        <h3>${escapeHtml(p.title)}</h3>
        <p>${escapeHtml(p.desc)}</p>
      `;
      card.addEventListener("click", () => {
        if (p.href && p.href !== "#") {
          window.open(p.href, "_blank", "noopener,noreferrer");
          return;
        }
        if (p.configKey && !p.href) {
          showProjectDetail({
            ...p,
            desc: `${p.desc} (Not configured yet — set ${p.configKey === "githubUrl" ? "GITHUB_URL" : "LINKEDIN_URL"} in the server's .env file.)`,
          });
          return;
        }
        showProjectDetail(p);
      });
      card.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); card.click(); }
      });
      card.dataset.projectIndex = String(index);
      els.systemsGrid.appendChild(card);
    });
  }

  function showProjectDetail(project) {
    const existing = document.getElementById("projectDetail");
    if (existing) existing.remove();
    const overlay = document.createElement("div");
    overlay.id = "projectDetail";
    overlay.className = "project-detail-overlay";
    overlay.innerHTML = `
      <div class="project-detail" role="dialog" aria-modal="true" aria-label="${escapeHtml(project.title)}">
        <button class="close-btn project-detail-close" aria-label="Close project">×</button>
        <span class="tag">${escapeHtml(project.tag)}</span>
        <h2>${escapeHtml(project.title)}</h2>
        <p>${escapeHtml(project.desc)}</p>
        <div class="project-meta"><span>STATUS</span><strong>PORTFOLIO PROJECT</strong></div>
        <div class="project-meta"><span>STACK</span><strong>AI · AUTOMATION · JAVASCRIPT</strong></div>
      </div>`;
    document.body.appendChild(overlay);
    const close = () => overlay.remove();
    overlay.querySelector(".project-detail-close").addEventListener("click", close);
    overlay.addEventListener("click", (e) => { if (e.target === overlay) close(); });
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>'"]/g, (c) => ({"&":"&amp;","<":"&lt;",">":"&gt;","'":"&#39;",'"':"&quot;"}[c]));
  }

  /* ---------------------------------------------------------------- */
  /* Persistent ChatGPT-style local history                            */
  /* ---------------------------------------------------------------- */

  const CHAT_DB = "jarvis-chat-db";
  const CHAT_STORE = "conversations";

  function initChatStore() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(CHAT_DB, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(CHAT_STORE)) {
          const store = db.createObjectStore(CHAT_STORE, { keyPath: "id" });
          store.createIndex("updatedAt", "updatedAt");
        }
      };
      req.onsuccess = () => { window.__jarvisChatDB = req.result; resolve(); };
      req.onerror = () => reject(req.error);
    });
  }

  function chatTx(mode = "readonly") {
    return window.__jarvisChatDB.transaction(CHAT_STORE, mode).objectStore(CHAT_STORE);
  }

  function dbGetAll() {
    return new Promise((resolve, reject) => {
      const req = chatTx().getAll();
      req.onsuccess = () => resolve(req.result.sort((a,b) => b.updatedAt - a.updatedAt));
      req.onerror = () => reject(req.error);
    });
  }

  function dbPut(value) {
    return new Promise((resolve, reject) => {
      const req = chatTx("readwrite").put(value);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }

  function dbDelete(id) {
    return new Promise((resolve, reject) => {
      const req = chatTx("readwrite").delete(id);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }

  async function createNewConversation() {
    const id = crypto.randomUUID ? crypto.randomUUID() : `chat-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const now = Date.now();
    const conversation = { id, title: "New Chat", createdAt: now, updatedAt: now, messages: [] };
    await dbPut(conversation);
    activeConversationId = id;
    history = [];
    els.log.innerHTML = "";
    setTranscript('Say "Jarvis" or type a command below.');
    await loadConversationList();
    toggleChatSidebar(false);
  }

  async function ensureConversation(firstMessage) {
    if (activeConversationId) return;
    const id = crypto.randomUUID ? crypto.randomUUID() : `chat-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const now = Date.now();
    const title = makeChatTitle(firstMessage);
    activeConversationId = id;
    await dbPut({ id, title, createdAt: now, updatedAt: now, messages: [] });
  }

  function makeChatTitle(text) {
    const cleaned = text.replace(/^\s*(hey\s+)?jarvis[,:-]?\s*/i, "").trim();
    const words = cleaned.split(/\s+/).slice(0, 6);
    return (words.join(" ") || "New Chat").replace(/^[a-z]/, c => c.toUpperCase());
  }

  async function saveActiveConversation() {
    if (!activeConversationId) return;
    const all = await dbGetAll();
    const current = all.find(c => c.id === activeConversationId);
    if (!current) return;
    current.messages = history.slice();
    current.updatedAt = Date.now();
    if (!current.title || current.title === "New Chat") {
      const firstUser = history.find(m => m.role === "user");
      if (firstUser) current.title = makeChatTitle(firstUser.text);
    }
    await dbPut(current);
    await loadConversationList();
  }

  async function openConversation(id) {
    const all = await dbGetAll();
    const conversation = all.find(c => c.id === id);
    if (!conversation) return;
    activeConversationId = id;
    history = (conversation.messages || []).slice();
    els.log.innerHTML = "";
    history.forEach(m => appendLog(m.role, m.text));
    const last = history[history.length - 1];
    setTranscript(last ? last.text : 'Say "Jarvis" or type a command below.');
    await loadConversationList();
    toggleChatSidebar(false);
  }

  async function renameConversation(id) {
    const all = await dbGetAll();
    const c = all.find(x => x.id === id);
    if (!c) return;
    const title = window.prompt("Rename chat", c.title);
    if (title && title.trim()) { c.title = title.trim().slice(0, 80); c.updatedAt = Date.now(); await dbPut(c); await loadConversationList(els.chatSearch.value); }
  }

  async function deleteConversation(id) {
    const all = await dbGetAll();
    const c = all.find(x => x.id === id);
    if (!c || !window.confirm(`Delete "${c.title}"?`)) return;
    await dbDelete(id);
    if (activeConversationId === id) { await createNewConversation(); }
    await loadConversationList(els.chatSearch.value);
  }

  async function loadConversationList(query = "") {
    if (!window.__jarvisChatDB) return;
    const all = await dbGetAll();
    const q = query.trim().toLowerCase();
    const filtered = all.filter(c => !q || c.title.toLowerCase().includes(q) || (c.messages || []).some(m => m.text.toLowerCase().includes(q)));
    els.chatHistory.innerHTML = "";
    if (!filtered.length) {
      els.chatHistory.innerHTML = '<div class="chat-empty">No conversations yet.</div>';
      return;
    }
    filtered.forEach(c => {
      const row = document.createElement("div");
      row.className = `chat-row${c.id === activeConversationId ? " is-active" : ""}`;
      const main = document.createElement("button");
      main.type = "button"; main.className = "chat-row-main";
      main.textContent = c.title;
      main.title = c.title;
      main.addEventListener("click", () => openConversation(c.id));
      const menu = document.createElement("button");
      menu.type = "button"; menu.className = "chat-row-menu"; menu.textContent = "⋯"; menu.setAttribute("aria-label", `Options for ${c.title}`);
      menu.addEventListener("click", async (e) => {
        e.stopPropagation();
        const action = window.prompt("Type R to rename or D to delete", "R");
        if (String(action).toUpperCase() === "R") await renameConversation(c.id);
        if (String(action).toUpperCase() === "D") await deleteConversation(c.id);
      });
      row.append(main, menu); els.chatHistory.appendChild(row);
    });
  }

  function toggleChatSidebar(open) {
    els.chatSidebar.classList.toggle("is-open", open);
    els.chatBackdrop.hidden = !open;
    els.chatToggle.setAttribute("aria-expanded", String(open));
  }

  function toggleSystems(open) {
    els.systemsPanel.hidden = !open;
    els.systemsToggle.setAttribute("aria-expanded", String(open));
  }
})();
