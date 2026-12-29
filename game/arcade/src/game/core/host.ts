import { drawArtem, terminalText, wrapTerminalText, type ArtemMood } from "./retro";
import { INK, polygon, rect, snap } from "./pixel";
import { text } from "./render";

type G = CanvasRenderingContext2D;

/**
 * Artem behind the counter. The portrait is the same character used by the
 * cutscenes; the counter makes each task feel like a shift at his bar.
 * `counterY` is the top of the bar, not the bottom of the portrait.
 */
export function drawArtemBar(
  g: G,
  x: number,
  counterY: number,
  size: number,
  mood: ArtemMood = "neutral",
  t = 0,
  label = "ARTEM // BAR",
) {
  const counterW = size * 1.35;
  g.save();
  drawArtem(g, mood, x, counterY - size * 0.28, size, t);
  // The counter occludes the lower torso, leaving Artem's face and expression
  // visible above it.
  rect(g, x - counterW / 2, counterY, counterW, 12, "#1b2c36");
  rect(g, x - counterW / 2, counterY, counterW, 2, "#a9c2c8");
  rect(g, x - counterW / 2, counterY + 12, counterW, 5, "#334c5b");
  rect(g, x - counterW / 2 + 5, counterY + 17, counterW - 10, 2, "#0a1219");
  text(g, label, x, counterY + 30, 9, "#8de6c0", "center", 700, 1);
  g.restore();
}

export interface OrderBubbleLine {
  text: string;
  size?: number;
  color?: string;
}

/** A compact, hard-edged order ticket with a speech-bubble tail. */
export function drawOrderBubble(
  g: G,
  x: number,
  y: number,
  w: number,
  h: number,
  title: string,
  lines: OrderBubbleLine[],
  accent = "#8de6c0",
) {
  g.save();
  // Tail first, then the ticket, so the tail reads as part of the same bubble.
  polygon(g, [[x + 18, y + h - 3], [x + 2, y + h + 17], [x + 43, y + h - 3]], "rgba(5,9,20,0.96)", INK, 1);
  rect(g, x + 4, y + 4, w, h, "#02050c");
  rect(g, x, y, w, h, "rgba(5,9,20,0.96)");
  rect(g, x, y, w, 2, "#d7e2ef");
  rect(g, x, y + h - 2, w, 2, "#52647c");
  rect(g, x, y, 2, h, "#52647c");
  rect(g, x + w - 2, y, 2, h, "#52647c");
  rect(g, x + 10, y + 10, 5, 5, accent);
  terminalText(g, title, x + 22, y + 17, 11, accent, "left");

  g.beginPath();
  g.rect(x + 8, y + 30, w - 16, h - 38);
  g.clip();
  let cursor = y + 45;
  for (const line of lines) {
    const size = line.size ?? 14;
    const wrapped = wrapTerminalText(g, line.text, w - 26, size);
    for (const part of wrapped) {
      terminalText(g, part, x + 13, cursor, size, line.color ?? "#eef3fb", "left");
      cursor += size * 1.18;
    }
    cursor += 2;
  }
  g.restore();
}

/** The shared order scene used by the knowledge-based challenges. */
export function drawArtemOrderPanel(
  g: G,
  cocktailName: string,
  mood: ArtemMood,
  t: number,
  detail = "MAKE THE IBA SPEC",
) {
  drawArtemBar(g, 58, 218, 92, mood, t);
  drawOrderBubble(g, 112, 66, 272, 132, "ARTEM // ORDER", [
    { text: `"${cocktailName}, PLEASE."`, size: 19, color: "#ffffff" },
    { text: detail, size: 14, color: "#a9c2c8" },
  ]);
}

/** A large touch/keyboard target for the decision games. */
export function drawChoiceCard(
  g: G,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  sublabel = "",
  selected = false,
  accent = "#8de6c0",
) {
  rect(g, x + 3, y + 3, w, h, "#02050c");
  rect(g, x, y, w, h, selected ? "rgba(107,227,164,0.16)" : "rgba(15,28,43,0.96)");
  rect(g, x, y, w, 2, selected ? accent : "#52647c");
  rect(g, x, y + h - 2, w, 2, selected ? accent : "#52647c");
  rect(g, x, y, 2, h, selected ? accent : "#52647c");
  rect(g, x + w - 2, y, 2, h, selected ? accent : "#52647c");
  terminalText(g, label, x + w / 2, y + (sublabel ? h * 0.38 : h * 0.5), 18, selected ? accent : "#eef3fb", "center");
  if (sublabel) terminalText(g, sublabel, x + w / 2, y + h * 0.7, 12, selected ? "#d7eee9" : "#8291a6", "center");
}

export function drawStageDots(g: G, x: number, y: number, count: number, current: number, done: number) {
  for (let i = 0; i < count; i++) {
    const color = i < done ? "#6be3a4" : i === current ? "#f2c14e" : "#52647c";
    rect(g, x + i * 22, y, 14, 5, color);
  }
}

/**
 * Moving guests are intentionally faceless human silhouettes. They remain
 * readable as obstacles in tray/physics games, but the old egg-with-a-face
 * mascot is gone.
 */
export function drawGuestSilhouette(g: G, x: number, y: number, s: number, color = "#7d848c", t = 0) {
  const bob = Math.round(Math.sin(t * 3 + x) * 1.5);
  g.save();
  g.translate(snap(x), snap(y + bob));
  // Head, neck, shoulders and a separate torso read as a person rather than
  // the former oval bean. There are deliberately no eyes or mouth.
  rect(g, -s * 0.19, -s * 0.94, s * 0.38, s * 0.42, color);
  rect(g, -s * 0.22, -s * 1.0, s * 0.44, s * 0.12, "#172633");
  rect(g, -s * 0.08, -s * 0.55, s * 0.16, s * 0.12, color);
  polygon(g, [
    [-s * 0.42, s * 0.46], [s * 0.42, s * 0.46], [s * 0.32, -s * 0.32],
    [s * 0.16, -s * 0.43], [-s * 0.16, -s * 0.43], [-s * 0.32, -s * 0.32],
  ], color, INK, 1);
  rect(g, -s * 0.34, -s * 0.27, s * 0.12, s * 0.55, color);
  rect(g, s * 0.22, -s * 0.27, s * 0.12, s * 0.55, color);
  // A collar and order ticket provide character without facial features.
  polygon(g, [[-s * 0.13, -s * 0.4], [0, -s * 0.23], [s * 0.13, -s * 0.4]], "#d7eee9", INK, 0);
  rect(g, s * 0.25, -s * 0.02, s * 0.22, s * 0.3, "#d7eee9");
  rect(g, s * 0.29, s * 0.05, s * 0.14, 1, "#52647c");
  rect(g, s * 0.29, s * 0.12, s * 0.14, 1, "#52647c");
  g.restore();
}
