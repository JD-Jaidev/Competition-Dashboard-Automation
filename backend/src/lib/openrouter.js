import { INITIAL_DOMAINS } from "./competition-utils";

const OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1";
let cachedModels = null;
const CACHE_TTL_MS = 15 * 60 * 1000;

export function getOpenRouterApiKey() {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key || key.includes("your-openrouter-api-key")) return null;
  return key;
}

const ALLOWED_CHAT_MODELS = [
  {
    id: "nvidia/nemotron-3-ultra-550b-a55b:free",
    name: "NVIDIA: Nemotron 3 Ultra (free)",
  },
  {
    id: "deepseek/deepseek-chat",
    name: "DeepSeek: DeepSeek Chat",
  },
  {
    id: "meta-llama/llama-3.3-70b-instruct",
    name: "Meta: Llama 3.3 70B Instruct",
  },
];

export function getDefaultModelId() {
  return process.env.OPENROUTER_DEFAULT_MODEL || ALLOWED_CHAT_MODELS[0].id;
}

function getFeaturedModelIds() {
  const raw =
    process.env.OPENROUTER_FEATURED_MODELS ||
    "openai/gpt-4o-mini,anthropic/claude-3.5-sonnet,meta-llama/llama-3.3-70b-instruct,deepseek/deepseek-chat";
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function buildHeaders() {
  const apiKey = getOpenRouterApiKey();
  if (!apiKey) {
    throw new Error("OPENROUTER_API_KEY is not configured on the server.");
  }

  return {
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json",
    "HTTP-Referer": process.env.SUPABASE_URL || "http://localhost:3000",
    "X-Title": "JD's Competition Intelligence",
  };
}

export async function fetchOpenRouterModels(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && cachedModels && now - cachedModels.fetchedAt < CACHE_TTL_MS) {
    return { models: cachedModels.models, source: "cache" };
  }

  const allowedIds = new Set(ALLOWED_CHAT_MODELS.map((m) => m.id));

  try {
    const res = await fetch(`${OPENROUTER_BASE_URL}/models`, {
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`OpenRouter status ${res.status}`);

    const payload = await res.json();
    const rawModels = Array.isArray(payload.data) ? payload.data : [];
    const byId = new Map(
      rawModels
        .filter((m) => m.id && allowedIds.has(m.id))
        .map((m) => [m.id, m])
    );

    const filtered = ALLOWED_CHAT_MODELS.map((fallbackModel) => {
      const live = byId.get(fallbackModel.id);
      return {
        id: fallbackModel.id,
        name: live?.name || fallbackModel.name,
        context_length: live?.context_length,
        pricing: live?.pricing,
      };
    });

    cachedModels = { models: filtered, fetchedAt: now };
    return { models: filtered, source: "live" };
  } catch {
    // Fall back to configured allowed models
  }

  return { models: ALLOWED_CHAT_MODELS, source: "configured_fallback" };
}

export async function createOpenRouterCompletion({
  model,
  messages,
  temperature = 0.2,
  maxTokens = 900,
}) {
  const res = await fetch(`${OPENROUTER_BASE_URL}/chat/completions`, {
    method: "POST",
    headers: buildHeaders(),
    body: JSON.stringify({
      model: model || getDefaultModelId(),
      messages,
      temperature,
      max_tokens: maxTokens,
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`OpenRouter error (${res.status}): ${text.slice(0, 240)}`);
  }

  const json = await res.json();
  return json.choices?.[0]?.message?.content?.trim() || "";
}

export async function createOpenRouterStream({
  model,
  messages,
  temperature = 0.3,
  maxTokens = 1200,
}) {
  const res = await fetch(`${OPENROUTER_BASE_URL}/chat/completions`, {
    method: "POST",
    headers: buildHeaders(),
    body: JSON.stringify({
      model: model || getDefaultModelId(),
      messages,
      temperature,
      max_tokens: maxTokens,
      stream: true,
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`OpenRouter stream error (${res.status}): ${text.slice(0, 240)}`);
  }

  return res;
}

export async function classifyCompetitionWithAI(input) {
  const prompt = `Classify the following college competition into domains and subdomains, and generate a short description (1-2 concise sentences) based on the provided metadata.
Allowed primary domains: ${INITIAL_DOMAINS.join(", ")}.
Return ONLY valid JSON with exact keys:
{
  "domains": ["..."],
  "subdomains": ["..."],
  "description": "..."
}
Do NOT invent any dates, links, prizes, or eligibility. Only use the provided information.

Title: ${input.title}
Organizer: ${input.organizer || "Unknown"}
Eligibility: ${input.eligibility || "Not specified"}
Description: ${input.description || input.rawText || "No description provided"}`;

  const raw = await createOpenRouterCompletion({
    model: input.model,
    messages: [
      {
        role: "system",
        content: "You are a precise technical competition classifier. Output strict JSON only.",
      },
      { role: "user", content: prompt },
    ],
    temperature: 0.1,
    maxTokens: 400,
  });

  const cleaned = raw.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
  const parsed = JSON.parse(cleaned);
  const validDomainSet = new Set(INITIAL_DOMAINS);

  const domains = Array.isArray(parsed.domains)
    ? parsed.domains.filter((d) => typeof d === "string" && validDomainSet.has(d))
    : [];

  const subdomains = Array.isArray(parsed.subdomains)
    ? parsed.subdomains
        .filter((s) => typeof s === "string" && s.trim().length > 0)
        .slice(0, 8)
    : [];

  const description =
    typeof parsed.description === "string" && parsed.description.trim().length > 0
      ? parsed.description.trim()
      : null;

  return {
    domains: domains.length > 0 ? domains : ["General Technology"],
    subdomains,
    description,
  };
}

export async function summarizeCompetitionWithAI(competition, model) {
  const prompt = `Summarize this college competition clearly in 3-4 concise bullet points for a first-year engineering student.
Only use facts present in the source record below. If a field is missing, do not invent it.

Title: ${competition.title}
Organizer: ${competition.organizer || "Not specified"}
Domains: ${(competition.domains || []).join(", ") || "Not specified"}
Subdomains: ${(competition.subdomains || []).join(", ") || "Not specified"}
Eligibility: ${competition.eligibility || "Not specified"}
Registration Deadline: ${competition.registration_deadline || "Not specified"}
Event Dates: ${competition.event_start_date || "TBD"} to ${competition.event_end_date || "TBD"}
Description: ${competition.description || "No description provided."}`;

  return createOpenRouterCompletion({
    model,
    messages: [
      {
        role: "system",
        content: "You summarize technical competitions accurately from source records without fabricating details.",
      },
      { role: "user", content: prompt },
    ],
    temperature: 0.2,
    maxTokens: 350,
  });
}
