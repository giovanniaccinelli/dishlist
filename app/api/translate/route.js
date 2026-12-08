import { NextResponse } from "next/server";

// Translations of long recipes can take a while; allow more than the default limit.
export const maxDuration = 60;

// Detects whether user-written dish text (name, description, recipe, photo names,
// comments) is in a different language than the reader's, and translates it.
// Same provider setup as /api/ingredients/suggest (Vercel AI Gateway or OpenAI).

const DEFAULT_GATEWAY_MODEL = "openai/gpt-5.4-nano";
const DEFAULT_OPENAI_MODEL = "gpt-5.4-nano";
const MAX_ITEMS = 40;
const MAX_FIELD_LENGTH = 4000;

function safeParseJson(text) {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    const match = String(text).match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
      return JSON.parse(match[0]);
    } catch {
      return null;
    }
  }
}

function cleanItems(rawItems) {
  if (!Array.isArray(rawItems)) return [];
  return rawItems
    .slice(0, MAX_ITEMS)
    .map((item) => {
      const id = String(item?.id || "").slice(0, 200);
      const fields = {};
      Object.entries(item?.fields || {}).forEach(([key, value]) => {
        const text = String(value ?? "").trim();
        if (text && /^[a-zA-Z0-9_]{1,40}$/.test(key)) fields[key] = text.slice(0, MAX_FIELD_LENGTH);
      });
      return id && Object.keys(fields).length ? { id, fields } : null;
    })
    .filter(Boolean);
}

export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ results: [], reason: "invalid_body" }, { status: 400 });
  }

  const target = String(body?.target || "").toLowerCase().startsWith("it") ? "it" : "en";
  const targetName = target === "it" ? "Italian" : "English";
  const detectOnly = Boolean(body?.detectOnly);
  const items = cleanItems(body?.items);
  if (!items.length) return NextResponse.json({ results: [] });

  const gatewayToken = process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN;
  const openAiToken = process.env.OPENAI_API_KEY;
  const useGateway = Boolean(gatewayToken);
  const token = gatewayToken || openAiToken;
  if (!token) return NextResponse.json({ results: [], reason: "missing_ai_key" }, { status: 503 });

  const endpoint = useGateway ? "https://ai-gateway.vercel.sh/v1/chat/completions" : "https://api.openai.com/v1/chat/completions";
  const model = process.env.TRANSLATE_AI_MODEL || process.env.INGREDIENT_AI_MODEL || (useGateway ? DEFAULT_GATEWAY_MODEL : DEFAULT_OPENAI_MODEL);

  const rules = [
    `The reader's language is ${targetName}.`,
    "Each item holds short texts written by users of a food app (dish names, descriptions, recipes, comments).",
    `needsTranslation is true only when the text is meaningfully written in a language other than ${targetName}.`,
    `It is false when the text is already ${targetName}, or when it is only a dish name that is used as-is in ${targetName} too (e.g. "Carbonara", "Sushi", "Pad Thai", "Tiramisù"), emojis, numbers or brand names.`,
  ];
  const instructions = detectOnly
    ? `${rules.join(" ")} For each item return its id, the ISO 639-1 code of its language as "source", and needsTranslation. Return JSON only: {"results":[{"id":"...","source":"it","needsTranslation":true}]}`
    : `Translate user-written food app texts into natural ${targetName}. For each item return its id and "fields" with exactly the same keys, every value translated into ${targetName}. If a value is already ${targetName}, return it unchanged. Keep famous dish names in their usual form (e.g. Carbonara, Tiramisù, Pad Thai), keep line breaks, bullet points, quantities, numbers and emojis. Return JSON only: {"results":[{"id":"...","fields":{"key":"translated text"}}]}`;

  const totalChars = items.reduce((sum, item) => sum + Object.values(item.fields).join("").length, 0);
  const abortController = new AbortController();
  const timeout = setTimeout(() => abortController.abort(), detectOnly ? 8000 : 45000);

  try {
    const requestBody = JSON.stringify({
        model,
        temperature: 0,
        max_tokens: detectOnly ? 60 + items.length * 30 : Math.min(6000, 200 + Math.ceil(totalChars * 0.8)),
        messages: [
          { role: "system", content: instructions },
          { role: "user", content: JSON.stringify({ items }) },
        ],
      });
    // The provider rate-limits bursts (429): wait and retry instead of failing the card.
    let response = null;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      response = await fetch(endpoint, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: requestBody,
        signal: abortController.signal,
      });
      if (response.ok || (response.status !== 429 && response.status < 500)) break;
      const retryAfter = Number(response.headers.get("retry-after"));
      await new Promise((resolve) => setTimeout(resolve, Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter * 1000, 1500) : 350 * (attempt + 1)));
    }
    if (!response.ok) return NextResponse.json({ results: [], reason: "provider_error", status: response.status }, { status: 502 });
    const result = await response.json();
    const parsed = safeParseJson(result?.choices?.[0]?.message?.content || "");
    const known = new Map(items.map((item) => [item.id, item]));
    const results = (Array.isArray(parsed?.results) ? parsed.results : [])
      .filter((entry) => known.has(String(entry?.id || "")))
      .map((entry) => {
        const original = known.get(String(entry.id));
        const needsTranslation = Boolean(entry.needsTranslation);
        const fields = {};
        if (!detectOnly && entry.fields && typeof entry.fields === "object") {
          Object.keys(original.fields).forEach((key) => {
            const value = String(entry.fields[key] ?? "").trim();
            if (value) fields[key] = value.slice(0, MAX_FIELD_LENGTH);
          });
        }
        return { id: String(entry.id), source: String(entry.source || "").slice(0, 8).toLowerCase(), needsTranslation, fields };
      });
    return NextResponse.json({ results, model });
  } catch (error) {
    return NextResponse.json({ results: [], reason: error?.name === "AbortError" ? "timeout" : "error" }, { status: 504 });
  } finally {
    clearTimeout(timeout);
  }
}
