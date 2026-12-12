import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/supabase";

export async function GET(request) {
  const { user, supabase, configured } = await getAuthenticatedUser(request);
  if (!configured) {
    return NextResponse.json({ savedIds: [], competitions: [], configured: false });
  }
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data, error } = await supabase
    .from("saved_competitions")
    .select(
      "competition_id, created_at, competitions(id, title, organizer, description, domains, subdomains, registration_start_date, registration_deadline, event_start_date, event_end_date, registration_url, eligibility, status)"
    )
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const savedIds = (data || []).map((row) => row.competition_id);
  const competitions = (data || []).map((row) => row.competitions).filter(Boolean);
  return NextResponse.json({ savedIds, competitions });
}

export async function POST(request) {
  const { user, supabase, configured } = await getAuthenticatedUser(request);
  if (!configured) {
    return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });
  }
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();
  if (!body.competitionId) {
    return NextResponse.json({ error: "competitionId is required" }, { status: 400 });
  }

  const { error } = await supabase.from("saved_competitions").upsert(
    {
      user_id: user.id,
      competition_id: body.competitionId,
    },
    { onConflict: "user_id,competition_id" }
  );

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ saved: true });
}

export async function DELETE(request) {
  const { user, supabase, configured } = await getAuthenticatedUser(request);
  if (!configured) {
    return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });
  }
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const competitionId = request.nextUrl.searchParams.get("competitionId");
  if (!competitionId) {
    return NextResponse.json({ error: "competitionId is required" }, { status: 400 });
  }

  const { error } = await supabase
    .from("saved_competitions")
    .delete()
    .eq("user_id", user.id)
    .eq("competition_id", competitionId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ saved: false });
}
