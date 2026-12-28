import type { MiniGameDef } from "../core/types";
import type { Glass } from "../core/assets";
import { GRAVITY, Slosh, Spring, body, clamp, floorCollide, integrate, shatter, type Body } from "../core/physics";
import { CITRUS, drawCitrus, drawGlass, drawHand, drawIce, drawShaker, drawStrainer, metalGrad, surfaceInfo, text, type CitrusKind, MONO } from "../core/render";
import { K, Swipe, hpx, isK, scene } from "./util";

// 1 ─ GLASS PANIC ─────────────────────────────────────────────────────────────
export const glassPanic: MiniGameDef = {
  id: "glass-panic", title: "GLASS PANIC", verb: "CATCH!", hint: "Catch every glass before it hits the bar.",
  touch: "tap the falling glass", keys: "← ↓ → lanes", duration: 9,
  create(ctx) {
    const lanes = [76, 200, 324], shelfY = 190, floor = ctx.floorY;
    type S = { gl: Glass; h: number; st: "idle" | "wobble" | "fall" | "caught"; y: number; vy: number; a: number; va: number; t: number };
    const mk = (): S => { const gl = ctx.pick(ctx.glasses); return { gl, h: Math.min(118, hpx(gl, 0.72)), st: "idle", y: shelfY, vy: 0, a: 0, va: 0, t: 0 }; };
    const slots = lanes.map(mk);
    const need = 4 + Math.round(ctx.d * 2);
    const grav = GRAVITY * (0.5 + 0.22 * ctx.d);
    let caught = 0, next = 0.35, quick = true, broken = false;
    const grab = (i: number) => {
      const s = slots[i];
      if (s.st !== "fall" && s.st !== "wobble") return false;
      if (s.st === "fall" && s.y > (shelfY + floor) / 2) quick = false;
      s.st = "caught"; s.t = 0; s.vy = 0; caught++;
      ctx.sfx.clink(1 + i * 0.05);
      ctx.fx.glints(lanes[i], s.y - s.h / 2, 5, 20);
      if (caught >= need) ctx.win(quick);
      return true;
    };
    return {
      update(dt) {
        if (!ctx.done()) {
          next -= dt;
          if (next <= 0) {
            const idle = slots.filter((s) => s.st === "idle");
            if (idle.length) { const s = ctx.pick(idle); s.st = "wobble"; s.t = 0; }
            next = Math.max(0.42, 1.0 - 0.3 * ctx.d) * ctx.range(0.8, 1.2);
          }
        }
        slots.forEach((s, i) => {
          s.t += dt;
          if (s.st === "wobble") {
            s.a = Math.sin(s.t * 42) * 0.09;
            if (s.t > 0.5 - 0.15 * ctx.d) { s.st = "fall"; s.va = ctx.range(-2.5, 2.5); s.vy = 30; }
          } else if (s.st === "fall") {
            s.vy += grav * dt; s.y += s.vy * dt; s.a += s.va * dt;
            if (s.y >= floor && !broken) {
              broken = true;
              shatter(ctx.fx, s.gl, lanes[i], floor, s.h, 0, s.vy, floor + 30);
              ctx.sfx.shatter(); ctx.shake(10); ctx.broke();
              s.st = "idle"; s.y = -999;
              ctx.fail(`Crystal doesn't bounce. That was a ${s.gl.name}.`);
            }
          } else if (s.st === "caught") {
            s.y += (shelfY - s.y) * Math.min(1, dt * 8); s.a *= 0.8;
            if (s.t > 0.45) slots[i] = mk();
          }
        });
      },
      render(g, t) {
        scene(g, ctx, t);
        g.fillStyle = metalGrad(g, 0, ctx.W, true);
        g.fillRect(16, shelfY, ctx.W - 32, 6);
        g.fillStyle = "rgba(238,243,251,0.4)";
        g.fillRect(16, shelfY, ctx.W - 32, 1);
        slots.forEach((s, i) => {
          if (s.y < -100) return;
          drawGlass(g, s.gl, lanes[i], s.y, s.h, { rot: s.a, reflect: s.st === "idle" });
          if (s.st === "caught") drawHand(g, lanes[i] + 4, s.y - s.h * 0.45, 44, false, 0.2);
          if (s.st === "wobble") text(g, "!", lanes[i], s.y - s.h - 16, 22, "#ff7a70", "center", 800);
        });
        ["←", "↓", "→"].forEach((k, i) => text(g, k, lanes[i], ctx.H - 40, 14, "rgba(238,243,251,0.3)", "center", 600));
        text(g, `${Math.min(caught, need)} / ${need}`, ctx.W / 2, 92, 15, "rgba(238,243,251,0.8)", "center", 700, 1);
      },
      down(x, y) {
        let best = -1, bd = 1e9;
        slots.forEach((s, i) => {
          if (s.st !== "fall" && s.st !== "wobble") return;
          const dx = Math.abs(x - lanes[i]), dy = y < s.y - s.h - 40 ? s.y - s.h - 40 - y : y > s.y + 40 ? y - s.y - 40 : 0;
          if (dx < 64 && dx + dy < bd) { bd = dx + dy; best = i; }
        });
        if (best >= 0) grab(best);
      },
      key(k, d) {
        if (!d) return;
        if (isK(k, K.left)) grab(0);
        else if (isK(k, K.down) || isK(k, K.up)) grab(1);
        else if (isK(k, K.right)) grab(2);
      },
    };
  },
};

// 2 ─ PERFECT POUR ────────────────────────────────────────────────────────────
export const perfectPour: MiniGameDef = {
  id: "perfect-pour", title: "PERFECT POUR", verb: "POUR!", hint: "Hold to pour. Stop on the line — the stream keeps falling.",
  touch: "hold anywhere", keys: "hold space", duration: 10,
  create(ctx) {
    const ck = ctx.cocktail((c) => c.spec.some((s) => s.ml !== undefined));
    const gl = ctx.glassFor(ck.glasses);
    ctx.learn(ck.id);
    const total = ck.spec.reduce((a, s) => a + (s.ml || 0), 0);
    const dil = ck.technique === "Built" ? 1.05 : 1.22; // stirring/shaking adds ~20–25% meltwater
    const target = clamp((total * dil) / gl.capacityMl, 0.36, 0.86);
    const h = Math.min(250, hpx(gl, 1.3)), cx = 190, by = ctx.floorY;
    const qml = 70 + 34 * ctx.d;
    let vol = 0, hold = false, tilt = 0, poured = false, wob = 0, over = false;
    const drops: { x: number; y: number; vx: number; vy: number; v: number }[] = [];
    const slosh = new Slosh(11, 3);
    const tol = 0.065 - 0.015 * ctx.d, perfTol = 0.025;
    const spout = () => ({ x: cx + 10, y: by - h - 64 });
    const ml = (f: number) => Math.round(f * gl.capacityMl);
    return {
      note: () => `${ck.name}: ${ck.spec.map((s) => s.amount).join(" · ")} — ${ck.technique.toLowerCase()}, served in the ${gl.name}.`,
      update(dt, t) {
        const active = hold && !ctx.done();
        tilt += ((active ? 1 : 0) - tilt) * Math.min(1, dt * (active ? 7 : 9));
        wob = Math.sin(t * 13) * 0.18 + Math.sin(t * 5.3) * 0.12; // glugging
        const flow = Math.max(0, tilt - 0.25) / 0.75;
        if (flow > 0.01 && !over) {
          poured = true;
          const s = spout();
          const v = (qml * flow * (1 + wob) * dt) / gl.capacityMl;
          drops.push({ x: s.x + Math.random() * 1.5, y: s.y, vx: -18 + Math.random() * 6, vy: 40 + flow * 60, v });
          ctx.sfx.pour(true, flow);
        } else ctx.sfx.pour(false);
        const si = surfaceInfo(gl, by, h, vol);
        for (let i = drops.length - 1; i >= 0; i--) {
          const p = drops[i];
          p.vy += GRAVITY * dt; p.x += p.vx * dt; p.y += p.vy * dt;
          if (p.y >= si.y) {
            vol += p.v; drops.splice(i, 1);
            slosh.kick(-p.vy * 0.02);
            if (Math.random() < 0.25) ctx.fx.add({ kind: "drop", x: p.x, y: si.y, vx: (Math.random() - 0.5) * 80, vy: -60 - Math.random() * 90, life: 0.3, size: 1.4, color: ck.color });
          }
        }
        slosh.step(0, dt);
        if (!ctx.done()) {
          if (vol >= 1) {
            over = true;
            const s2 = surfaceInfo(gl, by, h, 1);
            for (let k = 0; k < 24; k++) ctx.fx.add({ kind: "drop", x: cx + (k % 2 ? 1 : -1) * s2.rimHalf, y: s2.rimY, vx: (k % 2 ? 1 : -1) * (20 + Math.random() * 60), vy: -20, life: 0.9, size: 2.2, color: ck.color, floor: by + 4 });
            ctx.sfx.splash(); ctx.fail("That's not a pour, that's a flood.");
          } else if (poured && tilt < 0.06 && drops.length === 0) {
            const diff = vol - target;
            if (Math.abs(diff) <= tol) ctx.win(Math.abs(diff) <= perfTol);
            else if (diff > tol) ctx.fail(`Over by ${ml(diff)} ml. The owner felt that.`);
          }
        }
      },
      render(g, t) {
        scene(g, ctx, t);
        const si = surfaceInfo(gl, by, h, target);
        drawGlass(g, gl, cx, by, h, { reflect: true, liquid: { frac: vol, color: ck.color, alpha: ck.alpha, tilt: slosh.angle * 0.4, ripple: slosh.ripple, foam: ck.foam ? Math.min(0.035, vol * 0.05) : 0, foamColor: ck.foam, t } });
        g.strokeStyle = "rgba(255,255,255,0.85)"; g.setLineDash([5, 4]); g.lineWidth = 1.2;
        g.beginPath(); g.moveTo(cx - si.half - 14, si.y); g.lineTo(cx + si.half + 14, si.y); g.stroke(); g.setLineDash([]);
        text(g, `${ml(target)} ml`, cx + si.half + 20, si.y, 12, "#fff", "left", 700);
        // stream
        g.strokeStyle = ck.color; g.lineCap = "round";
        for (let i = 1; i < drops.length; i++) {
          const a = drops[i - 1], b = drops[i];
          if (Math.hypot(a.x - b.x, a.y - b.y) > 22) continue;
          g.globalAlpha = 0.85; g.lineWidth = 2 + tilt * 2.2;
          g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
        }
        g.globalAlpha = 1;
        // Boston tin + Hawthorne strainer
        const s = spout();
        g.save();
        g.translate(s.x + 4, s.y);
        g.rotate(-0.25 - tilt * 1.55);
        g.fillStyle = metalGrad(g, 0, 50);
        g.strokeStyle = "#102633"; g.lineWidth = 2;
        g.beginPath(); g.moveTo(0, -24); g.lineTo(96, -32); g.lineTo(96, 32); g.lineTo(0, 24); g.closePath(); g.fill(); g.stroke();
        g.fillStyle = "rgba(215,238,233,0.42)";
        g.beginPath(); g.moveTo(8, -18); g.lineTo(86, -25); g.lineTo(86, -17); g.lineTo(8, -10); g.closePath(); g.fill();
        drawStrainer(g, -2, 0, 56, Math.PI / 2);
        g.restore();
        drawHand(g, s.x + 70, s.y - 30 - tilt * 20, 46, false, -0.6 - tilt);
        text(g, ck.name.toUpperCase(), ctx.W / 2, 96, 12, "rgba(238,243,251,0.75)", "center", 700, 3);
        text(g, `${gl.name} · ${gl.volume || gl.capacityMl + " ml"}`, ctx.W / 2, 116, 10, "rgba(238,243,251,0.45)", "center", 500, 1);
        g.font = `500 11px ${MONO}`;
        text(g, `${ml(vol)} ml`, cx, by + 26, 12, "rgba(238,243,251,0.7)", "center", 600, 1);
      },
      down() { hold = true; },
      up() { hold = false; },
      key(k, d) { if (isK(k, K.act) || isK(k, K.down)) hold = d; },
    };
  },
};

// 3 ─ SHAKE IT ────────────────────────────────────────────────────────────────
export const shakeIt: MiniGameDef = {
  id: "shake-it", title: "SHAKE IT", verb: "SHAKE!", hint: "Tap fast and steady until the tin frosts over.",
  touch: "tap rapidly", keys: "mash space / ← →", duration: 7,
  create(ctx) {
    const ck = ctx.cocktail((c) => c.technique === "Shaken");
    const gl = ctx.glassFor(ck.glasses);
    ctx.learn(ck.id);
    let chill = 0, time = 0, pourT = 0;
    const taps: number[] = [];
    const sp = new Spring(0, 300, 10);
    let ang = 0, angV = 0, lastKey = "";
    const needRate = 4.4 + ctx.d * 1.8;
    const tap = () => {
      if (ctx.done()) return;
      taps.push(time); sp.v -= 560; angV += (Math.random() - 0.5) * 7;
      ctx.sfx.rattle();
    };
    return {
      note: () => `${ck.name}: shake hard ~10–15 s — chills to about −5 °C and adds ~25% dilution. ${ck.lesson}`,
      update(dt) {
        time += dt;
        while (taps.length && time - taps[0] > 1) taps.shift();
        const rate = taps.length;
        if (!ctx.done()) {
          if (rate >= needRate * 0.55) chill += dt * Math.min(1.4, rate / needRate) / (2.5 + ctx.d * 0.7);
          else chill = Math.max(0, chill - dt * 0.07);
          if (chill >= 1) { chill = 1; ctx.win(time < 4.1); }
        } else pourT += dt;
        sp.step(0, dt);
        angV += (-ang * 140 - angV * 6) * dt; ang += angV * dt;
      },
      render(g, t) {
        scene(g, ctx, t);
        const rate = taps.length;
        const sx = 214, sy = 470 + sp.x;
        const gh = Math.min(170, hpx(gl, 0.95));
        drawGlass(g, gl, 74, ctx.floorY, gh, { reflect: true, frost: 0.4 + chill * 0.4, liquid: pourT > 0 ? { frac: Math.min(0.8, pourT * 1.2), color: ck.color, alpha: ck.alpha, foam: ck.foam ? 0.03 : 0, foamColor: ck.foam, t } : undefined });
        drawShaker(g, sx, sy, 230, chill, ang * 0.25 + Math.sin(t * 30) * 0.02 * Math.min(1, rate / 4));
        drawHand(g, sx - 52, sy - 120, 58, false, -1.3 + ang * 0.2);
        drawHand(g, sx + 52, sy - 190, 58, false, 1.4 + ang * 0.2);
        const mx = 360, my0 = 160, mh = 300;
        g.fillStyle = "rgba(238,243,251,0.1)"; g.fillRect(mx, my0, 8, mh);
        const gr = g.createLinearGradient(0, my0 + mh, 0, my0);
        gr.addColorStop(0, "#c8d0da"); gr.addColorStop(1, "#6be3a4");
        g.fillStyle = gr; g.fillRect(mx, my0 + mh * (1 - chill), 8, mh * chill);
        text(g, `${Math.round(20 - chill * 25)}°C`, mx + 4, my0 - 16, 13, "#eef3fb", "center", 700);
        text(g, "CHILL", mx + 4, my0 + mh + 16, 9, "rgba(238,243,251,0.5)", "center", 600, 2);
        const low = rate < needRate * 0.55 && !ctx.done();
        text(g, low ? "HARDER!" : rate > needRate * 1.6 ? "EASY, TIGER" : "GOOD RHYTHM", ctx.W / 2, 100, 16, low ? "#ff7a70" : "#6be3a4", "center", 800, 2);
        text(g, `${ck.name} · ${gl.name}`, ctx.W / 2, 124, 11, "rgba(238,243,251,0.5)", "center", 500, 1);
      },
      down() { tap(); },
      move() { /* swipes also shake */ },
      key(k, d) {
        if (!d) return;
        if (isK(k, K.act) || ((isK(k, K.left) || isK(k, K.right) || isK(k, K.up) || isK(k, K.down)) && k !== lastKey)) { tap(); lastKey = k; }
      },
    };
  },
};

// 4 ─ CITRUS ESCAPE ───────────────────────────────────────────────────────────
export const citrusEscape: MiniGameDef = {
  id: "citrus-escape", title: "CITRUS ESCAPE", verb: "CATCH 'EM!", hint: "Fruit rolls off the bar — catch it in the garnish tin.",
  touch: "drag the tin", keys: "← →", duration: 10,
  create(ctx) {
    const edgeX = 150, topY = 330, floor = 700, binY = 640; // landing x stays within ~200–360 px
    type F = { b: Body; kind: CitrusKind; st: "roll" | "fly" | "in" | "miss"; ox: number };
    const fruits: F[] = [];
    let spawned = 0, caught = 0, missed = 0, nextT = 0.2, target = 260;
    const total = 6, need = 5;
    const bin = new Spring(260, 110, 15);
    const keys = { l: false, r: false };
    const spawn = () => {
      const kind = ctx.pick(["lemon", "lime", "orange"] as CitrusKind[]);
      const r = 14 * CITRUS[kind].r;
      const v = (kind === "lime" ? 255 : kind === "lemon" ? 200 : 150) * ctx.range(0.5, 1.22) * (1 + ctx.d * 0.12);
      fruits.push({ b: body({ x: -r, y: topY - r, vx: v, r, m: r * r * r, e: kind === "orange" ? 0.5 : 0.38, mu: 0.6 }), kind, st: "roll", ox: 0 });
      spawned++;
    };
    return {
      note: () => "Lime, lemon, orange: different size and weight, same physics — rolling objects launch off the edge in a parabola.",
      debug: () => ({ fruits, bin: bin.x, binY, edgeX }),
      update(dt) {
        if (!ctx.done() && spawned < total) { nextT -= dt; if (nextT <= 0) { spawn(); nextT = ctx.range(0.75, 1.1) - ctx.d * 0.15; } }
        if (keys.l) target -= 460 * dt;
        if (keys.r) target += 460 * dt;
        target = clamp(target, 40, 360);
        bin.step(target, dt);
        for (const f of fruits) {
          const b = f.b;
          if (f.st === "roll") {
            b.vx += (5 / 7) * GRAVITY * 0.022 * dt; // solid sphere rolling down a ~1.3° slope: a = 5/7·g·sinθ
            b.x += b.vx * dt; b.a += (b.vx / b.r) * dt;
            if (b.x > edgeX) { f.st = "fly"; b.vy = 0; b.va = b.vx / b.r; }
          } else if (f.st === "fly") {
            const prevY = b.y;
            integrate(b, dt);
            // swept test: did the fruit cross the tin's rim plane this frame?
            if (prevY < binY - 8 && b.y >= binY - 8 && Math.abs(b.x - bin.x) < 50 - b.r * 0.3) {
              f.st = "in"; caught++; f.ox = b.x - bin.x; ctx.sfx.plop();
              if (!ctx.done() && caught >= need) ctx.win(missed === 0);
            } else if (b.y + b.r >= floor) {
              floorCollide(b, floor); f.st = "miss"; missed++; ctx.sfx.thud(); ctx.shake(3);
              if (!ctx.done() && missed >= total - need + 1) ctx.fail(ctx.pick(["The limes have unionized.", "An orange is loose in the VIP area.", "Citrus: 1. Bartender: 0."]));
            }
          } else if (f.st === "miss") {
            integrate(b, dt); floorCollide(b, floor); b.a += b.va * dt;
          } else {
            b.x = bin.x + f.ox * 0.6; b.y = binY - 2 - b.r * 0.6; b.a += 0;
          }
        }
      },
      render(g, t) {
        scene(g, ctx, t, floor - 40);
        g.fillStyle = metalGrad(g, 0, edgeX, true);
        g.fillRect(0, topY, edgeX, 12);
        g.fillStyle = "rgba(238,243,251,0.5)"; g.fillRect(0, topY, edgeX, 1);
        g.fillStyle = "#0a1219"; g.fillRect(0, topY + 12, edgeX - 6, floor - 40 - topY - 12);
        g.fillStyle = "#294b5c"; g.fillRect(0, topY + 12, edgeX - 6, 2);
        for (const f of fruits) drawCitrus(g, f.kind, f.b.x, f.b.y, f.b.r, f.b.a);
        const bx = bin.x;
        g.fillStyle = metalGrad(g, bx - 50, bx + 50);
        g.beginPath(); g.moveTo(bx - 50, binY - 10); g.lineTo(bx + 50, binY - 10); g.lineTo(bx + 42, binY + 26); g.lineTo(bx - 42, binY + 26); g.closePath(); g.fill();
        g.strokeStyle = "#102633"; g.lineWidth = 2; g.stroke();
        g.fillStyle = "rgba(215,238,233,0.6)"; g.fillRect(bx - 50, binY - 10, 100, 2);
        text(g, `${caught} / ${need}`, ctx.W / 2, 96, 15, "rgba(238,243,251,0.8)", "center", 700, 1);
      },
      down(x) { target = x; },
      move(x) { target = x; },
      key(k, d) { if (isK(k, K.left)) keys.l = d; if (isK(k, K.right)) keys.r = d; },
    };
  },
};

// 5 ─ ICE AGE ─────────────────────────────────────────────────────────────────
export const iceAge: MiniGameDef = {
  id: "ice-age", title: "ICE AGE", verb: "SORT THE ICE!", hint: "Big cube → Old Fashioned. Crushed → Mojito. It's melting.",
  touch: "swipe or tap a side", keys: "← →", duration: 11,
  create(ctx) {
    const L = ctx.glassFor(["the-usual-rocks", "tokyo-rocks", "bullet-rocks-glass", "flowers-rocks-glass"], (g) => !g.stemmed && g.aspect > 0.7);
    const R = ctx.glassFor(["the-usual-highball", "bullet-highball-glass", "tokyo-highball", "retro-asia-highball-glass", "levitating-highball-glass"], (g) => g.aspect < 0.62);
    ctx.learn("old-fashioned"); ctx.learn("mojito");
    const Y = ctx.floorY, lx = 84, rx = 316, lh = Math.min(150, hpx(L, 1.05)), rh = Math.min(200, hpx(R, 1.05));
    let lFrac = 0.4, rFrac = 0.42, lIce = 0, rIce = 0, placed = 0, wait = 0.2, puddle = 0;
    const need = 4 + Math.round(ctx.d);
    const k = 2.6 + 1.3 * ctx.d; // melt: ds/dt = −k (heat flux ∝ surface area)
    type P = { kind: "big" | "crushed"; s: number; x: number; y: number; vx: number; vy: number; a: number; st: "drop" | "slide" | "fly"; tgt: number; t: number; T: number };
    let cur: P | null = null;
    const sw = new Swipe();
    const G2 = GRAVITY * 0.7;
    const spawn = () => {
      const kind = ctx.rng() < 0.5 ? "big" : "crushed";
      cur = { kind, s: kind === "big" ? 34 : 10, x: 200 + ctx.range(-18, 18), y: Y - 300, vx: ctx.range(-30, 30), vy: 0, a: 0, st: "drop", tgt: -1, t: 0, T: 0.5 };
    };
    const send = (side: number) => {
      const c = cur;
      if (!c || c.st === "fly" || ctx.done()) return;
      const tx = side === 0 ? lx : rx;
      const si = side === 0 ? surfaceInfo(L, Y, lh, lFrac) : surfaceInfo(R, Y, rh, rFrac);
      const ty = si.rimY - 6;
      c.T = 0.5; c.tgt = side; c.st = "fly"; c.t = 0;
      c.vx = (tx - c.x) / c.T; c.vy = (ty - c.y - 0.5 * G2 * c.T * c.T) / c.T;
      ctx.sfx.whoosh();
    };
    return {
      note: () => "A large cube has less surface per volume, so it melts slowly — ideal for spirit-forward serves. Crushed ice chills and dilutes fast.",
      update(dt, t) {
        if (!cur && !ctx.done()) { wait -= dt; if (wait <= 0) spawn(); }
        const c = cur;
        if (!c) return;
        c.t += dt;
        if (c.st !== "fly") c.s -= k * dt * (c.st === "slide" ? 1 : 0.4);
        if (c.st === "drop") {
          c.vy += G2 * dt; c.y += c.vy * dt;
          const half = c.kind === "big" ? c.s / 2 : c.s;
          if (c.y + half >= Y) { c.y = Y - half; c.vy = 0; c.st = "slide"; ctx.sfx.clink(0.6); }
        } else if (c.st === "slide") {
          const mu = 0.04 * Math.max(0.3, c.s / 34); // meltwater lubricates the steel
          c.vx -= Math.sign(c.vx) * Math.min(Math.abs(c.vx), mu * GRAVITY * dt);
          c.x += c.vx * dt; c.a += c.vx * dt * 0.01;
          c.y = Y - (c.kind === "big" ? c.s / 2 : c.s);
          puddle = Math.min(40, puddle + dt * 6);
          if (Math.random() < dt * 6) ctx.fx.add({ kind: "drop", x: c.x + ctx.range(-c.s / 2, c.s / 2), y: Y - 2, vx: 0, vy: 0, life: 0.4, size: 1.2, color: "rgba(220,235,248,0.8)", g: 0 });
          if (c.x < lx + 46 || c.x > rx - 40) { c.vx = -c.vx * 0.3; c.x = clamp(c.x, lx + 46, rx - 40); ctx.sfx.clink(1.4); }
        } else {
          c.vy += G2 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.a += dt * 5;
          if (c.t >= c.T) {
            const ok = (c.kind === "big" && c.tgt === 0) || (c.kind === "crushed" && c.tgt === 1);
            const sx = c.tgt === 0 ? lx : rx;
            const si = c.tgt === 0 ? surfaceInfo(L, Y, lh, lFrac) : surfaceInfo(R, Y, rh, rFrac);
            ctx.fx.splash(sx, si.y, c.tgt === 0 ? "#c98a4a" : "#e6f2da", 10, 200);
            ctx.sfx.plop();
            if (c.tgt === 0) { lFrac = Math.min(0.92, lFrac + 0.07); lIce++; } else { rFrac = Math.min(0.92, rFrac + 0.05); rIce += 2; }
            cur = null; wait = 0.18;
            if (!ok) { ctx.fail(c.kind === "big" ? "A big rock in a Mojito? Now it's a paperweight." : "Crushed ice in an Old Fashioned. The whiskey is crying."); return; }
            placed++;
            if (placed >= need) ctx.win(t < 7);
          }
        }
        if (cur && cur.s <= 2 && !ctx.done()) { cur = null; ctx.fail("It melted. Physics: 1, you: 0."); }
      },
      render(g, t) {
        scene(g, ctx, t);
        drawGlass(g, L, lx, Y, lh, { reflect: true, liquid: { frac: lFrac, color: "#b4621c", alpha: 0.82, ice: Math.min(1, lIce), iceKind: "big", t } });
        drawGlass(g, R, rx, Y, rh, { reflect: true, liquid: { frac: rFrac, color: "#dcefc8", alpha: 0.45, ice: Math.min(12, rIce), iceKind: "crushed", t, bubbles: true } });
        text(g, "OLD FASHIONED", lx, Y + 26, 9, "rgba(238,243,251,0.75)", "center", 700, 1.5);
        text(g, "← BIG CUBE", lx, Y + 40, 9, "rgba(238,243,251,0.45)", "center", 600, 1);
        text(g, "MOJITO", rx, Y + 26, 9, "rgba(238,243,251,0.75)", "center", 700, 1.5);
        text(g, "CRUSHED →", rx, Y + 40, 9, "rgba(238,243,251,0.45)", "center", 600, 1);
        g.fillStyle = "rgba(200,220,240,0.10)";
        g.beginPath(); g.ellipse(200, Y + 6, 30 + puddle, 4, 0, 0, Math.PI * 2); g.fill();
        const c = cur;
        if (c) {
          if (c.kind === "big") drawIce(g, c.x, c.y, Math.max(2, c.s), c.a);
          else for (let i = 0; i < 8; i++) drawIce(g, c.x + ((i % 4) - 1.5) * c.s * 0.9, c.y - Math.floor(i / 4) * c.s * 0.8, Math.max(1, c.s), c.a + i);
        }
        text(g, `${placed} / ${need}`, ctx.W / 2, 96, 15, "rgba(238,243,251,0.8)", "center", 700, 1);
      },
      down(x, y) { sw.down(x, y); },
      up(x, y) { const s = sw.up(x, y); if (!s) return; send(Math.abs(s.dx) > 24 ? (s.dx < 0 ? 0 : 1) : x < ctx.W / 2 ? 0 : 1); },
      key(k, d) { if (!d) return; if (isK(k, K.left)) send(0); if (isK(k, K.right)) send(1); },
    };
  },
};
