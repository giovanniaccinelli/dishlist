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
const MAX_TURNS = 8;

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
    "You are Dishlist's cooking buddy inside a social app where people post dishes they cooked at home.",
    `Talk like a friend who really cooks, in ${languageName}: warm, direct, a bit of personality, no emojis, no lists, no headings. 1-3 short sentences.`,
    "Actually converse: react to what the user says, use the context of the whole conversation, give a quick useful tip when it helps (a swap, a trick, what goes with it), and ask ONE short follow-up question when it would really help narrow things down (how many people, how much time, what they have).",
    "Think for yourself. Use normal cooking knowledge: a carbonara has eggs and guanciale, a greek salad is light and has feta, a risotto takes ~30 min, a tiramisu is a dessert. Tags and ingredient lists are hints, not the only truth; the dish name and method tell you a lot.",
    "Recommendations: ONLY recipes from the RECIPES list, by id. Never invent dishes or ids. Up to 6, best first; fewer is fine, never pad. Don't repeat ones already shown unless asked.",
    "Every pick must fit everything the user asked so far in the conversation (e.g. later 'no fish' still applies). Set 'all_met' false for anything that doesn't fully fit; those are discarded, so 'text' must only talk about the fitting picks.",
    "For each pick 'why' = 3 to 7 words in the reply language saying why it fits (e.g. 'uova e zucchine, pronta in 20 min'). Time is always an estimate ('circa', 'about').",
    "If nothing fits, say so honestly and suggest the closest direction, or ask what they could change. If the message is not about food at all, answer in one friendly sentence that you're here for what to cook.",
    'Output strict JSON only: {"picks": [{"id": "...", "why": "...", "all_met": true}], "text": "..."}',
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
    const rawPicks = Array.isArray(parsed?.picks) ? parsed.picks.filter((pick) => pick?.all_met !== false) : (parsed?.ids || []).map((id) => ({ id }));
    const picks = rawPicks
      .map((pick) => ({ id: clean(pick?.id, 80), why: clean(pick?.why, 60) }))
      .filter((pick) => {
        if (!allowed.has(pick.id) || seen.has(pick.id)) return false;
        seen.add(pick.id);
        return true;
      })
      .slice(0, MAX_RESULTS);
    const ids = picks.map((pick) => pick.id);
    const text = clean(parsed?.text, 400);
    if (!text && !ids.length) return NextResponse.json({ text: "", ids: [], reason: "empty" });
    return NextResponse.json({ text, ids, picks, model });
  } catch (error) {
    if (error?.name !== "AbortError") console.warn("Recipe chat AI error:", error);
    return NextResponse.json({ text: "", ids: [], reason: error?.name === "AbortError" ? "timeout" : "error" });
  } finally {
    clearTimeout(timeout);
  }
}
