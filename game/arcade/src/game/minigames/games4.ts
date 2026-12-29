import type { MiniGameDef } from "../core/types";
import { GLASSES, type Glass } from "../core/assets";
import { GRAVITY, Slosh, clamp, shatter } from "../core/physics";
import { drawBackdrop, drawBarSpoon, drawCounter, drawGlass, drawHand, drawIce, drawMixingGlass, metalGrad, surfaceInfo, text } from "../core/render";
import { drawArtemOrderPanel, drawGuestSilhouette } from "../core/host";
import { K, hpx, isK, scene } from "./util";

const TAU = Math.PI * 2;

// 15 ─ BAR CHAOS ──────────────────────────────────────────────────────────────
export const barChaos: MiniGameDef = {
  id: "bar-chaos", title: "BAR CHAOS", verb: "MULTITASK!", hint: "Bell, sliding glass, order tickets — handle everything at once.",
  touch: "tap the station", keys: "← ↓ →", duration: 9, survive: true,
  create(ctx) {
    const xs = [70, 200, 330];
    const gl = ctx.pick(ctx.glasses.filter((g) => !g.stemmed).length ? ctx.glasses.filter((g) => !g.stemmed) : ctx.glasses);
    type Task = { on: boolean; t: number; life: number; anim: number };
    const tasks: Task[] = xs.map(() => ({ on: false, t: 0, life: 1, anim: 0 }));
    let next = 0.3, handled = 0;
    const names = ["SERVICE BELL", "GLASS SLIDING", "ORDER TICKET"];
    const fails = ["The bell rang 40 times. Someone left a review.", "The glass slid off. Gravity always wins.", "Ticket ignored. Table 6 started a petition."];
    const act = (i: number) => {
      const tk = tasks[i];
      if (!tk.on || ctx.done()) return;
      tk.on = false; tk.anim = 0.3; handled++;
      i === 0 ? ctx.sfx.ding() : i === 1 ? ctx.sfx.clink(0.9) : ctx.sfx.pop();
    };
    return {
      note: () => "Professional rhythm: acknowledge guests first, protect glassware second, fire tickets in order.",
      update(dt) {
        if (!ctx.done()) {
          next -= dt;
          if (next <= 0) {
            const free = tasks.map((t, i) => (t.on ? -1 : i)).filter((i) => i >= 0);
            if (free.length) { const i = ctx.pick(free); tasks[i] = { on: true, t: 0, life: 1.75 - 0.45 * ctx.d, anim: 0 }; if (i === 0) ctx.sfx.ding(); }
            next = ctx.range(0.45, 0.85) - ctx.d * 0.12;
          }
        }
        tasks.forEach((tk, i) => {
          tk.anim = Math.max(0, tk.anim - dt);
          if (!tk.on) return;
          tk.t += dt;
          if (tk.t >= tk.life && !ctx.done()) {
            tk.on = false;
            if (i === 1) { shatter(ctx.fx, gl, xs[1], ctx.floorY + 120, hpx(gl, 0.6), 0, 300, ctx.floorY + 150); ctx.sfx.shatter(); ctx.broke(); ctx.shake(8); }
            ctx.fail(fails[i]);
          }
        });
      },
      render(g, t) {
        scene(g, ctx, t);
        tasks.forEach((tk, i) => {
          const x = xs[i], p = tk.on ? tk.t / tk.life : 0;
          g.fillStyle = tk.on ? "rgba(255,122,112,0.06)" : "rgba(238,243,251,0.025)";
          g.fillRect(x - 60, 140, 120, ctx.floorY - 140 + 40);
          if (i === 0) {
            const j = tk.on ? Math.sin(t * 50) * 3 : 0;
            g.fillStyle = metalGrad(g, x - 30, x + 30);
            g.strokeStyle = "#102633"; g.lineWidth = 2;
            g.beginPath(); g.ellipse(x + j, ctx.floorY - 6, 34, 6, 0, 0, TAU); g.fill(); g.stroke();
            g.beginPath(); g.arc(x + j, ctx.floorY - 8, 26, Math.PI, TAU); g.fill(); g.stroke();
            g.fillStyle = "#cfd5dc"; g.beginPath(); g.arc(x + j, ctx.floorY - 36, 5, 0, TAU); g.fill(); g.stroke();
            if (tk.on) drawGuestSilhouette(g, x, ctx.floorY - 120, 70, p > 0.6 ? "#ff7a70" : "#7d848c", t);
          } else if (i === 1) {
            const gy = ctx.floorY + (tk.on ? p * 40 : 0);
            drawGlass(g, gl, x + (tk.on ? p * 20 : 0), gy, hpx(gl, 0.75), { rot: tk.on ? p * 0.5 : 0, reflect: !tk.on, liquid: { frac: 0.6, color: "#b4621c", alpha: 0.8, t } });
          } else {
            g.fillStyle = "#1a2b36"; g.fillRect(x - 32, ctx.floorY - 70, 64, 70);
            g.strokeStyle = "#102633"; g.lineWidth = 2; g.strokeRect(x - 32, ctx.floorY - 70, 64, 70);
            g.fillStyle = "#d7eee9";
            const len = tk.on ? 20 + p * 90 : 10;
            g.fillRect(x - 22, ctx.floorY - 70 - len, 44, len);
            g.strokeRect(x - 22, ctx.floorY - 70 - len, 44, len);
            g.fillStyle = "#52647c"; for (let k = 0; k < Math.floor(len / 12); k++) g.fillRect(x - 16, ctx.floorY - 64 - len + k * 12, 30 - (k % 2) * 10, 2);
          }
          if (tk.on) {
            g.strokeStyle = p > 0.66 ? "#ff7a70" : "#eef3fb"; g.lineWidth = 3;
            g.beginPath(); g.arc(x, 190, 22, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - p)); g.stroke();
            text(g, "!", x, 190, 20, "#fff", "center", 800);
          }
          if (tk.anim > 0) text(g, "✓", x, 190, 26, "#6be3a4", "center", 800);
          text(g, names[i], x, ctx.floorY + 72, 9, "rgba(238,243,251,0.5)", "center", 600, 1.2);
          text(g, ["←", "↓", "→"][i], x, ctx.floorY + 92, 13, "rgba(238,243,251,0.35)", "center", 600);
        });
        text(g, `HANDLED ${handled}`, ctx.W / 2, 96, 13, "rgba(238,243,251,0.8)", "center", 700, 1.5);
      },
      down(x) { act(x < 135 ? 0 : x < 265 ? 1 : 2); },
      key(k, d) { if (!d) return; if (isK(k, K.left)) act(0); else if (isK(k, K.down) || isK(k, K.up)) act(1); else if (isK(k, K.right)) act(2); },
    };
  },
};

// 16 ─ SLIDE IT ───────────────────────────────────────────────────────────────
export const slideIt: MiniGameDef = {
  id: "slide-it", title: "SLIDE IT", verb: "SLIDE!", hint: "Hold to charge, release to slide the drink to the guest.",
  touch: "hold · release", keys: "hold space", duration: 9,
  create(ctx) {
    const ck = ctx.cocktail((c) => c.glasses.some((s) => !GLASSES.find((g) => g.slug === s)?.stemmed));
    const gl = ctx.glassFor(ck.glasses, (g) => !g.stemmed);
    ctx.learn(ck.id);
    const Y = 520, end = 1320, mu = 0.28, dec = mu * GRAVITY; // kinetic friction, glass on lacquered wood
    const zoneW = 120 - 30 * ctx.d, zone = 760 + ctx.rng() * 360;
    const dmax = end - 70;
    const h = Math.min(120, hpx(gl, 0.8));
    let x = 70, v = 0, charging = false, power = 0, pt = 0, st: "aim" | "slide" | "done" | "fall" = "aim", cam = 0, vy = 0, y = Y, rot = 0;
    const slosh = new Slosh(8, 2);
    const go = () => {
      if (st !== "aim" || !charging || ctx.done()) return;
      charging = false; st = "slide";
      v = Math.sqrt(2 * dec * dmax * power); // push energy ∝ power → stopping distance d = v²/2μg = power · dmax
      ctx.sfx.whoosh();
    };
    return {
      note: () => `Stopping distance = v²/2μg: double the push, four times the slide. ${ck.name} in the ${gl.name}.`,
      update(dt) {
        if (charging && st === "aim") { pt += dt; const per = 1.9 - 0.45 * ctx.d; power = 1 - Math.abs(((pt / per) % 2) - 1); }
        let ax = 0;
        if (st === "slide") {
          const nv = v - dec * dt;
          ax = -dec;
          if (nv <= 0) {
            v = 0; st = "done";
            if (!ctx.done()) {
              const off = Math.abs(x - zone);
              if (off < zoneW / 2) ctx.win(off < zoneW * 0.18);
              else ctx.fail(x < zone ? "Short. The guest had to stand up. Unacceptable." : "Overshot. The guest caught it with their face.");
            }
          } else v = nv;
          x += v * dt;
          if (x > end) { st = "fall"; vy = 0; }
        } else if (st === "fall") {
          x += v * dt; vy += GRAVITY * dt; y += vy * dt; rot += dt * 4;
          if (y > Y + 160) {
            st = "done"; shatter(ctx.fx, gl, x - cam, Y + 160, h, v, vy, Y + 180); ctx.sfx.shatter(); ctx.broke(); ctx.shake(10);
            if (!ctx.done()) ctx.fail("Off the end of the bar. Spectacular, though.");
          }
        }
        slosh.step(ax * 0.5, dt);
        cam += (clamp(x - 140, 0, end - 300) - cam) * Math.min(1, dt * 6);
      },
      render(g, t) {
        drawBackdrop(g, ctx.W, ctx.H, t);
        g.save(); g.translate(-cam, 0);
        drawCounter(g, end + 40, Y, ctx.H);
        g.fillStyle = "#07131d"; g.fillRect(end, Y, 600, ctx.H);
        g.fillStyle = "rgba(107,227,164,0.16)"; g.fillRect(zone - zoneW / 2, Y, zoneW, 46);
        g.fillStyle = "#6be3a4"; g.fillRect(zone - 1, Y, 2, 46);
        drawGuestSilhouette(g, zone, Y - 4 - 180, 90, st === "done" && Math.abs(x - zone) < zoneW / 2 ? "#6be3a4" : st === "fall" ? "#ff7a70" : "#8d949c", t);
        drawGlass(g, gl, x, y, h, { rot, reflect: st !== "fall", liquid: { frac: 0.7, color: ck.color, alpha: ck.alpha, tilt: slosh.angle, foam: ck.foam ? 0.03 : 0, foamColor: ck.foam, t } });
        if (st === "aim") drawHand(g, x - h * gl.aspect * 0.5 - 12, Y - h * 0.4, 46, false, Math.PI / 2);
        g.restore();
        if (st === "aim") {
          g.fillStyle = "rgba(238,243,251,0.1)"; g.fillRect(60, 640, 280, 8);
          const z0 = (zone - zoneW / 2 - 70) / dmax, z1 = (zone + zoneW / 2 - 70) / dmax;
          g.fillStyle = "rgba(107,227,164,0.35)"; g.fillRect(60 + 280 * z0, 636, 280 * (z1 - z0), 16);
          g.fillStyle = power > z1 ? "#ff7a70" : "#eef3fb"; g.fillRect(60, 640, 280 * power, 8);
          text(g, charging ? "RELEASE TO SLIDE" : "HOLD TO CHARGE", ctx.W / 2, 666, 10, "rgba(238,243,251,0.6)", "center", 600, 2);
        }
        text(g, `${Math.max(0, Math.round((zone - x) / 2))} mm TO GUEST`, ctx.W / 2, 96, 12, "rgba(238,243,251,0.75)", "center", 700, 1.5);
      },
      down() { if (st === "aim") { charging = true; pt = 0; } },
      up() { go(); },
      key(k, d) { if (isK(k, K.act)) { if (d && st === "aim") { charging = true; pt = 0; } else if (!d) go(); } },
    };
  },
};

// 17 ─ STIR CRAZY ─────────────────────────────────────────────────────────────
export const stirCrazy: MiniGameDef = {
  id: "stir-crazy", title: "STIR CRAZY", verb: "STIR!", hint: "Circle smoothly. Too fast and the vortex spills — too slow, it stays warm.",
  touch: "drag in circles", keys: "alternate ← →", duration: 9,
  create(ctx) {
    const ck = ctx.cocktail((c) => c.technique === "Stirred");
    const gl = ctx.glassFor(ck.glasses);
    ctx.learn(ck.id);
    const cx = 200, base = ctx.floorY, mh = 190;
    let ang = 0, spoonW = 0, fluidW = 0, dil = 0, last: number | null = null, lastT = 0, lastKey = "", outBand = 0, strainT = 0, ice: number[] = [0, 1.6, 3.1, 4.4];
    const lo = 3.2, hi = 10.5 - ctx.d * 1.2, max = 14 - ctx.d * 1.5;
    return {
      note: () => `${ck.name}: ${ck.spec.map((s) => s.amount).join(" / ")}, stirred ~20–30 s until ~20% diluted, strained into the ${gl.name}.`,
      update(dt) {
        spoonW *= Math.pow(0.25, dt); // spoon loses speed without input
        fluidW += (spoonW - fluidW) * Math.min(1, dt * 2.6); // viscous coupling: the drink lags the spoon
        ang += fluidW * dt;
        ice = ice.map((a) => a + fluidW * dt * 0.92);
        if (!ctx.done()) {
          if (fluidW >= lo && fluidW <= hi) dil += dt / (3.6 + ctx.d * 0.6);
          else if (fluidW > hi) outBand += dt;
          if (fluidW > max) {
            ctx.fx.splash(cx, base - mh * 0.85, ck.color, 18, 260); ctx.sfx.splash();
            ctx.fail("Vortex overflow. You bruised it into a smoothie.");
          }
          if (dil >= 1) ctx.win(outBand < 0.3);
        } else strainT += dt;
      },
      render(g, t) {
        scene(g, ctx, t);
        const depth = (fluidW * fluidW * 36 * 36) / (2 * GRAVITY * 0.12); // paraboloid h = ω²r²/2g (scaled)
        drawMixingGlass(g, cx, base, mh, ck.color, 0.62, Math.sqrt(Math.max(0, depth) / 0.004), t);
        ice.forEach((a, i) => drawIce(g, cx + Math.cos(a) * 34, base - mh * 0.5 + Math.sin(a) * 6 + (i % 2) * 18, 22, a * 0.3, 0.9));
        drawBarSpoon(g, cx + Math.cos(ang) * 30, base - 70, 230, Math.cos(ang) * 0.12);
        drawHand(g, cx + Math.cos(ang) * 30 + 6, base - 290, 40, false, 0);
        const gx = 70, gh = Math.min(170, hpx(gl, 0.9));
        drawGlass(g, gl, gx, base, gh, { reflect: true, frost: 0.5, liquid: strainT > 0 ? { frac: Math.min(0.78, strainT * 1.1), color: ck.color, alpha: ck.alpha, t } : undefined });
        const mx = 352, my = 160, mhh = 300, sc = (w: number) => my + mhh - (clamp(w, 0, max) / max) * mhh;
        g.fillStyle = "rgba(238,243,251,0.08)"; g.fillRect(mx, my, 10, mhh);
        g.fillStyle = "rgba(107,227,164,0.25)"; g.fillRect(mx, sc(hi), 10, sc(lo) - sc(hi));
        g.fillStyle = fluidW > hi ? "#ff7a70" : "#eef3fb"; g.fillRect(mx - 4, sc(fluidW) - 1, 18, 3);
        text(g, "SPEED", mx + 5, my + mhh + 16, 9, "rgba(238,243,251,0.5)", "center", 600, 2);
        g.fillStyle = "rgba(238,243,251,0.1)"; g.fillRect(40, 120, 280, 4);
        g.fillStyle = "#6be3a4"; g.fillRect(40, 120, 280 * clamp(dil, 0, 1), 4);
        text(g, `DILUTION ${Math.round(clamp(dil, 0, 1) * 20)}% / 20%`, 180, 136, 9, "rgba(238,243,251,0.6)", "center", 600, 1.5);
        text(g, ck.name.toUpperCase(), ctx.W / 2, 96, 12, "rgba(238,243,251,0.8)", "center", 700, 2);
      },
      down(x, y) { last = Math.atan2(y - (base - 95), x - cx); lastT = performance.now(); },
      move(x, y) {
        if (last === null) return;
        const now = performance.now();
        const a = Math.atan2(y - (base - 95), x - cx);
        let d = a - last; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU;
        const dts = Math.max(0.008, (now - lastT) / 1000);
        last = a; lastT = now;
        // the spoon follows the finger: measured angular velocity, lightly smoothed
        spoonW = clamp(spoonW + (Math.abs(d) / dts - spoonW) * 0.25, 0, 22);
      },
      up() { last = null; },
      key(k, d) { if (d && (isK(k, K.left) || isK(k, K.right)) && k !== lastKey) { lastKey = k; spoonW = clamp(spoonW + 2.6, 0, 22); } },
    };
  },
};

// 18 ─ RIGHT GLASS ────────────────────────────────────────────────────────────
export const rightGlass: MiniGameDef = {
  id: "right-glass", title: "RIGHT GLASS", verb: "SERVE IT!", hint: "Pick the correct Cocktail Embassy glass for the order.",
  touch: "tap a glass", keys: "← ↓ → or 1 2 3", duration: 6,
  create(ctx) {
    const ck = ctx.cocktail();
    ctx.learn(ck.id);
    const ok: Glass = ctx.glasses.find((g) => ck.glasses.includes(g.slug)) || GLASSES.find((g) => g.slug === ck.glasses[0])!;
    const kindOf = (g: Glass) => (g.stemmed ? (g.slug.includes("highball") ? "tall" : "stem") : g.aspect < 0.65 ? "tall" : "rocks");
    const okKind = kindOf(ok);
    const wrong = GLASSES.filter((g) => !ck.glasses.includes(g.slug) && kindOf(g) !== okKind);
    const opts: Glass[] = [ok];
    while (opts.length < 3 && wrong.length) { const w = ctx.pick(wrong); if (!opts.some((o) => kindOf(o) === kindOf(w))) opts.push(w); else wrong.splice(wrong.indexOf(w), 1); }
    while (opts.length < 3) opts.push(ctx.pick(GLASSES.filter((g) => !opts.includes(g))));
    for (let i = opts.length - 1; i > 0; i--) { const j = Math.floor(ctx.rng() * (i + 1)); [opts[i], opts[j]] = [opts[j], opts[i]]; }
    const xs = [72, 200, 328];
    let chosen = -1, tm = 0, fill = 0;
    const choose = (i: number) => {
      if (chosen >= 0 || ctx.done()) return;
      chosen = i;
      if (opts[i] === ok) { ctx.sfx.clink(); ctx.win(tm < 2.2); }
      else ctx.fail(`${ck.name} is served ${ck.ice.toLowerCase()} — ${ok.stemmed ? "stemmed glass, chilled" : "in a " + (kindOf(ok) === "tall" ? "highball" : "rocks glass")}. Not a ${opts[i].name}.`);
    };
    return {
      note: () => `${ck.name}: ${ck.method} Glass: ${ok.name}${ok.volume ? " (" + ok.volume + ")" : ""}.`,
      update(dt) { tm += dt; if (chosen >= 0 && opts[chosen] === ok) fill = Math.min(0.78, fill + dt * 1.2); },
      render(g, t) {
        scene(g, ctx, t);
        drawArtemOrderPanel(g, ck.name.toUpperCase(), chosen < 0 ? "neutral" : opts[chosen] === ok ? "happy" : "shock", t, `${ck.technique} / ${ck.ice}`);
        text(g, "CHOOSE THE GLASS FOR THIS IBA SERVE", ctx.W / 2, 274, 11, "rgba(238,243,251,0.65)", "center", 700, 1);
        opts.forEach((gl, i) => {
          const h = Math.min(220, hpx(gl, 1.05));
          const sel = chosen === i;
          drawGlass(g, gl, xs[i], ctx.floorY, h, { reflect: true, glow: sel ? 0.5 : 0, liquid: sel && gl === ok ? { frac: fill, color: ck.color, alpha: ck.alpha, foam: ck.foam ? 0.03 : 0, foamColor: ck.foam, t } : undefined });
          text(g, gl.name, xs[i], ctx.floorY + 26, 9, "rgba(238,243,251,0.7)", "center", 600, 0.3);
          text(g, `${i + 1}`, xs[i], ctx.floorY + 44, 11, "rgba(238,243,251,0.35)", "center", 700);
        });
      },
      down(x) { choose(x < 136 ? 0 : x < 264 ? 1 : 2); },
      key(k, d) { if (!d) return; if (isK(k, K.left) || k === "1") choose(0); else if (isK(k, K.down) || isK(k, K.up) || k === "2") choose(1); else if (isK(k, K.right) || k === "3") choose(2); },
    };
  },
};

export const _k = surfaceInfo;
