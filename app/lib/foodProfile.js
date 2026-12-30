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
  pasta: { emoji: "🍝", it: "Pasta", en: "Pasta", tags: ["pasta", "italian"], words: ["pasta", "spaghetti", "carbonara", "amatriciana", "lasagn", "gnocchi", "tagliatell", "rigatoni", "penne", "linguine", "fettuccine", "tortellini", "ravioli", "pesto", "cacio e pepe", "paccheri", "trofie", "orecchiette", "bucatini", "mezze maniche"] },
  pizza: { emoji: "🍕", it: "Pizza", en: "Pizza", tags: ["italian"], words: ["pizza", "focaccia"] },
  risotto: { emoji: "🍚", it: "Risotto", en: "Risotto", tags: ["italian"], words: ["risotto"] },
  carne: { emoji: "🥩", it: "Carne", en: "Meat", tags: ["high protein"], words: ["bistecca", "tagliata", "pollo", "manzo", "arrosto", "filetto", "costata", "polpett", "salsiccia", "cotoletta", "brasato", "spezzatino", "agnello", "chicken", "steak", "fiorentina"] },
  pesce: { emoji: "🐟", it: "Pesce", en: "Fish", tags: ["seafood"], words: ["pesce", "salmone", "tonno", "branzino", "orata", "merluzzo", "gamber", "vongole", "cozze", "polpo", "calamar", "baccalà", "spada", "scoglio"] },
  sushi: { emoji: "🍣", it: "Sushi", en: "Sushi", tags: ["asian", "seafood"], words: ["sushi", "nigiri", "uramaki", "sashimi", "temaki", "hosomaki"] },
  burger: { emoji: "🍔", it: "Burger", en: "Burgers", tags: ["american", "fast food"], words: ["burger"] },
  verdure: { emoji: "🥦", it: "Verdure", en: "Vegetables", tags: ["veg"], words: ["verdur", "zucchin", "melanzan", "parmigiana", "spinaci", "broccoli", "cavol", "carciof", "asparag", "zucca"] },
  legumi: { emoji: "🫘", it: "Legumi", en: "Legumes", tags: ["veg"], words: ["ceci", "lenticchie", "fagioli", "piselli", "hummus", "legumi", "falafel"] },
  zuppe: { emoji: "🥣", it: "Zuppe", en: "Soups", tags: ["comfort", "light"], words: ["zuppa", "minestr", "vellutat", "brodo", "soup"] },
  uova: { emoji: "🍳", it: "Uova", en: "Eggs", tags: ["quick", "easy"], words: ["uova", "uovo", "frittat", "omelette", "egg", "shakshuka"] },
  insalate: { emoji: "🥗", it: "Insalate", en: "Salads", tags: ["fit", "light", "fresh"], words: ["insalat", "salad", "caesar"] },
  poke: { emoji: "🥙", it: "Poke", en: "Poke", tags: ["fresh", "fit"], words: ["poke", "poké", "bowl"] },
  panini: { emoji: "🥪", it: "Panini", en: "Sandwiches", tags: ["quick"], words: ["panino", "piadina", "sandwich", "toast", "wrap", "tramezzin"] },
  asiatico: { emoji: "🥢", it: "Asiatico", en: "Asian", tags: ["asian"], words: ["ramen", "gyoza", "dumpling", "pad thai", "noodle", "ravioli cinesi", "bao", "cantonese", "involtin", "wok", "teriyaki", "bibimbap", "pho", "dim sum", "udon"] },
  indiano: { emoji: "🍛", it: "Indiano", en: "Indian", tags: ["ethnic", "spicy"], words: ["curry", "tikka", "naan", "masala", "biryani", "dal"] },
  messicano: { emoji: "🌮", it: "Messicano", en: "Mexican", tags: ["ethnic"], words: ["taco", "burrito", "quesadilla", "nachos", "fajita"] },
  fritti: { emoji: "🍤", it: "Fritti", en: "Fried food", tags: ["fried"], words: ["fritto", "frittura", "supplì", "suppli", "arancin", "crocchett", "olive ascolane", "tempura", "fish and chips"] },
  dolci: { emoji: "🍰", it: "Dolci", en: "Desserts", tags: ["dessert"], words: ["tiramis", "torta", "cheesecake", "gelato", "dolce", "cannol", "brownie", "crostata", "panna cotta", "biscott"] },
  colazione: { emoji: "☕", it: "Colazione", en: "Breakfast", tags: [], words: ["colazione", "cornetto", "brioche", "pancake", "porridge", "yogurt", "granola"] },
  brunch: { emoji: "🥞", it: "Brunch", en: "Brunch", tags: ["aesthetic"], words: ["brunch", "pancake", "avocado toast", "benedict"] },
};
const loveList = (values) => values.map((value) => ({ value, ...LOVE_ITEMS[value] }));
const LOVES_HOME = loveList(["pasta", "risotto", "pizza", "carne", "pesce", "verdure", "legumi", "zuppe", "uova", "insalate", "poke", "panini", "asiatico", "dolci", "colazione"]);
const LOVES_OUT = loveList(["pizza", "pasta", "sushi", "burger", "carne", "pesce", "poke", "asiatico", "indiano", "messicano", "panini", "fritti", "insalate", "dolci", "brunch"]);
const LOVES_MIX = loveList(["pizza", "pasta", "sushi", "burger", "carne", "pesce", "risotto", "insalate", "poke", "asiatico", "verdure", "panini", "fritti", "zuppe", "dolci"]);
const ALL_LOVES = loveList(Object.keys(LOVE_ITEMS));

export function getAllLoveOptions() {
  return ALL_LOVES;
}

// Follow-ups on what you love. The first ones you picked get asked.
const FOLLOW_UPS = [
  { group: "pizza", match: ["pizza"] },
  { group: "sushi", match: ["sushi"] },
  { group: "pasta", match: ["pasta"] },
  { group: "carne", match: ["carne"] },
  { group: "pesce", match: ["pesce"] },
  { group: "burger", match: ["burger"] },
  { group: "light", match: ["insalate", "poke"] },
];
function followUpGroups(a) {
  const loves = Array.isArray(a.loves) ? a.loves : [];
  const groups = [];
  loves.forEach((value) => {
    const found = FOLLOW_UPS.find((item) => item.match.includes(value));
    if (found && !groups.includes(found.group)) groups.push(found.group);
  });
  return groups.slice(0, a.where === "mix" ? 1 : 2);
}
const asksFollowUp = (group) => (a) => followUpGroups(a).includes(group);

const FOLLOW_UP_IDS = ["f_pizza", "f_sushi", "f_pasta", "f_carne", "f_pesce", "f_burger", "f_light"];
const isBasicCook = (a) => a.cookLevel === "basics" || a.cookLevel === "recipes";

export const FOOD_PROFILE_QUESTIONS = [
  {
    id: "where",
    type: "single",
    accent: "#FF7A1A",
    it: { title: "La sera, di solito, come mangi?" },
    en: { title: "In the evening, how do you usually eat?" },
    options: [
      { value: "cook", emoji: "🍳", color: "#FFB020", it: "Cucino io", en: "I cook", sub: { it: "Quasi tutte le sere", en: "Most evenings" }, short: { it: "Cucini tu", en: "You cook" } },
      { value: "family", emoji: "🏠", color: "#2BD36B", it: "Cucina qualcun altro", en: "Someone else cooks", sub: { it: "Partner, genitori, coinquilini", en: "Partner, parents, flatmates" }, short: { it: "Cucina qualcun altro", en: "Someone cooks for you" } },
      { value: "mix", emoji: "🔀", color: "#8E7CFF", it: "Un po' e un po'", en: "A bit of everything", sub: { it: "Cucino, ordino, esco", en: "I cook, order, go out" }, short: { it: "Un po' e un po'", en: "A bit of everything" } },
      { value: "out", emoji: "🍽️", color: "#FF4D5E", it: "Fuori o delivery", en: "Out or delivery", sub: { it: "A casa si cucina poco", en: "Not much cooking at home" }, short: { it: "Fuori o delivery", en: "Out or delivery" } },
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
    type: "single",
    when: asksFollowUp("pizza"),
    accent: "#FF7A1A",
    weight: { tag: 2, word: 3 },
    it: { title: "Hai scelto la pizza. La tua com'è?" },
    en: { title: "You picked pizza. What's yours like?" },
    options: [
      { value: "napoletana", emoji: "🍕", it: "Napoletana, cornicione alto", en: "Neapolitan, puffy crust", short: { it: "Pizza napoletana", en: "Neapolitan pizza" }, words: ["napoletana", "margherita", "marinara"] },
      { value: "bassa", emoji: "🥖", it: "Bassa e croccante", en: "Thin and crispy", short: { it: "Pizza bassa", en: "Thin pizza" }, words: ["romana", "scrocchiarella"] },
      { value: "taglio", emoji: "🟧", it: "Al taglio, al volo", en: "By the slice, on the go", short: { it: "Pizza al taglio", en: "Pizza by the slice" }, tags: ["quick", "budget"], words: ["taglio", "trancio"], budget: 1 },
      { value: "gourmet", emoji: "✨", it: "Gourmet, impasti e ingredienti speciali", en: "Gourmet, special doughs and toppings", short: { it: "Pizza gourmet", en: "Gourmet pizza" }, tags: ["gourmet"], budget: 3 },
    ],
  },
  {
    id: "f_sushi",
    type: "single",
    when: asksFollowUp("sushi"),
    accent: "#FF4D5E",
    weight: { tag: 2, word: 3 },
    it: { title: "Sushi: che serata è?" },
    en: { title: "Sushi: what kind of night is it?" },
    options: [
      { value: "ayce", emoji: "🍱", it: "All you can eat, a volontà", en: "All you can eat", short: { it: "Sushi all you can eat", en: "All-you-can-eat sushi" }, tags: ["budget"], words: ["uramaki", "roll"], budget: 1 },
      { value: "good", emoji: "🎌", it: "Un giapponese buono: meno, ma meglio", en: "A proper Japanese place: less, but better", short: { it: "Sushi buono", en: "Proper sushi" }, tags: ["gourmet"], words: ["nigiri", "sashimi", "omakase"], budget: 3 },
      { value: "takeaway", emoji: "🛵", it: "Takeaway sul divano", en: "Takeaway on the couch", short: { it: "Sushi takeaway", en: "Sushi takeaway" }, tags: ["delivery"] },
    ],
  },
  {
    id: "f_pasta",
    type: "single",
    when: asksFollowUp("pasta"),
    accent: "#FFB020",
    weight: { tag: 2, word: 3 },
    it: { title: "La pasta, per te, è…" },
    en: { title: "Pasta, for you, is…" },
    options: [
      { value: "classics", emoji: "🇮🇹", it: "I classici: carbonara, amatriciana, pomodoro", en: "The classics: carbonara, amatriciana, tomato", short: { it: "Pasta classica", en: "Classic pasta" }, tags: ["comfort", "italian"], words: ["carbonara", "amatriciana", "pomodoro", "cacio e pepe", "gricia"] },
      { value: "light", emoji: "🐟", it: "Più leggera: pesce e verdure", en: "Lighter: fish and vegetables", short: { it: "Pasta leggera", en: "Light pasta" }, tags: ["light", "fresh", "seafood"], words: ["vongole", "zucchin", "pesto", "verdure", "tonno", "gamber"] },
      { value: "rich", emoji: "🧀", it: "Ricca: al forno, ragù, formaggi", en: "Rich: baked, ragù, cheese", short: { it: "Pasta ricca", en: "Rich pasta" }, tags: ["comfort"], words: ["lasagn", "ragù", "ragu", "al forno", "quattro formaggi", "gorgonzola"] },
      { value: "varied", emoji: "🌀", it: "Ogni volta diversa", en: "Different every time", short: { it: "Pasta sempre diversa", en: "Pasta, always different" }, tags: ["gourmet"] },
    ],
  },
  {
    id: "f_carne",
    type: "single",
    when: asksFollowUp("carne"),
    accent: "#FF4D5E",
    weight: { tag: 2, word: 3 },
    it: { title: "Carne: quale ti viene in mente?" },
    en: { title: "Meat: what comes to mind?" },
    options: [
      { value: "steak", emoji: "🥩", it: "Bistecca, tagliata, fiorentina", en: "Steak, tagliata, T-bone", short: { it: "Bistecca", en: "Steak" }, tags: ["high protein"], words: ["bistecca", "tagliata", "fiorentina", "costata", "filetto", "steak"] },
      { value: "chicken", emoji: "🍗", it: "Pollo, semplice", en: "Chicken, simple", short: { it: "Pollo", en: "Chicken" }, tags: ["high protein", "light"], words: ["pollo", "chicken", "tacchino"] },
      { value: "slow", emoji: "🍖", it: "Arrosti, brasati, spezzatino", en: "Roasts, braises, stews", short: { it: "Arrosti e brasati", en: "Roasts & braises" }, tags: ["comfort"], words: ["arrosto", "brasato", "spezzatino", "stinco", "ossobuco", "stracotto"] },
      { value: "sauce", emoji: "🍝", it: "Ragù, polpette, sughi", en: "Ragù, meatballs, sauces", short: { it: "Ragù e polpette", en: "Ragù & meatballs" }, tags: ["comfort", "italian"], words: ["ragù", "ragu", "polpett", "bolognese"] },
    ],
  },
  {
    id: "f_pesce",
    type: "single",
    when: asksFollowUp("pesce"),
    accent: "#3FB5FF",
    weight: { tag: 2, word: 3 },
    it: { title: "Pesce: come lo preferisci?" },
    en: { title: "Fish: how do you like it?" },
    options: [
      { value: "raw", emoji: "🍣", it: "Crudo: tartare, carpaccio, sushi", en: "Raw: tartare, carpaccio, sushi", short: { it: "Pesce crudo", en: "Raw fish" }, words: ["crudo", "tartare", "carpaccio", "sushi", "sashimi"] },
      { value: "cooked", emoji: "🐟", it: "Cotto: al forno, alla griglia", en: "Cooked: baked, grilled", short: { it: "Pesce cotto", en: "Cooked fish" }, tags: ["light"], words: ["al forno", "griglia", "salmone", "orata", "branzino", "spada"] },
      { value: "fried", emoji: "🍤", it: "Fritto, senza discussioni", en: "Fried, no question", short: { it: "Frittura di pesce", en: "Fried fish" }, tags: ["fried"], words: ["fritto", "frittura", "calamar"] },
      { value: "pasta", emoji: "🍝", it: "Nella pasta: vongole, scoglio", en: "In pasta: clams, seafood", short: { it: "Pasta di pesce", en: "Seafood pasta" }, words: ["vongole", "scoglio", "gamber", "cozze"] },
    ],
  },
  {
    id: "f_burger",
    type: "single",
    when: asksFollowUp("burger"),
    accent: "#FF7A1A",
    weight: { tag: 2, word: 3 },
    it: { title: "Il burger giusto è…" },
    en: { title: "The right burger is…" },
    options: [
      { value: "smash", emoji: "🍔", it: "Smash, unto, senza pretese", en: "Smash, greasy, no fuss", short: { it: "Smash burger", en: "Smash burger" }, tags: ["fast food", "cheat"], words: ["smash"], budget: 1 },
      { value: "quality", emoji: "🥩", it: "Carne buona e pane fatto bene", en: "Good meat, proper bun", short: { it: "Burger di qualità", en: "Quality burger" }, tags: ["gourmet"], budget: 3 },
      { value: "veg", emoji: "🌱", it: "Veg, va bene uguale", en: "Veggie is fine too", short: { it: "Burger veg", en: "Veggie burger" }, tags: ["veg"], words: ["veg", "plant"] },
    ],
  },
  {
    id: "f_light",
    type: "single",
    when: asksFollowUp("light"),
    accent: "#2BD36B",
    weight: { tag: 2, word: 3 },
    it: { title: "Quando mangi leggero, è perché…" },
    en: { title: "When you eat light, it's because…" },
    options: [
      { value: "diet", emoji: "🏃", it: "Sto attento alla linea", en: "I'm watching my weight", short: { it: "Attento alla linea", en: "Watching weight" }, tags: ["fit", "low carb"] },
      { value: "like", emoji: "☀️", it: "Mi piace proprio così", en: "I just like it that way", short: { it: "Ami il fresco", en: "Loves fresh food" }, tags: ["fresh"] },
      { value: "lunch", emoji: "🕛", it: "A pranzo, per non crollare dopo", en: "At lunch, so I don't crash after", short: { it: "Pranzi leggeri", en: "Light lunches" }, tags: ["light", "quick"] },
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
      { value: "mushrooms", emoji: "🍄", it: "Funghi", en: "Mushrooms", block: ["funghi", "porcini", "champignon", "mushroom", "chiodini"] },
      { value: "onion", emoji: "🧅", it: "Cipolla", en: "Onion", block: ["cipoll", "onion"] },
      { value: "raw_fish", emoji: "🍣", it: "Pesce crudo", en: "Raw fish", block: ["sushi", "sashimi", "nigiri", "uramaki", "poke", "poké", "tartare", "crudo di", "carpaccio di"] },
      { value: "seafood", emoji: "🦐", it: "Frutti di mare", en: "Shellfish", block: ["gamber", "cozze", "vongole", "calamar", "polpo", "frutti di mare", "scampi", "seppi", "shrimp", "astice", "aragost"] },
      { value: "spicy", emoji: "🌶️", it: "Piccante", en: "Spicy", block: ["piccant", "nduja", "diavola", "jalap", "arrabbiata"], blockTags: ["spicy"] },
      { value: "cheese", emoji: "🧀", it: "Formaggi", en: "Cheese", soft: ["formagg", "gorgonzola", "burrata", "parmigian", "pecorino", "cacio", "cheese", "taleggio", "fonduta"] },
      { value: "lactose", emoji: "🥛", it: "Lattosio", en: "Lactose", soft: ["panna", "mozzarella", "burrata", "ricotta", "mascarpone", "besciamella", "latte", "cream"] },
      { value: "eggplant", emoji: "🍆", it: "Melanzane", en: "Aubergine", block: ["melanzan", "parmigiana", "norma", "eggplant", "aubergine"] },
      { value: "peppers", emoji: "🫑", it: "Peperoni", en: "Peppers", block: ["peperoni", "peperone", "peperonata"] },
      { value: "olives", emoji: "🫒", it: "Olive", en: "Olives", block: ["olive"] },
      { value: "fish", emoji: "🐟", it: "Pesce in generale", en: "Fish in general", block: ["pesce", "tonno", "salmone", "branzino", "orata", "merluzzo", "baccalà", "acciugh", "alici", "sushi", "sashimi", "nigiri"], blockTags: ["seafood"] },
      { value: "meat", emoji: "🥩", it: "Carne, non la mangio", en: "Meat, I don't eat it", block: "MEAT" },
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
      { value: "basics", emoji: "🥚", color: "#FFD23F", it: "Le basi", en: "The basics", sub: { it: "Pasta, uova, qualcosa in padella", en: "Pasta, eggs, something in a pan" }, short: { it: "Cucina base", en: "Basic cook" } },
      { value: "recipes", emoji: "📖", color: "#FFB020", it: "Me la cavo", en: "I get by", sub: { it: "Seguo le ricette e vengono bene", en: "I follow recipes and they come out well" }, short: { it: "Te la cavi", en: "You get by" } },
      { value: "good", emoji: "👨‍🍳", color: "#FF7A1A", it: "Sono bravo", en: "I'm good", sub: { it: "Improvviso con quello che c'è", en: "I improvise with what's there" }, short: { it: "Cuoco bravo", en: "Good cook" } },
      { value: "passion", emoji: "🔥", color: "#FF4D5E", it: "È la mia passione", en: "It's my passion", sub: { it: "Passo ore in cucina, volentieri", en: "I happily spend hours cooking" }, short: { it: "Cucina per passione", en: "Cooks for passion" } },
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
            { value: "n_quick", emoji: "⏱️", it: "Cene in 15 minuti", en: "15-minute dinners", tags: ["quick", "easy"] },
            { value: "n_few", emoji: "🧺", it: "Pochi ingredienti", en: "Few ingredients", tags: ["easy", "budget"] },
            { value: "n_fridge", emoji: "🥡", it: "Usare quello che ho in frigo", en: "Using what's in the fridge", tags: ["easy", "budget"] },
            { value: "n_healthy", emoji: "🥗", it: "Sano ma saporito", en: "Healthy but tasty", tags: ["fit", "light"] },
            { value: "n_airfryer", emoji: "🌀", it: "Friggitrice ad aria", en: "Air fryer", tags: ["quick"], words: ["friggitrice", "air fryer", "airfryer"] },
            { value: "n_ideas", emoji: "💡", it: "Idee nuove, basta solite cose", en: "New ideas, not the usual", tags: ["ethnic"] },
          ]
        : [
            { value: "c_classics", emoji: "🍝", it: "I classici della tradizione", en: "Traditional classics", tags: ["italian", "comfort"] },
            { value: "c_fish", emoji: "🐟", it: "Pesce", en: "Fish", tags: ["seafood"] },
            { value: "c_meat", emoji: "🍖", it: "Carne, al forno o alla griglia", en: "Meat, roasted or grilled", tags: ["high protein"], words: ["arrosto", "brasato", "griglia", "costine", "stinco"] },
            { value: "c_dough", emoji: "🍞", it: "Pane, pizza e lievitati", en: "Bread, pizza & doughs", words: ["pane", "pizza", "focaccia", "brioche", "lievit"] },
            { value: "c_dessert", emoji: "🍰", it: "Dolci", en: "Desserts", tags: ["dessert"] },
            { value: "c_world", emoji: "🌍", it: "Piatti di altri paesi", en: "Dishes from other countries", tags: ["ethnic", "asian"] },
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
      { value: "pizzeria", emoji: "🍕", it: "Pizzeria", en: "Pizzeria", words: ["pizza"] },
      { value: "trattoria", emoji: "🍷", it: "Trattoria", en: "Trattoria", tags: ["comfort", "italian"] },
      { value: "seafood", emoji: "🐟", it: "Ristorante di pesce", en: "Seafood restaurant", tags: ["seafood"] },
      { value: "sushi", emoji: "🍣", it: "Giapponese", en: "Japanese", words: ["sushi", "uramaki", "nigiri", "ramen"] },
      { value: "chinese", emoji: "🥡", it: "Cinese", en: "Chinese", words: ["ravioli cinesi", "cantonese", "involtin", "dim sum", "anatra"], tags: ["asian"] },
      { value: "indian", emoji: "🍛", it: "Indiano", en: "Indian", words: ["curry", "tikka", "naan", "masala"] },
      { value: "mexican", emoji: "🌮", it: "Messicano", en: "Mexican", words: ["taco", "burrito", "nachos"] },
      { value: "burger", emoji: "🍔", it: "Burger", en: "Burgers", words: ["burger"] },
      { value: "steakhouse", emoji: "🥩", it: "Braceria", en: "Steakhouse", tags: ["high protein"], words: ["bistecca", "tagliata", "fiorentina", "costata", "griglia"] },
      { value: "poke", emoji: "🥙", it: "Poke", en: "Poke", words: ["poke", "poké"] },
      { value: "street", emoji: "🌯", it: "Street food", en: "Street food", tags: ["fast food"], words: ["panino", "piadina", "kebab", "arancin", "supplì"] },
      { value: "fastfood", emoji: "🍟", it: "Fast food", en: "Fast food", tags: ["fast food", "cheat"], budget: 1 },
      { value: "tavola", emoji: "🍽️", it: "Tavola calda", en: "Canteen / deli", tags: ["quick", "budget", "comfort"] },
      { value: "aperitivo", emoji: "🍹", it: "Aperitivo", en: "Aperitivo", words: ["aperitiv", "tagliere", "spritz"] },
      { value: "brunch", emoji: "🥞", it: "Brunch", en: "Brunch", words: ["brunch", "pancake", "avocado toast"] },
      { value: "pastry", emoji: "🍦", it: "Pasticceria e gelateria", en: "Pastry & gelato", tags: ["dessert"] },
      { value: "fine", emoji: "🥂", it: "Fine dining", en: "Fine dining", tags: ["fancy", "gourmet"], budget: 4 },
      { value: "delivery", emoji: "🛵", it: "Delivery", en: "Delivery", tags: ["delivery"] },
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
      { value: "cheap", emoji: "💶", color: "#2BD36B", it: "Cerco posti che costano poco", en: "Look for cheap places", short: { it: "Posti economici", en: "Cheap places" }, tags: ["budget"], budget: 1 },
      { value: "fair", emoji: "👌", color: "#FFB020", it: "Spendo il giusto", en: "Spend a fair amount", short: { it: "Spendi il giusto", en: "Fair spend" }, budget: 2 },
      { value: "treat", emoji: "🥂", color: "#8E7CFF", it: "Mi tratto bene", en: "Treat myself", short: { it: "Ti tratti bene", en: "Treats yourself" }, tags: ["premium"], budget: 4 },
    ],
  },
  {
    id: "city",
    type: "city",
    when: (a) => goesOut(a) && Array.isArray(a.places) && a.places.length > 0 && !onlyDelivery(a) && a.where !== "mix",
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
      { value: "light", emoji: "🥗", it: "Mangiare più leggero", en: "To eat lighter", tags: ["fit", "light", "fresh"] },
      { value: "protein", emoji: "💪", it: "Più proteine", en: "More protein", tags: ["high protein"] },
      { value: "budget", emoji: "💸", it: "Spendere meno", en: "To spend less", tags: ["budget"] },
      { value: "fast", emoji: "⏱️", it: "Fare prima", en: "To be quicker", tags: ["quick", "easy"] },
      { value: "discover", emoji: "🧭", it: "Provare cose nuove", en: "To try new things", tags: ["ethnic", "gourmet"] },
      { value: "comfort", emoji: "🛋️", it: "Coccolarmi", en: "Comfort food", tags: ["comfort", "cheat"] },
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
      if (question.id === "city" && value) chips.push({ key: "city", emoji: "📍", label: value });
      return;
    }
    const values = Array.isArray(value) ? value : [value];
    values.forEach((item) => {
      const option = question.options.find((entry) => entry.value === item);
      if (!option) return;
      chips.push({
        key: `${question.id}:${item}`,
        emoji: option.emoji,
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
    return option ? { value, label: option[lang], short: option.short?.[lang] || option[lang], emoji: option.emoji, color: option.color } : null;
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

  const followUps = FOLLOW_UP_IDS.map((id) => pick(id, profile[id])).filter(Boolean);
  const cooking = [pick("cookLevel", profile.cookLevel), ...many("needs")].filter(Boolean);
  const out = [...many("places"), pick("budget", profile.budget), profile.city ? { value: "city", label: profile.city, short: profile.city, emoji: "📍" } : null].filter(Boolean);
  const goals = many("goal");

  const enLabel = (id, value) => {
    const option = optionsOf(id).find((item) => item.value === value);
    return option?.en || "";
  };
  const lines = [
    profile.where && `Evenings: ${enLabel("where", profile.where)}`,
    loves.length && `Loves: ${(profile.loves || []).map((value) => enLabel("loves", value)).join(", ")}`,
    followUps.length && `Style: ${FOLLOW_UP_IDS.map((id) => profile[id] && enLabel(id, profile[id])).filter(Boolean).join("; ")}`,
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
  risotto: { words: ["risotto"] },
};
export function getCravingPhotoRule(value) {
  return PHOTO_RULES[value] || { words: getCravingWords(value) };
}
