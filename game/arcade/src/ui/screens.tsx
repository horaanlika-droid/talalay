import { useEffect, useRef, useState, type ReactNode } from "react";
import { GLASSES, glassBySlug, type Glass } from "../game/core/assets";
import { drawGlass } from "../game/core/render";
import { drawBrandedBottle } from "../game/core/bottles";
import { COCKTAILS, COLLECTIONS, INGREDIENTS } from "../game/data/catalog";
import { ACHIEVEMENTS, fetchGlobal, globalEnabled, todayKey, type Save, type ScoreEntry } from "../game/progress";
import { ALL_GAMES } from "../game/minigames";

export const SITE = "https://horaanlika-droid.github.io/talalay/";

export function Kicker({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <p className={`text-[10px] font-semibold uppercase tracking-[0.22em] text-[#eef3fb]/45 ${className}`}>{children}</p>;
}

export function Shell({ title, kicker, onBack, children }: { title: string; kicker: string; onBack: () => void; children: ReactNode }) {
  return (
    <div className="min-h-[100dvh] bg-black text-[#eef3fb]">
      <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-white/10 bg-black/85 px-4 py-3 backdrop-blur pt-[max(12px,env(safe-area-inset-top))]">
        <button onClick={onBack} className="grid h-10 w-10 place-items-center rounded-full border border-white/15 text-lg active:scale-95" aria-label="Back">←</button>
        <div>
          <Kicker>{kicker}</Kicker>
          <h1 className="text-xl font-bold tracking-[-0.03em]">{title}</h1>
        </div>
      </header>
      <main className="mx-auto max-w-xl px-4 pb-16 pt-4">{children}</main>
    </div>
  );
}

const cocktailFor = (g: Glass) => COCKTAILS.find((c) => c.glasses[0] === g.slug) || COCKTAILS.find((c) => c.glasses.includes(g.slug));

/** Small canvas sprite keeps catalogue artwork consistent with the game world. */
export function GlassSprite({ glass, width = 140, height = 160, liquid = false, className = "" }: { glass: Glass; width?: number; height?: number; liquid?: boolean; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    // Render at half resolution and let CSS nearest-neighbour upscaling make
    // the catalogue sprite match the arcade's hard pixel edges.
    const dpr = 0.5;
    c.width = Math.max(1, Math.round(width * dpr));
    c.height = Math.max(1, Math.round(height * dpr));
    const g = c.getContext("2d")!;
    g.imageSmoothingEnabled = false;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, width, height);
    const h = Math.min(height - 12, (width - 12) / glass.aspect);
    const ck = cocktailFor(glass);
    drawGlass(g, glass, width / 2, height - 6, h, {
      liquid: liquid && ck ? { frac: 0.72, color: ck.color, alpha: ck.alpha, foam: ck.foam ? 0.03 : 0, foamColor: ck.foam, t: 0 } : undefined,
    });
  }, [glass, width, height, liquid]);
  return <canvas ref={ref} className={className} style={{ width, height }} aria-label={glass.name} />;
}

/** Floating product showcase — the same procedural sprite used in gameplay. */
export function Showcase({ glasses }: { glasses: Glass[] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [idx, setIdx] = useState(0);
  const list = glasses.length ? glasses : GLASSES;
  const gl = list[idx % list.length];
  useEffect(() => {
    const id = setInterval(() => setIdx((i) => i + 1), 3400);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    const c = ref.current!;
    const g = c.getContext("2d")!;
    g.imageSmoothingEnabled = false;
    const dpr = 0.5;
    const W = 260, H = 250;
    c.width = W * dpr; c.height = H * dpr;
    const ck = cocktailFor(gl);
    let raf = 0;
    const t0 = performance.now();
    const loop = (now: number) => {
      const t = (now - t0) / 1000;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, W, H);
      g.fillStyle = "#07131d"; g.fillRect(0, 0, W, H);
      g.fillStyle = "#111c2e"; g.fillRect(10, 10, W - 20, H - 20);
      g.fillStyle = "#52647c"; g.fillRect(10, 10, W - 20, 2); g.fillRect(10, H - 12, W - 20, 2);
      const h = Math.min(190, 70 + gl.heightMm * 0.62);
      const fl = Math.round(Math.sin(t * 1.6) * 5) - 8;
      const base = 214;
      const shadow = Math.max(12, 46 - fl);
      g.fillStyle = "rgba(238,243,251,0.06)";
      g.fillRect(W / 2 - shadow, base + 4, shadow * 2, 5);
      g.globalAlpha = Math.min(1, t * 2.5);
      drawGlass(g, gl, W / 2, base + fl, h, { liquid: ck ? { frac: 0.72, color: ck.color, alpha: ck.alpha, foam: ck.foam ? 0.03 : 0, foamColor: ck.foam, t, ice: ck.ice.includes("cube") || ck.ice.includes("Cubed") ? 2 : 0, iceKind: ck.ice.includes("Large") ? "big" : "cube" } : undefined });
      g.globalAlpha = 1;
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [gl]);
  const ck = cocktailFor(gl);
  return (
    <div className="flex flex-col items-center">
      <canvas ref={ref} style={{ width: 260, height: 250 }} aria-label={gl.name} />
      <p className="text-[15px] font-semibold tracking-[-0.01em]">{gl.name}</p>
      <p className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.14em] text-white/45">
        {gl.collectionName}{gl.volume ? ` · ${gl.volume}` : ""} · {gl.code}{ck ? ` · ${ck.name}` : ""}
      </p>
    </div>
  );
}

/** Two large, readable hero bottles for the menu's back-bar shelf. */
export function BottleShelf() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const g = c.getContext("2d")!;
    g.imageSmoothingEnabled = false;
    g.fillStyle = "#07131d"; g.fillRect(0, 0, 300, 170);
    g.fillStyle = "#111c2e"; g.fillRect(4, 4, 292, 162);
    g.fillStyle = "#52647c"; g.fillRect(4, 4, 292, 2); g.fillRect(4, 154, 292, 2);
    drawBrandedBottle(g, 75, 153, 145, "#c3102b", "Campari", 0, 0.82, undefined, "campari");
    drawBrandedBottle(g, 225, 153, 145, "#f6a623", "Cointreau", 0, 0.82, undefined, "cointreau");
  }, []);
  return <canvas ref={ref} width={300} height={170} className="mx-auto block w-full max-w-[300px]" aria-label="Campari and Cointreau back-bar bottles" />;
}

function Spec({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-2 border-t border-white/10 py-1 text-[11px]">
      <span className="text-white/45">{k}</span>
      <span className="font-mono text-white/85">{v}</span>
    </div>
  );
}

export function Cabinet({ save, onBack }: { save: Save; onBack: () => void }) {
  return (
    <Shell title="The Cabinet" kicker="Glassware collections" onBack={onBack}>
      <p className="mb-5 text-sm text-white/60">Every glass in the arcade is a real piece from the Cocktail Embassy catalogue — hand-blown, lead-free crystal. Earn career points to unlock collections; unlocked glassware appears in your shifts.</p>
      {COLLECTIONS.map((c) => {
        const open = save.career >= c.unlockAt;
        const items = GLASSES.filter((g) => g.collection === c.slug);
        return (
          <section key={c.slug} className="mb-8">
            <div className="mb-3 flex items-end justify-between border-b border-white/10 pb-2">
              <div>
                <h2 className="text-lg font-bold tracking-[-0.03em]">{c.name}</h2>
                <p className="text-xs text-white/50">{c.blurb}</p>
              </div>
              <span className={`rounded-full px-2.5 py-1 font-mono text-[10px] ${open ? "bg-[#6be3a4]/15 text-[#6be3a4]" : "bg-white/5 text-white/50"}`}>
                {open ? "UNLOCKED" : `${c.unlockAt.toLocaleString("en-US")} PTS`}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {items.map((g) => (
                <article key={g.slug} className="rounded-2xl border border-white/10 bg-[#050505] p-3">
                  <div className="relative grid h-44 place-items-center overflow-hidden rounded-xl bg-black">
                    <GlassSprite glass={g} width={150} height={160} className={open ? "" : "opacity-25 grayscale"} />
                    {!open && <span className="absolute font-mono text-[10px] tracking-[0.2em] text-white/60">LOCKED</span>}
                  </div>
                  <h3 className="mt-2 text-[13px] font-semibold leading-tight">{g.name}</h3>
                  <p className="mb-1 mt-0.5 text-[10.5px] leading-snug text-white/50">{g.description}</p>
                  {g.volume && <Spec k="Capacity" v={g.volume} />}
                  {g.specHeight && <Spec k="Height" v={g.specHeight} />}
                  {g.specDiameter && <Spec k="Diameter" v={g.specDiameter} />}
                  <Spec k="Code" v={g.code} />
                  <Spec k="Trade" v={`AED ${g.price}`} />
                </article>
              ))}
            </div>
          </section>
        );
      })}
      <a href={SITE} target="_blank" rel="noreferrer" className="mt-4 block rounded-full border border-white/20 py-3 text-center text-sm font-semibold">Open the trade catalogue ↗</a>
    </Shell>
  );
}

export function Academy({ save, onBack, onLearn }: { save: Save; onBack: () => void; onLearn: (id: string) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <Shell title="Academy" kicker={`Classic cocktails · ${save.learned.length}/${COCKTAILS.length} learned`} onBack={onBack}>
      <p className="mb-5 text-sm text-white/60">Official IBA specifications, served in the Cocktail Embassy glass that suits each drink. Cocktails you meet during shifts are marked as learned.</p>
      <div className="space-y-3">
        {COCKTAILS.map((c) => {
          const g = glassBySlug(c.glasses[0]);
          const isOpen = open === c.id;
          const learned = save.learned.includes(c.id);
          return (
            <article key={c.id} className="overflow-hidden rounded-2xl border border-white/10 bg-[#050505]">
              <button className="flex w-full items-center gap-3 p-3 text-left" onClick={() => { setOpen(isOpen ? null : c.id); onLearn(c.id); }}>
                <GlassSprite glass={g} width={64} height={72} liquid className="shrink-0" />
                <div className="flex-1">
                  <h3 className="text-[15px] font-bold tracking-[-0.02em]">{c.name}</h3>
                  <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-white/45">{c.technique} · {c.ice} · {g.name}</p>
                </div>
                <span className="h-3 w-3 rounded-full" style={{ background: c.color, boxShadow: learned ? "0 0 0 2px #6be3a4" : "none" }} />
              </button>
              {isOpen && (
                <div className="border-t border-white/10 px-4 pb-4 pt-3 text-sm">
                  <ul className="mb-3 space-y-1">
                    {c.spec.map((s) => (
                      <li key={s.ing} className="flex justify-between border-b border-white/5 pb-1">
                        <span className="text-white/80">{INGREDIENTS[s.ing].name}</span>
                        <span className="font-mono text-white/60">{s.amount}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="mb-2 text-white/70"><span className="text-white/40">Method · </span>{c.method}</p>
                  <p className="mb-2 text-white/70"><span className="text-white/40">Garnish · </span>{c.garnish}</p>
                  <p className="mb-2 text-white/70"><span className="text-white/40">Glass · </span>{c.glasses.map((s) => glassBySlug(s).name).join(" / ")}</p>
                  <p className="rounded-xl bg-white/[0.04] p-3 text-[13px] text-white/80">{c.lesson}</p>
                  <p className="mt-2 font-mono text-[9px] uppercase tracking-[0.16em] text-white/35">Spec: International Bartenders Association</p>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </Shell>
  );
}

export function Awards({ save, onBack }: { save: Save; onBack: () => void }) {
  const got = ACHIEVEMENTS.filter((a) => save.achievements[a.id]).length;
  return (
    <Shell title="Awards" kicker={`${got} / ${ACHIEVEMENTS.length} earned`} onBack={onBack}>
      <div className="grid grid-cols-2 gap-3">
        {ACHIEVEMENTS.map((a) => {
          const t = save.achievements[a.id];
          return (
            <div key={a.id} className={`rounded-2xl border p-4 ${t ? "border-[#6be3a4]/40 bg-[#6be3a4]/[0.06]" : "border-white/10 bg-[#050505] opacity-60"}`}>
              <div className="mb-2 text-2xl">{t ? "◆" : "◇"}</div>
              <h3 className="text-sm font-bold tracking-[-0.02em]">{a.name}</h3>
              <p className="mt-1 text-[11.5px] leading-snug text-white/60">{a.desc}</p>
              {t && <p className="mt-2 font-mono text-[9px] text-[#6be3a4]">{new Date(t).toLocaleDateString()}</p>}
            </div>
          );
        })}
      </div>
      <div className="mt-6 grid grid-cols-3 gap-2 text-center">
        {[["Career pts", save.career.toLocaleString("en-US")], ["Glasses broken", String(save.broken)], ["Perfects", String(save.perfects)]].map(([k, v]) => (
          <div key={k} className="rounded-xl border border-white/10 p-3"><p className="text-lg font-bold">{v}</p><Kicker>{k}</Kicker></div>
        ))}
      </div>
    </Shell>
  );
}

export function Scores({ save, onBack }: { save: Save; onBack: () => void }) {
  const [global, setGlobal] = useState<ScoreEntry[] | null>(null);
  useEffect(() => { fetchGlobal().then(setGlobal); }, []);
  const rows = (list: ScoreEntry[]) =>
    list.map((s, i) => (
      <li key={i} className="flex items-center gap-3 border-b border-white/10 py-2.5">
        <span className="w-6 font-mono text-xs text-white/40">{String(i + 1).padStart(2, "0")}</span>
        <span className="flex-1 truncate text-sm font-semibold">{s.name}</span>
        <span className="font-mono text-[10px] uppercase text-white/40">{s.mode === "daily" ? "daily" : `lv ${s.level}`}</span>
        <span className="w-20 text-right font-mono text-sm">{s.score.toLocaleString("en-US")}</span>
      </li>
    ));
  return (
    <Shell title="Leaderboard" kicker="High scores" onBack={onBack}>
      <div className="mb-6 grid grid-cols-2 gap-3">
        <div className="rounded-2xl border border-white/10 p-4"><Kicker>Personal best</Kicker><p className="mt-1 text-2xl font-bold">{save.best.toLocaleString("en-US")}</p></div>
        <div className="rounded-2xl border border-white/10 p-4"><Kicker>Daily · {todayKey()}</Kicker><p className="mt-1 text-2xl font-bold">{(save.daily[todayKey()] || 0).toLocaleString("en-US")}</p></div>
      </div>
      <Kicker className="mb-2">{globalEnabled() ? "Global board" : "This device"}</Kicker>
      {global && global.length ? <ol>{rows(global)}</ol> : save.scores.length ? <ol>{rows(save.scores)}</ol> : <p className="py-6 text-center text-sm text-white/50">No shifts logged yet. The bar is waiting.</p>}
      {!globalEnabled() && <p className="mt-4 text-[11px] leading-relaxed text-white/40">The global board syncs through the Cocktail Embassy API when <span className="font-mono">CE_CONFIG.apiBase</span> is configured — until then, scores are kept on this device.</p>}
    </Shell>
  );
}

export function Games({ save, onBack, onPlay }: { save: Save; onBack: () => void; onPlay: (id: string) => void }) {
  return (
    <Shell title="Mini-games" kicker={`${ALL_GAMES.length} challenges · practice mode`} onBack={onBack}>
      <div className="space-y-2">
        {ALL_GAMES.map((g, i) => (
          <button key={g.id} onClick={() => onPlay(g.id)} className="flex w-full items-center gap-3 rounded-2xl border border-white/10 bg-[#050505] p-3 text-left active:scale-[0.99]">
            <span className="w-7 font-mono text-xs text-white/35">{String(i + 1).padStart(2, "0")}</span>
            <div className="flex-1">
              <h3 className="text-sm font-bold tracking-[0.02em]">{g.title}</h3>
              <p className="text-[11.5px] text-white/55">{g.hint}</p>
              <p className="mt-0.5 font-mono text-[9.5px] uppercase tracking-[0.1em] text-white/35">{g.touch} · {g.keys}</p>
            </div>
            <span className="font-mono text-[10px] text-white/45">{save.wins[g.id] || 0}/{save.plays[g.id] || 0}</span>
          </button>
        ))}
      </div>
    </Shell>
  );
}
