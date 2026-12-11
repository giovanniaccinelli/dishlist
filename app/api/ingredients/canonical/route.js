import { NextResponse } from "next/server";

// Shopping list fallback: maps ingredient names the rules can't place ("Philadelphia",
// "one egg", dialect, other languages) to the plain Italian name you'd buy ("formaggio
// spalmabile", "uova"). The client asks once per new name and caches the answer.

const GATEWAY_MODEL = "openai/gpt-5.4-nano";
const OPENAI_MODEL = "gpt-5.4-nano";

function clean(value, max = 60) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, max);
}

export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ map: {} }, { status: 400 });
  }
  const names = Array.from(new Set((Array.isArray(body?.names) ? body.names : []).map((name) => clean(name)).filter(Boolean))).slice(0, 60);
  if (!names.length) return NextResponse.json({ map: {} });

  const gatewayToken = process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN;
  const token = gatewayToken || process.env.OPENAI_API_KEY;
  if (!token) return NextResponse.json({ map: {}, reason: "missing_ai_key" });
  const endpoint = gatewayToken ? "https://ai-gateway.vercel.sh/v1/chat/completions" : "https://api.openai.com/v1/chat/completions";
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 9000);
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: gatewayToken ? GATEWAY_MODEL : OPENAI_MODEL,
        max_tokens: 1200,
        messages: [
          {
            role: "system",
            content: [
              "You normalise grocery item names for an Italian shopping list.",
              "For each input return the plain, generic Italian name of what you would buy, lowercase, in the form people write on a shopping list (usually plural for countable things: 'uova', 'pomodori', 'limoni'; singular for mass nouns: 'mozzarella', 'farina', 'olio').",
              "Drop brands ('Philadelphia' -> 'formaggio spalmabile', 'Nutella' -> 'crema di nocciole' only if generic is clearly better; keep well-known product types like 'mozzarella'), preparation words (grattugiato, tritato, fresh, chopped) and quantities.",
              "Keep meaningful varieties that change what you buy ('mozzarella di bufala', 'passata di pomodoro', 'tonno in scatola').",
              "If the input is already a plain Italian name, return it unchanged in lowercase. Never invent.",
              'Output strict JSON: {"map": {"<input exactly as given>": "<italian name>"}}',
            ].join(" "),
          },
          { role: "user", content: JSON.stringify({ names }) },
        ],
      }),
      signal: controller.signal,
    });
    if (!response.ok) return NextResponse.json({ map: {}, reason: "provider_error" });
    const result = await response.json();
    const content = result?.choices?.[0]?.message?.content || "";
    let parsed = null;
    try {
      parsed = JSON.parse(content);
    } catch {
      const match = content.match(/\{[\s\S]*\}/);
      try {
        parsed = match ? JSON.parse(match[0]) : null;
      } catch {
        parsed = null;
      }
    }
    const map = {};
    const allowed = new Set(names);
    Object.entries(parsed?.map || {}).forEach(([input, output]) => {
      const key = clean(input);
      const value = clean(output).toLowerCase();
      if (allowed.has(key) && value) map[key] = value;
    });
    return NextResponse.json({ map });
  } catch (error) {
    return NextResponse.json({ map: {}, reason: error?.name === "AbortError" ? "timeout" : "error" });
  } finally {
    clearTimeout(timeout);
  }
}
