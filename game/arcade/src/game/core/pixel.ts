// Shared 32-bit drawing primitives. Gameplay stays in the original 400x720 world;
// the engine renders that world to a small, nearest-neighbour canvas so every
// sprite, particle, HUD and pointer gets the same hard pixel edges.
export type G = CanvasRenderingContext2D;

export const INK = "#101a2b";
export const DEEP = "#050914";
export const PANEL = "#111c2e";
export const LINE = "#52647c";
export const MINT = "#8de6c0";
export const AMBER = "#f2c14e";
export const CORAL = "#ff7a70";
export const WHITE = "#eef3fb";

export const snap = (n: number) => Math.round(n);

export function rect(g: G, x: number, y: number, w: number, h: number, color: string) {
  if (w < 0) { x += w; w = -w; }
  if (h < 0) { y += h; h = -h; }
  if (w <= 0 || h <= 0) return;
  g.fillStyle = color;
  g.fillRect(snap(x), snap(y), Math.max(1, snap(w)), Math.max(1, snap(h)));
}

/** Keep canvas lettering inside the same limited pixel-font vocabulary. */
export function pixelTextValue(value: string) {
  return value
    .replace(/←/g, "<").replace(/→/g, ">").replace(/↑/g, "^").replace(/↓/g, "v")
    .replace(/↔/g, "<->").replace(/↕/g, "^v").replace(/✓/g, "OK").replace(/✕|×/g, "X")
    .replace(/◆|◇/g, "+").replace(/[·•]/g, "/").replace(/[—–]/g, "-").replace(/…/g, "...")
    .replace(/[ÁÀÂÄ]/g, "A").replace(/[ÉÈÊË]/g, "E").replace(/[ÍÌÎÏ]/g, "I")
    .replace(/[ÓÒÔÖ]/g, "O").replace(/[ÚÙÛÜ]/g, "U").replace(/Ñ/g, "N")
    .replace(/[áàâä]/g, "a").replace(/[éèêë]/g, "e").replace(/[íìíîï]/g, "i")
    .replace(/[óòôö]/g, "o").replace(/[úùûü]/g, "u").replace(/ñ/g, "n");
}

/** Bresenham line made from square pixels, rather than an anti-aliased canvas stroke. */
export function pixelLine(g: G, x0: number, y0: number, x1: number, y1: number, color: string, width = 1) {
  let x = snap(x0), y = snap(y0);
  const tx = snap(x1), ty = snap(y1);
  const dx = Math.abs(tx - x), sx = x < tx ? 1 : -1;
  const dy = -Math.abs(ty - y), sy = y < ty ? 1 : -1;
  let err = dx + dy;
  const w = Math.max(1, snap(width));
  for (let guard = 0; guard < 4096; guard++) {
    rect(g, x - Math.floor(w / 2), y - Math.floor(w / 2), w, w, color);
    if (x === tx && y === ty) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x += sx; }
    if (e2 <= dx) { err += dx; y += sy; }
  }
}

export function polygon(g: G, points: number[][], fill: string | CanvasGradient, stroke = INK, lineWidth = 1) {
  if (!points.length) return;
  const p = points.map(([x, y]) => [snap(x), snap(y)]);
  g.beginPath();
  g.moveTo(p[0][0], p[0][1]);
  for (let i = 1; i < p.length; i++) g.lineTo(p[i][0], p[i][1]);
  g.closePath();
  g.fillStyle = fill;
  g.fill();
  if (lineWidth > 0) {
    g.strokeStyle = stroke;
    g.lineJoin = "miter";
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length];
      pixelLine(g, a[0], a[1], b[0], b[1], stroke, lineWidth);
    }
  }
}

/** A faceted ellipse: enough segments to read as round, never a smooth vector curve. */
export function pixelEllipse(g: G, cx: number, cy: number, rx: number, ry: number, fill: string, stroke = INK, lineWidth = 1, segments = 16) {
  const points: number[][] = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    points.push([cx + Math.cos(a) * Math.max(0.5, rx), cy + Math.sin(a) * Math.max(0.5, ry)]);
  }
  polygon(g, points, fill, stroke, lineWidth);
}

export function pixelPanel(g: G, x: number, y: number, w: number, h: number, accent = MINT, fill = "rgba(5,9,20,0.96)") {
  rect(g, x + 4, y + 4, w, h, "#02050c");
  rect(g, x, y, w, h, fill);
  rect(g, x, y, w, 2, WHITE);
  rect(g, x, y + h - 2, w, 2, LINE);
  rect(g, x, y, 2, h, LINE);
  rect(g, x + w - 2, y, 2, h, LINE);
  rect(g, x + 6, y + 6, 4, 4, accent);
  rect(g, x + 12, y + 6, Math.max(0, w - 24), 1, accent);
}

export function pixelBar(g: G, x: number, y: number, w: number, h: number, value: number, color = MINT, background = "#243348") {
  rect(g, x, y, w, h, background);
  rect(g, x, y, w * Math.max(0, Math.min(1, value)), h, color);
  rect(g, x, y, w, 1, WHITE);
}

const ICONS: Record<string, string[]> = {
  left: [
    "........", "...##...", "..###...", ".#####..", "#######.", ".#####..", "..###...", "...##...",
  ],
  right: [
    "........", "...##...", "..###...", ".#####..", ".#######", ".#####..", "..###...", "...##...",
  ],
  up: [
    "...##...", "..####..", ".######.", "########", "...##...", "...##...", "...##...", "...##...",
  ],
  down: [
    "...##...", "...##...", "...##...", "...##...", "########", ".######.", "..####..", "...##...",
  ],
  check: [
    "........", "......##", ".....##.", "....##..", "##.##...", ".###....", "..#.....", "........",
  ],
  warning: [
    "...##...", "...##...", "...##...", "...##...", "...##...", "...##...", "........", "...##...",
  ],
  diamond: [
    "...##...", "..####..", ".######.", "########", ".######.", "..####..", "...##...", "........",
  ],
  sound: [
    "...#....", "..##.#..", ".###..#.", "####...#", "####...#", ".###..#.", "..##.#..", "...#....",
  ],
  mute: [
    "...#....", "..##....", ".###.#.#", "####..#..", "####.#.#", ".###....", "..##....", "...#....",
  ],
  pause: [
    "..##..##", "..##..##", "..##..##", "..##..##", "..##..##", "..##..##", "..##..##", "..##..##",
  ],
  play: [
    "##......", "####....", "######..", "########", "########", "######..", "####....", "##......",
  ],
};

export function drawPixelIcon(g: G, name: keyof typeof ICONS | string, x: number, y: number, size = 16, color = WHITE, align: CanvasTextAlign = "center") {
  const rows = ICONS[name] || ICONS.warning;
  const cell = Math.max(1, Math.floor(size / 8));
  const w = cell * 8;
  const left = align === "left" ? snap(x) : align === "right" ? snap(x - w) : snap(x - w / 2);
  const top = snap(y - (cell * 8) / 2);
  g.fillStyle = color;
  rows.forEach((row, yy) => [...row].forEach((v, xx) => {
    if (v === "#") g.fillRect(left + xx * cell, top + yy * cell, cell, cell);
  }));
}

/** The mouse pointer is part of the game too: a two-tone, pixel-arrow cursor. */
export function drawPixelCursor(g: G, x: number, y: number, down = false) {
  const rows = [
    "#......", "##.....", "#*#....", "#**#...", "#***#..", "#****#.", "#*****#", "#**####", "#*#....", "##.....",
  ];
  const cell = 2;
  const left = snap(x), top = snap(y);
  rows.forEach((row, yy) => [...row].forEach((v, xx) => {
    if (v === ".") return;
    g.fillStyle = v === "#" ? DEEP : down ? AMBER : MINT;
    g.fillRect(left + xx * cell, top + yy * cell, cell, cell);
  }));
}

// A tiny built-in font keeps bottle branding legible without relying on a
// font being downloaded before the first arcade frame.
const FONT_5X7: Record<string, string[]> = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01111", "10000", "10000", "10000", "10000", "10000", "01111"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01111", "10000", "10000", "10111", "10001", "10001", "01111"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["11111", "00100", "00100", "00100", "00100", "00100", "11111"],
  J: ["00111", "00010", "00010", "00010", "10010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "11011", "10001"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00010", "00100", "01000", "11111"],
  "3": ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "10000", "11110", "00001", "00001", "11110"],
  "6": ["01110", "10000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00001", "01110"],
  "%": ["11001", "11010", "00010", "00100", "01000", "01011", "10011"],
  ".": ["00000", "00000", "00000", "00000", "00000", "00110", "00110"],
  "/": ["00001", "00010", "00010", "00100", "01000", "01000", "10000"],
  "-": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
  ":": ["00000", "00110", "00110", "00000", "00110", "00110", "00000"],
  "?": ["01110", "10001", "00001", "00010", "00100", "00000", "00100"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
};

export function pixelTextWidth(value: string, scale = 1) {
  const length = [...pixelTextValue(value)].length;
  return length ? (length * 6 - 1) * Math.max(1, Math.round(scale)) : 0;
}

/** Draw uppercase 5x7 lettering as square pixels, including at very small sizes. */
export function pixelText(g: G, value: string, x: number, y: number, scale = 1, color = INK, align: CanvasTextAlign = "center", yScale = scale) {
  const unit = Math.max(1, Math.round(scale));
  const verticalUnit = Math.max(1, Math.round(yScale));
  const chars = [...pixelTextValue(value).toUpperCase()];
  const width = pixelTextWidth(value, unit);
  const left = align === "left" ? snap(x) : align === "right" ? snap(x - width) : snap(x - width / 2);
  const top = snap(y - (7 * verticalUnit) / 2);
  chars.forEach((char, index) => {
    const rows = FONT_5X7[char] || FONT_5X7["?"];
    const charLeft = left + index * 6 * unit;
    rows.forEach((row, yy) => [...row].forEach((bit, xx) => {
      if (bit === "1") rect(g, charLeft + xx * unit, top + yy * verticalUnit, unit, verticalUnit, color);
    }));
  });
  return width;
}
