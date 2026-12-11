import { NextResponse } from "next/server";

// Natural-language search over Dishlist recipes ("ho uova e zucchine", "qualcosa di
// leggero ma sfizioso", "proteico senza carne, facile").
// The client sends the recipes it already has loaded (compact: id, name, tags,
// ingredients when the author wrote them); the model only picks and orders existing
// dishes. It never invents recipes. Ingredients are split into:
//   confirmed = written by the author in the recipe,
//   inferred  = guessed from the dish name/tags (shown as "probabilmente").

const DEFAULT_GATEWAY_MODEL = "openai/gpt-5.4-nano";
const DEFAULT_OPENAI_MODEL = "gpt-5.4-nano";
const MAX_CANDIDATES = 400;
const MAX_RESULTS = 12;

function clean(value, max = 120) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, max);
}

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

function cleanList(list, max = 8) {
  return (Array.isArray(list) ? list : []).map((item) => clean(item, 40)).filter(Boolean).slice(0, max);
}

export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ results: [], reason: "invalid_body" }, { status: 400 });
  }

  const query = clean(body?.query, 200);
  const language = body?.language === "en" ? "en" : "it";
  if (query.length < 3) return NextResponse.json({ results: [], reason: "short_query" });

  const candidates = (Array.isArray(body?.dishes) ? body.dishes : [])
    .slice(0, MAX_CANDIDATES)
    .map((dish) => ({
      id: clean(dish?.id, 80),
      name: clean(dish?.name, 80),
      tags: cleanList(dish?.tags, 6),
      ingredients: cleanList(dish?.ingredients, 14),
      note: clean(dish?.note, 90),
    }))
    .filter((dish) => dish.id && dish.name);
  if (!candidates.length) return NextResponse.json({ results: [], reason: "no_candidates" });

  const gatewayToken = process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN;
  const openAiToken = process.env.OPENAI_API_KEY;
  const useGateway = Boolean(gatewayToken);
  const token = gatewayToken || openAiToken;
  if (!token) return NextResponse.json({ results: [], reason: "missing_ai_key" });

  const endpoint = useGateway ? "https://ai-gateway.vercel.sh/v1/chat/completions" : "https://api.openai.com/v1/chat/completions";
  const model = process.env.RECIPE_SEARCH_AI_MODEL || (useGateway ? DEFAULT_GATEWAY_MODEL : DEFAULT_OPENAI_MODEL);
  const abortController = new AbortController();
  const timeout = setTimeout(() => abortController.abort(), 9000);

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        max_tokens: 900,
        messages: [
          {
            role: "system",
            content: [
              "You match a user's food request to EXISTING home recipes from a list. Return compact JSON only.",
              `Pick at most ${MAX_RESULTS} dishes that genuinely fit the request, best first. Never invent dishes or ids.`,
              "The request can be ingredients the user has, a craving, a mood, or constraints (light, high protein, no meat, quick, easy...).",
              "For ingredient requests: prefer dishes using several of the requested ingredients and few others.",
              "For each pick: 'confirmed' = requested ingredients that appear in that dish's 'ingredients' list;",
              "'inferred' = requested ingredients you only assume from the dish name or tags (not in its list). Keep both short.",
              `'why' = max 8 words, in ${language === "en" ? "English" : "Italian"}, plain, no emojis.`,
              "If nothing fits, return an empty list.",
            ].join(" "),
          },
          {
            role: "user",
            content: JSON.stringify({
              request: query,
              dishes: candidates,
              output: { results: [{ id: "dish id from the list", confirmed: ["..."], inferred: ["..."], why: "..." }] },
            }),
          },
        ],
      }),
      signal: abortController.signal,
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      console.warn("Recipe search AI failed:", response.status, detail.slice(0, 240));
      return NextResponse.json({ results: [], reason: "provider_error" });
    }
    const result = await response.json();
    const parsed = safeParseJson(result?.choices?.[0]?.message?.content || "");
    const allowed = new Set(candidates.map((dish) => dish.id));
    const seen = new Set();
    const results = (Array.isArray(parsed?.results) ? parsed.results : [])
      .map((item) => ({
        id: clean(item?.id, 80),
        confirmed: cleanList(item?.confirmed, 6),
        inferred: cleanList(item?.inferred, 6),
        why: clean(item?.why, 80),
      }))
      .filter((item) => {
        if (!allowed.has(item.id) || seen.has(item.id)) return false;
        seen.add(item.id);
        return true;
      })
      .slice(0, MAX_RESULTS);
    return NextResponse.json({ results, model });
  } catch (error) {
    if (error?.name !== "AbortError") console.warn("Recipe search AI error:", error);
    return NextResponse.json({ results: [], reason: error?.name === "AbortError" ? "timeout" : "error" });
  } finally {
    clearTimeout(timeout);
  }
}
