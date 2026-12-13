/**
 * Database-Grounded OpenRouter AI Assistant Logic
 */
document.addEventListener("DOMContentLoaded", async function () {
  window.NexusNav.renderShell("assistant");
  const API = window.NexusAPI;
  const rootEl = document.getElementById("assistant-root");

  const STARTER_PROMPTS = [
    "Find upcoming AI/ML hackathons.",
    "Which competitions are closing soon?",
    "Recommend competitions suitable for my profile.",
    "Find IoT and Embedded Systems competitions.",
  ];

  let models = [
    { id: "nvidia/nemotron-3-ultra-550b-a55b:free", name: "NVIDIA: Nemotron 3 Ultra (free)" },
    { id: "deepseek/deepseek-chat", name: "DeepSeek: DeepSeek Chat" },
    { id: "meta-llama/llama-3.3-70b-instruct", name: "Meta: Llama 3.3 70B Instruct" },
  ];
  let selectedModel = "nvidia/nemotron-3-ultra-550b-a55b:free";
  let openRouterConfigured = true;
  let sessions = [];
  let activeSessionId = null;
  let messages = [];
  let streaming = false;

  function getModelDisplayName(modelId) {
    const found = models.find((m) => m.id === modelId);
    return found ? found.name : modelId;
  }

  async function fetchModels(refresh = false) {
    try {
      const res = refresh
        ? await (async () => {
            const rawRes = await API.apiFetch("/api/models?refresh=true");
            const data = await rawRes.json();
            return { ok: rawRes.ok, status: rawRes.status, data };
          })()
        : await API.apiFetchJsonCached("/api/models", { ttlMs: 300000 });
      if (res.ok && res.data) {
        models = res.data.models || models;
        openRouterConfigured = Boolean(res.data.configured);
        if (!activeSessionId && res.data.defaultModel) {
          selectedModel = res.data.defaultModel;
        }
        if (models.length > 0 && !models.some((m) => m.id === selectedModel)) {
          selectedModel = models[0].id;
        }
      }
    } catch {
      // Keep fallback
    }
  }

  async function fetchSessions(sessionId) {
    const url = sessionId
      ? `/api/chat/sessions?sessionId=${sessionId}`
      : "/api/chat/sessions";
    const res = sessionId
      ? await (async () => {
          const rawRes = await API.apiFetch(url);
          const data = rawRes.ok ? await rawRes.json() : {};
          return { ok: rawRes.ok, status: rawRes.status, data };
        })()
      : await API.apiFetchJsonCached(url);

    if (res.status === 401) {
      return { authRequired: true };
    }
    if (!res.ok) return {};
    const data = res.data || {};
    sessions = data.sessions || [];
    if (sessionId) {
      messages = data.messages || [];
      const found = sessions.find((s) => s.id === sessionId);
      if (found && found.selected_model) {
        selectedModel = found.selected_model;
      }
    }
    return { authRequired: false };
  }

  function render() {
    rootEl.innerHTML = `
      <div class="chat-layout">
        <aside class="chat-sidebar">
          <button type="button" id="new-chat-btn" class="btn btn-primary" style="width:100%; font-size:12px;">
            <i data-lucide="message-square-plus" style="width:14px;height:14px;"></i>
            New Conversation
          </button>
          <p class="form-label-mono" style="margin-top:16px;">Recent Sessions</p>
          <div id="chat-sessions-list">
            ${
              sessions.length === 0
                ? `<p style="font-size:12px; color:var(--text-secondary);">No conversations yet.</p>`
                : sessions
                    .map(
                      (s) => `
                  <button type="button" class="chat-session-btn ${
                    activeSessionId === s.id ? "active" : ""
                  }" data-session-id="${API.escapeHtml(s.id)}">
                    ${API.escapeHtml(s.title)}
                  </button>`
                    )
                    .join("")
            }
          </div>
        </aside>

        <section class="chat-workspace">
          <div class="chat-header">
            <div style="display:flex; align-items:center; gap:8px;">
              <i data-lucide="bot" style="width:16px;height:16px;color:var(--accent-yellow);"></i>
              <span style="font-size:12px; font-weight:500;">Active Model:</span>
              <span class="font-mono-meta" style="border:1px solid var(--border-strong); background:var(--panel-indigo); padding:2px 8px; font-size:11px; color:var(--accent-mustard);">
                ${API.escapeHtml(getModelDisplayName(selectedModel))}
              </span>
            </div>

            <div style="display:flex; align-items:center; gap:8px;">
              <select id="model-selector" class="select" style="width:auto; max-width:260px; padding:6px 10px; font-size:12px;">
                ${models
                  .map(
                    (m) => `
                  <option value="${API.escapeHtml(m.id)}" ${
                      m.id === selectedModel ? "selected" : ""
                    }>
                    ${API.escapeHtml(m.name)}
                  </option>`
                  )
                  .join("")}
              </select>
              <button type="button" id="refresh-models-btn" class="btn btn-ghost" style="padding:6px 8px;" title="Refresh OpenRouter catalogue">
                <i data-lucide="refresh-cw" style="width:14px;height:14px;"></i>
              </button>
            </div>
          </div>

          ${
            !openRouterConfigured
              ? `<div class="alert-banner" style="border-left:0; border-right:0;">
                  Server <code class="font-mono-meta">OPENROUTER_API_KEY</code> is not configured yet. Add it to your backend <code class="font-mono-meta">.env.local</code> to enable live responses.
                 </div>`
              : ""
          }

          <div id="chat-messages" class="chat-messages">
            ${
              messages.length === 0
                ? `<div style="margin:auto; max-width:520px; text-align:center; padding:24px 0;">
                    <p style="margin:0; font-size:14px; font-weight:500;">
                      Ask anything about verified college competitions or winners
                    </p>
                    <p style="margin:6px 0 0; font-size:12px; color:var(--text-secondary);">
                      Every answer is grounded in live Supabase competition &amp; winner records. Switch OpenRouter models anytime without losing history.
                    </p>
                    <div class="starter-grid">
                      ${STARTER_PROMPTS.map(
                        (p) =>
                          `<button type="button" class="starter-btn" data-prompt="${API.escapeHtml(
                            p
                          )}">${API.escapeHtml(p)}</button>`
                      ).join("")}
                    </div>
                  </div>`
                : messages
                    .map(
                      (m) => `
                  <div class="chat-bubble-row ${m.role === "user" ? "user" : "assistant"}">
                    <div class="chat-bubble">
                      <div>${API.escapeHtml(m.content || (streaming ? "..." : ""))}</div>
                      ${
                        m.role === "assistant" && m.model_used
                          ? `<div class="chat-model-tag">${API.escapeHtml(getModelDisplayName(m.model_used))}</div>`
                          : ""
                      }
                    </div>
                  </div>`
                    )
                    .join("")
            }
          </div>

          <div id="chat-error-box"></div>

          <form id="chat-form" class="chat-input-bar">
            <input type="text" id="chat-input" class="input" placeholder="Ask about deadlines, eligibility, domains, or compare two competitions..." ${
              streaming ? "disabled" : ""
            } />
            <button type="submit" id="chat-send-btn" class="btn btn-primary" ${
              streaming ? "disabled" : ""
            }>
              <i data-lucide="send" style="width:14px;height:14px;"></i>
              <span>${streaming ? "Sending..." : "Send"}</span>
            </button>
          </form>
        </section>
      </div>
    `;

    if (window.lucide) window.lucide.createIcons();

    const msgBox = document.getElementById("chat-messages");
    if (msgBox) msgBox.scrollTop = msgBox.scrollHeight;

    document.getElementById("new-chat-btn").addEventListener("click", () => {
      activeSessionId = null;
      messages = [];
      render();
    });

    document.querySelectorAll(".chat-session-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const sid = btn.getAttribute("data-session-id");
        activeSessionId = sid;
        await fetchSessions(sid);
        render();
      });
    });

    document.getElementById("model-selector").addEventListener("change", async (e) => {
      selectedModel = e.target.value;
      if (activeSessionId) {
        await API.apiFetch("/api/chat/sessions", {
          method: "PATCH",
          body: JSON.stringify({
            sessionId: activeSessionId,
            selected_model: selectedModel,
          }),
        });
      }
      render();
    });

    document.getElementById("refresh-models-btn").addEventListener("click", async () => {
      await fetchModels(true);
      render();
    });

    document.querySelectorAll(".starter-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        sendMessage(btn.getAttribute("data-prompt"));
      });
    });

    document.getElementById("chat-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const inputEl = document.getElementById("chat-input");
      sendMessage(inputEl.value);
    });
  }

  async function sendMessage(rawText) {
    const content = (rawText || "").trim();
    if (!content || streaming) return;

    streaming = true;
    const tempAssistant = {
      id: "temp-assistant",
      role: "assistant",
      content: "",
      model_used: selectedModel,
    };

    messages.push({ id: "temp-user", role: "user", content });
    messages.push(tempAssistant);
    render();

    try {
      const res = await API.apiFetch("/api/chat", {
        method: "POST",
        body: JSON.stringify({
          sessionId: activeSessionId || undefined,
          message: content,
          model: selectedModel,
        }),
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || "Chat request failed.");
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("data:")) continue;
          const payloadStr = trimmed.slice(5).trim();
          if (!payloadStr) continue;

          try {
            const event = JSON.parse(payloadStr);
            if (event.type === "meta" && event.sessionId) {
              activeSessionId = event.sessionId;
            } else if (event.type === "delta" && event.content) {
              tempAssistant.content += event.content;
              const msgBox = document.getElementById("chat-messages");
              if (msgBox) {
                const lastBubble = msgBox.querySelector(
                  ".chat-bubble-row:last-child .chat-bubble > div:first-child"
                );
                if (lastBubble) lastBubble.textContent = tempAssistant.content;
                msgBox.scrollTop = msgBox.scrollHeight;
              }
            } else if (event.type === "error") {
              throw new Error(event.error || "Stream interrupted");
            }
          } catch (e) {
            if (e.message && !e.message.includes("JSON")) {
              throw e;
            }
          }
        }
      }

      if (activeSessionId) {
        await fetchSessions(activeSessionId);
      }
    } catch (err) {
      messages = messages.filter((m) => m.id !== "temp-assistant");
      render();
      const errBox = document.getElementById("chat-error-box");
      if (errBox) {
        errBox.innerHTML = `<div class="alert-banner">${API.escapeHtml(
          err.message || "Failed to send message."
        )}</div>`;
      }
    } finally {
      streaming = false;
      render();
    }
  }

  rootEl.innerHTML = `<div class="panel" style="font-size:13px; color:var(--text-secondary);">Loading AI Assistant...</div>`;
  const [, status] = await Promise.all([fetchModels(false), fetchSessions()]);
  if (status.authRequired) {
    rootEl.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon"><i data-lucide="log-in"></i></div>
        <h3 class="empty-title">Sign in to use the AI Assistant</h3>
        <p class="empty-desc">Your chat sessions, model selections, and personalized context are stored securely per student account.</p>
        <div class="empty-action">
          <a href="login.html" class="btn btn-primary">Sign In</a>
        </div>
      </div>
    `;
    if (window.lucide) window.lucide.createIcons();
    return;
  }

  render();
});
