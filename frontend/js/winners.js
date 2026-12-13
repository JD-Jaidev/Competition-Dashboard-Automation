/**
 * Winners Directory Logic
 */
document.addEventListener("DOMContentLoaded", async function () {
  window.NexusNav.renderShell("winners");
  const API = window.NexusAPI;

  const searchInput = document.getElementById("winner-search");
  const deptInput = document.getElementById("winner-dept");
  const yearInput = document.getElementById("winner-year");
  const filtersPanel = document.getElementById("winners-filters");
  const resultsEl = document.getElementById("winners-results");

  let savedIds = new Set();

  async function toggleSave(competitionId) {
    const isSaved = savedIds.has(competitionId);
    if (isSaved) {
      const res = await API.apiFetch(`/api/saved?competitionId=${competitionId}`, {
        method: "DELETE",
      });
      if (res.ok) savedIds.delete(competitionId);
    } else {
      const res = await API.apiFetch("/api/saved", {
        method: "POST",
        body: JSON.stringify({ competitionId }),
      });
      if (res.ok) savedIds.add(competitionId);
    }
  }

  async function openCompetitionById(compId) {
    if (!compId) return;
    const res = await API.apiFetch("/api/competitions");
    if (!res.ok) return;
    const data = await res.json();
    const found = (data.competitions || []).find((c) => c.id === compId);
    if (found) API.openCompetitionModal(found, savedIds, toggleSave);
  }

  async function loadWinners() {
    const params = new URLSearchParams();
    if (searchInput.value.trim()) params.set("q", searchInput.value.trim());
    if (deptInput.value.trim()) params.set("department", deptInput.value.trim());
    if (yearInput.value.trim()) params.set("academicYear", yearInput.value.trim());

    const path = `/api/winners?${params.toString()}`;
    const isDefaultQuery =
      !searchInput.value.trim() && !deptInput.value.trim() && !yearInput.value.trim();

    try {
      const res = isDefaultQuery
        ? await API.apiFetchJsonCached(path)
        : await (async () => {
            const rawRes = await API.apiFetch(path);
            const data = await rawRes.json();
            return { ok: rawRes.ok, status: rawRes.status, data };
          })();

      if (res.status === 401) {
        filtersPanel.style.display = "none";
        resultsEl.innerHTML = `
          <div class="empty-state">
            <div class="empty-icon"><i data-lucide="log-in"></i></div>
            <h3 class="empty-title">Sign in to view winners</h3>
            <p class="empty-desc">Authenticate with your student account to browse the competition winners directory.</p>
            <div class="empty-action">
              <a href="login.html" class="btn btn-primary">Sign In</a>
            </div>
          </div>
        `;
        if (window.lucide) window.lucide.createIcons();
        return;
      }

      const data = res.data;
      if (!res.ok) {
        resultsEl.innerHTML = `<div class="alert-banner">${API.escapeHtml(
          data.error || "Failed to load winners."
        )}</div>`;
        return;
      }

      const winners = data.winners || [];

      if (winners.length === 0) {
        resultsEl.innerHTML = `
          <div class="empty-state">
            <div class="empty-icon"><i data-lucide="award"></i></div>
            <h3 class="empty-title">No winner records found</h3>
            <p class="empty-desc">Winner announcements ingested from Google Sheets or COE emails will appear here.</p>
          </div>
        `;
        if (window.lucide) window.lucide.createIcons();
        return;
      }

      resultsEl.innerHTML = `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Competition</th>
                <th>Winner / Team</th>
                <th>Award Position</th>
                <th>Department</th>
                <th>Academic Year</th>
              </tr>
            </thead>
            <tbody>
              ${winners
                .map(
                  (w) => `
                <tr>
                  <td>
                    ${
                      w.competitions && w.competitions.title
                        ? `<button type="button" class="winner-comp-link" data-comp-id="${API.escapeHtml(
                            w.competition_id
                          )}" style="background:transparent; border:0; padding:0; color:var(--accent-mustard); font-weight:600; cursor:pointer; text-align:left;">
                            ${API.escapeHtml(w.competitions.title)}
                          </button>`
                        : `<span style="color:var(--text-secondary);">Unlinked Competition</span>`
                    }
                  </td>
                  <td>
                    ${API.escapeHtml(w.winner_name || "—")}
                    ${
                      w.team_name
                        ? `<div style="font-size:12px; color:var(--text-secondary);">Team: ${API.escapeHtml(
                            w.team_name
                          )}</div>`
                        : ""
                    }
                  </td>
                  <td>
                    <span class="status-badge status-registration_open">${API.escapeHtml(
                      w.award_position || "Winner"
                    )}</span>
                  </td>
                  <td style="color:var(--text-secondary);">${API.escapeHtml(
                    w.department || "—"
                  )}</td>
                  <td class="font-mono-meta" style="font-size:12px; color:var(--text-secondary);">
                    ${API.escapeHtml(w.academic_year || "—")}
                  </td>
                </tr>
              `
                )
                .join("")}
            </tbody>
          </table>
        </div>
      `;

      document.querySelectorAll(".winner-comp-link").forEach((btn) => {
        btn.addEventListener("click", () => {
          openCompetitionById(btn.getAttribute("data-comp-id"));
        });
      });
    } catch {
      resultsEl.innerHTML = `<div class="alert-banner">Failed to load winners directory.</div>`;
    }
  }

  let timer;
  function triggerFilter() {
    clearTimeout(timer);
    timer = setTimeout(loadWinners, 180);
  }

  [searchInput, deptInput, yearInput].forEach((el) =>
    el.addEventListener("input", triggerFilter)
  );

  await loadWinners();
});
