"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Sparkles } from "lucide-react";
import { getDishImageUrl } from "../app/lib/dishImage";
import { hasDishMedia } from "../app/lib/dishContent";
import { normalizeIngredientItems } from "../app/lib/ingredients";
import { trackEvent } from "../app/lib/analytics";
import DishRatingBadge from "./DishRatingBadge";
import { SectionHeader } from "./claude/kit";

// Ricette: the Explore search also understands plain requests ("ho uova e zucchine",
// "qualcosa di leggero", "proteico senza carne"). On Enter it asks /api/recipes/search,
// which only picks EXISTING recipes from Dishlist. Each result says which of the
// requested ingredients are written in the recipe ("Contiene") and which are only
// guessed from the name ("Forse"). The normal name matches stay below.

const resultCache = new Map();

function ingredientNames(dish) {
  const source = Array.isArray(dish?.recipeIngredientItems) && dish.recipeIngredientItems.length ? dish.recipeIngredientItems : dish?.recipeIngredients || "";
  return normalizeIngredientItems(source).map((item) => item.name).filter(Boolean).slice(0, 14);
}

function compactDish(dish) {
  return {
    id: dish.id,
    name: dish.name || "",
    tags: Array.isArray(dish.tags) ? dish.tags.slice(0, 6) : [],
    ingredients: ingredientNames(dish),
    note: String(dish.description || "").slice(0, 90),
  };
}

export function isNaturalLanguageQuery(value = "") {
  const text = String(value || "").trim();
  return text.length >= 6 && (text.split(/\s+/).length >= 2 || text.includes(","));
}

function ResultTile({ item, tk, lang, onOpen }) {
  const { dish } = item;
  const imageUrl = hasDishMedia(dish) ? getDishImageUrl(dish, "thumb") : "";
  return (
    <button type="button" onClick={onOpen} className="no-accent-border" style={{ display: "flex", flexDirection: "column", gap: 7, padding: 0, border: 0, background: "transparent", textAlign: "left", color: tk.text, minWidth: 0 }}>
      <span className="pressable-card" style={{ position: "relative", display: "block", width: "100%", aspectRatio: "1 / 1", borderRadius: 22, overflow: "hidden", border: "1.5px solid #ffb020", background: tk.surface2 }}>
        <DishRatingBadge dish={dish} className="left-2.5 top-2.5" />
        {imageUrl ? <img src={imageUrl} alt={dish.name} loading="lazy" decoding="async" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} /> : null}
      </span>
      <span style={{ fontSize: 15, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", padding: "0 2px" }}>{dish.name}</span>
      {item.confirmed.length ? (
        <span style={{ fontSize: 12, fontWeight: 650, color: "#2bd36b", padding: "0 2px", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
          {lang === "it" ? "Contiene" : "Has"}: {item.confirmed.join(", ")}
        </span>
      ) : null}
      {item.inferred.length ? (
        <span style={{ fontSize: 12, color: tk.text3, padding: "0 2px", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
          {lang === "it" ? "Forse" : "Maybe"}: {item.inferred.join(", ")}
        </span>
      ) : null}
      {!item.confirmed.length && !item.inferred.length && item.why ? (
        <span style={{ fontSize: 12, color: tk.text3, padding: "0 2px", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{item.why}</span>
      ) : null}
    </button>
  );
}

export default function RecipeAiSearch({ query, submittedQuery, dishes = [], tk, language = "it", onDishOpen, onSubmitHint }) {
  const lang = language === "en" ? "en" : "it";
  const [state, setState] = useState({ query: "", status: "idle", results: [] });
  const requestRef = useRef(0);
  const byId = useMemo(() => new Map(dishes.map((dish) => [dish.id, dish])), [dishes]);

  useEffect(() => {
    const text = String(submittedQuery || "").trim();
    if (!text) {
      setState({ query: "", status: "idle", results: [] });
      return;
    }
    const cacheKey = `${lang}:${text.toLowerCase()}`;
    if (resultCache.has(cacheKey)) {
      setState({ query: text, status: "done", results: resultCache.get(cacheKey) });
      return;
    }
    const requestId = ++requestRef.current;
    setState({ query: text, status: "loading", results: [] });
    trackEvent("recipe_ai_search", { length: text.length });
    fetch("/api/recipes/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: text, language: lang, dishes: dishes.map(compactDish) }),
    })
      .then((response) => (response.ok ? response.json() : { results: [] }))
      .then((data) => {
        if (requestId !== requestRef.current) return;
        const results = Array.isArray(data?.results) ? data.results : [];
        resultCache.set(cacheKey, results);
        setState({ query: text, status: "done", results });
      })
      .catch(() => {
        if (requestId === requestRef.current) setState({ query: text, status: "error", results: [] });
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [submittedQuery, lang]);

  const items = state.results.map((result) => ({ ...result, dish: byId.get(result.id) })).filter((item) => item.dish);
  const stale = state.query && String(query || "").trim() !== state.query;

  // Not submitted yet (or edited since): one quiet line explaining Enter.
  if (!state.query || stale) {
    if (!isNaturalLanguageQuery(query)) return null;
    return (
      <button
        type="button"
        onClick={onSubmitHint}
        className="no-accent-border"
        style={{ width: "100%", display: "flex", alignItems: "center", gap: 10, margin: "0 0 18px", padding: "12px 14px", borderRadius: 16, border: "1px solid rgba(255,176,32,0.35)", background: "rgba(255,176,32,0.08)", color: tk.text, textAlign: "left" }}
      >
        <Sparkles size={17} color="#ffc85a" style={{ flex: "none" }} />
        <span style={{ fontSize: 13.5, fontWeight: 650, lineHeight: 1.3 }}>
          {lang === "it" ? "Trova ricette per questa richiesta" : "Find recipes for this request"}
          <span style={{ display: "block", fontSize: 12, fontWeight: 500, color: tk.text3 }}>
            {lang === "it" ? "Ingredienti, voglie o esigenze · premi invio" : "Ingredients, cravings or needs · press enter"}
          </span>
        </span>
      </button>
    );
  }

  return (
    <section style={{ marginBottom: 26 }}>
      <SectionHeader tk={tk} title={lang === "it" ? "Per la tua richiesta" : "For your request"} icon={<Sparkles size={18} color="#ffc85a" />} />
      {state.status === "loading" ? (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 14 }}>
          {[0, 1, 2, 3].map((index) => (
            <span key={index} className="animate-pulse" style={{ display: "block", aspectRatio: "1 / 1", borderRadius: 22, background: tk.surface2 }} />
          ))}
        </div>
      ) : items.length ? (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 14 }}>
          {items.map((item, index) => (
            <ResultTile
              key={item.dish.id}
              item={item}
              tk={tk}
              lang={lang}
              onOpen={() => {
                trackEvent("recipe_ai_result_opened", { position: index + 1 });
                onDishOpen?.(items.map((entry) => entry.dish), index, "ai-search");
              }}
            />
          ))}
        </div>
      ) : (
        <div style={{ padding: "14px 2px", fontSize: 14, color: tk.text3 }}>
          {state.status === "error"
            ? lang === "it" ? "Ricerca non disponibile ora. Sotto i risultati per nome." : "Search unavailable right now. Name matches below."
            : lang === "it" ? "Nessuna ricetta adatta su Dishlist per ora." : "No matching recipe on Dishlist yet."}
        </div>
      )}
    </section>
  );
}
