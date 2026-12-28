// Rendering: photographic Cocktail Embassy glassware (screen-blended product photos over
// physically-shaped liquids), plus procedural professional bar equipment and characters.
import type { Glass } from "./assets";
import { levelForFraction, innerHalf, clamp } from "./physics";

export const FONT = `ui-sans-serif, -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Roboto, sans-serif`;
export const MONO = `ui-monospace, "SF Mono", "JetBrains Mono", Menlo, monospace`;
type G = CanvasRenderingContext2D;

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

export function text(g: G, s: string, x: number, y: number, size = 16, color = "#eef3fb", align: CanvasTextAlign = "center", weight = 600, spacing = 0) {
  g.font = `${weight} ${size}px ${FONT}`;
  g.fillStyle = color;
  g.textAlign = align;
  g.textBaseline = "middle";
  const gl = g as G & { letterSpacing?: string };
  if ("letterSpacing" in gl) gl.letterSpacing = `${spacing}px`;
  g.fillText(s, x, y);
  if ("letterSpacing" in gl) gl.letterSpacing = "0px";
}

export interface LiquidOpts {
  frac: number; color: string; alpha?: number; tilt?: number; foam?: number; foamColor?: string;
  ice?: number; iceKind?: "cube" | "big" | "crushed"; ripple?: number; t?: number; bubbles?: boolean;
}
export interface GlassOpts { rot?: number; alpha?: number; liquid?: LiquidOpts; reflect?: boolean; frost?: number; glow?: number }

function interior(g: G, gl: Glass, left: number, top: number, w: number, h: number, yTop: number) {
  const N = 30, y1 = gl.bowlBottom;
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
  // body of liquid: below the (tilted) free surface
  g.save();
  g.translate(cx, surfY);
  g.rotate(tilt);
  const grad = g.createLinearGradient(0, 0, 0, Math.max(10, botY - surfY));
  grad.addColorStop(0, shade(L.color, 0.12));
  grad.addColorStop(0.55, L.color);
  grad.addColorStop(1, shade(L.color, -0.45));
  g.globalAlpha = alpha;
  g.fillStyle = grad;
  g.fillRect(-w * 1.5, 0, w * 3, h * 1.6);
  // inner refraction band near walls (light bending through curved glass)
  const edge = g.createLinearGradient(-hw, 0, hw, 0);
  edge.addColorStop(0, "rgba(0,0,0,0.35)");
  edge.addColorStop(0.18, "rgba(255,255,255,0.0)");
  edge.addColorStop(0.72, "rgba(255,255,255,0.08)");
  edge.addColorStop(0.86, "rgba(255,255,255,0.0)");
  edge.addColorStop(1, "rgba(0,0,0,0.35)");
  g.globalAlpha = 1;
  g.fillStyle = edge;
  g.fillRect(-w, 0, w * 2, h * 1.6);
  g.restore();
  // ice — floats with ~90% submerged (density 0.917)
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
    g.fillStyle = "rgba(255,255,255,0.55)";
    const t = L.t || 0;
    for (let i = 0; i < 10; i++) {
      const fx = ((i * 0.37) % 1 - 0.5) * hw * 1.4;
      const by = botY - ((t * 60 + i * 23) % Math.max(8, botY - surfY));
      g.beginPath(); g.arc(cx + fx, by, 1.1, 0, Math.PI * 2); g.fill();
    }
  }
  // foam head
  if (L.foam && L.foam > 0) {
    const fh = L.foam * h;
    g.save();
    g.translate(cx, surfY);
    g.rotate(tilt);
    const fg = g.createLinearGradient(0, -fh, 0, 0);
    fg.addColorStop(0, shade(L.foamColor || "#f3ead8", 0.2));
    fg.addColorStop(1, shade(L.foamColor || "#f3ead8", -0.12));
    g.fillStyle = fg;
    g.fillRect(-w, -fh, w * 2, fh + 2);
    g.fillStyle = "rgba(255,255,255,0.35)";
    for (let i = 0; i < 18; i++) {
      g.beginPath();
      g.arc(((i * 0.618) % 1 - 0.5) * hw * 2, -fh * ((i * 0.37) % 1), 1 + (i % 3), 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
  }
  g.restore();
  // meniscus / free surface seen in slight perspective
  const topY = surfY - (L.foam ? L.foam * h : 0);
  const topHalf = L.foam ? innerHalf(gl, clamp((topY - top) / h, gl.rimY, 1)) * w : hw;
  g.save();
  g.translate(cx, topY);
  g.rotate(tilt);
  g.globalAlpha = L.foam ? 0.95 : alpha * 0.9;
  g.fillStyle = L.foam ? shade(L.foamColor || "#f3ead8", 0.3) : shade(L.color, 0.28);
  g.beginPath();
  g.ellipse(0, 0, Math.max(1, topHalf * 0.98), Math.max(0.8, topHalf * 0.12), 0, 0, Math.PI * 2);
  g.fill();
  g.globalAlpha = 0.55;
  g.strokeStyle = "rgba(255,255,255,0.8)";
  g.lineWidth = 0.8;
  g.beginPath();
  g.ellipse(0, 0, Math.max(1, topHalf * 0.96), Math.max(0.8, topHalf * 0.11), 0, Math.PI * 1.05, Math.PI * 1.95);
  g.stroke();
  g.restore();
}

/** Draw a real Cocktail Embassy glass. (cx, bottomY) = centre of the foot on the counter. */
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
  g.globalCompositeOperation = "screen";
  if (gl.img.complete && gl.img.naturalWidth) {
    g.drawImage(gl.img, left, top, w, h);
    g.globalAlpha = A * (0.45 + (o.glow || 0));
    g.drawImage(gl.img, left, top, w, h); // studio rim-light boost
  }
  g.globalCompositeOperation = "source-over";
  if (o.frost && o.frost > 0) {
    g.save();
    interior(g, gl, left, top, w, h, gl.rimY);
    g.clip();
    g.globalAlpha = A * o.frost * 0.35;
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
  g.globalAlpha = a;
  g.globalCompositeOperation = "screen";
  if (gl.img.complete) g.drawImage(gl.img, cx - w / 2, bottomY - h, w, h);
  g.restore();
}

// ---------- Environment ----------
export function drawBackdrop(g: G, W: number, H: number, t = 0) {
  g.fillStyle = "#000";
  g.fillRect(0, 0, W, H);
  const r = g.createRadialGradient(W / 2, -60, 10, W / 2, -60, H * 0.95);
  r.addColorStop(0, "rgba(235,242,250,0.13)");
  r.addColorStop(0.45, "rgba(235,242,250,0.035)");
  r.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, W, H);
  // faint back-bar shelf hairlines
  g.fillStyle = "rgba(238,243,251,0.05)";
  g.fillRect(24, H * 0.2, W - 48, 1);
  g.fillRect(24, H * 0.34, W - 48, 1);
  g.globalAlpha = 0.04 + Math.sin(t * 0.7) * 0.01;
  g.fillStyle = "#fff";
  g.fillRect(W / 2 - 1, 0, 2, H * 0.12);
  g.globalAlpha = 1;
}

/** Glossy black bar top from y down, brushed-steel nosing, graphite front. */
export function drawCounter(g: G, W: number, y: number, H: number) {
  const top = g.createLinearGradient(0, y, 0, y + 46);
  top.addColorStop(0, "#0d0e10");
  top.addColorStop(1, "#050506");
  g.fillStyle = top;
  g.fillRect(0, y, W, 46);
  g.fillStyle = "rgba(238,243,251,0.35)";
  g.fillRect(0, y, W, 1);
  const edge = g.createLinearGradient(0, y + 46, 0, y + 56);
  edge.addColorStop(0, "#5e646c");
  edge.addColorStop(0.35, "#c3c9d1");
  edge.addColorStop(0.6, "#6b7178");
  edge.addColorStop(1, "#202226");
  g.fillStyle = edge;
  g.fillRect(0, y + 46, W, 10);
  const front = g.createLinearGradient(0, y + 56, 0, H);
  front.addColorStop(0, "#17181b");
  front.addColorStop(1, "#030303");
  g.fillStyle = front;
  g.fillRect(0, y + 56, W, H - y - 56);
  g.globalAlpha = 0.05;
  g.fillStyle = "#fff";
  for (let i = 0; i < 26; i++) g.fillRect(0, y + 60 + i * 7 + (i % 3), W, 1);
  g.globalAlpha = 1;
}

export function metalGrad(g: G, x0: number, x1: number, dark = false) {
  const m = g.createLinearGradient(x0, 0, x1, 0);
  const s = dark ? ["#1d1f23", "#6d737b", "#2a2d31", "#a9b0b8", "#24262a"] : ["#3b3f45", "#d9dee5", "#6b7179", "#f3f6f9", "#4a4f56"];
  [0, 0.28, 0.5, 0.72, 1].forEach((p, i) => m.addColorStop(p, s[i]));
  return m;
}

// ---------- Bar equipment ----------
export function drawBottle(g: G, x: number, baseY: number, h: number, color: string, label: string, angle = 0, fill = 0.8, pivotY?: number) {
  const bw = h * 0.3, neckW = h * 0.085, bodyH = h * 0.58, shoulder = h * 0.12;
  g.save();
  const py = pivotY ?? baseY;
  g.translate(x, py); g.rotate(angle); g.translate(0, baseY - py);
  // liquid
  g.save();
  g.beginPath();
  g.roundRect(-bw / 2 + 2, -bodyH + 2, bw - 4, bodyH - 4, 6);
  g.clip();
  g.fillStyle = rgba(color, 0.85);
  g.fillRect(-bw, -bodyH * fill, bw * 2, bodyH);
  g.restore();
  // glass body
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
  const gg = g.createLinearGradient(-bw / 2, 0, bw / 2, 0);
  gg.addColorStop(0, "rgba(20,24,28,0.55)");
  gg.addColorStop(0.2, "rgba(255,255,255,0.18)");
  gg.addColorStop(0.5, "rgba(30,34,38,0.25)");
  gg.addColorStop(0.85, "rgba(255,255,255,0.08)");
  gg.addColorStop(1, "rgba(10,10,12,0.6)");
  g.fillStyle = gg;
  g.fill();
  g.strokeStyle = "rgba(230,238,246,0.55)";
  g.lineWidth = 1;
  g.stroke();
  // metal pour spout
  g.fillStyle = metalGrad(g, -neckW / 2, neckW / 2);
  g.fillRect(-neckW / 2 - 1, -h * 0.98, neckW + 2, h * 0.05);
  g.beginPath();
  g.moveTo(-2, -h * 0.98); g.lineTo(-1, -h * 1.08); g.lineTo(3, -h * 1.08); g.lineTo(3, -h * 0.98); g.fill();
  // label
  g.fillStyle = "#e9e4d8";
  g.fillRect(-bw / 2 + 4, -bodyH * 0.72, bw - 8, bodyH * 0.36);
  g.fillStyle = "#121212";
  g.fillRect(-bw / 2 + 4, -bodyH * 0.72, bw - 8, 3);
  const fs = Math.max(6, Math.min(bw * 0.17, 12));
  const words = label.toUpperCase().split(" ");
  words.slice(0, 3).forEach((wd, i) => text(g, wd, 0, -bodyH * 0.6 + i * fs * 1.1, fs, "#111", "center", 700, 0.5));
  g.fillStyle = "rgba(255,255,255,0.35)";
  g.fillRect(-bw / 2 + 4, -bodyH + 4, 3, bodyH - 10);
  g.restore();
}

/** Boston shaker: weighted tin + cheater tin, brushed steel, frost builds as it chills. */
export function drawShaker(g: G, x: number, y: number, h: number, frost: number, angle = 0) {
  g.save();
  g.translate(x, y); g.rotate(angle);
  const big = h * 0.6, small = h * 0.46, wTop = h * 0.36, wBot = h * 0.27;
  g.beginPath();
  g.moveTo(-wBot / 2, 0); g.lineTo(-wTop / 2, -big); g.lineTo(wTop / 2, -big); g.lineTo(wBot / 2, 0); g.closePath();
  g.fillStyle = metalGrad(g, -wTop / 2, wTop / 2);
  g.fill();
  g.save();
  g.translate(0, -big + h * 0.05); g.rotate(-0.06);
  const sw0 = wTop * 0.9, sw1 = wTop * 0.66;
  g.beginPath();
  g.moveTo(-sw0 / 2, 0); g.lineTo(-sw1 / 2, -small); g.lineTo(sw1 / 2, -small); g.lineTo(sw0 / 2, 0); g.closePath();
  g.fillStyle = metalGrad(g, -sw0 / 2, sw0 / 2, true);
  g.fill();
  g.fillStyle = "rgba(255,255,255,0.25)";
  g.fillRect(-sw1 / 2, -small, sw1, 2);
  g.restore();
  g.fillStyle = "rgba(255,255,255,0.4)";
  g.fillRect(-wTop / 2, -big, wTop, 2);
  if (frost > 0) {
    g.globalAlpha = clamp(frost, 0, 1) * 0.75;
    g.fillStyle = "#e8f1f8";
    for (let i = 0; i < 90; i++) {
      const fy = -((i * 37) % 100) / 100 * big;
      const ww = wBot + (wTop - wBot) * (-fy / big);
      const fx = (((i * 61) % 100) / 100 - 0.5) * ww * 0.92;
      g.fillRect(fx, fy, 2, 2);
    }
    g.globalAlpha = clamp(frost, 0, 1) * 0.25;
    g.beginPath();
    g.moveTo(-wBot / 2, 0); g.lineTo(-wTop / 2, -big); g.lineTo(wTop / 2, -big); g.lineTo(wBot / 2, 0); g.closePath();
    g.fill();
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
  const gr = g.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r * 1.1);
  gr.addColorStop(0, shade(c.peel, 0.35));
  gr.addColorStop(0.6, c.peel);
  gr.addColorStop(1, c.dark);
  g.fillStyle = gr;
  g.beginPath();
  g.ellipse(0, 0, rx, r, 0, 0, Math.PI * 2);
  g.fill();
  if (kind === "lemon") {
    g.beginPath(); g.ellipse(rx, 0, r * 0.14, r * 0.12, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.ellipse(-rx, 0, r * 0.12, r * 0.1, 0, 0, Math.PI * 2); g.fill();
  }
  g.fillStyle = rgba(c.dark, 0.35);
  for (let i = 0; i < 14; i++) {
    const ang = i * 2.39, d = ((i * 0.37) % 1) * r * 0.8;
    g.fillRect(Math.cos(ang) * d, Math.sin(ang) * d, 1.2, 1.2);
  }
  g.fillStyle = "#4b5a1c";
  g.beginPath(); g.arc(rx * 0.75, -r * 0.2, Math.max(1.2, r * 0.08), 0, Math.PI * 2); g.fill();
  g.restore();
  g.fillStyle = "rgba(255,255,255,0.35)";
  g.beginPath(); g.ellipse(x - r * 0.35, y - r * 0.45, r * 0.3, r * 0.16, -0.5, 0, Math.PI * 2); g.fill();
}

export function drawWheel(g: G, kind: CitrusKind, x: number, y: number, r: number, a = 0, edgeOn = 1) {
  const c = CITRUS[kind];
  g.save();
  g.translate(x, y); g.rotate(a); g.scale(edgeOn, 1);
  g.fillStyle = c.peel; g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#fbf6df"; g.beginPath(); g.arc(0, 0, r * 0.88, 0, Math.PI * 2); g.fill();
  g.fillStyle = c.pulp;
  for (let i = 0; i < 9; i++) {
    const a0 = (i / 9) * Math.PI * 2 + 0.05, a1 = ((i + 1) / 9) * Math.PI * 2 - 0.05;
    g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, r * 0.8, a0, a1); g.closePath(); g.fill();
  }
  g.fillStyle = "rgba(255,255,255,0.3)";
  g.beginPath(); g.arc(0, 0, r * 0.12, 0, Math.PI * 2); g.fill();
  g.restore();
}

export function drawIce(g: G, x: number, y: number, s: number, a = 0, alpha = 1, inLiquid = false) {
  g.save();
  g.translate(x, y); g.rotate(a);
  g.globalAlpha *= alpha;
  const gr = g.createLinearGradient(-s / 2, -s / 2, s / 2, s / 2);
  gr.addColorStop(0, "rgba(255,255,255,0.55)");
  gr.addColorStop(0.45, inLiquid ? "rgba(220,236,248,0.18)" : "rgba(200,220,236,0.22)");
  gr.addColorStop(1, "rgba(255,255,255,0.4)");
  g.fillStyle = gr;
  g.beginPath(); g.roundRect(-s / 2, -s / 2, s, s, s * 0.16); g.fill();
  g.strokeStyle = "rgba(255,255,255,0.75)"; g.lineWidth = 1; g.stroke();
  g.strokeStyle = "rgba(255,255,255,0.35)";
  g.beginPath(); g.moveTo(-s * 0.3, -s * 0.18); g.lineTo(s * 0.22, -s * 0.3); g.moveTo(-s * 0.2, s * 0.25); g.lineTo(s * 0.3, s * 0.05); g.stroke();
  g.fillStyle = "rgba(255,255,255,0.8)";
  g.fillRect(-s * 0.38, -s * 0.38, s * 0.2, 2);
  g.restore();
}

export type Mood = "happy" | "shock" | "sad" | "angry" | "dead" | "calm" | "wink";
/** Quirky bean characters — the humour layer, kept monochrome-graphite to suit the brand. */
export function drawBean(g: G, x: number, y: number, s: number, color: string, mood: Mood = "calm", t = 0, bowtie = false) {
  g.save();
  g.translate(x, y);
  const bob = Math.sin(t * 6) * s * 0.02;
  g.translate(0, bob);
  g.strokeStyle = shade(color, -0.4); g.lineWidth = s * 0.06; g.lineCap = "round";
  g.beginPath(); g.moveTo(-s * 0.15, -s * 0.05); g.lineTo(-s * 0.18, s * 0.12); g.moveTo(s * 0.15, -s * 0.05); g.lineTo(s * 0.18, s * 0.12); g.stroke();
  const gr = g.createRadialGradient(-s * 0.15, -s * 0.75, s * 0.05, 0, -s * 0.5, s * 0.6);
  gr.addColorStop(0, shade(color, 0.3)); gr.addColorStop(1, color);
  g.fillStyle = gr;
  g.beginPath(); g.ellipse(0, -s * 0.5, s * 0.33, s * 0.5, 0, 0, Math.PI * 2); g.fill();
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
    g.beginPath(); g.moveTo(0, by); g.lineTo(-s * 0.1, by - s * 0.05); g.lineTo(-s * 0.1, by + s * 0.05); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(0, by); g.lineTo(s * 0.1, by - s * 0.05); g.lineTo(s * 0.1, by + s * 0.05); g.closePath(); g.fill();
  }
  g.restore();
}

export function drawHand(g: G, x: number, y: number, s: number, open = true, angle = 0) {
  g.save();
  g.translate(x, y); g.rotate(angle);
  g.fillStyle = "#f4f4f2";
  g.strokeStyle = "#9aa0a6"; g.lineWidth = 1;
  g.beginPath(); g.roundRect(-s * 0.3, -s * 0.2, s * 0.6, s * 0.55, s * 0.18); g.fill(); g.stroke();
  for (let i = 0; i < 4; i++) {
    const fx = -s * 0.24 + i * s * 0.16, fl = open ? s * (0.42 - Math.abs(i - 1.5) * 0.05) : s * 0.18;
    g.beginPath(); g.roundRect(fx - s * 0.06, -s * 0.2 - fl, s * 0.12, fl + s * 0.1, s * 0.06); g.fill(); g.stroke();
  }
  g.beginPath(); g.ellipse(s * 0.34, open ? -s * 0.05 : s * 0.02, s * 0.08, s * 0.2, open ? -0.8 : -0.2, 0, Math.PI * 2); g.fill(); g.stroke();
  g.fillStyle = "#1b1c1f";
  g.fillRect(-s * 0.32, s * 0.32, s * 0.64, s * 0.14);
  g.restore();
}

export function drawKnife(g: G, x: number, y: number, len: number, angle = 0) {
  g.save();
  g.translate(x, y); g.rotate(angle);
  const bl = len * 0.62;
  g.beginPath();
  g.moveTo(0, 0); g.lineTo(bl, 0); g.quadraticCurveTo(bl * 0.98, len * 0.11, bl * 0.75, len * 0.12); g.lineTo(0, len * 0.12); g.closePath();
  const m = g.createLinearGradient(0, 0, 0, len * 0.12);
  m.addColorStop(0, "#f6f8fa"); m.addColorStop(0.5, "#9aa1a9"); m.addColorStop(1, "#dfe3e8");
  g.fillStyle = m; g.fill();
  g.fillStyle = "#121314";
  g.beginPath(); g.roundRect(-len * 0.38, -len * 0.01, len * 0.4, len * 0.14, len * 0.04); g.fill();
  g.fillStyle = "#b8bec5";
  [-0.3, -0.18, -0.06].forEach((p) => { g.beginPath(); g.arc(len * p, len * 0.06, len * 0.012, 0, Math.PI * 2); g.fill(); });
  g.restore();
}

export function drawPick(g: G, x: number, y: number, len: number) {
  g.save();
  g.strokeStyle = metalGrad(g, x - 3, x + 3);
  g.lineWidth = 2.4;
  g.beginPath(); g.moveTo(x, y - len); g.lineTo(x, y); g.stroke();
  g.lineWidth = 2;
  g.beginPath(); g.arc(x, y - len - 7, 7, 0, Math.PI * 2); g.stroke();
  g.restore();
}

export function drawMixingGlass(g: G, x: number, baseY: number, h: number, color: string, frac: number, swirl = 0, t = 0) {
  const w = h * 0.62;
  g.save();
  g.translate(x, baseY);
  const top = -h, lh = h * 0.9 * frac;
  g.save();
  g.beginPath(); g.roundRect(-w / 2 + 3, top + 4, w - 6, h - 10, 6); g.clip();
  g.fillStyle = rgba(color, 0.8);
  g.beginPath();
  g.moveTo(-w / 2, -8);
  const depth = Math.min(h * 0.25, swirl * swirl * 0.004);
  for (let i = 0; i <= 20; i++) {
    const xx = -w / 2 + (w * i) / 20, r = (xx / (w / 2));
    g.lineTo(xx, -8 - lh + depth * (1 - r * r) - depth * 0.33);
  }
  g.lineTo(w / 2, -8); g.closePath(); g.fill();
  g.restore();
  g.strokeStyle = "rgba(230,238,246,0.7)"; g.lineWidth = 1.4;
  g.beginPath(); g.roundRect(-w / 2, top, w, h, [4, 4, 10, 10]); g.stroke();
  g.strokeStyle = "rgba(230,238,246,0.14)"; g.lineWidth = 1;
  for (let i = -6; i <= 6; i++) {
    const off = ((t * swirl * 0.0) + i * w * 0.14);
    g.beginPath(); g.moveTo(off - w * 0.2, -8); g.lineTo(off + w * 0.2, top + h * 0.45); g.stroke();
    g.beginPath(); g.moveTo(off + w * 0.2, -8); g.lineTo(off - w * 0.2, top + h * 0.45); g.stroke();
  }
  g.fillStyle = "rgba(255,255,255,0.22)";
  g.fillRect(-w / 2 + 5, top + 6, 3, h - 20);
  g.fillStyle = "rgba(230,238,246,0.25)";
  g.fillRect(-w / 2, -8, w, 8);
  g.restore();
}

export function drawBarSpoon(g: G, x: number, y: number, len: number, angle = 0) {
  g.save();
  g.translate(x, y); g.rotate(angle);
  g.strokeStyle = "#c9cfd6"; g.lineWidth = 2.2;
  g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -len); g.stroke();
  g.strokeStyle = "#5d636b"; g.lineWidth = 1;
  for (let i = 0; i < len * 0.7; i += 5) { g.beginPath(); g.moveTo(-1.5, -len * 0.15 - i); g.lineTo(1.5, -len * 0.15 - i - 3); g.stroke(); }
  g.fillStyle = metalGrad(g, -6, 6);
  g.beginPath(); g.ellipse(0, 6, 5, 9, 0, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.ellipse(0, -len - 5, 3.5, 6, 0, 0, Math.PI * 2); g.fill();
  g.restore();
}

export function drawTray(g: G, x: number, y: number, w: number, angle = 0) {
  g.save();
  g.translate(x, y); g.rotate(angle);
  g.fillStyle = metalGrad(g, -w / 2, w / 2, true);
  g.beginPath(); g.ellipse(0, 0, w / 2, 7, 0, 0, Math.PI * 2); g.fill();
  g.strokeStyle = "rgba(230,238,246,0.6)"; g.lineWidth = 1.2;
  g.beginPath(); g.ellipse(0, -1, w / 2 - 2, 5, 0, Math.PI, Math.PI * 2); g.stroke();
  g.restore();
}

export function drawJigger(g: G, x: number, y: number, s: number) {
  g.save();
  g.translate(x, y);
  g.fillStyle = metalGrad(g, -s * 0.3, s * 0.3);
  g.beginPath(); g.moveTo(-s * 0.3, -s); g.lineTo(s * 0.3, -s); g.lineTo(s * 0.07, -s * 0.5); g.lineTo(s * 0.25, 0); g.lineTo(-s * 0.25, 0); g.lineTo(-s * 0.07, -s * 0.5); g.closePath(); g.fill();
  g.restore();
}

export function drawStrainer(g: G, x: number, y: number, s: number, angle = 0) {
  g.save();
  g.translate(x, y); g.rotate(angle);
  g.fillStyle = metalGrad(g, -s * 0.5, s * 0.5);
  g.beginPath(); g.ellipse(0, 0, s * 0.5, s * 0.1, 0, 0, Math.PI * 2); g.fill();
  g.fillRect(s * 0.45, -s * 0.04, s * 0.7, s * 0.08);
  g.strokeStyle = "#b9c0c8"; g.lineWidth = 1.2;
  for (let i = 0; i < 12; i++) { g.beginPath(); g.ellipse(-s * 0.42 + i * s * 0.07, s * 0.12, s * 0.04, s * 0.06, 0, 0, Math.PI * 2); g.stroke(); }
  g.restore();
}
