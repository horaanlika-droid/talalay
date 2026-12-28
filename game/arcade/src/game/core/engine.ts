import { GLASSES, glassBySlug, type Glass } from "./assets";
import { Particles, clamp } from "./physics";
import { sfx, initAudio } from "./audio";
import { drawBackdrop, text, drawGlass, FONT } from "./render";
import { drawArtem, drawDialogueBox, retroText, wrapRetroText } from "./retro";
import { drawPixelCursor } from "./pixel";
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
  pointerX = 0; pointerY = 0; pointerDown = false; pointerVisible = false;
  private listeners: [EventTarget, string, EventListener][] = [];

  constructor(public canvas: HTMLCanvasElement, public o: EngineOpts) {
    this.g = canvas.getContext("2d")!;
    this.g.imageSmoothingEnabled = false;
    this.rng = mulberry32(hashStr(o.seed || String(Math.random())));
    this.lifeGlass = glassBySlug("the-usual-rocks");
  }

  start() {
    initAudio();
    const on = (t: EventTarget, n: string, f: EventListener) => { t.addEventListener(n, f, { passive: false } as AddEventListenerOptions); this.listeners.push([t, n, f]); };
    on(window, "resize", () => this.resize());
    on(this.canvas, "pointerdown", ((e: PointerEvent) => { e.preventDefault(); initAudio(); this.canvas.setPointerCapture?.(e.pointerId); const p = this.toL(e); this.pointerX = p.x; this.pointerY = p.y; this.pointerDown = true; this.pointerVisible = true; this.pdown(p.x, p.y); }) as EventListener);
    on(this.canvas, "pointermove", ((e: PointerEvent) => { const p = this.toL(e); this.pointerX = p.x; this.pointerY = p.y; this.pointerVisible = true; if (this.state === "play" && !this.paused) this.cur?.game.move?.(p.x, p.y); }) as EventListener);
    on(this.canvas, "pointerup", ((e: PointerEvent) => { const p = this.toL(e); this.pointerX = p.x; this.pointerY = p.y; this.pointerDown = false; if (this.state === "play" && !this.paused) this.cur?.game.up?.(p.x, p.y); }) as EventListener);
    on(this.canvas, "pointercancel", ((e: PointerEvent) => { const p = this.toL(e); this.pointerX = p.x; this.pointerY = p.y; this.pointerDown = false; this.cur?.game.up?.(p.x, p.y); }) as EventListener);
    on(this.canvas, "pointerleave", () => { this.pointerVisible = false; this.pointerDown = false; });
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
    // A fixed 540p world grid keeps the pixel art crisp while leaving enough
    // resolution for ingredient names and bartender instructions to remain legible.
    this.dpr = Math.min(1, 540 / r.height);
    this.canvas.width = Math.max(1, Math.round(r.width * this.dpr));
    this.canvas.height = Math.max(1, Math.round(r.height * this.dpr));
    this.g.imageSmoothingEnabled = false;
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

  private introDuration() {
    if (this.played === 0) return 3.8;
    return this.level > 3 ? 1.8 : 2.4;
  }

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
      if (this.stateT > this.introDuration()) this.toPlay();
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
      if (this.stateT > 2.4) {
        const dailyDone = this.o.mode === "daily" && this.played >= (this.o.dailyLength || 10);
        if (this.lives <= 0 || dailyDone) { this.state = "over"; this.stateT = 0; sfx.gameOver(); }
        else if (this.played % 5 === 0 && this.o.mode !== "practice") { this.level++; this.state = "levelup"; this.stateT = 0; sfx.levelUp(); }
        else this.next();
      }
    } else if (this.state === "levelup") {
      if (this.stateT > 2.6) this.next();
    } else if (this.state === "over") {
      if (this.stateT > 4 && !this.ended) {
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
    if (this.shakeT > 0) {
      sx = (Math.random() - 0.5) * this.shakeA * (this.shakeT / 0.35) * 2;
      sy = (Math.random() - 0.5) * this.shakeA * (this.shakeT / 0.35) * 2;
    }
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
    if (this.flashT > 0) {
      g.globalAlpha = this.flashT * 1.6;
      g.fillStyle = this.flashC;
      g.fillRect(0, 0, this.W, this.H);
      g.globalAlpha = 1;
    }
    this.drawHud(g);
    if (this.state === "intro" && c) this.drawIntro(g, c);
    if (this.state === "result" && c) this.drawResult(g, c);
    if (this.state === "levelup") this.drawLevelUp(g);
    if (this.state === "over") this.drawOver(g);
    if (this.pointerVisible) drawPixelCursor(g, this.pointerX, this.pointerY, this.pointerDown);
    g.restore();
  }

  drawHud(g: CanvasRenderingContext2D) {
    const W = this.W;
    g.fillStyle = "rgba(0,0,0,0.72)";
    g.fillRect(0, 0, W, 54);
    g.fillStyle = "#52647c";
    g.fillRect(0, 53, W, 1);
    drawArtem(g, this.combo >= 3 ? "happy" : "neutral", 25, 28, 38, this.time);
    retroText(g, "SCORE", 51, 16, 8, "#8291a6", "left");
    retroText(g, this.score.toLocaleString("en-US"), 51, 35, 18, "#eef3fb", "left");
    retroText(g, this.o.mode === "daily" ? `DAILY ${Math.min(this.played + 1, this.o.dailyLength || 10)}/${this.o.dailyLength || 10}` : this.o.mode === "practice" ? "PRACTICE" : `LEVEL ${this.level}`, W / 2 + 18, 16, 8, "#8291a6");
    if (this.combo >= 2) retroText(g, `x${(1 + Math.min(this.combo, 12) * 0.25).toFixed(2).replace(/0$/, "")} COMBO`, W / 2 + 18, 35, 11, "#8de6c0");
    else if (this.cur) retroText(g, this.cur.def.title, W / 2 + 18, 35, 10, "#d7e2ef");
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
      g.fillStyle = p < 0.25 ? "#ff7a70" : "#d7e2ef";
      g.fillRect(0, 54, W * p, 2);
      if (this.state === "play" && p < 0.25 && Math.floor(c.t * 4) !== Math.floor((c.t - 1 / 60) * 4)) sfx.tick();
    }
  }

  drawIntro(g: CanvasRenderingContext2D, c: Current) {
    const W = this.W, H = this.H;
    const k = Math.min(1, this.stateT * 5);
    g.fillStyle = `rgba(2,5,12,${k})`;
    g.fillRect(0, 54, W, H - 54);
    g.globalAlpha = k;
    retroText(g, `MISSION ${String(c.idx).padStart(2, "0")} // ${c.def.title}`, W / 2, 78, 9, "#8de6c0");
    retroText(g, c.def.verb, W / 2, 116, 30, "#ffffff");
    drawArtem(g, "neutral", W / 2, 218, 124, this.time);
    const jokes = [
      "THE GLASSES ARE NERVOUS. BE NICE.",
      "NO PRESSURE. OKAY, A LITTLE PRESSURE.",
      "I'LL WATCH. YOU DO THE MIXING.",
      "STAY CALM. THE ICE IS ALREADY NERVOUS.",
    ];
    drawDialogueBox(g, 18, 310, W - 36, 290, "ARTEM // HOST", [
      { text: c.def.hint, size: 12, color: "#ffffff" },
      { text: `TOUCH: ${c.def.touch.toUpperCase()}`, size: 10, color: "#a9b8ca" },
      { text: `KEYS: ${c.def.keys.toUpperCase()}`, size: 10, color: "#a9b8ca" },
      { text: jokes[(c.idx - 1) % jokes.length], size: 11, color: "#8de6c0" },
    ]);
    g.fillStyle = "rgba(238,243,251,0.12)";
    g.fillRect(W * 0.2, 628, W * 0.6, 2);
    g.fillStyle = "#d7e2ef";
    g.fillRect(W * 0.2, 628, W * 0.6 * clamp(this.stateT / this.introDuration(), 0, 1), 2);
    retroText(g, "TAP / SPACE TO START", W / 2, 654, 9, "#a9b8ca");
    g.globalAlpha = 1;
  }

  drawResult(g: CanvasRenderingContext2D, c: Current) {
    const W = this.W, H = this.H;
    const k = clamp((this.stateT - 0.25) * 4, 0, 1);
    if (k <= 0) return;
    g.fillStyle = `rgba(2,5,12,${k})`;
    g.fillRect(0, 54, W, H - 54);
    g.globalAlpha = k;
    const win = c.outcome === "win";
    drawArtem(g, win ? "happy" : "shock", W / 2, 166, 124, this.time);
    retroText(g, win ? (c.perfect ? "PERFECT!" : "NICE WORK!") : "OOPS!", W / 2, 252, 28, win ? (c.perfect ? "#8de6c0" : "#ffffff") : "#ff7a70");
    if (win) {
      retroText(g, `+${c.points}`, W / 2, 286, 18, "#eef3fb");
    } else {
      const reason = wrapRetroText(g, c.reason || "THE GLASSES WIN THIS ROUND.", W - 60, 10);
      reason.slice(0, 2).forEach((line, i) => retroText(g, line, W / 2, 278 + i * 13, 11, "#ffb0a8"));
    }
    const note = c.game.note?.();
    const hostLine = win
      ? c.perfect ? "PERFECT POUR. THE BAR IS STILL STANDING." : "THE BAR IS STILL STANDING."
      : "NEXT ROUND, WE FIX IT.";
    drawDialogueBox(g, 18, 320, W - 36, 250, "ARTEM // RESULT", [
      { text: hostLine, size: 13, color: win ? "#8de6c0" : "#ffb0a8" },
      { text: note || (win ? "LIGHT CHAOS, CLEAN SERVING." : "SHAKE IT OFF. THE BAR BELIEVES IN YOU."), size: 11, color: "#a9b8ca" },
    ]);
    retroText(g, "NEXT UP...", W / 2, 606, 9, "#8291a6");
    g.globalAlpha = 1;
  }

  drawLevelUp(g: CanvasRenderingContext2D) {
    const W = this.W, H = this.H;
    const k = Math.min(1, this.stateT * 4);
    g.fillStyle = `rgba(2,5,12,${k})`;
    g.fillRect(0, 54, W, H - 54);
    g.globalAlpha = k;
    drawArtem(g, "happy", W / 2, 164, 120, this.time);
    retroText(g, `LEVEL ${this.level}`, W / 2, 252, 34, "#ffffff");
    drawDialogueBox(g, 18, 306, W - 36, 220, "ARTEM // LEVEL UP", [
      { text: "LEVEL UP. STAY SHARP.", size: 14, color: "#8de6c0" },
      { text: "FASTER. BUSIER. STILL FRAGILE.", size: 12 },
      { text: "THE GLASSES BELIEVE IN YOU.", size: 11, color: "#a9b8ca" },
    ]);
    g.globalAlpha = 1;
  }

  drawOver(g: CanvasRenderingContext2D) {
    const W = this.W, H = this.H;
    const k = Math.min(1, this.stateT * 3);
    g.fillStyle = `rgba(2,5,12,${k})`;
    g.fillRect(0, 54, W, H - 54);
    g.globalAlpha = k;
    drawArtem(g, this.lives > 0 ? "happy" : "shock", W / 2, 154, 116, this.time);
    retroText(g, this.o.mode === "daily" && this.lives > 0 ? "DAILY COMPLETE" : "THE BAR IS CLOSED", W / 2, 232, 9, "#8de6c0");
    retroText(g, "LAST CALL", W / 2, 268, 32, "#ffffff");
    retroText(g, this.score.toLocaleString("en-US"), W / 2, 304, 20, "#eef3fb");
    drawDialogueBox(g, 18, 344, W - 36, 210, "ARTEM // LAST CALL", [
      { text: this.lives > 0 ? "THANKS FOR THE SHIFT." : "TRY ANOTHER SHIFT.", size: 13, color: this.lives > 0 ? "#8de6c0" : "#ffb0a8" },
      { text: this.lives > 0 ? "THE BAR WILL WAIT." : "WE CLOSED EARLY.", size: 11 },
    ]);
    g.globalAlpha = 1;
  }
}

export function wrapText(g: CanvasRenderingContext2D, s: string, x: number, y: number, maxW: number, size: number, color: string) {
  g.font = `400 ${size}px ${FONT}`;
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
