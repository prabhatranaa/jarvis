/**
 * app.js
 * Orchestrates the JARVIS interface: system state machine, DOM wiring,
 * HUD readouts, and the exchange loop between voice/text input,
 * ai.js, and voice output. Depends on window.AegisScene and
 * window.AegisVoice being initialized first, and window.sendToAI
 * from ai.js.
 */

(function () {
  "use strict";

  const STATES = {
    STANDBY: "standby",
    LISTENING: "listening",
    THINKING: "thinking",
    EXECUTING: "executing",
    RESPONSE: "response",
  };

  const STATE_LABELS = {
    standby: "STANDBY",
    listening: "LISTENING",
    thinking: "THINKING",
    executing: "EXECUTING",
    response: "RESPONSE",
  };

  const els = {};
  let currentState = STATES.STANDBY;
  let standbyTimer = null;
  let history = [];
  let activeConversationId = null;
  let sessionStart = Date.now();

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
      href: "https://github.com/",
    },
    {
      tag: "LinkedIn",
      title: "Connect professionally",
      desc: "Background, experience, and updates on current work.",
      href: "https://linkedin.com/",
    },
  ];

  document.addEventListener("DOMContentLoaded", init);

  function init() {
    cacheEls();
    bindEvents();
    buildWaveform();
    buildSystemsPanel();
    startClock();
    startUptime();
    animateMetrics();

    if (window.AegisScene) window.AegisScene.init(els.canvas);
    setState(STATES.STANDBY);

    if (!window.AegisVoice || !window.AegisVoice.isRecognitionSupported) {
      els.micBtn.classList.add("is-disabled");
      els.micBtn.title = "Voice input isn't supported in this browser — use text instead.";
    }

    wireVoiceEvents();
    setTranscript('Say "Jarvis" or type a command below.');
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
  }

  function bindEvents() {
    els.micBtn.addEventListener("click", onMicClick);
    els.muteBtn.addEventListener("click", onMuteClick);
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
    document.documentElement.style.setProperty("--state-color", stateColorVar(state));
    els.stateDot.style.background = "";
    document.querySelectorAll(".core-crosshair span").forEach((s) => {});
    document.body.dataset.state = state;
    applyStateColor(state);

    if (window.AegisScene) window.AegisScene.setState(state);

    clearTimeout(standbyTimer);
    if (state === STATES.RESPONSE) {
      standbyTimer = setTimeout(() => setState(STATES.STANDBY), 3400);
    }
  }

  function applyStateColor(state) {
    const map = {
      standby: "--cyan",
      listening: "--green",
      thinking: "--amber",
      executing: "--violet",
      response: "--cyan",
    };
    const varName = map[state] || "--cyan";
    const value = getComputedStyle(document.documentElement).getPropertyValue(varName).trim();
    document.documentElement.style.setProperty("--state-color", value);
    document.documentElement.style.setProperty("--state-soft", value);
  }

  function stateColorVar(state) {
    return state; // handled in applyStateColor via CSS var swap
  }

  /* ---------------------------------------------------------------- */
  /* Voice                                                              */
  /* ---------------------------------------------------------------- */

  function wireVoiceEvents() {
    if (!window.AegisVoice) return;

    window.AegisVoice.on("start", () => {
      els.micBtn.setAttribute("aria-pressed", "true");
      setState(STATES.LISTENING);
      els.waveform.classList.add("is-active");
      setTranscript("Listening…", true);
      pulseWaveform(true);
    });

    window.AegisVoice.on("result", ({ interim, final, isFinal }) => {
      const shown = final || interim;
      if (shown) setTranscript(shown, true);
      if (isFinal && final.trim()) {
        handleUserMessage(final.trim(), "voice");
      }
    });

    window.AegisVoice.on("error", ({ message }) => {
      els.micBtn.setAttribute("aria-pressed", "false");
      els.waveform.classList.remove("is-active");
      pulseWaveform(false);
      setState(STATES.STANDBY);
      setTranscript(message, true);
    });

    window.AegisVoice.on("end", () => {
      els.micBtn.setAttribute("aria-pressed", "false");
      els.waveform.classList.remove("is-active");
      pulseWaveform(false);
    });
  }

  function onMicClick() {
    if (!window.AegisVoice || !window.AegisVoice.isRecognitionSupported) return;
    if (window.AegisVoice.listening) {
      window.AegisVoice.stopListening();
    } else {
      window.AegisVoice.startListening();
    }
  }

  function onMuteClick() {
    const isMuted = els.muteBtn.getAttribute("aria-pressed") === "true";
    const next = !isMuted;
    els.muteBtn.setAttribute("aria-pressed", String(next));
    if (window.AegisVoice) window.AegisVoice.setMuted(next);
  }

  /* ---------------------------------------------------------------- */
  /* Text composer                                                     */
  /* ---------------------------------------------------------------- */

  function onComposerSubmit(e) {
    e.preventDefault();
    const value = els.textInput.value.trim();
    if (!value) return;
    els.textInput.value = "";
    handleUserMessage(value, "text");
  }

  /* ---------------------------------------------------------------- */
  /* Exchange loop                                                     */
  /* ---------------------------------------------------------------- */

  async function handleUserMessage(message, source) {
    appendLog("user", message);
    history.push({ role: "user", text: message, timestamp: Date.now() });
    await ensureConversation(message);
    await saveActiveConversation();
    setTranscript(message, true);
    setState(STATES.THINKING);

    const start = performance.now();
    let reply;
    try {
      reply = await window.sendToAI(message, history);
    } catch (err) {
      reply = "Something interrupted that request. Please try again.";
    }
    const elapsed = Math.round(performance.now() - start);
    els.latencyValue.textContent = `${elapsed}ms`;

    setState(STATES.EXECUTING);
    await wait(320); // brief, intentional beat before responding

    history.push({ role: "assistant", text: reply, timestamp: Date.now() });
    await saveActiveConversation();
    appendLog("assistant", reply);
    setTranscript(reply, true);
    setState(STATES.RESPONSE);

    if (window.AegisVoice) window.AegisVoice.speak(reply);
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

  function pulseWaveform(active) {
    if (!active) return;
    // Randomize bar heights subtly over time while listening for a
    // more organic feel; stops naturally once .is-active is removed.
    const bars = els.waveform.children;
    let raf;
    const tick = () => {
      if (!els.waveform.classList.contains("is-active")) {
        cancelAnimationFrame(raf);
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    tick();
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
