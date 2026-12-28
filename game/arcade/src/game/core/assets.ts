import { GLASS_DATA, type GlassData } from "../data/glassData";
import logoUrl from "../../assets/brand/ce-logo-pixel.png";
import artemNeutralUrl from "../../assets/brand/artem-32bit-pixel.png";
import artemHappyUrl from "../../assets/brand/artem-32bit-happy-pixel.png";
import artemShockUrl from "../../assets/brand/artem-32bit-shock-pixel.png";

export interface Glass extends GlassData {}

export const LOGO_URL: string = logoUrl;

export interface PortraitAsset {
  img: HTMLImageElement;
  url: string;
}

const portrait = (url: string): PortraitAsset => ({ url, img: new Image() });

/** Artem's selected 32-bit character and its cutscene expressions. */
export const ARTEM_PORTRAITS = {
  neutral: portrait(artemNeutralUrl),
  happy: portrait(artemHappyUrl),
  shock: portrait(artemShockUrl),
};

/** Glass silhouettes are drawn from these measured profiles, not photo textures. */
export const GLASSES: Glass[] = GLASS_DATA.map((d) => ({ ...d }));

export const glassBySlug = (slug: string): Glass => GLASSES.find((g) => g.slug === slug) || GLASSES[0];

let loaded = false;
export function loadAssets(onProgress?: (p: number) => void): Promise<void> {
  if (loaded) return Promise.resolve();
  let done = 0;
  const all = Object.values(ARTEM_PORTRAITS);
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
