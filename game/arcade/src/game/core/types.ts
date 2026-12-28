import type { Glass } from "./assets";
import type { Sfx } from "./audio";
import type { Particles } from "./physics";
import type { Cocktail } from "../data/catalog";

/** Context handed to every mini-game. Mini-games never touch the engine directly. */
export interface Ctx {
  W: number;
  H: number;
  d: number; // difficulty 0 … ~1.5
  level: number;
  rng: () => number;
  pick<T>(a: T[]): T;
  range(a: number, b: number): number;
  glasses: Glass[]; // unlocked Cocktail Embassy glassware
  glassFor(prefs?: string[], filter?: (g: Glass) => boolean): Glass;
  cocktail(filter?: (c: Cocktail) => boolean): Cocktail;
  sfx: Sfx;
  fx: Particles;
  floorY: number;
  win(perfect?: boolean): void;
  fail(reason?: string): void;
  shake(a?: number): void;
  flash(color?: string): void;
  broke(n?: number): void;
  learn(cocktailId: string): void;
  done(): boolean;
}

export interface MiniGame {
  update(dt: number, t: number): void;
  render(g: CanvasRenderingContext2D, t: number): void;
  down?(x: number, y: number): void;
  move?(x: number, y: number): void;
  up?(x: number, y: number): void;
  key?(k: string, down: boolean): void;
  timeout?(): void;
  /** Optional short line shown on the result card (e.g. the cocktail lesson). */
  note?: () => string;
  /** Optional internal state snapshot for automated tests / bots. */
  debug?: () => unknown;
}

export interface MiniGameDef {
  id: string;
  title: string;
  verb: string; // big instruction e.g. "CATCH!"
  hint: string; // one-line goal
  touch: string;
  keys: string;
  duration: number; // seconds at level 1
  survive?: boolean; // reaching the timeout counts as a win
  create(ctx: Ctx): MiniGame;
}
