import type { MiniGameDef, Ctx } from "../core/types";
import { GLASSES, type Glass } from "../core/assets";
import { COCKTAILS, INGREDIENTS, type Cocktail } from "../data/catalog";
import { drawBottle, drawGlass, text } from "../core/render";
import { drawArtemOrderPanel, drawChoiceCard, drawStageDots } from "../core/host";
import type { ArtemMood } from "../core/retro";
import { hpx, scene } from "./util";
import { drawGarnish } from "./games2";

// 19 ─ RATIO RUSH ────────────────────────────────────────────────────────────
// The recipe is deliberately not printed during play: Artem names the drink and
// the player has to recall the IBA measure for each ingredient.
export const ratioRush: MiniGameDef = {
  id: "ratio-rush",
  title: "RATIO RUSH",
  verb: "MEASURE!",
  hint: "Artem names the cocktail. Choose the correct IBA measure for each ingredient.",
  touch: "tap a jigger", keys: "1 – 3", duration: 18,
  create(ctx) {
    const candidates = COCKTAILS.filter((c) => c.spec.filter((s) => s.ml !== undefined && s.amount !== "optional").length >= 3);
    const ck = ctx.pick(candidates);
    const measured = ck.spec.filter((s) => s.ml !== undefined && s.amount !== "optional").slice(0, 3);
    ctx.learn(ck.id);
    const allMl = [...new Set(COCKTAILS.flatMap((c) => c.spec.map((s) => s.ml).filter((v): v is number => v !== undefined)))];
    const choices = measured.map((s) => amountChoices(ctx, s.ml!, allMl, ctx.d));
    let stage = 0, tm = 0, mood: ArtemMood = "neutral";
    const picked: number[] = [];

    const choose = (i: number) => {
      if (ctx.done() || i < 0 || i >= 3) return;
      const item = measured[stage];
      const correct = item.ml!;
      const chosen = choices[stage][i];
      if (chosen !== correct) {
        mood = "shock";
        ctx.fail(`${INGREDIENTS[item.ing].name} is ${correct} ml in the IBA ${ck.name}, not ${chosen} ml.`);
        return;
      }
      picked.push(correct);
      ctx.sfx.ding();
      ctx.fx.glints(200, 390, 8, 24);
      if (stage === measured.length - 1) {
        mood = "happy";
        ctx.win(tm < 8);
      } else {
        stage++;
        mood = "neutral";
      }
    };

    return {
      note: () => `${ck.name} (IBA): ${ck.spec.map((s) => `${s.amount} ${INGREDIENTS[s.ing].name}`).join(", ")}. ${ck.technique}; ${ck.ice}.`,
      debug: () => {
        const i = Math.min(stage, measured.length - 1);
        return { stage, ingredient: measured[i].ing, choices: choices[i], correct: measured[i].ml };
      },
      update(dt) { tm += dt; },
      timeout() { ctx.fail(`The ticket expired. ${ck.name}: ${ck.spec.map((s) => `${s.amount} ${INGREDIENTS[s.ing].name}`).join(", ")}.`); },
      render(g, t) {
        const i = Math.min(stage, measured.length - 1);
        const item = measured[i];
        const ing = INGREDIENTS[item.ing];
        knowledgeFrame(g, ctx, ck, mood, t, `MEASURE ${i + 1} OF ${measured.length}`, i + 1, measured.length, picked.length);
        text(g, ing.name.toUpperCase(), ctx.W / 2, 306, 18, "#ffffff", "center", 700, 0.5);
        text(g, "HOW MUCH IN THE IBA SPEC?", ctx.W / 2, 326, 12, "#8de6c0", "center", 600, 1);
        choices[i].forEach((amount, n) => {
          drawChoiceCard(g, 16 + n * 128, 350, 112, 106, `${amount} ml`, `KEY ${n + 1}`);
        });
        drawBottle(g, 58, 570, 116, ing.color, ing.name.replace("Fresh ", "").replace("100% ", ""), 0, 0.72);
        text(g, picked.length ? `MEASURED: ${picked.join(" / ")} ml` : "CHOOSE ONE JIGGER", 238, 500, 14, picked.length ? "#6be3a4" : "#a9c2c8", "center", 700, 0.5);
        text(g, "NO RECIPE CARD. TRUST THE CLASSICS.", 238, 526, 11, "rgba(238,243,251,0.55)", "center", 500, 0.5);
      },
      down(x, y) {
        if (y >= 340 && y <= 466) choose(x < 144 ? 0 : x < 272 ? 1 : 2);
      },
      key(k, d) { if (d && /^[1-3]$/.test(k)) choose(Number(k) - 1); },
    };
  },
};

function amountChoices(ctx: Ctx, correct: number, all: number[], difficulty: number) {
  const pool = all.filter((v) => v !== correct);
  const ranked = [...pool].sort((a, b) => Math.abs(a - correct) - Math.abs(b - correct));
  const source = shuffled(ctx, difficulty > 0.65 ? ranked.slice(0, 7) : pool);
  const wrong = source.slice(0, 2);
  for (const value of [10, 15, 20, 30, 45, 50, 60, 100]) {
    if (wrong.length >= 2) break;
    if (value !== correct && !wrong.includes(value)) wrong.push(value);
  }
  return shuffled(ctx, [correct, ...wrong]);
}

// 20 ─ METHOD MAYHEM ─────────────────────────────────────────────────────────
export const methodMayhem: MiniGameDef = {
  id: "method-mayhem",
  title: "METHOD MAYHEM",
  verb: "PREPARE!",
  hint: "Choose the IBA technique, then the correct ice and serving setup.",
  touch: "tap an action", keys: "1 – 5", duration: 16,
  create(ctx) {
    const candidates = COCKTAILS.filter((c) => ["Cubed ice", "Large cube", "Crushed ice", "Served up", "No ice"].includes(c.ice));
    const ck = ctx.pick(candidates);
    ctx.learn(ck.id);
    let stage = 0, tm = 0, mood: ArtemMood = "neutral";

    const chooseMethod = (i: number) => {
      if (ctx.done() || stage !== 0) return;
      if (METHODS[i].id !== ck.technique) {
        mood = "shock";
        ctx.fail(`${ck.name} is ${ck.technique.toLowerCase()}, not ${METHODS[i].label.toLowerCase()}. ${ck.method}`);
        return;
      }
      ctx.sfx.ding();
      ctx.fx.glints(200, 390, 8, 24);
      stage = 1;
      mood = "neutral";
    };
    const chooseIce = (i: number) => {
      if (ctx.done() || stage !== 1) return;
      const correct = iceChoiceFor(ck.ice);
      if (ICE_CHOICES[i].id !== correct) {
        mood = "shock";
        ctx.fail(`${ck.name} needs ${iceSentence(ck.ice)}. ${ck.method}`);
        return;
      }
      mood = "happy";
      ctx.sfx.clink();
      ctx.win(tm < 7);
    };

    return {
      note: () => `${ck.name}: ${ck.technique}. ${ck.method} Ice/service: ${iceSentence(ck.ice)}. Glass: ${ck.glasses[0]}. Garnish: ${ck.garnish}.`,
      debug: () => ({ stage, technique: ck.technique, ice: iceChoiceFor(ck.ice) }),
      update(dt) { tm += dt; },
      timeout() { ctx.fail(`Method ticket expired. ${ck.name}: ${ck.technique}, ${iceSentence(ck.ice)}.`); },
      render(g, t) {
        knowledgeFrame(g, ctx, ck, mood, t, stage === 0 ? "CHOOSE THE TECHNIQUE" : "CHOOSE ICE / SERVICE", stage + 1, 2, stage);
        if (stage === 0) {
          const positions = [[20, 320], [210, 320], [20, 450], [210, 450]];
          METHODS.forEach((method, i) => {
            const [x, y] = positions[i];
            drawChoiceCard(g, x, y, 170, 106, method.label, `KEY ${i + 1} / ${method.detail}`);
          });
          text(g, "CLEAR, AERATED, DIRECT, OR PRESSED?", ctx.W / 2, 596, 13, "#a9c2c8", "center", 600, 1);
        } else {
          const positions = [[16, 320], [144, 320], [272, 320], [80, 450], [208, 450]];
          ICE_CHOICES.forEach((ice, i) => {
            const [x, y] = positions[i];
            drawChoiceCard(g, x, y, 112, 106, ice.label, `KEY ${i + 1}`);
          });
          text(g, "ICE IN THE TIN IS NOT ICE IN THE GLASS", ctx.W / 2, 596, 12, "#a9c2c8", "center", 600, 0.5);
        }
      },
      down(x, y) {
        if (stage === 0) {
          if (y >= 310 && y <= 566) {
            const col = x < 200 ? 0 : 1;
            const row = y < 435 ? 0 : 1;
            chooseMethod(row * 2 + col);
          }
        } else if (y >= 310 && y <= 566) {
          const row = y < 435 ? 0 : 1;
          const index = row === 0 ? (x < 136 ? 0 : x < 264 ? 1 : 2) : x < 200 ? 3 : 4;
          chooseIce(index);
        }
      },
      key(k, d) {
        if (!d) return;
        const i = Number(k) - 1;
        if (i < 0 || i > 4) return;
        if (stage === 0 && i < 4) chooseMethod(i);
        else if (stage === 1) chooseIce(i);
      },
    };
  },
};

const METHODS = [
  { id: "Stirred", label: "STIR", detail: "SPOON / CLEAR" },
  { id: "Shaken", label: "SHAKE", detail: "TIN / AERATE" },
  { id: "Built", label: "BUILD", detail: "GLASS / DIRECT" },
  { id: "Muddled", label: "MUDDLE", detail: "PRESS / MINT" },
] as const;

const ICE_CHOICES = [
  { id: "cubes", label: "CUBES" },
  { id: "large", label: "LARGE" },
  { id: "crushed", label: "CRUSHED" },
  { id: "up", label: "STRAIN UP" },
  { id: "none", label: "NO ICE" },
] as const;

function iceChoiceFor(ice: string) {
  if (ice === "Cubed ice") return "cubes";
  if (ice === "Large cube") return "large";
  if (ice === "Crushed ice") return "crushed";
  if (ice === "No ice") return "none";
  return "up";
}

function iceSentence(ice: string) {
  const id = iceChoiceFor(ice);
  if (id === "cubes") return "cubes in the glass";
  if (id === "large") return "a large cube";
  if (id === "crushed") return "crushed ice";
  if (id === "none") return "no ice";
  return "chill with ice, then strain up";
}

function iceTicketSentence(id: string) {
  if (id === "cubes") return "CUBES IN GLASS";
  if (id === "large") return "LARGE CUBE";
  if (id === "crushed") return "CRUSHED ICE";
  if (id === "none") return "NO ICE";
  return "STRAIN UP";
}

// 21 ─ SERVICE DECISION ──────────────────────────────────────────────────────
export const serviceDecision: MiniGameDef = {
  id: "service-decision",
  title: "SERVICE DECISION",
  verb: "SERVE!",
  hint: "Choose the glass, garnish, and final order ticket for Artem's cocktail.",
  touch: "tap a choice", keys: "1 – 3", duration: 22,
  create(ctx) {
    const candidates = COCKTAILS.filter((c) =>
      c.ice !== "Cubed or up" && c.garnishKind !== "none" && c.id !== "daiquiri" &&
      c.glasses.some((slug) => ctx.glasses.some((g) => g.slug === slug)),
    );
    const ck = ctx.pick(candidates);
    const ok = ctx.glassFor(ck.glasses);
    ctx.learn(ck.id);
    const okKind = glassKind(ok);
    const wrongPool = GLASSES.filter((g) => g.slug !== ok.slug && !ck.glasses.includes(g.slug) && glassKind(g) !== okKind);
    const wrongGlasses = shuffled(ctx, wrongPool).slice(0, 2);
    // Never fill a missing distractor with another glass accepted by the recipe.
    for (const g of shuffled(ctx, GLASSES)) {
      if (wrongGlasses.length >= 2) break;
      if (g.slug !== ok.slug && !ck.glasses.includes(g.slug) && !wrongGlasses.includes(g)) wrongGlasses.push(g);
    }
    const glassOptions = shuffled(ctx, [ok, ...wrongGlasses]);

    const garnishPool: Cocktail["garnishKind"][] = ["olive", "cherry", "orange", "lime", "lemon", "mint", "beans", "none"];
    const wrongGarnishPool = garnishPool.filter((k) => k !== ck.garnishKind);
    const wrongGarnishes: Cocktail["garnishKind"][] = [];
    while (wrongGarnishes.length < 2 && wrongGarnishPool.length) {
      const k = ctx.pick(wrongGarnishPool);
      wrongGarnishes.push(k);
      wrongGarnishPool.splice(wrongGarnishPool.indexOf(k), 1);
    }
    const garnishOptions = shuffled(ctx, [ck.garnishKind, ...wrongGarnishes]);
    const correctGarnish = garnishLabel(ck, ck.garnishKind);
    const wrongGarnish = garnishLabel(ck, wrongGarnishes[0]);
    const correctIce = iceChoiceFor(ck.ice);
    const wrongIce = ICE_CHOICES.find((ice) => ice.id !== correctIce)!;
    type Ticket = { technique: string; ice: string; glass: string; garnish: string; correct: boolean };
    const correctTicket: Ticket = {
      technique: ck.technique,
      ice: iceTicketSentence(correctIce),
      glass: shortGlass(ok),
      garnish: correctGarnish,
      correct: true,
    };
    const tickets: Ticket[] = shuffled(ctx, [
      correctTicket,
      { ...correctTicket, ice: iceTicketSentence(wrongIce.id), correct: false },
      { ...correctTicket, glass: shortGlass(wrongGlasses[0]), garnish: wrongGarnish, correct: false },
    ]);

    let stage = 0, tm = 0, mood: ArtemMood = "neutral";
    const chooseGlass = (i: number) => {
      if (ctx.done() || stage !== 0) return;
      if (glassOptions[i].slug !== ok.slug) {
        mood = "shock";
        ctx.fail(`${ck.name} belongs in the ${ok.name}, not the ${glassOptions[i].name}. ${ck.ice}.`);
        return;
      }
      ctx.sfx.clink();
      stage = 1;
      mood = "neutral";
    };
    const chooseGarnish = (i: number) => {
      if (ctx.done() || stage !== 1) return;
      if (garnishOptions[i] !== ck.garnishKind) {
        mood = "shock";
        ctx.fail(`${ck.name} finishes with ${ck.garnish}, not ${garnishLabel(ck, garnishOptions[i])}.`);
        return;
      }
      ctx.sfx.pop();
      stage = 2;
      mood = "neutral";
    };
    const chooseTicket = (i: number) => {
      if (ctx.done() || stage !== 2) return;
      if (!tickets[i].correct) {
        mood = "shock";
        ctx.fail(`That ticket changes the serve. Fire: ${ck.technique}, ${iceSentence(ck.ice)}, ${ok.name}, ${ck.garnish}.`);
        return;
      }
      mood = "happy";
      ctx.sfx.ding();
      ctx.win(tm < 10);
    };

    return {
      note: () => `${ck.name}: ${ck.technique}; ${iceSentence(ck.ice)}; ${ok.name}; ${ck.garnish}. ${ck.method}`,
      debug: () => ({
        stage,
        glass: ok.slug,
        garnish: ck.garnishKind,
        glassOptions: glassOptions.map((g) => g.slug),
        garnishOptions: [...garnishOptions],
        tickets: tickets.map((t) => ({ ...t })),
      }),
      update(dt) { tm += dt; },
      timeout() { ctx.fail(`Service ticket expired. ${ck.name}: ${ok.name}, ${ck.garnish}.`); },
      render(g, t) {
        const detail = stage === 0 ? "CHOOSE GLASSWARE" : stage === 1 ? `GLASS SET / ${shortGlass(ok)}` : "GLASS + GARNISH SET";
        knowledgeFrame(g, ctx, ck, mood, t, detail, stage + 1, 3, stage);
        if (stage === 0) {
          const xs = [72, 200, 328];
          glassOptions.forEach((gl, i) => {
            drawChoiceCard(g, xs[i] - 55, 306, 110, 54, String(i + 1), "GLASS");
            drawGlass(g, gl, xs[i], 548, Math.min(184, hpx(gl, 0.98)), { reflect: true });
            text(g, gl.name, xs[i], 578, 10, "#d7e2ef", "center", 600, 0.2);
          });
          text(g, "STEMWARE OR ROCKS? MATCH THE IBA SERVE.", ctx.W / 2, 616, 12, "#a9c2c8", "center", 600, 0.5);
        } else if (stage === 1) {
          garnishOptions.forEach((kind, i) => {
            const y = 306 + i * 108;
            drawChoiceCard(g, 20, y, 360, 88, garnishLabel(ck, kind), `KEY ${i + 1}`);
            if (kind !== "none") drawGarnish(g, kind, 350, y + 43, 0);
          });
          text(g, "THE GARNISH IS PART OF THE RECIPE.", ctx.W / 2, 638, 12, "#a9c2c8", "center", 600, 0.5);
        } else {
          tickets.forEach((ticket, i) => {
            const y = 294 + i * 112;
            drawChoiceCard(g, 20, y, 360, 94, `${ticket.technique.toUpperCase()} / ${ticket.ice}`, `${ticket.glass} / ${ticket.garnish}`);
          });
          text(g, "ONE TICKET. EVERY DETAIL MUST MATCH.", ctx.W / 2, 638, 12, "#a9c2c8", "center", 600, 0.5);
        }
      },
      down(x, y) {
        if (stage === 0 && y >= 296 && y <= 610) chooseGlass(x < 136 ? 0 : x < 264 ? 1 : 2);
        else if (stage === 1 && y >= 296 && y <= 620) chooseGarnish(y < 414 ? 0 : y < 522 ? 1 : 2);
        else if (stage === 2 && y >= 284 && y <= 620) chooseTicket(y < 406 ? 0 : y < 518 ? 1 : 2);
      },
      key(k, d) {
        if (!d || !/^[1-3]$/.test(k)) return;
        const i = Number(k) - 1;
        if (stage === 0) chooseGlass(i);
        else if (stage === 1) chooseGarnish(i);
        else chooseTicket(i);
      },
    };
  },
};

type GarnishKind = Cocktail["garnishKind"];

function glassKind(g: Glass) {
  if (g.stemmed) return g.slug.includes("highball") ? "tall" : "stem";
  return g.aspect < 0.65 ? "tall" : "rocks";
}

function shortGlass(g: Glass) {
  return g.name.replace(" Glass", "").replace(" glasses", "").trim();
}

function garnishLabel(ck: Cocktail, kind: GarnishKind) {
  // The correct answer always comes from the catalog, including compound
  // garnishes such as Negroni's orange slice and Mojito's mint and lime.
  if (kind === ck.garnishKind) return ck.garnish.toUpperCase();
  if (kind === "none") return "NO GARNISH";
  if (kind === "beans") return "3 COFFEE BEANS";
  if (kind === "mint") return "MINT SPRIG";
  if (kind === "olive") return "OLIVE";
  if (kind === "cherry") return "CHERRY";
  return `${kind.toUpperCase()} WHEEL`;
}

function shuffled<T>(ctx: Ctx, values: T[]) {
  const out = [...values];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(ctx.rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function knowledgeFrame(
  g: CanvasRenderingContext2D,
  ctx: Ctx,
  ck: Cocktail,
  mood: ArtemMood,
  t: number,
  detail: string,
  step: number,
  total: number,
  done: number,
) {
  scene(g, ctx, t);
  drawArtemOrderPanel(g, ck.name.toUpperCase(), mood, t, detail);
  text(g, `STEP ${step}/${total} · ${detail}`, ctx.W / 2, 274, 12, "#a9c2c8", "center", 700, 0.5);
  drawStageDots(g, 154, 654, total, step - 1, done);
}

