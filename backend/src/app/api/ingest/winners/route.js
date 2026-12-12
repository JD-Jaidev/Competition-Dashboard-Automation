import { NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase";

export async function POST(request) {
  const secret = request.headers.get("x-ingest-secret");
  const expectedSecret = process.env.INGEST_API_SECRET;

  if (!expectedSecret || secret !== expectedSecret) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const records = Array.isArray(body.winners) ? body.winners : [];
    if (records.length === 0) {
      return NextResponse.json(
        { error: "winners array is required and must not be empty" },
        { status: 400 }
      );
    }

    const admin = createAdminSupabaseClient();
    let inserted = 0;
    const errors = [];

    for (const w of records) {
      let competitionId = w.competition_id || null;

      if (!competitionId && w.competition_title) {
        const { data: comp } = await admin
          .from("competitions")
          .select("id")
          .ilike("title", w.competition_title.trim())
          .limit(1)
          .maybeSingle();
        competitionId = comp?.id || null;
      }

      if (!w.winner_name && !w.team_name) {
        errors.push("Skipped winner record missing both winner_name and team_name.");
        continue;
      }

      let dupQuery = admin.from("winners").select("id");
      if (competitionId) dupQuery = dupQuery.eq("competition_id", competitionId);
      if (w.winner_name) dupQuery = dupQuery.eq("winner_name", w.winner_name);
      if (w.team_name) dupQuery = dupQuery.eq("team_name", w.team_name);
      if (w.award_position) dupQuery = dupQuery.eq("award_position", w.award_position);

      const { data: existing } = await dupQuery.limit(1).maybeSingle();
      if (existing) continue;

      const { error } = await admin.from("winners").insert({
        competition_id: competitionId,
        winner_name: w.winner_name || null,
        team_name: w.team_name || null,
        award_position: w.award_position || null,
        department: w.department || null,
        academic_year: w.academic_year || null,
      });

      if (error) {
        errors.push(error.message);
      } else {
        inserted += 1;
      }
    }

    return NextResponse.json({ inserted, errors });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Winner ingestion failed" },
      { status: 500 }
    );
  }
}
