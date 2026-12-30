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
// Version 3: situation questions. Older answers don't map onto them and are ignored.
const PROFILE_VERSION = 3;
const COOK_TUESDAY = new Set(["cook_real", "cook_fast", "fridge"]);
const cooksAtHome = (a) => COOK_TUESDAY.has(a.tuesday);

// Each question: a situation, not a form field. type "single" (tap = next), "photos"
// (dish photo grid, multi), "veto" (things you never eat, multi), "multi".
// accent colours the screen; option icon names are lucide-react icons.
export const FOOD_PROFILE_QUESTIONS = [
  {
    id: "tuesday",
    type: "single",
    accent: "#FF7A1A",
    it: { title: "Martedì sera. Torni a casa affamato. Cosa succede?" },
    en: { title: "Tuesday night. You get home starving. What happens?" },
    options: [
      { value: "cook_real", icon: "ChefHat", color: "#FFB020", it: "Mi metto ai fornelli, sul serio", en: "I cook, properly" },
      { value: "cook_fast", icon: "Zap", color: "#FFD23F", it: "Una cosa veloce, quindici minuti e via", en: "Something quick, fifteen minutes and done" },
      { value: "fridge", icon: "Sofa", color: "#8E7CFF", it: "Svuoto il frigo, quello che c'è", en: "Whatever's in the fridge" },
      { value: "delivery", icon: "Bike", color: "#FF4D5E", it: "Apro l'app del delivery", en: "I open the delivery app" },
      { value: "out", icon: "Store", color: "#3FB5FF", it: "Si esce. A casa non si mangia", en: "We go out. Nobody eats at home" },
    ],
  },
  {
    id: "loves",
    type: "photos",
    min: 2,
    accent: "#FF4D5E",
    it: { title: "Tocca i piatti che ti fanno impazzire", hint: "Almeno due. Più ne scegli, meglio è." },
    en: { title: "Tap the dishes you're crazy about", hint: "At least two. The more, the better." },
    options: [
      { value: "pizza", icon: "Pizza", it: "Pizza", en: "Pizza" },
      { value: "pasta", icon: "Wheat", it: "Pasta", en: "Pasta" },
      { value: "sushi", icon: "Fish", it: "Sushi", en: "Sushi" },
      { value: "burger", icon: "Sandwich", it: "Burger", en: "Burger" },
      { value: "ramen", icon: "Soup", it: "Ramen", en: "Ramen" },
      { value: "poke", icon: "Salad", it: "Poke", en: "Poke" },
      { value: "curry", icon: "Flame", it: "Curry", en: "Curry" },
      { value: "tacos", icon: "Sandwich", it: "Tacos", en: "Tacos" },
      { value: "dimsum", icon: "Soup", it: "Dumpling", en: "Dumplings" },
      { value: "steak", icon: "Beef", it: "Carne alla griglia", en: "Grilled meat" },
      { value: "salad", icon: "Leaf", it: "Insalatone", en: "Big salads" },
      { value: "dessert", icon: "CakeSlice", it: "Dolci", en: "Desserts" },
    ],
  },
  {
    id: "veto",
    type: "veto",
    min: 0,
    accent: "#FF3B4E",
    noneLabel: { it: "Mangio di tutto", en: "I eat everything" },
    it: { title: "Cosa non deve mai finire nel tuo piatto?", hint: "Questi piatti non li vedrai." },
    en: { title: "What must never end up on your plate?", hint: "You won't see these dishes." },
    options: [
      { value: "meat", icon: "Beef", it: "Carne", en: "Meat" },
      { value: "fish", icon: "Fish", it: "Pesce", en: "Fish" },
      { value: "pork", icon: "Ham", it: "Maiale", en: "Pork" },
      { value: "dairy", icon: "Milk", it: "Latticini", en: "Dairy" },
      { value: "gluten", icon: "Wheat", it: "Glutine", en: "Gluten" },
      { value: "spicy", icon: "Flame", it: "Piccante", en: "Spicy" },
    ],
  },
  {
    id: "honestly",
    type: "single",
    accent: "#2BD36B",
    it: { title: "Sii onesto. Cosa vuoi dal cibo, in questo periodo?" },
    en: { title: "Be honest. What do you want from food right now?" },
    options: [
      { value: "pleasure", icon: "Heart", color: "#FF4D5E", it: "Godermela, senza sensi di colpa", en: "Pure enjoyment, no guilt" },
      { value: "fit", icon: "Leaf", color: "#2BD36B", it: "Rimettermi in forma", en: "Getting back in shape" },
      { value: "protein", icon: "Dumbbell", color: "#3FB5FF", it: "Fare massa", en: "Building muscle" },
      { value: "discover", icon: "Compass", color: "#FFB020", it: "Scoprire sapori nuovi", en: "Discovering new flavours" },
      { value: "fast", icon: "Timer", color: "#FFD23F", it: "Perderci meno tempo possibile", en: "Spending as little time as possible" },
      { value: "budget", icon: "PiggyBank", color: "#FF8FB1", it: "Spendere poco", en: "Spending little" },
    ],
  },
  {
    id: "guests",
    type: "single",
    when: cooksAtHome,
    accent: "#FFB020",
    it: { title: "Stasera hai sei amici a cena da te. Tu…" },
    en: { title: "Six friends are coming over for dinner tonight. You…" },
    options: [
      { value: "panic", icon: "Siren", color: "#FF4D5E", it: "Panico. Ordino le pizze", en: "Panic. I order pizza" },
      { value: "classic", icon: "Utensils", color: "#FFB020", it: "Vado sul sicuro: il mio piatto forte", en: "Play it safe: my signature dish" },
      { value: "risk", icon: "Rocket", color: "#8E7CFF", it: "Provo una ricetta nuova, cavie loro", en: "Try a new recipe on them" },
      { value: "menu", icon: "Crown", color: "#FFD23F", it: "Antipasto, primo, secondo e dolce", en: "Starter, two mains and dessert" },
    ],
  },
  {
    id: "sunday",
    type: "multi",
    max: 2,
    when: cooksAtHome,
    accent: "#FFD23F",
    noneLabel: { it: "Divano. La cucina può aspettare", en: "Couch. The kitchen can wait" },
    it: { title: "Domenica, pomeriggio libero in cucina. Ti metti a…", hint: "Anche due." },
    en: { title: "Sunday, a free afternoon in the kitchen. You…", hint: "Pick up to two." },
    options: [
      { value: "fresh_pasta", icon: "Wheat", color: "#FFD23F", it: "Tirare la pasta fresca a mano", en: "Roll fresh pasta by hand" },
      { value: "ragu", icon: "Soup", color: "#FF7A1A", it: "Un ragù che cuoce per ore", en: "A sauce that simmers for hours" },
      { value: "asian", icon: "Globe", color: "#FF4D5E", it: "Un viaggio in Asia: ramen, curry, dumpling", en: "A trip to Asia: ramen, curry, dumplings" },
      { value: "bread", icon: "Croissant", color: "#E8A55A", it: "Pane, pizza o focaccia", en: "Bread, pizza or focaccia" },
      { value: "dessert", icon: "CakeSlice", color: "#FF8FB1", it: "Un dolce da vetrina", en: "A showstopper dessert" },
      { value: "mealprep", icon: "Clock", color: "#2BD36B", it: "Meal prep per tutta la settimana", en: "Meal prep for the whole week" },
    ],
  },
  {
    id: "restaurant",
    type: "single",
    accent: "#3FB5FF",
    it: { title: "Stasera il ristorante lo sceglie qualcun altro. Speri che sia…" },
    en: { title: "Someone else picks the restaurant tonight. You hope it's…" },
    options: [
      { value: "usual", icon: "House", color: "#FFB020", it: "Il solito posto, dove ti conoscono", en: "The usual place, where they know you" },
      { value: "hype", icon: "Sparkles", color: "#8E7CFF", it: "Il locale nuovo di cui parlano tutti", en: "The new place everyone talks about" },
      { value: "street", icon: "Flame", color: "#FF7A1A", it: "Street food, si mangia in piedi", en: "Street food, eaten standing up" },
      { value: "ethnic", icon: "Globe", color: "#2BD36B", it: "Un etnico vero, di quelli nascosti", en: "Authentic foreign food, a hidden gem" },
      { value: "fancy", icon: "Gem", color: "#3FB5FF", it: "Lo stellato, una volta ogni tanto", en: "Fine dining, once in a while" },
    ],
  },
];

// Situation answers -> the plain signals the ranking uses.
const TUESDAY_SIGNALS = {
  cook_real: { cookFreq: "3", outFreq: "1", cookTime: "60" },
  cook_fast: { cookFreq: "2", outFreq: "1", cookTime: "10" },
  fridge: { cookFreq: "2", outFreq: "1", cookTime: "10" },
  delivery: { cookFreq: "0", outFreq: "2", occasions: ["delivery"] },
  out: { cookFreq: "0", outFreq: "2" },
};
const GUEST_LEVEL = { panic: 0, classic: 1, risk: 2, menu: 3 };
const RESTAURANT_SIGNALS = {
  usual: { tags: ["comfort"], budget: "2" },
  hype: { tags: ["aesthetic", "gourmet"], budget: "3" },
  street: { tags: ["fast food", "budget"], budget: "1" },
  ethnic: { tags: ["ethnic"], budget: "2" },
  fancy: { tags: ["fancy", "premium", "gourmet"], budget: "4" },
};

function toScoringProfile(profile = {}) {
  if (!profile || profile._scoring) return profile || {};
  const tuesday = TUESDAY_SIGNALS[profile.tuesday] || {};
  const extraPriorities = profile.guests === "risk" ? ["discover"] : [];
  return {
    _scoring: true,
    cookFreq: tuesday.cookFreq,
    outFreq: tuesday.outFreq,
    cookTime: tuesday.cookTime,
    occasions: tuesday.occasions || [],
    noEat: profile.veto || [],
    cravings: profile.loves || [],
    priorities: [profile.honestly, ...extraPriorities].filter(Boolean),
    learn: profile.sunday || [],
    level: profile.guests in GUEST_LEVEL ? GUEST_LEVEL[profile.guests] : cooksAtHome(profile) ? 1 : 0,
    restaurantTags: RESTAURANT_SIGNALS[profile.restaurant]?.tags || [],
    budget: RESTAURANT_SIGNALS[profile.restaurant]?.budget,
  };
}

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

// Profiles from older question sets don't fit the current questions.
export function readUsableLocalFoodProfile() {
  const profile = readLocalFoodProfile();
  return profile?.completedAt && profile?.version >= PROFILE_VERSION ? profile : null;
}

export async function saveFoodProfile(profile, uid = "") {
  const value = { ...profile, version: PROFILE_VERSION, completedAt: profile.completedAt || Date.now() };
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
      if (remote?.completedAt && remote?.version >= PROFILE_VERSION) return remote;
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
  poke: { tags: ["fresh", "fit"], words: ["poke", "poké"] },
  curry: { tags: ["ethnic", "spicy"], words: ["curry", "masala", "tikka", "dal"] },
  tacos: { tags: ["ethnic"], words: ["taco", "burrito", "quesadilla", "nachos"] },
  kebab: { tags: ["ethnic"], words: ["kebab", "shawarma", "falafel", "pita"] },
  dimsum: { tags: ["asian"], words: ["ravioli cinesi", "dumpling", "gyoza", "bao", "dim sum", "wonton"] },
  steak: { tags: ["high protein"], words: ["bistecca", "tagliata", "steak", "fiorentina", "filetto", "costata"] },
  salad: { tags: ["fit", "light", "fresh"], words: ["insalat", "salad"] },
  dessert: { tags: ["dessert"], words: ["tiramis", "torta", "cheesecake", "gelato", "dolce", "cannol", "brownie", "pancake"] },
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
  ragu: { tags: ["comfort"], words: ["ragù", "ragu", "brasato", "stufato", "bolognese"] },
};
const OCCASION_TAGS = {
  lunch: ["quick", "budget"],
  friends: ["comfort"],
  date: ["date night", "fancy"],
  delivery: ["delivery", "late night"],
  aperitivo: ["fresh"],
  brunch: ["aesthetic"],
};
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
  return toScoringProfile(profile).level || 0;
}

export function getProfileTagWeights(rawProfile = {}) {
  const profile = toScoringProfile(rawProfile);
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
  add(profile.restaurantTags, 1.5);
  if (Number(profile.cookFreq || 0) >= 1 && level <= 1) add(["easy"], 1.5);
  if (level === 3) add(["gourmet"], 1);
  return weights;
}

// Hard rules: a dish the person doesn't eat is never suggested.
export function dishFitsDiet(dish, rawProfile = {}) {
  const profile = toScoringProfile(rawProfile);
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

export function scoreDishForProfile(dish, rawProfile = {}, weights = getProfileTagWeights(rawProfile)) {
  const profile = toScoringProfile(rawProfile);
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
  return Boolean(profile?.completedAt && profile?.version >= PROFILE_VERSION);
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
// The result card: the person's own picks, grouped.
export function describeFoodProfile(profile = {}, language = "it") {
  const it = language === "it";
  const find = (questionId, value) => FOOD_PROFILE_QUESTIONS.find((item) => item.id === questionId)?.options?.find((item) => item.value === value);
  const pick = (questionId, value) => {
    const option = find(questionId, value);
    return option ? { value, label: option[it ? "it" : "en"], icon: option.icon, color: option.color } : null;
  };
  const many = (questionId, values = []) => (values || []).map((value) => pick(questionId, value)).filter(Boolean);
  return {
    loves: many("loves", profile.loves),
    veto: many("veto", profile.veto),
    moments: [pick("tuesday", profile.tuesday), pick("guests", profile.guests), pick("restaurant", profile.restaurant)].filter(Boolean),
    goal: pick("honestly", profile.honestly),
    sunday: many("sunday", profile.sunday),
    // Plain text lines for the AI feed rerank.
    lines: [
      profile.tuesday && `Tuesday night: ${find("tuesday", profile.tuesday)?.en}`,
      profile.loves?.length && `Loves: ${many("loves", profile.loves).map((item) => find("loves", item.value)?.en).join(", ")}`,
      profile.veto?.length && `Never eats: ${(profile.veto || []).map((value) => find("veto", value)?.en).join(", ")}`,
      profile.honestly && `Wants from food: ${find("honestly", profile.honestly)?.en}`,
      profile.guests && `Cooking for guests: ${find("guests", profile.guests)?.en}`,
      profile.sunday?.length && `Likes to cook: ${(profile.sunday || []).map((value) => find("sunday", value)?.en).join(", ")}`,
      profile.restaurant && `Restaurant hope: ${find("restaurant", profile.restaurant)?.en}`,
    ].filter(Boolean),
  };
}

// Words to find a photo for each "loves" tile among real dishes.
export function getCravingWords(value) {
  return CRAVINGS[value]?.words || [String(value)];
}
