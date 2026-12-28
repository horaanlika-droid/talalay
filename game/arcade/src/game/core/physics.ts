// Lightweight real-time physics for the bar: rigid bodies, liquid volume/level from
// real glass profiles, sloshing surfaces, and particles (droplets, shards, foam, glints).
import type { Glass } from "./assets";

export const GRAVITY = 2200; // px/s² (≈ 1 px per mm, slightly slowed for readability)
export const WALL = 0.014; // glass wall thickness as a fraction of glass width

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const rand = (a: number, b: number) => a + Math.random() * (b - a);

export interface Body {
  x: number; y: number; vx: number; vy: number;
  a: number; va: number; // angle, angular velocity
  r: number; // collision radius
  m: number; // mass (g)
  e: number; // restitution
  mu: number; // friction
}
export const body = (o: Partial<Body>): Body => ({ x: 0, y: 0, vx: 0, vy: 0, a: 0, va: 0, r: 10, m: 1, e: 0.4, mu: 0.3, ...o });

export function integrate(b: Body, dt: number, g = GRAVITY, drag = 0.02) {
  b.vy += g * dt;
  b.vx *= 1 - drag * dt;
  b.vy *= 1 - drag * dt;
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  b.a += b.va * dt;
}

/** Circle vs horizontal floor with restitution, Coulomb friction and rolling coupling. Returns impact speed. */
export function floorCollide(b: Body, floorY: number, rolling = true): number {
  if (b.y + b.r < floorY) return 0;
  b.y = floorY - b.r;
  const impact = b.vy;
  if (b.vy > 0) b.vy = -b.vy * b.e;
  if (Math.abs(b.vy) < 40) b.vy = 0;
  if (rolling) {
    // contact point slip → friction torque drives angular velocity toward rolling (v = ωr)
    const slip = b.vx - b.va * b.r;
    const k = Math.min(1, b.mu * 1.2);
    b.vx -= slip * k * (2 / 7);
    b.va = b.vx / b.r * k + b.va * (1 - k);
  } else {
    b.vx *= 1 - b.mu * 0.5;
    b.va *= 0.6;
  }
  return impact;
}

export function wallCollide(b: Body, minX: number, maxX: number) {
  if (b.x - b.r < minX) { b.x = minX + b.r; b.vx = Math.abs(b.vx) * b.e; }
  if (b.x + b.r > maxX) { b.x = maxX - b.r; b.vx = -Math.abs(b.vx) * b.e; }
}

/** Elastic-ish collision between two circles, momentum-conserving with mass ratio. */
export function circleCollide(a: Body, b: Body) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const d = Math.hypot(dx, dy), min = a.r + b.r;
  if (d === 0 || d >= min) return false;
  const nx = dx / d, ny = dy / d, overlap = min - d;
  const tm = a.m + b.m;
  a.x -= nx * overlap * (b.m / tm); a.y -= ny * overlap * (b.m / tm);
  b.x += nx * overlap * (a.m / tm); b.y += ny * overlap * (a.m / tm);
  const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (rv > 0) return true;
  const e = Math.min(a.e, b.e);
  const j = (-(1 + e) * rv) / (1 / a.m + 1 / b.m);
  a.vx -= (j / a.m) * nx; a.vy -= (j / a.m) * ny;
  b.vx += (j / b.m) * nx; b.vy += (j / b.m) * ny;
  return true;
}

/** Damped spring (critically tunable) used for smoothing hands, trays and wobbles. */
export class Spring {
  v = 0;
  constructor(public x = 0, public k = 120, public c = 14) {}
  step(target: number, dt: number) {
    const f = (target - this.x) * this.k - this.v * this.c;
    this.v += f * dt;
    this.x += this.v * dt;
    return this.x;
  }
}

/**
 * Liquid free-surface tilt. In an accelerating container the surface aligns perpendicular
 * to the effective gravity (g − a): θ = atan(−a / g). The surface lags behind with an
 * underdamped oscillation (first sloshing mode).
 */
export class Slosh {
  angle = 0; vel = 0; ripple = 0; rippleV = 0;
  constructor(public freq = 9, public damp = 2.2) {}
  step(ax: number, dt: number, containerAngle = 0) {
    const target = Math.atan2(-ax, GRAVITY) - containerAngle;
    const f = (target - this.angle) * this.freq * this.freq - this.vel * this.damp;
    this.vel += f * dt;
    this.angle += this.vel * dt;
    this.rippleV += (-this.ripple * 260 - this.rippleV * 6) * dt;
    this.ripple += this.rippleV * dt;
    return this.angle;
  }
  kick(v: number) { this.rippleV += v; }
}

// ---------- Volume ↔ level using the measured glass profile (solid of revolution) ----------
const volCache = new Map<string, { ys: number[]; cum: number[] }>();

function table(gl: Glass) {
  let t = volCache.get(gl.slug);
  if (t) return t;
  const P = gl.profile, N = P.length;
  const top = gl.rimY, bot = gl.bowlBottom;
  const steps = 80;
  const ys: number[] = [], cum: number[] = [];
  let acc = 0;
  for (let i = 0; i <= steps; i++) {
    const y = bot - (bot - top) * (i / steps); // from bottom up
    const r = Math.max(0, profileAt(P, y, N) - WALL) * gl.aspect;
    if (i > 0) acc += Math.PI * r * r * ((bot - top) / steps);
    ys.push(y); cum.push(acc);
  }
  for (let i = 0; i < cum.length; i++) cum[i] /= acc || 1;
  t = { ys, cum };
  volCache.set(gl.slug, t);
  return t;
}

export function profileAt(P: number[], y: number, N = P.length) {
  const f = clamp(y * N - 0.5, 0, N - 1);
  const i = Math.floor(f), t = f - i;
  return lerp(P[i], P[Math.min(N - 1, i + 1)], t);
}

/** Normalised y (0 top … 1 bottom of photo) of the liquid surface for a given brimful volume fraction. */
export function levelForFraction(gl: Glass, frac: number) {
  const { ys, cum } = table(gl);
  if (frac <= 0) return ys[0];
  if (frac >= 1) return ys[ys.length - 1] - (frac - 1) * 0.05;
  for (let i = 1; i < cum.length; i++) {
    if (cum[i] >= frac) {
      const t = (frac - cum[i - 1]) / (cum[i] - cum[i - 1] || 1);
      return lerp(ys[i - 1], ys[i], t);
    }
  }
  return ys[ys.length - 1];
}

/** Inner half-width (fraction of glass width) at normalised y. */
export const innerHalf = (gl: Glass, y: number) => Math.max(0, profileAt(gl.profile, y) - WALL);

// ---------- Particles ----------
export interface Particle {
  kind: "drop" | "spark" | "shard" | "bubble" | "foam" | "chip" | "text" | "leaf";
  x: number; y: number; vx: number; vy: number;
  a: number; va: number; life: number; max: number;
  size: number; color: string;
  g: number; floor?: number; bounce?: number;
  img?: HTMLImageElement; tri?: number[]; sx?: number; sy?: number; sw?: number; sh?: number; dw?: number; dh?: number;
  text?: string;
}

export class Particles {
  list: Particle[] = [];
  add(p: Partial<Particle>) {
    const q: Particle = { kind: "drop", x: 0, y: 0, vx: 0, vy: 0, a: 0, va: 0, life: 1, max: 1, size: 3, color: "#fff", g: GRAVITY, ...p };
    q.max = q.life;
    this.list.push(q);
    if (this.list.length > 900) this.list.splice(0, this.list.length - 900);
    return q;
  }
  splash(x: number, y: number, color: string, n = 12, power = 260) {
    for (let i = 0; i < n; i++) {
      const ang = -Math.PI / 2 + rand(-1.1, 1.1);
      const sp = rand(0.3, 1) * power;
      this.add({ kind: "drop", x, y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, life: rand(0.35, 0.8), size: rand(1.2, 3.2), color, floor: undefined });
    }
  }
  glints(x: number, y: number, n = 10, spread = 40) {
    for (let i = 0; i < n; i++)
      this.add({ kind: "spark", x: x + rand(-spread, spread), y: y + rand(-spread, spread) * 0.5, vx: rand(-60, 60), vy: rand(-140, -20), life: rand(0.3, 0.7), size: rand(1, 2.4), color: "#ffffff", g: 300 });
  }
  text(x: number, y: number, text: string, color = "#eef3fb", size = 22) {
    this.add({ kind: "text", x, y, vx: 0, vy: -60, life: 0.9, size, color, text, g: 0 });
  }
  update(dt: number) {
    const L = this.list;
    for (let i = L.length - 1; i >= 0; i--) {
      const p = L[i];
      p.life -= dt;
      if (p.life <= 0) { L.splice(i, 1); continue; }
      p.vy += p.g * dt;
      if (p.kind === "bubble") { p.vx *= 0.96; p.x += Math.sin(p.life * 20 + p.size) * 0.3; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.a += p.va * dt;
      if (p.floor !== undefined && p.y > p.floor) {
        p.y = p.floor;
        p.vy = -p.vy * (p.bounce ?? 0.3);
        p.vx *= 0.7; p.va *= 0.6;
        if (Math.abs(p.vy) < 30) { p.vy = 0; p.g = 0; p.vx *= 0.9; }
      }
    }
  }
  render(g: CanvasRenderingContext2D) {
    for (const p of this.list) {
      const t = p.life / p.max;
      if (p.kind === "drop" || p.kind === "chip") {
        g.globalAlpha = Math.min(1, t * 2);
        g.fillStyle = p.color;
        g.beginPath();
        const sp = Math.hypot(p.vx, p.vy);
        const st = Math.min(3, 1 + sp / 400);
        g.ellipse(p.x, p.y, p.size, p.size * st, Math.atan2(p.vy, p.vx) - Math.PI / 2, 0, Math.PI * 2);
        g.fill();
        if (p.kind === "drop" && p.size > 1.8) {
          g.fillStyle = "rgba(255,255,255,0.6)";
          g.fillRect(p.x - p.size * 0.35, p.y - p.size * 0.5, p.size * 0.5, p.size * 0.5);
        }
      } else if (p.kind === "spark") {
        g.globalAlpha = t;
        g.fillStyle = p.color;
        g.save(); g.translate(p.x, p.y); g.rotate(Math.PI / 4);
        g.fillRect(-p.size * 2.5, -p.size * 0.25, p.size * 5, p.size * 0.5);
        g.fillRect(-p.size * 0.25, -p.size * 2.5, p.size * 0.5, p.size * 5);
        g.restore();
      } else if (p.kind === "bubble" || p.kind === "foam") {
        g.globalAlpha = Math.min(1, t * 1.5) * (p.kind === "foam" ? 0.9 : 0.6);
        g.strokeStyle = p.color; g.lineWidth = 0.8;
        g.fillStyle = p.kind === "foam" ? p.color : "rgba(255,255,255,0.08)";
        g.beginPath(); g.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        if (p.kind === "foam") g.fill(); else g.stroke();
      } else if (p.kind === "leaf") {
        g.globalAlpha = Math.min(1, t * 2);
        g.save(); g.translate(p.x, p.y); g.rotate(p.a);
        g.fillStyle = p.color; g.beginPath(); g.ellipse(0, 0, p.size, p.size * 0.45, 0, 0, Math.PI * 2); g.fill();
        g.restore();
      } else if (p.kind === "shard" && p.img && p.tri) {
        g.globalAlpha = Math.min(1, t * 2.5);
        g.save();
        g.translate(p.x, p.y); g.rotate(p.a);
        g.beginPath();
        g.moveTo(p.tri[0], p.tri[1]); g.lineTo(p.tri[2], p.tri[3]); g.lineTo(p.tri[4], p.tri[5]); g.closePath();
        g.save(); g.clip();
        g.globalCompositeOperation = "screen";
        g.drawImage(p.img, -p.sx!, -p.sy!, p.dw!, p.dh!);
        g.restore();
        g.strokeStyle = "rgba(235,242,250,0.55)"; g.lineWidth = 0.7; g.stroke();
        g.restore();
      } else if (p.kind === "text" && p.text) {
        g.globalAlpha = Math.min(1, t * 2);
        g.fillStyle = p.color;
        g.font = `700 ${p.size}px ui-sans-serif, -apple-system, "SF Pro Display", "Segoe UI", sans-serif`;
        g.textAlign = "center";
        g.fillText(p.text, p.x, p.y);
      }
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = "source-over";
  }
}

/** Break a real glass photograph into rigid triangular shards that fly with momentum. */
export function shatter(ps: Particles, gl: Glass, cx: number, bottomY: number, h: number, vx = 0, vy = 0, floor?: number) {
  const w = h * gl.aspect;
  const left = cx - w / 2, top = bottomY - h;
  const cols = 4, rows = 6;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const yN = (r + 0.5) / rows;
      const half = profileAt(gl.profile, yN);
      if (half < 0.04) continue;
      const x0 = 0.5 - half + (c / cols) * half * 2, x1 = 0.5 - half + ((c + 1) / cols) * half * 2;
      const y0 = r / rows, y1 = (r + 1) / rows;
      for (let k = 0; k < 2; k++) {
        const pts = k === 0 ? [x0, y0, x1, y0, x0, y1] : [x1, y0, x1, y1, x0, y1];
        const jit = pts.map((v, i) => v + (i % 2 === 0 ? rand(-0.04, 0.04) : rand(-0.03, 0.03)));
        const mx = (jit[0] + jit[2] + jit[4]) / 3, my = (jit[1] + jit[3] + jit[5]) / 3;
        const tri = jit.map((v, i) => (i % 2 === 0 ? (v - mx) * w : (v - my) * h));
        const px = left + mx * w, py = top + my * h;
        const dir = Math.atan2(py - (bottomY - h * 0.2), px - cx);
        const sp = rand(120, 420);
        ps.add({
          kind: "shard", x: px, y: py, vx: vx * 0.4 + Math.cos(dir) * sp, vy: vy * 0.2 + Math.sin(dir) * sp - rand(100, 380),
          a: 0, va: rand(-14, 14), life: rand(1.2, 1.9), img: gl.img, tri, sx: mx * w, sy: my * h, dw: w, dh: h,
          floor, bounce: 0.25,
        });
      }
    }
  }
  ps.glints(cx, bottomY - 10, 16, w * 0.6);
}
