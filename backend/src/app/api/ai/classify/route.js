import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/supabase";
import { classifyCompetitionWithAI, getOpenRouterApiKey } from "@/lib/openrouter";

export async function POST(request) {
  const ingestSecret = request.headers.get("x-ingest-secret");
  const expectedSecret = process.env.INGEST_API_SECRET;
  const hasValidIngestSecret = Boolean(expectedSecret) && ingestSecret === expectedSecret;

  if (!hasValidIngestSecret) {
    const { user } = await getAuthenticatedUser(request);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  if (!getOpenRouterApiKey()) {
    return NextResponse.json(
      { error: "OPENROUTER_API_KEY is not configured on the server." },
      { status: 503 }
    );
  }

  try {
    const body = await request.json();
    if (!body.title) {
      return NextResponse.json({ error: "title is required" }, { status: 400 });
    }

    const classification = await classifyCompetitionWithAI(body);
    return NextResponse.json(classification);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Classification failed" },
      { status: 500 }
    );
  }
}
