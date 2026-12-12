import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/supabase";
import { isWithinCollectionPeriod } from "@/lib/competition-utils";

export async function GET(request) {
  const { user, supabase, configured } = await getAuthenticatedUser(request);

  if (!configured) {
    return NextResponse.json({ competitions: [], configured: false });
  }
  if (!user) {
    return NextResponse.json(
      { competitions: [], authenticated: false, error: "Sign in to view competitions." },
      { status: 401 }
    );
  }

  try {
    const searchParams = request.nextUrl.searchParams;
    const q = (searchParams.get("q") || "").trim().toLowerCase();
    const domain = (searchParams.get("domain") || "").trim();
    const subdomain = (searchParams.get("subdomain") || "").trim();
    const status = (searchParams.get("status") || "").trim();
    const month = (searchParams.get("month") || "").trim();
    const deadlineBefore = (searchParams.get("deadlineBefore") || "").trim();
    const sort = (searchParams.get("sort") || "deadline_asc").trim();

    let query = supabase
      .from("competitions")
      .select(
        "id, title, organizer, description, domains, subdomains, registration_start_date, registration_deadline, event_start_date, event_end_date, registration_url, eligibility, status"
      );

    if (domain) query = query.contains("domains", [domain]);
    if (subdomain) query = query.contains("subdomains", [subdomain]);
    if (status) query = query.eq("status", status);
    if (deadlineBefore) query = query.lte("registration_deadline", deadlineBefore);

    const { data, error } = await query;
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    let competitions = (data || []).filter(isWithinCollectionPeriod);

    if (q) {
      competitions = competitions.filter(
        (c) =>
          c.title.toLowerCase().includes(q) ||
          (c.organizer || "").toLowerCase().includes(q) ||
          (c.description || "").toLowerCase().includes(q)
      );
    }

    if (month) {
      competitions = competitions.filter(
        (c) =>
          (c.registration_deadline || "").startsWith(month) ||
          (c.event_start_date || "").startsWith(month) ||
          (c.registration_start_date || "").startsWith(month)
      );
    }

    if (sort === "deadline_asc") {
      competitions.sort((a, b) => {
        if (!a.registration_deadline && !b.registration_deadline) return 0;
        if (!a.registration_deadline) return 1;
        if (!b.registration_deadline) return -1;
        return a.registration_deadline.localeCompare(b.registration_deadline);
      });
    } else if (sort === "event_asc") {
      competitions.sort((a, b) => {
        if (!a.event_start_date && !b.event_start_date) return 0;
        if (!a.event_start_date) return 1;
        if (!b.event_start_date) return -1;
        return a.event_start_date.localeCompare(b.event_start_date);
      });
    }

    return NextResponse.json({ competitions, configured: true, authenticated: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Unexpected error" },
      { status: 500 }
    );
  }
}
