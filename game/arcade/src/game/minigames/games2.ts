import type { MiniGameDef } from "../core/types";
import type { Glass } from "../core/assets";
import { GRAVITY, clamp, levelForFraction, profileAt, shatter, rand } from "../core/physics";
import { drawBean, drawBottle, drawGlass, drawWheel, metalGrad, surfaceInfo, text, rgba, shade } from "../core/render";
import { COCKTAILS, INGREDIENTS } from "../data/catalog";
import { K, hpx, isK, scene } from "./util";
import { pixelText, pixelTextWidth } from "../core/pixel";

const TAU = Math.PI * 2;
const SPIRITS: [string, string][] = [["London Dry Gin", "#e9f1f4"], ["Rye Whiskey", "#a8551a"], ["Tequila", "#f3f0dc"], ["Campari", "#c3102b"], ["Cointreau", "#f6a623"], ["White Rum", "#f1f3ee"]];
const PICKER_LABELS: Record<string, string> = {
  "Coffee Liqueur": "KAHLUA", "Fresh Espresso": "ESPRESSO", "Sugar Syrup": "SYRUP",
  "Triple Sec": "TRIPLE", "Dry Vermouth": "DRY", "Sweet Vermouth": "VERMOUTH",
  "White Cuban Rum": "RUM", "Tequila 100% Agave": "TEQUILA", "Angostura Bitters": "BITTERS",
  "Fresh Lime Juice": "LIME", "Fresh Lemon Juice": "LEMON", "White Peach Purée": "PEACH",
  "Egg White": "EGG WHITE", "Fresh Mint": "MINT",
};
const pickerLabel = (name: string) => PICKER_LABELS[name] || name.replace("Fresh ", "").replace("100% ", "").toUpperCase();

function bottleCrash(ctx: Parameters<MiniGameDef["create"]>[0], x: number, y: number, color: string) {
  for (let i = 0; i < 26; i++) ctx.fx.add({ kind: "chip", x, y, vx: rand(-320, 320), vy: rand(-420, -80), life: rand(0.8, 1.4), size: rand(1.5, 3.5), color: i % 3 ? "rgba(40,52,48,0.95)" : "rgba(220,232,240,0.9)", floor: y + 6, bounce: 0.3, va: rand(-10, 10) });
  ctx.fx.splash(x, y, color, 24, 380);
  ctx.fx.glints(x, y, 10, 30);
  ctx.sfx.shatter(); ctx.sfx.splash(); ctx.shake(12); ctx.broke();
}

// 6 ─ BOTTLE FLIP ─────────────────────────────────────────────────────────────
export const bottleFlip: MiniGameDef = {
  id: "bottle-flip", title: "BOTTLE FLIP", verb: "FLAIR!", hint: "Tap to toss. Tap again to catch it upright.",
  touch: "tap · tap", keys: "space · space", duration: 12,
  create(ctx) {
    const [label, color] = ctx.pick(SPIRITS);
    const handY = 470, hx = 200, bh = 150, com = 0.36; // full bottle: centre of mass sits low
    const G2 = GRAVITY * 0.85;
    let st: "hold" | "air" | "drop" | "gone" = "hold", x = hx, y = handY, vx = 0, vy = 0, a = 0, va = 0, catches = 0, clean = true, msg = "", msgT = 0;
    const need = 3;
    const pivot = () => y - bh * com;
    const act = () => {
      if (ctx.done()) return;
      if (st === "hold") {
        st = "air";
        vy = -(1000 + 90 * ctx.d);
        const T = (2 * -vy) / G2;
        const n = ctx.d > 0.5 && ctx.rng() < 0.5 ? 2 : 1;
        va = ((TAU * n) / T) * ctx.range(0.93, 1.07) * (ctx.rng() < 0.5 ? -1 : 1);
        ctx.sfx.whoosh();
      } else if (st === "air") {
        if (vy > 0 && y > handY - 170 && y < handY + 70) {
          const ang = ((a % TAU) + TAU) % TAU;
          const off = Math.min(ang, TAU - ang);
          if (off < 0.6 - 0.12 * ctx.d) {
            st = "hold"; y = handY; a = 0; va = 0; catches++;
            if (off > 0.25) clean = false;
            ctx.sfx.clink(0.5); msg = off < 0.2 ? "CLEAN!" : "GOT IT"; msgT = 0.6;
            if (catches >= need) ctx.win(clean);
          } else {
            st = "drop"; vx = ctx.range(-160, 160); vy = -180; va *= -0.6; ctx.sfx.thud(); msg = "FUMBLE"; msgT = 0.8;
          }
        }
      }
    };
    return {
      note: () => "Flair basics: a full bottle spins around a low centre of mass. Catch it by the neck, never by the label.",
      update(dt) {
        msgT -= dt;
        if (st === "air" || st === "drop") {
          vy += G2 * dt; y += vy * dt; x += vx * dt; a += va * dt;
          if (y > ctx.floorY + 8 && st !== "gone" as string) {
            bottleCrash(ctx, x, ctx.floorY + 8, color);
            st = "gone";
            ctx.fail(ctx.pick(["Flair: 0. Floor: soaked.", "That bottle had a family.", "Tom Cruise would not approve."]));
          }
        }
      },
      render(g, t) {
        scene(g, ctx, t);
        drawHand(g, hx, handY + 22, 64, st !== "hold", 0);
        if (st !== "gone") drawBottle(g, x, y, bh, color, label, a, 0.78, pivot());
        if (st === "hold" && !ctx.done()) text(g, "TAP TO TOSS", ctx.W / 2, handY + 70, 11, "rgba(238,243,251,0.5)", "center", 600, 2);
        if (msgT > 0) text(g, msg, ctx.W / 2, 180, 26, msg === "FUMBLE" ? "#ff7a70" : "#6be3a4", "center", 800, 1);
        text(g, `${catches} / ${need}`, ctx.W / 2, 96, 15, "rgba(238,243,251,0.8)", "center", 700, 1);
      },
      down() { act(); },
      key(k, d) { if (d && (isK(k, K.act) || isK(k, K.up))) act(); },
    };
  },
};

function drawHand(g: CanvasRenderingContext2D, x: number, y: number, s: number, open: boolean, a: number) {
  // local import alias to avoid circular helpers
  return drawHandImpl(g, x, y, s, open, a);
}
import { drawHand as drawHandImpl } from "../core/render";

// 7 ─ FOAM EMERGENCY ──────────────────────────────────────────────────────────
export const foamEmergency: MiniGameDef = {
  id: "foam-emergency", title: "FOAM EMERGENCY", verb: "DON'T SPILL!", hint: "Three fizzy pours. Tap a glass to pause its bottle before the foam spills.",
  touch: "tap a glass to pause/resume", keys: "← ↓ → toggle", duration: 12,
  create(ctx) {
    const bellini = ctx.glasses.some((g) => g.slug === "bellini-baby") && ctx.rng() < 0.5;
    const gl: Glass = bellini ? ctx.glassFor(["bellini-baby"]) : ctx.glassFor(["levitating-highball-glass", "the-usual-highball", "tokyo-highball", "bullet-highball-glass", "retro-asia-highball-glass"]);
    const drink = bellini ? COCKTAILS.find((c) => c.id === "bellini")! : COCKTAILS.find((c) => c.id === "americano")!;
    ctx.learn(drink.id);
    const xs = [76, 200, 324], Y = ctx.floorY, h = Math.min(bellini ? 210 : 190, hpx(gl, bellini ? 0.95 : 1.15));
    const E = 4.2, phi = 0.62, tau = 0.85; // foam expansion, foamed share, collapse time
    const cups = xs.map(() => ({ L: 0, F: 0, on: true, q: (0.15 + 0.05 * ctx.d) * ctx.range(0.85, 1.25), done: false, spill: false }));
    const goal = 0.78;
    const toggle = (i: number) => { const c = cups[i]; if (c.done || ctx.done()) return; c.on = !c.on; ctx.sfx.tap(); };
    return {
      note: () => `${drink.name}: ${drink.lesson}`,
      update(dt) {
        cups.forEach((c, i) => {
          const pouring = c.on && !c.done && !ctx.done();
          const q = pouring ? c.q : 0;
          const collapse = c.F / tau;
          c.F += (phi * q * E - collapse) * dt;
          c.L += ((1 - phi) * q + collapse / E) * dt;
          if (pouring && Math.random() < 0.5) ctx.fx.add({ kind: "bubble", x: xs[i] + rand(-10, 10), y: Y - h * 0.3, vx: 0, vy: -40, life: 0.5, size: rand(1, 2.4), color: "rgba(255,255,255,0.7)", g: -60 });
          if (!c.done && c.L >= goal) { c.done = true; c.on = false; ctx.sfx.ding(); }
          if (!ctx.done() && c.L + c.F > 1.06 && !c.spill) {
            c.spill = true;
            const s = surfaceInfo(gl, Y, h, 1);
            for (let k = 0; k < 30; k++) ctx.fx.add({ kind: "foam", x: xs[i] + (k % 2 ? 1 : -1) * s.rimHalf, y: s.rimY + rand(0, 20), vx: (k % 2 ? 1 : -1) * rand(5, 40), vy: rand(20, 80), life: 1.2, size: rand(2, 4), color: drink.foam || "#fff", g: 400, floor: Y });
            ctx.sfx.splash();
            ctx.fail("Foam everywhere. The bar is now a bubble bath.");
          }
        });
        if (!ctx.done() && cups.every((c) => c.done)) ctx.win(cups.every((c) => c.L + c.F < 0.97));
      },
      render(g, t) {
        scene(g, ctx, t);
        cups.forEach((c, i) => {
          const total = Math.min(1.08, c.L + c.F);
          const yL = levelForFraction(gl, Math.min(1, c.L)), yT = levelForFraction(gl, Math.min(1, total));
          const foamH = Math.max(0, yL - yT) + Math.max(0, total - 1) * 0.6;
          drawGlass(g, gl, xs[i], Y, h, { reflect: true, liquid: { frac: c.L, color: drink.color, alpha: drink.alpha, foam: foamH, foamColor: drink.foam || "#fff8ec", bubbles: true, t } });
          if (total > 1) {
            const s = surfaceInfo(gl, Y, h, 1);
            g.fillStyle = drink.foam || "#fff8ec";
            g.beginPath(); g.ellipse(xs[i], s.rimY, s.rimHalf * 1.02, (total - 1) * h * 0.6 + 3, 0, Math.PI, TAU); g.fill();
          }
          const by = Y - h - 18;
          if (c.on) {
            g.strokeStyle = rgba(drink.color.length === 7 ? drink.color : "#ffffff", 0.85); g.lineWidth = 3;
            g.beginPath(); g.moveTo(xs[i] + 4, by - 6); g.lineTo(xs[i] + 2, Y - h * 0.3); g.stroke();
          }
          drawBottle(g, xs[i] + (c.on ? 30 : 46), by - (c.on ? 4 : 30), 110, bellini ? "#f3e7b5" : "#eaf4f8", bellini ? "Prosecco" : "Soda Water", c.on ? -2.3 : -0.25, 0.7, by - 40);
          text(g, c.done ? "✓ READY" : c.on ? "POURING" : "PAUSED", xs[i], Y + 30, 10, c.done ? "#6be3a4" : c.on ? "#eef3fb" : "#ff7a70", "center", 700, 1.5);
          text(g, ["←", "↓", "→"][i], xs[i], Y + 48, 12, "rgba(238,243,251,0.35)", "center", 600);
        });
        text(g, `${drink.name.toUpperCase()} · ${gl.name}`, ctx.W / 2, 96, 11, "rgba(238,243,251,0.7)", "center", 700, 2);
      },
      down(x) { toggle(x < 138 ? 0 : x < 262 ? 1 : 2); },
      key(k, d) { if (!d) return; if (isK(k, K.left) || k === "1") toggle(0); else if (isK(k, K.down) || isK(k, K.up) || k === "2") toggle(1); else if (isK(k, K.right) || k === "3") toggle(2); },
    };
  },
};

// 8 ─ GARNISH MASTER ──────────────────────────────────────────────────────────
export const garnishMaster: MiniGameDef = {
  id: "garnish-master", title: "GARNISH MASTER", verb: "DROP IT!", hint: "Release the garnish so it lands exactly right.",
  touch: "tap to release", keys: "space", duration: 8,
  create(ctx) {
    const ck = ctx.cocktail((c) => ["olive", "cherry", "orange", "lime", "beans"].includes(c.garnishKind));
    const gl = ctx.glassFor(ck.glasses);
    ctx.learn(ck.id);
    const kind = ck.garnishKind;
    const onRim = kind === "orange" || kind === "lime";
    const Y = ctx.floorY, h = Math.min(230, hpx(gl, 1.2));
    let gx = 200, gv = ctx.d > 0.3 ? (40 + 50 * ctx.d) * (ctx.rng() < 0.5 ? -1 : 1) : 0;
    const px = 200, py = 120, Lp = 140 + ctx.rng() * 40;
    let th = 0.75 + ctx.d * 0.2, om = 0, st: "swing" | "fall" | "done" = "swing", x = 0, y = 0, vx = 0, vy = 0, rot = 0, rel = 0;
    const G2 = GRAVITY * 0.55;
    const release = () => {
      if (st !== "swing" || ctx.done()) return;
      st = "fall";
      vx = Lp * om * Math.cos(th); vy = -Lp * om * Math.sin(th);
      ctx.sfx.whoosh();
    };
    return {
      note: () => `${ck.name} garnish: ${ck.garnish}. ${ck.lesson}`,
      update(dt) {
        if (st !== "done") { gx += gv * dt; if (gx < 120 || gx > 280) gv = -gv; }
        if (st === "swing") {
          om += (-(G2 / Lp) * Math.sin(th)) * dt; th += om * dt; // simple pendulum
          x = px + Lp * Math.sin(th); y = py + Lp * Math.cos(th);
        } else if (st === "fall") {
          vy += GRAVITY * 0.8 * dt; x += vx * dt; y += vy * dt; rot += dt * 4;
          const s = surfaceInfo(gl, Y, h, 0.78);
          const cy = onRim ? s.rimY : s.y;
          if (y >= cy && !ctx.done()) {
            const dx = Math.abs(x - gx);
            if (onRim) {
              const err = Math.abs(dx - s.rimHalf);
              if (err < 14) { st = "done"; rel = x - gx; ctx.sfx.pop(); ctx.win(err < 6); return; }
            } else if (dx < s.half * 0.85) {
              st = "done"; rel = x - gx; ctx.fx.splash(x, s.y, ck.color, 10, 160); ctx.sfx.plop(); ctx.win(dx < s.half * 0.35); return;
            }
          }
          if (y > Y + 4) {
            st = "done"; y = Y; ctx.sfx.thud();
            if (!ctx.done()) ctx.fail(onRim && Math.abs(x - gx) < 30 ? "It's a garnish, not a submarine." : "Garnish on the bar. The health inspector is typing…");
          }
        }
      },
      render(g, t) {
        scene(g, ctx, t);
        drawGlass(g, gl, gx, Y, h, { reflect: true, liquid: { frac: 0.78, color: ck.color, alpha: ck.alpha, foam: ck.foam ? 0.025 : 0, foamColor: ck.foam, t } });
        let gxN = x, gyN = y;
        if (st === "done" && Math.abs(rel) < 80) { const s = surfaceInfo(gl, Y, h, 0.78); gxN = gx + rel; gyN = onRim ? s.rimY : s.y + 4; }
        if (st === "swing") {
          g.strokeStyle = metalGrad(g, px - 4, px + 4); g.lineWidth = 2.2;
          g.beginPath(); g.moveTo(px - 3, py); g.lineTo(x - 3, y - 10); g.moveTo(px + 3, py); g.lineTo(x + 3, y - 10); g.stroke();
          g.fillStyle = "#8d939b"; g.beginPath(); g.arc(px, py, 5, 0, TAU); g.fill();
        }
        drawGarnish(g, kind, gxN, gyN, st === "done" ? 0 : rot);
        text(g, `${ck.name.toUpperCase()} — ${ck.garnish.toUpperCase()}`, ctx.W / 2, 96, 11, "rgba(238,243,251,0.75)", "center", 700, 1.5);
        text(g, onRim ? "AIM FOR THE RIM" : "AIM FOR THE DRINK", ctx.W / 2, Y + 30, 10, "rgba(238,243,251,0.45)", "center", 600, 2);
      },
      down() { release(); },
      key(k, d) { if (d && isK(k, K.act)) release(); },
    };
  },
};

export function drawGarnish(g: CanvasRenderingContext2D, kind: string, x: number, y: number, rot: number) {
  g.save();
  g.translate(x, y); g.rotate(rot);
  if (kind === "olive") {
    g.strokeStyle = "#c9cfd6"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, -26); g.lineTo(0, 10); g.stroke();
    g.fillStyle = "#6f8a2a"; g.strokeStyle = "#102633"; g.lineWidth = 1;
    g.beginPath(); g.ellipse(0, 0, 7, 9, 0, 0, TAU); g.fill(); g.stroke();
    g.fillStyle = "#c0392b"; g.beginPath(); g.arc(0, -6, 3, 0, TAU); g.fill(); g.stroke();
    g.fillStyle = "rgba(255,255,255,0.4)"; g.beginPath(); g.ellipse(-2.5, 1, 1.5, 3, 0, 0, TAU); g.fill();
  } else if (kind === "cherry") {
    g.strokeStyle = "#5b3a1a"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, -6); g.quadraticCurveTo(4, -18, 10, -24); g.stroke();
    g.fillStyle = "#5e0b15"; g.strokeStyle = "#102633"; g.lineWidth = 1;
    g.beginPath(); g.arc(0, 0, 7.5, 0, TAU); g.fill(); g.stroke();
    g.fillStyle = "rgba(255,255,255,0.45)"; g.beginPath(); g.arc(-2.5, -2.5, 2, 0, TAU); g.fill();
  } else if (kind === "beans") {
    g.fillStyle = "#3b2010";
    [-7, 0, 7].forEach((o) => { g.beginPath(); g.ellipse(o, 0, 3.4, 4.8, 0.3, 0, TAU); g.fill(); });
    g.strokeStyle = "#1a0d05"; g.lineWidth = 0.8;
    [-7, 0, 7].forEach((o) => { g.beginPath(); g.moveTo(o, -4); g.lineTo(o, 4); g.stroke(); });
  } else {
    // wheel seen face-on from the guest's side, notched onto the rim
    drawWheel(g, kind === "lime" ? "lime" : kind === "lemon" ? "lemon" : "orange", 0, -9, 14, rot * 0.3, 1);
    g.fillStyle = "rgba(0,0,0,0.55)";
    g.fillRect(-1, -1, 2, 6);
  }
  g.restore();
}

// 9 ─ GLASS TOWER ─────────────────────────────────────────────────────────────
export const glassTower: MiniGameDef = {
  id: "glass-tower", title: "GLASS TOWER", verb: "STACK!", hint: "Drop each glass onto the tower. Mind the centre of mass.",
  touch: "tap to drop", keys: "space", duration: 13,
  create(ctx) {
    const pool = ctx.glasses.filter((g) => !g.stemmed);
    const src = pool.length ? pool : ctx.glasses;
    const Y = ctx.floorY;
    type T = { gl: Glass; h: number; x: number; y: number; a: number; va: number; vx: number; vy: number; st: "stack" | "move" | "fall" | "tip" | "free" | "gone"; pivot: number };
    const mk = (st: T["st"], y: number): T => { const gl = ctx.pick(src); return { gl, h: hpx(gl, 0.68), x: 200, y, a: 0, va: 0, vx: 0, vy: 0, st, pivot: 0 }; };
    const base = mk("stack", Y);
    const stack: T[] = [base];
    let cur: T = mk("move", 170), tm = 0, placedOk = true;
    const need = 3 + Math.round(ctx.d * 0.7);
    const w = (t: T) => t.h * t.gl.aspect;
    const rimHalf = (t: T) => profileAt(t.gl.profile, t.gl.rimY + 0.02) * w(t);
    const footHalf = (t: T) => Math.max(profileAt(t.gl.profile, 0.95), profileAt(t.gl.profile, 0.9)) * w(t);
    const topY = () => { const s = stack[stack.length - 1]; return s.y - s.h * (1 - s.gl.rimY) + 2; };
    const sway = () => { let m = 0, mx = 0; stack.slice(1).forEach((s) => { m += s.gl.massG; mx += s.gl.massG * (s.x - base.x); }); return m ? mx / m : 0; };
    const drop = () => { if (cur.st === "move" && !ctx.done()) { cur.st = "fall"; cur.vy = 0; ctx.sfx.whoosh(); } };
    return {
      note: () => "Real talk: never stack glassware in service — rims chip and towers fall. Low, heavy bases are the most stable.",
      update(dt) {
        tm += dt;
        const c = cur;
        if (c.st === "move") c.x = 200 + Math.sin(tm * (1.6 + ctx.d * 0.9)) * (110 + ctx.d * 20);
        else if (c.st === "fall") {
          c.vy += GRAVITY * 0.9 * dt; c.y += c.vy * dt;
          const ty = topY();
          if (c.y >= ty) {
            c.y = ty;
            const below = stack[stack.length - 1];
            const off = c.x - below.x, sup = rimHalf(below);
            ctx.sfx.clink(0.8 + stack.length * 0.08);
            if (Math.abs(off) > sup) { c.st = "tip"; c.pivot = below.x + Math.sign(off) * sup; c.va = Math.sign(off) * 0.5; }
            else {
              c.st = "stack"; stack.push(c);
              if (Math.abs(off) > sup * 0.5) placedOk = false;
              if (Math.abs(sway()) > footHalf(base) * 1.05) {
                stack.slice(1).forEach((s, i) => { s.st = "free"; s.vx = Math.sign(sway()) * (60 + i * 50); s.vy = -40; s.va = Math.sign(sway()) * (2 + i); });
              } else if (stack.length - 1 >= need) { ctx.win(placedOk); }
              else cur = mk("move", Math.max(150, Math.min(170, topY() - 110)));
            }
          }
        } else if (c.st === "tip") {
          c.va += Math.sign(c.va) * ((3 * GRAVITY * 0.6) / (2 * c.h)) * dt; // rigid body tipping about the rim edge
          c.a += c.va * dt;
          if (Math.abs(c.a) > 0.9) { c.st = "free"; c.vx = Math.sign(c.va) * 120; c.vy = -60; }
        }
        [cur, ...stack].forEach((s) => {
          if (s.st !== "free") return;
          s.vy += GRAVITY * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.a += s.va * dt;
          if (s.y > Y + 30) {
            s.st = "gone"; shatter(ctx.fx, s.gl, s.x, Y + 20, s.h, s.vx, s.vy, Y + 40); ctx.sfx.shatter(); ctx.shake(9); ctx.broke();
            if (!ctx.done()) ctx.fail(ctx.pick(["Timber! Breakage replaced free. Pride isn't.", "Centre of mass: outside. Glasses: everywhere."]));
          }
        });
      },
      render(g, t) {
        scene(g, ctx, t);
        const sw = sway();
        stack.forEach((s, i) => {
          if (s.st === "gone") return;
          const k = i === 0 ? 0 : Math.sin(t * 5) * sw * 0.0012 * i;
          drawGlass(g, s.gl, s.x + (s.st === "stack" ? Math.sin(t * 5) * sw * 0.02 * i : 0), s.y, s.h, { rot: s.st === "free" ? s.a : k, reflect: i === 0 });
        });
        if (cur.st === "move" || cur.st === "fall" || cur.st === "tip" || cur.st === "free") {
          if (cur.st === "tip") {
            g.save(); g.translate(cur.pivot, cur.y); g.rotate(cur.a); g.translate(-cur.pivot, -cur.y);
            drawGlass(g, cur.gl, cur.x, cur.y, cur.h); g.restore();
          } else drawGlass(g, cur.gl, cur.x, cur.y, cur.h, { rot: cur.st === "free" ? cur.a : 0 });
          if (cur.st === "move") { g.strokeStyle = "rgba(238,243,251,0.15)"; g.setLineDash([3, 5]); g.beginPath(); g.moveTo(cur.x, cur.y + 4); g.lineTo(cur.x, topY()); g.stroke(); g.setLineDash([]); }
        }
        text(g, `${stack.length - 1} / ${need}`, ctx.W / 2, 96, 15, "rgba(238,243,251,0.8)", "center", 700, 1);
      },
      down() { drop(); },
      key(k, d) { if (d && isK(k, K.act)) drop(); },
    };
  },
};

// 10 ─ WRONG ORDER ────────────────────────────────────────────────────────────
export const wrongOrder: MiniGameDef = {
  id: "wrong-order", title: "WRONG ORDER", verb: "BUILD IT!", hint: "Pick only the ingredients in the guest's cocktail.",
  touch: "tap bottles", keys: "1 – 6", duration: 9,
  create(ctx) {
    const ck = ctx.cocktail();
    ctx.learn(ck.id);
    const needed = ck.spec.filter((s) => s.amount !== "optional").map((s) => s.ing).slice(0, 4);
    const others = Object.keys(INGREDIENTS).filter((k) => !needed.includes(k) && !(needed.includes("bourbon") && k === "rye") && !(needed.includes("rye") && k === "bourbon"));
    const opts = [...needed];
    // Keep the two hero back-bar bottles in the picker without changing any
    // IBA recipe: Cointreau is a distractor unless a recipe explicitly uses it.
    for (const hero of ["campari", "cointreau"]) {
      if (!opts.includes(hero) && opts.length < 6) opts.push(hero);
    }
    while (opts.length < 6) { const o = ctx.pick(others); if (!opts.includes(o)) opts.push(o); }
    for (let i = opts.length - 1; i > 0; i--) { const j = Math.floor(ctx.rng() * (i + 1)); [opts[i], opts[j]] = [opts[j], opts[i]]; }
    const chosen = new Set<string>();
    let mood: "calm" | "happy" | "angry" = "calm", mixFrac = 0, tm = 0;
    const cell = (i: number) => ({ x: 70 + (i % 3) * 130, y: 320 + Math.floor(i / 3) * 180 });
    const choose = (i: number) => {
      if (ctx.done() || i < 0 || i >= opts.length) return;
      const id = opts[i];
      if (chosen.has(id)) return;
      if (!needed.includes(id)) { mood = "angry"; ctx.fail(`${INGREDIENTS[id].name} in a ${ck.name}? The guest wants to speak to the embassy.`); return; }
      chosen.add(id); ctx.sfx.pop(); mixFrac = chosen.size / needed.length;
      if (chosen.size === needed.length) { mood = "happy"; ctx.win(tm < 4.5); }
    };
    return {
      note: () => `${ck.name} (IBA): ${ck.spec.map((s) => `${s.amount} ${INGREDIENTS[s.ing].name}`).join(", ")}. ${ck.technique}.`,
      update(dt) { tm += dt; },
      render(g, t) {
        scene(g, ctx, t, 660);
        drawBean(g, 86, 250, 110, "#7d848c", mood, t);
        g.fillStyle = "#102633";
        g.strokeStyle = "#d7eee9"; g.lineWidth = 2;
        g.beginPath(); g.roundRect(150, 118, 226, 78, 4); g.fill(); g.stroke();
        g.beginPath(); g.moveTo(160, 180); g.lineTo(140, 205); g.lineTo(182, 190); g.closePath(); g.fill(); g.stroke();
        text(g, "One", 263, 140, 13, "#a9c2c8", "center", 500);
        text(g, ck.name.toUpperCase(), 263, 162, 20, "#8de6c0", "center", 800, -0.5);
        text(g, "please.", 263, 182, 12, "#eef3fb", "center", 500);
        opts.forEach((id, i) => {
          const c = cell(i), ing = INGREDIENTS[id];
          const sel = chosen.has(id);
          g.fillStyle = sel ? "rgba(107,227,164,0.12)" : "rgba(238,243,251,0.04)";
          g.strokeStyle = sel ? "#6be3a4" : "rgba(238,243,251,0.12)";
          g.fillRect(c.x - 58, c.y - 20, 116, 170); g.strokeRect(c.x - 58, c.y - 20, 116, 170);
          if (id === "mint") {
            for (let k = 0; k < 6; k++) { g.fillStyle = shade("#3f9a4c", (k % 3) * 0.12); g.beginPath(); g.ellipse(c.x + Math.cos(k) * 14, c.y + 60 + Math.sin(k * 2) * 12, 12, 6, k, 0, TAU); g.fill(); }
          } else if (id === "sugar") {
            g.fillStyle = "#f5f3ee"; g.fillRect(c.x - 14, c.y + 46, 28, 28); g.fillStyle = "rgba(0,0,0,0.12)"; g.fillRect(c.x - 14, c.y + 66, 28, 8);
          } else drawBottle(g, c.x, c.y + 130, 130, ing.color, ing.name.replace("Fresh ", "").replace("100% ", ""), 0, 0.75, undefined, id);
          text(g, String(i + 1), c.x - 44, c.y - 4, 10, "rgba(238,243,251,0.4)", "center", 700);
          const pickerName = pickerLabel(ing.name);
          const pickerScale = pixelTextWidth(pickerName, 2) <= 108 ? 2 : 1;
          pixelText(g, pickerName, c.x, c.y + 145, pickerScale, sel ? "#6be3a4" : "#d7e2ef");
        });
        g.fillStyle = "rgba(238,243,251,0.1)"; g.fillRect(150, 214, 226, 4);
        g.fillStyle = "#6be3a4"; g.fillRect(150, 214, 226 * mixFrac, 4);
        text(g, `${chosen.size} / ${needed.length} INGREDIENTS`, 263, 232, 9, "rgba(238,243,251,0.5)", "center", 600, 2);
      },
      down(x, y) { opts.forEach((_, i) => { const c = cell(i); if (Math.abs(x - c.x) < 60 && y > c.y - 22 && y < c.y + 152) choose(i); }); },
      key(k, d) { if (d && /^[1-6]$/.test(k)) choose(parseInt(k, 10) - 1); },
    };
  },
};

export const _unused = clamp;
