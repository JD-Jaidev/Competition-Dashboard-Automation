import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/supabase";
import { getOpenRouterApiKey, summarizeCompetitionWithAI } from "@/lib/openrouter";

export async function POST(request) {
  const { user, supabase, configured } = await getAuthenticatedUser(request);
  if (!configured) {
    return NextResponse.json({ error: "Supabase is not configured." }, { status: 503 });
  }
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!getOpenRouterApiKey()) {
    return NextResponse.json(
      { error: "OPENROUTER_API_KEY is not configured on the server." },
      { status: 503 }
    );
  }

  try {
    const body = await request.json();
    let target = body.competition;

    if (body.competitionId) {
      const { data } = await supabase
        .from("competitions")
        .select(
          "id, title, organizer, description, domains, subdomains, registration_start_date, registration_deadline, event_start_date, event_end_date, registration_url, eligibility, status"
        )
        .eq("id", body.competitionId)
        .maybeSingle();

      if (data) target = data;
    }

    if (!target) {
      return NextResponse.json({ error: "Competition record not found." }, { status: 404 });
    }

    const summary = await summarizeCompetitionWithAI(target, body.model);
    return NextResponse.json({ summary });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to summarize competition" },
      { status: 500 }
    );
  }
}
