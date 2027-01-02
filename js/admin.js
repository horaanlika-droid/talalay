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
  "Товары и цены: название, описание, характеристики, фото, наличие, коллекция",
  "Коллекции: название, описание, обложка и порядок на сайте",
  "Сайт и тексты: бренд, объявления, бегущие строки, контакты, обложки и главный экран",
  "Заявки с сайта: приходят сообщением в бот, статус меняется одной кнопкой",
  "Доступ для команды: вход коллег по паролю, список и отзыв — тоже из бота",
];

export function adminView() {
  const botUrl = telegramAdminUrl();
  const hasLegacyDraft = hasLocalOverride();

  // Header/footer point straight at the bot when it is configured; until the
  // owner fills in `telegramAdmin` they land here, where the next step is said.
  const botButton = botUrl
    ? `<a class="admin__btn admin__btn--primary" href="${attr(botUrl)}" target="_blank" rel="noopener">${icon("telegram")}<span>Открыть админ-бота</span></a>`
    : `<p class="admin__help">${icon("warning")} Юзернейм бота ещё не указан на сайте: впишите его в <code>js/config.js</code> (<code>telegramAdmin: "имя_бота"</code> — без собаки) и запушьте. Тогда здесь появится кнопка прямого перехода.</p>`;

  return {
    title: "Админка в Telegram — Cocktail Embassy",
    navTitle: "Админ-бот",
    html: `
      <div class="admin admin--panel wrap">
        <header class="admin__shell-header">
          <div class="admin__shell-brand">
            <img src="assets/brand/ce-logo-chrome.png" alt="Cocktail Embassy" class="admin__logo">
            <div>
              <div class="admin__shell-title">Управление магазином</div>
              <div class="admin__mode-badge">● Теперь только в Telegram</div>
            </div>
          </div>
          <div class="admin__shell-actions">
            <a href="#/" class="admin__btn admin__btn--default">В магазин</a>
          </div>
        </header>

        <div class="admin__body">
          <section class="admin__section">
            <div class="admin__card" style="margin:0">
              <div class="admin__card-head">
                <h2 class="admin__card-title">${icon("telegram")} Админ-панель переехала в Telegram-бота</h2>
              </div>
              <div class="admin__card-body" style="display:grid;gap:14px">
                <p class="admin__help">
                  Веб-панели на сайте больше нет — так удобнее и безопаснее: не нужно
                  открывать сайт и вводить пароль, всё управление одним чатом в телефоне.
                  Откройте бота, пришлите <code>/start</code> — и дальше кнопки.
                </p>
                <ul class="admin__help" style="margin:0;padding-left:18px;display:grid;gap:6px">
                  ${BOT_CAPABILITIES.map((line) => `<li>${esc(line)}</li>`).join("")}
                </ul>
                <p class="admin__help">
                  Нужен доступ второму человеку? Он открывает бота и один раз вводит
                  пароль из переменных сервера (<code>ADMIN_PASSWORD</code>). Владелец
                  (<code>ADMIN_ID</code>) всегда внутри без пароля.
                </p>
                ${botButton}
                <p class="admin__help">
                  Чтобы правки бота появились на сайте, адрес запущенного сервера должен
                  быть указан в <code>js/config.js</code> (<code>apiBase</code>) — как это
                  сделать, расписано в README, раздел «The Telegram back office».
                </p>
                ${
                  hasLegacyDraft
                    ? `<div class="admin__status-line">
                         ${icon("warning")}
                         <span>В этом браузере остались правки старой веб-панели. Они больше не редактируются здесь</span>
                         <button type="button" class="admin__btn admin__btn--default" data-clear-legacy>Сбросить старые правки</button>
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
        toast("Старые правки в браузере сброшены");
        window.location.reload();
      });
    },
  };
}
