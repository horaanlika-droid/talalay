/**
 * Renders every storefront view against data/content.json without a browser.
 *
 * It stubs just enough DOM for the modules to import, then calls each view and
 * asserts it produced HTML. Cheap regression net for data-shape changes:
 *
 *     node tools/render_check.mjs
 */
import { readFile, access } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const el = () => ({
  innerHTML: "",
  dataset: {},
  style: {},
  classList: { add() {}, remove() {}, toggle() {} },
  setAttribute() {},
  appendChild() {},
  replaceChildren() {},
  focus() {},
  addEventListener() {},
  querySelector: () => null,
  querySelectorAll: () => [],
});

globalThis.window = {
  CE_CONFIG: {},
  localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
  addEventListener() {},
  matchMedia: () => ({ matches: false, addEventListener() {} }),
  scrollTo() {},
};
globalThis.localStorage = window.localStorage;
globalThis.document = {
  getElementById: () => el(),
  addEventListener() {},
  querySelector: () => null,
  querySelectorAll: () => [],
  createElement: () => el(),
  body: el(),
  documentElement: el(),
};
globalThis.location = { hash: "", pathname: "/" };
globalThis.requestAnimationFrame = () => 0;

const raw = JSON.parse(await readFile(join(root, "data/content.json"), "utf8"));
// the app boots itself on import and asks for the catalogue: answer from disk
globalThis.fetch = async (url) =>
  String(url).includes("content.json")
    ? { ok: true, json: async () => raw }
    : { ok: false, status: 404, json: async () => ({}) };
const api = await import(join(root, "js/api.js"));
const views = await import(join(root, "js/views.js"));

const data = api.normalize(raw);
const checks = [];
const ok = (name, condition) => checks.push([name, !!condition]);

ok("collections", data.collections.length >= 4);
ok("products", data.products.length > 0);
ok("articles unique", new Set(data.products.map((p) => p.article)).size === data.products.length);
ok("no collectionSlugs", data.products.every((p) => !("collectionSlugs" in p)));

const home = views.homeView(data);
ok("home renders", home.html.length > 2000);
ok("home tiles = collections", (home.html.match(/class="tile spotlight"/g) || []).length === data.collections.length);

const shop = views.shopView(data, {});
ok("shop renders", shop.html.includes("data-shop-search") && shop.html.includes("data-open-filters"));
const shopFiltered = views.shopView(data, { c: "rocks", new: "1", max: "100" });
ok("shop accepts filters", shopFiltered.html.includes('id="app"') === false && shopFiltered.html.length > 500);

for (const product of data.products) {
  const view = views.productView(data, product.slug);
  ok(`product ${product.slug}`, view && view.html.includes("pdp__title"));
}

const app = await import(join(root, "js/app.js"));
const tick = app.tickerHTML(data.settings || {});
ok("ticker carries contacts", /@|\+971/.test(tick));
const tickImg = app.tickerHTML({
  ...data.settings,
  announcement: "Warehouse sale",
  covers: { ...(data.settings.covers || {}), announcementImage: "covers/announcement/announcement.webp" },
});
ok(
  "ticker renders announcement image",
  tickImg.includes("ticker__img") &&
    tickImg.includes('src="covers/announcement/announcement.webp"') &&
    tickImg.includes("Warehouse sale")
);
ok("ticker without image has no img tag", !app.tickerHTML({ announcement: "Hi" }).includes("ticker__img"));
ok("ticker drops the country line", !/china/i.test(tick));
const heroSlides = (home.html.match(/data-hero-slide=/g) || []).length;
ok("hero carousel = slides", heroSlides === (data.settings.hero || []).length && heroSlides > 1);
ok("hero uses one plate per window", (home.html.match(/hero__slide/g) || []).length >= heroSlides);
ok("hero plates are full-bleed sources", home.html.includes("covers/hero-levitating-super-pony/cover.webp"));
const marquee = (home.html.match(/kinetic__row/g) || []).length;
ok("big running line present", marquee === 1);
ok("request renders", views.requestView(data).html.length > 500);
const info = views.infoView(data);
ok("info renders", info.html.length > 500);
ok("info uses cover folders", info.html.includes("covers/info-banner/cover.webp") && info.html.includes("covers/info-story/cover.webp"));
ok("faq removed from info page", !info.html.includes("Good questions") && !info.html.includes("section--faq") && !info.html.includes("data-accordion"));
const swText = await readFile(join(root, "sw.js"), "utf8");
ok("sw network-first for photo folders", /\(glasses\|covers\|packaging\)/.test(swText));

// Verify every product, category, hero, and site cover points to an existing folder file
const exists = async (rel) => {
  try {
    await access(join(root, String(rel).split("?")[0]));
    return true;
  } catch {
    return false;
  }
};
let allProductFilesExist = true;
for (const p of data.products) {
  const expectedPrefix =
    p.categorySlug === "acids" || p.categorySlug === "essences"
      ? `packaging/${p.slug}/`
      : `glasses/${p.slug}/`;
  if (!p.images[0]?.startsWith(expectedPrefix) || !(await exists(p.images[0]))) {
    allProductFilesExist = false;
  }
}
ok("all 52 product folders exist with photos", allProductFilesExist);

let allCoverFilesExist = true;
for (const c of data.collections) {
  if (!c.cover?.startsWith(`covers/category-${c.slug}/`) || !(await exists(c.cover))) {
    allCoverFilesExist = false;
  }
}
for (const s of data.settings.hero || []) {
  if (!s.cover?.startsWith(`covers/hero-${s.productSlug}/`) || !(await exists(s.cover))) {
    allCoverFilesExist = false;
  }
}
for (const k of ["homeCraft", "infoBanner", "infoStory", "ogShare"]) {
  if (!(await exists(data.settings.covers?.[k] || ""))) allCoverFilesExist = false;
}
ok("all category, hero, and page cover folders exist", allCoverFilesExist);

let heroPortraitsOk = true;
for (const s of data.settings.hero || []) {
  if (s.portraitCover && !(await exists(s.portraitCover))) heroPortraitsOk = false;
}
ok("hero portrait covers exist when referenced", heroPortraitsOk);
ok(
  "SITE_COVER_KEYS exported with the 5 site cover folders",
  Array.isArray(api.SITE_COVER_KEYS) &&
    api.SITE_COVER_KEYS.length === 5 &&
    api.SITE_COVER_KEYS.every(([k, f]) => typeof k === "string" && f.startsWith("covers/"))
);

// Verify dynamic folder auto-discovery (replacing/adding files with any name or extension)
const defaults = JSON.parse(await readFile(join(root, "data/folder-defaults.json"), "utf8"));
const cloned = api.normalize(JSON.parse(JSON.stringify(raw)));
api.applyFolderFiles(
  cloned,
  [
    // User drops IMG_9999.jpg into glasses/levitating-super-pony WITHOUT deleting seed photo.webp
    { path: "glasses/levitating-super-pony/photo.webp", sha: defaults["glasses/levitating-super-pony/photo.webp"] },
    { path: "glasses/levitating-super-pony/IMG_9999.jpg", sha: "abcdef1234567890" },
    // User drops 2 angles into glasses/bullet-rocks-glass
    { path: "glasses/bullet-rocks-glass/1.png", sha: "1111222233334444" },
    { path: "glasses/bullet-rocks-glass/2.png", sha: "5555666677778888" },
    // User replaces main hero cover in covers/hero-levitating-super-pony while leaving seed portrait.webp untouched
    { path: "covers/hero-levitating-super-pony/cover.webp", sha: "9999888877776666" },
    { path: "covers/hero-levitating-super-pony/portrait.webp", sha: defaults["covers/hero-levitating-super-pony/portrait.webp"] },
    // User drops custom PNG into covers/category-cocktail
    { path: "covers/collection-levitating/new-cover.png", sha: "feedface12345678" },
    // User DELETES photo.webp and uploads photo.png instead (PNG-only folder)
    { path: "glasses/tokyo-rocks/photo.png", sha: "706e67706e676f6e" },
    // User drops a PNG hero cover with an arbitrary phone name
    { path: "covers/hero-bellini-baby/IMG_2044.png", sha: "1mg20442044png00" },
  ],
  defaults
);
const martiniAfter = cloned.products.find((p) => p.slug === "levitating-super-pony");
ok(
  "new photo in glass folder wins over untouched seed photo.webp",
  martiniAfter.images.length === 1 && martiniAfter.images[0] === "glasses/levitating-super-pony/IMG_9999.jpg?v=abcdef12"
);
const saucerAfter = cloned.products.find((p) => p.slug === "bullet-rocks-glass");
const saucerPdp = views.productView(cloned, "bullet-rocks-glass");
ok(
  "multiple photos in glass folder render gallery thumbs",
  saucerAfter.images.length === 2 && saucerPdp.html.includes("pdp__thumbs")
);
const heroAfter = cloned.settings.hero.find((s) => s.productSlug === "levitating-super-pony");
const homeAfter = views.homeView(cloned);
ok(
  "replacing hero cover clears untouched default portrait so mobile updates too",
  heroAfter.cover === "covers/hero-levitating-super-pony/cover.webp?v=99998888" &&
    !heroAfter.portraitCover &&
    !homeAfter.html.includes("covers/hero-levitating-super-pony/portrait.webp")
);
const cocktailCatAfter = cloned.collections.find((c) => c.slug === "levitating");
ok(
  "new photo in category cover folder updates category cover",
  cocktailCatAfter.cover === "covers/collection-levitating/new-cover.png?v=feedface"
);
const basaltAfter = cloned.products.find((p) => p.slug === "tokyo-rocks");
ok(
  "png-only folder (photo.webp deleted) becomes the product image",
  basaltAfter.images.length === 1 && basaltAfter.images[0] === "glasses/tokyo-rocks/photo.png?v=706e6770"
);
const etchedHeroAfter = cloned.settings.hero.find((s) => s.productSlug === "bellini-baby");
ok(
  "png with arbitrary name wins hero folder",
  etchedHeroAfter.cover === "covers/hero-bellini-baby/IMG_2044.png?v=1mg20442" &&
    !etchedHeroAfter.portraitCover
);

const admin = await import(join(root, "js/admin.js"));
const botScreen = admin.adminView(data);
ok(
  "admin route points to the Telegram bot (no web panel)",
  botScreen.html.includes("The admin panel moved to the Telegram bot") &&
    !botScreen.html.includes("admin__login-form") &&
    !botScreen.html.includes("data-admin-tab")
);
ok("nobody is signed in on the website", admin.isAdmin() === false);
ok("telegramAdminUrl empty until the bot is configured", admin.telegramAdminUrl() === "");
window.CE_CONFIG.telegramAdmin = "@cocktail_embassy_admin_bot";
ok(
  "telegramAdminUrl builds a t.me link",
  admin.telegramAdminUrl() === "https://t.me/cocktail_embassy_admin_bot"
);
window.CE_CONFIG.telegramAdmin = "";
ok("mini-games removed from the storefront", typeof views.arcadeView === "undefined");

// storage quota: saveLocalOverride must survive QuotaExceededError by persisting
// the draft WITHOUT inline data: images (they stay in memory for this session)
const ls = globalThis.localStorage;
const origSet = ls.setItem;
let storedVal = null;
let setCalls = 0;
ls.setItem = (k, v) => {
  setCalls += 1;
  if (k === "ce.admin.override.v1" && setCalls === 1) {
    const e = new Error("The quota has been exceeded.");
    e.name = "QuotaExceededError";
    throw e;
  }
  storedVal = v;
};
const draft = JSON.parse(JSON.stringify(raw));
draft.products[0].images = ["data:image/png;base64,AAAA", "glasses/x/photo.webp"];
draft.collections[0].cover = "data:image/png;base64,BBBB";
draft.settings.covers.homeCraft = "data:image/png;base64,CCCC";
draft.settings.hero[0].cover = "data:image/png;base64,DDDD";
draft.settings.hero[0].portraitCover = "data:image/png;base64,EEEE";
let quotaSaved = true;
try {
  api.saveLocalOverride(draft);
} catch {
  quotaSaved = false;
}
ok(
  "saveLocalOverride survives storage quota (strips inline photos incl. covers/hero, no throw)",
  quotaSaved && typeof storedVal === "string" && !storedVal.includes("data:image") && api.lastSaveStrippedImages() === true
);
ls.setItem = origSet;

let failed = 0;
for (const [name, passed] of checks) {
  if (!passed) {
    failed += 1;
    console.log(`FAIL ${name}`);
  }
}
console.log(`\n${checks.length - failed}/${checks.length} checks passed`);
process.exit(failed ? 1 : 0);
