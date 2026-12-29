import type { MiniGameDef } from "../core/types";
import type { Glass } from "../core/assets";
import { GRAVITY, Slosh, Spring, body, clamp, integrate, shatter } from "../core/physics";
import { drawCitrus, drawGlass, drawHand, drawPick, drawTray, drawWheel, metalGrad, surfaceInfo, text, CITRUS, type CitrusKind, drawBackdrop } from "../core/render";
import { drawArtemBar, drawGuestSilhouette } from "../core/host";
import type { Cocktail } from "../data/catalog";
import { K, hpx, isK, scene } from "./util";

const TAU = Math.PI * 2;

// 11 ─ THE OLIVE ──────────────────────────────────────────────────────────────
export const theOlive: MiniGameDef = {
  id: "the-olive", title: "THE OLIVE", verb: "SPEAR IT!", hint: "Spear the bouncing olive with the cocktail pick.",
  touch: "tap where to stab", keys: "← → move · space stab", duration: 9,
  create(ctx) {
    const mg = ctx.glassFor(["flowers-cocktail-glass", "shorties-mini-martini", "retro-asia-cocktail-glass"]);
    ctx.learn("dry-martini");
    const floor = ctx.floorY, wallR = 268, mh = Math.min(200, hpx(mg, 1.05));
    const need = ctx.d > 0.7 ? 2 : 1;
    const mkOlive = () => body({ x: 60 + ctx.rng() * 150, y: 260, vx: (170 + 70 * ctx.d) * (ctx.rng() < 0.5 ? -1 : 1), vy: 0, r: 9, e: 0.8, mu: 0.2 });
    let ol = mkOlive(), got = 0, stabs = 0, pickY = 0, pv = 0, stuck = 0, carried = false, carryT = 0, inGlass = 0;
    const px = new Spring(140, 160, 18);
    let tx = 140;
    const keys = { l: false, r: false };
    const stab = () => { if (pv === 0 && stuck <= 0 && !carried && !ctx.done()) { pv = 1; stabs++; ctx.sfx.whoosh(); } };
    return {
      note: () => "Dry Martini (IBA): 60 ml gin, 10 ml dry vermouth, stirred, served up — lemon peel oils or a green olive.",
      debug: () => ({ ol, carried, pv }),
      update(dt) {
        if (keys.l) tx -= 380 * dt;
        if (keys.r) tx += 380 * dt;
        tx = clamp(tx, 24, 380);
        if (!carried) px.step(tx, dt);
        if (!carried) {
          integrate(ol, dt, GRAVITY * 0.7, 0);
          if (ol.y + ol.r > floor) { ol.y = floor - ol.r; ol.vy = -Math.sqrt(2 * GRAVITY * 0.7 * ctx.range(200, 330)); ctx.sfx.tick(); }
          if (ol.x < 20 + ol.r) { ol.x = 20 + ol.r; ol.vx = Math.abs(ol.vx); }
          if (ol.x > wallR - ol.r) { ol.x = wallR - ol.r; ol.vx = -Math.abs(ol.vx); ctx.sfx.clink(1.6); }
          ol.a += ol.vx * dt * 0.05;
        }
        const reach = floor - 160; // tip stops on the bar top
        if (pv !== 0) {
          const prevTip = 160 + pickY;
          pickY += pv * 2300 * dt;
          const tipY = 160 + pickY;
          // swept hit test along the stroke so a fast pick can't tunnel through the olive
          if (pv > 0 && Math.abs(ol.x - px.x) < ol.r + 5 && ol.y > prevTip - ol.r - 8 && ol.y < tipY + ol.r + 8 && !carried) {
            carried = true; carryT = 0; pv = -1; ctx.sfx.pop(); ctx.fx.glints(ol.x, ol.y, 6, 10);
          }
          if (pickY >= reach) { pickY = reach; pv = 0; stuck = 0.35; ctx.sfx.chop(); }
          if (pickY <= 0 && pv < 0) { pickY = 0; pv = 0; }
        }
        if (stuck > 0) { stuck -= dt; if (stuck <= 0) pv = -1; }
        if (carried) {
          carryT += dt;
          px.step(320, dt);
          ol.x = px.x; ol.y = 160 + pickY + 50;
          if (carryT > 0.7) {
            carried = false; got++; inGlass++;
            const s = surfaceInfo(mg, floor, mh, 0.75);
            ctx.fx.splash(320, s.y, "#e4ecdf", 10, 160); ctx.sfx.plop();
            if (got >= need) ctx.win(stabs === need);
            else { ol = mkOlive(); }
          }
        }
      },
      render(g, t) {
        scene(g, ctx, t);
        drawGlass(g, mg, 320, floor, mh, { reflect: true, liquid: { frac: 0.75, color: "#e4ecdf", alpha: 0.4, t } });
        const s = surfaceInfo(mg, floor, mh, 0.75);
        for (let i = 0; i < inGlass; i++) { g.fillStyle = "#6f8a2a"; g.beginPath(); g.ellipse(312 + i * 14, s.y + 8, 7, 9, 0, 0, TAU); g.fill(); }
        if (!(got >= need && !carried)) {
          g.fillStyle = "#6f8a2a"; g.beginPath(); g.ellipse(ol.x, ol.y, ol.r * 0.9, ol.r * 1.1, ol.a, 0, TAU); g.fill();
          g.fillStyle = "#c0392b"; g.beginPath(); g.arc(ol.x + Math.cos(ol.a) * 3, ol.y - 5, 3, 0, TAU); g.fill();
          g.fillStyle = "rgba(255,255,255,0.4)"; g.beginPath(); g.ellipse(ol.x - 3, ol.y - 1, 1.6, 3.5, 0, 0, TAU); g.fill();
        }
        drawPick(g, px.x, 160 + pickY, 70);
        drawHand(g, px.x + 4, 80 + pickY, 40, false, 0);
        text(g, `${got} / ${need}`, ctx.W / 2, 96, 15, "rgba(238,243,251,0.8)", "center", 700, 1);
      },
      down(x) { tx = x; px.x = x; px.v = 0; stab(); },
      key(k, d) { if (isK(k, K.left)) keys.l = d; if (isK(k, K.right)) keys.r = d; if (d && (isK(k, K.act) || isK(k, K.down))) stab(); },
    };
  },
};

// 12 ─ LEMON SURGERY ──────────────────────────────────────────────────────────
export const lemonSurgery: MiniGameDef = {
  id: "lemon-surgery", title: "LEMON SURGERY", verb: "SLICE!", hint: "Cut even 6 mm wheels. First cut trims the heel.",
  touch: "tap to cut", keys: "space", duration: 10,
  create(ctx) {
    const kind = ctx.pick(["lemon", "lime", "orange"] as CitrusKind[]);
    const R = 30 * CITRUS[kind].r, len = R * 3.4, knifeX = 170, boardY = 470;
    const v = 52 + 26 * ctx.d, T = 12, tol = 4.2 - 1.2 * ctx.d; // 2 px = 1 mm → 6 mm wheels
    let fx = knifeX - 14, lastCut: number | null = null, good = 0, bad = 0, chop = 0;
    const slices: { th: number; ok: boolean; x: number; a: number; va: number }[] = [];
    const need = 4;
    const cut = () => {
      if (chop > 0 || ctx.done()) return;
      chop = 0.1; ctx.sfx.chop();
      const pos = knifeX - fx; // cut position along the fruit
      if (pos <= 2 || pos >= len - 2) return;
      if (lastCut === null) { lastCut = pos; return; }
      const th = pos - lastCut;
      lastCut = pos;
      const ok = Math.abs(th - T) <= tol;
      slices.push({ th, ok, x: knifeX - 8, a: 0, va: 0 });
      if (ok) good++; else { bad++; ctx.sfx.thud(); }
      if (good >= need) ctx.win(bad === 0);
      else if (bad >= 2) ctx.fail(th > T ? "That's not a wheel, that's a wedge with ambition." : "Paper-thin. You could read through it.");
    };
    return {
      note: () => "Wheels: trim both heels, then cut across the equator about 5–6 mm thick. Consistent garnish = consistent drinks.",
      update(dt) {
        if (!ctx.done()) fx -= v * dt;
        if (chop > 0) chop -= dt;
        slices.forEach((s) => { s.va += 18 * dt; s.a = Math.min(Math.PI / 2, s.a + s.va * dt); if (s.a >= Math.PI / 2) s.x -= v * dt; });
        if (!ctx.done() && fx + len < knifeX - 4) ctx.fail("Out of fruit. The garnish tray is empty.");
      },
      render(g, t) {
        scene(g, ctx, t);
        g.fillStyle = "#3a2a1c"; g.fillRect(30, boardY, 340, 16);
        g.strokeStyle = "#102633"; g.lineWidth = 1.5; g.strokeRect(30, boardY, 340, 16);
        g.fillStyle = "#5a4330"; g.fillRect(30, boardY, 340, 3);
        const cutFrom = lastCut === null ? 0 : lastCut;
        const c = CITRUS[kind];
        g.save();
        g.beginPath(); g.rect(fx + cutFrom, boardY - R * 2 - 4, len - cutFrom + 10, R * 2 + 6); g.clip();
        g.fillStyle = c.peel;
        g.beginPath(); g.ellipse(fx + len / 2, boardY - R, len / 2, R, 0, 0, TAU); g.fill();
        g.strokeStyle = "#102633"; g.lineWidth = 1.5; g.stroke();
        g.fillStyle = c.dark;
        g.beginPath(); g.ellipse(fx + len * 0.72, boardY - R + R * 0.25, len * 0.2, R * 0.55, -0.2, 0, TAU); g.fill();
        g.restore();
        if (lastCut !== null) { g.fillStyle = c.pulp; g.beginPath(); g.ellipse(fx + cutFrom, boardY - R, 4, R * 0.92, 0, 0, TAU); g.fill(); }
        drawHand(g, fx + len + 16, boardY - R, 46, true, Math.PI / 2);
        slices.forEach((s) => {
          g.save(); g.translate(s.x, boardY); g.rotate(-s.a);
          g.fillStyle = c.peel; g.fillRect(-s.th / 2, -R * 2, s.th, R * 2);
          g.fillStyle = c.pulp; g.fillRect(-s.th / 2 + 1, -R * 2 + 3, Math.max(1, s.th - 2), R * 2 - 6);
          g.restore();
        });
        const ky = chop > 0 ? boardY - 150 + (1 - Math.abs(chop - 0.05) / 0.05) * 140 : boardY - 160;
        g.fillStyle = metalGrad(g, knifeX - 3, knifeX + 3);
        g.fillRect(knifeX - 2.5, ky, 5, 130);
        g.strokeStyle = "#102633"; g.lineWidth = 1; g.strokeRect(knifeX - 2.5, ky, 5, 130);
        g.fillStyle = "#121314"; g.fillRect(knifeX - 6, ky - 60, 12, 62);
        g.strokeRect(knifeX - 6, ky - 60, 12, 62);
        g.strokeStyle = "rgba(238,243,251,0.18)"; g.setLineDash([2, 4]);
        g.beginPath(); g.moveTo(knifeX, boardY - 2 * R - 20); g.lineTo(knifeX, boardY + 20); g.stroke(); g.setLineDash([]);
        slices.slice(-6).forEach((s, i) => {
          const x = 60 + i * 56;
          drawWheel(g, kind, x, 620, 20);
          text(g, `${(s.th / 2).toFixed(1)} mm`, x, 652, 10, s.ok ? "#6be3a4" : "#ff7a70", "center", 700);
        });
        text(g, `TARGET 6 MM · ${good} / ${need}`, ctx.W / 2, 96, 13, "rgba(238,243,251,0.8)", "center", 700, 1.5);
      },
      down() { cut(); },
      key(k, d) { if (d && (isK(k, K.act) || isK(k, K.down))) cut(); },
    };
  },
};

// 13 ─ LAST CALL ──────────────────────────────────────────────────────────────
export const lastCall: MiniGameDef = {
  id: "last-call", title: "LAST CALL", verb: "DELIVER!", hint: "Dodge the guests. Smooth moves — sudden stops spill drinks.",
  touch: "drag the tray", keys: "← →", duration: 10, survive: true,
  create(ctx) {
    const picks: { ck: Cocktail; gl: Glass; slosh: Slosh; vol: number; h: number }[] = [];
    for (let i = 0; i < 3; i++) {
      const ck = ctx.cocktail();
      const gl = ctx.glassFor(ck.glasses);
      ctx.learn(ck.id);
      picks.push({ ck, gl, slosh: new Slosh(8.5, 5), vol: 0.8, h: Math.min(110, hpx(gl, 0.62)) });
    }
    const trayY = 600;
    const tray = new Spring(200, 25, 10); // critically damped arm: smooth but not instant
    let target = 200, prevV = 0, scroll = 0;
    const keys = { l: false, r: false };
    const guests: { x: number; y: number; c: string; hit: boolean; wob: number }[] = [];
    let nextG = 0.4;
    const colors = ["#7d848c", "#5f666e", "#9aa1a9", "#6f6a63"];
    return {
      note: () => "Carry trays at waist height, centre the heaviest glass, and accelerate gently: liquids tilt against acceleration (θ = atan a/g).",
      update(dt) {
        if (keys.l) target -= 330 * dt;
        if (keys.r) target += 330 * dt;
        target = clamp(target, 70, 330);
        const v0 = tray.v;
        tray.step(target, dt);
        const ax = (tray.v - v0) / dt;
        prevV = tray.v;
        scroll += dt * (220 + 60 * ctx.d);
        if (!ctx.done()) {
          nextG -= dt;
          if (nextG <= 0) { guests.push({ x: ctx.range(60, 340), y: 120, c: ctx.pick(colors), hit: false, wob: 0 }); nextG = ctx.range(0.6, 1.0) - ctx.d * 0.15; }
        }
        guests.forEach((gu) => {
          gu.y += dt * (170 + 70 * ctx.d) * (0.6 + gu.y / 600);
          if (!gu.hit && gu.y > trayY - 60 && gu.y < trayY + 10 && Math.abs(gu.x - tray.x) < 92) {
            gu.hit = true; gu.wob = 1; ctx.sfx.thud(); ctx.shake(6);
            picks.forEach((p) => { p.slosh.vel += (gu.x < tray.x ? 1 : -1) * 4; p.vol -= 0.1; });
          }
        });
        picks.forEach((p, i) => {
          const a = p.slosh.step(ax * 0.15, dt); // the hand absorbs most of the arm's acceleration
          const s = surfaceInfo(p.gl, trayY, p.h, p.vol);
          const margin = (s.y - s.rimY) / Math.max(4, s.half);
          if (Math.abs(Math.tan(a)) > margin && p.vol > 0) {
            const ex = Math.abs(Math.tan(a)) - margin;
            p.vol -= ex * dt * 0.9;
            const side = a > 0 ? -1 : 1;
            if (Math.random() < 0.6) ctx.fx.add({ kind: "drop", x: tray.x + (i - 1) * 62 + side * s.rimHalf, y: s.rimY, vx: side * 60 + tray.v * 0.5, vy: -30, life: 0.7, size: 2, color: p.ck.color });
          }
          if (!ctx.done() && p.vol < 0.5) ctx.fail(`The ${p.ck.name} is now mostly on the floor.`);
        });
      },
      render(g, t) {
        drawBackdrop(g, ctx.W, ctx.H, t);
        g.strokeStyle = "rgba(238,243,251,0.07)";
        for (let i = 0; i < 12; i++) { const y = ((i * 60 + scroll) % 720); g.beginPath(); g.moveTo(0, y); g.lineTo(ctx.W, y); g.stroke(); }
        guests.forEach((gu) => drawGuestSilhouette(g, gu.x, gu.y, 50 + gu.y * 0.09, gu.c, t + gu.x));
        const tx = tray.x, tilt = clamp(-prevV * 0.0004, -0.08, 0.08);
        g.save(); g.translate(tx, trayY); g.rotate(tilt); g.translate(-tx, -trayY);
        picks.forEach((p, i) => drawGlass(g, p.gl, tx + (i - 1) * 62, trayY, p.h, { liquid: { frac: p.vol, color: p.ck.color, alpha: p.ck.alpha, tilt: p.slosh.angle, foam: p.ck.foam ? 0.03 : 0, foamColor: p.ck.foam, t } }));
        drawTray(g, tx, trayY + 4, 210);
        g.restore();
        drawHand(g, tx, trayY + 34, 52, true, Math.PI);
        picks.forEach((p, i) => text(g, `${p.ck.name} ${Math.round(p.vol * 100)}%`, 70 + i * 130, 96, 10, p.vol < 0.62 ? "#ff7a70" : "rgba(238,243,251,0.75)", "center", 700, 0.5));
      },
      down(x) { target = x; },
      move(x) { target = x; },
      key(k, d) { if (isK(k, K.left)) keys.l = d; if (isK(k, K.right)) keys.r = d; },
    };
  },
};

// 14 ─ THE SPIN ───────────────────────────────────────────────────────────────
export const theSpin: MiniGameDef = {
  id: "the-spin", title: "THE SPIN", verb: "STOP IT!", hint: "Brake the spinning glass so its rim faces the guest. It won't stop instantly.",
  touch: "tap to brake", keys: "space", duration: 8,
  create(ctx) {
    const st = ctx.glasses.filter((g) => g.stemmed);
    const gl = st.length ? ctx.pick(st) : ctx.pick(ctx.glasses);
    const h = Math.min(250, hpx(gl, 1.25));
    const cx = 200, cy = 420;
    let a = ctx.rng() * TAU, w = (5.2 + 3 * ctx.d) * (ctx.rng() < 0.5 ? -1 : 1), braking = false, stopped = false;
    const fr = 0.3, brake = 6.5 - 1.6 * ctx.d; // rad/s² — kinetic friction torque / moment of inertia
    const tolA = 0.36 - 0.1 * ctx.d;
    const wrap = (x: number) => { let r = ((x % TAU) + TAU) % TAU; if (r > Math.PI) r -= TAU; return r; };
    return {
      note: () => `A spinning glass keeps turning after you brake: it travels ω²/2α more. Here: the ${gl.name} — handle stemware by the stem, never the bowl.`,
      update(dt) {
        if (stopped) return;
        const dec = braking ? brake : fr;
        const nw = Math.abs(w) - dec * dt;
        if (nw <= 0) {
          w = 0; stopped = true;
          if (!ctx.done()) {
            const e = Math.abs(wrap(a));
            ctx.sfx.clink(0.7);
            if (e < tolA) ctx.win(e < 0.12); else ctx.fail(e > 2.4 ? "Rim to the wall. The guest is drinking from the foot." : "Close… but the guest got the side-eye view.");
          }
        } else w = Math.sign(w) * nw;
        a += w * dt;
        if (!braking && Math.random() < Math.abs(w) * dt * 0.6) ctx.sfx.tick();
      },
      timeout() { if (!stopped) ctx.fail("Still spinning. The guest got dizzy and left."); },
      render(g, t) {
        drawBackdrop(g, ctx.W, ctx.H, t);
        g.fillStyle = "#102633"; g.beginPath(); g.ellipse(cx, cy, 175, 175, 0, 0, TAU); g.fill();
        g.strokeStyle = "#294b5c"; g.lineWidth = 3; g.stroke();
        g.strokeStyle = "rgba(120,166,178,0.35)"; g.lineWidth = 1;
        for (let i = 1; i < 6; i++) { g.beginPath(); g.arc(cx, cy, i * 32, 0, TAU); g.stroke(); }
        g.strokeStyle = "#78a6b2";
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * TAU;
          g.beginPath(); g.moveTo(cx + Math.cos(a) * 158, cy + Math.sin(a) * 158); g.lineTo(cx + Math.cos(a) * 170, cy + Math.sin(a) * 170); g.stroke();
        }
        g.fillStyle = "rgba(107,227,164,0.18)";
        g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, 178, -Math.PI / 2 - tolA, -Math.PI / 2 + tolA); g.closePath(); g.fill();
        drawArtemBar(g, cx + 146, 290, 64, stopped ? (Math.abs(wrap(a)) < tolA ? "happy" : "shock") : "neutral", t, "ARTEM // SERVE");
        g.save();
        g.translate(cx, cy); g.rotate(a);
        drawGlass(g, gl, 0, h * (1 - gl.comY), h);
        g.restore();
        if (braking && !stopped) text(g, "BRAKING…", cx, 650, 13, "#ff7a70", "center", 700, 2);
        text(g, gl.name.toUpperCase(), ctx.W / 2, 96, 11, "rgba(238,243,251,0.7)", "center", 700, 2);
      },
      down() { if (!braking && !ctx.done()) { braking = true; ctx.sfx.tap(); } },
      key(k, d) { if (d && isK(k, K.act) && !braking && !ctx.done()) { braking = true; ctx.sfx.tap(); } },
    };
  },
};

export const _keep = [drawCitrus, shatter];
