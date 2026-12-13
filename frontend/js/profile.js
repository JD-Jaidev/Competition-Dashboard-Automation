/**
 * Student Profile, Preferences & Saved Competitions Logic
 */
document.addEventListener("DOMContentLoaded", async function () {
  window.NexusNav.renderShell("profile");
  const API = window.NexusAPI;
  const rootEl = document.getElementById("profile-root");

  let profile = {};
  let preferences = {};
  let preferredDomains = [];
  let savedCompetitions = [];
  let savedIds = new Set();

  async function toggleSave(competitionId) {
    if (savedIds.has(competitionId)) {
      const res = await API.apiFetch(`/api/saved?competitionId=${competitionId}`, {
        method: "DELETE",
      });
      if (res.ok) {
        savedIds.delete(competitionId);
        savedCompetitions = savedCompetitions.filter((c) => c.id !== competitionId);
        API.invalidateCache("/api/saved");
        render();
      }
    }
  }

  rootEl.innerHTML = `<div class="panel" style="font-size:13px; color:var(--text-secondary);">Loading profile...</div>`;

  try {
    const [res, savedRes] = await Promise.all([
      API.apiFetchJsonCached("/api/profile"),
      API.apiFetchJsonCached("/api/saved").catch(() => ({ ok: false })),
    ]);

    if (res.status === 401) {
      rootEl.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon"><i data-lucide="log-in"></i></div>
          <h3 class="empty-title">Sign in to manage your profile</h3>
          <p class="empty-desc">Your department, skills, preferred domains, and saved competitions are private to your account.</p>
          <div class="empty-action">
            <a href="login.html" class="btn btn-primary">Sign In</a>
          </div>
        </div>
      `;
      if (window.lucide) window.lucide.createIcons();
      return;
    }

    const data = res.data;
    profile = data.profile || {};
    preferences = data.preferences || {};
    preferredDomains = Array.isArray(preferences.preferred_domains)
      ? [...preferences.preferred_domains]
      : [];

    if (savedRes && savedRes.ok) {
      savedIds = new Set(savedRes.data.savedIds || []);
      savedCompetitions = savedRes.data.competitions || [];
    }
  } catch {
    rootEl.innerHTML = `<div class="alert-banner">Failed to load profile.</div>`;
    return;
  }

  function render() {
    rootEl.innerHTML = `
      <div class="dashboard-grid">
        <form id="profile-form" class="panel" style="display:flex; flex-direction:column; gap:18px;">
          <h2 class="section-title">Academic Profile &amp; Recommendation Preferences</h2>

          <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap:12px;">
            <div>
              <label class="form-label" for="prof-name">Full Name</label>
              <input type="text" id="prof-name" class="input" value="${API.escapeHtml(
                profile.full_name || ""
              )}" />
            </div>
            <div>
              <label class="form-label" for="prof-dept">Department</label>
              <input type="text" id="prof-dept" class="input" placeholder="e.g. CSE, ECE" value="${API.escapeHtml(
                profile.department || ""
              )}" />
            </div>
            <div>
              <label class="form-label" for="prof-year">Year of Study</label>
              <select id="prof-year" class="select">
                <option value="1" ${profile.year_of_study === 1 ? "selected" : ""}>1st Year</option>
                <option value="2" ${profile.year_of_study === 2 ? "selected" : ""}>2nd Year</option>
                <option value="3" ${profile.year_of_study === 3 ? "selected" : ""}>3rd Year</option>
                <option value="4" ${profile.year_of_study === 4 ? "selected" : ""}>4th Year</option>
              </select>
            </div>
          </div>

          <div>
            <label class="form-label" for="prof-skills">Technical Skills (comma-separated)</label>
            <input type="text" id="prof-skills" class="input" placeholder="e.g. Python, PyTorch, ESP32, React" value="${API.escapeHtml(
              (preferences.skills || []).join(", ")
            )}" />
          </div>

          <div>
            <label class="form-label" for="prof-interests">Interests (comma-separated)</label>
            <input type="text" id="prof-interests" class="input" placeholder="e.g. NLP, Robotics, Smart Campus" value="${API.escapeHtml(
              (preferences.interests || []).join(", ")
            )}" />
          </div>

          <div>
            <label class="form-label">Preferred Domains</label>
            <div class="domain-chip-group">
              ${API.INITIAL_DOMAINS.map((d) => {
                const active = preferredDomains.includes(d);
                return `<button type="button" class="domain-chip ${
                  active ? "active" : ""
                }" data-domain="${API.escapeHtml(d)}">${API.escapeHtml(d)}</button>`;
              }).join("")}
            </div>
          </div>

          <div id="profile-status-msg"></div>

          <div>
            <button type="submit" id="save-profile-btn" class="btn btn-primary">
              <i data-lucide="save" style="width:16px;height:16px;"></i>
              Save Profile &amp; Preferences
            </button>
          </div>
        </form>

        <aside class="panel">
          <div style="display:flex; align-items:center; gap:8px; margin-bottom:14px;">
            <i data-lucide="bookmark" style="width:16px;height:16px;color:var(--accent-yellow);"></i>
            <h2 class="section-title">Saved Competitions (${savedCompetitions.length})</h2>
          </div>

          ${
            savedCompetitions.length === 0
              ? `<p style="font-size:12px; color:var(--text-secondary);">No competitions saved yet. Open any competition to bookmark it here.</p>`
              : `<div class="competition-list" style="background:var(--bg-oxford);">
                  ${savedCompetitions
                    .map(
                      (c, idx) => `
                    <div style="padding:12px; border-bottom:1px solid var(--border-subtle);">
                      <div style="font-size:13px; font-weight:600;">${API.escapeHtml(c.title)}</div>
                      <div style="font-size:12px; color:var(--text-secondary); margin-top:4px;">
                        Deadline: ${API.escapeHtml(API.formatDateShort(c.registration_deadline))}
                      </div>
                      <button type="button" class="saved-detail-btn" data-idx="${idx}" style="margin-top:6px; background:transparent; border:0; padding:0; color:var(--accent-yellow); font-size:12px; font-weight:500; cursor:pointer;">
                        View details →
                      </button>
                    </div>`
                    )
                    .join("")}
                 </div>`
          }
        </aside>
      </div>
    `;

    if (window.lucide) window.lucide.createIcons();

    document.querySelectorAll(".domain-chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        const d = chip.getAttribute("data-domain");
        if (preferredDomains.includes(d)) {
          preferredDomains = preferredDomains.filter((x) => x !== d);
          chip.classList.remove("active");
        } else {
          preferredDomains.push(d);
          chip.classList.add("active");
        }
      });
    });

    document.querySelectorAll(".saved-detail-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const c = savedCompetitions[Number(btn.getAttribute("data-idx"))];
        if (c) API.openCompetitionModal(c, savedIds, toggleSave);
      });
    });

    document.getElementById("profile-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = document.getElementById("save-profile-btn");
      const msgBox = document.getElementById("profile-status-msg");
      btn.disabled = true;

      const payload = {
        full_name: document.getElementById("prof-name").value.trim() || null,
        department: document.getElementById("prof-dept").value.trim() || null,
        year_of_study: Number(document.getElementById("prof-year").value) || null,
        skills: document
          .getElementById("prof-skills")
          .value.split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        interests: document
          .getElementById("prof-interests")
          .value.split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        preferred_domains: preferredDomains,
      };

      try {
        const res = await API.apiFetch("/api/profile", {
          method: "PUT",
          body: JSON.stringify(payload),
        });
        if (!res.ok) throw new Error("Failed to save profile.");
        API.invalidateCache("/api/profile");
        API.invalidateCache("/api/recommendations");
        msgBox.innerHTML = `<div class="alert-banner">Profile and recommendation preferences updated.</div>`;
      } catch (err) {
        msgBox.innerHTML = `<div class="alert-banner">${API.escapeHtml(err.message)}</div>`;
      } finally {
        btn.disabled = false;
      }
    });
  }

  render();
});
