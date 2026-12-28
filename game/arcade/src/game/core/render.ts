// Rendering: flat-shaded, dark-outlined 32-bit bar sprites. Glass geometry still comes
// from the catalogue profiles, so the artwork and the liquid physics stay in sync.
import type { Glass } from "./assets";
import { levelForFraction, innerHalf, clamp } from "./physics";

export const FONT = `ui-sans-serif, -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Roboto, sans-serif`;
export const MONO = `ui-monospace, "SF Mono", "JetBrains Mono", Menlo, monospace`;
type G = CanvasRenderingContext2D;

const INK = "#102633";
const GLASS_LIGHT = "#d7eee9";
const GLASS_MID = "#78a6b2";
const GLASS_DARK = "#294b5c";
const SKIN = "#efc29a";
const SKIN_LIGHT = "#ffd9ad";
const SKIN_DARK = "#bd8064";

export function shade(hex: string, amt: number) {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255, gg = (n >> 8) & 255, b = n & 255;
  if (amt >= 0) { r += (255 - r) * amt; gg += (255 - gg) * amt; b += (255 - b) * amt; }
  else { r *= 1 + amt; gg *= 1 + amt; b *= 1 + amt; }
  return `rgb(${r | 0},${gg | 0},${b | 0})`;
}
export function rgba(hex: string, a: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

export function text(g: G, s: string, x: number, y: number, size = 16, color = "#eef3fb", align: CanvasTextAlign = "center", weight = 600, spacing = 0, maxWidth?: number) {
  g.font = `${weight} ${size}px ${FONT}`;
  g.fillStyle = color;
  g.textAlign = align;
  g.textBaseline = "middle";
  const gl = g as G & { letterSpacing?: string };
  if ("letterSpacing" in gl) gl.letterSpacing = `${spacing}px`;
  if (maxWidth !== undefined) g.fillText(s, x, y, maxWidth);
  else g.fillText(s, x, y);
  if ("letterSpacing" in gl) gl.letterSpacing = "0px";
}

export interface LiquidOpts {
  frac: number; color: string; alpha?: number; tilt?: number; foam?: number; foamColor?: string;
  ice?: number; iceKind?: "cube" | "big" | "crushed"; ripple?: number; t?: number; bubbles?: boolean;
}
export interface GlassOpts { rot?: number; alpha?: number; liquid?: LiquidOpts; reflect?: boolean; frost?: number; glow?: number }

function polygon(g: G, points: number[][], fill: string | CanvasGradient, stroke = INK, lineWidth = 1) {
  if (!points.length) return;
  g.beginPath();
  g.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) g.lineTo(points[i][0], points[i][1]);
  g.closePath();
  g.fillStyle = fill;
  g.fill();
  if (lineWidth > 0) {
    g.strokeStyle = stroke;
    g.lineWidth = lineWidth;
    g.stroke();
  }
}

function interior(g: G, gl: Glass, left: number, top: number, w: number, h: number, yTop: number) {
  const N = 42, y1 = gl.bowlBottom;
  g.beginPath();
  for (let i = 0; i <= N; i++) {
    const y = yTop + (y1 - yTop) * (i / N);
    g.lineTo(left + w / 2 - innerHalf(gl, Math.max(y, gl.rimY)) * w, top + y * h);
  }
  for (let i = N; i >= 0; i--) {
    const y = yTop + (y1 - yTop) * (i / N);
    g.lineTo(left + w / 2 + innerHalf(gl, Math.max(y, gl.rimY)) * w, top + y * h);
  }
  g.closePath();
}

/** Trace the measured outside profile, including stem and foot when present. */
function profilePath(g: G, gl: Glass, left: number, top: number, w: number, h: number, y0 = 0, y1 = 1, inset = 0) {
  const N = gl.profile.length;
  g.beginPath();
  for (let i = 0; i < N; i++) {
    const y = i / (N - 1);
    if (y < y0 || y > y1) continue;
    const half = Math.max(0, gl.profile[i] - inset);
    g.lineTo(left + w / 2 - half * w, top + y * h);
  }
  for (let i = N - 1; i >= 0; i--) {
    const y = i / (N - 1);
    if (y < y0 || y > y1) continue;
    const half = Math.max(0, gl.profile[i] - inset);
    g.lineTo(left + w / 2 + half * w, top + y * h);
  }
  g.closePath();
}

/** A flat side facet, rather than a photographic reflection or a soft gradient. */
function profileFacet(g: G, gl: Glass, left: number, top: number, w: number, h: number, side: -1 | 1, inset: number, fill: string) {
  const N = gl.profile.length, y0 = gl.rimY, y1 = gl.bowlBottom;
  g.beginPath();
  for (let i = 0; i < N; i++) {
    const y = i / (N - 1);
    if (y < y0 || y > y1) continue;
    const half = Math.max(0, gl.profile[i]);
    g.lineTo(left + w / 2 + side * half * w, top + y * h);
  }
  for (let i = N - 1; i >= 0; i--) {
    const y = i / (N - 1);
    if (y < y0 || y > y1) continue;
    const half = Math.max(0, gl.profile[i] - inset);
    g.lineTo(left + w / 2 + side * half * w, top + y * h);
  }
  g.closePath();
  g.fillStyle = fill;
  g.fill();
}

/** Returns surface geometry for gameplay (spill detection, targets). */
export function surfaceInfo(gl: Glass, bottomY: number, h: number, frac: number) {
  const w = h * gl.aspect, top = bottomY - h;
  const sy = levelForFraction(gl, clamp(frac, 0, 1));
  return { y: top + sy * h, half: innerHalf(gl, sy) * w, rimY: top + gl.rimY * h, rimHalf: innerHalf(gl, gl.rimY + 0.01) * w, w, top };
}

function drawLiquid(g: G, gl: Glass, left: number, top: number, w: number, h: number, L: LiquidOpts) {
  const frac = clamp(L.frac, 0, 1);
  const sy = levelForFraction(gl, frac);
  const surfY = top + sy * h + (L.ripple || 0);
  const cx = left + w / 2;
  const hw = innerHalf(gl, sy) * w;
  const botY = top + gl.bowlBottom * h;
  const tilt = L.tilt || 0;
  const alpha = L.alpha ?? 0.85;
  g.save();
  interior(g, gl, left, top, w, h, gl.rimY - 0.004);
  g.clip();
  g.save();
  g.translate(cx, surfY);
  g.rotate(tilt);
  g.globalAlpha = alpha;
  g.fillStyle = L.color;
  g.fillRect(-w * 1.5, 0, w * 3, h * 1.6);
  // Two crisp colour planes make the drink readable even at small HUD sizes.
  g.globalAlpha = alpha * 0.48;
  g.fillStyle = shade(L.color, -0.38);
  g.fillRect(hw * 0.42, 0, hw * 0.7, h * 1.6);
  g.fillStyle = shade(L.color, 0.24);
  g.fillRect(-hw, 0, hw * 0.2, h * 1.6);
  g.globalAlpha = 1;
  if (L.ice && L.ice > 0) {
    const n = Math.floor(L.ice);
    for (let i = 0; i < n; i++) {
      const big = L.iceKind === "big";
      const crushed = L.iceKind === "crushed";
      const s = big ? hw * 1.15 : crushed ? hw * 0.28 : hw * 0.62;
      const ox = big ? 0 : ((i * 0.618) % 1 - 0.5) * hw * 1.1;
      const oy = big ? s * 0.42 : (crushed ? (i % 4) * s * 0.7 : (i % 2) * s * 0.55) + s * 0.1;
      const bob = Math.sin((L.t || 0) * 2.3 + i * 1.7) * 1.2;
      drawIce(g, cx + ox, surfY + oy - s * 0.38 + bob, s, (i * 0.7 + (L.t || 0) * 0.05) % 0.5 - 0.25, 1, true);
    }
  }
  if (L.bubbles) {
    g.fillStyle = "#e7f5ef";
    const t = L.t || 0;
    for (let i = 0; i < 10; i++) {
      const fx = ((i * 0.37) % 1 - 0.5) * hw * 1.4;
      const by = botY - ((t * 60 + i * 23) % Math.max(8, botY - surfY));
      const r = 0.8 + (i % 3) * 0.35;
      g.fillRect(cx + fx - r, by - r, r * 2, r * 2);
    }
  }
  if (L.foam && L.foam > 0) {
    const fh = L.foam * h;
    g.save();
    g.translate(cx, surfY);
    g.rotate(tilt);
    g.fillStyle = L.foamColor || "#f3ead8";
    g.fillRect(-w, -fh, w * 2, fh + 2);
    g.fillStyle = shade(L.foamColor || "#f3ead8", -0.16);
    g.fillRect(hw * 0.45, -fh, hw * 0.65, fh + 2);
    g.fillStyle = "#fffaf0";
    for (let i = 0; i < 14; i++) {
      const r = 1 + (i % 3) * 0.65;
      g.fillRect(((i * 0.618) % 1 - 0.5) * hw * 2 - r, -fh * ((i * 0.37) % 1) - r, r * 2, r * 2);
    }
    g.restore();
  }
  g.restore();
  const topY = surfY - (L.foam ? L.foam * h : 0);
  const topHalf = L.foam ? innerHalf(gl, clamp((topY - top) / h, gl.rimY, 1)) * w : hw;
  g.save();
  g.translate(cx, topY);
  g.rotate(tilt);
  g.globalAlpha = L.foam ? 0.95 : alpha * 0.9;
  g.fillStyle = L.foam ? shade(L.foamColor || "#f3ead8", 0.18) : shade(L.color, 0.28);
  g.beginPath();
  g.ellipse(0, 0, Math.max(1, topHalf * 0.98), Math.max(0.8, topHalf * 0.12), 0, 0, Math.PI * 2);
  g.fill();
  g.globalAlpha = 0.8;
  g.strokeStyle = INK;
  g.lineWidth = 0.8;
  g.beginPath();
  g.ellipse(0, 0, Math.max(1, topHalf * 0.96), Math.max(0.8, topHalf * 0.11), 0, Math.PI * 1.05, Math.PI * 1.95);
  g.stroke();
  g.restore();
  g.restore();
}

function drawGlassShell(g: G, gl: Glass, left: number, top: number, w: number, h: number, glow = 0) {
  const line = Math.max(1, h * 0.008);
  // Dark contour, translucent body, then two hard-edged facets.
  profilePath(g, gl, left, top, w, h);
  g.fillStyle = "rgba(93,145,162,0.12)";
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = line * 2;
  g.stroke();
  profileFacet(g, gl, left, top, w, h, -1, 0.035, "rgba(215,238,233,0.34)");
  profileFacet(g, gl, left, top, w, h, 1, 0.045, rgba(GLASS_DARK, 0.38));
  profilePath(g, gl, left, top, w, h);
  g.strokeStyle = glow > 0 ? "#8de6c0" : GLASS_LIGHT;
  g.lineWidth = glow > 0 ? line * 1.5 : Math.max(0.65, line * 0.55);
  g.stroke();
  const rimHalf = Math.max(1, innerHalf(gl, gl.rimY + 0.02) * w);
  g.strokeStyle = INK;
  g.lineWidth = line * 1.5;
  g.beginPath();
  g.ellipse(left + w / 2, top + gl.rimY * h, rimHalf, Math.max(0.8, h * 0.014), 0, 0, Math.PI * 2);
  g.stroke();
  g.strokeStyle = GLASS_LIGHT;
  g.lineWidth = Math.max(0.6, line * 0.55);
  g.beginPath();
  g.ellipse(left + w / 2, top + gl.rimY * h, rimHalf, Math.max(0.8, h * 0.014), 0, Math.PI, Math.PI * 2);
  g.stroke();
}

/** Draw a catalogue glass as a 32-bit sprite. (cx, bottomY) is the foot on the counter. */
export function drawGlass(g: G, gl: Glass, cx: number, bottomY: number, h: number, o: GlassOpts = {}) {
  const w = h * gl.aspect, left = cx - w / 2, top = bottomY - h;
  if (o.reflect && !o.rot) drawReflection(g, gl, cx, bottomY, h, 0.13);
  g.save();
  if (o.rot) {
    const py = top + h * gl.comY;
    g.translate(cx, py); g.rotate(o.rot); g.translate(-cx, -py);
  }
  const A = o.alpha ?? 1;
  g.globalAlpha = A;
  if (o.liquid && o.liquid.frac > 0.002) drawLiquid(g, gl, left, top, w, h, o.liquid);
  g.globalAlpha = A;
  drawGlassShell(g, gl, left, top, w, h, o.glow || 0);
  if (o.frost && o.frost > 0) {
    g.save();
    interior(g, gl, left, top, w, h, gl.rimY);
    g.clip();
    g.globalAlpha = A * o.frost * 0.24;
    g.fillStyle = "#dfe8f0";
    g.fillRect(left, top, w, h);
    g.restore();
  }
  g.restore();
}

export function drawReflection(g: G, gl: Glass, cx: number, bottomY: number, h: number, a = 0.13) {
  const w = h * gl.aspect;
  g.save();
  g.beginPath();
  g.rect(cx - w, bottomY, w * 2, h * 0.32);
  g.clip();
  g.translate(0, bottomY * 2);
  g.scale(1, -1);
  drawGlass(g, gl, cx, bottomY, h, { alpha: a });
  g.restore();
}

// ---------- Environment ----------
export function drawBackdrop(g: G, W: number, H: number, t = 0) {
  g.fillStyle = "#07131d";
  g.fillRect(0, 0, W, H);
  polygon(g, [[0, 0], [W * 0.42, 0], [W * 0.2, H], [0, H]], "#0b1d2a", INK, 0);
  polygon(g, [[W, 0], [W * 0.72, 0], [W * 0.9, H], [W, H]], "#102635", INK, 0);
  g.fillStyle = "#294252";
  g.fillRect(20, H * 0.2, W - 40, 2);
  g.fillRect(20, H * 0.34, W - 40, 2);
  g.fillStyle = "#3d5968";
  for (let x = 34; x < W - 20; x += 46) {
    g.fillRect(x, H * 0.2 - 5, 3, 5);
    g.fillRect(x + 12, H * 0.34 - 5, 3, 5);
  }
  g.globalAlpha = 0.08 + Math.sin(t * 0.7) * 0.02;
  g.fillStyle = "#d7eee9";
  g.fillRect(W / 2 - 2, 0, 4, H * 0.12);
  g.globalAlpha = 1;
}

/** Flat graphite bar top with a bright, hard-edged nosing. */
export function drawCounter(g: G, W: number, y: number, H: number) {
  g.fillStyle = "#1b2c36";
  g.fillRect(0, y, W, 46);
  g.fillStyle = "#a9c2c8";
  g.fillRect(0, y, W, 2);
  g.fillStyle = "#547080";
  g.fillRect(0, y + 46, W, 10);
  g.fillStyle = "#334c5b";
  g.fillRect(0, y + 56, W, H - y - 56);
  g.fillStyle = "#0a1219";
  g.fillRect(0, y + 66, W, Math.max(0, H - y - 66));
  g.fillStyle = "#142631";
  for (let i = 0; i < 12; i++) g.fillRect(0, y + 78 + i * 24, W, 2);
}

/** Hard colour stops keep equipment in the same cel-shaded 32-bit language. */
export function metalGrad(g: G, x0: number, x1: number, dark = false) {
  const m = g.createLinearGradient(x0, 0, x1, 0);
  const s = dark ? ["#142633", "#385466", "#718b98", "#c4d8dc", "#263c49"] : ["#294452", "#718b98", "#a9c2c8", "#e0ece8", "#385466"];
  [0, 0.28, 0.5, 0.72, 1].forEach((p, i) => {
    m.addColorStop(p, s[i]);
    m.addColorStop(Math.min(1, p + 0.001), s[i]);
  });
  return m;
}

// ---------- Bar equipment ----------
export function drawBottle(g: G, x: number, baseY: number, h: number, color: string, label: string, angle = 0, fill = 0.8, pivotY?: number) {
  const bw = h * 0.3, neckW = h * 0.085, bodyH = h * 0.58, shoulder = h * 0.12;
  g.save();
  const py = pivotY ?? baseY;
  g.translate(x, py); g.rotate(angle); g.translate(0, baseY - py);
  g.save();
  g.beginPath();
  g.roundRect(-bw / 2 + 2, -bodyH + 2, bw - 4, bodyH - 4, 4);
  g.clip();
  g.fillStyle = rgba(color, 0.9);
  g.fillRect(-bw, -bodyH * fill, bw * 2, bodyH);
  g.fillStyle = shade(color, -0.35);
  g.globalAlpha = 0.65;
  g.fillRect(bw * 0.18, -bodyH * fill, bw * 0.4, bodyH);
  g.globalAlpha = 1;
  g.restore();
  const body = () => {
    g.beginPath();
    g.moveTo(-bw / 2, -6);
    g.lineTo(-bw / 2, -bodyH);
    g.quadraticCurveTo(-bw / 2, -bodyH - shoulder, -neckW / 2, -bodyH - shoulder * 1.2);
    g.lineTo(-neckW / 2, -h * 0.94);
    g.lineTo(neckW / 2, -h * 0.94);
    g.lineTo(neckW / 2, -bodyH - shoulder * 1.2);
    g.quadraticCurveTo(bw / 2, -bodyH - shoulder, bw / 2, -bodyH);
    g.lineTo(bw / 2, -6);
    g.quadraticCurveTo(bw / 2, 0, bw / 2 - 6, 0);
    g.lineTo(-bw / 2 + 6, 0);
    g.quadraticCurveTo(-bw / 2, 0, -bw / 2, -6);
    g.closePath();
  };
  body();
  g.fillStyle = "rgba(80,120,134,0.28)";
  g.fill();
  g.strokeStyle = INK; g.lineWidth = 2; g.stroke();
  body();
  g.strokeStyle = GLASS_MID; g.lineWidth = 0.7; g.stroke();
  polygon(g, [[-bw / 2 + 3, -bodyH + 7], [-bw / 2 + 7, -bodyH + 4], [-bw / 2 + 7, -8], [-bw / 2 + 3, -8]], "rgba(215,238,233,0.58)", INK, 0);
  g.fillStyle = metalGrad(g, -neckW / 2, neckW / 2);
  g.fillRect(-neckW / 2 - 1, -h * 0.98, neckW + 2, h * 0.05);
  g.strokeStyle = INK; g.lineWidth = 1; g.strokeRect(-neckW / 2 - 1, -h * 0.98, neckW + 2, h * 0.05);
  polygon(g, [[-2, -h * 0.98], [-1, -h * 1.08], [3, -h * 1.08], [3, -h * 0.98]], "#a9c2c8", INK, 1);
  g.fillStyle = "#f0e6c8";
  g.fillRect(-bw / 2 + 4, -bodyH * 0.72, bw - 8, bodyH * 0.36);
  g.strokeStyle = INK; g.lineWidth = 1; g.strokeRect(-bw / 2 + 4, -bodyH * 0.72, bw - 8, bodyH * 0.36);
  g.fillStyle = "#c34f3d";
  g.fillRect(-bw / 2 + 4, -bodyH * 0.72, bw - 8, 3);
  const fs = Math.max(6, Math.min(bw * 0.17, 12));
  const words = label.toUpperCase().split(" ");
  words.slice(0, 3).forEach((wd, i) => text(g, wd, 0, -bodyH * 0.6 + i * fs * 1.1, fs, "#172633", "center", 800, 0, bw - 12));
  g.restore();
}

/** Boston shaker: weighted tin + cheater tin, with blocky frost as it chills. */
export function drawShaker(g: G, x: number, y: number, h: number, frost: number, angle = 0) {
  g.save();
  g.translate(x, y); g.rotate(angle);
  const big = h * 0.6, small = h * 0.46, wTop = h * 0.36, wBot = h * 0.27;
  polygon(g, [[-wBot / 2, 0], [-wTop / 2, -big], [wTop / 2, -big], [wBot / 2, 0]], metalGrad(g, -wTop / 2, wTop / 2), INK, 2);
  g.save();
  g.translate(0, -big + h * 0.05); g.rotate(-0.06);
  const sw0 = wTop * 0.9, sw1 = wTop * 0.66;
  polygon(g, [[-sw0 / 2, 0], [-sw1 / 2, -small], [sw1 / 2, -small], [sw0 / 2, 0]], metalGrad(g, -sw0 / 2, sw0 / 2, true), INK, 2);
  g.fillStyle = GLASS_LIGHT;
  g.fillRect(-sw1 / 2, -small, sw1, 2);
  g.restore();
  g.fillStyle = GLASS_LIGHT;
  g.fillRect(-wTop / 2, -big, wTop, 2);
  if (frost > 0) {
    g.globalAlpha = clamp(frost, 0, 1) * 0.8;
    g.fillStyle = "#e8f1f8";
    for (let i = 0; i < 70; i++) {
      const fy = -((i * 37) % 100) / 100 * big;
      const ww = wBot + (wTop - wBot) * (-fy / big);
      const fx = (((i * 61) % 100) / 100 - 0.5) * ww * 0.92;
      const r = 1.5 + (i % 2);
      g.fillRect(fx, fy, r * 2, r * 2);
    }
    g.globalAlpha = clamp(frost, 0, 1) * 0.18;
    polygon(g, [[-wBot / 2, 0], [-wTop / 2, -big], [wTop / 2, -big], [wBot / 2, 0]], "#e8f1f8", INK, 0);
    g.globalAlpha = 1;
  }
  g.restore();
}

export const CITRUS = {
  lemon: { peel: "#f1d23e", dark: "#b99412", pulp: "#f7ec9a", r: 1.0 },
  lime: { peel: "#6cb33f", dark: "#3d7a1f", pulp: "#cfe79a", r: 0.82 },
  orange: { peel: "#f08a1c", dark: "#b25a07", pulp: "#f9b860", r: 1.25 },
};
export type CitrusKind = keyof typeof CITRUS;

export function drawCitrus(g: G, kind: CitrusKind, x: number, y: number, r: number, a = 0) {
  const c = CITRUS[kind];
  g.save();
  g.translate(x, y);
  const rx = kind === "lemon" ? r * 1.12 : r;
  g.rotate(a);
  const points: number[][] = [];
  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2;
    points.push([Math.cos(ang) * rx, Math.sin(ang) * r]);
  }
  polygon(g, points, c.peel, INK, 1.5);
  polygon(g, [[-rx * 0.65, -r * 0.35], [0, -r * 0.75], [rx * 0.55, -r * 0.25], [rx * 0.15, r * 0.2], [-rx * 0.55, r * 0.05]], shade(c.peel, 0.28), INK, 0);
  if (kind === "lemon") {
    polygon(g, [[rx * 0.85, -r * 0.15], [rx * 1.18, 0], [rx * 0.85, r * 0.15]], c.dark, INK, 1);
    polygon(g, [[-rx * 0.85, -r * 0.12], [-rx * 1.12, 0], [-rx * 0.85, r * 0.12]], c.dark, INK, 1);
  }
  g.fillStyle = c.dark;
  for (let i = 0; i < 12; i++) {
    const ang = i * 2.39, d = ((i * 0.37) % 1) * r * 0.8;
    g.fillRect(Math.cos(ang) * d, Math.sin(ang) * d, 1.5, 1.5);
  }
  g.fillStyle = "#4b5a1c";
  g.fillRect(rx * 0.68, -r * 0.28, Math.max(2, r * 0.14), Math.max(2, r * 0.14));
  g.restore();
}

export function drawWheel(g: G, kind: CitrusKind, x: number, y: number, r: number, a = 0, edgeOn = 1) {
  const c = CITRUS[kind];
  g.save();
  g.translate(x, y); g.rotate(a); g.scale(edgeOn, 1);
  const circle = (radius: number, n = 16) => {
    const pts: number[][] = [];
    for (let i = 0; i < n; i++) { const q = (i / n) * Math.PI * 2; pts.push([Math.cos(q) * radius, Math.sin(q) * radius]); }
    return pts;
  };
  polygon(g, circle(r), c.peel, INK, 1.5);
  polygon(g, circle(r * 0.86), "#fbf6df", INK, 0.8);
  for (let i = 0; i < 9; i++) {
    const a0 = (i / 9) * Math.PI * 2 + 0.05, a1 = ((i + 1) / 9) * Math.PI * 2 - 0.05;
    polygon(g, [[0, 0], [Math.cos(a0) * r * 0.78, Math.sin(a0) * r * 0.78], [Math.cos((a0 + a1) / 2) * r * 0.82, Math.sin((a0 + a1) / 2) * r * 0.82], [Math.cos(a1) * r * 0.78, Math.sin(a1) * r * 0.78]], c.pulp, INK, 0.5);
  }
  g.fillStyle = "#fffaf0";
  g.fillRect(-r * 0.1, -r * 0.1, r * 0.2, r * 0.2);
  g.restore();
}

export function drawIce(g: G, x: number, y: number, s: number, a = 0, alpha = 1, inLiquid = false) {
  g.save();
  g.translate(x, y); g.rotate(a);
  g.globalAlpha *= alpha;
  const pts = [[-s * 0.42, -s * 0.5], [s * 0.35, -s * 0.5], [s * 0.5, -s * 0.25], [s * 0.5, s * 0.35], [s * 0.25, s * 0.5], [-s * 0.35, s * 0.5], [-s * 0.5, s * 0.25], [-s * 0.5, -s * 0.25]];
  polygon(g, pts, inLiquid ? "rgba(188,222,232,0.32)" : "rgba(188,222,232,0.58)", INK, 1.2);
  polygon(g, [[-s * 0.35, -s * 0.35], [s * 0.2, -s * 0.35], [s * 0.05, 0], [-s * 0.35, s * 0.1]], "rgba(255,255,255,0.48)", INK, 0);
  g.strokeStyle = GLASS_LIGHT; g.lineWidth = 1;
  g.beginPath(); g.moveTo(-s * 0.25, s * 0.28); g.lineTo(s * 0.28, s * 0.08); g.stroke();
  g.restore();
}

export type Mood = "happy" | "shock" | "sad" | "angry" | "dead" | "calm" | "wink";
/** Quirky bean characters with the same flat colour and dark contour as the bar props. */
export function drawBean(g: G, x: number, y: number, s: number, color: string, mood: Mood = "calm", t = 0, bowtie = false) {
  g.save();
  g.translate(x, y);
  const bob = Math.sin(t * 6) * s * 0.02;
  g.translate(0, bob);
  g.strokeStyle = shade(color, -0.4); g.lineWidth = s * 0.06; g.lineCap = "round";
  g.beginPath(); g.moveTo(-s * 0.15, -s * 0.05); g.lineTo(-s * 0.18, s * 0.12); g.moveTo(s * 0.15, -s * 0.05); g.lineTo(s * 0.18, s * 0.12); g.stroke();
  g.fillStyle = color;
  g.strokeStyle = INK; g.lineWidth = Math.max(1, s * 0.025);
  g.beginPath(); g.ellipse(0, -s * 0.5, s * 0.33, s * 0.5, 0, 0, Math.PI * 2); g.fill(); g.stroke();
  polygon(g, [[s * 0.08, -s * 0.92], [s * 0.3, -s * 0.65], [s * 0.25, -s * 0.2], [s * 0.08, -s * 0.08]], shade(color, -0.25), INK, 0);
  const ey = -s * 0.68, ex = s * 0.12, er = s * 0.1;
  const shocked = mood === "shock" || mood === "dead";
  g.fillStyle = "#fff";
  [-1, 1].forEach((d) => { g.beginPath(); g.ellipse(d * ex, ey, er * (shocked ? 1.25 : 1), er * (shocked ? 1.4 : 1.1), 0, 0, Math.PI * 2); g.fill(); });
  g.fillStyle = "#0b0b0b";
  g.strokeStyle = "#0b0b0b";
  if (mood === "dead") {
    g.lineWidth = s * 0.035;
    [-1, 1].forEach((d) => { g.beginPath(); g.moveTo(d * ex - er * 0.6, ey - er * 0.6); g.lineTo(d * ex + er * 0.6, ey + er * 0.6); g.moveTo(d * ex + er * 0.6, ey - er * 0.6); g.lineTo(d * ex - er * 0.6, ey + er * 0.6); g.stroke(); });
  } else {
    const look = Math.sin(t * 1.3) * er * 0.3;
    [-1, 1].forEach((d) => {
      if (mood === "wink" && d === 1) { g.fillRect(d * ex - er * 0.7, ey, er * 1.4, s * 0.025); return; }
      g.beginPath(); g.arc(d * ex + look, ey + er * 0.15, er * (shocked ? 0.35 : 0.5), 0, Math.PI * 2); g.fill();
    });
  }
  g.lineWidth = s * 0.03;
  g.beginPath();
  if (mood === "angry") { g.moveTo(-ex - er, ey - er * 1.6); g.lineTo(-ex + er, ey - er * 1.0); g.moveTo(ex + er, ey - er * 1.6); g.lineTo(ex - er, ey - er * 1.0); }
  else if (mood === "sad") { g.moveTo(-ex - er, ey - er * 1.0); g.lineTo(-ex + er, ey - er * 1.6); g.moveTo(ex + er, ey - er * 1.0); g.lineTo(ex - er, ey - er * 1.6); }
  else if (shocked) { g.moveTo(-ex - er, ey - er * 2.0); g.lineTo(-ex + er, ey - er * 2.2); g.moveTo(ex + er, ey - er * 2.0); g.lineTo(ex - er, ey - er * 2.2); }
  g.stroke();
  const my = -s * 0.45;
  g.beginPath();
  if (mood === "happy" || mood === "wink") { g.arc(0, my - s * 0.04, s * 0.1, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke(); }
  else if (shocked) { g.ellipse(0, my, s * 0.06, s * 0.09, 0, 0, Math.PI * 2); g.fill(); }
  else if (mood === "sad" || mood === "angry") { g.arc(0, my + s * 0.06, s * 0.08, 1.15 * Math.PI, 1.85 * Math.PI); g.stroke(); }
  else { g.moveTo(-s * 0.06, my); g.lineTo(s * 0.06, my); g.stroke(); }
  if (bowtie) {
    g.fillStyle = "#0b0b0b";
    const by = -s * 0.26;
    polygon(g, [[0, by], [-s * 0.1, by - s * 0.05], [-s * 0.1, by + s * 0.05]], "#0b0b0b", INK, 0);
    polygon(g, [[0, by], [s * 0.1, by - s * 0.05], [s * 0.1, by + s * 0.05]], "#0b0b0b", INK, 0);
  }
  g.restore();
}

/** Faceted bartender hand; open and closed poses share the portrait's skin palette. */
export function drawHand(g: G, x: number, y: number, s: number, open = true, angle = 0) {
  g.save();
  g.translate(x, y); g.rotate(angle);
  g.lineJoin = "round";
  const finger = (fx: number, fy: number, fw: number, fl: number, tilt = 0) => {
    polygon(g, [[fx - fw / 2, fy], [fx + fw / 2, fy], [fx + fw / 2 + tilt, fy - fl], [fx - fw / 2 + tilt, fy - fl]], SKIN, INK, 1.4);
    polygon(g, [[fx - fw * 0.32, fy - 2], [fx - fw * 0.05, fy - 2], [fx - fw * 0.05 + tilt, fy - fl + 2], [fx - fw * 0.32 + tilt, fy - fl + 2]], SKIN_LIGHT, INK, 0);
    g.strokeStyle = SKIN_DARK; g.lineWidth = 1;
    g.beginPath(); g.moveTo(fx - fw * 0.4 + tilt * 0.5, fy - fl * 0.55); g.lineTo(fx + fw * 0.4 + tilt * 0.5, fy - fl * 0.55); g.stroke();
  };
  polygon(g, [[-s * 0.17, s * 0.2], [s * 0.17, s * 0.2], [s * 0.2, s * 0.48], [-s * 0.2, s * 0.48]], SKIN_DARK, INK, 1.5);
  if (open) {
    const lengths = [0.28, 0.39, 0.36, 0.25];
    for (let i = 0; i < 4; i++) finger(-s * 0.18 + i * s * 0.12, -s * 0.06, s * 0.105, s * lengths[i], (i - 1.5) * s * 0.018);
  } else {
    for (let i = 0; i < 4; i++) {
      const fx = -s * 0.2 + i * s * 0.13;
      polygon(g, [[fx, -s * 0.16], [fx + s * 0.12, -s * 0.16], [fx + s * 0.12, s * 0.04], [fx, s * 0.04]], i % 2 ? SKIN : SKIN_LIGHT, INK, 1.2);
    }
  }
  polygon(g, [[-s * 0.25, -s * 0.08], [s * 0.2, -s * 0.1], [s * 0.28, s * 0.12], [s * 0.17, s * 0.34], [-s * 0.18, s * 0.34], [-s * 0.28, s * 0.12]], SKIN, INK, 1.6);
  polygon(g, [[s * 0.08, -s * 0.06], [s * 0.2, -s * 0.08], [s * 0.27, s * 0.12], [s * 0.16, s * 0.3], [s * 0.08, s * 0.28]], SKIN_DARK, INK, 0);
  if (open) {
    polygon(g, [[s * 0.18, s * 0.08], [s * 0.36, -s * 0.02], [s * 0.43, s * 0.08], [s * 0.28, s * 0.25], [s * 0.16, s * 0.22]], SKIN_LIGHT, INK, 1.4);
  } else {
    polygon(g, [[-s * 0.24, s * 0.02], [s * 0.22, -s * 0.06], [s * 0.3, s * 0.08], [s * 0.18, s * 0.2], [-s * 0.2, s * 0.18]], SKIN_LIGHT, INK, 1.3);
  }
  polygon(g, [[-s * 0.21, s * 0.3], [s * 0.2, s * 0.3], [s * 0.23, s * 0.46], [-s * 0.23, s * 0.46]], "#172633", INK, 1.5);
  g.fillStyle = "#8de6c0";
  g.fillRect(-s * 0.18, s * 0.34, s * 0.36, Math.max(1, s * 0.025));
  g.restore();
}

export function drawKnife(g: G, x: number, y: number, len: number, angle = 0) {
  g.save();
  g.translate(x, y); g.rotate(angle);
  const bl = len * 0.62;
  polygon(g, [[0, 0], [bl, 0], [bl * 0.98, len * 0.11], [bl * 0.75, len * 0.12], [0, len * 0.12]], metalGrad(g, 0, len * 0.12), INK, 1.2);
  polygon(g, [[-len * 0.38, -len * 0.01], [len * 0.02, -len * 0.01], [len * 0.02, len * 0.13], [-len * 0.38, len * 0.13]], "#172633", INK, 1);
  g.fillStyle = "#a9c2c8";
  [-0.3, -0.18, -0.06].forEach((p) => { g.beginPath(); g.arc(len * p, len * 0.06, len * 0.012, 0, Math.PI * 2); g.fill(); });
  g.restore();
}

export function drawPick(g: G, x: number, y: number, len: number) {
  g.save();
  g.strokeStyle = INK; g.lineWidth = 4;
  g.beginPath(); g.moveTo(x, y - len); g.lineTo(x, y); g.stroke();
  g.strokeStyle = "#a9c2c8"; g.lineWidth = 2;
  g.beginPath(); g.moveTo(x, y - len); g.lineTo(x, y); g.stroke();
  g.strokeStyle = INK; g.lineWidth = 3.5;
  g.beginPath(); g.arc(x, y - len - 7, 7, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = "#d7eee9"; g.lineWidth = 1.5;
  g.beginPath(); g.arc(x, y - len - 7, 7, 0, Math.PI * 2); g.stroke();
  g.restore();
}

export function drawMixingGlass(g: G, x: number, baseY: number, h: number, color: string, frac: number, swirl = 0, _t = 0) {
  const w = h * 0.62;
  g.save();
  g.translate(x, baseY);
  const top = -h, lh = h * 0.9 * frac;
  g.save();
  g.beginPath(); g.roundRect(-w / 2 + 3, top + 4, w - 6, h - 10, 4); g.clip();
  g.fillStyle = rgba(color, 0.88);
  g.beginPath();
  g.moveTo(-w / 2, -8);
  const depth = Math.min(h * 0.25, swirl * swirl * 0.004);
  for (let i = 0; i <= 16; i++) {
    const xx = -w / 2 + (w * i) / 16, r = (xx / (w / 2));
    g.lineTo(xx, -8 - lh + depth * (1 - r * r) - depth * 0.33);
  }
  g.lineTo(w / 2, -8); g.closePath(); g.fill();
  g.fillStyle = shade(color, -0.35);
  g.globalAlpha = 0.5;
  g.fillRect(w * 0.12, -8 - lh, w * 0.38, lh + 8);
  g.globalAlpha = 1;
  g.restore();
  g.strokeStyle = INK; g.lineWidth = 3;
  g.beginPath(); g.roundRect(-w / 2, top, w, h, [3, 3, 8, 8]); g.stroke();
  g.strokeStyle = GLASS_LIGHT; g.lineWidth = 1.2;
  g.beginPath(); g.roundRect(-w / 2, top, w, h, [3, 3, 8, 8]); g.stroke();
  g.strokeStyle = "rgba(215,238,233,0.22)"; g.lineWidth = 1;
  for (let i = -1; i <= 1; i++) {
    const off = i * w * 0.18;
    g.beginPath(); g.moveTo(off - w * 0.2, -8); g.lineTo(off + w * 0.2, top + h * 0.45); g.stroke();
    g.beginPath(); g.moveTo(off + w * 0.2, -8); g.lineTo(off - w * 0.2, top + h * 0.45); g.stroke();
  }
  g.fillStyle = "rgba(255,255,255,0.42)";
  g.fillRect(-w / 2 + 5, top + 6, 3, h - 20);
  g.fillStyle = "rgba(215,238,233,0.35)";
  g.fillRect(-w / 2, -8, w, 8);
  g.restore();
}

export function drawBarSpoon(g: G, x: number, y: number, len: number, angle = 0) {
  g.save();
  g.translate(x, y); g.rotate(angle);
  g.strokeStyle = INK; g.lineWidth = 4;
  g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -len); g.stroke();
  g.strokeStyle = "#c9d8d8"; g.lineWidth = 2;
  g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -len); g.stroke();
  g.strokeStyle = "#5d7680"; g.lineWidth = 1;
  for (let i = 0; i < len * 0.7; i += 6) { g.beginPath(); g.moveTo(-1.5, -len * 0.15 - i); g.lineTo(1.5, -len * 0.15 - i - 3); g.stroke(); }
  g.fillStyle = metalGrad(g, -6, 6);
  g.strokeStyle = INK; g.lineWidth = 1.2;
  g.beginPath(); g.ellipse(0, 6, 5, 9, 0, 0, Math.PI * 2); g.fill(); g.stroke();
  g.beginPath(); g.ellipse(0, -len - 5, 3.5, 6, 0, 0, Math.PI * 2); g.fill(); g.stroke();
  g.restore();
}

export function drawTray(g: G, x: number, y: number, w: number, angle = 0) {
  g.save();
  g.translate(x, y); g.rotate(angle);
  g.fillStyle = metalGrad(g, -w / 2, w / 2, true);
  g.strokeStyle = INK; g.lineWidth = 2;
  g.beginPath(); g.ellipse(0, 0, w / 2, 7, 0, 0, Math.PI * 2); g.fill(); g.stroke();
  g.strokeStyle = GLASS_LIGHT; g.lineWidth = 1.2;
  g.beginPath(); g.ellipse(0, -1, w / 2 - 2, 5, 0, Math.PI, Math.PI * 2); g.stroke();
  g.restore();
}

export function drawJigger(g: G, x: number, y: number, s: number) {
  g.save();
  g.translate(x, y);
  polygon(g, [[-s * 0.3, -s], [s * 0.3, -s], [s * 0.07, -s * 0.5], [s * 0.25, 0], [-s * 0.25, 0], [-s * 0.07, -s * 0.5]], metalGrad(g, -s * 0.3, s * 0.3), INK, 1.5);
  g.restore();
}

export function drawStrainer(g: G, x: number, y: number, s: number, angle = 0) {
  g.save();
  g.translate(x, y); g.rotate(angle);
  g.fillStyle = metalGrad(g, -s * 0.5, s * 0.5);
  g.strokeStyle = INK; g.lineWidth = 1.5;
  g.beginPath(); g.ellipse(0, 0, s * 0.5, s * 0.1, 0, 0, Math.PI * 2); g.fill(); g.stroke();
  g.fillRect(s * 0.45, -s * 0.04, s * 0.7, s * 0.08);
  g.strokeStyle = "#b9c0c8"; g.lineWidth = 1.2;
  for (let i = 0; i < 12; i++) { g.beginPath(); g.ellipse(-s * 0.42 + i * s * 0.07, s * 0.12, s * 0.04, s * 0.06, 0, 0, Math.PI * 2); g.stroke(); }
  g.restore();
}
