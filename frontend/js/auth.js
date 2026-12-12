/**
 * JD's Competition Intelligence Supabase Authentication (Vanilla JS via Supabase Auth REST API)
 */
window.NexusAuth = (function () {
  const STORAGE_KEY = "nexuscoe_auth_session";

  function isConfigured() {
    const cfg = window.NEXUS_CONFIG || {};
    return Boolean(
      cfg.SUPABASE_URL &&
        cfg.SUPABASE_ANON_KEY &&
        !cfg.SUPABASE_URL.includes("your-project-id")
    );
  }

  function getSession() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const session = JSON.parse(raw);
      if (session.expires_at && Date.now() / 1000 > session.expires_at - 30) {
        return null;
      }
      return session;
    } catch {
      return null;
    }
  }

  function getAccessToken() {
    const session = getSession();
    return session ? session.access_token : null;
  }

  function getUserEmail() {
    const session = getSession();
    return session && session.user ? session.user.email : null;
  }

  function saveSession(data) {
    if (!data || !data.access_token) return;
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        access_token: data.access_token,
        refresh_token: data.refresh_token,
        expires_at: data.expires_at,
        user: data.user,
      })
    );
  }

  async function signIn(email, password) {
    const cfg = window.NEXUS_CONFIG;
    const res = await fetch(`${cfg.SUPABASE_URL}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: {
        apikey: cfg.SUPABASE_ANON_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error_description || data.msg || "Sign in failed.");
    }
    saveSession(data);
    return data;
  }

  async function signUp(email, password, fullName) {
    const cfg = window.NEXUS_CONFIG;
    const res = await fetch(`${cfg.SUPABASE_URL}/auth/v1/signup`, {
      method: "POST",
      headers: {
        apikey: cfg.SUPABASE_ANON_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        email,
        password,
        data: fullName ? { full_name: fullName } : {},
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error_description || data.msg || "Sign up failed.");
    }
    if (data.access_token) {
      saveSession(data);
    }
    return data;
  }

  function signOut() {
    localStorage.removeItem(STORAGE_KEY);
  }

  return {
    isConfigured,
    getSession,
    getAccessToken,
    getUserEmail,
    signIn,
    signUp,
    signOut,
  };
})();
