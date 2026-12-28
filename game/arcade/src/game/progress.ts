import { COLLECTIONS, COCKTAILS, type CollectionDef } from "./data/catalog";
import { GLASSES } from "./core/assets";
import type { RunSummary } from "./core/engine";
import { hashStr } from "./core/engine";
import { ALL_GAMES } from "./minigames";

export interface ScoreEntry { name: string; score: number; level: number; date: string; mode: string }
export interface Save {
  v: 1; name: string; best: number; career: number; runs: number; scores: ScoreEntry[];
  achievements: Record<string, number>; wins: Record<string, number>; plays: Record<string, number>;
  broken: number; perfects: number; daily: Record<string, number>; dailyDone: number;
  learned: string[]; muted: boolean; bestCombo: number; maxLevel: number;
}

const KEY = "ce-arcade-v1";
const fresh = (): Save => ({ v: 1, name: "", best: 0, career: 0, runs: 0, scores: [], achievements: {}, wins: {}, plays: {}, broken: 0, perfects: 0, daily: {}, dailyDone: 0, learned: [], muted: false, bestCombo: 0, maxLevel: 1 });

export function loadSave(): Save {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...fresh(), ...JSON.parse(raw) } : fresh();
  } catch {
    return fresh();
  }
}
export function persist(s: Save) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode */ }
}

export const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
export const dailyCocktail = () => COCKTAILS[hashStr(todayKey()) % COCKTAILS.length];

export interface Achievement { id: string; name: string; desc: string; test: (s: Save, r?: RunSummary) => boolean }
export const ACHIEVEMENTS: Achievement[] = [
  { id: "first-shift", name: "First Shift", desc: "Finish your first run.", test: (s) => s.runs >= 1 },
  { id: "combo-5", name: "In the Weeds", desc: "Reach a 5-win combo streak.", test: (s) => s.bestCombo >= 5 },
  { id: "combo-10", name: "Bar Flow", desc: "Win 10 challenges in a row.", test: (s) => s.bestCombo >= 10 },
  { id: "perfect-3", name: "Steady Hands", desc: "Three perfect executions in one run.", test: (_s, r) => (r?.perfects ?? 0) >= 3 },
  { id: "level-5", name: "Night Shift", desc: "Reach level 5.", test: (s) => s.maxLevel >= 5 },
  { id: "score-3k", name: "Head Bartender", desc: "Score 3,000 in a single run.", test: (s) => s.best >= 3000 },
  { id: "score-8k", name: "Ambassador", desc: "Score 8,000 in a single run.", test: (s) => s.best >= 8000 },
  { id: "breaker", name: "Breakage Replaced Free", desc: "Break 25 glasses across your career.", test: (s) => s.broken >= 25 },
  { id: "daily", name: "Regular", desc: "Complete a daily challenge.", test: (s) => s.dailyDone >= 1 },
  { id: "allrounder", name: "All-Rounder", desc: "Win every mini-game at least once.", test: (s) => ALL_GAMES.every((g) => (s.wins[g.id] || 0) > 0) },
  { id: "scholar", name: "Academy Graduate", desc: "Learn all eleven classic cocktails.", test: (s) => COCKTAILS.every((c) => s.learned.includes(c.id)) },
  { id: "collector", name: "Collector", desc: "Unlock every glassware collection.", test: (s) => COLLECTIONS.every((c) => s.career >= c.unlockAt) },
];

export const unlockedCollections = (career: number) => COLLECTIONS.filter((c) => career >= c.unlockAt);
export const unlockedGlasses = (career: number) => {
  const set = new Set(unlockedCollections(career).map((c) => c.slug));
  return GLASSES.filter((g) => set.has(g.collection));
};
export const nextCollection = (career: number) => COLLECTIONS.find((c) => career < c.unlockAt);

export function learn(s: Save, id: string): Save {
  if (s.learned.includes(id)) return s;
  const n = { ...s, learned: [...s.learned, id] };
  checkAch(n);
  persist(n);
  return n;
}

function checkAch(n: Save, r?: RunSummary) {
  const fresh: Achievement[] = [];
  ACHIEVEMENTS.forEach((a) => { if (!n.achievements[a.id] && a.test(n, r)) { n.achievements = { ...n.achievements, [a.id]: Date.now() }; fresh.push(a); } });
  return fresh;
}

export interface RunOutcome { save: Save; newAch: Achievement[]; newCols: CollectionDef[]; newBest: boolean; rank: number }

export function applyRun(s: Save, r: RunSummary): RunOutcome {
  const colsBefore = unlockedCollections(s.career).map((c) => c.slug);
  const counts = r.mode !== "practice";
  const n: Save = { ...s, wins: { ...s.wins }, plays: { ...s.plays }, daily: { ...s.daily } };
  const newBest = counts && r.score > s.best;
  n.runs += 1;
  if (counts) { n.career += r.score; n.best = Math.max(n.best, r.score); n.maxLevel = Math.max(n.maxLevel, r.level); }
  n.broken += r.broken;
  n.perfects += r.perfects;
  n.bestCombo = Math.max(n.bestCombo, r.bestCombo);
  r.results.forEach((x) => { n.plays[x.id] = (n.plays[x.id] || 0) + 1; if (x.ok) n.wins[x.id] = (n.wins[x.id] || 0) + 1; });
  n.learned = Array.from(new Set([...n.learned, ...r.learned]));
  if (r.mode === "daily") {
    const k = todayKey();
    n.daily[k] = Math.max(n.daily[k] || 0, r.score);
    if (r.completed) n.dailyDone += 1;
  }
  let rank = -1;
  if (counts) {
    const entry: ScoreEntry = { name: n.name || "GUEST", score: r.score, level: r.level, date: new Date().toISOString(), mode: r.mode };
    const list = [...n.scores, entry].sort((a, b) => b.score - a.score).slice(0, 20);
    rank = list.indexOf(entry);
    n.scores = list;
    submitGlobal(entry);
  }
  const newAch = checkAch(n, r);
  const newCols = unlockedCollections(n.career).filter((c) => !colsBefore.includes(c.slug));
  persist(n);
  return { save: n, newAch, newCols, newBest, rank };
}

// ---------- Global leaderboard adapter ----------
// Uses the same runtime config convention as the Cocktail Embassy site (window.CE_CONFIG.apiBase).
// Without a configured API the board stays on-device.
type CEWin = Window & { CE_CONFIG?: { apiBase?: string } };
const apiBase = () => ((window as CEWin).CE_CONFIG?.apiBase || "").replace(/\/$/, "");
export const globalEnabled = () => !!apiBase();

export async function submitGlobal(e: ScoreEntry) {
  if (!apiBase()) return;
  try {
    await fetch(`${apiBase()}/api/arcade/scores`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(e) });
  } catch { /* offline */ }
}
export async function fetchGlobal(): Promise<ScoreEntry[] | null> {
  if (!apiBase()) return null;
  try {
    const r = await fetch(`${apiBase()}/api/arcade/scores?limit=20`);
    if (!r.ok) return null;
    return (await r.json()) as ScoreEntry[];
  } catch {
    return null;
  }
}
