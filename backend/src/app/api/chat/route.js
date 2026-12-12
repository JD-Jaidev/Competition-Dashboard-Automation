import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/supabase";
import {
  createOpenRouterStream,
  getDefaultModelId,
  getOpenRouterApiKey,
} from "@/lib/openrouter";
import { isWithinCollectionPeriod } from "@/lib/competition-utils";

function selectRelevantCompetitions(competitions, query) {
  const q = query.toLowerCase();
  const tokens = q
    .split(/\s+/)
    .map((t) => t.replace(/[^a-z0-9/+.-]/g, ""))
    .filter((t) => t.length >= 2);

  const scored = competitions.map((comp) => {
    const haystack = [
      comp.title,
      comp.organizer || "",
      comp.description || "",
      comp.eligibility || "",
      comp.status,
      ...(comp.domains || []),
      ...(comp.subdomains || []),
    ]
      .join(" ")
      .toLowerCase();

    let score = 0;
    for (const token of tokens) {
      if (haystack.includes(token)) score += 2;
    }
    if (q.includes("closing") || q.includes("soon") || q.includes("deadline")) {
      if (comp.status === "registration_open" && comp.registration_deadline) {
        score += 3;
      }
    }
    if (q.includes("upcoming") && comp.status === "upcoming") score += 2;
    if (comp.status === "registration_open" || comp.status === "upcoming") score += 1;

    return { comp, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, 12).map((s) => s.comp);
}

export async function POST(request) {
  const { user, supabase, configured } = await getAuthenticatedUser(request);
  if (!configured) {
    return NextResponse.json({ error: "Supabase is not configured." }, { status: 503 });
  }
  if (!getOpenRouterApiKey()) {
    return NextResponse.json(
      { error: "OPENROUTER_API_KEY is not configured on the server." },
      { status: 503 }
    );
  }
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const userMessage = (body.message || "").trim();
    if (!userMessage) {
      return NextResponse.json({ error: "Message is required" }, { status: 400 });
    }

    const modelId = body.model || getDefaultModelId();
    let sessionId = body.sessionId;

    if (!sessionId) {
      const { data: newSession, error: sessionErr } = await supabase
        .from("chat_sessions")
        .insert({
          user_id: user.id,
          title: userMessage.slice(0, 52),
          selected_model: modelId,
        })
        .select()
        .single();

      if (sessionErr || !newSession) {
        return NextResponse.json(
          { error: sessionErr?.message || "Could not create chat session" },
          { status: 500 }
        );
      }
      sessionId = newSession.id;
    } else {
      await supabase
        .from("chat_sessions")
        .update({ selected_model: modelId })
        .eq("id", sessionId)
        .eq("user_id", user.id);
    }

    await supabase.from("chat_messages").insert({
      session_id: sessionId,
      user_id: user.id,
      role: "user",
      content: userMessage,
      model_used: modelId,
    });

    const [
      { data: compRows },
      { data: winnerRows },
      { data: profile },
      { data: preferences },
      { data: historyRows },
    ] = await Promise.all([
      supabase
        .from("competitions")
        .select(
          "id, title, organizer, description, domains, subdomains, registration_start_date, registration_deadline, event_start_date, event_end_date, registration_url, eligibility, status"
        ),
      supabase
        .from("winners")
        .select(
          "id, competition_id, winner_name, team_name, award_position, department, academic_year, competitions(id, title, organizer)"
        )
        .limit(15),
      supabase.from("user_profiles").select("*").eq("user_id", user.id).maybeSingle(),
      supabase.from("user_preferences").select("*").eq("user_id", user.id).maybeSingle(),
      supabase
        .from("chat_messages")
        .select("role, content")
        .eq("session_id", sessionId)
        .eq("user_id", user.id)
        .order("created_at", { ascending: true })
        .limit(14),
    ]);

    const scopedCompetitions = (compRows || []).filter(isWithinCollectionPeriod);
    const relevantCompetitions = selectRelevantCompetitions(
      scopedCompetitions,
      userMessage
    );
    const winners = winnerRows || [];

    const systemPrompt = `You are JD's Competition Intelligence AI Assistant, a database-grounded college competition advisor.
Current date: ${new Date().toISOString().slice(0, 10)}.

STRICT GROUNDING RULES:
1. Only cite competitions, dates, eligibility, links, and winners that appear in the DATABASE CONTEXT below.
2. Never invent competition titles, deadlines, URLs, or eligibility criteria.
3. If the database context has no matching records or a requested detail is missing, clearly state that the information is currently unavailable in the database.
4. Include registration deadlines, event dates, and registration URLs whenever available in the matched records.

STUDENT PROFILE CONTEXT:
- Department: ${profile?.department || "Not specified"}
- Year of study: ${profile?.year_of_study || "Not specified"}
- Skills: ${(preferences?.skills || []).join(", ") || "Not specified"}
- Preferred domains: ${(preferences?.preferred_domains || []).join(", ") || "Not specified"}
- Interests: ${(preferences?.interests || []).join(", ") || "Not specified"}

RELEVANT COMPETITIONS IN DATABASE (${relevantCompetitions.length} of ${scopedCompetitions.length} total):
${
  relevantCompetitions.length > 0
    ? JSON.stringify(relevantCompetitions, null, 2)
    : "No competitions found in the database yet."
}

RECENT WINNERS IN DATABASE:
${
  winners.length > 0
    ? JSON.stringify(winners, null, 2)
    : "No winner records found in the database yet."
}`;

    const chatMessages = [
      { role: "system", content: systemPrompt },
      ...(historyRows || [])
        .filter((m) => m.role === "user" || m.role === "assistant")
        .map((m) => ({ role: m.role, content: m.content })),
    ];

    const openRouterRes = await createOpenRouterStream({
      model: modelId,
      messages: chatMessages,
    });

    const reader = openRouterRes.body?.getReader();
    if (!reader) throw new Error("OpenRouter stream body unavailable.");

    const encoder = new TextEncoder();
    const decoder = new TextDecoder();
    let fullAssistantReply = "";

    const stream = new ReadableStream({
      async start(controller) {
        controller.enqueue(
          encoder.encode(
            `data: ${JSON.stringify({ type: "meta", sessionId, model: modelId })}\n\n`
          )
        );

        let buffer = "";
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split("\n");
            buffer = lines.pop() || "";

            for (const line of lines) {
              const trimmed = line.trim();
              if (!trimmed.startsWith("data:")) continue;
              const dataStr = trimmed.slice(5).trim();
              if (dataStr === "[DONE]") continue;

              try {
                const parsed = JSON.parse(dataStr);
                const delta = parsed.choices?.[0]?.delta?.content;
                if (delta) {
                  fullAssistantReply += delta;
                  controller.enqueue(
                    encoder.encode(
                      `data: ${JSON.stringify({ type: "delta", content: delta })}\n\n`
                    )
                  );
                }
              } catch {
                // Ignore keepalive chunks
              }
            }
          }

          if (fullAssistantReply.trim()) {
            await supabase.from("chat_messages").insert({
              session_id: sessionId,
              user_id: user.id,
              role: "assistant",
              content: fullAssistantReply,
              model_used: modelId,
            });
          }

          controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "done" })}\n\n`));
          controller.close();
        } catch (err) {
          controller.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({
                type: "error",
                error: err instanceof Error ? err.message : "Stream interrupted",
              })}\n\n`
            )
          );
          controller.close();
        }
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Chat request failed" },
      { status: 500 }
    );
  }
}
