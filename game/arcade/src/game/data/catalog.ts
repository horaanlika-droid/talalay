// Cocktail Embassy content layer. Collections mirror the official catalogue
// (horaanlika-droid.github.io/talalay). Recipes follow the IBA official specs.
// Add new collections / cocktails / ingredients here — every mini-game reads from this module.

export interface CollectionDef {
  slug: string;
  name: string;
  blurb: string;
  unlockAt: number; // career points required
}

export const COLLECTIONS: CollectionDef[] = [
  { slug: "the-usual", name: "The Usual", blurb: "Straight-wall highball and rocks", unlockAt: 0 },
  { slug: "retro-asia", name: "Retro Asia", blurb: "Cocktail and highball glasses", unlockAt: 0 },
  { slug: "tokyo", name: "Tokyo", blurb: "Tapered highball and rocks", unlockAt: 600 },
  { slug: "bullet", name: "Bullet", blurb: "Coupe, rocks and highball — three serves in the Bullet cut", unlockAt: 1500 },
  { slug: "flowers", name: "Flowers", blurb: "Cocktail, rocks and highball in the Flowers cut", unlockAt: 3000 },
  { slug: "coupethini", name: "Coupethini", blurb: "The Coupethini coupe · 145 ml", unlockAt: 5000 },
  { slug: "levitating", name: "Levitating", blurb: "Pulled-stem crystal — super pony, rocks and highball", unlockAt: 7500 },
  { slug: "shorties", name: "Shorties", blurb: "Mini Martini, Daisy Coupe, Lil' Nora and Modern Margo", unlockAt: 10500 },
  { slug: "bellini-baby", name: "Bellini Baby", blurb: "Baby-format wine goblet on a pulled stem", unlockAt: 14000 },
];

export interface Ingredient {
  id: string;
  name: string;
  color: string; // liquid colour
  kind: "spirit" | "liqueur" | "fortified" | "juice" | "syrup" | "bitters" | "fresh" | "mixer" | "wine";
}

export const INGREDIENTS: Record<string, Ingredient> = {
  gin: { id: "gin", name: "London Dry Gin", color: "#e9f1f4", kind: "spirit" },
  campari: { id: "campari", name: "Campari", color: "#c3102b", kind: "liqueur" },
  sweetVermouth: { id: "sweetVermouth", name: "Sweet Vermouth", color: "#7b1d12", kind: "fortified" },
  dryVermouth: { id: "dryVermouth", name: "Dry Vermouth", color: "#e6e3c3", kind: "fortified" },
  bourbon: { id: "bourbon", name: "Bourbon", color: "#b5631d", kind: "spirit" },
  rye: { id: "rye", name: "Rye Whiskey", color: "#a8551a", kind: "spirit" },
  whiteRum: { id: "whiteRum", name: "White Cuban Rum", color: "#f1f3ee", kind: "spirit" },
  tequila: { id: "tequila", name: "Tequila 100% Agave", color: "#f3f0dc", kind: "spirit" },
  tripleSec: { id: "tripleSec", name: "Triple Sec", color: "#f6efe0", kind: "liqueur" },
  // Cointreau is a branded orange liqueur served on the back bar. Keep the
  // IBA Margarita's generic Triple Sec spec unchanged; this is a separate shelf item.
  cointreau: { id: "cointreau", name: "Cointreau", color: "#f6a623", kind: "liqueur" },
  vodka: { id: "vodka", name: "Vodka", color: "#eef3f7", kind: "spirit" },
  kahlua: { id: "kahlua", name: "Coffee Liqueur", color: "#2b140a", kind: "liqueur" },
  espresso: { id: "espresso", name: "Fresh Espresso", color: "#2a160b", kind: "fresh" },
  lime: { id: "lime", name: "Fresh Lime Juice", color: "#d9e8a2", kind: "juice" },
  lemon: { id: "lemon", name: "Fresh Lemon Juice", color: "#f4ea9c", kind: "juice" },
  syrup: { id: "syrup", name: "Sugar Syrup", color: "#f5f1e4", kind: "syrup" },
  sugar: { id: "sugar", name: "Sugar", color: "#ffffff", kind: "syrup" },
  angostura: { id: "angostura", name: "Angostura Bitters", color: "#5a1408", kind: "bitters" },
  mint: { id: "mint", name: "Fresh Mint", color: "#3f9a4c", kind: "fresh" },
  soda: { id: "soda", name: "Soda Water", color: "#eaf4f8", kind: "mixer" },
  prosecco: { id: "prosecco", name: "Prosecco", color: "#f3e7b5", kind: "wine" },
  peach: { id: "peach", name: "White Peach Purée", color: "#f6c9a2", kind: "fresh" },
  eggWhite: { id: "eggWhite", name: "Egg White", color: "#fbf6e8", kind: "fresh" },
};

export interface Cocktail {
  id: string;
  name: string;
  spec: { ing: string; amount: string; ml?: number }[];
  method: string;
  technique: "Stirred" | "Shaken" | "Built" | "Muddled";
  ice: string;
  glasses: string[]; // Cocktail Embassy glass slugs, preferred first
  garnish: string;
  garnishKind: "olive" | "cherry" | "orange" | "lime" | "mint" | "beans" | "lemon" | "none";
  color: string;
  alpha: number;
  foam?: string; // foam colour if the drink carries a head
  lesson: string;
}

export const COCKTAILS: Cocktail[] = [
  {
    id: "negroni", name: "Negroni",
    spec: [{ ing: "gin", amount: "30 ml", ml: 30 }, { ing: "campari", amount: "30 ml", ml: 30 }, { ing: "sweetVermouth", amount: "30 ml", ml: 30 }],
    method: "Pour all ingredients directly into a chilled old fashioned glass filled with ice. Stir gently.",
    technique: "Stirred", ice: "Cubed ice", glasses: ["bullet-rocks-glass", "the-usual-rocks", "levitating-rocks-glass", "tokyo-rocks"],
    garnish: "Half orange slice", garnishKind: "orange", color: "#b0142c", alpha: 0.86,
    lesson: "Equal parts — 30/30/30. It is stirred, never shaken: no air, no cloudiness, a silky bitter-sweet balance.",
  },
  {
    id: "old-fashioned", name: "Old Fashioned",
    spec: [{ ing: "bourbon", amount: "45 ml", ml: 45 }, { ing: "sugar", amount: "1 cube" }, { ing: "angostura", amount: "few dashes" }],
    method: "Saturate a sugar cube with bitters, add a dash of plain water and muddle until dissolved. Fill with ice, add whiskey.",
    technique: "Built", ice: "Large cube", glasses: ["the-usual-rocks", "tokyo-rocks", "bullet-rocks-glass"],
    garnish: "Orange zest & cocktail cherry", garnishKind: "orange", color: "#b4621c", alpha: 0.82,
    lesson: "One big clear cube melts slowly — less surface per volume means slow dilution for spirit-forward drinks.",
  },
  {
    id: "dry-martini", name: "Dry Martini",
    spec: [{ ing: "gin", amount: "60 ml", ml: 60 }, { ing: "dryVermouth", amount: "10 ml", ml: 10 }],
    method: "Stir in a mixing glass with ice cubes. Strain into a chilled martini cocktail glass.",
    technique: "Stirred", ice: "Served up", glasses: ["flowers-cocktail-glass", "shorties-mini-martini", "retro-asia-cocktail-glass"],
    garnish: "Lemon peel oils or green olive", garnishKind: "olive", color: "#e4ecdf", alpha: 0.42,
    lesson: "Stirred so it stays crystal clear: shaking adds air bubbles and ice shards that cloud a spirit-only drink.",
  },
  {
    id: "margarita", name: "Margarita",
    spec: [{ ing: "tequila", amount: "50 ml", ml: 50 }, { ing: "tripleSec", amount: "20 ml", ml: 20 }, { ing: "lime", amount: "15 ml", ml: 15 }],
    method: "Shake with ice and strain into a chilled cocktail glass. Optional half salt rim.",
    technique: "Shaken", ice: "Served up", glasses: ["shorties-modern-margo", "retro-asia-cocktail-glass", "bullet-chalet-glass"],
    garnish: "Half salt rim", garnishKind: "lime", color: "#dfe7ad", alpha: 0.72,
    lesson: "A half salt rim lets the guest choose every sip. Citrus drinks are shaken to aerate and fully integrate the juice.",
  },
  {
    id: "daiquiri", name: "Daiquiri",
    spec: [{ ing: "whiteRum", amount: "60 ml", ml: 60 }, { ing: "lime", amount: "20 ml", ml: 20 }, { ing: "sugar", amount: "2 bar spoons" }],
    method: "Stir to dissolve the sugar, add ice and shake. Strain into a chilled cocktail glass.",
    technique: "Shaken", ice: "Served up", glasses: ["bullet-chalet-glass", "shorties-daisy-coupe", "coupethini-coupethini"],
    garnish: "None (lime wheel optional)", garnishKind: "lime", color: "#e8edcf", alpha: 0.68,
    lesson: "Three ingredients, nowhere to hide. Shake hard and short: a frosted tin means it is cold and properly diluted.",
  },
  {
    id: "whiskey-sour", name: "Whiskey Sour",
    spec: [{ ing: "bourbon", amount: "45 ml", ml: 45 }, { ing: "lemon", amount: "25 ml", ml: 25 }, { ing: "syrup", amount: "20 ml", ml: 20 }, { ing: "eggWhite", amount: "optional" }],
    method: "Shake with ice. Strain into a cobbler glass, or over ice in an old fashioned glass.",
    technique: "Shaken", ice: "Cubed or up", glasses: ["tokyo-rocks", "flowers-rocks-glass", "shorties-lil-nora"],
    garnish: "Half orange slice & maraschino cherry", garnishKind: "cherry", color: "#d9a441", alpha: 0.8, foam: "#f4ead2",
    lesson: "With egg white, shake a little harder to whip the foam — the head carries aroma and a silky texture.",
  },
  {
    id: "manhattan", name: "Manhattan",
    spec: [{ ing: "rye", amount: "50 ml", ml: 50 }, { ing: "sweetVermouth", amount: "20 ml", ml: 20 }, { ing: "angostura", amount: "1 dash" }],
    method: "Stir in a mixing glass with ice. Strain into a chilled cocktail glass.",
    technique: "Stirred", ice: "Served up", glasses: ["coupethini-coupethini", "levitating-super-pony", "retro-asia-cocktail-glass"],
    garnish: "Cocktail cherry", garnishKind: "cherry", color: "#7c2513", alpha: 0.88,
    lesson: "Stir for 20–30 seconds: enough to chill and dilute roughly 20% without bruising the texture.",
  },
  {
    id: "mojito", name: "Mojito",
    spec: [{ ing: "whiteRum", amount: "45 ml", ml: 45 }, { ing: "lime", amount: "20 ml", ml: 20 }, { ing: "mint", amount: "6 sprigs" }, { ing: "sugar", amount: "2 tsp" }, { ing: "soda", amount: "top" }],
    method: "Gently muddle mint with sugar and lime. Add soda and crushed ice, pour the rum, top with soda.",
    technique: "Muddled", ice: "Crushed ice", glasses: ["the-usual-highball", "bullet-highball-glass", "levitating-highball-glass", "tokyo-highball"],
    garnish: "Mint sprig & lime", garnishKind: "mint", color: "#dcefc8", alpha: 0.5,
    lesson: "Press mint gently — shredding the leaves releases bitter chlorophyll. Crushed ice chills fast for a long drink.",
  },
  {
    id: "espresso-martini", name: "Espresso Martini",
    spec: [{ ing: "vodka", amount: "50 ml", ml: 50 }, { ing: "kahlua", amount: "30 ml", ml: 30 }, { ing: "syrup", amount: "10 ml", ml: 10 }, { ing: "espresso", amount: "1 strong shot" }],
    method: "Shake hard with ice and strain into a chilled cocktail glass.",
    technique: "Shaken", ice: "Served up", glasses: ["retro-asia-cocktail-glass", "coupethini-coupethini", "flowers-cocktail-glass"],
    garnish: "3 coffee beans", garnishKind: "beans", color: "#2a150a", alpha: 0.96, foam: "#c9a27a",
    lesson: "Fresh hot espresso and a hard shake build the crema. Three beans: health, wealth and happiness.",
  },
  {
    id: "bellini", name: "Bellini",
    spec: [{ ing: "prosecco", amount: "100 ml", ml: 100 }, { ing: "peach", amount: "50 ml", ml: 50 }],
    method: "Pour the peach purée into a chilled glass, add Prosecco and stir gently.",
    technique: "Built", ice: "No ice", glasses: ["bellini-baby", "flowers-cocktail-glass"],
    garnish: "None", garnishKind: "none", color: "#f2c49b", alpha: 0.82, foam: "#fff3df",
    lesson: "Purée first, then Prosecco slowly down the side — gentle pours protect the bubbles from foaming over.",
  },
  {
    id: "americano", name: "Americano",
    spec: [{ ing: "campari", amount: "30 ml", ml: 30 }, { ing: "sweetVermouth", amount: "30 ml", ml: 30 }, { ing: "soda", amount: "splash" }],
    method: "Build over ice in an old fashioned glass, add a splash of soda water.",
    technique: "Built", ice: "Cubed ice", glasses: ["flowers-rocks-glass", "tokyo-rocks", "the-usual-rocks"],
    garnish: "Half orange slice & lemon twist", garnishKind: "orange", color: "#c02a2e", alpha: 0.8,
    lesson: "The Negroni's lighter ancestor: soda instead of gin. Built in the glass — no shaker, no mixing glass.",
  },
];

export const FAIL_LINES: Record<string, string[]> = {
  generic: ["The guest is filming this.", "Breakage replaced free. Dignity is not.", "That was… a choice.", "Manager wants a word."],
  slow: ["Too slow. The ice melted. So did the guest.", "Last call came and went.", "The guest ordered from the bar next door."],
};

export const pickLine = (key: string, r = Math.random()) => {
  const list = FAIL_LINES[key] || FAIL_LINES.generic;
  return list[Math.floor(r * list.length) % list.length];
};
