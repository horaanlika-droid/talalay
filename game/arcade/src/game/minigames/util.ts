import type { Glass } from "../core/assets";
import { drawBackdrop, drawCounter } from "../core/render";
import type { Ctx } from "../core/types";

/** Consistent on-screen scale: glass height in px from its real height in mm (mildly compressed). */
export const hpx = (gl: Glass, k = 1) => (44 + gl.heightMm * 0.52) * k;

export function scene(g: CanvasRenderingContext2D, ctx: Ctx, t: number, y = ctx.floorY) {
  drawBackdrop(g, ctx.W, ctx.H, t);
  drawCounter(g, ctx.W, y, ctx.H);
}

export const K = {
  left: ["arrowleft", "a"],
  right: ["arrowright", "d"],
  up: ["arrowup", "w"],
  down: ["arrowdown", "s"],
  act: ["space", "enter"],
};
export const isK = (k: string, list: string[]) => list.includes(k);

export class Swipe {
  x0 = 0; y0 = 0; t0 = 0; on = false; lx = 0; ly = 0;
  down(x: number, y: number) { this.x0 = this.lx = x; this.y0 = this.ly = y; this.t0 = performance.now(); this.on = true; }
  move(x: number, y: number) { this.lx = x; this.ly = y; }
  up(x: number, y: number) {
    if (!this.on) return null;
    this.on = false;
    const dt = Math.max(0.016, (performance.now() - this.t0) / 1000);
    return { dx: x - this.x0, dy: y - this.y0, dt, vx: (x - this.x0) / dt, vy: (y - this.y0) / dt };
  }
}
