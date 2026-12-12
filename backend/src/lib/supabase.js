import { createClient } from "@supabase/supabase-js";

function getSupabaseUrl() {
  return process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || "";
}

export function isSupabaseConfigured() {
  const url = getSupabaseUrl();
  return Boolean(
    url &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY &&
      !url.includes("your-project-id")
  );
}

export function createRequestSupabaseClient(request) {
  const url = getSupabaseUrl();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
  const authHeader = request.headers.get("authorization") || "";

  return createClient(url, anonKey, {
    global: {
      headers: authHeader ? { Authorization: authHeader } : {},
    },
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

export async function getAuthenticatedUser(request) {
  if (!isSupabaseConfigured()) {
    return { user: null, supabase: null, configured: false };
  }

  const supabase = createRequestSupabaseClient(request);
  const authHeader = request.headers.get("authorization") || "";
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();

  if (!token) {
    return { user: null, supabase, configured: true };
  }

  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data || !data.user) {
    return { user: null, supabase, configured: true };
  }

  return { user: data.user, supabase, configured: true };
}

export function createAdminSupabaseClient() {
  const url = getSupabaseUrl();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceRoleKey) {
    throw new Error(
      "Missing SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL) or SUPABASE_SERVICE_ROLE_KEY."
    );
  }

  return createClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
