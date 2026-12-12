import { NextResponse } from "next/server";
import {
  fetchOpenRouterModels,
  getDefaultModelId,
  getOpenRouterApiKey,
} from "@/lib/openrouter";

export async function GET(request) {
  const refresh = request.nextUrl.searchParams.get("refresh") === "true";
  const { models, source } = await fetchOpenRouterModels(refresh);

  return NextResponse.json({
    models,
    defaultModel: getDefaultModelId(),
    source,
    configured: Boolean(getOpenRouterApiKey()),
  });
}
