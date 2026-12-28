import { useEffect, useRef, useState } from "react";
import { Engine, type Mode, type RunSummary } from "./game/core/engine";
import { ARTEM_PORTRAITS, GLASSES, LOGO_URL, loadAssets } from "./game/core/assets";
import { initAudio, setMuted } from "./game/core/audio";
import { ALL_GAMES } from "./game/minigames";
import { COLLECTIONS } from "./game/data/catalog";
import { applyRun, dailyCocktail, learn, loadSave, nextCollection, persist, todayKey, unlockedGlasses, type RunOutcome, type Save } from "./game/progress";
import { Academy, Awards, Cabinet, BottleShelf, GlassSprite, Games, Kicker, Scores, Showcase, SITE } from "./ui/screens";

type Screen = "boot" | "menu" | "game" | "over" | "cabinet" | "academy" | "awards" | "scores" | "games";
interface RunCfg { mode: Mode; practiceId?: string; key: number }

export default function App() {
  const [screen, setScreen] = useState<Screen>("boot");
  const [prog, setProg] = useState(0);
  const [save, setSave] = useState<Save>(() => loadSave());
  const saveRef = useRef(save);
  saveRef.current = save;
  const [run, setRun] = useState<RunCfg | null>(null);
  const [out, setOut] = useState<{ sum: RunSummary; res: RunOutcome } | null>(null);

  useEffect(() => {
    setMuted(saveRef.current.muted);
    const t0 = performance.now();
    loadAssets(setProg).then(() => setTimeout(() => setScreen("menu"), Math.max(0, 1500 - (performance.now() - t0))));
  }, []);

  const start = (mode: Mode, practiceId?: string) => {
    initAudio();
    setRun({ mode, practiceId, key: Date.now() });
    setScreen("game");
  };
  const onEnd = (sum: RunSummary) => {
    const res = applyRun(saveRef.current, sum);
    setSave(res.save);
    setOut({ sum, res });
    setScreen("over");
  };
  const update = (s: Save) => { persist(s); setSave(s); };

  if (screen === "boot") return <Boot p={prog} />;
  if (screen === "game" && run)
    return (
      <GameView
        key={run.key}
        cfg={run}
        pool={run.mode === "daily" ? GLASSES : unlockedGlasses(save.career)}
        onEnd={onEnd}
        onQuit={() => setScreen("menu")}
      />
    );
  if (screen === "over" && out && run)
    return <GameOver out={out} save={save} onName={(n) => update({ ...save, name: n, scores: save.scores.map((e, i) => (i === out.res.rank ? { ...e, name: n || "GUEST" } : e)) })} onAgain={() => start(run.mode, run.practiceId)} onMenu={() => setScreen("menu")} />;
  if (screen === "cabinet") return <Cabinet save={save} onBack={() => setScreen("menu")} />;
  if (screen === "academy") return <Academy save={save} onBack={() => setScreen("menu")} onLearn={(id) => setSave((s) => learn(s, id))} />;
  if (screen === "awards") return <Awards save={save} onBack={() => setScreen("menu")} />;
  if (screen === "scores") return <Scores save={save} onBack={() => setScreen("menu")} />;
  if (screen === "games") return <Games save={save} onBack={() => setScreen("menu")} onPlay={(id) => start("practice", id)} />;
  return <Menu save={save} onStart={start} go={setScreen} onMute={() => { const m = !save.muted; setMuted(m); update({ ...save, muted: m }); }} />;
}

function Boot({ p }: { p: number }) {
  return (
    <div className="fixed inset-0 grid place-items-center bg-[#0b0b0b]">
      <div className="grid w-[min(86vw,460px)] justify-items-center gap-7">
        <img src={LOGO_URL} alt="Cocktail Embassy" className="ce-rise w-[min(62vw,300px)]" />
        <div className="relative h-px w-full bg-[#eef3fb]/10">
          <span className="absolute inset-y-0 left-0 bg-[#f2f2f2]" style={{ width: `${Math.round(p * 100)}%` }} />
        </div>
        <Kicker>The Arcade</Kicker>
      </div>
    </div>
  );
}

function Menu({ save, onStart, go, onMute }: { save: Save; onStart: (m: Mode) => void; go: (s: Screen) => void; onMute: () => void }) {
  const unlocked = unlockedGlasses(save.career);
  const nxt = nextCollection(save.career);
  const prevAt = [...COLLECTIONS].reverse().find((c) => c.unlockAt <= save.career)?.unlockAt || 0;
  const ck = dailyCocktail();
  const dailyBest = save.daily[todayKey()];
  return (
    <div className="ce-fade mx-auto flex min-h-[100dvh] max-w-md flex-col bg-black px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-[max(14px,env(safe-area-inset-top))] text-[#eef3fb]">
      <div className="flex items-center justify-between">
        <span className="font-mono text-[10px] tracking-[0.14em] text-white/45">{save.career.toLocaleString("en-US")} PTS</span>
        <button onClick={onMute} className="grid h-9 w-9 place-items-center rounded-full border border-white/15 text-sm" aria-label="Toggle sound">{save.muted ? "🔇" : "🔊"}</button>
      </div>
      <img src={LOGO_URL} alt="Cocktail Embassy" className="mx-auto mt-3 w-[min(54vw,220px)]" />
      <Kicker className="mt-3 text-center">The Arcade · {ALL_GAMES.length} bar emergencies</Kicker>
      <div className="mt-2"><Showcase glasses={unlocked} /></div>
      <div className="mt-3 flex items-center gap-3 border border-white/20 bg-[#05070d] p-3">
        <img src={ARTEM_PORTRAITS.neutral.url} alt="Artem Talalay — 32-bit host" className="h-16 w-16 shrink-0" />
        <div>
          <Kicker>32-bit arcade // Artem</Kicker>
          <p className="mt-1 font-mono text-xs font-bold text-[#8de6c0]">YOUR SHIFT STARTS NOW</p>
          <p className="mt-1 text-[11px] leading-snug text-white/55">{ALL_GAMES.length} bar emergencies. Keep the glasses calm.</p>
        </div>
      </div>
      <section className="mt-3 border border-white/20 bg-[#05070d] p-3" aria-label="House back bar">
        <Kicker className="text-center">Back bar · house bottles</Kicker>
        <BottleShelf />
        <div className="grid grid-cols-2 gap-3 text-center">
          <p className="font-mono text-[9px] uppercase tracking-[0.08em] text-[#ffb0a8]">Campari · bitter aperitivo</p>
          <p className="font-mono text-[9px] uppercase tracking-[0.08em] text-[#f2c14e]">Cointreau · orange liqueur</p>
        </div>
      </section>
      <button onClick={() => onStart("run")} className="mt-5 rounded-full bg-white py-4 text-[15px] font-semibold tracking-[-0.01em] text-[#050505] shadow-[0_0_40px_rgba(255,255,255,0.12)] active:scale-[0.98]">
        Start shift
      </button>
      <button onClick={() => onStart("daily")} className="mt-3 flex items-center justify-between rounded-full border border-white/20 px-5 py-3.5 text-left active:scale-[0.98]">
        <span>
          <span className="block text-[14px] font-semibold">Daily challenge</span>
          <span className="block font-mono text-[9.5px] uppercase tracking-[0.12em] text-white/45">{todayKey()} · classic of the day: {ck.name}</span>
        </span>
        <span className="font-mono text-xs text-white/60">{dailyBest ? dailyBest.toLocaleString("en-US") : "NEW"}</span>
      </button>
      <div className="mt-3 grid grid-cols-5 gap-2">
        {([["games", "Games"], ["cabinet", "Cabinet"], ["academy", "Academy"], ["awards", "Awards"], ["scores", "Scores"]] as [Screen, string][]).map(([s, l]) => (
          <button key={s} onClick={() => go(s)} className="rounded-2xl border border-white/10 bg-[#050505] py-3 text-[10.5px] font-semibold tracking-[0.02em] text-white/80 active:scale-95">{l}</button>
        ))}
      </div>
      <div className="mt-5">
        {nxt ? (
          <>
            <div className="mb-1.5 flex justify-between font-mono text-[9.5px] uppercase tracking-[0.12em] text-white/45">
              <span>Next collection · {nxt.name}</span>
              <span>{save.career.toLocaleString("en-US")} / {nxt.unlockAt.toLocaleString("en-US")}</span>
            </div>
            <div className="h-px w-full bg-white/10"><div className="h-px bg-white" style={{ width: `${Math.min(100, ((save.career - prevAt) / (nxt.unlockAt - prevAt)) * 100)}%` }} /></div>
          </>
        ) : (
          <p className="text-center font-mono text-[10px] uppercase tracking-[0.14em] text-[#6be3a4]">Every collection unlocked</p>
        )}
      </div>
      <div className="mt-auto pt-6 text-center">
        <p className="text-[11px] text-white/40">Best {save.best.toLocaleString("en-US")} · Keys: arrows · space · 1–6 · Esc to pause</p>
        <a href={SITE} target="_blank" rel="noreferrer" className="mt-1 inline-block text-[11px] text-white/55 underline decoration-white/20 underline-offset-4">Hand-blown glassware for the modern bar ↗</a>
      </div>
    </div>
  );
}

function GameView({ cfg, pool, onEnd, onQuit }: { cfg: RunCfg; pool: typeof GLASSES; onEnd: (s: RunSummary) => void; onQuit: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const eng = useRef<Engine | null>(null);
  const [paused, setPaused] = useState(false);
  const endRef = useRef(onEnd);
  endRef.current = onEnd;
  useEffect(() => {
    const e = new Engine(ref.current!, {
      defs: ALL_GAMES, pool, mode: cfg.mode, practiceId: cfg.practiceId, dailyLength: 10,
      seed: cfg.mode === "daily" ? `daily-${todayKey()}` : undefined,
      onEnd: (s) => endRef.current(s),
      onPauseRequest: () => setPaused((p) => !p),
    });
    eng.current = e;
    e.start();
    const vis = () => { if (document.hidden) setPaused(true); };
    document.addEventListener("visibilitychange", vis);
    return () => { e.destroy(); document.removeEventListener("visibilitychange", vis); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { eng.current?.setPaused(paused); }, [paused]);
  return (
    <div className="fixed inset-0 bg-black">
      <canvas ref={ref} className="block h-full w-full touch-none select-none" />
      <button onClick={() => setPaused(true)} className="absolute bottom-[max(12px,env(safe-area-inset-bottom))] left-3 grid h-10 w-10 place-items-center rounded-full border border-white/15 bg-black/60 text-xs font-bold text-white/70" aria-label="Pause">II</button>
      {paused && (
        <div className="absolute inset-0 grid place-items-center bg-black/80 backdrop-blur-sm">
          <div className="grid w-64 gap-3 text-center">
            <img src={LOGO_URL} alt="Cocktail Embassy" className="mx-auto mb-2 w-40" />
            <Kicker>Paused</Kicker>
            <button onClick={() => setPaused(false)} className="rounded-full bg-white py-3.5 font-semibold text-black">Resume</button>
            <button onClick={onQuit} className="rounded-full border border-white/20 py-3.5 font-semibold text-white">Quit to menu</button>
          </div>
        </div>
      )}
    </div>
  );
}

function GameOver({ out, save, onName, onAgain, onMenu }: { out: { sum: RunSummary; res: RunOutcome }; save: Save; onName: (n: string) => void; onAgain: () => void; onMenu: () => void }) {
  const { sum, res } = out;
  const [name, setName] = useState(save.name);
  const share = async () => {
    const t = `I scored ${sum.score.toLocaleString("en-US")} in the Cocktail Embassy Arcade (level ${sum.level}).`;
    try {
      if (navigator.share) await navigator.share({ title: "Cocktail Embassy Arcade", text: t, url: location.href });
      else await navigator.clipboard.writeText(`${t} ${location.href}`);
    } catch { /* dismissed */ }
  };
  const stats: [string, string][] = [
    ["Level", String(sum.level)], ["Served", `${sum.wins}/${sum.played}`], ["Perfect", String(sum.perfects)],
    ["Best combo", String(sum.bestCombo)], ["Glasses broken", String(sum.broken)], ["Career", res.save.career.toLocaleString("en-US")],
  ];
  return (
    <div className="ce-fade min-h-[100dvh] overflow-y-auto bg-black text-[#eef3fb]">
      <div className="mx-auto max-w-md px-6 pb-12 pt-[max(28px,env(safe-area-inset-top))] text-center">
        <img src={LOGO_URL} alt="Cocktail Embassy" className="mx-auto w-28 opacity-90" />
        <Kicker className="mt-6">{sum.mode === "daily" ? `Daily challenge · ${todayKey()}` : sum.mode === "practice" ? "Practice" : "Shift report"}</Kicker>
        <h1 className="mt-1 text-5xl font-extrabold tracking-[-0.05em]">Last call</h1>
        <p className="mt-3 text-6xl font-bold tracking-[-0.04em]">{sum.score.toLocaleString("en-US")}</p>
        {res.newBest && <p className="mt-2 inline-block rounded-full bg-[#6be3a4]/15 px-3 py-1 font-mono text-[10px] tracking-[0.16em] text-[#6be3a4]">NEW PERSONAL BEST</p>}
        <div className="mt-6 grid grid-cols-3 gap-2">
          {stats.map(([k, v]) => (
            <div key={k} className="rounded-xl border border-white/10 p-3"><p className="text-lg font-bold">{v}</p><p className="text-[9px] uppercase tracking-[0.14em] text-white/45">{k}</p></div>
          ))}
        </div>
        {res.rank >= 0 && (
          <div className="mt-5 flex gap-2">
            <input value={name} maxLength={14} onChange={(e) => setName(e.target.value.toUpperCase())} placeholder="YOUR NAME" className="flex-1 rounded-full border border-white/20 bg-transparent px-4 py-3 font-mono text-sm tracking-[0.12em] outline-none focus:border-white/60" />
            <button onClick={() => onName(name.trim())} className="rounded-full border border-white/20 px-4 text-sm font-semibold">Save</button>
          </div>
        )}
        {res.newCols.length > 0 && (
          <section className="mt-7 rounded-2xl border border-white/15 p-4">
            <Kicker>Collection unlocked</Kicker>
            {res.newCols.map((c) => (
              <div key={c.slug} className="mt-2">
                <p className="text-lg font-bold tracking-[-0.02em]">{c.name}</p>
                <div className="mt-2 flex justify-center gap-2">
                  {GLASSES.filter((g) => g.collection === c.slug).map((g) => <GlassSprite key={g.slug} glass={g} width={76} height={96} liquid />)}
                </div>
              </div>
            ))}
          </section>
        )}
        {res.newAch.length > 0 && (
          <section className="mt-4 rounded-2xl border border-[#6be3a4]/30 bg-[#6be3a4]/[0.05] p-4 text-left">
            <Kicker>Awards earned</Kicker>
            {res.newAch.map((a) => <p key={a.id} className="mt-2 text-sm"><b>◆ {a.name}</b> <span className="text-white/55">— {a.desc}</span></p>)}
          </section>
        )}
        <div className="mt-7 grid gap-3">
          <button onClick={onAgain} className="rounded-full bg-white py-4 font-semibold text-black active:scale-[0.98]">{sum.mode === "daily" ? "Retry daily" : "Play again"}</button>
          <div className="grid grid-cols-2 gap-3">
            <button onClick={onMenu} className="rounded-full border border-white/20 py-3.5 font-semibold">Menu</button>
            <button onClick={share} className="rounded-full border border-white/20 py-3.5 font-semibold">Share</button>
          </div>
        </div>
      </div>
    </div>
  );
}
