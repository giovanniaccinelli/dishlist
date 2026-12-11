import { NextResponse } from "next/server";

// "Chiedi a Dishlist" (Explore > Ricette): a short conversation about what to cook.
// The client sends the last turns and the home recipes it already has loaded (id, name,
// tags, ingredients, full method). The model answers in 1-2 lines and picks up to 6
// EXISTING recipes. Every id is checked against the list before it goes back; the app
// draws the cards from its own data, never from the model.

// Mini first (better at keeping constraints across turns); the gateway's free tier refuses it
// with a 403, then nano answers. Buying AI Gateway credit switches this to mini with no change.
const GATEWAY_MODELS = ["openai/gpt-5.4-mini", "openai/gpt-5.4-nano"];
const OPENAI_MODELS = ["gpt-5.4-mini", "gpt-5.4-nano"];
const MAX_CANDIDATES = 400;
const MAX_RESULTS = 6;
const MAX_TURNS = 6;

function clean(value, max = 120) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, max);
}

function cleanList(list, max = 8, itemMax = 40) {
  return (Array.isArray(list) ? list : []).map((item) => clean(item, itemMax)).filter(Boolean).slice(0, max);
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

export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ text: "", ids: [], reason: "invalid_body" }, { status: 400 });
  }

  const language = body?.language === "en" ? "en" : "it";
  const turns = (Array.isArray(body?.messages) ? body.messages : [])
    .slice(-MAX_TURNS)
    .map((turn) => ({
      role: turn?.role === "assistant" ? "assistant" : "user",
      text: clean(turn?.text, 500),
      ids: cleanList(turn?.ids, MAX_RESULTS, 80),
    }))
    .filter((turn) => turn.text || turn.ids.length);
  if (!turns.length || turns[turns.length - 1].role !== "user") {
    return NextResponse.json({ text: "", ids: [], reason: "no_question" });
  }

  const candidates = (Array.isArray(body?.dishes) ? body.dishes : [])
    .slice(0, MAX_CANDIDATES)
    .map((dish) => ({
      id: clean(dish?.id, 80),
      name: clean(dish?.name, 80),
      tags: cleanList(dish?.tags, 6),
      ingredients: cleanList(dish?.ingredients, 20, 60),
      method: clean(dish?.method, 1500),
      description: clean(dish?.description, 160),
    }))
    .filter((dish) => dish.id && dish.name);
  if (!candidates.length) return NextResponse.json({ text: "", ids: [], reason: "no_candidates" });

  const gatewayToken = process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN;
  const openAiToken = process.env.OPENAI_API_KEY;
  const useGateway = Boolean(gatewayToken);
  const token = gatewayToken || openAiToken;
  if (!token) return NextResponse.json({ text: "", ids: [], reason: "missing_ai_key" });

  const endpoint = useGateway ? "https://ai-gateway.vercel.sh/v1/chat/completions" : "https://api.openai.com/v1/chat/completions";
  const models = process.env.RECIPE_CHAT_AI_MODEL ? [process.env.RECIPE_CHAT_AI_MODEL] : useGateway ? GATEWAY_MODELS : OPENAI_MODELS;
  const abortController = new AbortController();
  const timeout = setTimeout(() => abortController.abort(), 12000);
  const languageName = language === "en" ? "English" : "Italian";

  const system = [
    "You are Dishlist's cooking helper. Dishlist is a social app where people post dishes they cooked.",
    "You can ONLY recommend recipes from the RECIPES list below, by their id. Never invent dishes, ids, ingredients or steps.",
    `Reply in ${languageName}, casual and direct, like a friend who cooks. 'text' = at most 2 short sentences, max 35 words. No emojis, no lists, no headings.`,
    "Every id you return must satisfy ALL the constraints the user has given so far in the conversation (e.g. 'with eggs' means eggs are in its ingredients, or clearly in its name if it has no list). Check each one; drop any that doesn't fit.",
    "Only mention dishes that are in 'ids'. Never talk about dishes you are not showing.",
    `'ids' = up to ${MAX_RESULTS} recipes that genuinely fit, best first. Fewer is fine; never pad. If nothing fits, return no ids and say so plainly, suggesting how to rephrase.`,
    "Use the conversation: follow-ups like 'more', 'without meat', 'something lighter' refine the previous answer; don't repeat ids already shown unless asked.",
    "Facts: only state what the recipe data says. Many recipes have no ingredient list or method; if you rely on the name or tags, say 'probably' (or 'probabilmente').",
    "Time/difficulty: there is no time field. Judge it only from the actual method text (rising, marinating, slow cooking make it long), and always word it as an estimate. Without a method, don't claim it.",
    "Off-topic questions (not about food or what to cook): answer in one sentence that you only help choose what to cook on Dishlist, no ids.",
    "Before choosing, list the user's constraints so far (e.g. 'light', 'no fish', 'with eggs'). For each candidate write in 'fits' the concrete evidence from its data for EVERY constraint (e.g. 'uova in ingredients; no fish; salad'). Set 'all_met' true only if every constraint has evidence; picks with all_met false are thrown away, so 'text' must only talk about the ones with all_met true (and say plainly when there are none).",
    'Output strict JSON: {"constraints": ["..."], "picks": [{"id": "...", "fits": "...", "all_met": true}], "text": "..."}. Write \'text\' last, about the picks only.',
  ].join(" ");

  const conversation = turns.map((turn) => ({
    role: turn.role,
    content: turn.role === "assistant" ? JSON.stringify({ text: turn.text, ids: turn.ids }) : turn.text,
  }));

  try {
    let response = null;
    let model = models[0];
    for (const candidateModel of models) {
      model = candidateModel;
      response = await fetch(endpoint, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          max_tokens: 1200,
          messages: [
            { role: "system", content: `${system}\n\nRECIPES: ${JSON.stringify(candidates)}` },
            ...conversation,
          ],
        }),
        signal: abortController.signal,
      });
      // 401/403/404: model not available on this plan -> try the next one.
      if (![401, 403, 404].includes(response.status)) break;
    }

    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      console.warn("Recipe chat AI failed:", model, response.status, detail.slice(0, 240));
      return NextResponse.json({ text: "", ids: [], reason: "provider_error" });
    }
    const result = await response.json();
    const parsed = safeParseJson(result?.choices?.[0]?.message?.content || "");
    const allowed = new Set(candidates.map((dish) => dish.id));
    const seen = new Set();
    const rawIds = Array.isArray(parsed?.picks) ? parsed.picks.filter((pick) => pick?.all_met !== false).map((pick) => pick?.id) : Array.isArray(parsed?.ids) ? parsed.ids : [];
    const ids = rawIds
      .map((id) => clean(id, 80))
      .filter((id) => {
        if (!allowed.has(id) || seen.has(id)) return false;
        seen.add(id);
        return true;
      })
      .slice(0, MAX_RESULTS);
    const text = clean(parsed?.text, 400);
    if (!text && !ids.length) return NextResponse.json({ text: "", ids: [], reason: "empty" });
    return NextResponse.json({ text, ids, model });
  } catch (error) {
    if (error?.name !== "AbortError") console.warn("Recipe chat AI error:", error);
    return NextResponse.json({ text: "", ids: [], reason: error?.name === "AbortError" ? "timeout" : "error" });
  } finally {
    clearTimeout(timeout);
  }
}
