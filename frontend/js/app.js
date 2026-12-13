/**
 * Home Dashboard Logic
 */
document.addEventListener("DOMContentLoaded", async function () {
  window.NexusNav.renderShell("home");
  const container = document.getElementById("home-content");
  const API = window.NexusAPI;

  let competitions = [];
  let recommendations = [];
  let savedIds = new Set();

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

  container.innerHTML = `<div class="panel" style="font-size:13px; color:var(--text-secondary);">Loading competitions...</div>`;

  try {
    const compRes = await API.apiFetchJsonCached("/api/competitions");

    if (compRes.status === 401) {
      container.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon"><i data-lucide="log-in"></i></div>
          <h3 class="empty-title">Sign in with your student account</h3>
          <p class="empty-desc">
            Competition records, personalized recommendations, and AI assistance are protected by student authentication.
          </p>
          <div class="empty-action">
            <a href="pages/login.html" class="btn btn-primary">Sign In / Register</a>
          </div>
        </div>
      `;
      if (window.lucide) window.lucide.createIcons();
      return;
    }

    competitions = compRes.data.competitions || [];
  } catch {
    container.innerHTML = `
      <div class="alert-banner">
        Could not reach the backend API (${API.escapeHtml(API.getApiBase())}). Make sure the backend server is running.
      </div>
    `;
    return;
  }

  const total = competitions.length;
  const upcoming = competitions.filter(
    (c) => c.status === "upcoming" || c.status === "registration_open"
  ).length;
  const closingSoon = competitions.filter((c) => {
    const d = API.daysUntil(c.registration_deadline);
    return d !== null && d >= 0 && d <= 7;
  }).length;

  const statsHtml = `
    <section class="stats-strip">
      <div class="stat-cell">
        <p class="stat-label">Total Competitions</p>
        <p class="stat-value">${total}</p>
      </div>
      <div class="stat-cell">
        <p class="stat-label">Upcoming &amp; Open</p>
        <p class="stat-value mustard">${upcoming}</p>
      </div>
      <div class="stat-cell">
        <p class="stat-label">Closing Within 7 Days</p>
        <p class="stat-value yellow">${closingSoon}</p>
      </div>
    </section>
  `;

  if (competitions.length === 0) {
    container.innerHTML =
      statsHtml +
      `
      <div class="empty-state">
        <div class="empty-icon"><i data-lucide="compass"></i></div>
        <h3 class="empty-title">No competitions collected yet</h3>
        <p class="empty-desc">
          The database is ready. Run your Google Apps Script ingestion or send verified competitions to /api/ingest/competitions to populate the platform.
        </p>
        <div class="empty-action">
          <a href="pages/assistant.html" class="btn btn-secondary">Open AI Assistant</a>
        </div>
      </div>
    `;
    if (window.lucide) window.lucide.createIcons();
    return;
  }

  const recent = competitions.slice(0, 6);
  const recentRows = recent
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
          <h3 class="competition-title">${API.escapeHtml(c.title)}</h3>
          <div style="margin-top:4px; font-size:12px; color:var(--text-secondary);">
            Deadline: <strong style="color:var(--accent-mustard);">${API.escapeHtml(
              API.formatDateShort(c.registration_deadline)
            )}</strong>
            ${
              c.domains && c.domains.length
                ? ` · ${API.escapeHtml(c.domains.slice(0, 2).join(", "))}`
                : ""
            }
          </div>
        </div>
        <button type="button" class="btn btn-secondary home-detail-btn" data-index="${idx}" style="padding:7px 14px; font-size:12px;">
          View Details
        </button>
      </div>
    `
    )
    .join("");

  const recHtml =
    recommendations.length === 0
      ? `<div class="panel" style="font-size:13px; color:var(--text-secondary);">
          Update your <a href="pages/profile.html" style="color:var(--accent-yellow); text-decoration:underline;">student profile &amp; skills</a> to unlock personalized competition matches.
         </div>`
      : `<div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap:12px;">
          ${recommendations
            .map(
              (rec, idx) => `
            <div class="panel" style="display:flex; flex-direction:column; justify-content:space-between; padding:16px;">
              <div>
                <span class="font-mono-meta" style="font-size:12px; font-weight:600; color:var(--accent-yellow);">
                  ${rec.score}% Match
                </span>
                <h3 class="competition-title" style="font-size:14px;">${API.escapeHtml(
                  rec.competition.title
                )}</h3>
                <p style="margin:6px 0 0; font-size:12px; color:var(--text-secondary);">
                  ${API.escapeHtml(rec.reason)}
                </p>
              </div>
              <button type="button" class="btn btn-secondary home-rec-btn" data-rec-index="${idx}" style="margin-top:14px; width:100%; padding:7px; font-size:12px;">
                Open
              </button>
            </div>
          `
            )
            .join("")}
         </div>`;

  container.innerHTML = `
    ${statsHtml}
    <div class="dashboard-grid">
      <div style="display:flex; flex-direction:column; gap:28px;">
        <section>
          <div class="section-header">
            <h2 class="section-title">Nearest Deadlines &amp; Opportunities</h2>
            <a href="pages/explore.html" class="section-link">View all →</a>
          </div>
          <div class="competition-list">${recentRows}</div>
        </section>

        <section>
          <div class="section-header">
            <h2 class="section-title">Recommended For You</h2>
            <a href="pages/recommendations.html" class="section-link">All recommendations →</a>
          </div>
          <div id="home-recommendations">${recHtml}</div>
        </section>
      </div>

      <aside>
        <div class="panel">
          <h2 class="section-title">Active Domains</h2>
          <p style="margin:4px 0 16px; font-size:12px; color:var(--text-secondary);">
            Distribution across collected competitions
          </p>
          <div style="height:240px;">
            <canvas id="domain-chart"></canvas>
          </div>
        </div>
      </aside>
    </div>
  `;

  document.querySelectorAll(".home-detail-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const comp = recent[Number(btn.getAttribute("data-index"))];
      if (comp) API.openCompetitionModal(comp, savedIds, toggleSave);
    });
  });

  document.querySelectorAll(".home-rec-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const rec = recommendations[Number(btn.getAttribute("data-rec-index"))];
      if (rec) API.openCompetitionModal(rec.competition, savedIds, toggleSave);
    });
  });

  const domainMap = new Map();
  competitions.forEach((c) => {
    (c.domains || []).forEach((d) => {
      domainMap.set(d, (domainMap.get(d) || 0) + 1);
    });
  });
  const sortedDomains = Array.from(domainMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6);

  const canvas = document.getElementById("domain-chart");
  if (canvas && window.Chart && sortedDomains.length > 0) {
    new window.Chart(canvas.getContext("2d"), {
      type: "bar",
      data: {
        labels: sortedDomains.map((d) => d[0]),
        datasets: [
          {
            label: "Competitions",
            data: sortedDomains.map((d) => d[1]),
            backgroundColor: "#F5BD44",
            borderRadius: 2,
          },
        ],
      },
      options: {
        indexAxis: "y",
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: {
            ticks: { color: "#A1A1AA", stepSize: 1 },
            grid: { color: "#23252D" },
          },
          y: {
            ticks: { color: "#F4F6F8", font: { size: 11 } },
            grid: { display: false },
          },
        },
      },
    });
  }

  if (window.lucide) window.lucide.createIcons();

  // Load saved IDs and recommendations in the background without blocking competitions
  Promise.all([
    API.apiFetchJsonCached("/api/saved").catch(() => ({ ok: false })),
    API.apiFetchJsonCached("/api/recommendations").catch(() => ({ ok: false })),
  ]).then(([savedRes, recRes]) => {
    if (savedRes && savedRes.ok) {
      savedIds = new Set(savedRes.data.savedIds || []);
    }
    if (recRes && recRes.ok) {
      recommendations = (recRes.data.recommendations || []).slice(0, 3);
      const recContainer = document.getElementById("home-recommendations");
      if (recContainer && recommendations.length > 0) {
        recContainer.innerHTML = `<div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap:12px;">
          ${recommendations
            .map(
              (rec, idx) => `
            <div class="panel" style="display:flex; flex-direction:column; justify-content:space-between; padding:16px;">
              <div>
                <span class="font-mono-meta" style="font-size:12px; font-weight:600; color:var(--accent-yellow);">
                  ${rec.score}% Match
                </span>
                <h3 class="competition-title" style="font-size:14px;">${API.escapeHtml(
                  rec.competition.title
                )}</h3>
                <p style="margin:6px 0 0; font-size:12px; color:var(--text-secondary);">
                  ${API.escapeHtml(rec.reason)}
                </p>
              </div>
              <button type="button" class="btn btn-secondary home-rec-btn" data-rec-index="${idx}" style="margin-top:14px; width:100%; padding:7px; font-size:12px;">
                Open
              </button>
            </div>
          `
            )
            .join("")}
         </div>`;
        recContainer.querySelectorAll(".home-rec-btn").forEach((btn) => {
          btn.addEventListener("click", () => {
            const rec = recommendations[Number(btn.getAttribute("data-rec-index"))];
            if (rec) API.openCompetitionModal(rec.competition, savedIds, toggleSave);
          });
        });
      }
    }
  });
});
