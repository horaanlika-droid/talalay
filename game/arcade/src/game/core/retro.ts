import { ARTEM_PORTRAITS } from "./assets";
import { FONT, MONO } from "./render";
import { pixelTextValue } from "./pixel";

export type ArtemMood = keyof typeof ARTEM_PORTRAITS;
type G = CanvasRenderingContext2D;

/** Draw the selected 32-bit host without smoothing the pixel edges. */
export function drawArtem(g: G, mood: ArtemMood, x: number, y: number, size: number, t = 0) {
  const portrait = ARTEM_PORTRAITS[mood];
  if (!portrait.img.complete || !portrait.img.naturalWidth) return;
  const bob = Math.round(Math.sin(t * 3.2) * 1.5);
  const s = Math.round(size);
  g.save();
  g.globalCompositeOperation = "source-over";
  g.imageSmoothingEnabled = false;
  g.drawImage(portrait.img, Math.round(x - s / 2), Math.round(y - s / 2 + bob), s, s);
  g.restore();
}

/** Monospace text gives the dialogue a crisp old-console feel. */
export function retroText(
  g: G,
  value: string,
  x: number,
  y: number,
  size = 12,
  color = "#eef3fb",
  align: CanvasTextAlign = "center",
  weight = 700,
) {
  g.font = `${weight} ${size}px ${MONO}`;
  g.fillStyle = color;
  g.textAlign = align;
  g.textBaseline = "middle";
  g.fillText(pixelTextValue(value), x, y);
}

/** VT323 is the readable terminal face for instructions; Press Start 2P is for headlines. */
export function terminalText(
  g: G,
  value: string,
  x: number,
  y: number,
  size = 14,
  color = "#eef3fb",
  align: CanvasTextAlign = "center",
) {
  g.font = `400 ${size}px ${FONT}`;
  g.fillStyle = color;
  g.textAlign = align;
  g.textBaseline = "middle";
  g.fillText(pixelTextValue(value), x, y);
}

export interface RetroDialogueLine {
  text: string;
  size?: number;
  color?: string;
}

export function wrapRetroText(g: G, value: string, maxWidth: number, size: number) {
  g.font = `${size}px ${MONO}`;
  const words = pixelTextValue(value).split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && g.measureText(candidate).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export function wrapTerminalText(g: G, value: string, maxWidth: number, size: number) {
  g.font = `400 ${size}px ${FONT}`;
  const words = pixelTextValue(value).split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && g.measureText(candidate).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** A hard-edged, double-border dialogue panel in the spirit of 90s console games. */
export function drawDialogueBox(
  g: G,
  x: number,
  y: number,
  w: number,
  h: number,
  title: string,
  lines: RetroDialogueLine[],
  accent = "#8de6c0",
) {
  g.save();
  g.globalCompositeOperation = "source-over";
  g.fillStyle = "rgba(2, 5, 12, 0.94)";
  g.fillRect(x, y, w, h);
  g.strokeStyle = "#d7e2ef";
  g.lineWidth = 2;
  g.strokeRect(x + 1, y + 1, w - 2, h - 2);
  g.strokeStyle = "#52647c";
  g.lineWidth = 1;
  g.strokeRect(x + 5, y + 5, w - 10, h - 10);
  g.fillStyle = accent;
  g.fillRect(x + 10, y + 10, 5, 5);
  retroText(g, title, x + 22, y + 18, 9, accent, "left");

  g.beginPath();
  g.rect(x + 8, y + 30, w - 16, h - 38);
  g.clip();
  let cursor = y + 44;
  for (const line of lines) {
    const size = (line.size ?? 12) + 5;
    const color = line.color ?? "#eef3fb";
    const wrapped = wrapTerminalText(g, line.text, w - 28, size);
    for (const part of wrapped) {
      terminalText(g, part, x + 14, cursor, size, color, "left");
      cursor += size * 1.25;
    }
    cursor += 3;
  }
  g.restore();
}
