import { GLASS_DATA, type GlassData } from "../data/glassData";
import logoUrl from "../../assets/brand/ce-logo-chrome.webp";

const urls = import.meta.glob("../../assets/glasses/*.webp", { eager: true, import: "default" }) as Record<string, string>;

export interface Glass extends GlassData {
  img: HTMLImageElement;
  url: string;
}

export const LOGO_URL: string = logoUrl;

export const GLASSES: Glass[] = GLASS_DATA.map((d) => ({
  ...d,
  url: urls[`../../assets/glasses/${d.slug}.webp`] || "",
  img: new Image(),
}));

export const glassBySlug = (slug: string): Glass => GLASSES.find((g) => g.slug === slug) || GLASSES[0];

let loaded = false;
export function loadAssets(onProgress?: (p: number) => void): Promise<void> {
  if (loaded) return Promise.resolve();
  let done = 0;
  const all = [...GLASSES.map((g) => ({ img: g.img, url: g.url }))];
  const logo = new Image();
  all.push({ img: logo, url: LOGO_URL });
  return Promise.all(
    all.map(
      ({ img, url }) =>
        new Promise<void>((res) => {
          img.onload = img.onerror = () => {
            done++;
            onProgress?.(done / all.length);
            res();
          };
          img.src = url;
        }),
    ),
  ).then(() => {
    loaded = true;
  });
}
