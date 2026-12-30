"use client";

import { arrayUnion, doc, getDoc, setDoc, updateDoc } from "firebase/firestore";
import { db } from "./firebase";
import { recordFollowActivity, saveDishToUserList } from "./firebaseHelpers";
import { clearSessionPageCache } from "./sessionPageCache";

// Food profile: who the user is as an eater/cook. Collected by the questionnaire
// (components/FoodProfileFlow.js), kept on this device and on users/{uid}.foodProfile.

const LOCAL_KEY = "dishlist:food-profile:v1";
const PENDING_KEY = "dishlist:food-profile:pending:v1";

/* ------------------------------------------------------------------ questions */
// Concrete, everyday questions. type: "single" (tap = next), "multi" (pick, then Continue;
// min/max), "text". when(answers): only asked if true (branching).
const cooks = (a) => Number(a.cookFreq || 0) >= 1;
const eatsOut = (a) => Number(a.outFreq || 0) >= 1;

export const FOOD_PROFILE_QUESTIONS = [
  {
    id: "cookFreq",
    type: "single",
    it: { title: "Quante sere a settimana cucini?" },
    en: { title: "How many evenings a week do you cook?" },
    options: [
      { value: "0", it: "Quasi mai", en: "Almost never" },
      { value: "1", it: "1–2", en: "1–2" },
      { value: "2", it: "3–5", en: "3–5" },
      { value: "3", it: "Quasi tutte", en: "Almost every evening" },
    ],
  },
  {
    id: "outFreq",
    type: "single",
    it: { title: "E quante volte mangi fuori o ordini?", hint: "In una settimana normale." },
    en: { title: "And how often do you eat out or order in?", hint: "In a normal week." },
    options: [
      { value: "0", it: "Quasi mai", en: "Almost never" },
      { value: "1", it: "1–2 volte", en: "1–2 times" },
      { value: "2", it: "3 o più", en: "3 or more" },
    ],
  },
  {
    id: "noEat",
    type: "multi",
    min: 0,
    noneLabel: { it: "Mangio tutto", en: "I eat everything" },
    it: { title: "C'è qualcosa che non mangi?" },
    en: { title: "Anything you don't eat?" },
    options: [
      { value: "meat", it: "Carne", en: "Meat" },
      { value: "fish", it: "Pesce", en: "Fish" },
      { value: "dairy", it: "Latticini", en: "Dairy" },
      { value: "gluten", it: "Glutine", en: "Gluten" },
      { value: "pork", it: "Maiale", en: "Pork" },
      { value: "spicy", it: "Piccante", en: "Spicy food" },
    ],
  },
  {
    id: "priorities",
    type: "multi",
    min: 1,
    max: 2,
    it: { title: "Quando scegli cosa mangiare, cosa conta di più?", hint: "Massimo due." },
    en: { title: "When you choose what to eat, what matters most?", hint: "Two at most." },
    options: [
      { value: "fit", it: "Che sia sano", en: "That it's healthy" },
      { value: "protein", it: "Tante proteine", en: "Lots of protein" },
      { value: "pleasure", it: "Che sia buonissimo", en: "That it's delicious" },
      { value: "fast", it: "Che sia veloce", en: "That it's quick" },
      { value: "budget", it: "Che costi poco", en: "That it's cheap" },
      { value: "discover", it: "Provare cose nuove", en: "Trying new things" },
    ],
  },
  {
    id: "cravings",
    type: "multi",
    min: 1,
    it: { title: "Cosa mangeresti stasera?", hint: "Tutto quello che ti tenta." },
    en: { title: "What would you eat tonight?", hint: "Anything that tempts you." },
    options: [
      { value: "pizza", it: "Pizza", en: "Pizza" },
      { value: "pasta", it: "Pasta", en: "Pasta" },
      { value: "sushi", it: "Sushi", en: "Sushi" },
      { value: "burger", it: "Burger", en: "Burger" },
      { value: "ramen", it: "Ramen", en: "Ramen" },
      { value: "poke", it: "Poke", en: "Poke" },
      { value: "curry", it: "Curry", en: "Curry" },
      { value: "tacos", it: "Tacos", en: "Tacos" },
      { value: "kebab", it: "Kebab", en: "Kebab" },
      { value: "dimsum", it: "Ravioli cinesi", en: "Dumplings" },
      { value: "steak", it: "Bistecca", en: "Steak" },
      { value: "salad", it: "Insalatona", en: "Big salad" },
    ],
  },
  // ---- cooks at home
  {
    id: "cookTime",
    type: "single",
    when: cooks,
    it: { title: "Una sera normale, quanto tempo dai alla cena?" },
    en: { title: "On a normal evening, how long do you spend on dinner?" },
    options: [
      { value: "10", it: "10 minuti", en: "10 minutes" },
      { value: "30", it: "20–30 minuti", en: "20–30 minutes" },
      { value: "60", it: "Un'ora", en: "An hour" },
      { value: "90", it: "Quanto serve", en: "As long as it takes" },
    ],
  },
  {
    id: "skills",
    type: "multi",
    min: 0,
    when: cooks,
    noneLabel: { it: "Nessuno di questi", en: "None of these" },
    it: { title: "Cosa sai fare senza guardare la ricetta?" },
    en: { title: "What can you make without a recipe?" },
    options: [
      { value: "tomato_pasta", it: "Pasta al pomodoro", en: "Tomato pasta" },
      { value: "roast_chicken", it: "Pollo al forno", en: "Roast chicken" },
      { value: "carbonara", it: "Carbonara", en: "Carbonara" },
      { value: "risotto", it: "Risotto", en: "Risotto" },
      { value: "curry", it: "Un curry", en: "A curry" },
      { value: "fresh_pasta", it: "Pasta fresca", en: "Fresh pasta" },
      { value: "bread", it: "Pane o pizza", en: "Bread or pizza dough" },
      { value: "sushi", it: "Sushi", en: "Sushi" },
    ],
  },
  {
    id: "learn",
    type: "multi",
    min: 0,
    when: cooks,
    noneLabel: { it: "Niente in particolare", en: "Nothing in particular" },
    it: { title: "Cosa vorresti cucinare più spesso?" },
    en: { title: "What would you like to cook more often?" },
    options: [
      { value: "weeknight", it: "Cene veloci infrasettimanali", en: "Quick weeknight dinners" },
      { value: "mealprep", it: "Meal prep", en: "Meal prep" },
      { value: "protein", it: "Piatti proteici", en: "High-protein dishes" },
      { value: "veg", it: "Più verdure", en: "More vegetables" },
      { value: "asian", it: "Cucina asiatica", en: "Asian food" },
      { value: "fresh_pasta", it: "Pasta fresca", en: "Fresh pasta" },
      { value: "bread", it: "Pane e lievitati", en: "Bread & doughs" },
      { value: "desserts", it: "Dolci", en: "Desserts" },
      { value: "fish", it: "Pesce", en: "Fish" },
    ],
  },
  // ---- eats out
  {
    id: "occasions",
    type: "multi",
    min: 1,
    when: eatsOut,
    it: { title: "Quando mangi fuori, di solito è…" },
    en: { title: "When you eat out, it's usually…" },
    options: [
      { value: "lunch", it: "Pranzo veloce", en: "A quick lunch" },
      { value: "friends", it: "Cena con amici", en: "Dinner with friends" },
      { value: "date", it: "Un appuntamento", en: "A date" },
      { value: "delivery", it: "Delivery sul divano", en: "Delivery on the couch" },
      { value: "aperitivo", it: "Aperitivo", en: "Drinks & bites" },
      { value: "brunch", it: "Brunch", en: "Brunch" },
    ],
  },
  {
    id: "budget",
    type: "single",
    when: eatsOut,
    it: { title: "Quanto spendi a testa, più o meno?" },
    en: { title: "How much do you spend per person, roughly?" },
    options: [
      { value: "1", it: "Fino a 15 €", en: "Up to €15" },
      { value: "2", it: "15–30 €", en: "€15–30" },
      { value: "3", it: "30–60 €", en: "€30–60" },
      { value: "4", it: "Oltre 60 €", en: "Over €60" },
    ],
  },
  {
    id: "city",
    type: "text",
    when: eatsOut,
    it: { title: "In che città mangi di solito?", hint: "Facoltativo.", placeholder: "Milano" },
    en: { title: "Which city do you usually eat in?", hint: "Optional.", placeholder: "Milan" },
  },
];

export function getVisibleQuestions(answers = {}) {
  return FOOD_PROFILE_QUESTIONS.filter((question) => !question.when || question.when(answers));
}

/* ------------------------------------------------------------------ storage */
export function readLocalFoodProfile() {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(LOCAL_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function hasCompletedFoodProfile() {
  return Boolean(readLocalFoodProfile()?.completedAt);
}

// Version 1 profiles (the first question set) don't fit the current questions.
export function readUsableLocalFoodProfile() {
  const profile = readLocalFoodProfile();
  return profile?.completedAt && profile?.version >= 2 ? profile : null;
}

export async function saveFoodProfile(profile, uid = "") {
  const value = { ...profile, version: 2, completedAt: profile.completedAt || Date.now() };
  try {
    window.localStorage.setItem(LOCAL_KEY, JSON.stringify(value));
  } catch {}
  // Rebuild the feed with the new answers next time it opens.
  clearSessionPageCache("feed:");
  if (uid) {
    try {
      await setDoc(doc(db, "users", uid), { foodProfile: value }, { merge: true });
    } catch (error) {
      console.error("Failed to save food profile:", error);
    }
  }
  return value;
}

export async function loadFoodProfile(uid = "") {
  if (uid) {
    try {
      const snap = await getDoc(doc(db, "users", uid));
      const remote = snap.data()?.foodProfile;
      if (remote?.completedAt && remote?.version >= 2) return remote;
    } catch {}
  }
  return readUsableLocalFoodProfile();
}

/* ---------------------------------------- guest actions applied after sign-in */
function readPending() {
  try {
    return JSON.parse(window.localStorage.getItem(PENDING_KEY) || "{}") || {};
  } catch {
    return {};
  }
}

export function setPendingFoodProfileActions(next) {
  try {
    window.localStorage.setItem(PENDING_KEY, JSON.stringify({ ...readPending(), ...next }));
  } catch {}
}

export async function followUserFromFoodProfile(uid, targetId) {
  if (!uid || !targetId || uid === targetId) return false;
  try {
    await updateDoc(doc(db, "users", targetId), { followers: arrayUnion(uid), [`followersSince.${uid}`]: Date.now() });
    await updateDoc(doc(db, "users", uid), { following: arrayUnion(targetId), [`followingSince.${targetId}`]: Date.now() });
    await recordFollowActivity(uid, targetId).catch(() => {});
    return true;
  } catch (error) {
    console.error("Food profile follow failed:", error);
    return false;
  }
}

// Called once a user is signed in: uploads a profile answered as a guest and applies
// the follows / first-dish save they chose before having an account.
export async function syncFoodProfileAfterSignIn(uid) {
  if (!uid || typeof window === "undefined") return;
  const local = readLocalFoodProfile();
  if (local?.completedAt) {
    try {
      const snap = await getDoc(doc(db, "users", uid));
      if (!snap.data()?.foodProfile?.completedAt) {
        await setDoc(doc(db, "users", uid), { foodProfile: local }, { merge: true });
      }
    } catch {}
  }
  const pending = readPending();
  try {
    window.localStorage.removeItem(PENDING_KEY);
  } catch {}
  const follows = Array.isArray(pending.follows) ? pending.follows : [];
  for (const targetId of follows) {
    await followUserFromFoodProfile(uid, targetId);
  }
  if (pending.saveDish?.id) {
    await saveDishToUserList(uid, pending.saveDish.id, pending.saveDish).catch(() => {});
  }
}

/* ------------------------------------------------------------------ matching */
// Answers -> the app's dish tags (app/lib/tags.js) and words found in dish names.
const CRAVINGS = {
  pizza: { tags: ["italian"], words: ["pizza", "focaccia"] },
  pasta: { tags: ["pasta", "italian"], words: ["pasta", "spaghetti", "carbonara", "lasagn", "gnocchi", "tagliatell", "rigatoni", "penne", "amatriciana", "cacio"] },
  sushi: { tags: ["asian", "seafood"], words: ["sushi", "nigiri", "uramaki", "sashimi", "temaki"] },
  burger: { tags: ["american", "fast food"], words: ["burger", "hamburger"] },
  ramen: { tags: ["asian"], words: ["ramen", "udon", "noodle", "pho"] },
  poke: { tags: ["fresh", "fit"], words: ["poke", "bowl"] },
  curry: { tags: ["ethnic", "spicy"], words: ["curry", "masala", "tikka", "dal"] },
  tacos: { tags: ["ethnic"], words: ["taco", "burrito", "quesadilla", "nachos"] },
  kebab: { tags: ["ethnic"], words: ["kebab", "shawarma", "falafel", "pita"] },
  dimsum: { tags: ["asian"], words: ["ravioli cinesi", "dumpling", "gyoza", "bao", "dim sum", "wonton"] },
  steak: { tags: ["high protein"], words: ["bistecca", "tagliata", "steak", "fiorentina", "filetto", "costata"] },
  salad: { tags: ["fit", "light", "fresh"], words: ["insalat", "salad"] },
};
const PRIORITY_TAGS = {
  fit: ["fit", "light", "fresh", "low carb"],
  protein: ["high protein"],
  pleasure: ["comfort", "cheat", "fried"],
  fast: ["quick", "easy"],
  budget: ["budget"],
  discover: ["ethnic", "gourmet", "aesthetic"],
};
const LEARN = {
  weeknight: { tags: ["quick", "easy"] },
  mealprep: { tags: ["fit", "high protein", "budget"] },
  protein: { tags: ["high protein"] },
  veg: { tags: ["veg", "fresh"] },
  asian: { tags: ["asian"] },
  fresh_pasta: { tags: ["pasta"], words: ["pasta fresca", "tortell", "ravioli", "tagliatell"] },
  bread: { tags: [], words: ["pane", "pizza", "focaccia", "bread", "brioche"] },
  desserts: { tags: ["dessert"] },
  fish: { tags: ["seafood"] },
};
const OCCASION_TAGS = {
  lunch: ["quick", "budget"],
  friends: ["comfort"],
  date: ["date night", "fancy"],
  delivery: ["delivery", "late night"],
  aperitivo: ["fresh"],
  brunch: ["aesthetic"],
};
const HARD_SKILLS = new Set(["risotto", "curry", "fresh_pasta", "bread", "sushi"]);
const MEAT_WORDS = ["carne", "manzo", "pollo", "maiale", "salsiccia", "guanciale", "pancetta", "bacon", "burger", "beef", "chicken", "pork", "kebab", "prosciutto", "speck", "salame", "bresaola", "ragù", "ragu", "carbonara", "amatriciana", "wurstel", "hot dog", "ribs", "wings", "bulgogi", "bistecca", "tagliata", "steak", "filetto", "costata", "agnello", "vitello"];
const FISH_WORDS = ["pesce", "tonno", "salmone", "gamber", "sushi", "fish", "tuna", "salmon", "shrimp", "cozze", "vongole", "polpo", "calamar", "seafood", "branzino", "orata", "acciugh", "alici", "nigiri", "sashimi", "uramaki"];
const PORK_WORDS = ["maiale", "pork", "guanciale", "pancetta", "bacon", "salsiccia", "prosciutto", "speck", "salame", "carbonara", "amatriciana"];
const DAIRY_WORDS = ["formaggio", "mozzarella", "burrata", "parmigiano", "pecorino", "panna", "cheese", "ricotta", "gorgonzola", "mascarpone", "cacio"];
const GLUTEN_WORDS = ["pasta", "pizza", "pane", "spaghetti", "focaccia", "lasagn", "gnocchi", "burger", "bread", "ramen", "udon", "piadina", "panino"];

function dishText(dish) {
  return `${dish?.name || ""} ${dish?.description || ""}`.toLowerCase();
}

function dishTagList(dish) {
  return (Array.isArray(dish?.tags) ? dish.tags : []).map((tag) => String(tag).toLowerCase());
}

export function getCookingLevel(profile = {}) {
  const skills = profile.skills || [];
  if (!cooks(profile)) return 0;
  const hard = skills.filter((skill) => HARD_SKILLS.has(skill)).length;
  if (hard >= 2) return 3;
  if (hard === 1 || skills.length >= 3) return 2;
  return skills.length ? 1 : 0;
}

export function getProfileTagWeights(profile = {}) {
  const weights = new Map();
  const add = (tags, amount) => (tags || []).forEach((tag) => weights.set(tag, (weights.get(tag) || 0) + amount));
  (profile.cravings || []).forEach((item) => add(CRAVINGS[item]?.tags, 2.5));
  (profile.priorities || []).forEach((item) => add(PRIORITY_TAGS[item], 3));
  (profile.learn || []).forEach((item) => add(LEARN[item]?.tags, 1.5));
  (profile.occasions || []).forEach((item) => add(OCCASION_TAGS[item], 1.5));
  const noEat = profile.noEat || [];
  if (noEat.includes("meat")) add(["veg"], 3);
  if (noEat.includes("meat") && noEat.includes("fish") && noEat.includes("dairy")) add(["vegan"], 3);
  if (profile.budget === "1") add(["budget"], 1.5);
  if (profile.budget === "4") add(["premium", "gourmet"], 1.5);
  if (profile.cookTime === "10") add(["quick", "easy"], 2.5);
  if (profile.cookTime === "30") add(["quick"], 1);
  if (profile.cookTime === "60" || profile.cookTime === "90") add(["gourmet"], 1.5);
  const level = getCookingLevel(profile);
  if (cooks(profile) && level <= 1) add(["easy"], 1.5);
  if (level === 3) add(["gourmet"], 1);
  return weights;
}

// Hard rules: a dish the person doesn't eat is never suggested.
export function dishFitsDiet(dish, profile = {}) {
  const noEat = profile.noEat || [];
  if (!noEat.length) return true;
  const tags = dishTagList(dish);
  const text = dishText(dish);
  const has = (words) => words.some((word) => text.includes(word));
  if (noEat.includes("meat") && has(MEAT_WORDS) && !tags.includes("veg") && !tags.includes("vegan")) return false;
  if (noEat.includes("fish") && (has(FISH_WORDS) || tags.includes("seafood"))) return false;
  if (noEat.includes("pork") && has(PORK_WORDS)) return false;
  if (noEat.includes("spicy") && tags.includes("spicy")) return false;
  return true;
}

export function scoreDishForProfile(dish, profile = {}, weights = getProfileTagWeights(profile)) {
  if (!dishFitsDiet(dish, profile)) return -Infinity;
  const tags = dishTagList(dish);
  const text = dishText(dish);
  let score = 0;
  tags.forEach((tag) => {
    score += weights.get(tag) || 0;
  });
  (profile.cravings || []).forEach((item) => {
    if ((CRAVINGS[item]?.words || []).some((word) => text.includes(word))) score += 4;
  });
  (profile.learn || []).forEach((item) => {
    if ((LEARN[item]?.words || []).some((word) => text.includes(word))) score += 2;
  });
  const noEat = profile.noEat || [];
  if (noEat.includes("dairy") && DAIRY_WORDS.some((word) => text.includes(word))) score -= 4;
  if (noEat.includes("gluten") && GLUTEN_WORDS.some((word) => text.includes(word))) score -= 4;
  // Home vs out balance: mostly-cooks see more recipes, mostly-out see more restaurants.
  const isRestaurant = String(dish?.dishMode || "").toLowerCase() === "restaurant";
  const homeLean = Number(profile.cookFreq || 0) - Number(profile.outFreq || 0);
  if (homeLean >= 2) score += isRestaurant ? -3 : 1.5;
  if (homeLean <= -1) score += isRestaurant ? 1.5 : -3;
  const city = String(profile.city || "").trim().toLowerCase();
  if (city && isRestaurant) {
    const place = `${dish?.restaurant?.address || ""} ${dish?.restaurant?.name || ""} ${dish?.restaurant?.city || ""}`.toLowerCase();
    if (place.includes(city)) score += 3;
  }
  const hasPhoto = Boolean(dish?.imageURL || dish?.cardURL || (Array.isArray(dish?.mediaItems) && dish.mediaItems.length));
  if (!hasPhoto) score -= 3;
  score += Math.min(2, Math.log2(1 + Number(dish?.saves || 0)) * 0.6);
  return score;
}

export function hasUsableFoodProfile(profile) {
  return Boolean(profile?.completedAt && profile?.version >= 2);
}

export function pickDishesForProfile(dishes = [], profile = {}, count = 1) {
  const weights = getProfileTagWeights(profile);
  return dishes
    .map((dish) => ({ dish, score: scoreDishForProfile(dish, profile, weights) }))
    .filter((entry) => Number.isFinite(entry.score))
    .sort((a, b) => b.score - a.score)
    .slice(0, count)
    .map((entry) => entry.dish);
}

// Feed order: weighted random, so matching dishes come up far more often but the deck
// still varies. `extraScore(dish)` lets the caller add its own signals. Dishes the
// person doesn't eat go to the very end.
export function orderByFoodProfile(items = [], profile = {}, extraScore = null) {
  const weights = getProfileTagWeights(profile);
  const keyed = items.map((dish) => {
    const base = scoreDishForProfile(dish, profile, weights);
    if (!Number.isFinite(base)) return { dish, key: -1 - Math.random() };
    const score = base + (typeof extraScore === "function" ? Number(extraScore(dish)) || 0 : 0);
    const weight = Math.exp(Math.max(-6, Math.min(12, score)) / 3);
    return { dish, key: Math.pow(Math.random(), 1 / weight) };
  });
  return keyed.sort((a, b) => b.key - a.key).map((entry) => entry.dish);
}

// People whose public dishes match the profile best.
export function rankOwnersForProfile(dishes = [], profile = {}, excludeId = "") {
  const weights = getProfileTagWeights(profile);
  const byOwner = new Map();
  dishes.forEach((dish) => {
    const owner = dish?.owner;
    if (!owner || owner === excludeId) return;
    const score = scoreDishForProfile(dish, profile, weights);
    if (!Number.isFinite(score)) return;
    if (!byOwner.has(owner)) byOwner.set(owner, []);
    byOwner.get(owner).push({ dish, score });
  });
  return Array.from(byOwner.entries())
    .map(([ownerId, entries]) => {
      const top = entries.sort((a, b) => b.score - a.score).slice(0, 5);
      return { ownerId, score: top.reduce((sum, entry) => sum + Math.max(0, entry.score), 0), dishes: top.map((entry) => entry.dish) };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score);
}

/* ------------------------------------------------------------------ summary */
// Plain rows for the result screen: what we understood, in the user's own terms.
export function describeFoodProfile(profile = {}, language = "it") {
  const it = language === "it";
  const labelOf = (questionId, value) => {
    const question = FOOD_PROFILE_QUESTIONS.find((item) => item.id === questionId);
    const option = question?.options?.find((item) => item.value === value);
    return option ? option[it ? "it" : "en"] : "";
  };
  const list = (questionId, values = [], limit = 4) => (values || []).slice(0, limit).map((value) => labelOf(questionId, value)).filter(Boolean).join(", ");
  const rows = [];
  if (profile.cookFreq !== undefined) {
    const cook = labelOf("cookFreq", profile.cookFreq);
    const time = profile.cookTime ? labelOf("cookTime", profile.cookTime) : "";
    rows.push({ label: it ? "Cucini" : "You cook", value: `${cook}${profile.cookFreq !== "0" ? (it ? " sere a settimana" : " evenings a week") : ""}${time ? ` · ${time}` : ""}` });
  }
  if (profile.outFreq !== undefined) rows.push({ label: it ? "Fuori o delivery" : "Out or delivery", value: `${labelOf("outFreq", profile.outFreq)}${profile.budget ? ` · ${labelOf("budget", profile.budget)}` : ""}${profile.city ? ` · ${profile.city}` : ""}` });
  if (profile.noEat?.length) rows.push({ label: it ? "Non mangi" : "You don't eat", value: list("noEat", profile.noEat, 6) });
  if (profile.priorities?.length) rows.push({ label: it ? "Conta di più" : "Matters most", value: list("priorities", profile.priorities) });
  if (profile.cravings?.length) rows.push({ label: it ? "Ti tenta" : "Tempts you", value: list("cravings", profile.cravings, 6) });
  if (profile.skills?.length) rows.push({ label: it ? "Sai fare" : "You can make", value: list("skills", profile.skills, 5) });
  if (profile.learn?.length) rows.push({ label: it ? "Vuoi cucinare" : "Want to cook", value: list("learn", profile.learn, 3) });
  if (profile.occasions?.length) rows.push({ label: it ? "Fuori, di solito" : "Out, usually", value: list("occasions", profile.occasions, 3) });
  return { rows };
}
