/**
 * Explore Competitions Page Logic
 */
document.addEventListener("DOMContentLoaded", async function () {
  window.NexusNav.renderShell("explore");
  const API = window.NexusAPI;

  const searchInput = document.getElementById("filter-search");
  const domainSelect = document.getElementById("filter-domain");
  const subdomainSelect = document.getElementById("filter-subdomain");
  const monthInput = document.getElementById("filter-month");
  const deadlineInput = document.getElementById("filter-deadline");
  const statusSelect = document.getElementById("filter-status");
  const sortSelect = document.getElementById("filter-sort");
  const resetBtn = document.getElementById("reset-filters-btn");
  const resultsEl = document.getElementById("explore-results");
  const filterPanel = document.getElementById("explore-filters");

  API.INITIAL_DOMAINS.forEach((d) => {
    const opt = document.createElement("option");
    opt.value = d;
    opt.textContent = d;
    domainSelect.appendChild(opt);
  });

  let savedIds = new Set();
  let competitions = [];

  async function toggleSave(competitionId) {
    const isSaved = savedIds.has(competitionId);
    if (isSaved) {
      const res = await API.apiFetch(`/api/saved?competitionId=${competitionId}`, {
        method: "DELETE",
      });
      if (res.ok) {
        savedIds.delete(competitionId);
        API.invalidateCache("/api/saved");
      }
    } else {
      const res = await API.apiFetch("/api/saved", {
        method: "POST",
        body: JSON.stringify({ competitionId }),
      });
      if (res.ok) {
        savedIds.add(competitionId);
        API.invalidateCache("/api/saved");
      }
    }
  }

  async function loadSaved() {
    try {
      const res = await API.apiFetchJsonCached("/api/saved", {
        onUpdate: (fresh) => {
          savedIds = new Set(fresh.savedIds || []);
        },
      });
      if (res.ok) {
        savedIds = new Set(res.data.savedIds || []);
      }
    } catch {
      // Ignore if unauthenticated
    }
  }

  async function loadCompetitions() {
    const params = new URLSearchParams();
    if (searchInput.value.trim()) params.set("q", searchInput.value.trim());
    if (domainSelect.value) params.set("domain", domainSelect.value);
    if (subdomainSelect.value) params.set("subdomain", subdomainSelect.value);
    if (monthInput.value) params.set("month", monthInput.value);
    if (deadlineInput.value) params.set("deadlineBefore", deadlineInput.value);
    if (statusSelect.value) params.set("status", statusSelect.value);
    params.set("sort", sortSelect.value);

    const path = `/api/competitions?${params.toString()}`;
    const isDefaultQuery =
      !searchInput.value.trim() &&
      !domainSelect.value &&
      !subdomainSelect.value &&
      !monthInput.value &&
      !deadlineInput.value &&
      !statusSelect.value &&
      sortSelect.value === "deadline_asc";

    try {
      const res = isDefaultQuery
        ? await API.apiFetchJsonCached(path, {
            onUpdate: (fresh) => {
              competitions = fresh.competitions || [];
              populateSubdomains(competitions);
              renderList();
            },
          })
        : await (async () => {
            const rawRes = await API.apiFetch(path);
            const data = await rawRes.json();
            return { ok: rawRes.ok, status: rawRes.status, data };
          })();

      if (res.status === 401) {
        filterPanel.style.display = "none";
        resultsEl.innerHTML = `
          <div class="empty-state">
            <div class="empty-icon"><i data-lucide="log-in"></i></div>
            <h3 class="empty-title">Sign in to explore competitions</h3>
            <p class="empty-desc">Use your student account to browse, filter, and save competitions.</p>
            <div class="empty-action">
              <a href="login.html" class="btn btn-primary">Sign In</a>
            </div>
          </div>
        `;
        if (window.lucide) window.lucide.createIcons();
        return;
      }

      competitions = res.data.competitions || [];
      populateSubdomains(competitions);
      renderList();
    } catch {
      resultsEl.innerHTML = `<div class="alert-banner">Failed to load competitions from backend API.</div>`;
    }
  }

  function populateSubdomains(items) {
    const currentVal = subdomainSelect.value;
    const set = new Set();
    items.forEach((c) => (c.subdomains || []).forEach((s) => set.add(s)));
    subdomainSelect.innerHTML = `<option value="">All Subdomains</option>`;
    Array.from(set)
      .sort()
      .forEach((s) => {
        const opt = document.createElement("option");
        opt.value = s;
        opt.textContent = s;
        if (s === currentVal) opt.selected = true;
        subdomainSelect.appendChild(opt);
      });
  }

  function renderList() {
    if (competitions.length === 0) {
      resultsEl.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon"><i data-lucide="compass"></i></div>
          <h3 class="empty-title">No matching competitions found</h3>
          <p class="empty-desc">
            No competitions match your active filters, or no records have been ingested into Supabase yet.
          </p>
        </div>
      `;
      if (window.lucide) window.lucide.createIcons();
      return;
    }

    resultsEl.innerHTML = `
      <div class="competition-list">
        ${competitions
          .map(
            (c, idx) => `
          <div class="competition-row">
            <div>
              <div class="competition-meta-row">
                ${API.renderStatusBadge(c.status)}
                ${
                  c.organizer
                    ? `<span class="competition-organizer">${API.escapeHtml(c.organizer)}</span>`
                    : ""
                }
              </div>
              <h2 class="competition-title">${API.escapeHtml(c.title)}</h2>
              <div class="tag-list">
                ${(c.domains || [])
                  .map((d) => `<span class="tag-domain">${API.escapeHtml(d)}</span>`)
                  .join("")}
              </div>
            </div>
            <div class="competition-right">
              <div class="meta-block">
                <span class="meta-block-label">Reg. Deadline</span>
                <span class="meta-block-value highlight">${API.escapeHtml(
                  API.formatDateShort(c.registration_deadline)
                )}</span>
              </div>
              <div class="meta-block">
                <span class="meta-block-label">Event Date</span>
                <span class="meta-block-value">${API.escapeHtml(
                  API.formatDateShort(c.event_start_date)
                )}</span>
              </div>
              <button type="button" class="btn btn-primary explore-detail-btn" data-index="${idx}">
                View Details
              </button>
            </div>
          </div>
        `
          )
          .join("")}
      </div>
    `;

    document.querySelectorAll(".explore-detail-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const comp = competitions[Number(btn.getAttribute("data-index"))];
        if (comp) API.openCompetitionModal(comp, savedIds, toggleSave);
      });
    });
  }

  let debounceTimer;
  function triggerFilter() {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(loadCompetitions, 180);
  }

  [searchInput, domainSelect, subdomainSelect, monthInput, deadlineInput, statusSelect, sortSelect].forEach(
    (el) => el.addEventListener("input", triggerFilter)
  );

  resetBtn.addEventListener("click", () => {
    searchInput.value = "";
    domainSelect.value = "";
    subdomainSelect.value = "";
    monthInput.value = "";
    deadlineInput.value = "";
    statusSelect.value = "";
    sortSelect.value = "deadline_asc";
    loadCompetitions();
  });

  await Promise.all([loadSaved(), loadCompetitions()]);
});
