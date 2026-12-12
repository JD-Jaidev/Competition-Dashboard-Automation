import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/supabase";

export async function GET(request) {
  const { user, supabase, configured } = await getAuthenticatedUser(request);
  if (!configured) {
    return NextResponse.json({ profile: null, preferences: null, configured: false });
  }
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [{ data: profile }, { data: preferences }] = await Promise.all([
    supabase.from("user_profiles").select("*").eq("user_id", user.id).maybeSingle(),
    supabase.from("user_preferences").select("*").eq("user_id", user.id).maybeSingle(),
  ]);

  return NextResponse.json({ profile, preferences });
}

export async function PUT(request) {
  const { user, supabase, configured } = await getAuthenticatedUser(request);
  if (!configured) {
    return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });
  }
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();

  const { error: profileError } = await supabase.from("user_profiles").upsert(
    {
      user_id: user.id,
      email: user.email,
      full_name: body.full_name ?? null,
      department: body.department ?? null,
      year_of_study: body.year_of_study ?? null,
    },
    { onConflict: "user_id" }
  );

  if (profileError) {
    return NextResponse.json({ error: profileError.message }, { status: 500 });
  }

  const { error: prefError } = await supabase.from("user_preferences").upsert(
    {
      user_id: user.id,
      skills: Array.isArray(body.skills) ? body.skills : [],
      preferred_domains: Array.isArray(body.preferred_domains)
        ? body.preferred_domains
        : [],
      interests: Array.isArray(body.interests) ? body.interests : [],
    },
    { onConflict: "user_id" }
  );

  if (prefError) {
    return NextResponse.json({ error: prefError.message }, { status: 500 });
  }

  return NextResponse.json({ updated: true });
}
