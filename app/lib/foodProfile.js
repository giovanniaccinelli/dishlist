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
// Version 4. Each question can change with earlier answers: `when` decides if it's asked,
// and title / hint / options can be functions of the answers so far.
// Option fields used for ranking: tags (dish tags), words (found in dish names),
// budget (1–4), block (dish-name words that hide a dish), soft (words that push it down).
const PROFILE_VERSION = 4;

const cooks = (a) => a.where === "cook" || a.where === "mix";
const goesOut = (a) => a.where === "out" || a.where === "mix" || a.where === "family";
const onlyDelivery = (a) => Array.isArray(a.places) && a.places.length === 1 && a.places[0] === "delivery";

// Broad categories people actually think in. One catalogue; each "where" answer shows 15.
const LOVE_ITEMS = {
  pasta: { emoji: "🍝", icon: "pasta", it: "Pasta", en: "Pasta", tags: ["pasta", "italian"], words: ["pasta", "spaghetti", "carbonara", "amatriciana", "lasagn", "gnocchi", "tagliatell", "rigatoni", "penne", "linguine", "fettuccine", "tortellini", "ravioli", "pesto", "cacio e pepe", "paccheri", "trofie", "orecchiette", "bucatini", "mezze maniche"] },
  pizza: { emoji: "🍕", icon: "pizza_napoletana", it: "Pizza", en: "Pizza", tags: ["italian"], words: ["pizza", "focaccia"] },
  riso: { emoji: "🍚", icon: "rice_bowl", it: "Riso", en: "Rice", tags: [], words: ["risotto", "riso", "paella", "biryani", "fried rice", "cantonese", "nasi goreng", "arancin"] },
  tagliere: { emoji: "🧀", icon: "board", it: "Salumi e formaggi", en: "Cured meats & cheese", tags: ["italian"], words: ["tagliere", "salumi", "prosciutto", "salame", "mortadella", "burrata", "mozzarella", "formaggi", "affettati"] },
  mediorientale: { emoji: "🥙", icon: "kebab", it: "Mediorientale", en: "Middle Eastern", tags: ["ethnic"], words: ["kebab", "shawarma", "falafel", "hummus", "gyros", "souvlaki", "pita", "baba ganoush", "tabbouleh"] },
  carne: { emoji: "🥩", icon: "steak", it: "Carne", en: "Meat", tags: ["high protein"], words: ["bistecca", "tagliata", "pollo", "manzo", "arrosto", "filetto", "costata", "polpett", "salsiccia", "cotoletta", "brasato", "spezzatino", "agnello", "chicken", "steak", "fiorentina"] },
  pesce: { emoji: "🐟", icon: "fish", it: "Pesce", en: "Fish", tags: ["seafood"], words: ["pesce", "salmone", "tonno", "branzino", "orata", "merluzzo", "gamber", "vongole", "cozze", "polpo", "calamar", "baccalà", "spada", "scoglio"] },
  sushi: { emoji: "🍣", icon: "maki", it: "Sushi", en: "Sushi", tags: ["asian", "seafood"], words: ["sushi", "nigiri", "uramaki", "sashimi", "temaki", "hosomaki"] },
  burger: { emoji: "🍔", icon: "burger", it: "Burger", en: "Burgers", tags: ["american", "fast food"], words: ["burger"] },
  verdure: { emoji: "🥦", icon: "broccoli", it: "Verdure", en: "Vegetables", tags: ["veg"], words: ["verdur", "zucchin", "melanzan", "parmigiana", "spinaci", "broccoli", "cavol", "carciof", "asparag", "zucca"] },
  legumi: { emoji: "🫘", icon: "beans", it: "Legumi", en: "Legumes", tags: ["veg"], words: ["ceci", "lenticchie", "fagioli", "piselli", "hummus", "legumi", "falafel"] },
  zuppe: { emoji: "🥣", icon: "soup", it: "Zuppe", en: "Soups", tags: ["comfort", "light"], words: ["zuppa", "minestr", "vellutat", "brodo", "soup"] },
  uova: { emoji: "🍳", icon: "egg", it: "Uova", en: "Eggs", tags: ["quick", "easy"], words: ["uova", "uovo", "frittat", "omelette", "egg", "shakshuka"] },
  insalate: { emoji: "🥗", icon: "salad", it: "Insalate", en: "Salads", tags: ["fit", "light", "fresh"], words: ["insalat", "salad", "caesar"] },
  poke: { emoji: "🥗", icon: "poke", it: "Poke", en: "Poke", tags: ["fresh", "fit"], words: ["poke", "poké", "bowl"] },
  panini: { emoji: "🥪", icon: "sandwich", it: "Panini", en: "Sandwiches", tags: ["quick"], words: ["panino", "piadina", "sandwich", "toast", "wrap", "tramezzin"] },
  asiatico: { emoji: "🥢", icon: "noodles", it: "Asiatico", en: "Asian", tags: ["asian"], words: ["ramen", "gyoza", "dumpling", "pad thai", "noodle", "ravioli cinesi", "bao", "cantonese", "involtin", "wok", "teriyaki", "bibimbap", "pho", "dim sum", "udon"] },
  indiano: { emoji: "🍛", icon: "curry", it: "Indiano", en: "Indian", tags: ["ethnic", "spicy"], words: ["curry", "tikka", "naan", "masala", "biryani", "dal"] },
  messicano: { emoji: "🌮", icon: "taco", it: "Messicano", en: "Mexican", tags: ["ethnic"], words: ["taco", "burrito", "quesadilla", "nachos", "fajita"] },
  fritti: { emoji: "🍤", icon: "fritto", it: "Fritti", en: "Fried food", tags: ["fried"], words: ["fritto", "frittura", "supplì", "suppli", "arancin", "crocchett", "olive ascolane", "tempura", "fish and chips"] },
  dolci: { emoji: "🍰", icon: "cake", it: "Dolci", en: "Desserts", tags: ["dessert"], words: ["tiramis", "torta", "cheesecake", "gelato", "dolce", "cannol", "brownie", "crostata", "panna cotta", "biscott"] },
  colazione: { emoji: "☕", icon: "coffee", it: "Colazione", en: "Breakfast", tags: [], words: ["colazione", "cornetto", "brioche", "pancake", "porridge", "yogurt", "granola"] },
  brunch: { emoji: "🥞", icon: "pancakes", it: "Brunch", en: "Brunch", tags: ["aesthetic"], words: ["brunch", "pancake", "avocado toast", "benedict"] },
};
const loveList = (values) => values.map((value) => ({ value, ...LOVE_ITEMS[value] }));
const LOVES_HOME = loveList(["pasta", "pizza", "riso", "carne", "pesce", "verdure", "legumi", "zuppe", "uova", "insalate", "burger", "panini", "poke", "asiatico", "indiano", "messicano", "tagliere", "dolci"]);
const LOVES_OUT = loveList(["pizza", "pasta", "sushi", "burger", "carne", "pesce", "riso", "poke", "asiatico", "indiano", "messicano", "mediorientale", "panini", "fritti", "tagliere", "insalate", "dolci", "brunch"]);
const LOVES_MIX = loveList(["pizza", "pasta", "riso", "sushi", "burger", "carne", "pesce", "poke", "asiatico", "indiano", "messicano", "mediorientale", "panini", "fritti", "tagliere", "insalate", "verdure", "legumi", "zuppe", "uova", "dolci", "brunch"]);
const ALL_LOVES = loveList(Object.keys(LOVE_ITEMS));

export function getAllLoveOptions() {
  return ALL_LOVES;
}

// Follow-ups on what you love: every category has its own (id "f_<category>").
// The first ones you picked get asked.
const FOLLOW_UP_GROUPS = Object.keys(LOVE_ITEMS);
function followUpGroups(a) {
  const loves = Array.isArray(a.loves) ? a.loves : [];
  return loves.filter((value) => FOLLOW_UP_GROUPS.includes(value)).slice(0, a.where === "mix" ? 2 : 3);
}
const asksFollowUp = (group) => (a) => followUpGroups(a).includes(group);

const FOLLOW_UP_IDS = FOLLOW_UP_GROUPS.map((group) => `f_${group}`);
const isBasicCook = (a) => a.cookLevel === "basics" || a.cookLevel === "recipes";

export const FOOD_PROFILE_QUESTIONS = [
  {
    id: "where",
    type: "single",
    accent: "#FF7A1A",
    it: { title: "La sera, di solito, come mangi?" },
    en: { title: "In the evening, how do you usually eat?" },
    options: [
      { value: "out", emoji: "🍽️", icon: "eat_out", color: "#E64646", it: "Fuori o delivery", en: "Out or delivery", sub: { it: "A casa si cucina poco", en: "Not much cooking at home" }, short: { it: "Fuori o delivery", en: "Out or delivery" } },
      { value: "cook", emoji: "🍳", icon: "home_cook", color: "#FFB020", it: "Cucino io", en: "I cook", sub: { it: "Quasi tutte le sere", en: "Most evenings" }, short: { it: "Cucini tu", en: "You cook" } },
      { value: "mix", emoji: "🔀", icon: "mix_meals", color: "#2BD36B", it: "Un po' e un po'", en: "A bit of everything", sub: { it: "Cucino, ordino, esco", en: "I cook, order, go out" }, short: { it: "Un po' e un po'", en: "A bit of everything" } },
    ],
  },
  {
    id: "loves",
    type: "photos",
    min: 2,
    accent: "#FF4D5E",
    weight: { tag: 2.5, word: 4 },
    it: {
      title: "Cosa mangeresti sempre?",
      hint: (a) => (a.where === "out" ? "Quello che scegli quando esci o ordini. Almeno due." : a.where === "mix" ? "A casa o fuori, non importa. Almeno due." : "I piatti di casa che ami. Almeno due."),
    },
    en: {
      title: "What could you eat forever?",
      hint: (a) => (a.where === "out" ? "What you pick when you go out or order. At least two." : a.where === "mix" ? "Home or out, doesn't matter. At least two." : "The home dishes you love. At least two."),
    },
    options: (a) => (a.where === "out" ? LOVES_OUT : a.where === "mix" ? LOVES_MIX : LOVES_HOME),
  },
  {
    id: "f_pizza",
    type: "multi",
    min: 1,
    when: asksFollowUp("pizza"),
    accent: "#FF4D5E",
    weight: { tag: 2, word: 3 },
    it: { title: "Che pizza?", hint: "Anche più di una." },
    en: { title: "What kind of pizza?", hint: "Pick as many as you like." },
    options: [
      { value: "napoletana", emoji: "🍕", icon: "pizza_napoletana", it: "Napoletana", en: "Neapolitan", short: { it: "Pizza napoletana", en: "Neapolitan pizza" }, words: ["napoletana", "margherita", "bufala"] },
      { value: "bassa", emoji: "🍕", icon: "pizza_bassa", it: "Bassa e croccante", en: "Thin and crispy", short: { it: "Pizza bassa", en: "Thin pizza" }, words: ["romana", "bassa", "croccante"] },
      { value: "taglio", emoji: "🍕", icon: "pizza_taglio", it: "Al taglio", en: "By the slice", short: { it: "Pizza al taglio", en: "Pizza by the slice" }, tags: ["quick"], words: ["al taglio", "trancio"] },
      { value: "gourmet", emoji: "🍕", icon: "pizza_gourmet", it: "Gourmet", en: "Gourmet", short: { it: "Pizza gourmet", en: "Gourmet pizza" }, tags: ["gourmet"], budget: 3 },
    ],
  },
  {
    id: "f_sushi",
    type: "multi",
    min: 1,
    when: asksFollowUp("sushi"),
    accent: "#FF6FA5",
    weight: { tag: 2, word: 3 },
    it: { title: "Che sushi?", hint: "Anche più di una." },
    en: { title: "What kind of sushi?", hint: "Pick as many as you like." },
    options: [
      { value: "ayce", emoji: "🍣", icon: "sushi_ayce", it: "All you can eat", en: "All you can eat", short: { it: "Sushi all you can eat", en: "All-you-can-eat sushi" }, tags: ["budget"], words: ["uramaki", "roll", "nigiri"], budget: 2 },
      { value: "good", emoji: "🍣", icon: "nigiri", it: "Ristorante giapponese", en: "Japanese restaurant", short: { it: "Giapponese buono", en: "Good Japanese" }, tags: ["gourmet"], words: ["sashimi", "nigiri", "omakase"], budget: 3 },
      { value: "takeaway", emoji: "🥡", icon: "takeout", it: "Da asporto", en: "Takeaway", short: { it: "Sushi da asporto", en: "Takeaway sushi" }, tags: ["delivery"] },
    ],
  },
  {
    id: "f_pasta",
    type: "multi",
    min: 1,
    when: asksFollowUp("pasta"),
    accent: "#FFB020",
    weight: { tag: 2, word: 3 },
    it: { title: "Che pasta?", hint: "Anche più di una." },
    en: { title: "What kind of pasta?", hint: "Pick as many as you like." },
    options: [
      { value: "classics", emoji: "🍝", icon: "pasta", it: "Carbonara, amatriciana, cacio e pepe", en: "Carbonara, amatriciana, cacio e pepe", short: { it: "Pasta romana", en: "Roman pasta" }, tags: ["comfort", "italian"], words: ["carbonara", "amatriciana", "cacio e pepe", "gricia"] },
      { value: "tomato", emoji: "🍅", icon: "tomato", it: "Al pomodoro", en: "Tomato sauce", short: { it: "Pasta al pomodoro", en: "Tomato pasta" }, tags: ["italian"], words: ["pomodoro", "sugo", "arrabbiata", "norma"] },
      { value: "ragu", emoji: "🍝", icon: "ragu", it: "Al ragù", en: "Ragù", short: { it: "Pasta al ragù", en: "Ragù pasta" }, tags: ["comfort"], words: ["rag\u00f9", "ragu", "bolognese"] },
      { value: "fish", emoji: "🦐", icon: "pasta_mare", it: "Di pesce", en: "Seafood", short: { it: "Pasta di pesce", en: "Seafood pasta" }, tags: ["seafood"], words: ["vongole", "scoglio", "gamber", "tonno", "cozze"] },
      { value: "pesto", emoji: "🌿", icon: "basil", it: "Al pesto o con le verdure", en: "Pesto or vegetables", short: { it: "Pasta al pesto", en: "Pesto pasta" }, tags: ["fresh"], words: ["pesto", "zucchin", "verdure"] },
      { value: "fresh", icon: "ravioli", it: "Fresca, ripiena, gnocchi", en: "Fresh, filled, gnocchi", short: { it: "Pasta fresca", en: "Fresh pasta" }, tags: ["italian"], words: ["tortellini", "ravioli", "gnocchi", "agnolotti", "cappelletti", "tortelli", "pici", "tagliatell", "fresca"] },
      { value: "baked", emoji: "🍝", icon: "lasagne", it: "Al forno, lasagne", en: "Baked, lasagne", short: { it: "Pasta al forno", en: "Baked pasta" }, tags: ["comfort"], words: ["lasagn", "al forno", "cannelloni"] },
    ],
  },
  {
    id: "f_carne",
    type: "multi",
    min: 1,
    when: asksFollowUp("carne"),
    accent: "#FF4D5E",
    weight: { tag: 2, word: 3 },
    it: { title: "Che carne?", hint: "Anche più di una." },
    en: { title: "What kind of meat?", hint: "Pick as many as you like." },
    options: [
      { value: "steak", emoji: "🥩", icon: "steak", it: "Bistecca e tagliata", en: "Steak", sub: { it: "Costata, fiorentina, filetto", en: "Rib-eye, T-bone, fillet" }, short: { it: "Bistecca", en: "Steak" }, tags: ["high protein"], words: ["bistecca", "tagliata", "fiorentina", "costata", "filetto", "entrecôte", "steak"] },
      { value: "chicken", emoji: "🍗", icon: "drumstick", it: "Pollo, in tutti i modi", en: "Chicken, any way", sub: { it: "Arrosto, fritto, all'arancia", en: "Roast, fried, orange chicken" }, short: { it: "Pollo", en: "Chicken" }, tags: ["high protein"], words: ["pollo", "chicken", "nugget", "alette", "wings", "tacchino", "tikka", "teriyaki"] },
      { value: "minced", emoji: "🍔", icon: "patty", it: "Hamburger e polpette", en: "Burgers and meatballs", sub: { it: "Anche al piatto, con il contorno", en: "Also on a plate, with a side" }, short: { it: "Hamburger e polpette", en: "Burgers & meatballs" }, words: ["hamburger", "burger", "polpett", "meatball", "svizzera", "polpettone", "kofta"] },
      { value: "bbq", emoji: "🔥", icon: "grill", it: "Barbecue", en: "Barbecue", sub: { it: "Costine, salsicce, grigliate", en: "Ribs, sausages, grills" }, short: { it: "Barbecue", en: "Barbecue" }, words: ["costine", "ribs", "salsiccia", "grigliat", "barbecue", "bbq", "pulled pork", "arrosticin", "brisket", "wurstel"] },
      { value: "raw", emoji: "🥩", icon: "tartare", it: "Tartare e carpaccio", en: "Tartare and carpaccio", sub: { it: "Carne cruda, battuta al coltello", en: "Raw, hand-chopped beef" }, short: { it: "Tartare", en: "Tartare" }, words: ["tartare", "carpaccio", "battuta", "crudo di manzo"] },
    ],
  },
  {
    id: "f_pesce",
    type: "multi",
    min: 1,
    when: asksFollowUp("pesce"),
    accent: "#3FB5FF",
    weight: { tag: 2, word: 3 },
    it: { title: "Che pesce?", hint: "Anche più di una." },
    en: { title: "What kind of fish?", hint: "Pick as many as you like." },
    options: [
      { value: "raw", icon: "oyster", it: "Crudo", en: "Raw", sub: { it: "Tartare, carpaccio, ostriche", en: "Tartare, carpaccio, oysters" }, short: { it: "Pesce crudo", en: "Raw fish" }, words: ["crudo", "tartare", "carpaccio", "ostrich", "sashimi", "cruditè"] },
      { value: "cooked", icon: "fish_grill", it: "Al forno o alla griglia", en: "Baked or grilled", sub: { it: "Orata, branzino, salmone, spada", en: "Sea bream, sea bass, salmon, swordfish" }, short: { it: "Pesce alla griglia", en: "Grilled fish" }, tags: ["light"], words: ["al forno", "griglia", "salmone", "orata", "branzino", "spada", "polpo", "baccalà"] },
      { value: "fried", icon: "fritto_misto", it: "Fritto", en: "Fried", sub: { it: "Calamari, gamberi, frittura mista", en: "Squid, prawns, mixed fry" }, short: { it: "Frittura di pesce", en: "Fried fish" }, tags: ["fried"], words: ["fritto", "frittura", "calamar", "fish and chips"] },
      { value: "pasta", icon: "pasta_mare", it: "Pasta e risotto di mare", en: "Seafood pasta and risotto", sub: { it: "Vongole, scoglio, risotto alla pescatora", en: "Clams, seafood, pescatora" }, short: { it: "Primi di mare", en: "Seafood pasta" }, words: ["vongole", "scoglio", "pescatora", "allo scoglio", "ai frutti di mare"] },
      { value: "shell", icon: "mussels", it: "Cozze, vongole, crostacei", en: "Mussels, clams, shellfish", sub: { it: "Impepata, gamberoni, astice", en: "Mussels, king prawns, lobster" }, short: { it: "Frutti di mare", en: "Shellfish" }, tags: ["seafood"], words: ["cozze", "impepata", "vongole", "gamberon", "scampi", "astice", "aragosta", "crostacei"] },
    ],
  },
  {
    id: "f_burger",
    type: "multi",
    min: 1,
    when: asksFollowUp("burger"),
    accent: "#FF7A1A",
    weight: { tag: 2, word: 3 },
    it: { title: "Che burger?", hint: "Anche più di una." },
    en: { title: "What kind of burger?", hint: "Pick as many as you like." },
    options: [
      { value: "classic", emoji: "🍔", icon: "burger", it: "Classico", en: "Classic", short: { it: "Burger classico", en: "Classic burger" }, tags: ["american"], words: ["cheeseburger", "bacon", "classic"] },
      { value: "smash", emoji: "🍔", icon: "smash", it: "Smash", en: "Smash", short: { it: "Smash burger", en: "Smash burger" }, tags: ["fast food"], words: ["smash"] },
      { value: "gourmet", emoji: "🍔", icon: "burger_gourmet", it: "Gourmet", en: "Gourmet", short: { it: "Burger gourmet", en: "Gourmet burger" }, tags: ["gourmet"], words: ["wagyu", "chianina", "angus"], budget: 3 },
      { value: "veg", emoji: "🌱", icon: "burger_veg", it: "Vegetariano", en: "Vegetarian", short: { it: "Burger veg", en: "Veggie burger" }, tags: ["veg"], words: ["veg", "vegetarian", "plant"] },
    ],
  },
  {
    id: "f_riso",
    type: "multi",
    min: 1,
    when: asksFollowUp("riso"),
    accent: "#FFB020",
    weight: { tag: 2, word: 3 },
    it: { title: "Che riso?", hint: "Anche più di una." },
    en: { title: "What kind of rice?", hint: "Pick as many as you like." },
    options: [
      { value: "risotto", icon: "risotto", it: "Risotto", en: "Risotto", words: ["risotto"] },
      { value: "fried", icon: "fried_rice", it: "Riso saltato, alla cantonese", en: "Fried rice", short: { it: "Riso saltato", en: "Fried rice" }, tags: ["asian"], words: ["riso saltato", "cantonese", "fried rice", "nasi goreng", "riso al wok"] },
      { value: "paella", icon: "paella", it: "Paella", en: "Paella", words: ["paella"] },
      { value: "curry", icon: "biryani", it: "Con curry o biryani", en: "With curry or biryani", short: { it: "Riso e curry", en: "Rice & curry" }, tags: ["ethnic"], words: ["curry", "biryani", "riso basmati"] },
      { value: "salad", icon: "rice_salad", it: "Insalata di riso", en: "Rice salad", tags: ["fresh"], words: ["insalata di riso"] },
    ],
  },
  {
    id: "f_poke",
    type: "multi",
    min: 1,
    when: asksFollowUp("poke"),
    accent: "#2BD36B",
    weight: { tag: 2, word: 3 },
    it: { title: "Poke con cosa?", hint: "Anche più di una." },
    en: { title: "Poke with what?", hint: "Pick as many as you like." },
    options: [
      { value: "salmon", icon: "salmon", it: "Salmone", en: "Salmon", short: { it: "Poke al salmone", en: "Salmon poke" }, words: ["salmone", "salmon"] },
      { value: "tuna", icon: "tuna", it: "Tonno", en: "Tuna", short: { it: "Poke al tonno", en: "Tuna poke" }, words: ["tonno", "tuna"] },
      { value: "chicken", icon: "drumstick", it: "Pollo", en: "Chicken", short: { it: "Poke al pollo", en: "Chicken poke" }, tags: ["high protein"], words: ["pollo", "chicken"] },
      { value: "veg", icon: "avocado", it: "Veg, con tofu o avocado", en: "Veg, tofu or avocado", short: { it: "Poke veg", en: "Veggie poke" }, tags: ["veg"], words: ["tofu", "veg", "avocado", "edamame"] },
    ],
  },
  {
    id: "f_insalate",
    type: "multi",
    min: 1,
    when: asksFollowUp("insalate"),
    accent: "#2BD36B",
    weight: { tag: 2, word: 3 },
    it: { title: "Che insalata?", hint: "Anche più di una." },
    en: { title: "What kind of salad?", hint: "Pick as many as you like." },
    options: [
      { value: "big", icon: "salad", it: "Insalatona da piatto unico", en: "A full-meal salad", sub: { it: "Con pollo, tonno, uova…", en: "With chicken, tuna, eggs…" }, short: { it: "Insalatone", en: "Big salads" }, tags: ["fit"], words: ["insalatona", "bowl", "pollo", "tonno", "uova"] },
      { value: "caesar", icon: "caesar", it: "Caesar salad", en: "Caesar salad", words: ["caesar"] },
      { value: "caprese", icon: "caprese", it: "Caprese", en: "Caprese", words: ["caprese", "mozzarella e pomodoro", "burrata"] },
      { value: "cold", icon: "rice_salad", it: "Insalata di riso o pasta fredda", en: "Rice salad or cold pasta", short: { it: "Insalate di riso e pasta", en: "Rice & pasta salads" }, words: ["insalata di riso", "pasta fredda", "insalata di pasta", "farro"] },
    ],
  },
  {
    id: "f_verdure",
    type: "multi",
    min: 1,
    when: asksFollowUp("verdure"),
    accent: "#2BD36B",
    weight: { tag: 2, word: 3 },
    it: { title: "Che verdure?", hint: "Anche più di una." },
    en: { title: "What kind of vegetables?", hint: "Pick as many as you like." },
    options: [
      { value: "grill", icon: "veg_grill", it: "Grigliate o al forno", en: "Grilled or roasted", short: { it: "Verdure grigliate", en: "Grilled veg" }, words: ["grigliat", "al forno", "arrost", "gratinat"] },
      { value: "parmigiana", icon: "parmigiana", it: "Parmigiana", en: "Parmigiana", tags: ["comfort"], words: ["parmigiana"] },
      { value: "stuffed", icon: "pepper", it: "Ripiene", en: "Stuffed", short: { it: "Verdure ripiene", en: "Stuffed veg" }, words: ["ripien", "farcit"] },
      { value: "pan", icon: "wok_veg", it: "Saltate in padella o al wok", en: "Stir-fried", short: { it: "Verdure saltate", en: "Stir-fried veg" }, words: ["saltat", "padella", "wok", "trifolat"] },
    ],
  },
  {
    id: "f_legumi",
    type: "multi",
    min: 1,
    when: asksFollowUp("legumi"),
    accent: "#FFB020",
    weight: { tag: 2, word: 3 },
    it: { title: "Legumi: come li mangi?", hint: "Anche più di una." },
    en: { title: "Legumes: how do you eat them?", hint: "Pick as many as you like." },
    options: [
      { value: "pasta", icon: "bean_soup", it: "Pasta e fagioli, pasta e ceci", en: "Pasta with beans", short: { it: "Pasta e legumi", en: "Pasta & beans" }, tags: ["comfort"], words: ["pasta e fagioli", "pasta e ceci", "pasta e lenticchie", "pasta e piselli"] },
      { value: "hummus", icon: "falafel", it: "Hummus e falafel", en: "Hummus and falafel", words: ["hummus", "falafel"] },
      { value: "chili", icon: "chili", it: "Chili e burger di legumi", en: "Chili and bean burgers", short: { it: "Chili", en: "Chili" }, words: ["chili", "burger di ceci", "burger di legumi", "burger vegetal"] },
      { value: "salad", icon: "beans", it: "In insalata", en: "In salads", short: { it: "Legumi in insalata", en: "Bean salads" }, tags: ["fresh"], words: ["insalata di ceci", "insalata di fagioli", "insalata di lenticchie", "insalata di legumi"] },
    ],
  },
  {
    id: "f_zuppe",
    type: "multi",
    min: 1,
    when: asksFollowUp("zuppe"),
    accent: "#FFB020",
    weight: { tag: 2, word: 3 },
    it: { title: "Che zuppe?", hint: "Anche più di una." },
    en: { title: "What kind of soup?", hint: "Pick as many as you like." },
    options: [
      { value: "veg", icon: "veg_soup", it: "Minestrone e vellutate", en: "Minestrone and creamy soups", short: { it: "Minestrone e vellutate", en: "Veg soups" }, tags: ["light"], words: ["minestrone", "vellutat", "passato", "crema di"] },
      { value: "broth", icon: "broth", it: "In brodo", en: "In broth", sub: { it: "Tortellini, cappelletti, pastina", en: "Tortellini, cappelletti, pastina" }, short: { it: "Zuppe in brodo", en: "Broths" }, words: ["brodo", "tortellini in brodo", "cappelletti", "pastina"] },
      { value: "beans", icon: "bean_soup", it: "Di legumi", en: "With beans", sub: { it: "Lenticchie, ceci, ribollita", en: "Lentils, chickpeas, ribollita" }, short: { it: "Zuppe di legumi", en: "Bean soups" }, words: ["zuppa di", "lenticchie", "ceci", "fagioli", "ribollita", "farro"] },
      { value: "asian", icon: "ramen", it: "Asiatiche", en: "Asian", sub: { it: "Ramen, pho, miso", en: "Ramen, pho, miso" }, short: { it: "Ramen e zuppe asiatiche", en: "Asian soups" }, tags: ["asian"], words: ["ramen", "pho", "miso", "udon", "tom yum"] },
    ],
  },
  {
    id: "f_uova",
    type: "multi",
    min: 1,
    when: asksFollowUp("uova"),
    accent: "#FFB020",
    weight: { tag: 2, word: 3 },
    it: { title: "Uova: come le vuoi?", hint: "Anche più di una." },
    en: { title: "Eggs: how do you like them?", hint: "Pick as many as you like." },
    options: [
      { value: "fried", icon: "egg", it: "Al tegamino o strapazzate", en: "Fried or scrambled", short: { it: "Uova al tegamino", en: "Fried eggs" }, tags: ["quick"], words: ["tegamino", "strapazzat", "occhio di bue", "scrambled", "fried egg"] },
      { value: "frittata", icon: "frittata", it: "Frittata e omelette", en: "Frittata and omelette", words: ["frittat", "omelette"] },
      { value: "shakshuka", icon: "shakshuka", it: "Shakshuka, uova in purgatorio", en: "Shakshuka", short: { it: "Shakshuka", en: "Shakshuka" }, words: ["shakshuka", "purgatorio"] },
      { value: "benedict", icon: "benedict", it: "Uova Benedict", en: "Eggs Benedict", tags: ["aesthetic"], words: ["benedict", "poché", "pochè"] },
    ],
  },
  {
    id: "f_panini",
    type: "multi",
    min: 1,
    when: asksFollowUp("panini"),
    accent: "#FF7A1A",
    weight: { tag: 2, word: 3 },
    it: { title: "Che panini?", hint: "Anche più di una." },
    en: { title: "What kind of sandwiches?", hint: "Pick as many as you like." },
    options: [
      { value: "panino", icon: "sandwich", it: "Panino farcito", en: "Filled roll", short: { it: "Panini", en: "Sandwiches" }, words: ["panino", "sandwich", "rosetta", "ciabatta"] },
      { value: "schiacciata", icon: "focaccia", it: "Schiacciata e focaccia farcita", en: "Filled focaccia", short: { it: "Schiacciata", en: "Focaccia sandwiches" }, words: ["schiacciata", "focaccia farcita", "focaccia"] },
      { value: "piadina", icon: "piadina", it: "Piadina", en: "Piadina", words: ["piadina", "crescione"] },
      { value: "toast", icon: "toast", it: "Toast e tramezzini", en: "Toasties", short: { it: "Toast", en: "Toasties" }, tags: ["quick"], words: ["toast", "tramezzin", "club sandwich"] },
      { value: "wrap", icon: "wrap", it: "Wrap", en: "Wraps", words: ["wrap"] },
    ],
  },
  {
    id: "f_asiatico",
    type: "multi",
    min: 1,
    when: asksFollowUp("asiatico"),
    accent: "#FF6FA5",
    weight: { tag: 2, word: 3 },
    it: { title: "Che cucina asiatica?", hint: "Anche più di una." },
    en: { title: "Which Asian food?", hint: "Pick as many as you like." },
    options: [
      { value: "chinese", icon: "dumpling", it: "Cinese", en: "Chinese", sub: { it: "Ravioli, involtini, riso alla cantonese", en: "Dumplings, spring rolls, fried rice" }, short: { it: "Cinese", en: "Chinese" }, words: ["ravioli cinesi", "involtin", "cantonese", "dim sum", "anatra", "maiale in agrodolce", "pollo alle mandorle"] },
      { value: "japanese", icon: "ramen", it: "Giapponese, oltre al sushi", en: "Japanese, beyond sushi", sub: { it: "Ramen, udon, gyoza", en: "Ramen, udon, gyoza" }, short: { it: "Ramen e giapponese", en: "Ramen & Japanese" }, words: ["ramen", "udon", "gyoza", "katsu", "donburi", "teriyaki", "okonomiyaki"] },
      { value: "thai", icon: "noodles", it: "Thai", en: "Thai", sub: { it: "Pad thai, curry verde", en: "Pad thai, green curry" }, tags: ["spicy"], words: ["pad thai", "curry verde", "curry rosso", "tom yum", "thai"] },
      { value: "korean", icon: "bibimbap", it: "Coreana", en: "Korean", sub: { it: "Bibimbap, pollo fritto, barbecue", en: "Bibimbap, fried chicken, barbecue" }, short: { it: "Coreano", en: "Korean" }, words: ["bibimbap", "bulgogi", "kimchi", "korean", "coreano", "tteokbokki"] },
    ],
  },
  {
    id: "f_indiano",
    type: "multi",
    min: 1,
    when: asksFollowUp("indiano"),
    accent: "#FF7A1A",
    weight: { tag: 2, word: 3 },
    it: { title: "Indiano: cosa prendi?", hint: "Anche più di una." },
    en: { title: "Indian: what do you get?", hint: "Pick as many as you like." },
    options: [
      { value: "curry", icon: "curry", it: "Curry", en: "Curry", sub: { it: "Tikka masala, korma, butter chicken", en: "Tikka masala, korma, butter chicken" }, words: ["curry", "tikka masala", "korma", "butter chicken", "masala", "vindaloo"] },
      { value: "tandoori", icon: "tandoori", it: "Tandoori", en: "Tandoori", sub: { it: "Pollo cotto nel forno indiano", en: "Chicken from the clay oven" }, words: ["tandoori", "tikka"] },
      { value: "biryani", icon: "biryani", it: "Biryani", en: "Biryani", words: ["biryani", "pulao"] },
      { value: "naan", icon: "naan", it: "Naan e pane indiano", en: "Naan and Indian breads", short: { it: "Naan", en: "Naan" }, words: ["naan", "chapati", "paratha", "samosa", "pakora"] },
    ],
  },
  {
    id: "f_messicano",
    type: "multi",
    min: 1,
    when: asksFollowUp("messicano"),
    accent: "#FF7A1A",
    weight: { tag: 2, word: 3 },
    it: { title: "Messicano: cosa prendi?", hint: "Anche più di una." },
    en: { title: "Mexican: what do you get?", hint: "Pick as many as you like." },
    options: [
      { value: "tacos", icon: "taco", it: "Tacos", en: "Tacos", words: ["taco"] },
      { value: "burrito", icon: "burrito", it: "Burrito e bowl", en: "Burritos and bowls", short: { it: "Burrito", en: "Burritos" }, words: ["burrito", "bowl"] },
      { value: "nachos", icon: "nachos", it: "Nachos", en: "Nachos", words: ["nachos", "guacamole"] },
      { value: "quesadilla", icon: "quesadilla", it: "Quesadilla e fajitas", en: "Quesadillas and fajitas", short: { it: "Quesadilla", en: "Quesadillas" }, words: ["quesadilla", "fajita", "enchilada"] },
    ],
  },
  {
    id: "f_mediorientale",
    type: "multi",
    min: 1,
    when: asksFollowUp("mediorientale"),
    accent: "#FF7A1A",
    weight: { tag: 2, word: 3 },
    it: { title: "Mediorientale: cosa prendi?", hint: "Anche più di una." },
    en: { title: "Middle Eastern: what do you get?", hint: "Pick as many as you like." },
    options: [
      { value: "kebab", icon: "kebab", it: "Kebab e shawarma", en: "Kebab and shawarma", short: { it: "Kebab", en: "Kebab" }, words: ["kebab", "shawarma", "döner", "doner"] },
      { value: "falafel", icon: "falafel", it: "Hummus e falafel", en: "Hummus and falafel", tags: ["veg"], words: ["hummus", "falafel"] },
      { value: "greek", icon: "gyros", it: "Greco: gyros e souvlaki", en: "Greek: gyros and souvlaki", short: { it: "Greco", en: "Greek" }, words: ["gyros", "souvlaki", "pita", "tzatziki", "moussaka"] },
      { value: "meze", icon: "meze", it: "Meze da condividere", en: "Meze to share", short: { it: "Meze", en: "Meze" }, words: ["meze", "baba ganoush", "tabbouleh", "mutabal", "fattoush"] },
    ],
  },
  {
    id: "f_fritti",
    type: "multi",
    min: 1,
    when: asksFollowUp("fritti"),
    accent: "#FFB020",
    weight: { tag: 2, word: 3 },
    it: { title: "Che fritti?", hint: "Anche più di una." },
    en: { title: "What kind of fried food?", hint: "Pick as many as you like." },
    options: [
      { value: "fish", icon: "fritto_misto", it: "Frittura di pesce", en: "Fried seafood", short: { it: "Frittura di pesce", en: "Fried seafood" }, words: ["frittura di pesce", "fritto misto", "calamar", "fish and chips"] },
      { value: "arancini", icon: "arancino", it: "Supplì, arancini, crocchette", en: "Supplì, arancini, croquettes", short: { it: "Supplì e arancini", en: "Supplì & arancini" }, tags: ["italian"], words: ["supplì", "suppli", "arancin", "crocchett", "olive ascolane", "mozzarella in carrozza"] },
      { value: "chicken", icon: "fried_chicken", it: "Pollo fritto", en: "Fried chicken", words: ["pollo fritto", "fried chicken", "nugget", "alette", "wings", "cotoletta"] },
      { value: "fries", icon: "fries", it: "Patatine", en: "Fries", words: ["patatine", "fries", "chips"] },
      { value: "tempura", icon: "tempura", it: "Tempura", en: "Tempura", tags: ["asian"], words: ["tempura"] },
    ],
  },
  {
    id: "f_tagliere",
    type: "multi",
    min: 1,
    when: asksFollowUp("tagliere"),
    accent: "#FF4D5E",
    weight: { tag: 2, word: 3 },
    it: { title: "Sul tagliere cosa non manca?", hint: "Anche più di una." },
    en: { title: "What's always on the board?", hint: "Pick as many as you like." },
    options: [
      { value: "salumi", icon: "salami", it: "Salumi", en: "Cured meats", sub: { it: "Crudo, salame, mortadella", en: "Prosciutto, salami, mortadella" }, words: ["prosciutto", "salame", "mortadella", "bresaola", "speck", "culatello", "salumi"] },
      { value: "cheese", icon: "cheese", it: "Formaggi", en: "Cheese", words: ["formaggi", "pecorino", "parmigiano", "gorgonzola", "taleggio", "caciocavallo"] },
      { value: "burrata", icon: "burrata", it: "Mozzarella e burrata", en: "Mozzarella and burrata", short: { it: "Burrata", en: "Burrata" }, words: ["mozzarella", "burrata", "stracciatella", "bufala"] },
      { value: "wine", icon: "wine", it: "Tagliere misto col vino", en: "Mixed board with wine", short: { it: "Tagliere e vino", en: "Board & wine" }, words: ["tagliere", "aperitivo", "vino", "affettati"] },
    ],
  },
  {
    id: "f_dolci",
    type: "multi",
    min: 1,
    when: asksFollowUp("dolci"),
    accent: "#FF6FA5",
    weight: { tag: 2, word: 3 },
    it: { title: "Che dolci?", hint: "Anche più di una." },
    en: { title: "What kind of desserts?", hint: "Pick as many as you like." },
    options: [
      { value: "spoon", icon: "tiramisu", it: "Al cucchiaio", en: "Spoon desserts", sub: { it: "Tiramisù, panna cotta", en: "Tiramisù, panna cotta" }, short: { it: "Dolci al cucchiaio", en: "Spoon desserts" }, words: ["tiramis", "panna cotta", "mousse", "crème brûlée", "creme brulee", "budino"] },
      { value: "cakes", icon: "cake", it: "Torte e crostate", en: "Cakes and tarts", short: { it: "Torte", en: "Cakes" }, words: ["torta", "crostata", "cheesecake", "ciambella", "plumcake"] },
      { value: "gelato", icon: "gelato", it: "Gelato", en: "Gelato", words: ["gelato", "sorbetto", "semifreddo"] },
      { value: "pastry", icon: "cannolo", it: "Pasticceria", en: "Pastries", sub: { it: "Cannoli, bignè, sfogliatelle", en: "Cannoli, choux, sfogliatelle" }, words: ["cannol", "bignè", "sfogliatell", "babà", "maritozz", "pasticcin"] },
      { value: "chocolate", icon: "chocolate", it: "Cioccolato", en: "Chocolate", words: ["cioccolat", "brownie", "fondente", "nutella", "chocolate"] },
    ],
  },
  {
    id: "f_colazione",
    type: "multi",
    min: 1,
    when: asksFollowUp("colazione"),
    accent: "#FFB020",
    weight: { tag: 2, word: 3 },
    it: { title: "Che colazione?", hint: "Anche più di una." },
    en: { title: "What kind of breakfast?", hint: "Pick as many as you like." },
    options: [
      { value: "sweet", icon: "croissant", it: "Cornetto e cappuccino", en: "Croissant and cappuccino", short: { it: "Cornetto e cappuccino", en: "Croissant & cappuccino" }, words: ["cornetto", "brioche", "croissant", "cappuccino"] },
      { value: "savory", icon: "egg", it: "Salata, con uova o toast", en: "Savoury, eggs or toast", short: { it: "Colazione salata", en: "Savoury breakfast" }, words: ["uova", "toast", "bacon", "salata"] },
      { value: "yogurt", icon: "yogurt", it: "Yogurt e granola", en: "Yogurt and granola", tags: ["fit"], words: ["yogurt", "granola", "porridge", "bowl"] },
      { value: "pancakes", icon: "pancakes", it: "Pancake", en: "Pancakes", words: ["pancake", "waffle", "french toast"] },
    ],
  },
  {
    id: "f_brunch",
    type: "multi",
    min: 1,
    when: asksFollowUp("brunch"),
    accent: "#FF6FA5",
    weight: { tag: 2, word: 3 },
    it: { title: "Brunch: cosa prendi?", hint: "Anche più di una." },
    en: { title: "Brunch: what do you get?", hint: "Pick as many as you like." },
    options: [
      { value: "pancakes", icon: "pancakes", it: "Pancake e french toast", en: "Pancakes and French toast", short: { it: "Pancake", en: "Pancakes" }, words: ["pancake", "french toast", "waffle"] },
      { value: "avocado", icon: "avocado_toast", it: "Avocado toast", en: "Avocado toast", words: ["avocado toast", "avocado"] },
      { value: "benedict", icon: "benedict", it: "Uova Benedict", en: "Eggs Benedict", words: ["benedict", "poché", "pochè"] },
      { value: "bowl", icon: "yogurt", it: "Bowl, yogurt e frutta", en: "Bowls, yogurt and fruit", short: { it: "Bowl", en: "Bowls" }, tags: ["fit"], words: ["bowl", "yogurt", "açaí", "acai", "granola"] },
    ],
  },
  {
    id: "dislikes",
    type: "veto",
    min: 0,
    accent: "#FF3B4E",
    noneLabel: { it: "Mi va bene tutto", en: "I'm fine with everything" },
    it: { title: "Cosa proprio non ti va?", hint: "Quei piatti non te li mostriamo." },
    en: { title: "What do you just not like?", hint: "We won't show you those dishes." },
    options: [
      { value: "mushrooms", emoji: "🍄", icon: "mushroom", it: "Funghi", en: "Mushrooms", block: ["funghi", "porcini", "champignon", "mushroom", "chiodini"] },
      { value: "onion", emoji: "🧅", icon: "onion", it: "Cipolla", en: "Onion", block: ["cipoll", "onion"] },
      { value: "raw_fish", emoji: "🍣", icon: "nigiri", it: "Pesce crudo", en: "Raw fish", block: ["sushi", "sashimi", "nigiri", "uramaki", "poke", "poké", "tartare", "crudo di", "carpaccio di"] },
      { value: "seafood", emoji: "🦐", icon: "shrimp", it: "Frutti di mare", en: "Shellfish", block: ["gamber", "cozze", "vongole", "calamar", "polpo", "frutti di mare", "scampi", "seppi", "shrimp", "astice", "aragost"] },
      { value: "spicy", emoji: "🌶️", icon: "chili", it: "Piccante", en: "Spicy", block: ["piccant", "nduja", "diavola", "jalap", "arrabbiata"], blockTags: ["spicy"] },
      { value: "cheese", emoji: "🧀", icon: "cheese", it: "Formaggi", en: "Cheese", soft: ["formagg", "gorgonzola", "burrata", "parmigian", "pecorino", "cacio", "cheese", "taleggio", "fonduta"] },
      { value: "lactose", emoji: "🥛", icon: "milk", it: "Lattosio", en: "Lactose", soft: ["panna", "mozzarella", "burrata", "ricotta", "mascarpone", "besciamella", "latte", "cream"] },
      { value: "eggplant", emoji: "🍆", icon: "eggplant", it: "Melanzane", en: "Aubergine", block: ["melanzan", "parmigiana", "norma", "eggplant", "aubergine"] },
      { value: "peppers", emoji: "🫑", icon: "pepper", it: "Peperoni", en: "Peppers", block: ["peperoni", "peperone", "peperonata"] },
      { value: "olives", emoji: "🫒", icon: "olive", it: "Olive", en: "Olives", block: ["olive"] },
      { value: "fish", emoji: "🐟", icon: "fish", it: "Pesce in generale", en: "Fish in general", block: ["pesce", "tonno", "salmone", "branzino", "orata", "merluzzo", "baccalà", "acciugh", "alici", "sushi", "sashimi", "nigiri"], blockTags: ["seafood"] },
      { value: "salad", emoji: "🥗", icon: "salad", it: "Insalata", en: "Salad", block: ["insalat", "salad", "caesar", "rucola"] },
      { value: "veg", emoji: "🥦", icon: "broccoli", it: "Verdure", en: "Vegetables", block: ["verdur", "zucchin", "broccoli", "spinaci", "cavol", "carciof", "asparag", "bietol", "cavolfior", "fagiolin"] },
      { value: "legumes", emoji: "🫘", icon: "beans", it: "Legumi", en: "Legumes", block: ["ceci", "lenticchi", "fagioli", "piselli", "hummus", "falafel", "legumi"] },
      { value: "eggs", emoji: "🥚", icon: "egg", it: "Uova", en: "Eggs", block: ["uova", "uovo", "frittat", "omelette", "carbonara", "shakshuka", "egg"] },
      { value: "garlic", emoji: "🧄", icon: "garlic", it: "Aglio", en: "Garlic", block: ["aglio", "garlic", "aioli"] },
      { value: "tomato", emoji: "🍅", icon: "tomato", it: "Pomodoro crudo", en: "Raw tomato", soft: ["pomodor", "pachino", "caprese", "bruschett", "tomato"] },
      { value: "avocado", emoji: "🥑", icon: "avocado", it: "Avocado", en: "Avocado", block: ["avocado", "guacamole"] },
      { value: "coriander", emoji: "🌿", icon: "herb", it: "Coriandolo", en: "Coriander", block: ["coriandol", "cilantro", "coriander"] },
      { value: "meat", emoji: "🥩", icon: "steak", it: "Carne, non la mangio", en: "Meat, I don't eat it", block: "MEAT" },
    ],
  },
  {
    id: "cookLevel",
    type: "single",
    when: cooks,
    accent: "#FFB020",
    it: { title: (a) => (a.where === "cook" ? "Visto che cucini tu: come te la cavi?" : "Quando cucini, come te la cavi?") },
    en: { title: (a) => (a.where === "cook" ? "Since you cook: how good are you?" : "When you cook, how good are you?") },
    options: [
      { value: "basics", emoji: "🥚", icon: "egg", color: "#FFD23F", it: "Le basi", en: "The basics", sub: { it: "Pasta, uova, qualcosa in padella", en: "Pasta, eggs, something in a pan" }, short: { it: "Cucina base", en: "Basic cook" } },
      { value: "recipes", emoji: "📖", icon: "book", color: "#FFB020", it: "Me la cavo", en: "I get by", sub: { it: "Seguo le ricette e vengono bene", en: "I follow recipes and they come out well" }, short: { it: "Te la cavi", en: "You get by" } },
      { value: "good", emoji: "👨‍🍳", icon: "chef_hat", color: "#FF7A1A", it: "Sono bravo", en: "I'm good", sub: { it: "Improvviso con quello che c'è", en: "I improvise with what's there" }, short: { it: "Cuoco bravo", en: "Good cook" } },
      { value: "passion", emoji: "🔥", icon: "flame", color: "#FF4D5E", it: "È la mia passione", en: "It's my passion", sub: { it: "Passo ore in cucina, volentieri", en: "I happily spend hours cooking" }, short: { it: "Cucina per passione", en: "Cooks for passion" } },
    ],
  },
  {
    id: "needs",
    type: "grid",
    min: 1,
    max: 3,
    when: (a) => cooks(a) && Boolean(a.cookLevel),
    accent: "#FFD23F",
    weight: { tag: 1.5, word: 2 },
    it: {
      title: (a) => (isBasicCook(a) ? "Cosa ti renderebbe la vita più facile?" : "Quando hai tempo, cosa ti piace cucinare?"),
      hint: "Fino a tre.",
    },
    en: {
      title: (a) => (isBasicCook(a) ? "What would make cooking easier for you?" : "When you have time, what do you like to cook?"),
      hint: "Up to three.",
    },
    options: (a) =>
      isBasicCook(a)
        ? [
            { value: "n_quick", emoji: "⏱️", icon: "stopwatch", it: "Cene in 15 minuti", en: "15-minute dinners", tags: ["quick", "easy"] },
            { value: "n_few", emoji: "🧺", icon: "basket", it: "Pochi ingredienti", en: "Few ingredients", tags: ["easy", "budget"] },
            { value: "n_fridge", emoji: "🧊", icon: "fridge", it: "Usare quello che ho in frigo", en: "Using what's in the fridge", tags: ["easy", "budget"] },
            { value: "n_healthy", emoji: "🥗", icon: "salad", it: "Sano ma saporito", en: "Healthy but tasty", tags: ["fit", "light"] },
            { value: "n_airfryer", emoji: "🍟", icon: "airfryer", it: "Friggitrice ad aria", en: "Air fryer", tags: ["quick"], words: ["friggitrice", "air fryer", "airfryer"] },
            { value: "n_ideas", emoji: "💡", icon: "bulb", it: "Idee nuove, basta solite cose", en: "New ideas, not the usual", tags: ["ethnic"] },
          ]
        : [
            { value: "c_classics", emoji: "🍝", icon: "pasta", it: "I classici della tradizione", en: "Traditional classics", tags: ["italian", "comfort"] },
            { value: "c_fish", emoji: "🐟", icon: "fish", it: "Pesce", en: "Fish", tags: ["seafood"] },
            { value: "c_meat", emoji: "🍖", icon: "steak", it: "Carne, al forno o alla griglia", en: "Meat, roasted or grilled", tags: ["high protein"], words: ["arrosto", "brasato", "griglia", "costine", "stinco"] },
            { value: "c_dough", emoji: "🍞", icon: "bread", it: "Pane, pizza e lievitati", en: "Bread, pizza & doughs", words: ["pane", "pizza", "focaccia", "brioche", "lievit"] },
            { value: "c_dessert", emoji: "🍰", icon: "cake", it: "Dolci", en: "Desserts", tags: ["dessert"] },
            { value: "c_world", emoji: "🌍", icon: "globe", it: "Piatti di altri paesi", en: "Dishes from other countries", tags: ["ethnic", "asian"] },
          ],
  },
  {
    id: "places",
    type: "grid",
    columns: 3,
    min: 1,
    when: goesOut,
    accent: "#3FB5FF",
    weight: { tag: 1.5, word: 2.5 },
    it: { title: (a) => (a.where === "out" ? "Dove ti trovi più spesso?" : "E quando esci o ordini, dove vai?"), hint: "Tutti quelli che valgono." },
    en: { title: (a) => (a.where === "out" ? "Where do you end up most often?" : "And when you go out or order, where?"), hint: "All that apply." },
    options: [
      { value: "pizzeria", emoji: "🍕", icon: "pizza_napoletana", it: "Pizzeria", en: "Pizzeria", words: ["pizza"] },
      { value: "trattoria", emoji: "🍷", icon: "wine", it: "Trattoria", en: "Trattoria", tags: ["comfort", "italian"] },
      { value: "seafood", emoji: "🐟", icon: "fish", it: "Ristorante di pesce", en: "Seafood restaurant", tags: ["seafood"] },
      { value: "sushi", emoji: "🍣", icon: "maki", it: "Giapponese", en: "Japanese", words: ["sushi", "uramaki", "nigiri", "ramen"] },
      { value: "chinese", emoji: "🥡", icon: "takeout", it: "Cinese", en: "Chinese", words: ["ravioli cinesi", "cantonese", "involtin", "dim sum", "anatra"], tags: ["asian"] },
      { value: "indian", emoji: "🍛", icon: "curry", it: "Indiano", en: "Indian", words: ["curry", "tikka", "naan", "masala"] },
      { value: "mexican", emoji: "🌮", icon: "taco", it: "Messicano", en: "Mexican", words: ["taco", "burrito", "nachos"] },
      { value: "burger", emoji: "🍔", icon: "burger", it: "Burger", en: "Burgers", words: ["burger"] },
      { value: "steakhouse", emoji: "🥩", icon: "steak", it: "Steakhouse", en: "Steakhouse", tags: ["high protein"], words: ["bistecca", "tagliata", "fiorentina", "costata", "griglia"] },
      { value: "poke", emoji: "🥗", icon: "poke", it: "Poke", en: "Poke", words: ["poke", "poké"] },
      { value: "street", emoji: "🌯", icon: "wrap", it: "Street food", en: "Street food", tags: ["fast food"], words: ["panino", "piadina", "kebab", "arancin", "supplì"] },
      { value: "fastfood", emoji: "🍟", icon: "fries", it: "Fast food", en: "Fast food", tags: ["fast food", "cheat"], budget: 1 },
      { value: "aperitivo", emoji: "🍹", icon: "spritz", it: "Aperitivo", en: "Aperitivo", words: ["aperitiv", "tagliere", "spritz"] },
      { value: "brunch", emoji: "🥞", icon: "pancakes", it: "Brunch", en: "Brunch", words: ["brunch", "pancake", "avocado toast"] },
      { value: "pastry", emoji: "🍦", icon: "gelato", it: "Pasticceria e gelateria", en: "Pastry & gelato", tags: ["dessert"] },
      { value: "fine", emoji: "🥂", icon: "cloche", it: "Alta cucina", en: "Fine dining", tags: ["fancy", "gourmet"], budget: 4 },
      { value: "delivery", emoji: "🛵", icon: "scooter", it: "Delivery", en: "Delivery", tags: ["delivery"] },
    ],
  },
  {
    id: "budget",
    type: "single",
    when: (a) => goesOut(a) && Array.isArray(a.places) && a.places.length > 0 && !onlyDelivery(a),
    accent: "#2BD36B",
    it: { title: "Per una cena fuori, di solito…" },
    en: { title: "For a dinner out, you usually…" },
    options: [
      { value: "cheap", emoji: "💶", icon: "euro1", color: "#2BD36B", it: "Spendo poco", en: "I spend little", short: { it: "Spendi poco", en: "Spends little" }, tags: ["budget"], budget: 1 },
      { value: "fair", emoji: "💶", icon: "euro2", color: "#FFB020", it: "Spendo il giusto", en: "I spend a fair amount", short: { it: "Spendi il giusto", en: "Fair spend" }, budget: 2 },
      { value: "treat", emoji: "💶", icon: "euro3", color: "#8E7CFF", it: "Spendo anche tanto", en: "I can spend a lot", short: { it: "Spendi anche tanto", en: "Spends a lot" }, tags: ["premium"], budget: 4 },
    ],
  },
  {
    id: "city",
    type: "city",
    when: (a) => goesOut(a) && Array.isArray(a.places) && a.places.length > 0,
    accent: "#3FB5FF",
    it: { title: "In che città mangi di solito?", hint: "Per mostrarti posti vicini. Facoltativo.", placeholder: "Un'altra città" },
    en: { title: "Which city do you usually eat in?", hint: "To show you places nearby. Optional.", placeholder: "Another city" },
  },
  {
    id: "goal",
    type: "grid",
    min: 1,
    max: 2,
    accent: "#2BD36B",
    weight: { tag: 3, word: 0 },
    it: { title: "Ultima: in questo periodo, a tavola vuoi…", hint: "Una o due." },
    en: { title: "Last one: right now, at the table you want…", hint: "One or two." },
    options: [
      { value: "light", emoji: "🥗", icon: "salad", it: "Mangiare più leggero", en: "To eat lighter", tags: ["fit", "light", "fresh"] },
      { value: "protein", emoji: "💪", icon: "dumbbell", it: "Più proteine", en: "More protein", tags: ["high protein"] },
      { value: "budget", emoji: "💸", icon: "coin", it: "Spendere meno", en: "To spend less", tags: ["budget"] },
      { value: "fast", emoji: "⏱️", icon: "stopwatch", it: "Fare prima", en: "To be quicker", tags: ["quick", "easy"] },
      { value: "discover", emoji: "🧭", icon: "compass", it: "Provare cose nuove", en: "To try new things", tags: ["ethnic", "gourmet"] },
      { value: "comfort", emoji: "🍲", icon: "comfort", it: "Comfort food", en: "Comfort food", tags: ["comfort", "cheat"] },
    ],
  },
];

const resolve = (value, answers) => (typeof value === "function" ? value(answers) : value);

// The questions to ask for these answers, with titles and options worked out.
export function getVisibleQuestions(answers = {}) {
  return FOOD_PROFILE_QUESTIONS.filter((question) => !question.when || question.when(answers)).map((question) => ({
    ...question,
    options: resolve(question.options, answers),
    it: { ...question.it, title: resolve(question.it.title, answers), hint: resolve(question.it.hint, answers) },
    en: { ...question.en, title: resolve(question.en.title, answers), hint: resolve(question.en.hint, answers) },
  }));
}

// Keeps only answers that still belong to the questions shown (e.g. after changing an
// earlier answer that swapped the options of a later question).
export function cleanFoodProfileAnswers(answers = {}) {
  const visible = getVisibleQuestions(answers);
  const out = {};
  visible.forEach((question) => {
    const value = answers[question.id];
    if (value === undefined) return;
    if (!question.options) {
      out[question.id] = value;
      return;
    }
    const valid = new Set(question.options.map((option) => option.value));
    if (Array.isArray(value)) out[question.id] = value.filter((item) => valid.has(item));
    else if (valid.has(value)) out[question.id] = value;
  });
  return out;
}

// Short chips for the profile that builds up while answering.
export function getProfileChips(answers = {}, language = "it") {
  const lang = language === "it" ? "it" : "en";
  const chips = [];
  getVisibleQuestions(answers).forEach((question) => {
    const value = answers[question.id];
    if (value === undefined || value === "" || !question.options) {
      if (question.id === "city" && value) chips.push({ key: "city", emoji: "📍", icon: "pin", label: value });
      return;
    }
    const values = Array.isArray(value) ? value : [value];
    values.forEach((item) => {
      const option = question.options.find((entry) => entry.value === item);
      if (!option) return;
      chips.push({
        key: `${question.id}:${item}`,
        emoji: option.emoji,
        icon: option.icon,
        label: question.id === "dislikes" ? `${lang === "it" ? "No" : "No"} ${option[lang].toLowerCase()}` : option.short?.[lang] || option[lang],
        negative: question.id === "dislikes",
      });
    });
  });
  return chips;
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
const MEAT_WORDS = ["carne", "manzo", "pollo", "maiale", "salsiccia", "guanciale", "pancetta", "bacon", "burger", "beef", "chicken", "pork", "kebab", "prosciutto", "speck", "salame", "bresaola", "ragù", "ragu", "carbonara", "amatriciana", "wurstel", "hot dog", "ribs", "wings", "bulgogi", "bistecca", "tagliata", "steak", "filetto", "costata", "agnello", "vitello", "polpett", "arrosticin", "cotoletta", "gricia"];

function dishText(dish) {
  return `${dish?.name || ""} ${dish?.description || ""}`.toLowerCase();
}

function dishTagList(dish) {
  return (Array.isArray(dish?.tags) ? dish.tags : []).map((tag) => String(tag).toLowerCase());
}

const WHERE_LEAN = { cook: 2, family: 0, mix: 0, out: -2 };
const LEVEL = { basics: 0, recipes: 1, good: 2, passion: 3 };
const scoringCache = new WeakMap();

// Answers -> what the ranking needs: tag weights, name words, blocked words, lean.
function toScoringProfile(profile = {}) {
  if (!profile || typeof profile !== "object") return { tags: new Map(), words: [], block: [], blockTags: [], soft: [], lean: 0 };
  if (scoringCache.has(profile)) return scoringCache.get(profile);
  const tags = new Map();
  const words = [];
  const block = [];
  const blockTags = [];
  const soft = [];
  const budgets = [];
  let blockMeat = false;
  getVisibleQuestions(profile).forEach((question) => {
    const value = profile[question.id];
    if (value === undefined || !question.options) return;
    const weight = question.weight || { tag: 1.5, word: 2 };
    const values = Array.isArray(value) ? value : [value];
    values.forEach((item) => {
      const option = question.options.find((entry) => entry.value === item);
      if (!option) return;
      (option.tags || []).forEach((tag) => tags.set(tag, (tags.get(tag) || 0) + weight.tag));
      (option.words || []).forEach((word) => words.push({ word, weight: weight.word }));
      if (option.block === "MEAT") blockMeat = true;
      else if (Array.isArray(option.block)) block.push(...option.block);
      if (option.blockTags) blockTags.push(...option.blockTags);
      if (option.soft) soft.push(...option.soft);
      if (option.budget) budgets.push(option.budget);
    });
  });
  const level = LEVEL[profile.cookLevel];
  if (cooks(profile) && level !== undefined && level <= 1) tags.set("easy", (tags.get("easy") || 0) + 1.5);
  if (level === 3) tags.set("gourmet", (tags.get("gourmet") || 0) + 1);
  if (blockMeat) tags.set("veg", (tags.get("veg") || 0) + 3);
  const budget = budgets.length ? Math.max(...budgets) : 0;
  if (budget === 1) tags.set("budget", (tags.get("budget") || 0) + 1);
  if (budget >= 4) tags.set("gourmet", (tags.get("gourmet") || 0) + 1);
  const result = { tags, words, block, blockTags, soft, blockMeat, lean: WHERE_LEAN[profile.where] || 0, city: String(profile.city || "").trim().toLowerCase() };
  scoringCache.set(profile, result);
  return result;
}

export function getCookingLevel(profile = {}) {
  return LEVEL[profile?.cookLevel] || 0;
}

export function getProfileTagWeights(profile = {}) {
  return toScoringProfile(profile).tags;
}

// Hard rules: a dish with something the person doesn't eat is never suggested.
export function dishFitsDiet(dish, profile = {}) {
  const scoring = toScoringProfile(profile);
  const tags = dishTagList(dish);
  const text = dishText(dish);
  if (scoring.blockMeat && MEAT_WORDS.some((word) => text.includes(word)) && !tags.includes("veg") && !tags.includes("vegan")) return false;
  if (scoring.block.some((word) => text.includes(word))) return false;
  if (scoring.blockTags.some((tag) => tags.includes(tag))) return false;
  return true;
}

export function scoreDishForProfile(dish, profile = {}) {
  if (!dishFitsDiet(dish, profile)) return -Infinity;
  const scoring = toScoringProfile(profile);
  const tags = dishTagList(dish);
  const text = dishText(dish);
  let score = 0;
  tags.forEach((tag) => {
    score += scoring.tags.get(tag) || 0;
  });
  const matchedWords = new Set();
  scoring.words.forEach(({ word, weight }) => {
    if (!matchedWords.has(word) && text.includes(word)) {
      matchedWords.add(word);
      score += weight;
    }
  });
  if (scoring.soft.some((word) => text.includes(word))) score -= 4;
  // Home vs out: people who cook see more recipes, people who eat out more restaurants.
  const isRestaurant = String(dish?.dishMode || "").toLowerCase() === "restaurant";
  if (scoring.lean >= 2) score += isRestaurant ? -2.5 : 1.5;
  if (scoring.lean <= -2) score += isRestaurant ? 1.5 : -3;
  if (scoring.city && isRestaurant) {
    const place = `${dish?.restaurant?.address || ""} ${dish?.restaurant?.name || ""} ${dish?.restaurant?.city || ""}`.toLowerCase();
    if (place.includes(scoring.city)) score += 3;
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
  return dishes
    .map((dish) => ({ dish, score: scoreDishForProfile(dish, profile) }))
    .filter((entry) => Number.isFinite(entry.score))
    .sort((a, b) => b.score - a.score)
    .slice(0, count)
    .map((entry) => entry.dish);
}

// Feed order: weighted random, so matching dishes come up far more often but the deck
// still varies. `extraScore(dish)` lets the caller add its own signals. Dishes the
// person doesn't eat go to the very end.
export function orderByFoodProfile(items = [], profile = {}, extraScore = null) {
  const keyed = items.map((dish) => {
    const base = scoreDishForProfile(dish, profile);
    if (!Number.isFinite(base)) return { dish, key: -1 - Math.random() };
    const score = base + (typeof extraScore === "function" ? Number(extraScore(dish)) || 0 : 0);
    const weight = Math.exp(Math.max(-6, Math.min(12, score)) / 3);
    return { dish, key: Math.pow(Math.random(), 1 / weight) };
  });
  return keyed.sort((a, b) => b.key - a.key).map((entry) => entry.dish);
}

// People whose public dishes match the profile best.
export function rankOwnersForProfile(dishes = [], profile = {}, excludeId = "") {
  const byOwner = new Map();
  dishes.forEach((dish) => {
    const owner = dish?.owner;
    if (!owner || owner === excludeId) return;
    const score = scoreDishForProfile(dish, profile);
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
const joinNames = (names, it) => (names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} ${it ? "e" : "and"} ${names[names.length - 1]}`);

// The result: a one-line portrait in plain words, plus the picks grouped.
export function describeFoodProfile(profile = {}, language = "it") {
  const it = language === "it";
  const lang = it ? "it" : "en";
  const visible = getVisibleQuestions(profile);
  const optionsOf = (id) => visible.find((question) => question.id === id)?.options || [];
  const pick = (id, value) => {
    const option = optionsOf(id).find((item) => item.value === value);
    return option ? { value, label: option[lang], short: option.short?.[lang] || option[lang], emoji: option.emoji, icon: option.icon, color: option.color } : null;
  };
  const many = (id) => (Array.isArray(profile[id]) ? profile[id] : []).map((value) => pick(id, value)).filter(Boolean);

  const loves = many("loves");
  const dislikes = many("dislikes");
  const whereText = {
    cook: it ? "Cucini tu" : "You cook",
    family: it ? "A casa cucina qualcun altro" : "Someone else cooks at home",
    mix: it ? "Un po' a casa, un po' fuori" : "A bit at home, a bit out",
    out: it ? "Mangi soprattutto fuori" : "You mostly eat out",
  }[profile.where];
  const levelText = cooks(profile)
    ? {
        basics: it ? "con le basi" : "keeping it basic",
        recipes: it ? "e te la cavi" : "and you get by",
        good: it ? "e sei bravo" : "and you're good at it",
        passion: it ? "ed è la tua passione" : "and it's your passion",
      }[profile.cookLevel]
    : "";
  const lovedNames = loves.slice(0, 2).map((item) => item.label.toLowerCase());
  let headline = whereText ? `${whereText}${levelText ? ` ${levelText}` : ""}.` : "";
  if (lovedNames.length) headline += ` ${it ? "Vai matto per" : "You're crazy about"} ${joinNames(lovedNames, it)}.`;
  if (dislikes.length) headline += ` ${it ? "Niente" : "No"} ${joinNames(dislikes.slice(0, 2).map((item) => item.label.toLowerCase()), it)}.`;

  const listOf = (value) => (Array.isArray(value) ? value : value ? [value] : []);
  const followUps = FOLLOW_UP_IDS.flatMap((id) => listOf(profile[id]).map((value) => pick(id, value))).filter(Boolean);
  const cooking = [pick("cookLevel", profile.cookLevel), ...many("needs")].filter(Boolean);
  const out = [...many("places"), pick("budget", profile.budget), profile.city ? { value: "city", label: profile.city, short: profile.city, emoji: "📍", icon: "pin" } : null].filter(Boolean);
  const goals = many("goal");

  const enLabel = (id, value) => {
    const option = optionsOf(id).find((item) => item.value === value);
    return option?.en || "";
  };
  const lines = [
    profile.where && `Evenings: ${enLabel("where", profile.where)}`,
    loves.length && `Loves: ${(profile.loves || []).map((value) => enLabel("loves", value)).join(", ")}`,
    followUps.length && `Style: ${FOLLOW_UP_IDS.flatMap((id) => listOf(profile[id]).map((value) => enLabel(id, value))).filter(Boolean).join("; ")}`,
    dislikes.length && `Dislikes: ${(profile.dislikes || []).map((value) => enLabel("dislikes", value)).join(", ")}`,
    profile.cookLevel && `Cooking: ${enLabel("cookLevel", profile.cookLevel)}`,
    profile.needs?.length && `Wants to cook: ${(profile.needs || []).map((value) => enLabel("needs", value)).join(", ")}`,
    profile.places?.length && `Goes to: ${(profile.places || []).map((value) => enLabel("places", value)).join(", ")}`,
    profile.budget && `Budget: ${enLabel("budget", profile.budget)}`,
    profile.city && `City: ${profile.city}`,
    goals.length && `Right now wants: ${(profile.goal || []).map((value) => enLabel("goal", value)).join(", ")}`,
  ].filter(Boolean);

  return { headline: headline.trim(), loves, dislikes, followUps, cooking, out, goals, lines };
}

// Words to find a photo for each "loves" tile among real dishes.
export function getCravingWords(value) {
  return ALL_LOVES.find((item) => item.value === value)?.words || [String(value)];
}

// Which dish photo stands for a category: the most typical dishes first (earlier word =
// better match), never dishes that belong to another category (a "pasta al tonno" is not
// the photo for fish).
const PASTA_LIKE = ["pasta", "spaghetti", "linguine", "penne", "rigatoni", "paccheri", "tagliatell", "fettuccine", "gnocchi", "risotto", "lasagn", "ravioli", "tortellini", "trofie", "pizza", "bucatini", "orecchiette", "mezze maniche", "carbonara", "amatriciana", "ragù", "ragu", "sugo"];
const PHOTO_RULES = {
  pasta: { words: ["carbonara", "amatriciana", "spaghetti", "rigatoni", "pasta", "tagliatell", "lasagn"] },
  pizza: { words: ["pizza margherita", "margherita", "pizza"] },
  carne: { words: ["tagliata", "bistecca", "costata", "fiorentina", "filetto", "arrosto", "pollo arrosto", "cotoletta", "polpette", "steak"], not: [...PASTA_LIKE, "burger", "panino", "piadina", "insalat"] },
  pesce: { words: ["salmone", "orata", "branzino", "spada", "polpo", "baccalà", "frittura di pesce", "gamberi", "tonno"], not: [...PASTA_LIKE, "sushi", "poke", "poké", "uramaki", "nigiri", "insalat", "panino"] },
  sushi: { words: ["sushi", "nigiri", "uramaki", "sashimi"] },
  poke: { words: ["poke", "poké"] },
  burger: { words: ["burger"], not: ["veg"] },
  verdure: { words: ["parmigiana", "verdure", "zucchine", "melanzane", "broccoli", "carciofi"], not: PASTA_LIKE },
  legumi: { words: ["hummus", "ceci", "lenticchie", "fagioli", "falafel"], not: PASTA_LIKE },
  zuppe: { words: ["vellutata", "zuppa", "minestrone", "minestra"] },
  uova: { words: ["uova", "frittata", "omelette", "shakshuka", "uovo"], not: PASTA_LIKE },
  insalate: { words: ["insalata", "salad", "caesar"], not: ["pasta", "riso", "poke"] },
  panini: { words: ["panino", "piadina", "sandwich", "toast", "wrap"] },
  asiatico: { words: ["ramen", "pad thai", "gyoza", "dumpling", "bao", "noodle", "ravioli cinesi", "udon", "pho"] },
  indiano: { words: ["curry", "tikka", "biryani", "masala", "naan"] },
  messicano: { words: ["taco", "burrito", "nachos", "quesadilla"] },
  fritti: { words: ["frittura", "fritto misto", "supplì", "suppli", "arancin", "crocchett", "tempura"] },
  dolci: { words: ["tiramisù", "tiramisu", "cheesecake", "torta", "gelato", "cannolo", "crostata"] },
  colazione: { words: ["cornetto", "brioche", "pancake", "porridge", "yogurt", "colazione"] },
  brunch: { words: ["avocado toast", "pancake", "benedict", "brunch"] },
  riso: { words: ["risotto", "paella", "riso saltato", "riso", "biryani"] },
  tagliere: { words: ["tagliere", "burrata", "salumi", "prosciutto", "formaggi", "mozzarella"] },
  mediorientale: { words: ["kebab", "shawarma", "falafel", "hummus", "gyros", "souvlaki"] },
};
export function getCravingPhotoRule(value) {
  return PHOTO_RULES[value] || { words: getCravingWords(value) };
}
