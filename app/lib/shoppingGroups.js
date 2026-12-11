// Shopping list grouping: "uova", "2 uova sode", "one egg" are one row; "250 g di mozzarella",
// "mozzarella", "300g mozzarella" are one row with "550 g". Any text is accepted and nothing is
// thrown away: each line is split into WHAT (grouping key) and HOW MUCH (optional amount).
// Grouping happens when the list is shown, so existing lists are fixed too. A user merge or
// split is stored on the items (groupKey / groupLocked) and always wins. Words the rules can't
// place ("Philadelphia", dialect, other languages) get a one-time AI name, cached per device.

const NUMBER_WORDS = {
  un: 1, uno: 1, una: 1, "un'": 1, mezzo: 0.5, mezza: 0.5, due: 2, tre: 3, quattro: 4, cinque: 5, sei: 6, sette: 7, otto: 8, dieci: 10,
  a: 1, an: 1, one: 1, half: 0.5, two: 2, three: 3, four: 4, five: 5, six: 6,
};

// unit word -> [family, factor to base]
const UNITS = {
  kg: ["g", 1000], chili: ["g", 1000], kilo: ["g", 1000], g: ["g", 1], gr: ["g", 1], grammi: ["g", 1], grammo: ["g", 1], gram: ["g", 1], grams: ["g", 1], mg: ["g", 0.001],
  l: ["ml", 1000], lt: ["ml", 1000], litro: ["ml", 1000], litri: ["ml", 1000], liter: ["ml", 1000], litre: ["ml", 1000], ml: ["ml", 1], cl: ["ml", 10], dl: ["ml", 100],
  pz: ["pz", 1], pezzo: ["pz", 1], pezzi: ["pz", 1],
  cucchiaio: ["cucchiai", 1], cucchiai: ["cucchiai", 1], tbsp: ["cucchiai", 1], cucchiaino: ["cucchiaini", 1], cucchiaini: ["cucchiaini", 1], tsp: ["cucchiaini", 1],
  spicchio: ["spicchi", 1], spicchi: ["spicchi", 1], clove: ["spicchi", 1], cloves: ["spicchi", 1],
  fetta: ["fette", 1], fette: ["fette", 1], slice: ["fette", 1], slices: ["fette", 1],
  confezione: ["confezioni", 1], confezioni: ["confezioni", 1], pacco: ["confezioni", 1], pacchi: ["confezioni", 1], pack: ["confezioni", 1],
  scatola: ["scatole", 1], scatole: ["scatole", 1], scatoletta: ["scatole", 1], scatolette: ["scatole", 1], can: ["scatole", 1], cans: ["scatole", 1],
  barattolo: ["barattoli", 1], barattoli: ["barattoli", 1], vasetto: ["vasetti", 1], vasetti: ["vasetti", 1], jar: ["barattoli", 1],
  tazza: ["tazze", 1], tazze: ["tazze", 1], cup: ["tazze", 1], cups: ["tazze", 1], bicchiere: ["bicchieri", 1], bicchieri: ["bicchieri", 1],
  mazzetto: ["mazzetti", 1], mazzetti: ["mazzetti", 1], bunch: ["mazzetti", 1], rametto: ["rametti", 1], rametti: ["rametti", 1],
};

const UNQUANTIFIED = /\b(q\.?\s?b\.?|quanto basta|un po'?|un pochino|qualche|q\.?\s?s\.?|to taste|a pinch|pizzico|un pizzico|some)\b/gi;

// Words that describe an ingredient but don't change what you buy.
const DESCRIPTORS = new Set(
  (
    "di d del della dello dei degli delle da al alla allo ai alle e ed con per in il lo la le gli i of the and " +
    "fresco fresca freschi fresche grattugiato grattugiata grattugiati grattugiate tritato tritata tritati tritate " +
    "cubetti a tocchetti fette fettine sode sodo bollite bolliti bollito lessate lessati intero intera interi intere " +
    "piccolo piccola piccoli piccole grande grandi medio media medie maturo matura maturi mature biologico bio " +
    "fresh chopped grated sliced diced large small medium whole boiled ripe organic " +
    "friggere frittura evo extravergine extra vergine"
  ).split(/\s+/)
);

const SYNONYMS = {
  egg: "uov", eggs: "uov", uovo: "uov", uova: "uov",
  zucchini: "zucchin", courgette: "zucchin", courgettes: "zucchin",
  tomato: "pomodor", tomatoes: "pomodor", pomodorini: "pomodor", pachino: "pomodor",
  parmesan: "parmigian", parmigiano: "parmigian",
  onion: "cipoll", onions: "cipoll", garlic: "agli", chicken: "poll", rice: "ris", potato: "patat", potatoes: "patat",
  milk: "latt", butter: "burr", flour: "farin", cream: "pann", tuna: "tonn", beans: "fagiol", salmon: "salmon",
  spinach: "spinac", lemon: "limon", lemons: "limon", mushroom: "fungh", mushrooms: "fungh", funghi: "fungh", fungo: "fungh",
  eggplant: "melanzan", aubergine: "melanzan", basil: "basilic", parsley: "prezzemol", shrimp: "gamber", prawns: "gamber",
  bacon: "pancett", pancetta: "pancett", cheese: "formagg", carrot: "carot", carrots: "carot", peas: "pisell",
  salt: "sal", pepper: "pep", oil: "oli", water: "acqu", sugar: "zuccher", vinegar: "acet", pasta: "pasta",
};

const ENGLISH_WORDS = new Set(
  "egg eggs zucchini courgette courgettes tomato tomatoes parmesan onion onions garlic chicken rice potato potatoes milk butter flour cream tuna beans salmon spinach lemon lemons mushroom mushrooms eggplant aubergine basil parsley shrimp prawns bacon cheese carrot carrots peas salt pepper oil water sugar vinegar".split(" ")
);

function fold(value = "") {
  return String(value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[’`]/g, "'");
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

function toNumber(raw = "") {
  const text = fold(raw).trim();
  if (!text) return null;
  if (NUMBER_WORDS[text] != null) return NUMBER_WORDS[text];
  const vulgar = { "½": 0.5, "¼": 0.25, "¾": 0.75 };
  if (vulgar[text] != null) return vulgar[text];
  const fraction = text.match(/^(\d+)\s*\/\s*(\d+)$/);
  if (fraction) return Number(fraction[1]) / Number(fraction[2]) || null;
  // Ranges ("80-100"): buy for the top of the range.
  const range = text.match(/^(\d+(?:[.,]\d+)?)\s*[-–]\s*(\d+(?:[.,]\d+)?)$/);
  if (range) return Number(range[2].replace(",", "."));
  const value = Number(text.replace(",", "."));
  return Number.isFinite(value) ? value : null;
}

const NUM = "(\\d+(?:[.,]\\d+)?(?:\\s*[-–/]\\s*\\d+(?:[.,]\\d+)?)?|½|¼|¾|un'|un|uno|una|mezz[oa]|due|tre|quattro|cinque|sei|sette|otto|dieci|an?|one|half|two|three|four|five|six)";
const UNIT = `(${Object.keys(UNITS).sort((a, b) => b.length - a.length).join("|")})`;
const LEADING = new RegExp(`^${NUM}\\s*${UNIT}?\\.?\\s+(?:(?:di|d'|of)\\s*)?`, "i");
const LEADING_GLUED = new RegExp(`^(\\d+(?:[.,]\\d+)?)${UNIT}\\.?\\s+(?:(?:di|d'|of)\\s*)?`, "i");
const TRAILING = new RegExp(`\\s+${NUM}\\s*${UNIT}?\\.?$`, "i");
const TRAILING_GLUED = new RegExp(`\\s+(\\d+(?:[.,]\\d+)?)${UNIT}\\.?$`, "i");

// "250 g di mozzarella" -> { base: "mozzarella", amount: { value: 250, family: "g" } }
export function parseIngredientLine(line = "") {
  const original = String(line || "").replace(/[’`]/g, "'").replace(/^[\s•*\-–]+/, "").replace(/\s+/g, " ").trim();
  let text = original.replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
  let unquantified = false;
  if (UNQUANTIFIED.test(fold(text))) {
    unquantified = true;
    text = text.replace(new RegExp(UNQUANTIFIED.source, "gi"), " ").replace(/\s+/g, " ").trim();
  }
  UNQUANTIFIED.lastIndex = 0;
  let amount = null;
  const take = (match, numberIndex, unitIndex) => {
    const value = toNumber(match[numberIndex]);
    if (value == null) return false;
    const unitWord = match[unitIndex] ? fold(match[unitIndex]) : "";
    const unit = unitWord ? UNITS[unitWord] : null;
    amount = unit ? { value: value * unit[1], family: unit[0] } : { value, family: "pz" };
    return true;
  };
  let match = text.match(LEADING_GLUED) || null;
  if (match && take(match, 1, 2)) text = text.slice(match[0].length);
  else {
    match = text.match(LEADING);
    if (match && take(match, 1, 2)) text = text.slice(match[0].length);
    else {
      match = text.match(TRAILING_GLUED) || text.match(TRAILING);
      if (match && take(match, 1, 2)) text = text.slice(0, text.length - match[0].length);
    }
  }
  const base = text.replace(/^(di|d'|of)\s+/i, "").replace(/[,.;:]+$/, "").trim() || original;
  return { original, base, amount, unquantified: unquantified && !amount };
}

export function baseKey(base = "") {
  const tokens = fold(base)
    .replace(/[^a-z' ]+/g, " ")
    .split(/[\s']+/)
    .filter((word) => word.length > 1 && !DESCRIPTORS.has(word))
    .map(stem);
  return Array.from(new Set(tokens)).join(" ") || fold(base).trim();
}

function formatAmount(family, value) {
  const round = (n) => (Math.abs(n - Math.round(n)) < 0.05 ? String(Math.round(n)) : String(Math.round(n * 10) / 10).replace(".", ","));
  if (family === "g") return value >= 1000 ? `${round(value / 1000)} kg` : `${round(value)} g`;
  if (family === "ml") return value >= 1000 ? `${round(value / 1000)} l` : `${round(value)} ml`;
  if (family === "pz") return `${round(value)} pz`;
  return `${round(value)} ${family}`;
}

function displayBase(base = "") {
  const text = String(base || "").trim();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}

// items: [{ key, name, count, dishIds, groupKey?, groupLocked? }]
// aliases: { lowercased base -> canonical name } from the AI fallback.
export function groupShoppingItems(items = [], aliases = {}, language = "it") {
  const groups = new Map();
  items.forEach((item) => {
    const parsed = parseIngredientLine(item.name);
    const alias = aliases[fold(parsed.base).trim()];
    const autoKey = baseKey(alias || parsed.base);
    const key = item.groupLocked ? `item:${item.key}` : item.groupKey || autoKey;
    if (!groups.has(key)) groups.set(key, { key, autoKey, items: [], names: [], sums: new Map(), loose: 0, dishIds: new Set() });
    const group = groups.get(key);
    group.items.push(item);
    group.names.push(alias ? displayBase(alias) : displayBase(parsed.base));
    (item.dishIds || []).forEach((id) => group.dishIds.add(id));
    const times = Math.max(1, Number(item.count || 1));
    if (parsed.amount) {
      // A line added from 2 dishes counts twice.
      group.sums.set(parsed.amount.family, (group.sums.get(parsed.amount.family) || 0) + parsed.amount.value * times);
    } else {
      group.loose += times;
    }
  });
  const it = language !== "en";
  return Array.from(groups.values())
    .map((group) => {
      // Shortest name reads best ("Mozzarella" over "Mozzarella di bufala fresca"); in Italian
      // prefer an Italian name over an English one ("Uova" over "Egg").
      const englishPenalty = (value) => (it && ENGLISH_WORDS.has(fold(value).split(/\s+/)[0]) ? 100 : 0);
      const name = [...group.names].sort((a, b) => englishPenalty(a) + a.length - (englishPenalty(b) + b.length))[0] || "";
      const parts = Array.from(group.sums.entries()).map(([family, value]) => formatAmount(family, value));
      let summary = parts.join(" + ");
      if (group.loose && parts.length) summary += it ? ` + ${group.loose} senza quantità` : ` + ${group.loose} without amount`;
      const onlyLoose = !parts.length;
      return {
        key: group.key,
        name,
        items: group.items,
        summary,
        times: onlyLoose ? group.loose : 0,
        dishCount: group.dishIds.size,
        color: group.items[0]?.color,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

// Bases the rules may not place well: anything not already sharing a key with another line
// and not in the dictionary. These go to the AI once.
export function basesNeedingAlias(items = [], aliases = {}) {
  const out = new Set();
  items.forEach((item) => {
    const parsed = parseIngredientLine(item.name);
    const folded = fold(parsed.base).trim();
    if (!folded || aliases[folded] !== undefined) return;
    out.add(parsed.base.trim());
  });
  return Array.from(out).slice(0, 60);
}

export const ALIAS_STORAGE_KEY = "dishlist:ingredient-aliases";

export function loadAliases() {
  try {
    return JSON.parse(window.localStorage.getItem(ALIAS_STORAGE_KEY) || "{}") || {};
  } catch {
    return {};
  }
}

export function saveAliases(map) {
  try {
    window.localStorage.setItem(ALIAS_STORAGE_KEY, JSON.stringify(map));
  } catch {}
}

export function foldBase(value) {
  return fold(value).trim();
}
