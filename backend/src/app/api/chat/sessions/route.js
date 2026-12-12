import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/supabase";
import { getDefaultModelId } from "@/lib/openrouter";

export async function GET(request) {
  const { user, supabase, configured } = await getAuthenticatedUser(request);
  if (!configured) {
    return NextResponse.json({ sessions: [], messages: [], configured: false });
  }
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const sessionId = request.nextUrl.searchParams.get("sessionId");
  const { data: sessions, error: sessionsError } = await supabase
    .from("chat_sessions")
    .select("*")
    .eq("user_id", user.id)
    .order("updated_at", { ascending: false });

  if (sessionsError) {
    return NextResponse.json({ error: sessionsError.message }, { status: 500 });
  }

  let messages = [];
  if (sessionId) {
    const { data: msgData } = await supabase
      .from("chat_messages")
      .select("*")
      .eq("session_id", sessionId)
      .eq("user_id", user.id)
      .order("created_at", { ascending: true });
    messages = msgData || [];
  }

  return NextResponse.json({ sessions: sessions || [], messages });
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
  const { data, error } = await supabase
    .from("chat_sessions")
    .insert({
      user_id: user.id,
      title: (body.title || "").trim() || "New Conversation",
      selected_model: body.selected_model || getDefaultModelId(),
    })
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ session: data });
}

export async function PATCH(request) {
  const { user, supabase, configured } = await getAuthenticatedUser(request);
  if (!configured) {
    return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });
  }
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();
  if (!body.sessionId) {
    return NextResponse.json({ error: "sessionId is required" }, { status: 400 });
  }

  const updates = {};
  if (body.selected_model) updates.selected_model = body.selected_model;
  if (body.title) updates.title = body.title;

  const { data, error } = await supabase
    .from("chat_sessions")
    .update(updates)
    .eq("id", body.sessionId)
    .eq("user_id", user.id)
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ session: data });
}
