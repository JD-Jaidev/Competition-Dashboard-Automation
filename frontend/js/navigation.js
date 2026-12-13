/**
 * JD's Competition Intelligence Editorial Navigation & Shell Renderer
 */
window.NexusNav = (function () {
  function getPrefix() {
    return window.location.pathname.includes("/pages/") ? "../" : "";
  }

  function ensureFavicon() {
    if (document.querySelector('link[rel="icon"]')) return;
    const link = document.createElement("link");
    link.rel = "icon";
    link.href =
      "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>%F0%9F%93%88</text></svg>";
    document.head.appendChild(link);
  }

  function renderShell(activeKey) {
    ensureFavicon();
    const prefix = getPrefix();
    const userEmail = window.NexusAuth ? window.NexusAuth.getUserEmail() : null;

    const navItems = [
      { key: "home", label: "Home", href: `${prefix}index.html`, icon: "home" },
      { key: "explore", label: "Explore Competitions", href: `${prefix}pages/explore.html`, icon: "compass" },
      { key: "recommendations", label: "My Recommendations", href: `${prefix}pages/recommendations.html`, icon: "sparkles" },
      { key: "calendar", label: "Calendar", href: `${prefix}pages/calendar.html`, icon: "calendar" },
      { key: "winners", label: "Winners", href: `${prefix}pages/winners.html`, icon: "award" },
      { key: "assistant", label: "AI Assistant", href: `${prefix}pages/assistant.html`, icon: "bot" },
    ];

    const headerEl = document.getElementById("site-header");
    if (headerEl) {
      headerEl.innerHTML = `
        <div class="header-inner">
          <div class="brand-group">
            <button type="button" id="mobile-nav-toggle" class="mobile-menu-btn" aria-label="Toggle navigation">
              <i data-lucide="menu" style="width:16px;height:16px;"></i>
            </button>
            <a href="${prefix}index.html" class="brand-link">
              <span class="brand-mark" style="font-size:16px;">📈</span>
              <span>
                <span class="brand-title">JD's</span>
                <span class="brand-subtitle">Competition Intelligence</span>
              </span>
            </a>
          </div>

          <nav class="primary-nav" aria-label="Main navigation">
            ${navItems
              .map(
                (item) => `
              <a href="${item.href}" class="nav-link ${activeKey === item.key ? "active" : ""}">
                <i data-lucide="${item.icon}"></i>
                <span>${item.label}</span>
              </a>`
              )
              .join("")}
          </nav>

          <div class="profile-menu-wrap">
            ${
              userEmail
                ? `
              <button type="button" id="profile-menu-btn" class="profile-trigger">
                <i data-lucide="user" style="width:14px;height:14px;color:var(--accent-yellow);"></i>
                <span>${window.NexusAPI.escapeHtml(userEmail)}</span>
              </button>
              <div id="profile-dropdown" class="profile-dropdown">
                <div class="profile-dropdown-header">
                  <span class="meta-block-label">Student Account</span>
                  <div style="font-size:12px; margin-top:2px; overflow:hidden; text-overflow:ellipsis;">
                    ${window.NexusAPI.escapeHtml(userEmail)}
                  </div>
                </div>
                <a href="${prefix}pages/profile.html" class="profile-dropdown-item">
                  <i data-lucide="settings" style="width:14px;height:14px;color:var(--accent-mustard);"></i>
                  Profile, Preferences &amp; Saved
                </a>
                <button type="button" id="signout-btn" class="profile-dropdown-item" style="color:var(--text-secondary);">
                  <i data-lucide="log-out" style="width:14px;height:14px;"></i>
                  Sign Out
                </button>
              </div>`
                : `
              <a href="${prefix}pages/login.html" class="btn btn-primary" style="padding: 7px 14px; font-size: 12px;">
                <i data-lucide="log-in" style="width:14px;height:14px;"></i>
                Sign In
              </a>`
            }
          </div>
        </div>

        <nav id="mobile-nav-drawer" class="mobile-nav-drawer" aria-label="Mobile navigation">
          <div class="mobile-nav-grid">
            ${navItems
              .map(
                (item) => `
              <a href="${item.href}" class="mobile-nav-link ${activeKey === item.key ? "active" : ""}">
                <i data-lucide="${item.icon}" style="width:14px;height:14px;"></i>
                <span>${item.label}</span>
              </a>`
              )
              .join("")}
          </div>
        </nav>
      `;

      const mobileToggle = document.getElementById("mobile-nav-toggle");
      const mobileDrawer = document.getElementById("mobile-nav-drawer");
      if (mobileToggle && mobileDrawer) {
        mobileToggle.addEventListener("click", () => {
          mobileDrawer.classList.toggle("open");
        });
      }

      const profileBtn = document.getElementById("profile-menu-btn");
      const profileDropdown = document.getElementById("profile-dropdown");
      if (profileBtn && profileDropdown) {
        profileBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          profileDropdown.classList.toggle("open");
        });
        document.addEventListener("click", () => {
          profileDropdown.classList.remove("open");
        });
      }

      const signoutBtn = document.getElementById("signout-btn");
      if (signoutBtn) {
        signoutBtn.addEventListener("click", () => {
          window.NexusAuth.signOut();
          window.location.href = `${prefix}pages/login.html`;
        });
      }
    }

    const footerEl = document.getElementById("site-footer");
    if (footerEl) {
      footerEl.innerHTML = `
        <div class="footer-inner">
          <span>JD's Competition Intelligence</span>
          <span class="font-mono-meta" style="font-size:11px;">
            Collection Scope: Dec 1, 2026 onwards · Powered by Supabase &amp; OpenRouter
          </span>
        </div>
      `;
    }

    if (window.lucide) {
      window.lucide.createIcons();
    }
  }

  return { renderShell };
})();
