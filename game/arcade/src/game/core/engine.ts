import { GLASSES, glassBySlug, type Glass } from "./assets";
import { Particles, clamp } from "./physics";
import { sfx, initAudio } from "./audio";
import { drawBackdrop, text, drawBean, drawGlass, MONO } from "./render";
import type { Ctx, MiniGame, MiniGameDef } from "./types";
import { COCKTAILS, pickLine, type Cocktail } from "../data/catalog";

export type Mode = "run" | "daily" | "practice";
export interface RunResult { id: string; ok: boolean; perfect: boolean }
export interface RunSummary {
  mode: Mode; score: number; level: number; played: number; wins: number; perfects: number;
  bestCombo: number; broken: number; results: RunResult[]; learned: string[]; completed: boolean; seed: string;
}

export function mulberry32(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const hashStr = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };

interface Current { def: MiniGameDef; game: MiniGame; dur: number; t: number; outcome?: "win" | "fail"; perfect?: boolean; reason?: string; points?: number; idx: number }

export interface EngineOpts {
  defs: MiniGameDef[]; pool: Glass[]; mode: Mode; seed?: string; practiceId?: string; dailyLength?: number;
  onEnd: (s: RunSummary) => void; onPauseRequest?: () => void;
}

export class Engine {
  W = 400; H = 720;
  g: CanvasRenderingContext2D;
  raf = 0; last = 0; paused = false; dead = false;
  dpr = 1; scale = 1; ox = 0; oy = 0;
  rng: () => number;
  state: "intro" | "play" | "result" | "levelup" | "over" = "intro";
  stateT = 0; time = 0;
  lives = 3; score = 0; combo = 0; bestCombo = 0; level = 1; played = 0; wins = 0; perfects = 0; broken = 0;
  cur: Current | null = null;
  bag: MiniGameDef[] = [];
  lastId = "";
  fx = new Particles();
  shakeT = 0; shakeA = 0; flashT = 0; flashC = "#fff";
  results: RunResult[] = [];
  learned = new Set<string>();
  ended = false;
  lifeGlass: Glass;
  private listeners: [EventTarget, string, EventListener][] = [];

  constructor(public canvas: HTMLCanvasElement, public o: EngineOpts) {
    this.g = canvas.getContext("2d")!;
    this.rng = mulberry32(hashStr(o.seed || String(Math.random())));
    this.lifeGlass = glassBySlug("the-usual-rocks");
  }

  start() {
    initAudio();
    const on = (t: EventTarget, n: string, f: EventListener) => { t.addEventListener(n, f, { passive: false } as AddEventListenerOptions); this.listeners.push([t, n, f]); };
    on(window, "resize", () => this.resize());
    on(this.canvas, "pointerdown", ((e: PointerEvent) => { e.preventDefault(); initAudio(); this.canvas.setPointerCapture?.(e.pointerId); const p = this.toL(e); this.pdown(p.x, p.y); }) as EventListener);
    on(this.canvas, "pointermove", ((e: PointerEvent) => { const p = this.toL(e); if (this.state === "play" && !this.paused) this.cur?.game.move?.(p.x, p.y); }) as EventListener);
    on(this.canvas, "pointerup", ((e: PointerEvent) => { const p = this.toL(e); if (this.state === "play" && !this.paused) this.cur?.game.up?.(p.x, p.y); }) as EventListener);
    on(this.canvas, "pointercancel", ((e: PointerEvent) => { const p = this.toL(e); this.cur?.game.up?.(p.x, p.y); }) as EventListener);
    on(window, "keydown", ((e: KeyboardEvent) => this.keyEv(e, true)) as EventListener);
    on(window, "keyup", ((e: KeyboardEvent) => this.keyEv(e, false)) as EventListener);
    this.resize();
    this.next();
    this.last = performance.now();
    const loop = (now: number) => {
      if (this.dead) return;
      const dt = Math.min(1 / 30, (now - this.last) / 1000);
      this.last = now;
      if (!this.paused) this.update(dt);
      this.render();
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  destroy() {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    this.listeners.forEach(([t, n, f]) => t.removeEventListener(n, f));
    sfx.pour(false);
  }

  setPaused(p: boolean) { this.paused = p; if (p) sfx.pour(false); this.last = performance.now(); }

  resize() {
    const r = this.canvas.parentElement!.getBoundingClientRect();
    this.dpr = Math.min(2.5, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(r.width * this.dpr);
    this.canvas.height = Math.round(r.height * this.dpr);
    this.scale = Math.min(r.width / this.W, r.height / this.H);
    this.ox = (r.width - this.W * this.scale) / 2;
    this.oy = (r.height - this.H * this.scale) / 2;
  }

  toL(e: PointerEvent) {
    const r = this.canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left - this.ox) / this.scale, y: (e.clientY - r.top - this.oy) / this.scale };
  }

  keyEv(e: KeyboardEvent, down: boolean) {
    let k = e.key.toLowerCase();
    if (k === " ") k = "space";
    if (["space", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(k)) e.preventDefault();
    if (e.repeat && down) return;
    if (down && (k === "escape" || k === "p")) { this.o.onPauseRequest?.(); return; }
    if (this.paused) return;
    initAudio();
    if (down && this.state === "intro" && (k === "space" || k === "enter")) { this.toPlay(); return; }
    if (this.state === "play") this.cur?.game.key?.(k, down);
  }

  pdown(x: number, y: number) {
    if (this.paused) return;
    if (this.state === "intro" && this.stateT > 0.25) { this.toPlay(); return; }
    if (this.state === "play") this.cur?.game.down?.(x, y);
  }

  get difficulty() { return clamp((this.level - 1) * 0.16, 0, 1.45) + (this.o.mode === "daily" ? 0.12 : 0); }

  pickDef(): MiniGameDef {
    if (this.o.practiceId) return this.o.defs.find((d) => d.id === this.o.practiceId) || this.o.defs[0];
    if (!this.bag.length) {
      this.bag = [...this.o.defs];
      for (let i = this.bag.length - 1; i > 0; i--) { const j = Math.floor(this.rng() * (i + 1)); [this.bag[i], this.bag[j]] = [this.bag[j], this.bag[i]]; }
      if (this.bag[this.bag.length - 1].id === this.lastId) this.bag.unshift(this.bag.pop()!);
    }
    const d = this.bag.pop()!;
    this.lastId = d.id;
    return d;
  }

  makeCtx(): Ctx {
    const pool = this.o.pool.length ? this.o.pool : GLASSES;
    const rng = this.rng;
    const pick = <T,>(a: T[]) => a[Math.floor(rng() * a.length) % a.length];
    const glassFor = (prefs?: string[], filter?: (g: Glass) => boolean) => {
      if (prefs) for (const s of prefs) { const g = pool.find((p) => p.slug === s); if (g) return g; }
      const want = prefs && prefs.length ? glassBySlug(prefs[0]).stemmed : undefined;
      let c = pool.filter((g) => (filter ? filter(g) : true) && (want === undefined || g.stemmed === want));
      if (!c.length) c = pool.filter((g) => (filter ? filter(g) : true));
      if (!c.length) c = pool;
      return pick(c);
    };
    return {
      W: this.W, H: this.H, d: this.difficulty, level: this.level, rng, pick,
      range: (a, b) => a + rng() * (b - a),
      glasses: pool, glassFor,
      cocktail: (f?: (c: Cocktail) => boolean) => pick(COCKTAILS.filter((c) => (f ? f(c) : true))),
      sfx, fx: this.fx, floorY: 560,
      win: (perfect?: boolean) => this.finish("win", !!perfect),
      fail: (reason?: string) => this.finish("fail", false, reason),
      shake: (a = 8) => { this.shakeT = 0.35; this.shakeA = a; },
      flash: (c = "#fff") => { this.flashT = 0.25; this.flashC = c; },
      broke: (n = 1) => { this.broken += n; },
      learn: (id: string) => { this.learned.add(id); },
      done: () => !!this.cur?.outcome,
    };
  }

  next() {
    this.fx.list = [];
    const def = this.pickDef();
    const ctx = this.makeCtx();
    const game = def.create(ctx);
    const speed = clamp(1 - (this.level - 1) * 0.05, 0.62, 1);
    this.cur = { def, game, dur: def.duration * speed, t: 0, idx: this.played + 1 };
    this.state = "intro";
    this.stateT = 0;
    sfx.whoosh();
  }

  toPlay() { if (this.state === "intro") { this.state = "play"; this.stateT = 0; } }

  finish(outcome: "win" | "fail", perfect: boolean, reason?: string) {
    const c = this.cur;
    if (!c || c.outcome || this.state !== "play") return;
    c.outcome = outcome; c.perfect = perfect;
    sfx.pour(false);
    this.played++;
    if (outcome === "win") {
      const base = 100 + this.level * 15;
      const timeBonus = Math.round((1 - clamp(c.t / c.dur, 0, 1)) * 100);
      const mult = 1 + Math.min(this.combo, 12) * 0.25;
      c.points = Math.round((base + timeBonus + (perfect ? 150 : 0)) * mult);
      this.score += c.points;
      this.combo++; this.wins++;
      if (perfect) this.perfects++;
      this.bestCombo = Math.max(this.bestCombo, this.combo);
      perfect ? sfx.perfect() : sfx.success();
    } else {
      c.reason = reason || pickLine("generic", this.rng());
      this.combo = 0;
      if (this.o.mode !== "practice" || true) this.lives--;
      sfx.fail();
      this.shakeT = Math.max(this.shakeT, 0.25); this.shakeA = Math.max(this.shakeA, 6);
    }
    this.results.push({ id: c.def.id, ok: outcome === "win", perfect });
    this.state = "result";
    this.stateT = 0;
  }

  summary(completed: boolean): RunSummary {
    return { mode: this.o.mode, score: this.score, level: this.level, played: this.played, wins: this.wins, perfects: this.perfects,
      bestCombo: this.bestCombo, broken: this.broken, results: this.results, learned: [...this.learned], completed, seed: this.o.seed || "" };
  }

  update(dt: number) {
    this.time += dt;
    this.stateT += dt;
    const c = this.cur;
    if (this.state === "intro") {
      const introDur = this.level > 3 ? 1.15 : 1.5;
      if (this.stateT > introDur) this.toPlay();
    } else if (this.state === "play" && c) {
      c.t += dt;
      c.game.update(dt, c.t);
      if (!c.outcome && c.t >= c.dur) {
        if (c.game.timeout) c.game.timeout();
        if (!c.outcome) {
          if (c.def.survive) this.finish("win", false);
          else this.finish("fail", false, pickLine("slow", this.rng()));
        }
      }
    } else if (this.state === "result" && c) {
      c.game.update(dt, c.t + this.stateT);
      if (this.stateT > 1.75) {
        const dailyDone = this.o.mode === "daily" && this.played >= (this.o.dailyLength || 10);
        if (this.lives <= 0 || dailyDone) { this.state = "over"; this.stateT = 0; sfx.gameOver(); }
        else if (this.played % 5 === 0 && this.o.mode !== "practice") { this.level++; this.state = "levelup"; this.stateT = 0; sfx.levelUp(); }
        else this.next();
      }
    } else if (this.state === "levelup") {
      if (this.stateT > 1.6) this.next();
    } else if (this.state === "over") {
      if (this.stateT > 1.9 && !this.ended) {
        this.ended = true;
        this.o.onEnd(this.summary(this.o.mode === "daily" && this.lives > 0));
      }
    }
    this.fx.update(dt);
    if (this.shakeT > 0) this.shakeT -= dt;
    if (this.flashT > 0) this.flashT -= dt;
  }

  render() {
    const g = this.g;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = "#000";
    g.fillRect(0, 0, this.canvas.width, this.canvas.height);
    const s = this.dpr * this.scale;
    let sx = 0, sy = 0;
    if (this.shakeT > 0) { sx = (Math.random() - 0.5) * this.shakeA * (this.shakeT / 0.35) * 2; sy = (Math.random() - 0.5) * this.shakeA * (this.shakeT / 0.35) * 2; }
    g.setTransform(s, 0, 0, s, this.dpr * this.ox + sx * s, this.dpr * this.oy + sy * s);
    g.save();
    g.beginPath(); g.rect(0, 0, this.W, this.H); g.clip();
    const c = this.cur;
    if (c && this.state !== "levelup" && this.state !== "over") {
      g.save();
      c.game.render(g, c.t);
      g.restore();
      this.fx.render(g);
    } else {
      drawBackdrop(g, this.W, this.H, this.time);
    }
    if (this.flashT > 0) { g.globalAlpha = this.flashT * 1.6; g.fillStyle = this.flashC; g.fillRect(0, 0, this.W, this.H); g.globalAlpha = 1; }
    this.drawHud(g);
    if (this.state === "intro" && c) this.drawIntro(g, c);
    if (this.state === "result" && c) this.drawResult(g, c);
    if (this.state === "levelup") this.drawLevelUp(g);
    if (this.state === "over") this.drawOver(g);
    g.restore();
  }

  drawHud(g: CanvasRenderingContext2D) {
    const W = this.W;
    g.fillStyle = "rgba(0,0,0,0.55)";
    g.fillRect(0, 0, W, 54);
    text(g, "SCORE", 18, 17, 9, "rgba(238,243,251,0.45)", "left", 600, 2.2);
    text(g, this.score.toLocaleString("en-US"), 18, 36, 22, "#eef3fb", "left", 700, -0.5);
    text(g, this.o.mode === "daily" ? `DAILY ${Math.min(this.played + 1, this.o.dailyLength || 10)}/${this.o.dailyLength || 10}` : this.o.mode === "practice" ? "PRACTICE" : `LEVEL ${this.level}`, W / 2, 17, 9, "rgba(238,243,251,0.45)", "center", 600, 2.2);
    if (this.combo >= 2) text(g, `×${(1 + Math.min(this.combo, 12) * 0.25).toFixed(2).replace(/0$/, "")} COMBO`, W / 2, 36, 13, "#6be3a4", "center", 700, 1);
    else if (this.cur) text(g, this.cur.def.title, W / 2, 36, 12, "rgba(238,243,251,0.8)", "center", 600, 1.5);
    for (let i = 0; i < 3; i++) {
      const x = W - 22 - i * 24;
      const alive = i < this.lives;
      g.globalAlpha = alive ? 1 : 0.18;
      drawGlass(g, this.lifeGlass, x, 46, 30, { liquid: alive ? { frac: 0.55, color: "#b4621c", alpha: 0.8, ice: 1, iceKind: "big" } : undefined });
      g.globalAlpha = 1;
    }
    const c = this.cur;
    if (c && (this.state === "play" || this.state === "result")) {
      const p = clamp(1 - c.t / c.dur, 0, 1);
      g.fillStyle = "rgba(238,243,251,0.12)";
      g.fillRect(0, 54, W, 2);
      const gr = g.createLinearGradient(0, 0, W * p, 0);
      gr.addColorStop(0, "rgba(200,200,200,0.35)");
      gr.addColorStop(0.62, p < 0.25 ? "#ff7a70" : "#f2f2f2");
      gr.addColorStop(1, "#ffffff");
      g.fillStyle = gr;
      g.fillRect(0, 54, W * p, 2);
      if (this.state === "play" && p < 0.25 && Math.floor(c.t * 4) !== Math.floor((c.t - 1 / 60) * 4)) sfx.tick();
    }
  }

  drawIntro(g: CanvasRenderingContext2D, c: Current) {
    const W = this.W, H = this.H;
    const k = Math.min(1, this.stateT * 5);
    g.fillStyle = `rgba(0,0,0,${0.72 * k})`;
    g.fillRect(0, 56, W, H - 56);
    const y = H * 0.4 + (1 - k) * 30;
    g.globalAlpha = k;
    text(g, `Nº ${String(c.idx).padStart(2, "0")} · ${c.def.title}`, W / 2, y - 70, 10, "rgba(238,243,251,0.55)", "center", 600, 3);
    text(g, c.def.verb, W / 2, y - 22, 52, "#ffffff", "center", 800, -2);
    text(g, c.def.hint, W / 2, y + 30, 16, "rgba(238,243,251,0.85)", "center", 500, 0);
    g.font = `600 10px ${MONO}`;
    text(g, `TOUCH  ${c.def.touch.toUpperCase()}`, W / 2, y + 74, 10, "rgba(238,243,251,0.6)", "center", 600, 1.5);
    text(g, `KEYS  ${c.def.keys.toUpperCase()}`, W / 2, y + 92, 10, "rgba(238,243,251,0.6)", "center", 600, 1.5);
    const introDur = this.level > 3 ? 1.15 : 1.5;
    g.fillStyle = "rgba(238,243,251,0.12)";
    g.fillRect(W * 0.2, y + 120, W * 0.6, 1);
    g.fillStyle = "#f2f2f2";
    g.fillRect(W * 0.2, y + 120, W * 0.6 * clamp(this.stateT / introDur, 0, 1), 1);
    text(g, "tap to start now", W / 2, y + 140, 10, "rgba(238,243,251,0.35)", "center", 500, 1);
    g.globalAlpha = 1;
  }

  drawResult(g: CanvasRenderingContext2D, c: Current) {
    const W = this.W, H = this.H;
    const k = clamp((this.stateT - 0.45) * 4, 0, 1);
    if (k <= 0) return;
    g.fillStyle = `rgba(0,0,0,${0.62 * k})`;
    g.fillRect(0, 56, W, H - 56);
    g.globalAlpha = k;
    const win = c.outcome === "win";
    const y = H * 0.36;
    drawBean(g, W / 2, y + 10, 92, win ? "#8d949c" : "#6f757c", win ? (c.perfect ? "wink" : "happy") : this.rng() > 0.5 ? "dead" : "shock", this.time, true);
    text(g, win ? (c.perfect ? "PERFECT" : "NICE.") : "OOPS.", W / 2, y + 62, 40, win ? (c.perfect ? "#6be3a4" : "#ffffff") : "#ff7a70", "center", 800, -1.5);
    if (win) text(g, `+${c.points}`, W / 2, y + 100, 20, "#eef3fb", "center", 700);
    else wrapText(g, c.reason || "", W / 2, y + 100, W - 60, 16, "rgba(238,243,251,0.9)");
    const note = c.game.note?.();
    if (note) wrapText(g, note, W / 2, y + 170, W - 70, 12.5, "rgba(238,243,251,0.6)");
    g.globalAlpha = 1;
  }

  drawLevelUp(g: CanvasRenderingContext2D) {
    const W = this.W, H = this.H;
    const k = Math.min(1, this.stateT * 4);
    g.globalAlpha = k;
    text(g, "NEXT ROUND", W / 2, H * 0.36, 10, "rgba(238,243,251,0.55)", "center", 600, 3);
    text(g, `LEVEL ${this.level}`, W / 2, H * 0.43, 54, "#fff", "center", 800, -2);
    text(g, "Faster. Busier. Still fragile.", W / 2, H * 0.5, 15, "rgba(238,243,251,0.75)", "center", 500);
    g.globalAlpha = 1;
  }

  drawOver(g: CanvasRenderingContext2D) {
    const W = this.W, H = this.H;
    const k = Math.min(1, this.stateT * 3);
    g.globalAlpha = k;
    text(g, this.o.mode === "daily" && this.lives > 0 ? "DAILY COMPLETE" : "THE BAR IS CLOSED", W / 2, H * 0.38, 10, "rgba(238,243,251,0.55)", "center", 600, 3);
    text(g, "LAST CALL", W / 2, H * 0.45, 50, "#fff", "center", 800, -2);
    text(g, this.score.toLocaleString("en-US"), W / 2, H * 0.53, 26, "#eef3fb", "center", 700);
    g.globalAlpha = 1;
  }
}

export function wrapText(g: CanvasRenderingContext2D, s: string, x: number, y: number, maxW: number, size: number, color: string) {
  g.font = `500 ${size}px ui-sans-serif, -apple-system, "SF Pro Text", "Segoe UI", sans-serif`;
  const words = s.split(" ");
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const t = line ? line + " " + w : w;
    if (g.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t;
  }
  if (line) lines.push(line);
  lines.forEach((l, i) => text(g, l, x, y + i * size * 1.35, size, color, "center", 500));
}
