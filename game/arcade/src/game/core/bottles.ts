import { INK, pixelEllipse, pixelLine, pixelText, pixelTextValue, pixelTextWidth, polygon, rect, snap, type G } from "./pixel";

export type BottleShape = "classic" | "squat" | "square" | "tall" | "small";
export type BottleIcon = "campari" | "orange" | "botanical" | "barrel" | "agave" | "rum" | "vodka" | "coffee" | "bitters" | "wine" | "soda" | "syrup" | "spirit";

export interface BottleStyle {
  id: string;
  label: string;
  short: string;
  liquid: string;
  glass: string;
  labelBg: string;
  labelFg: string;
  accent: string;
  cap: string;
  shape: BottleShape;
  icon: BottleIcon;
  abv: string;
}

/**
 * Original, deliberately stylised back-bar artwork. The two hero bottles have
 * different body proportions as well as different labels: Campari is a squat
 * red flask; Cointreau is a square amber bottle with an orange label.
 */
export const BOTTLE_STYLES: Record<string, BottleStyle> = {
  campari: { id: "campari", label: "CAMPARI", short: "CAM", liquid: "#c3102b", glass: "#d86a72", labelBg: "#f4ead8", labelFg: "#b31328", accent: "#c3102b", cap: "#b31328", shape: "squat", icon: "campari", abv: "25% VOL" },
  cointreau: { id: "cointreau", label: "COINTREAU", short: "COIN", liquid: "#f6a623", glass: "#e7b26a", labelBg: "#ed8b16", labelFg: "#fff7e8", accent: "#fff7e8", cap: "#d99b3c", shape: "square", icon: "orange", abv: "40% VOL" },
  tripleSec: { id: "tripleSec", label: "TRIPLE SEC", short: "TRIPLE", liquid: "#f6efe0", glass: "#d8c49a", labelBg: "#ed8b16", labelFg: "#fff7e8", accent: "#ed8b16", cap: "#d99b3c", shape: "classic", icon: "orange", abv: "ORANGE" },
  gin: { id: "gin", label: "LONDON DRY GIN", short: "GIN", liquid: "#e9f1f4", glass: "#a9c9d2", labelBg: "#edf3ef", labelFg: "#173c55", accent: "#4b8b69", cap: "#173c55", shape: "tall", icon: "botanical", abv: "40% VOL" },
  bourbon: { id: "bourbon", label: "BOURBON", short: "BOURBON", liquid: "#b5631d", glass: "#8b4a24", labelBg: "#3b241b", labelFg: "#f2c14e", accent: "#f2c14e", cap: "#2b1b18", shape: "classic", icon: "barrel", abv: "40% VOL" },
  rye: { id: "rye", label: "RYE WHISKEY", short: "RYE", liquid: "#a8551a", glass: "#81451f", labelBg: "#30221c", labelFg: "#f2c14e", accent: "#d99b3c", cap: "#2b1b18", shape: "classic", icon: "barrel", abv: "40% VOL" },
  tequila: { id: "tequila", label: "TEQUILA", short: "TEQUILA", liquid: "#f3f0dc", glass: "#b8c9a4", labelBg: "#f1ead7", labelFg: "#315b3c", accent: "#6b9b45", cap: "#315b3c", shape: "classic", icon: "agave", abv: "40% VOL" },
  whiteRum: { id: "whiteRum", label: "WHITE CUBAN RUM", short: "RUM", liquid: "#f1f3ee", glass: "#c4d5d4", labelBg: "#f4f1e5", labelFg: "#183c55", accent: "#d44b3f", cap: "#183c55", shape: "tall", icon: "rum", abv: "40% VOL" },
  vodka: { id: "vodka", label: "VODKA", short: "VODKA", liquid: "#eef3f7", glass: "#b6d2df", labelBg: "#e8f3f7", labelFg: "#24506b", accent: "#8de6c0", cap: "#24506b", shape: "tall", icon: "vodka", abv: "40% VOL" },
  kahlua: { id: "kahlua", label: "KAHLUA", short: "KAHLUA", liquid: "#2b140a", glass: "#4b2a1c", labelBg: "#17110e", labelFg: "#f2c14e", accent: "#c98b4b", cap: "#17110e", shape: "classic", icon: "coffee", abv: "16% VOL" },
  sweetVermouth: { id: "sweetVermouth", label: "SWEET VERMOUTH", short: "VERMOUTH", liquid: "#7b1d12", glass: "#6e3028", labelBg: "#f0e3cf", labelFg: "#7b1d12", accent: "#7b1d12", cap: "#7b1d12", shape: "tall", icon: "wine", abv: "16% VOL" },
  dryVermouth: { id: "dryVermouth", label: "DRY VERMOUTH", short: "DRY", liquid: "#e6e3c3", glass: "#c4c9a4", labelBg: "#f1eedb", labelFg: "#4e5b35", accent: "#4e5b35", cap: "#4e5b35", shape: "tall", icon: "botanical", abv: "18% VOL" },
  angostura: { id: "angostura", label: "ANGOSTURA", short: "BITTERS", liquid: "#5a1408", glass: "#3d211b", labelBg: "#f0e5d2", labelFg: "#8d1d18", accent: "#8d1d18", cap: "#8d1d18", shape: "small", icon: "bitters", abv: "44.7% VOL" },
  prosecco: { id: "prosecco", label: "PROSECCO", short: "PROSECCO", liquid: "#f3e7b5", glass: "#c7d9c8", labelBg: "#f4efd9", labelFg: "#536b3c", accent: "#d5a92f", cap: "#536b3c", shape: "tall", icon: "wine", abv: "11% VOL" },
  soda: { id: "soda", label: "SODA WATER", short: "SODA", liquid: "#eaf4f8", glass: "#b6d5df", labelBg: "#e8f3f7", labelFg: "#24506b", accent: "#6bb7d6", cap: "#24506b", shape: "tall", icon: "soda", abv: "0% VOL" },
  syrup: { id: "syrup", label: "SUGAR SYRUP", short: "SYRUP", liquid: "#f5f1e4", glass: "#d4c9a7", labelBg: "#f4ead8", labelFg: "#76512a", accent: "#d5a92f", cap: "#76512a", shape: "classic", icon: "syrup", abv: "0% VOL" },
  sugar: { id: "sugar", label: "SUGAR", short: "SUGAR", liquid: "#ffffff", glass: "#d4c9a7", labelBg: "#f4ead8", labelFg: "#76512a", accent: "#d5a92f", cap: "#76512a", shape: "small", icon: "syrup", abv: "0% VOL" },
};

// Keys are normalised by normalise(), including camel-case catalogue ids.
const ALIASES: Record<string, string> = {
  "london dry gin": "gin", "londondrygin": "gin", "gin": "gin",
  "campari": "campari", "bitter campari": "campari", "bittercampari": "campari",
  "cointreau": "cointreau", "triple sec": "tripleSec", "triplesec": "tripleSec", "orange liqueur": "tripleSec",
  "bourbon": "bourbon", "bourbon whiskey": "bourbon", "bourbonwhiskey": "bourbon",
  "rye": "rye", "rye whiskey": "rye", "ryewhiskey": "rye",
  "tequila": "tequila", "tequila 100% agave": "tequila", "tequila100%agave": "tequila",
  "white rum": "whiteRum", "whiterum": "whiteRum", "white cuban rum": "whiteRum", "whitecubanrum": "whiteRum",
  "vodka": "vodka", "kahlua": "kahlua", "coffee liqueur": "kahlua", "coffeeliqueur": "kahlua",
  "sweet vermouth": "sweetVermouth", "sweetvermouth": "sweetVermouth", "sweet red vermouth": "sweetVermouth", "sweetredvermouth": "sweetVermouth",
  "dry vermouth": "dryVermouth", "dryvermouth": "dryVermouth", "angostura": "angostura", "angostura bitters": "angostura", "angosturabitters": "angostura",
  "prosecco": "prosecco", "soda": "soda", "soda water": "soda", "sodawater": "soda",
  "sugar syrup": "syrup", "sugarsyrup": "syrup", "simple syrup": "syrup", "simplesyrup": "syrup", "sugar": "sugar",
};

function normalise(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9% ]/g, "").replace(/\s+/g, " ").trim();
}

export function bottleStyle(label: string, fallbackColor = "#a9c2c8", id = ""): BottleStyle {
  const labelKey = normalise(label);
  const idKey = normalise(id);
  const alias = ALIASES[idKey] || ALIASES[labelKey];
  if (alias && BOTTLE_STYLES[alias]) return BOTTLE_STYLES[alias];
  const cleanLabel = pixelTextValue(label).trim().toUpperCase() || "SPIRIT";
  const generic: BottleStyle = {
    id: "spirit", label: cleanLabel, short: cleanLabel.split(" ")[0] || "SPIRIT",
    liquid: fallbackColor, glass: "#9db7c0", labelBg: "#e9e4d5", labelFg: "#243348", accent: "#52647c", cap: "#243348", shape: "classic", icon: "spirit", abv: "",
  };
  return generic;
}

function bottleIcon(g: G, kind: BottleIcon, x: number, y: number, s: number, color: string) {
  if (kind === "orange" || kind === "campari") {
    pixelEllipse(g, x, y, s * 0.48, s * 0.48, kind === "orange" ? "#f6a623" : "#c3102b", INK, 1, 8);
    pixelEllipse(g, x, y, s * 0.31, s * 0.31, kind === "orange" ? "#ffe080" : "#f4ead8", INK, 0, 8);
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2;
      pixelLine(g, x, y, x + Math.cos(a) * s * 0.28, y + Math.sin(a) * s * 0.28, kind === "orange" ? "#ed8b16" : "#c3102b", 1);
    }
  } else if (kind === "barrel") {
    rect(g, x - s * 0.42, y - s * 0.34, s * 0.84, s * 0.68, "#8b4a24");
    pixelLine(g, x - s * 0.42, y - s * 0.2, x + s * 0.42, y - s * 0.2, color, 1);
    pixelLine(g, x - s * 0.42, y + s * 0.2, x + s * 0.42, y + s * 0.2, color, 1);
    pixelLine(g, x, y - s * 0.34, x, y + s * 0.34, "#3b241b", 1);
  } else if (kind === "botanical" || kind === "agave") {
    pixelLine(g, x, y + s * 0.4, x, y - s * 0.35, color, 1);
    for (let i = -1; i <= 1; i++) {
      pixelLine(g, x, y + i * s * 0.15, x + (i === 0 ? s * 0.35 : i * s * 0.3), y - s * 0.25 + Math.abs(i) * s * 0.12, color, 1);
    }
  } else if (kind === "coffee") {
    pixelEllipse(g, x, y, s * 0.38, s * 0.48, "#6b3a22", color, 1, 8);
    pixelLine(g, x - s * 0.1, y - s * 0.35, x + s * 0.1, y + s * 0.35, color, 1);
  } else if (kind === "vodka") {
    pixelLine(g, x - s * 0.35, y, x + s * 0.35, y, color, 1);
    pixelLine(g, x, y - s * 0.35, x, y + s * 0.35, color, 1);
    pixelLine(g, x - s * 0.25, y - s * 0.25, x + s * 0.25, y + s * 0.25, color, 1);
    pixelLine(g, x + s * 0.25, y - s * 0.25, x - s * 0.25, y + s * 0.25, color, 1);
  } else if (kind === "soda" || kind === "wine") {
    for (let i = 0; i < 3; i++) pixelEllipse(g, x + (i - 1) * s * 0.25, y + (i % 2) * s * 0.18, s * 0.1, s * 0.1, "transparent", color, 1, 8);
  } else if (kind === "bitters") {
    polygon(g, [[x, y - s * 0.42], [x + s * 0.35, y], [x, y + s * 0.42], [x - s * 0.35, y]], color, INK, 1);
  } else if (kind === "rum") {
    pixelEllipse(g, x, y, s * 0.35, s * 0.42, "#d44b3f", color, 1, 8);
    pixelLine(g, x - s * 0.2, y, x + s * 0.2, y, color, 1);
  } else if (kind === "syrup") {
    rect(g, x - s * 0.28, y - s * 0.28, s * 0.56, s * 0.56, color);
    pixelLine(g, x, y - s * 0.42, x, y - s * 0.28, color, 1);
  } else {
    rect(g, x - s * 0.3, y - s * 0.3, s * 0.6, s * 0.6, color);
    pixelLine(g, x - s * 0.15, y - s * 0.2, x - s * 0.15, y + s * 0.2, "#ffffff", 1);
  }
}

const SHAPES: Record<BottleShape, { width: number; body: number; shoulder: number; neck: number }> = {
  classic: { width: 0.30, body: 0.58, shoulder: 0.12, neck: 0.085 },
  squat: { width: 0.42, body: 0.48, shoulder: 0.08, neck: 0.075 },
  square: { width: 0.46, body: 0.60, shoulder: 0.055, neck: 0.08 },
  tall: { width: 0.27, body: 0.56, shoulder: 0.18, neck: 0.07 },
  small: { width: 0.25, body: 0.44, shoulder: 0.08, neck: 0.065 },
};

function fitBrand(label: string, short: string, maxWidth: number, maxHeight: number) {
  const fit = (value: string) => Math.max(0, Math.min(2, Math.floor(Math.min(
    maxWidth / Math.max(1, pixelTextWidth(value, 1)), maxHeight / 7,
  ))));
  const fullFit = fit(label);
  const shortFit = fit(short);
  // A short, bold mark wins over a tiny full wordmark on a small sprite.
  let brand = fullFit >= 1 && fullFit >= shortFit ? label : short;
  let scale = Math.max(1, brand === label ? fullFit : shortFit);
  while (brand.length > 1 && pixelTextWidth(brand, scale) > maxWidth) {
    if (scale > 1) scale--;
    else brand = brand.slice(0, -1);
  }
  return { brand, scale };
}

/**
 * Draw a bottle with a distinct silhouette, liquid colour, foil, label and brand mark.
 * The existing drawBottle call signature is retained so every mini-game keeps its physics/input.
 */
export function drawBrandedBottle(
  g: G, x: number, baseY: number, h: number, color: string, label: string,
  angle = 0, fill = 0.8, pivotY?: number, id = "",
) {
  const style = bottleStyle(label, color, id);
  const shape = SHAPES[style.shape];
  const bw = h * shape.width;
  const neckW = Math.max(3, h * shape.neck);
  const bodyH = h * shape.body;
  const shoulder = h * shape.shoulder;
  const py = pivotY ?? baseY;
  const outerAlpha = g.globalAlpha;

  g.save();
  g.translate(snap(x), snap(py));
  if (angle) g.rotate(angle);
  g.translate(0, snap(baseY - py));
  g.imageSmoothingEnabled = false;

  const points: number[][] = [
    [-bw * 0.35, 0], [bw * 0.35, 0], [bw / 2, -2],
    [bw / 2, -bodyH], [bw * 0.43, -bodyH - shoulder * 0.35],
    [neckW / 2, -bodyH - shoulder], [neckW / 2, -h * 0.94],
    [-neckW / 2, -h * 0.94], [-neckW / 2, -bodyH - shoulder],
    [-bw * 0.43, -bodyH - shoulder * 0.35], [-bw / 2, -bodyH], [-bw / 2, -2],
  ].map(([px, py]) => [snap(px), snap(py)]);
  const traceBody = () => {
    g.beginPath();
    points.forEach(([px, py], i) => i ? g.lineTo(px, py) : g.moveTo(px, py));
    g.closePath();
  };

  // Translucent glass, then a hard-edged liquid plane clipped to the body.
  g.globalAlpha = outerAlpha * 0.42;
  polygon(g, points, style.glass, INK, 0);
  g.globalAlpha = outerAlpha;
  const liquid = Math.max(0, Math.min(1, fill));
  if (liquid > 0.01) {
    g.save();
    traceBody();
    g.clip();
    const liquidTop = -bodyH * liquid;
    g.globalAlpha = outerAlpha * 0.9;
    rect(g, -bw, liquidTop, bw * 2, bodyH * liquid + 4, style.liquid || color);
    g.globalAlpha = outerAlpha * 0.38;
    rect(g, bw * 0.18, liquidTop, bw * 0.32, bodyH * liquid + 4, "#101a2b");
    g.globalAlpha = outerAlpha * 0.5;
    rect(g, -bw * 0.42, liquidTop, Math.max(1, bw * 0.08), bodyH * liquid, "#ffffff");
    g.globalAlpha = outerAlpha * 0.35;
    rect(g, -bw, liquidTop, bw * 2, 1, "#ffffff");
    g.restore();
  }
  g.globalAlpha = outerAlpha;
  polygon(g, points, "transparent", INK, Math.max(1, Math.round(h * 0.012)));
  // Offset glass glints keep the contour hard rather than adding a blur.
  pixelLine(g, -bw * 0.38, -bodyH + 4, -bw * 0.38, -7, "rgba(215,238,233,0.65)", 1);
  pixelLine(g, bw * 0.38, -bodyH + 5, bw * 0.38, -7, "rgba(16,26,43,0.5)", 1);

  // Foil, cap and neck band are separate colour blocks, like a real back-bar bottle.
  rect(g, -neckW / 2 - 2, -h * 0.99, neckW + 4, h * 0.06, INK);
  rect(g, -neckW / 2 - 1, -h * 0.985, neckW + 2, h * 0.052, style.cap);
  rect(g, -neckW / 2, -h * 0.925, neckW, h * 0.045, style.accent);
  rect(g, -neckW / 2 - 1, -h * 0.94, neckW + 2, 1, INK);
  const neckLabelY = -bodyH - shoulder * 0.72;
  rect(g, -neckW / 2 - 1, neckLabelY, neckW + 2, Math.max(3, h * 0.045), style.labelBg);
  rect(g, -neckW / 2 - 1, neckLabelY, neckW + 2, 1, style.accent);

  // Main label: icon, brand name and ABV where there is enough pixel room.
  const labelW = Math.max(6, bw - Math.max(1, h * 0.01));
  const labelH = Math.max(10, bodyH * 0.52);
  const labelX = -labelW / 2;
  const labelY = -bodyH * 0.78;
  rect(g, labelX - 1, labelY - 1, labelW + 2, labelH + 2, INK);
  rect(g, labelX, labelY, labelW, labelH, style.labelBg);
  rect(g, labelX, labelY, labelW, 2, style.accent);
  rect(g, labelX, labelY + labelH - 2, labelW, 2, style.accent);
  const iconSize = Math.max(4, Math.min(labelW * 0.28, labelH * 0.24));
  bottleIcon(g, style.icon, 0, labelY + labelH * 0.18, iconSize, style.labelFg);
  const maxBrandWidth = labelW - 2;
  const maxBrandHeight = labelH * 0.48;
  const fullFit = Math.floor(Math.min(maxBrandWidth / Math.max(1, pixelTextWidth(style.label, 1)), maxBrandHeight / 7));
  const hero = style.id === "campari" || style.id === "cointreau";
  let brand: { brand: string; scale: number; yScale: number };
  if (hero && fullFit === 1 && labelH >= 30) {
    // Full wordmarks stay readable on the hero bottles: condensed pixels are
    // taller, not wider, so COINTREAU fits the square label without shrinking.
    const yScale = Math.max(2, Math.min(3, Math.floor(maxBrandHeight / 7) || 2));
    brand = { brand: style.label, scale: 1, yScale };
  } else {
    const fitted = fitBrand(style.label, style.short, maxBrandWidth, maxBrandHeight);
    brand = { ...fitted, yScale: fitted.scale };
  }
  pixelText(g, brand.brand, 0, labelY + labelH * 0.60, brand.scale, style.labelFg, "center", brand.yScale);
  if (h > 125 && brand.yScale === 1 && style.abv && pixelTextWidth(style.abv, 1) <= maxBrandWidth) {
    pixelText(g, style.abv, 0, labelY + labelH * 0.86, 1, style.labelFg);
  }
  // Hard glass highlights, never a blur or a photographic reflection.
  rect(g, -bw * 0.43, -bodyH + 4, Math.max(1, bw * 0.07), bodyH * 0.55, "rgba(255,255,255,0.5)");
  rect(g, bw * 0.34, -bodyH + 5, Math.max(1, bw * 0.06), bodyH * 0.42, "rgba(16,26,43,0.35)");
  g.restore();
}
