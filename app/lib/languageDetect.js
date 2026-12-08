// Fast, deterministic Italian / English detection for short user texts
// (dish names, descriptions, recipes, comments). No network, same answer every time.
// Returns "it", "en" or null when it can't tell (e.g. "Sushi", "Carbonara").

const IT_WORDS = new Set(`
di del della delle dei degli dello al alla alle ai agli allo col coi con e ed in nel nella nelle nei negli il lo la i gli le un una uno per da dal dalla dai dalle su sul sulla sui sulle tra fra non che è sono molto più meno ma come questo questa questi queste quello quella anche ancora sempre poi dopo prima solo tutto tutti tutta tutte senza ogni mio mia miei mie tuo tua nostro nostra nostri vostro suo sua loro qui qua oggi ieri domani bene male buono buona buoni buone buonissimo buonissima buonissimi ottimo ottima ottimi bellissimo davvero proprio troppo poco tanto tanta tanti fatto fatta fatti fatte casa casalingo casalinga ricetta piatto piatti cucina cucinato cucinata mangiato mangiata provato provata consiglio consigliato grazie ciao bravo brava complimenti adoro voglia
pollo manzo maiale vitello agnello tacchino pesce salmone tonno merluzzo baccalà gamberi gamberetti calamari polpo cozze vongole frutti mare uova uovo formaggio formaggi burro latte panna pane riso patate patatine pomodoro pomodori pomodorini zucchine zucchina melanzane melanzana peperoni peperone cipolla cipolle aglio funghi fungo porcini spinaci carote carota piselli fagioli fagiolini ceci lenticchie insalata verdure verdura frutta mela mele pera fragole limone arancia cioccolato zucchero farina olio sale pepe basilico prezzemolo rosmarino salvia origano forno fritto fritta fritti fritte grigliato grigliata grigliati grigliate arrosto arrostito sugo ragù brodo zuppa minestra minestrone torta biscotti gelato dolce dolci crema salsa carne polpette bistecca cotoletta spezzatino panino frittata crostata ciambella cornetto colazione pranzo cena merenda aperitivo veloce facile leggero leggera piccante fresco fresca freschi nonna mamma caldo calda freddo fredda misto mista verde rosso rossa bianco bianca nero nera croccante croccanti morbido morbida cotto cotta crudo cruda ripieno ripiena ripieni gratinato gratinata gratinate bollito bollita saltato saltati saltate padella pentola cucchiaio cucchiai grammi mezzo qb tagliare tagliate cuocere aggiungere mescolare versare lasciare unire servire scolare minuti fuoco acqua bollente salata salato integrale vegetariano vegana vegano mozzarella prosciutto salame pancetta guanciale ricotta parmigiano pecorino vellutata carote noci mandorle nocciole costata tagliata filetto spiedini focaccia bruschetta antipasto primo secondo contorno
`.trim().split(/\s+/));

const EN_WORDS = new Set(`
the a an and with of on for to from at by my our your their his her its this that these those very really so too just also again always then after before only all every without here today yesterday good great best amazing delicious tasty yummy love loved try tried made make homemade home style recipe dish cooked cooking eat ate thanks thank nice perfect favorite favourite
chicken beef pork veal lamb turkey fish salmon tuna cod shrimp shrimps prawns squid octopus mussels clams seafood eggs egg cheese butter milk cream bread rice potatoes potato fries chips tomato tomatoes zucchini eggplant aubergine peppers pepper onion onions garlic mushrooms mushroom spinach carrots carrot peas beans chickpeas lentils salad vegetables veggies fruit apple pear strawberries lemon orange chocolate sugar flour oil salt basil parsley rosemary oven baked fried grilled roasted roast sauce gravy broth soup stew cake cookies cookie ice dessert sweet meat meatballs steak cutlet sandwich omelette breakfast lunch dinner snack brunch quick easy light spicy fresh hot cold mixed green red white black crispy crunchy soft tender cooked raw stuffed boiled sauteed pan pot spoon tablespoon teaspoon cup cups grams half minutes water heat cut chop slice stir mix pour add serve drain bowl wrap toast pancakes waffles tenders wings pie bacon ham avocado smashed pulled cheesy creamy roll rolls nuts almonds
`.trim().split(/\s+/));

function tokenize(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-zà-ÿ'\s]/gi, " ")
    .replace(/'/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

function score(text, weight, totals) {
  const tokens = tokenize(text);
  tokens.forEach((token) => {
    if (IT_WORDS.has(token)) totals.it += weight;
    if (EN_WORDS.has(token)) totals.en += weight;
    if (/[àèéìòù]/.test(token)) totals.it += weight * 0.5;
  });
}

export function detectTextLanguage(text) {
  const totals = { it: 0, en: 0 };
  score(text, 1, totals);
  return decide(totals);
}

// Name counts double; description and recipe add context.
export function detectDishLanguageLocally(dish) {
  const totals = { it: 0, en: 0 };
  score(dish?.name, 2, totals);
  score(dish?.description, 1, totals);
  score(String(dish?.recipeMethod || "").slice(0, 400), 1, totals);
  score(String(dish?.recipeIngredients || "").slice(0, 300), 0.5, totals);
  return decide(totals);
}

function decide({ it, en }) {
  if (it === 0 && en === 0) return null;
  if (it >= 1 && it >= en * 1.5) return "it";
  if (en >= 1 && en >= it * 1.5) return "en";
  return null;
}
