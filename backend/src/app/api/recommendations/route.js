import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/supabase";
import { isWithinCollectionPeriod } from "@/lib/competition-utils";
import { rankCompetitionsForStudent } from "@/lib/recommendations";
import { createOpenRouterCompletion, getOpenRouterApiKey } from "@/lib/openrouter";

export async function GET(request) {
  const { user, supabase, configured } = await getAuthenticatedUser(request);
  if (!configured) {
    return NextResponse.json({ recommendations: [], configured: false });
  }
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [{ data: profile }, { data: preferences }, { data: competitionsData, error }] =
    await Promise.all([
      supabase.from("user_profiles").select("*").eq("user_id", user.id).maybeSingle(),
      supabase.from("user_preferences").select("*").eq("user_id", user.id).maybeSingle(),
      supabase
        .from("competitions")
        .select(
          "id, title, organizer, description, domains, subdomains, registration_start_date, registration_deadline, event_start_date, event_end_date, registration_url, eligibility, status"
        ),
    ]);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const eligible = (competitionsData || []).filter(isWithinCollectionPeriod);
  const ranked = rankCompetitionsForStudent(eligible, profile, preferences).slice(0, 12);
  const useAiExplanations = request.nextUrl.searchParams.get("ai") === "true";

  if (useAiExplanations && getOpenRouterApiKey() && ranked.length > 0 && preferences) {
    try {
      const top = ranked.slice(0, 5);
      const prompt = `Student Profile:
Department: ${profile?.department || "Not specified"}
Year: ${profile?.year_of_study || "Not specified"}
Skills: ${(preferences.skills || []).join(", ") || "Not specified"}
Preferred Domains: ${(preferences.preferred_domains || []).join(", ") || "Not specified"}
Interests: ${(preferences.interests || []).join(", ") || "Not specified"}

For each competition below, write a 1-sentence personalized explanation of why it fits this student.
Return JSON array of strings in the exact same order: ["reason1", "reason2", ...].

Competitions:
${top
  .map(
    (r, idx) =>
      `${idx + 1}. ${r.competition.title} (Domains: ${(r.competition.domains || []).join(
        ", "
      )}, Eligibility: ${r.competition.eligibility || "Open"}, Deadline: ${
        r.competition.registration_deadline || "TBD"
      })`
  )
  .join("\n")}`;

      const raw = await createOpenRouterCompletion({
        messages: [
          { role: "system", content: "Return ONLY a valid JSON array of short strings." },
          { role: "user", content: prompt },
        ],
        temperature: 0.2,
        maxTokens: 450,
      });

      const cleaned = raw.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
      const explanations = JSON.parse(cleaned);
      if (Array.isArray(explanations)) {
        top.forEach((item, idx) => {
          if (typeof explanations[idx] === "string" && explanations[idx].trim()) {
            item.reason = explanations[idx].trim();
          }
        });
      }
    } catch {
      // Keep deterministic rationale if OpenRouter fails
    }
  }

  return NextResponse.json({
    recommendations: ranked,
    hasProfilePreferences: Boolean(
      preferences &&
        ((preferences.preferred_domains?.length || 0) > 0 ||
          (preferences.skills?.length || 0) > 0)
    ),
  });
}
