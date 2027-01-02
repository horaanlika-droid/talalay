/**
 * Cocktail Embassy — the admin panel no longer lives on the website.
 *
 * Everything (products, collections, prices, photos, site copy, requests,
 * staff access) is managed in the Telegram admin bot — see
 * `server/telegram_bot.py`. This module only keeps the old `#/admin` route
 * useful: it explains where the panel went and, when
 * `window.CE_CONFIG.telegramAdmin` is set, links straight to the bot.
 *
 * No login form, no editing and no password hash ship to visitors any more.
 * `isAdmin()` always answers false and `logout()` only clears credentials
 * the old web panel may have left in this browser.
 */

import { esc, attr, toast } from "./ui.js";
import { icon } from "./icons.js";
import { hasLocalOverride, clearLocalOverride } from "./api.js";

/** Public link to the Telegram admin bot, normalised from CE_CONFIG. */
export function telegramAdminUrl() {
  const raw = String(window.CE_CONFIG?.telegramAdmin || "").trim();
  if (!raw) return "";
  if (/^https?:\/\//i.test(raw)) return raw;
  const name = raw.replace(/^@/, "").replace(/^t\.me\//i, "").replace(/\/+$/, "");
  return name ? `https://t.me/${name}` : "";
}

/** Nobody is ever "signed in" on the website — the bot owns access. */
export function isAdmin() {
  return false;
}

/** Drop credentials the old web panel may have left in this browser. */
export function logout() {
  try {
    localStorage.removeItem("ce.admin.token");
    localStorage.removeItem("ce.admin.pwHash");
  } catch {
    /* storage unavailable — nothing to clear */
  }
}

const BOT_CAPABILITIES = [
  "Products and prices: name, description, specs, photos, stock, collection",
  "Collections: name, blurb, cover and order on the site",
  "Site and copy: brand, announcements, running lines, contacts, covers and hero slides",
  "Requests from the website: they arrive as a message in the bot; change status with one tap",
  "Team access: colleagues sign in with a password; list and revoke access from the bot too",
];

export function adminView() {
  const botUrl = telegramAdminUrl();
  const hasLegacyDraft = hasLocalOverride();

  // Header/footer point straight at the bot when it is configured; until the
  // owner fills in `telegramAdmin` they land here, where the next step is said.
  const botButton = botUrl
    ? `<a class="admin__btn admin__btn--primary" href="${attr(botUrl)}" target="_blank" rel="noopener">${icon("telegram")}<span>Open the admin bot</span></a>`
    : `<p class="admin__help">${icon("warning")} The bot username is not set on the site yet: add it to <code>js/config.js</code> (<code>telegramAdmin: "bot_name"</code> — without the @) and push. Then a direct button will appear here.</p>`;

  return {
    title: "Admin in Telegram — Cocktail Embassy",
    navTitle: "Admin bot",
    html: `
      <div class="admin admin--panel wrap">
        <header class="admin__shell-header">
          <div class="admin__shell-brand">
            <img src="assets/brand/ce-logo-chrome.png" alt="Cocktail Embassy" class="admin__logo">
            <div>
              <div class="admin__shell-title">Shop management</div>
              <div class="admin__mode-badge">● Telegram only</div>
            </div>
          </div>
          <div class="admin__shell-actions">
            <a href="#/" class="admin__btn admin__btn--default">Back to shop</a>
          </div>
        </header>

        <div class="admin__body">
          <section class="admin__section">
            <div class="admin__card" style="margin:0">
              <div class="admin__card-head">
                <h2 class="admin__card-title">${icon("telegram")} The admin panel moved to the Telegram bot</h2>
              </div>
              <div class="admin__card-body" style="display:grid;gap:14px">
                <p class="admin__help">
                  There is no web panel on the site any more: everything is managed in one
                  chat on your phone — no need to open the site and enter a password.
                  Open the bot, send <code>/start</code>, and use the buttons from there.
                </p>
                <ul class="admin__help" style="margin:0;padding-left:18px;display:grid;gap:6px">
                  ${BOT_CAPABILITIES.map((line) => `<li>${esc(line)}</li>`).join("")}
                </ul>
                <p class="admin__help">
                  Need access for a second person? They open the bot and enter the password
                  from the server variables (<code>ADMIN_PASSWORD</code>) once. The owner
                  (<code>ADMIN_ID</code>) is always allowed in without a password.
                </p>
                ${botButton}
                <p class="admin__help">
                  For bot edits to appear on the site, the running server address must be set
                  in <code>js/config.js</code> (<code>apiBase</code>). See the "Telegram back office"
                  section of the README.
                </p>
                ${
                  hasLegacyDraft
                    ? `<div class="admin__status-line">
                         ${icon("warning")}
                         <span>This browser still has drafts from the old web panel. They are no longer edited here.</span>
                         <button type="button" class="admin__btn admin__btn--default" data-clear-legacy>Clear old drafts</button>
                       </div>`
                    : ""
                }
              </div>
            </div>
          </section>
        </div>
      </div>`,
    mount(main) {
      main.querySelector("[data-clear-legacy]")?.addEventListener("click", () => {
        clearLocalOverride();
        logout();
        toast("Old drafts cleared in this browser");
        window.location.reload();
      });
    },
  };
}
