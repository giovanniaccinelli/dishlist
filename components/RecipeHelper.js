"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUp, Check, ChefHat, MessageCircle, Plus, RotateCcw, Refrigerator, Sparkles, X } from "lucide-react";
import { getDishImageUrl } from "../app/lib/dishImage";
import { hasDishMedia } from "../app/lib/dishContent";
import { getDishIngredientItems } from "../app/lib/ingredients";
import { trackEvent } from "../app/lib/analytics";
import { CircleButton } from "./claude/kit";

// Explore > Ricette: "Cosa cucino?" card with two separate tools.
//  - "Cosa ho in frigo": type the ingredients you have, get the recipes that use them.
//    No AI: deterministic matching over the ingredient lists authors wrote.
//  - "Chiedi a Dishlist": a short chat (/api/recipes/chat) that only recommends existing
//    recipes; the cards are drawn from the app's own data.
// Both keep their state for the session (closing the sheet doesn't lose it).

const AMBER = "#ffb020";
const AMBER_SOFT = "#ffc85a";
const GREEN = "#2bd36b";
const FRIDGE_KEY = "dishlist:fridge";
const CHAT_KEY = "dishlist:recipe-chat";

/* ------------------------------------------------------------------ matching */

// Words that never name an ingredient: units, quantities, connectors, descriptors.
const STOPWORDS = new Set(
  (
    "di d del dello della dei degli delle e ed con per a al allo alla ai agli alle da dal in il lo la le gli i un uno una o oppure q b qb " +
    "g gr kg mg ml cl dl l lt cucchiaio cucchiai cucchiaino cucchiaini tazza tazze bicchiere bicchieri spicchio spicchi pizzico pizzichi " +
    "fetta fette foglia foglie mazzetto rametto rametti pezzo pezzi scatola scatolette barattolo confezione vasetto filo q.b " +
    "meglio tipo circa fresco fresca freschi fresche grattugiato grattugiata grattugiati tritato tritata tritati a cubetti cubetti " +
    "bollite bolliti bollito piccolo piccola piccoli grande grandi medio media evo extravergine friggere frittura qualche poco po " +
    "the of and or a an to for with tbsp tsp cup cups oz lb lbs pinch clove cloves slice slices fresh chopped grated large small"
  ).split(/\s+/)
);

// Same ingredient, different words. Values are the canonical stem.
const SYNONYMS = {
  egg: "uov", eggs: "uov", uovo: "uov", uova: "uov",
  zucchini: "zucchin", courgette: "zucchin", courgettes: "zucchin",
  tomato: "pomodor", tomatoes: "pomodor", passata: "pomodor", pelati: "pomodor", pomodorini: "pomodor", pachino: "pomodor",
  parmesan: "parmigian", grana: "parmigian", parmigiano: "parmigian",
  pasta: "pasta", spaghetti: "pasta", rigatoni: "pasta", penne: "pasta", maccheroni: "pasta", fusilli: "pasta", linguine: "pasta", tagliatelle: "pasta",
  paccheri: "pasta", mezze: "pasta", farfalle: "pasta", orecchiette: "pasta", bucatini: "pasta", tonnarelli: "pasta", trofie: "pasta",
  onion: "cipoll", onions: "cipoll", garlic: "agli", chicken: "poll", rice: "ris", potato: "patat", potatoes: "patat",
  milk: "latt", butter: "burr", flour: "farin", cream: "pann", tuna: "tonn", beans: "fagiol", salmon: "salmon",
  spinach: "spinac", lemon: "limon", lemons: "limon", mushroom: "fungh", mushrooms: "fungh", funghi: "fungh", fungo: "fungh",
  eggplant: "melanzan", aubergine: "melanzan", basil: "basilic", parsley: "prezzemol", shrimp: "gamber", prawns: "gamber",
  bacon: "pancett", pancetta: "pancett", cheese: "formagg", carrot: "carot", carrots: "carot", peas: "pisell",
  salt: "sal", pepper: "pep", oil: "oli", water: "acqu", sugar: "zuccher", vinegar: "acet",
};

// Assumed to be at home unless the user taps them off.
const STAPLES = [
  { stem: "sal", it: "sale", en: "salt" },
  { stem: "pep", it: "pepe", en: "pepper" },
  { stem: "oli", it: "olio", en: "oil" },
  { stem: "acqu", it: "acqua", en: "water" },
  { stem: "zuccher", it: "zucchero", en: "sugar" },
  { stem: "acet", it: "aceto", en: "vinegar" },
];

const ALL_STAPLES = new Set(STAPLES.map((staple) => staple.stem));

function fold(value = "") {
  return String(value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[’']/g, " ");
}

function stem(word) {
  if (SYNONYMS[word]) return SYNONYMS[word];
  let w = word;
  if (w.length > 4 && w.endsWith("oes")) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) w = w.slice(0, -1);
  if (SYNONYMS[w]) return SYNONYMS[w];
  if (w.length >= 4 && /[aeio]$/.test(w)) w = w.slice(0, -1);
  return w;
}

// "320 g pasta (meglio rigatoni)" -> ["pasta"]; "1 spicchio d'aglio" -> ["agli"].
export function ingredientTokens(text = "") {
  return fold(text)
    .replace(/\([^)]*\)/g, " ")
    .replace(/[•*\-–—+/]/g, " ")
    .replace(/\d+([.,]\d+)?/g, " ")
    .split(/[^a-z]+/)
    .filter((word) => word.length > 1 && !STOPWORDS.has(word))
    .map(stem)
    .filter(Boolean);
}

// The display name of a recipe line: quantities, units and notes removed.
function displayName(text = "") {
  const cleaned = String(text || "")
    .replace(/\([^)]*\)/g, " ")
    .replace(/^[\s•*\-–]+/, "")
    .replace(/^[\d.,/–\-\s]+(g|gr|kg|ml|cl|l|cucchia\w*|spicchi?o?|fett[ae]|tazz[ae])?\s+(di\s+|d['’]\s*)?/i, "")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned ? cleaned.charAt(0).toUpperCase() + cleaned.slice(1) : "";
}

function recipeLines(dish) {
  let items = getDishIngredientItems(dish).map((item) => item.name).filter(Boolean);
  // "Pasta gamberi calamari prezzemolo": one line that is really a list of words.
  if (items.length === 1 && !/\d/.test(items[0]) && items[0].trim().split(/\s+/).length >= 3 && !/\b(di|d'|con|e)\b/i.test(items[0])) {
    items = items[0].trim().split(/\s+/);
  }
  // "Olio per friggere + olio evo", "Parmigiano + 20 g pecorino": two ingredients on one line.
  items = items.flatMap((item) => item.split(/\s\+\s/));
  return items
    .map((raw) => ({ raw, name: displayName(raw), tokens: ingredientTokens(raw) }))
    .filter((line) => line.tokens.length && line.name);
}

function isStapleLine(line, staples) {
  return line.tokens.length <= 3 && staples.has(line.tokens[0]);
}

export function matchRecipes(dishes = [], wanted = [], activeStaples = new Set()) {
  const wants = wanted
    .map((label) => ({ label, tokens: ingredientTokens(label) }))
    .filter((want) => want.tokens.length);
  if (!wants.length) return { matches: [], byName: [] };
  const covers = (line, want) => want.tokens.every((token) => line.tokens.includes(token));
  const matches = [];
  const byName = [];
  dishes.forEach((dish) => {
    const lines = recipeLines(dish);
    if (!lines.length) {
      const nameTokens = ingredientTokens(`${dish.name || ""} ${(dish.tags || []).join(" ")}`);
      const hits = wants.filter((want) => want.tokens.every((token) => nameTokens.includes(token)));
      if (hits.length) byName.push({ dish, have: hits.map((want) => want.label), score: hits.length });
      return;
    }
    const have = wants.filter((want) => lines.some((line) => covers(line, want)));
    if (!have.length) return;
    const missing = lines.filter((line) => !isStapleLine(line, activeStaples) && !wants.some((want) => covers(line, want)));
    matches.push({
      dish,
      have: have.map((want) => want.label),
      missing: missing.map((line) => line.name),
      share: have.length / wants.length,
    });
  });
  const saves = (dish) => Number(dish?.saves || 0);
  matches.sort((a, b) => a.missing.length - b.missing.length || b.share - a.share || saves(b.dish) - saves(a.dish));
  byName.sort((a, b) => b.score - a.score || saves(b.dish) - saves(a.dish));
  return { matches, byName };
}

// Ingredient names authors actually used, most common first (for autocomplete).
function ingredientVocabulary(dishes = []) {
  const counts = new Map();
  dishes.forEach((dish) => {
    recipeLines(dish).forEach((line) => {
      if (isStapleLine(line, ALL_STAPLES)) return;
      const key = line.tokens.join(" ");
      const name = line.name.length <= 28 ? line.name : line.name.split(/\s+/).slice(0, 3).join(" ");
      const entry = counts.get(key) || { name, count: 0 };
      entry.count += 1;
      counts.set(key, entry);
    });
  });
  return Array.from(counts.values()).sort((a, b) => b.count - a.count).map((entry) => entry.name);
}

/* ------------------------------------------------------------------ storage */

function readSession(key, fallback) {
  try {
    const raw = window.sessionStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeSession(key, value) {
  try {
    window.sessionStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

/* ------------------------------------------------------------------ shared UI */

// Follows the visible viewport so the iOS keyboard never covers the bottom field.
function useVisualViewport(active) {
  const [box, setBox] = useState(null);
  useEffect(() => {
    if (!active || typeof window === "undefined" || !window.visualViewport) return undefined;
    const viewport = window.visualViewport;
    const update = () => setBox({ height: viewport.height, top: viewport.offsetTop });
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
    };
  }, [active]);
  return box;
}

function Sheet({ open, tk, title, subtitle, icon, onClose, headerAction, children, footer, bodyRef }) {
  const box = useVisualViewport(open);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [open, onClose]);
  if (!open) return null;
  // A floating panel with room around it: below the top nav / notch, above the home indicator,
  // and it shrinks with the keyboard (visualViewport).
  const top = `calc(${box ? box.top : 0}px + var(--app-top-nav-offset, 44px) + 4px)`;
  const bottom = box ? `${Math.max(0, window.innerHeight - box.top - box.height)}px` : "0px";
  return (
    <>
      <div onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 99, background: "rgba(0,0,0,0.6)" }} />
      <div
        style={{
          position: "fixed", left: 10, right: 10, top, bottom: `calc(${bottom} + env(safe-area-inset-bottom, 0px) + 12px)`, zIndex: 100,
          maxWidth: 520, margin: "0 auto", borderRadius: 28, overflow: "hidden", border: `1px solid ${tk.hairlineStrong}`,
          background: tk.bg || "#0a0a0b", boxShadow: "0 24px 60px rgba(0,0,0,0.6)", display: "flex", flexDirection: "column", color: tk.text,
        }}
      >
        <div style={{ flex: "none", padding: "18px 16px 16px 18px", background: "linear-gradient(180deg, rgba(255,176,32,0.16) 0%, rgba(255,176,32,0.04) 75%, transparent 100%)", borderBottom: `1px solid ${tk.hairline}` }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span style={{ width: 42, height: 42, borderRadius: 14, display: "grid", placeItems: "center", background: AMBER, color: "#1a1206", flex: "none", boxShadow: "0 6px 18px rgba(255,176,32,0.3)" }}>{icon}</span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 21, fontWeight: 800, letterSpacing: "-0.03em", lineHeight: 1.15 }}>{title}</div>
              {subtitle ? <div style={{ marginTop: 3, fontSize: 13, color: tk.text3, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{subtitle}</div> : null}
            </div>
            {headerAction}
            <CircleButton tk={tk} label="Close" onClick={onClose}>
              <X size={18} />
            </CircleButton>
          </div>
        </div>
        <div ref={bodyRef} style={{ flex: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", WebkitOverflowScrolling: "touch", padding: "16px 16px 24px" }}>{children}</div>
        {footer}
      </div>
    </>
  );
}

function Photo({ dish, tk, ratio = "1 / 1", radius = 16 }) {
  const imageUrl = hasDishMedia(dish) ? getDishImageUrl(dish, "thumb") : "";
  return (
    <span style={{ position: "relative", display: "block", width: "100%", aspectRatio: ratio, borderRadius: radius, overflow: "hidden", background: tk.surface2, border: `1px solid ${tk.hairlineStrong}` }}>
      {imageUrl ? (
        <img src={imageUrl} alt="" loading="lazy" decoding="async" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
      ) : (
        <span style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", color: AMBER_SOFT, background: "radial-gradient(circle at 50% 40%, rgba(255,176,32,0.18), transparent 70%)" }}>
          <ChefHat size={26} />
        </span>
      )}
    </span>
  );
}

function SuggestionChip({ tk, children, onClick }) {
  return (
    <button type="button" onClick={onClick} className="no-accent-border" style={{ height: 34, padding: "0 13px", borderRadius: 999, border: `1px solid ${tk.hairlineStrong}`, background: tk.surface, color: tk.text, fontSize: 14, fontWeight: 650, display: "inline-flex", alignItems: "center", gap: 5 }}>
      <Plus size={13} strokeWidth={2.6} color={AMBER_SOFT} />
      {children}
    </button>
  );
}

function SectionLabel({ tk, children }) {
  return <div style={{ margin: "22px 2px 10px", fontSize: 12, fontWeight: 800, letterSpacing: "0.08em", textTransform: "uppercase", color: tk.text3 }}>{children}</div>;
}

/* ------------------------------------------------------------------ entry card */

export function CosaCucinoCard({ tk, language = "it", onFridge, onChat }) {
  const it = language !== "en";
  const button = (label, sub, icon, onClick) => (
    <button
      type="button"
      onClick={onClick}
      className="no-accent-border"
      style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 8, padding: "13px 13px 14px", borderRadius: 18, border: "1px solid rgba(255,176,32,0.4)", background: "rgba(10,10,11,0.45)", color: "#f5f5f7", textAlign: "left" }}
    >
      <span style={{ width: 34, height: 34, borderRadius: 11, display: "grid", placeItems: "center", background: AMBER, color: "#1a1206" }}>{icon}</span>
      <span style={{ fontSize: 15.5, fontWeight: 800, lineHeight: 1.15 }}>{label}</span>
      <span style={{ fontSize: 12.5, color: "rgba(245,245,247,0.62)", lineHeight: 1.25 }}>{sub}</span>
    </button>
  );
  return (
    <section style={{ marginBottom: 26, padding: 14, borderRadius: 24, background: "linear-gradient(150deg, #3a2a0c 0%, #1a1309 100%)", border: "1px solid rgba(255,176,32,0.35)" }}>
      <div style={{ fontSize: 21, fontWeight: 800, letterSpacing: "-0.02em", color: "#f5f5f7", margin: "2px 2px 12px" }}>{it ? "Cosa ti va di mangiare?" : "What are you craving?"}</div>
      <div style={{ display: "flex", gap: 10 }}>
        {button(it ? "Cosa ho in frigo" : "What's in my fridge", it ? "Metti gli ingredienti, trova le ricette" : "Add ingredients, find recipes", <Refrigerator size={18} strokeWidth={2.4} />, onFridge)}
        {button(it ? "Chiedi a Dishlist" : "Ask Dishlist", it ? "Dimmi cosa ti va, ti consiglio io" : "Say what you feel like", <MessageCircle size={18} strokeWidth={2.4} />, onChat)}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ fridge */

export function FridgeSheet({ open, onClose, dishes = [], tk, language = "it", onDishOpen }) {
  const it = language !== "en";
  const [items, setItems] = useState([]);
  const [offStaples, setOffStaples] = useState([]);
  const [draft, setDraft] = useState("");

  useEffect(() => {
    const saved = readSession(FRIDGE_KEY, null);
    if (saved) {
      setItems(Array.isArray(saved.items) ? saved.items : []);
      setOffStaples(Array.isArray(saved.offStaples) ? saved.offStaples : []);
    }
  }, []);
  useEffect(() => {
    writeSession(FRIDGE_KEY, { items, offStaples });
  }, [items, offStaples]);

  const vocabulary = useMemo(() => (open ? ingredientVocabulary(dishes) : []), [open, dishes]);
  const activeStaples = useMemo(() => new Set(STAPLES.filter((s) => !offStaples.includes(s.stem)).map((s) => s.stem)), [offStaples]);
  const { matches, byName } = useMemo(() => matchRecipes(dishes, items, activeStaples), [dishes, items, activeStaples]);
  const takenKeys = useMemo(() => new Set(items.map((item) => ingredientTokens(item).join(" "))), [items]);

  const typed = useMemo(() => {
    const q = fold(draft).trim();
    if (!q) return [];
    return vocabulary.filter((name) => fold(name).split(/\s+/).some((word) => word.startsWith(q)) && !takenKeys.has(ingredientTokens(name).join(" "))).slice(0, 6);
  }, [draft, vocabulary, takenKeys]);

  // With nothing typed: the ingredients most recipes use. Once you have some: the ones that
  // would complete the most recipes you're closest to.
  const suggested = useMemo(() => {
    if (!items.length) return vocabulary.filter((name) => !takenKeys.has(ingredientTokens(name).join(" "))).slice(0, 14);
    const counts = new Map();
    matches.slice(0, 12).forEach((entry) => {
      entry.missing.slice(0, 4).forEach((name) => {
        const short = name.length <= 24 ? name : name.split(/\s+/).slice(0, 3).join(" ");
        const key = ingredientTokens(short).join(" ");
        if (!key || takenKeys.has(key)) return;
        const current = counts.get(key) || { name: short, count: 0 };
        current.count += 1 / (entry.missing.length || 1);
        counts.set(key, current);
      });
    });
    return Array.from(counts.values()).sort((a, b) => b.count - a.count).slice(0, 8).map((entry) => entry.name);
  }, [items.length, vocabulary, matches, takenKeys]);

  const addItems = (text) => {
    const parts = String(text || "").split(/,|\n| e (?=\S)/).map((part) => part.trim()).filter(Boolean);
    if (!parts.length) return;
    setItems((prev) => {
      const next = [...prev];
      parts.forEach((part) => {
        const key = ingredientTokens(part).join(" ");
        if (key && !next.some((item) => ingredientTokens(item).join(" ") === key)) next.push(part.charAt(0).toUpperCase() + part.slice(1));
      });
      return next;
    });
    setDraft("");
    trackEvent("explore_fridge_add", { count: parts.length });
  };

  const openMatch = (list, index) => onDishOpen?.(list.map((entry) => entry.dish), index, "fridge");
  const ready = matches.filter((entry) => entry.missing.length === 0).length;

  return (
    <Sheet
      open={open}
      tk={tk}
      title={it ? "Cosa ho in frigo" : "What's in my fridge"}
      subtitle={items.length ? (it ? `${matches.length} ricette · ${ready} pronte con quello che hai` : `${matches.length} recipes · ${ready} ready with what you have`) : it ? "Dimmi cosa hai, trovo cosa cucinare" : "Tell me what you have, I'll find what to cook"}
      icon={<Refrigerator size={20} strokeWidth={2.4} />}
      onClose={onClose}
      headerAction={
        items.length ? (
          <button type="button" onClick={() => setItems([])} className="no-accent-border" style={{ border: 0, background: "transparent", color: tk.text3, fontSize: 14, fontWeight: 700, padding: "0 4px" }}>
            {it ? "Svuota" : "Clear"}
          </button>
        ) : null
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          addItems(draft);
        }}
        style={{ display: "flex", alignItems: "center", gap: 8, minHeight: 52, padding: "6px 6px 6px 16px", borderRadius: 18, background: tk.surface, border: `1px solid ${tk.hairlineStrong}`, flexWrap: "wrap" }}
      >
        {items.map((item) => (
          <span key={item} style={{ display: "inline-flex", alignItems: "center", gap: 4, height: 32, padding: "0 4px 0 11px", borderRadius: 999, background: "rgba(255,176,32,0.16)", border: "1px solid rgba(255,176,32,0.45)", color: AMBER_SOFT, fontSize: 14, fontWeight: 700 }}>
            {item}
            <button type="button" onClick={() => setItems((prev) => prev.filter((value) => value !== item))} aria-label="Remove" className="no-accent-border" style={{ width: 22, height: 22, borderRadius: 999, border: 0, background: "rgba(255,255,255,0.1)", color: "inherit", display: "grid", placeItems: "center", padding: 0 }}>
              <X size={12} />
            </button>
          </span>
        ))}
        <input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder={items.length ? (it ? "Aggiungi altro…" : "Add more…") : it ? "Es. zucchine, uova, pasta" : "E.g. zucchini, eggs, pasta"}
          enterKeyHint="done"
          autoCapitalize="none"
          autoComplete="off"
          className="cv-plain-field profile-search-input"
          style={{ flex: 1, minWidth: 120, height: 38, border: 0, padding: 0, background: "transparent", color: tk.text, WebkitTextFillColor: tk.text, fontSize: 16, outline: "none" }}
        />
        <button type="submit" aria-label={it ? "Aggiungi" : "Add"} className="no-accent-border" style={{ width: 38, height: 38, flex: "none", borderRadius: 12, border: 0, background: draft.trim() ? AMBER : tk.surface2, color: draft.trim() ? "#1a1206" : tk.text3, display: "grid", placeItems: "center" }}>
          <Plus size={19} strokeWidth={2.6} />
        </button>
      </form>

      {typed.length ? (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 10 }}>
          {typed.map((name) => (
            <SuggestionChip key={name} tk={tk} onClick={() => addItems(name)}>{name}</SuggestionChip>
          ))}
        </div>
      ) : suggested.length ? (
        <>
          <SectionLabel tk={tk}>{items.length ? (it ? "Con questi ne sblocchi di più" : "Add these to unlock more") : it ? "I più usati nelle ricette" : "Most used in recipes"}</SectionLabel>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {suggested.map((name) => (
              <SuggestionChip key={name} tk={tk} onClick={() => addItems(name)}>{name}</SuggestionChip>
            ))}
          </div>
        </>
      ) : null}

      <div style={{ marginTop: 14, fontSize: 12.5, color: tk.text3, display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
        <span>{it ? "In dispensa (tocca per togliere):" : "In the pantry (tap to remove):"}</span>
        {STAPLES.map((staple) => {
          const off = offStaples.includes(staple.stem);
          return (
            <button key={staple.stem} type="button" onClick={() => setOffStaples((prev) => (off ? prev.filter((value) => value !== staple.stem) : [...prev, staple.stem]))} className="no-accent-border" style={{ height: 26, padding: "0 10px", borderRadius: 999, border: `1px solid ${off ? tk.hairline : tk.hairlineStrong}`, background: "transparent", color: off ? tk.text3 : tk.text2, fontSize: 12.5, fontWeight: 650, textDecoration: off ? "line-through" : "none" }}>
              {it ? staple.it : staple.en}
            </button>
          );
        })}
      </div>

      {items.length ? (
        <>
          <SectionLabel tk={tk}>{matches.length ? (it ? "Ricette con i tuoi ingredienti" : "Recipes with your ingredients") : it ? "Nessuna ricetta con questi ingredienti" : "No recipes with these ingredients"}</SectionLabel>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {matches.map((entry, index) => {
              const complete = entry.missing.length === 0;
              return (
                <button key={entry.dish.id} type="button" onClick={() => openMatch(matches, index)} className="no-accent-border" style={{ display: "flex", gap: 12, alignItems: "stretch", padding: 10, borderRadius: 20, border: `1px solid ${complete ? "rgba(43,211,107,0.45)" : tk.hairline}`, background: tk.surface, color: tk.text, textAlign: "left" }}>
                  <span style={{ width: 84, flex: "none" }}>
                    <Photo dish={entry.dish} tk={tk} radius={14} />
                  </span>
                  <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", justifyContent: "center", gap: 5 }}>
                    <span style={{ fontSize: 16, fontWeight: 750, letterSpacing: "-0.01em", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{entry.dish.name}</span>
                    {complete ? (
                      <span style={{ alignSelf: "flex-start", display: "inline-flex", alignItems: "center", gap: 4, height: 22, padding: "0 8px", borderRadius: 999, background: "rgba(43,211,107,0.16)", color: GREEN, fontSize: 12, fontWeight: 800 }}>
                        <Check size={12} strokeWidth={3} /> {it ? "Hai tutto" : "You have it all"}
                      </span>
                    ) : (
                      <span style={{ fontSize: 12.5, color: tk.text2, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
                        <b style={{ color: entry.missing.length === 1 ? AMBER_SOFT : tk.text }}>{it ? (entry.missing.length === 1 ? "Ti manca solo" : `Ti mancano ${entry.missing.length}`) : entry.missing.length === 1 ? "Only missing" : `Missing ${entry.missing.length}`}:</b> {entry.missing.join(", ")}
                      </span>
                    )}
                    <span style={{ fontSize: 12, fontWeight: 700, color: GREEN, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{it ? "Usa" : "Uses"}: {entry.have.join(", ")}</span>
                  </span>
                </button>
              );
            })}
          </div>
          {byName.length ? (
            <>
              <SectionLabel tk={tk}>{it ? "Nel nome" : "In the name"}</SectionLabel>
              <div style={{ margin: "-4px 2px 10px", fontSize: 12.5, color: tk.text3 }}>
                {it ? "Senza lista ingredienti: compaiono perché il nome contiene quello che hai." : "No ingredient list: they show because the name mentions what you have."}
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 10 }}>
                {byName.map((entry, index) => (
                  <button key={entry.dish.id} type="button" onClick={() => openMatch(byName, index)} className="no-accent-border" style={{ display: "flex", flexDirection: "column", gap: 6, padding: 0, border: 0, background: "transparent", color: tk.text, textAlign: "left", minWidth: 0 }}>
                    <Photo dish={entry.dish} tk={tk} radius={14} />
                    <span style={{ fontSize: 13, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{entry.dish.name}</span>
                  </button>
                ))}
              </div>
            </>
          ) : null}
        </>
      ) : null}
    </Sheet>
  );
}

/* ------------------------------------------------------------------ chat */

function chatCatalogue(dishes = []) {
  return dishes.map((dish) => ({
    id: dish.id,
    name: dish.name || "",
    tags: Array.isArray(dish.tags) ? dish.tags.slice(0, 6) : [],
    ingredients: getDishIngredientItems(dish).map((item) => item.name).slice(0, 20),
    method: String(dish.recipeMethod || "").slice(0, 1500),
    description: String(dish.description || "").slice(0, 160),
  }));
}

export function RecipeChatSheet({ open, onClose, dishes = [], tk, language = "it", onDishOpen }) {
  const it = language !== "en";
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState(false);
  const bodyRef = useRef(null);
  const byId = useMemo(() => new Map(dishes.map((dish) => [dish.id, dish])), [dishes]);
  const catalogue = useMemo(() => (open ? chatCatalogue(dishes) : []), [open, dishes]);

  useEffect(() => {
    setMessages(readSession(CHAT_KEY, []));
  }, []);
  useEffect(() => {
    writeSession(CHAT_KEY, messages);
  }, [messages]);
  const scrollToEnd = () => {
    window.requestAnimationFrame(() => {
      const node = bodyRef.current;
      if (node) node.scrollTop = node.scrollHeight;
    });
  };
  useEffect(scrollToEnd, [messages, pending, open]);

  const starters = it
    ? ["Qualcosa di leggero per stasera", "Voglio sgarrare", "Ho poco tempo, cosa faccio?", "Un primo per 4 persone", "Proteico senza carne", "Cosa faccio con le uova?"]
    : ["Something light for tonight", "I want a cheat meal", "Short on time, what can I make?", "A pasta dish for 4", "High protein, no meat", "What can I make with eggs?"];

  const send = async (text) => {
    const question = String(text || "").trim();
    if (!question || pending) return;
    const history = [...messages, { role: "user", text: question }];
    setMessages(history);
    setDraft("");
    setPending(true);
    trackEvent("explore_recipe_chat_send", { turns: history.length });
    try {
      const response = await fetch("/api/recipes/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ language: it ? "it" : "en", messages: history.slice(-8).map(({ role, text: body, ids }) => ({ role, text: body, ids })), dishes: catalogue }),
      });
      const data = await response.json().catch(() => ({}));
      const picks = (Array.isArray(data?.picks) ? data.picks : (data?.ids || []).map((id) => ({ id, why: "" }))).filter((pick) => byId.has(pick.id));
      const reply = String(data?.text || "").trim();
      setMessages((prev) => [
        ...prev,
        reply || picks.length
          ? { role: "assistant", text: reply, ids: picks.map((pick) => pick.id), picks }
          : { role: "assistant", text: it ? "Non ci sono riuscito, riprova tra poco." : "That didn't work, try again in a moment.", ids: [], error: true },
      ]);
    } catch {
      setMessages((prev) => [...prev, { role: "assistant", text: it ? "Connessione persa, riprova." : "Connection lost, try again.", ids: [], error: true }]);
    } finally {
      setPending(false);
    }
  };

  const canSend = draft.trim() && !pending;
  const footer = (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        send(draft);
      }}
      style={{ flex: "none", display: "flex", gap: 8, alignItems: "center", padding: "12px 12px 14px", borderTop: `1px solid ${tk.hairline}`, background: tk.bg || "#0a0a0b" }}
    >
      <input
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onFocus={() => window.setTimeout(scrollToEnd, 250)}
        placeholder={it ? "Scrivi a Dishlist…" : "Message Dishlist…"}
        enterKeyHint="send"
        autoComplete="off"
        className="cv-plain-field profile-search-input"
        style={{ flex: 1, minWidth: 0, height: 46, borderRadius: 999, padding: "0 18px", background: tk.surface, border: `1px solid ${tk.hairlineStrong}`, color: tk.text, WebkitTextFillColor: tk.text, caretColor: AMBER, fontSize: 16, outline: "none" }}
      />
      <button type="submit" aria-label={it ? "Invia" : "Send"} disabled={!canSend} className="no-accent-border" style={{ width: 46, height: 46, flex: "none", borderRadius: 999, border: 0, background: canSend ? AMBER : tk.surface2, color: canSend ? "#1a1206" : tk.text3, display: "grid", placeItems: "center" }}>
        <ArrowUp size={20} strokeWidth={2.6} />
      </button>
    </form>
  );

  return (
    <Sheet
      open={open}
      tk={tk}
      bodyRef={bodyRef}
      title={it ? "Chiedi a Dishlist" : "Ask Dishlist"}
      subtitle={it ? "Consigli dalle ricette della community" : "Ideas from the community's recipes"}
      icon={<Sparkles size={20} strokeWidth={2.4} />}
      onClose={onClose}
      headerAction={
        messages.length ? (
          <button type="button" onClick={() => setMessages([])} aria-label={it ? "Nuova chat" : "New chat"} className="no-accent-border" style={{ border: 0, background: "transparent", color: tk.text3, padding: "0 4px", display: "grid", placeItems: "center" }}>
            <RotateCcw size={18} />
          </button>
        ) : null
      }
      footer={footer}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        {!messages.length ? (
          <div>
            <div style={{ padding: "14px 16px", borderRadius: "20px 20px 20px 6px", background: tk.surface, border: `1px solid ${tk.hairline}`, fontSize: 15, lineHeight: 1.45, color: tk.text }}>
              {it
                ? "Ciao! Dimmi cosa ti va, cosa hai in casa, per quanti cucini o cosa vuoi evitare: ti propongo ricette che la gente ha davvero cucinato e pubblicato qui."
                : "Hi! Tell me what you feel like, what you have, who you're cooking for or what to avoid: I'll suggest recipes people actually cooked and posted here."}
            </div>
            <SectionLabel tk={tk}>{it ? "Prova con" : "Try"}</SectionLabel>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {starters.map((starter) => (
                <button key={starter} type="button" onClick={() => send(starter)} className="no-accent-border" style={{ minHeight: 36, padding: "7px 14px", borderRadius: 999, border: "1px solid rgba(255,176,32,0.4)", background: "rgba(255,176,32,0.1)", color: AMBER_SOFT, fontSize: 14, fontWeight: 700, textAlign: "left" }}>
                  {starter}
                </button>
              ))}
            </div>
          </div>
        ) : null}
        {messages.map((message, index) => {
          if (message.role === "user") {
            return (
              <div key={index} style={{ alignSelf: "flex-end", maxWidth: "82%", padding: "10px 14px", borderRadius: "20px 20px 6px 20px", background: AMBER, color: "#1a1206", fontSize: 15, fontWeight: 600, lineHeight: 1.35 }}>
                {message.text}
              </div>
            );
          }
          const picks = (message.picks || (message.ids || []).map((id) => ({ id, why: "" }))).map((pick) => ({ ...pick, dish: byId.get(pick.id) })).filter((pick) => pick.dish);
          const cards = picks.map((pick) => pick.dish);
          return (
            <div key={index} style={{ alignSelf: "stretch", display: "flex", flexDirection: "column", gap: 10 }}>
              {message.text ? (
                <div style={{ alignSelf: "flex-start", maxWidth: "88%", padding: "11px 15px", borderRadius: "20px 20px 20px 6px", background: tk.surface, border: `1px solid ${tk.hairline}`, color: message.error ? tk.text3 : tk.text, fontSize: 15, lineHeight: 1.45 }}>
                  {message.text}
                </div>
              ) : null}
              {picks.length ? (
                <div className="[-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" style={{ display: "flex", gap: 10, overflowX: "auto", overscrollBehaviorX: "contain", margin: "0 -16px", padding: "0 16px 2px", alignItems: "flex-start" }}>
                  {picks.map((pick, cardIndex) => (
                    <button key={pick.id} type="button" onClick={() => onDishOpen?.(cards, cardIndex, "recipe-chat")} className="no-accent-border" style={{ width: 150, flex: "none", display: "flex", flexDirection: "column", gap: 0, padding: 0, borderRadius: 18, overflow: "hidden", border: `1px solid ${tk.hairlineStrong}`, background: tk.surface, color: tk.text, textAlign: "left" }}>
                      <span style={{ display: "block", margin: -1 }}>
                        <Photo dish={pick.dish} tk={tk} ratio="4 / 5" radius={18} />
                      </span>
                      <span style={{ display: "flex", flexDirection: "column", gap: 3, padding: "9px 11px 11px" }}>
                        <span style={{ fontSize: 14, fontWeight: 750, lineHeight: 1.2, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{pick.dish.name}</span>
                        {pick.why ? <span style={{ fontSize: 12, color: tk.text3, lineHeight: 1.25, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{pick.why}</span> : null}
                      </span>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          );
        })}
        {pending ? (
          <div style={{ alignSelf: "flex-start", padding: "13px 16px", borderRadius: "20px 20px 20px 6px", background: tk.surface, border: `1px solid ${tk.hairline}`, display: "flex", gap: 5 }}>
            {[0, 1, 2].map((dot) => (
              <span key={dot} className="animate-pulse" style={{ width: 7, height: 7, borderRadius: 999, background: tk.text3, animationDelay: `${dot * 160}ms` }} />
            ))}
          </div>
        ) : null}
      </div>
    </Sheet>
  );
}
