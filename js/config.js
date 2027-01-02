/**
 * Cocktail Embassy — runtime configuration.
 *
 * apiBase: URL of the back-office API (the BotHost service in /server, which
 *   also runs the Telegram admin bot). Leave empty to run the site as a static
 *   catalogue on GitHub Pages (bundled data/content.json).
 *   Example: "https://cocktail-embassy.bothost.ru"
 *
 * telegramAdmin: username of the Telegram admin bot, without "@"
 *   (e.g. "cocktail_embassy_admin_bot"). The site's "Admin bot" links and the
 *   old #/admin address point there — management happens in the bot
 *   (products, prices, photos, texts, requests), not in a web panel.
 *   Leave empty until the bot exists; #/admin then explains where to put it.
 */
window.CE_CONFIG = {
  apiBase: "https://cocktailembassy.bothost.tech",
  telegramAdmin: "COCKTAILEMBASSYORDERBOT",
  requestEmail: "bartending.solution.uae@gmail.com",
};
