/**
 * JD's Competition Intelligence Shared API & UI Helpers (Vanilla ES6+)
 */
window.NexusAPI = (function () {
  const INITIAL_DOMAINS = [
    "Artificial Intelligence",
    "Machine Learning",
    "Data Science",
    "Generative AI",
    "Embedded Systems",
    "Internet of Things",
    "Robotics",
    "Web Development",
    "App Development",
    "Cybersecurity",
    "Cloud Computing",
    "Blockchain",
    "FinTech",
    "Hardware",
    "General Technology",
  ];

  function getApiBase() {
    return (window.NEXUS_CONFIG && window.NEXUS_CONFIG.API_BASE_URL
      ? window.NEXUS_CONFIG.API_BASE_URL
      : "http://localhost:3001"
    ).replace(/\/+$/, "");
  }

  function escapeHtml(str) {
    if (str === null || str === undefined) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatDateShort(dateStr) {
    if (!dateStr) return "Not announced";
    const parsed = new Date(dateStr + "T00:00:00");
    if (Number.isNaN(parsed.getTime())) return dateStr;
    return parsed.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  }

  function daysUntil(dateStr) {
    if (!dateStr) return null;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const target = new Date(dateStr + "T00:00:00");
    if (Number.isNaN(target.getTime())) return null;
    return Math.ceil((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  }

  function getStatusLabel(status) {
    const labels = {
      upcoming: "Upcoming",
      registration_open: "Registration Open",
      registration_closed: "Registration Closed",
      ongoing: "Ongoing",
      completed: "Completed",
      cancelled: "Cancelled",
      unknown: "Unknown",
    };
    return labels[status] || "Unknown";
  }

  function renderStatusBadge(status) {
    const safeStatus = escapeHtml(status || "unknown");
    return `<span class="status-badge status-${safeStatus}">${escapeHtml(
      getStatusLabel(status)
    )}</span>`;
  }

  function getCacheKey(path) {
    const email = window.NexusAuth ? window.NexusAuth.getUserEmail() || "anon" : "anon";
    return `nexus_cache:${email}:${path}`;
  }

  function readCache(path) {
    try {
      const raw = sessionStorage.getItem(getCacheKey(path));
      if (!raw) return null;
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  function writeCache(path, data) {
    try {
      sessionStorage.setItem(
        getCacheKey(path),
        JSON.stringify({ ts: Date.now(), data })
      );
    } catch {
      // Ignore storage quota errors
    }
  }

  function invalidateCache(pathPrefix) {
    try {
      const email = window.NexusAuth ? window.NexusAuth.getUserEmail() || "anon" : "anon";
      const fullPrefix = `nexus_cache:${email}:${pathPrefix || ""}`;
      Object.keys(sessionStorage).forEach((k) => {
        if (k.startsWith(fullPrefix)) sessionStorage.removeItem(k);
      });
    } catch {
      // Ignore
    }
  }

  async function apiFetchJsonCached(path, { ttlMs = 60000, onUpdate } = {}) {
    const cached = readCache(path);
    const isFresh = cached && Date.now() - cached.ts < ttlMs;

    if (cached && cached.data) {
      if (!isFresh) {
        apiFetch(path)
          .then(async (res) => {
            if (!res.ok) return;
            const fresh = await res.json();
            writeCache(path, fresh);
            if (onUpdate) onUpdate(fresh);
          })
          .catch(() => {});
      }
      return { ok: true, status: 200, data: cached.data, fromCache: true };
    }

    const res = await apiFetch(path);
    const data = await res.json();
    if (res.ok) {
      writeCache(path, data);
    }
    return { ok: res.ok, status: res.status, data, fromCache: false };
  }

  async function apiFetch(path, options = {}) {
    const token = window.NexusAuth ? window.NexusAuth.getAccessToken() : null;
    const headers = Object.assign(
      { "Content-Type": "application/json" },
      options.headers || {}
    );
    if (token) {
      headers["Authorization"] = "Bearer " + token;
    }

    return fetch(getApiBase() + path, {
      ...options,
      headers,
    });
  }

  function ensureModalRoot() {
    let root = document.getElementById("competition-modal-backdrop");
    if (root) return root;

    root = document.createElement("div");
    root.id = "competition-modal-backdrop";
    root.className = "modal-backdrop";
    root.innerHTML = `<div class="modal-window" id="competition-modal-window"></div>`;
    root.addEventListener("click", (e) => {
      if (e.target === root) closeCompetitionModal();
    });
    document.body.appendChild(root);
    return root;
  }

  function closeCompetitionModal() {
    const root = document.getElementById("competition-modal-backdrop");
    if (root) root.classList.remove("open");
  }

  function openCompetitionModal(comp, savedSet, onToggleSave) {
    const root = ensureModalRoot();
    const win = document.getElementById("competition-modal-window");
    const isSaved = savedSet && savedSet.has(comp.id);

    const domainsHtml = (comp.domains || [])
      .map((d) => `<span class="tag-domain">${escapeHtml(d)}</span>`)
      .join("");
    const subdomainsHtml = (comp.subdomains || [])
      .map((s) => `<span class="tag-subdomain">${escapeHtml(s)}</span>`)
      .join("");

    const rawDescription = comp.description || "";
    const officialMatch = rawDescription.match(
      /(?:Official Website|Event Website(?:\s*&\s*Registration Link)?):\s*(https?:\/\/[^\s]+)/i
    );
    const officialUrl =
      comp.official_url || (officialMatch ? officialMatch[1] : null) || comp.registration_url;
    const cleanDescription = rawDescription
      .replace(/\n?(?:Official Website|Event Website(?:\s*&\s*Registration Link)?):\s*https?:\/\/[^\s]+/gi, "")
      .trim();

    win.innerHTML = `
      <div class="modal-header">
        <div>
          <div class="competition-meta-row">
            ${renderStatusBadge(comp.status)}
            ${
              comp.organizer
                ? `<span class="competition-organizer">${escapeHtml(comp.organizer)}</span>`
                : ""
            }
          </div>
          <h2 class="competition-title" style="font-size: 20px; margin-top: 8px;">
            ${escapeHtml(comp.title)}
          </h2>
        </div>
        <button type="button" id="modal-close-btn" class="btn btn-ghost" style="padding: 6px 10px;" aria-label="Close">
          <i data-lucide="x" style="width:16px;height:16px;"></i>
        </button>
      </div>
      <div class="modal-body">
        <div class="detail-grid">
          <div>
            <span class="meta-block-label">Registration Window</span>
            <span class="meta-block-value" style="margin-top:4px;">
              ${escapeHtml(formatDateShort(comp.registration_start_date))} — ${escapeHtml(
      formatDateShort(comp.registration_deadline)
    )}
            </span>
          </div>
          <div>
            <span class="meta-block-label">Event Dates</span>
            <span class="meta-block-value" style="margin-top:4px;">
              ${escapeHtml(formatDateShort(comp.event_start_date))} — ${escapeHtml(
      formatDateShort(comp.event_end_date)
    )}
            </span>
          </div>
          <div style="grid-column: 1 / -1; border-top: 1px solid var(--border-subtle); padding-top: 12px;">
            <span class="meta-block-label">Eligibility (Source Record)</span>
            <p style="margin: 4px 0 0; font-size: 13px;">
              ${escapeHtml(comp.eligibility || "Not specified in source.")}
            </p>
          </div>
        </div>

        <div>
          <span class="meta-block-label">Classification</span>
          <div class="tag-list">${domainsHtml}${subdomainsHtml}</div>
        </div>

        <div>
          <span class="meta-block-label">Source Description</span>
          <p style="margin: 6px 0 0; font-size: 13px; white-space: pre-line; color: rgba(244,246,248,0.92);">
            ${escapeHtml(cleanDescription || "No detailed description provided in the source record.")}
          </p>
        </div>

        <div class="ai-summary-box">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:12px;">
            <span class="eyebrow" style="color:var(--accent-mustard);">AI-Generated Summary</span>
            <button type="button" id="modal-ai-summary-btn" class="btn btn-secondary" style="padding: 5px 10px; font-size: 12px;">
              Generate Summary
            </button>
          </div>
          <div id="modal-ai-summary-body" style="margin-top: 8px; font-size: 13px; color: var(--text-secondary);">
            Generated on-demand from the verified competition record above via OpenRouter.
          </div>
        </div>
      </div>
      <div class="modal-footer">
        <button type="button" id="modal-save-btn" class="btn ${
          isSaved ? "btn-secondary" : "btn-ghost"
        }">
          ${isSaved ? "Saved" : "Save Competition"}
        </button>
        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
          ${
            officialUrl
              ? `<a href="${escapeHtml(
                  officialUrl
                )}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary">Official Registration Link</a>`
              : ""
          }
          ${
            comp.registration_url
              ? `<a href="${escapeHtml(
                  comp.registration_url
                )}" target="_blank" rel="noopener noreferrer" class="btn btn-primary">Open Registration</a>`
              : `<span style="font-size:12px; color:var(--text-secondary);">Registration URL not yet announced</span>`
          }
        </div>
      </div>
    `;

    root.classList.add("open");
    if (window.lucide) window.lucide.createIcons();

    document.getElementById("modal-close-btn").onclick = closeCompetitionModal;

    document.getElementById("modal-save-btn").onclick = async function () {
      if (!onToggleSave) return;
      this.disabled = true;
      await onToggleSave(comp.id);
      const nowSaved = savedSet.has(comp.id);
      this.textContent = nowSaved ? "Saved" : "Save Competition";
      this.className = `btn ${nowSaved ? "btn-secondary" : "btn-ghost"}`;
      this.disabled = false;
    };

    document.getElementById("modal-ai-summary-btn").onclick = async function () {
      const box = document.getElementById("modal-ai-summary-body");
      this.disabled = true;
      this.textContent = "Summarizing...";
      try {
        const res = await apiFetch("/api/ai/summary", {
          method: "POST",
          body: JSON.stringify({ competitionId: comp.id, competition: comp }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Could not generate summary.");
        box.style.color = "var(--text-primary)";
        box.style.whiteSpace = "pre-line";
        box.textContent = data.summary || "No summary returned.";
        this.style.display = "none";
      } catch (err) {
        box.style.color = "var(--accent-mustard)";
        box.textContent = err.message || "Failed to generate summary.";
        this.disabled = false;
        this.textContent = "Retry";
      }
    };
  }

  return {
    INITIAL_DOMAINS,
    getApiBase,
    escapeHtml,
    formatDateShort,
    daysUntil,
    getStatusLabel,
    renderStatusBadge,
    apiFetch,
    apiFetchJsonCached,
    invalidateCache,
    openCompetitionModal,
    closeCompetitionModal,
  };
})();
