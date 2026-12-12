import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/supabase";

export async function GET(request) {
  const { user, supabase, configured } = await getAuthenticatedUser(request);

  if (!configured) {
    return NextResponse.json({ winners: [], configured: false });
  }
  if (!user) {
    return NextResponse.json(
      { winners: [], authenticated: false, error: "Sign in to view winners." },
      { status: 401 }
    );
  }

  try {
    const searchParams = request.nextUrl.searchParams;
    const q = (searchParams.get("q") || "").trim().toLowerCase();
    const department = (searchParams.get("department") || "").trim();
    const academicYear = (searchParams.get("academicYear") || "").trim();

    let query = supabase
      .from("winners")
      .select(
        "id, competition_id, winner_name, team_name, award_position, department, academic_year, competitions(id, title, organizer, event_start_date)"
      );

    if (department) query = query.ilike("department", `%${department}%`);
    if (academicYear) query = query.eq("academic_year", academicYear);

    const { data, error } = await query;
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    let winners = data || [];
    if (q) {
      winners = winners.filter((w) => {
        const compTitle = w.competitions?.title || "";
        return (
          (w.winner_name || "").toLowerCase().includes(q) ||
          (w.team_name || "").toLowerCase().includes(q) ||
          (w.award_position || "").toLowerCase().includes(q) ||
          compTitle.toLowerCase().includes(q)
        );
      });
    }

    return NextResponse.json({ winners, configured: true, authenticated: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Unexpected error" },
      { status: 500 }
    );
  }
}
