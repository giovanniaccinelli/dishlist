"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUp, ChefHat, MessageCircle, Plus, RotateCcw, Refrigerator, X } from "lucide-react";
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

function Sheet({ open, tk, title, icon, onClose, headerAction, children, footer }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 100, background: tk.bg || "#0a0a0b", display: "flex", flexDirection: "column", color: tk.text }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "calc(env(safe-area-inset-top, 0px) + 14px) 16px 12px", borderBottom: `1px solid ${tk.hairline}` }}>
        <span style={{ width: 36, height: 36, borderRadius: 12, display: "grid", placeItems: "center", background: "rgba(255,176,32,0.14)", color: AMBER, flex: "none" }}>{icon}</span>
        <div style={{ flex: 1, minWidth: 0, fontSize: 20, fontWeight: 800, letterSpacing: "-0.02em" }}>{title}</div>
        {headerAction}
        <CircleButton tk={tk} label="Close" onClick={onClose}>
          <X size={18} />
        </CircleButton>
      </div>
      <div style={{ flex: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", WebkitOverflowScrolling: "touch", padding: "16px 16px 24px" }}>{children}</div>
      {footer}
    </div>
  );
}

function DishThumb({ dish, size = 72, radius = 16, tk }) {
  const imageUrl = hasDishMedia(dish) ? getDishImageUrl(dish, "thumb") : "";
  return (
    <span style={{ width: size, height: size, borderRadius: radius, overflow: "hidden", border: `1.5px solid ${AMBER}`, background: tk.surface2, flex: "none", display: "grid", placeItems: "center", color: AMBER_SOFT }}>
      {imageUrl ? <img src={imageUrl} alt="" loading="lazy" decoding="async" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} /> : <ChefHat size={typeof size === "number" ? Math.round(size / 3) : 28} />}
    </span>
  );
}

function Chip({ tk, children, onRemove, muted = false, onClick }) {
  return (
    <span
      onClick={onClick}
      role={onClick ? "button" : undefined}
      style={{
        display: "inline-flex", alignItems: "center", gap: 6, height: 34, padding: onRemove ? "0 6px 0 13px" : "0 13px", borderRadius: 999,
        background: muted ? "transparent" : "rgba(255,176,32,0.16)", border: `1px solid ${muted ? tk.hairlineStrong : "rgba(255,176,32,0.45)"}`,
        color: muted ? tk.text3 : AMBER_SOFT, fontSize: 14, fontWeight: 700, textDecoration: muted ? "line-through" : "none", cursor: onClick ? "pointer" : "default",
      }}
    >
      {children}
      {onRemove ? (
        <button type="button" onClick={onRemove} aria-label="Remove" className="no-accent-border" style={{ width: 22, height: 22, borderRadius: 999, border: 0, background: "rgba(255,255,255,0.1)", color: "inherit", display: "grid", placeItems: "center", padding: 0 }}>
          <X size={13} />
        </button>
      ) : null}
    </span>
  );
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
      <div style={{ fontSize: 21, fontWeight: 800, letterSpacing: "-0.02em", color: "#f5f5f7", margin: "2px 2px 12px" }}>{it ? "Cosa cucino?" : "What should I cook?"}</div>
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
  const inputRef = useRef(null);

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
  useEffect(() => {
    if (open && !items.length) window.setTimeout(() => inputRef.current?.focus(), 120);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const vocabulary = useMemo(() => (open ? ingredientVocabulary(dishes) : []), [open, dishes]);
  const activeStaples = useMemo(() => new Set(STAPLES.filter((s) => !offStaples.includes(s.stem)).map((s) => s.stem)), [offStaples]);
  const { matches, byName } = useMemo(() => matchRecipes(dishes, items, activeStaples), [dishes, items, activeStaples]);

  const suggestions = useMemo(() => {
    const q = fold(draft).trim();
    if (!q) return [];
    const taken = new Set(items.map((item) => ingredientTokens(item).join(" ")));
    return vocabulary
      .filter((name) => fold(name).split(/\s+/).some((word) => word.startsWith(q)) && !taken.has(ingredientTokens(name).join(" ")))
      .slice(0, 6);
  }, [draft, vocabulary, items]);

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

  return (
    <Sheet
      open={open}
      tk={tk}
      title={it ? "Cosa ho in frigo" : "What's in my fridge"}
      icon={<Refrigerator size={18} strokeWidth={2.4} />}
      onClose={onClose}
      headerAction={
        items.length ? (
          <button type="button" onClick={() => setItems([])} className="no-accent-border" style={{ border: 0, background: "transparent", color: tk.text3, fontSize: 14, fontWeight: 700, padding: "0 6px" }}>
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
        style={{ display: "flex", gap: 8 }}
      >
        <input
          ref={inputRef}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder={it ? "Aggiungi un ingrediente (es. zucchine)" : "Add an ingredient (e.g. zucchini)"}
          enterKeyHint="done"
          autoCapitalize="none"
          autoComplete="off"
          className="cv-plain-field"
          style={{ flex: 1, minWidth: 0, height: 48, borderRadius: 16, padding: "0 16px", background: tk.surface, border: `1px solid ${tk.hairlineStrong}`, color: tk.text, fontSize: 16, outline: "none" }}
        />
        <button type="submit" aria-label={it ? "Aggiungi" : "Add"} className="no-accent-border" style={{ width: 48, height: 48, flex: "none", borderRadius: 16, border: 0, background: draft.trim() ? AMBER : tk.surface2, color: draft.trim() ? "#1a1206" : tk.text3, display: "grid", placeItems: "center" }}>
          <Plus size={20} strokeWidth={2.6} />
        </button>
      </form>

      {suggestions.length ? (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 10 }}>
          {suggestions.map((name) => (
            <button key={name} type="button" onClick={() => addItems(name)} className="no-accent-border" style={{ height: 32, padding: "0 12px", borderRadius: 999, border: `1px solid ${tk.hairlineStrong}`, background: tk.surface, color: tk.text, fontSize: 13.5, fontWeight: 650 }}>
              + {name}
            </button>
          ))}
        </div>
      ) : null}

      {items.length ? (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 14 }}>
          {items.map((item) => (
            <Chip key={item} tk={tk} onRemove={() => setItems((prev) => prev.filter((value) => value !== item))}>
              {item}
            </Chip>
          ))}
        </div>
      ) : null}

      <div style={{ marginTop: 14, fontSize: 12.5, color: tk.text3, display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
        <span>{it ? "Dai per scontati (tocca per togliere):" : "Assumed at home (tap to remove):"}</span>
        {STAPLES.map((staple) => {
          const off = offStaples.includes(staple.stem);
          return (
            <button
              key={staple.stem}
              type="button"
              onClick={() => setOffStaples((prev) => (off ? prev.filter((value) => value !== staple.stem) : [...prev, staple.stem]))}
              className="no-accent-border"
              style={{ height: 26, padding: "0 10px", borderRadius: 999, border: `1px solid ${off ? tk.hairline : tk.hairlineStrong}`, background: "transparent", color: off ? tk.text3 : tk.text2, fontSize: 12.5, fontWeight: 650, textDecoration: off ? "line-through" : "none" }}
            >
              {it ? staple.it : staple.en}
            </button>
          );
        })}
      </div>

      {!items.length ? (
        <div style={{ marginTop: 28, fontSize: 14.5, lineHeight: 1.45, color: tk.text3 }}>
          {it
            ? "Scrivi cosa hai e premi invio. Trovi le ricette che usano quegli ingredienti, prima quelle a cui manca meno."
            : "Type what you have and press enter. You'll get the recipes that use those ingredients, the ones missing least first."}
        </div>
      ) : (
        <>
          <div style={{ margin: "24px 2px 10px", fontSize: 17, fontWeight: 800 }}>
            {matches.length ? (it ? `${matches.length} ricette con i tuoi ingredienti` : `${matches.length} recipes with your ingredients`) : it ? "Nessuna ricetta con questi ingredienti" : "No recipes with these ingredients"}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {matches.map((entry, index) => (
              <button
                key={entry.dish.id}
                type="button"
                onClick={() => openMatch(matches, index)}
                className="no-accent-border"
                style={{ display: "flex", gap: 12, alignItems: "center", padding: 10, borderRadius: 20, border: `1px solid ${tk.hairline}`, background: tk.surface, color: tk.text, textAlign: "left" }}
              >
                <DishThumb dish={entry.dish} tk={tk} />
                <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 4 }}>
                  <span style={{ fontSize: 15.5, fontWeight: 750, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{entry.dish.name}</span>
                  <span style={{ fontSize: 12.5, fontWeight: 700, color: GREEN, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {it ? "Hai" : "You have"}: {entry.have.join(", ")}
                  </span>
                  <span style={{ fontSize: 12.5, color: entry.missing.length ? tk.text3 : GREEN, fontWeight: entry.missing.length ? 500 : 700, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
                    {entry.missing.length ? `${it ? "Mancano" : "Missing"} ${entry.missing.length}: ${entry.missing.join(", ")}` : it ? "Hai tutto" : "You have everything"}
                  </span>
                </span>
              </button>
            ))}
          </div>
          {byName.length ? (
            <>
              <div style={{ margin: "26px 2px 4px", fontSize: 17, fontWeight: 800 }}>{it ? "Nel nome" : "In the name"}</div>
              <div style={{ margin: "0 2px 10px", fontSize: 12.5, color: tk.text3 }}>
                {it ? "Queste ricette non hanno la lista ingredienti: compaiono perché il nome contiene quello che hai." : "These recipes have no ingredient list: they show because the name mentions what you have."}
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 10 }}>
                {byName.map((entry, index) => (
                  <button key={entry.dish.id} type="button" onClick={() => openMatch(byName, index)} className="no-accent-border" style={{ display: "flex", flexDirection: "column", gap: 6, padding: 0, border: 0, background: "transparent", color: tk.text, textAlign: "left", minWidth: 0 }}>
                    <span style={{ position: "relative", width: "100%", paddingBottom: "100%", display: "block" }}>
                      <span style={{ position: "absolute", inset: 0, display: "flex" }}>
                        <DishThumb dish={entry.dish} tk={tk} size="100%" radius={16} />
                      </span>
                    </span>
                    <span style={{ fontSize: 13, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{entry.dish.name}</span>
                  </button>
                ))}
              </div>
            </>
          ) : null}
        </>
      )}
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
  const scrollRef = useRef(null);
  const byId = useMemo(() => new Map(dishes.map((dish) => [dish.id, dish])), [dishes]);
  const catalogue = useMemo(() => (open ? chatCatalogue(dishes) : []), [open, dishes]);

  useEffect(() => {
    setMessages(readSession(CHAT_KEY, []));
  }, []);
  useEffect(() => {
    writeSession(CHAT_KEY, messages);
  }, [messages]);
  useEffect(() => {
    // The sheet body (the inner list's parent) is what scrolls.
    const node = scrollRef.current?.parentElement;
    if (node) node.scrollTop = node.scrollHeight;
  }, [messages, pending, open]);

  const starters = it
    ? ["Qualcosa di leggero per stasera", "Voglio sgarrare", "Un piatto proteico senza carne", "Cosa faccio con le uova?"]
    : ["Something light for tonight", "I want a cheat meal", "High protein, no meat", "What can I make with eggs?"];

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
        body: JSON.stringify({ language: it ? "it" : "en", messages: history.slice(-6), dishes: catalogue }),
      });
      const data = await response.json().catch(() => ({}));
      const ids = (Array.isArray(data?.ids) ? data.ids : []).filter((id) => byId.has(id));
      const reply = String(data?.text || "").trim();
      setMessages((prev) => [
        ...prev,
        reply || ids.length
          ? { role: "assistant", text: reply, ids }
          : { role: "assistant", text: it ? "Non ci sono riuscito, riprova tra poco." : "That didn't work, try again in a moment.", ids: [], error: true },
      ]);
    } catch {
      setMessages((prev) => [...prev, { role: "assistant", text: it ? "Connessione persa, riprova." : "Connection lost, try again.", ids: [], error: true }]);
    } finally {
      setPending(false);
    }
  };

  const footer = (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        send(draft);
      }}
      style={{ display: "flex", gap: 8, alignItems: "center", padding: "10px 12px calc(env(safe-area-inset-bottom, 0px) + 10px)", borderTop: `1px solid ${tk.hairline}`, background: tk.bg || "#0a0a0b" }}
    >
      <input
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        placeholder={it ? "Cosa ti va?" : "What do you feel like?"}
        enterKeyHint="send"
        autoComplete="off"
        className="cv-plain-field"
        style={{ flex: 1, minWidth: 0, height: 46, borderRadius: 999, padding: "0 18px", background: tk.surface, border: `1px solid ${tk.hairlineStrong}`, color: tk.text, fontSize: 16, outline: "none" }}
      />
      <button type="submit" aria-label={it ? "Invia" : "Send"} disabled={!draft.trim() || pending} className="no-accent-border" style={{ width: 46, height: 46, flex: "none", borderRadius: 999, border: 0, background: draft.trim() && !pending ? AMBER : tk.surface2, color: draft.trim() && !pending ? "#1a1206" : tk.text3, display: "grid", placeItems: "center" }}>
        <ArrowUp size={20} strokeWidth={2.6} />
      </button>
    </form>
  );

  return (
    <Sheet
      open={open}
      tk={tk}
      title={it ? "Chiedi a Dishlist" : "Ask Dishlist"}
      icon={<MessageCircle size={18} strokeWidth={2.4} />}
      onClose={onClose}
      headerAction={
        messages.length ? (
          <button type="button" onClick={() => setMessages([])} aria-label={it ? "Nuova chat" : "New chat"} className="no-accent-border" style={{ border: 0, background: "transparent", color: tk.text3, padding: "0 6px", display: "grid", placeItems: "center" }}>
            <RotateCcw size={18} />
          </button>
        ) : null
      }
      footer={footer}
    >
      <div ref={scrollRef} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {!messages.length ? (
          <div>
            <div style={{ fontSize: 15, lineHeight: 1.45, color: tk.text2, marginBottom: 16 }}>
              {it
                ? "Dimmi cosa ti va, cosa hai, per quanti cucini o cosa vuoi evitare. Ti consiglio solo ricette che la gente ha davvero pubblicato su Dishlist."
                : "Tell me what you feel like, what you have or what to avoid. I only suggest recipes people actually posted on Dishlist."}
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {starters.map((starter) => (
                <button key={starter} type="button" onClick={() => send(starter)} className="no-accent-border" style={{ minHeight: 36, padding: "7px 14px", borderRadius: 999, border: "1px solid rgba(255,176,32,0.45)", background: "rgba(255,176,32,0.12)", color: AMBER_SOFT, fontSize: 14, fontWeight: 700, textAlign: "left" }}>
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
          const cards = (message.ids || []).map((id) => byId.get(id)).filter(Boolean);
          return (
            <div key={index} style={{ alignSelf: "stretch", display: "flex", flexDirection: "column", gap: 10 }}>
              {message.text ? (
                <div style={{ alignSelf: "flex-start", maxWidth: "88%", padding: "10px 14px", borderRadius: "20px 20px 20px 6px", background: tk.surface, border: `1px solid ${tk.hairline}`, color: message.error ? tk.text3 : tk.text, fontSize: 15, lineHeight: 1.4 }}>
                  {message.text}
                </div>
              ) : null}
              {cards.length ? (
                <div className="[-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" style={{ display: "flex", gap: 10, overflowX: "auto", overscrollBehaviorX: "contain", margin: "0 -16px", padding: "0 16px 2px" }}>
                  {cards.map((dish, cardIndex) => (
                    <button key={dish.id} type="button" onClick={() => onDishOpen?.(cards, cardIndex, "recipe-chat")} className="no-accent-border" style={{ width: 132, flex: "none", display: "flex", flexDirection: "column", gap: 6, padding: 0, border: 0, background: "transparent", color: tk.text, textAlign: "left" }}>
                      <DishThumb dish={dish} tk={tk} size={132} radius={18} />
                      <span style={{ fontSize: 13.5, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", padding: "0 2px" }}>{dish.name}</span>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          );
        })}
        {pending ? (
          <div style={{ alignSelf: "flex-start", padding: "12px 16px", borderRadius: "20px 20px 20px 6px", background: tk.surface, border: `1px solid ${tk.hairline}`, display: "flex", gap: 5 }}>
            {[0, 1, 2].map((dot) => (
              <span key={dot} className="animate-pulse" style={{ width: 7, height: 7, borderRadius: 999, background: tk.text3, animationDelay: `${dot * 160}ms` }} />
            ))}
          </div>
        ) : null}
      </div>
    </Sheet>
  );
}
