"use client";

import { arrayUnion, doc, getDoc, setDoc, updateDoc } from "firebase/firestore";
import { db } from "./firebase";
import { recordFollowActivity, saveDishToUserList } from "./firebaseHelpers";

// Food profile: who the user is as an eater/cook. Collected by the questionnaire
// (components/FoodProfileFlow.js), kept on this device and on users/{uid}.foodProfile.

const LOCAL_KEY = "dishlist:food-profile:v1";
const PENDING_KEY = "dishlist:food-profile:pending:v1";

/* ------------------------------------------------------------------ questions */
// type: "single" (tap = next), "multi" (pick several, then Continue), "text".
// when(answers): the question is only asked if this returns true (branching).
const eatsHome = (a) => a.eatWhere === "home" || a.eatWhere === "both";
const eatsOut = (a) => a.eatWhere === "out" || a.eatWhere === "both";

export const FOOD_PROFILE_QUESTIONS = [
  {
    id: "eatWhere",
    type: "single",
    it: { title: "Dove mangi di solito?", hint: "Da qui capiamo che domande farti." },
    en: { title: "Where do you usually eat?", hint: "This decides what we ask next." },
    options: [
      { value: "home", emoji: "🏠", it: "Quasi sempre a casa", en: "Mostly at home", color: "#ffb020" },
      { value: "out", emoji: "🍽️", it: "Quasi sempre fuori", en: "Mostly out", color: "#ff4d5e" },
      { value: "both", emoji: "🔀", it: "Metà e metà", en: "Half and half", color: "#2bd36b" },
    ],
  },
  {
    id: "goals",
    type: "multi",
    min: 1,
    it: { title: "Cosa cerchi nel cibo?", hint: "Scegline quante vuoi." },
    en: { title: "What do you want from food?", hint: "Pick as many as you like." },
    options: [
      { value: "fit", emoji: "🥗", it: "Mangiare sano e fit", en: "Eating healthy & fit" },
      { value: "protein", emoji: "💪", it: "Tante proteine", en: "High protein" },
      { value: "pleasure", emoji: "🤤", it: "Puro piacere", en: "Pure pleasure" },
      { value: "budget", emoji: "💸", it: "Spendere poco", en: "Spending little" },
      { value: "discover", emoji: "🧭", it: "Scoprire cose nuove", en: "Discovering new things" },
      { value: "fast", emoji: "⚡", it: "Fare in fretta", en: "Being quick" },
    ],
  },
  {
    id: "diet",
    type: "single",
    it: { title: "Come mangi?", hint: "" },
    en: { title: "How do you eat?", hint: "" },
    options: [
      { value: "all", emoji: "🍖", it: "Mangio di tutto", en: "I eat everything" },
      { value: "pescatarian", emoji: "🐟", it: "Pesce sì, carne no", en: "Pescatarian" },
      { value: "vegetarian", emoji: "🧀", it: "Vegetariano", en: "Vegetarian" },
      { value: "vegan", emoji: "🌱", it: "Vegano", en: "Vegan" },
    ],
  },
  {
    id: "avoid",
    type: "multi",
    min: 0,
    it: { title: "Qualcosa che eviti?", hint: "Facoltativo." },
    en: { title: "Anything you avoid?", hint: "Optional." },
    options: [
      { value: "gluten", emoji: "🌾", it: "Glutine", en: "Gluten" },
      { value: "lactose", emoji: "🥛", it: "Lattosio", en: "Lactose" },
      { value: "pork", emoji: "🐖", it: "Maiale", en: "Pork" },
      { value: "spicy", emoji: "🌶️", it: "Piccante", en: "Spicy" },
      { value: "seafood", emoji: "🦐", it: "Frutti di mare", en: "Shellfish" },
    ],
  },
  {
    id: "cuisines",
    type: "multi",
    min: 1,
    it: { title: "Le cucine che ami", hint: "Scegline almeno una." },
    en: { title: "Cuisines you love", hint: "Pick at least one." },
    options: [
      { value: "italian", emoji: "🍝", it: "Italiana", en: "Italian" },
      { value: "japanese", emoji: "🍣", it: "Giapponese", en: "Japanese" },
      { value: "chinese", emoji: "🥟", it: "Cinese", en: "Chinese" },
      { value: "thai", emoji: "🍜", it: "Thai / Vietnamita", en: "Thai / Vietnamese" },
      { value: "indian", emoji: "🍛", it: "Indiana", en: "Indian" },
      { value: "mexican", emoji: "🌮", it: "Messicana", en: "Mexican" },
      { value: "middle_eastern", emoji: "🧆", it: "Mediorientale", en: "Middle Eastern" },
      { value: "american", emoji: "🍔", it: "Americana", en: "American" },
      { value: "mediterranean", emoji: "🫒", it: "Mediterranea", en: "Mediterranean" },
      { value: "korean", emoji: "🥢", it: "Coreana", en: "Korean" },
    ],
  },
  // ---- home branch
  {
    id: "cookLevel",
    type: "single",
    when: eatsHome,
    it: { title: "Come te la cavi in cucina?", hint: "" },
    en: { title: "How good a cook are you?", hint: "" },
    options: [
      { value: "survive", emoji: "🥫", it: "Sopravvivo", en: "I survive" },
      { value: "ok", emoji: "🍳", it: "Me la cavo", en: "I get by" },
      { value: "good", emoji: "👨‍🍳", it: "Sono bravo", en: "I'm good" },
      { value: "chef", emoji: "⭐", it: "Praticamente uno chef", en: "Basically a chef" },
    ],
  },
  {
    id: "recipeStyle",
    type: "multi",
    min: 1,
    when: eatsHome,
    it: { title: "Cosa vuoi da una ricetta?", hint: "Anche più di una." },
    en: { title: "What do you want from a recipe?", hint: "More than one is fine." },
    options: [
      { value: "quick", emoji: "⏱️", it: "Veloce e buona (sotto 20')", en: "Quick & good (under 20 min)" },
      { value: "dinner", emoji: "🍷", it: "Una cena come si deve", en: "A proper dinner" },
      { value: "project", emoji: "🧪", it: "Progetti complessi che mi divertono", en: "Complex projects I enjoy" },
      { value: "mealprep", emoji: "📦", it: "Meal prep per la settimana", en: "Meal prep for the week" },
    ],
  },
  {
    id: "equipment",
    type: "multi",
    min: 0,
    when: (a) => eatsHome(a) && (a.cookLevel === "survive" || a.cookLevel === "ok"),
    it: { title: "Cosa hai in cucina?", hint: "Facoltativo." },
    en: { title: "What's in your kitchen?", hint: "Optional." },
    options: [
      { value: "pan", emoji: "🍳", it: "Padella e fornelli", en: "Pan & stove" },
      { value: "oven", emoji: "🔥", it: "Forno", en: "Oven" },
      { value: "airfryer", emoji: "🌀", it: "Friggitrice ad aria", en: "Air fryer" },
      { value: "microwave", emoji: "📡", it: "Microonde", en: "Microwave" },
    ],
  },
  {
    id: "challenges",
    type: "multi",
    min: 0,
    when: (a) => eatsHome(a) && (a.cookLevel === "good" || a.cookLevel === "chef"),
    it: { title: "Con cosa ti piace sfidarti?", hint: "Facoltativo." },
    en: { title: "What do you like to challenge yourself with?", hint: "Optional." },
    options: [
      { value: "fresh_pasta", emoji: "🥚", it: "Pasta fresca", en: "Fresh pasta" },
      { value: "bread", emoji: "🍞", it: "Pane e lievitati", en: "Bread & doughs" },
      { value: "broths", emoji: "🍲", it: "Ramen e brodi", en: "Ramen & broths" },
      { value: "desserts", emoji: "🍰", it: "Dolci", en: "Desserts" },
      { value: "slow", emoji: "🥩", it: "Carne a lunga cottura", en: "Slow-cooked meat" },
      { value: "fish", emoji: "🐠", it: "Pesce", en: "Fish" },
    ],
  },
  // ---- out branch
  {
    id: "places",
    type: "multi",
    min: 1,
    when: eatsOut,
    it: { title: "Che posti ti piacciono?", hint: "Scegline quanti vuoi." },
    en: { title: "What kind of places?", hint: "Pick as many as you like." },
    options: [
      { value: "trattoria", emoji: "🍷", it: "Trattorie", en: "Trattorias" },
      { value: "pizzeria", emoji: "🍕", it: "Pizzerie", en: "Pizzerias" },
      { value: "sushi", emoji: "🍣", it: "Sushi", en: "Sushi" },
      { value: "fine", emoji: "🥂", it: "Fine dining", en: "Fine dining" },
      { value: "street", emoji: "🌯", it: "Street food", en: "Street food" },
      { value: "brunch", emoji: "🥞", it: "Brunch", en: "Brunch" },
      { value: "delivery", emoji: "🛵", it: "Delivery a casa", en: "Delivery at home" },
    ],
  },
  {
    id: "budget",
    type: "single",
    when: eatsOut,
    it: { title: "Quanto spendi di solito?", hint: "" },
    en: { title: "How much do you usually spend?", hint: "" },
    options: [
      { value: "1", emoji: "€", it: "Poco", en: "Little" },
      { value: "2", emoji: "€€", it: "Il giusto", en: "Fair" },
      { value: "3", emoji: "€€€", it: "Mi tratto bene", en: "I treat myself" },
    ],
  },
  {
    id: "city",
    type: "text",
    when: eatsOut,
    it: { title: "In che città mangi?", hint: "Facoltativo.", placeholder: "Es. Milano" },
    en: { title: "Which city do you eat in?", hint: "Optional.", placeholder: "E.g. Milan" },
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

export async function saveFoodProfile(profile, uid = "") {
  const value = { ...profile, version: 1, completedAt: profile.completedAt || Date.now() };
  try {
    window.localStorage.setItem(LOCAL_KEY, JSON.stringify(value));
  } catch {}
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
      if (remote?.completedAt) return remote;
    } catch {}
  }
  return readLocalFoodProfile();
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
// How each answer maps onto the app's dish tags (app/lib/tags.js).
const CUISINE_TAGS = {
  italian: ["italian", "pasta"],
  japanese: ["asian", "rice", "seafood"],
  chinese: ["asian", "rice"],
  thai: ["asian", "spicy", "rice"],
  indian: ["ethnic", "spicy", "rice"],
  mexican: ["ethnic", "spicy"],
  middle_eastern: ["ethnic", "fresh"],
  american: ["american", "fast food", "fried"],
  mediterranean: ["fresh", "seafood", "italian"],
  korean: ["asian", "spicy"],
};
const CUISINE_WORDS = {
  japanese: ["sushi", "ramen", "poke", "udon", "tempura", "gyoza", "onigiri", "katsu"],
  chinese: ["dumpling", "ravioli cinesi", "dim sum", "noodle", "bao", "wonton"],
  thai: ["pad thai", "curry", "pho", "banh"],
  indian: ["curry", "tikka", "masala", "naan", "biryani", "dal"],
  mexican: ["taco", "burrito", "nachos", "quesadilla", "guacamole"],
  middle_eastern: ["hummus", "falafel", "kebab", "shawarma", "pita"],
  american: ["burger", "hot dog", "ribs", "pancake", "wings"],
  korean: ["bibimbap", "kimchi", "bulgogi"],
  italian: ["pasta", "pizza", "risotto", "carbonara", "lasagna", "gnocchi", "tiramis"],
};
const GOAL_TAGS = {
  fit: ["fit", "light", "fresh", "low carb"],
  protein: ["high protein"],
  pleasure: ["comfort", "cheat", "fried", "dessert"],
  budget: ["budget"],
  discover: ["ethnic", "aesthetic", "gourmet"],
  fast: ["quick", "easy"],
};
const RECIPE_TAGS = { quick: ["quick", "easy"], dinner: ["date night", "fancy"], project: ["gourmet", "fancy"], mealprep: ["fit", "high protein", "budget"] };
const PLACE_TAGS = { trattoria: ["italian", "comfort"], pizzeria: ["italian"], sushi: ["asian", "seafood"], fine: ["gourmet", "fancy", "premium"], street: ["fast food", "budget"], brunch: ["aesthetic"], delivery: ["delivery", "late night"] };
const MEAT_WORDS = ["carne", "manzo", "pollo", "maiale", "salsiccia", "guanciale", "pancetta", "bacon", "burger", "beef", "chicken", "pork", "kebab", "prosciutto", "speck", "salame", "bresaola", "ragù", "ragu", "carbonara", "amatriciana", "wurstel", "hot dog", "ribs", "wings", "bulgogi"];
const FISH_WORDS = ["pesce", "tonno", "salmone", "gamber", "sushi", "fish", "tuna", "salmon", "shrimp", "cozze", "vongole", "polpo", "calamar", "seafood", "branzino", "orata", "acciugh", "alici"];

function dishText(dish) {
  return `${dish?.name || ""} ${dish?.description || ""}`.toLowerCase();
}

export function getProfileTagWeights(profile = {}) {
  const weights = new Map();
  const add = (tags, amount) => (tags || []).forEach((tag) => weights.set(tag, (weights.get(tag) || 0) + amount));
  (profile.cuisines || []).forEach((cuisine) => add(CUISINE_TAGS[cuisine], 3));
  (profile.goals || []).forEach((goal) => add(GOAL_TAGS[goal], 2.5));
  (profile.recipeStyle || []).forEach((style) => add(RECIPE_TAGS[style], 2));
  (profile.places || []).forEach((place) => add(PLACE_TAGS[place], 2));
  if (profile.diet === "vegetarian") add(["veg"], 4);
  if (profile.diet === "vegan") add(["vegan", "veg"], 4);
  if (profile.budget === "1") add(["budget"], 1.5);
  if (profile.budget === "3") add(["premium", "gourmet"], 1.5);
  if (profile.cookLevel === "survive" || profile.cookLevel === "ok") add(["easy", "quick"], 1.5);
  if (profile.cookLevel === "chef") add(["gourmet"], 1.5);
  return weights;
}

// Hard rules: a dish the profile can't eat never gets suggested.
export function dishFitsDiet(dish, profile = {}) {
  const tags = (Array.isArray(dish?.tags) ? dish.tags : []).map((tag) => String(tag).toLowerCase());
  const text = dishText(dish);
  const hasMeat = MEAT_WORDS.some((word) => text.includes(word));
  const hasFish = FISH_WORDS.some((word) => text.includes(word)) || tags.includes("seafood");
  if (profile.diet === "vegan") return tags.includes("vegan") || (!hasMeat && !hasFish && tags.includes("veg"));
  if (profile.diet === "vegetarian") return tags.includes("veg") || tags.includes("vegan") || (!hasMeat && !hasFish);
  if (profile.diet === "pescatarian") return !hasMeat;
  const avoid = profile.avoid || [];
  if (avoid.includes("spicy") && tags.includes("spicy")) return false;
  if (avoid.includes("seafood") && hasFish) return false;
  if (avoid.includes("pork") && ["maiale", "pork", "guanciale", "pancetta", "bacon", "salsiccia", "prosciutto", "speck", "salame"].some((word) => text.includes(word))) return false;
  return true;
}

export function scoreDishForProfile(dish, profile = {}, weights = getProfileTagWeights(profile)) {
  if (!dishFitsDiet(dish, profile)) return -Infinity;
  const tags = (Array.isArray(dish?.tags) ? dish.tags : []).map((tag) => String(tag).toLowerCase());
  const text = dishText(dish);
  let score = 0;
  tags.forEach((tag) => {
    score += weights.get(tag) || 0;
  });
  (profile.cuisines || []).forEach((cuisine) => {
    if ((CUISINE_WORDS[cuisine] || []).some((word) => text.includes(word))) score += 3;
  });
  const isRestaurant = String(dish?.dishMode || "").toLowerCase() === "restaurant";
  if (profile.eatWhere === "home") score += isRestaurant ? -4 : 2;
  if (profile.eatWhere === "out") score += isRestaurant ? 2 : -4;
  const city = String(profile.city || "").trim().toLowerCase();
  if (city && isRestaurant) {
    const place = `${dish?.restaurant?.address || ""} ${dish?.restaurant?.name || ""} ${dish?.restaurant?.city || ""}`.toLowerCase();
    if (place.includes(city)) score += 3;
  }
  const hasPhoto = Boolean(dish?.imageURL || dish?.cardURL || (Array.isArray(dish?.mediaItems) && dish.mediaItems.length));
  if (!hasPhoto) score -= 3;
  score += Math.min(3, Math.log2(1 + Number(dish?.saves || 0)));
  return score;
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

// People whose public dishes match the profile best (sum of their best dish scores).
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
export function describeFoodProfile(profile = {}, language = "it") {
  const it = language === "it";
  const labelOf = (questionId, value) => {
    const question = FOOD_PROFILE_QUESTIONS.find((item) => item.id === questionId);
    const option = question?.options?.find((item) => item.value === value);
    return option ? option[it ? "it" : "en"] : "";
  };
  const persona = (() => {
    if (profile.eatWhere === "out") return it ? "Esploratore di ristoranti" : "Restaurant explorer";
    const level = profile.cookLevel;
    if (level === "chef") return it ? "Chef di casa" : "Home chef";
    if (level === "good") return it ? "Cuoco con le idee chiare" : "Confident home cook";
    if (level === "ok") return it ? "Cuoco in crescita" : "Cook on the rise";
    if (level === "survive") return it ? "Sopravvissuto in cucina" : "Kitchen survivor";
    return it ? "Buongustaio" : "Food lover";
  })();
  const lines = [];
  const cuisines = (profile.cuisines || []).slice(0, 3).map((value) => labelOf("cuisines", value)).filter(Boolean);
  if (cuisines.length) lines.push(`${it ? "Ama la cucina" : "Loves"} ${cuisines.join(", ").toLowerCase()}`);
  const goals = (profile.goals || []).slice(0, 2).map((value) => labelOf("goals", value)).filter(Boolean);
  if (goals.length) lines.push(goals.join(" · "));
  if (profile.diet && profile.diet !== "all") lines.push(labelOf("diet", profile.diet));
  const styles = (profile.recipeStyle || []).slice(0, 2).map((value) => labelOf("recipeStyle", value)).filter(Boolean);
  if (styles.length) lines.push(styles.join(" · "));
  const places = (profile.places || []).slice(0, 3).map((value) => labelOf("places", value)).filter(Boolean);
  if (places.length) lines.push(places.join(", "));
  if (profile.city) lines.push(`📍 ${profile.city}`);
  return { persona, lines };
}
