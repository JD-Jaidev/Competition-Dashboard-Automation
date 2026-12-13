/**
 * Personalized Recommendations Page Logic
 */
document.addEventListener("DOMContentLoaded", async function () {
  window.NexusNav.renderShell("recommendations");
  const API = window.NexusAPI;
  const container = document.getElementById("recommendations-content");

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

  container.innerHTML = `<div class="panel" style="font-size:13px; color:var(--text-secondary);">Loading recommendations...</div>`;

  try {
    const res = await API.apiFetchJsonCached("/api/recommendations");
    if (res.status === 401) {
      container.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon"><i data-lucide="log-in"></i></div>
          <h3 class="empty-title">Sign in to view personalized recommendations</h3>
          <p class="empty-desc">
            Your recommendations are computed from your private student profile, skills, and domain preferences.
          </p>
          <div class="empty-action">
            <a href="login.html" class="btn btn-primary">Sign In</a>
          </div>
        </div>
      `;
      if (window.lucide) window.lucide.createIcons();
      return;
    }

    const data = res.data;
    const recommendations = data.recommendations || [];

    API.apiFetchJsonCached("/api/saved")
      .then((savedRes) => {
        if (savedRes && savedRes.ok) {
          savedIds = new Set(savedRes.data.savedIds || []);
        }
      })
      .catch(() => {});

    let banner = "";
    if (!data.hasProfilePreferences) {
      banner = `
        <div class="alert-banner" style="margin-bottom:16px;">
          Your skills and preferred domains are not set yet.
          <a href="profile.html" style="font-weight:700; text-decoration:underline;">Complete your profile</a>
          for higher-accuracy matches.
        </div>
      `;
    }

    if (recommendations.length === 0) {
      container.innerHTML =
        banner +
        `
        <div class="empty-state">
          <div class="empty-icon"><i data-lucide="sparkles"></i></div>
          <h3 class="empty-title">No active recommendations available</h3>
          <p class="empty-desc">
            Once upcoming competitions are ingested into the database, your matched opportunities will appear here.
          </p>
        </div>
      `;
      if (window.lucide) window.lucide.createIcons();
      return;
    }

    container.innerHTML =
      banner +
      `<div style="display:flex; flex-direction:column; gap:12px;">
        ${recommendations
          .map(
            (rec, idx) => `
          <div class="panel">
            <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:flex-start; gap:16px;">
              <div style="flex:1; min-width:260px;">
                <div class="competition-meta-row">
                  <span class="font-mono-meta" style="background:var(--accent-yellow); color:var(--bg-oxford); padding:2px 8px; font-size:12px; font-weight:700;">
                    ${rec.score} / 100
                  </span>
                  ${API.renderStatusBadge(rec.competition.status)}
                  ${
                    rec.competition.organizer
                      ? `<span class="competition-organizer">${API.escapeHtml(
                          rec.competition.organizer
                        )}</span>`
                      : ""
                  }
                </div>
                <h2 class="competition-title" style="font-size:18px; margin-top:10px;">
                  ${API.escapeHtml(rec.competition.title)}
                </h2>
                <p style="margin:6px 0 0; font-size:13px; color:var(--accent-mustard);">
                  ${API.escapeHtml(rec.reason)}
                </p>
                <div class="font-mono-meta" style="display:flex; flex-wrap:wrap; gap:14px; margin-top:10px; font-size:11px; color:var(--text-secondary);">
                  <span>Domain: ${rec.breakdown.domainRelevance}/35</span>
                  <span>Skills: ${rec.breakdown.skillCompatibility}/25</span>
                  <span>Eligibility: ${rec.breakdown.eligibility}/20</span>
                  <span>Deadline: ${rec.breakdown.deadlineFeasibility}/10</span>
                  <span>Interests: ${rec.breakdown.personalInterests}/10</span>
                </div>
              </div>
              <div style="display:flex; flex-direction:column; align-items:flex-end; gap:8px;">
                <span style="font-size:12px; color:var(--text-secondary);">
                  Deadline: <strong style="color:var(--text-primary);">${API.escapeHtml(
                    API.formatDateShort(rec.competition.registration_deadline)
                  )}</strong>
                </span>
                <button type="button" class="btn btn-secondary rec-detail-btn" data-index="${idx}" style="font-size:12px;">
                  View Details
                </button>
              </div>
            </div>
          </div>
        `
          )
          .join("")}
      </div>`;

    document.querySelectorAll(".rec-detail-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const rec = recommendations[Number(btn.getAttribute("data-index"))];
        if (rec) API.openCompetitionModal(rec.competition, savedIds, toggleSave);
      });
    });
  } catch {
    container.innerHTML = `<div class="alert-banner">Failed to load recommendations from backend API.</div>`;
  }
});
