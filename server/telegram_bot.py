"""Telegram back office for Cocktail Embassy.

Everything the storefront shows — products, collections, hero slides,
contact details and copy — is edited here and served to the site via /api/content.

Run with the API (see main.py) or standalone: `python telegram_bot.py`.
"""
from __future__ import annotations

import asyncio
import hashlib
import hmac
import logging
import uuid
from typing import Any

from aiogram import Bot, Dispatcher, F, Router
from aiogram.enums import ChatAction
from aiogram.exceptions import TelegramBadRequest
from aiogram.filters import Command, CommandStart
from aiogram.fsm.context import FSMContext
from aiogram.fsm.state import State, StatesGroup
from aiogram.fsm.storage.memory import MemoryStorage
from aiogram.types import CallbackQuery, InlineKeyboardButton, InlineKeyboardMarkup, Message

import db
import settings as cfg

log = logging.getLogger("embassy.bot")

router = Router()

PAGE_SIZE = 6
CURRENCY_SYMBOLS = {"EUR": "€", "USD": "$", "AED": "AED ", "GBP": "£"}


def money(amount: float) -> str:
    currency = db.get_setting("currency", "EUR") or "EUR"
    symbol = CURRENCY_SYMBOLS.get(currency, f"{currency} ")
    value = f"{amount:,.2f}".rstrip("0").rstrip(".") if amount % 1 else f"{amount:,.0f}"
    return f"{symbol}{value}"


def kb(rows: list[list[tuple[str, str]]]) -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(
        inline_keyboard=[
            [InlineKeyboardButton(text=text, callback_data=data) for text, data in row] for row in rows
        ]
    )


def clip(value: str, limit: int = 40) -> str:
    value = (value or "").strip().replace("\n", " ")
    return value if len(value) <= limit else value[: limit - 1] + "…"


# --------------------------------------------------------------------- states
class EditText(StatesGroup):
    value = State()


class NewCategory(StatesGroup):
    name = State()


class NewEditorial(StatesGroup):
    name = State()


class NewProduct(StatesGroup):
    name = State()
    price = State()


class UploadPhoto(StatesGroup):
    photo = State()


class LinesInput(StatesGroup):
    bulk = State()


class Search(StatesGroup):
    query = State()


class AskPassword(StatesGroup):
    password = State()


class ChangePassword(StatesGroup):
    password = State()


# ----------------------------------------------------------------- middleware
def is_owner(user_id: int) -> bool:
    return bool(cfg.ADMIN_IDS) and user_id in cfg.ADMIN_IDS


def is_authorised(user_id: int) -> bool:
    """Owner IDs are always allowed; staff pass once they enter the password."""
    if is_owner(user_id):
        return True
    return db.is_staff(user_id)


def bot_password_configured() -> bool:
    """A staff password exists — set in the bot (owner-only screen) or via env."""
    stored = db.get_setting("_bot_admin_pw_hash", "")
    return bool(cfg.ADMIN_PASSWORD) or (isinstance(stored, str) and len(stored) == 64)


def bot_password_ok(raw: str) -> bool:
    clean = (raw or "").strip()
    if not clean:
        return False
    stored = db.get_setting("_bot_admin_pw_hash", "")
    if isinstance(stored, str) and len(stored) == 64:
        digest = hashlib.sha256(clean.encode("utf-8")).hexdigest()
        return hmac.compare_digest(digest, stored)
    if not cfg.ADMIN_PASSWORD:
        return False
    return hmac.compare_digest(clean.encode("utf-8"), cfg.ADMIN_PASSWORD.encode("utf-8"))


class AdminOnly:
    """Gate every update behind the owner ID list or the bot password."""

    async def __call__(self, handler, event, data):
        user = data.get("event_from_user")
        if user and is_authorised(user.id):
            return await handler(event, data)

        # Let the password step and the public commands through.
        fsm = data.get("state")
        if fsm is not None and await fsm.get_state() == AskPassword.password.state:
            return await handler(event, data)
        if isinstance(event, Message):
            command = (event.text or "").split()[0].split("@")[0].lower() if event.text else ""
            if command in ("/start", "/login", "/auth", "/cancel", "/id", "/logout"):
                return await handler(event, data)

        # Unauthenticated: offer the password screen.
        if isinstance(event, CallbackQuery):
            await event.answer("Password required", show_alert=True)
            await login_screen(event.message, event.from_user.id)
            return None
        if isinstance(event, Message):
            await login_screen(event, user.id if user else 0)
            return None
        return None


async def login_screen(target: Message, user_id: int) -> None:
    """Explain how to get in, without leaking the password."""
    if not bot_password_configured():
        text = (
            "🔒 This is a private back office.\n\n"
            f"Your Telegram ID: {user_id}\n\n"
            "No password is configured on the server yet. Ask the owner to set "
            "ADMIN_PASSWORD (or add your ID to ADMIN_ID) in the BotHost variables."
        )
        markup = None
    else:
        text = (
            "🔒 Cocktail Embassy — back office\n\n"
            "Send the admin password to continue.\n\n"
            f"Your Telegram ID: {user_id}"
        )
        markup = kb([[("🔑 Enter password", "auth:login")]])
    try:
        await target.answer(text, reply_markup=markup)
    except Exception:  # noqa: BLE001
        pass


# --------------------------------------------------------------------- menus
def main_menu_text() -> str:
    counts = db.request_counts()
    products = db.list_products()
    out_of_stock = sum(1 for p in products if not p["inStock"])
    return (
        "🏛  COCKTAIL EMBASSY — back office\n\n"
        f"Pieces: {len(products)}   ·   Collections: {len(db.list_categories())}\n"
        f"New requests: {counts['new']}   ·   Out of stock: {out_of_stock}\n\n"
        "Everything you change here appears on the website within seconds."
    )


def main_menu_kb() -> InlineKeyboardMarkup:
    counts = db.request_counts()
    return kb(
        [
            [("📦  Products", "prod:list:0"), ("🗂  Categories", "cat:list")],
            [("⚙️  Site & content", "set:menu"), (f"🧾  Requests · {counts['new']} new", "req:list:new:0")],
            [("📊  Overview", "stats"), ("❓  Help", "help")],
            [("🌐  Open storefront", "link:site")],
        ]
    )


async def show_main_menu(target: Message | CallbackQuery, state: FSMContext | None = None) -> None:
    if state:
        await state.clear()
    text, markup = main_menu_text(), main_menu_kb()
    if isinstance(target, CallbackQuery):
        await safe_edit(target.message, text, markup)
        await target.answer()
    else:
        await target.answer(text, reply_markup=markup)


async def safe_edit(message: Message, text: str, markup: InlineKeyboardMarkup | None = None) -> None:
    if not hasattr(message, "edit_text"):
        await message.answer(text, reply_markup=markup, disable_web_page_preview=True)
        return
    try:
        await message.edit_text(text, reply_markup=markup, disable_web_page_preview=True)
    except TelegramBadRequest as exc:
        if "message is not modified" in str(exc):
            return
        try:
            await message.answer(text, reply_markup=markup, disable_web_page_preview=True)
        except Exception:  # noqa: BLE001
            log.warning("Could not render message: %s", exc)


# ------------------------------------------------------------------ commands
@router.message(CommandStart())
async def start(message: Message, state: FSMContext) -> None:
    await show_main_menu(message, state)


@router.message(Command("menu", "admin"))
async def menu(message: Message, state: FSMContext) -> None:
    await show_main_menu(message, state)


@router.message(Command("id"))
async def whoami(message: Message) -> None:
    await message.answer(f"Your Telegram ID: {message.from_user.id}")


@router.message(Command("search", "find"))
async def cmd_search(message: Message, state: FSMContext) -> None:
    await state.set_state(Search.query)
    await message.answer(
        "🔍 Search the catalogue — send a name, article (e.g. AG0020), "
        "collection or word from the description. /cancel to abort."
    )


@router.message(Command("login", "auth"))
async def cmd_login(message: Message, state: FSMContext) -> None:
    if is_authorised(message.from_user.id):
        await show_main_menu(message, state)
        return
    await state.set_state(AskPassword.password)
    await message.answer("🔑 Send the admin password. /cancel to abort.")


@router.message(Command("logout"))
async def cmd_logout(message: Message, state: FSMContext) -> None:
    await state.clear()
    if is_owner(message.from_user.id):
        await message.answer("You are the owner — access is granted by ADMIN_ID and cannot be logged out.")
        return
    db.revoke_staff(message.from_user.id)
    await message.answer("Logged out. Send /login to sign in again.")


@router.message(Command("cancel"))
async def cancel(message: Message, state: FSMContext) -> None:
    await state.clear()
    await message.answer("Cancelled.", reply_markup=main_menu_kb())


@router.callback_query(F.data == "menu")
async def cb_menu(call: CallbackQuery, state: FSMContext) -> None:
    await show_main_menu(call, state)


@router.callback_query(F.data == "auth:login")
async def cb_login(call: CallbackQuery, state: FSMContext) -> None:
    await state.set_state(AskPassword.password)
    try:
        await call.message.edit_text("🔑 Send the admin password. /cancel to abort.")
    except TelegramBadRequest:
        await call.message.answer("🔑 Send the admin password. /cancel to abort.")
    await call.answer()


@router.callback_query(F.data == "help")
async def cb_help(call: CallbackQuery) -> None:
    await safe_edit(
        call.message,
        "How this works\n\n"
        "• Products — add pieces, change price, copy, specs (Code, Height…), photos, stock, "
        "coming-soon flag and collection. Use 🔍 Search (or /search) to jump to a piece; "
        "⬆️/⬇️ move it in the catalogue order.\n"
        "• Categories — the shop collections: name, blurb, cover photo and order.\n"
        "• Editorial collections — story pages (name, subtitle, description, picture, order).\n"
        "• Site & content — brand, announcement, running lines, hero slides (piece, copy and "
        "cover/portrait photos), editorial collections, site-wide covers, contacts, delivery & payment, shipping.\n"
        "• Requests — every request sent from the website lands here.\n\n"
        "A photo sent to a product becomes its catalogue image. The first photo is the cover; "
        "send the photo with the caption “cover” to put a new one first.\n\n"
        "Access: the owner (ADMIN_ID) is always signed in and can change the staff password under "
        "Site & content → Staff access. Anyone else enters the password once and stays "
        f"signed in for {cfg.AUTH_TTL_HOURS} hours.\n\n"
        "Commands: /menu · /search · /login · /logout · /cancel · /id",
        kb([[("⬅️  Back", "menu")]]),
    )
    await call.answer()


@router.callback_query(F.data == "stats")
async def cb_stats(call: CallbackQuery) -> None:
    products = db.list_products()
    counts = db.request_counts()
    recent = db.list_requests("all", 3)
    lines = [
        "📊  Overview\n",
        f"Pieces: {len(products)}   ·   In stock: {sum(1 for p in products if p['inStock'])}",
        f"Featured: {sum(1 for p in products if p['featured'])}   ·   Collections: {len(db.list_categories())}",
        f"Requests — new: {counts['new']} · in progress: {counts['processing']} · done: {counts['done']}\n",
    ]
    if recent:
        lines.append("Latest:")
        for r in recent:
            lines.append(f"• {r['reference']} · {clip(r['name'], 22)} · {money(r['total'])} · {r['status']}")
    await safe_edit(call.message, "\n".join(lines), kb([[("⬅️  Back", "menu")]]))
    await call.answer()


@router.callback_query(F.data == "link:site")
async def cb_site(call: CallbackQuery) -> None:
    if cfg.STOREFRONT_URL:
        await call.message.answer(f"Storefront: {cfg.STOREFRONT_URL}")
    else:
        await call.message.answer("Set STOREFRONT_URL in the server environment to show the link here.")
    await call.answer()


# ------------------------------------------------------------------- products
def products_list(page: int = 0) -> tuple[str, InlineKeyboardMarkup]:
    products = db.list_products()
    pages = max(1, (len(products) + PAGE_SIZE - 1) // PAGE_SIZE)
    page = max(0, min(page, pages - 1))
    chunk = products[page * PAGE_SIZE : (page + 1) * PAGE_SIZE]
    rows: list[list[tuple[str, str]]] = []
    for p in chunk:
        flag = "" if p["inStock"] else " · out"
        star = "★ " if p["featured"] else ""
        rows.append([(f"{star}{clip(p['name'], 26)} — {money(p['price'])}{flag}", f"prod:view:{p['slug']}")])
    nav = []
    if pages > 1:
        nav.append(("◀️", f"prod:list:{max(0, page - 1)}"))
        nav.append((f"{page + 1}/{pages}", "noop"))
        nav.append(("▶️", f"prod:list:{min(pages - 1, page + 1)}"))
    rows.append([("➕  New piece", "prod:new"), ("🔍  Search", "prod:search")])
    if nav:
        rows.append(nav)
    rows.append([("⬅️  Menu", "menu")])
    text = f"📦  Products ({len(products)})\n\nTap a piece to edit it."
    if not chunk:
        text = "📦  Products\n\nNo pieces yet. Add the first one below."
    return text, kb(rows)


@router.callback_query(F.data == "noop")
async def cb_noop(call: CallbackQuery) -> None:
    await call.answer()


@router.callback_query(F.data.startswith("prod:list:"))
async def cb_products(call: CallbackQuery) -> None:
    page = int(call.data.split(":")[2])
    text, markup = products_list(page)
    await safe_edit(call.message, text, markup)
    await call.answer()


@router.callback_query(F.data == "prod:search")
async def cb_product_search(call: CallbackQuery, state: FSMContext) -> None:
    await state.set_state(Search.query)
    await call.message.answer(
        "🔍 Search the catalogue — send a name, article (e.g. AG0020), "
        "collection or word from the description. /cancel to abort."
    )
    await call.answer()


@router.message(Search.query, F.text)
async def handle_product_search(message: Message, state: FSMContext) -> None:
    query = (message.text or "").strip().lower()
    await state.clear()
    if not query:
        await message.answer("Send a search word.", reply_markup=main_menu_kb())
        return

    def matches(product: dict) -> bool:
        haystack = " ".join(
            str(product.get(key, ""))
            for key in ("name", "subtitle", "description", "volume", "badge", "slug", "categorySlug")
        )
        specs = product.get("specs") or {}
        haystack += " " + " ".join(f"{k} {v}" for k, v in specs.items())
        return query in haystack.lower()

    found = [prod for prod in db.list_products() if matches(prod)]
    rows = [
        [(f"{clip(prod['name'], 30)} — {money(prod['price'])}", f"prod:view:{prod['slug']}")]
        for prod in found[:12]
    ]
    rows.append([("📦 All products", "prod:list:0"), ("⬅️ Menu", "menu")])
    if found:
        text = f"🔍 {len(found)} match(es) for “{clip(query, 40)}”"
    else:
        text = f"🔍 Nothing found for “{clip(query, 40)}”. Try a shorter word or an article like AG0020."
    await message.answer(text, reply_markup=kb(rows))


@router.callback_query(F.data.startswith("prod:view:"))
async def cb_product(call: CallbackQuery) -> None:
    slug = call.data.split(":", 2)[2]
    await render_product(call.message, slug)
    await call.answer()


async def render_product(message: Message, slug: str) -> None:
    p = db.get_product(slug)
    if not p:
        await safe_edit(message, "That piece no longer exists.", kb([[("⬅️  Products", "prod:list:0")]]))
        return
    category = next((c["name"] for c in db.list_categories() if c["slug"] == p["categorySlug"]), "—")
    text = (
        f"📦  {p['name']}\n"
        f"{p['subtitle'] or '—'}\n\n"
        f"Price: {money(p['price'])}\n"
        f"Volume: {p['volume'] or '—'}\n"
        f"Collection: {category}\n"
        f"Badge: {p['badge'] or '—'}\n"
        f"Featured: {'yes' if p['featured'] else 'no'}   ·   In stock: {'yes' if p['inStock'] else 'no'}   ·   Coming soon: {'yes' if p.get('comingSoon') else 'no'}\n"
        f"Specs: {len(p.get('specs') or {})}   ·   Photos: {len(p['images'])}\n\n"
        f"{clip(p['description'], 260) or 'No description yet.'}\n\n"
        f"Slug: /{p['slug']}"
    )
    markup = kb(
        [
            [("✏️ Name", f"prod:edit:{slug}:name"), ("💶 Price", f"prod:edit:{slug}:price")],
            [("📝 Subtitle", f"prod:edit:{slug}:subtitle"), ("📐 Volume", f"prod:edit:{slug}:volume")],
            [("📄 Description", f"prod:edit:{slug}:description"), ("🏷 Badge", f"prod:edit:{slug}:badge")],
            [("🗂 Category", f"prod:cat:{slug}")],
            [
                ("🧩 Specs", f"spec:view:{slug}"),
                (
                    ("🆕 Coming soon: on" if p.get("comingSoon") else "Coming soon: off"),
                    f"prod:toggle:{slug}:coming_soon",
                ),
            ],
            [("⬆️ Earlier in catalogue", f"prod:move:{slug}:up"), ("⬇️ Later", f"prod:move:{slug}:down")],
            [
                (
                    ("⭐ Featured: on" if p["featured"] else "☆ Featured: off"),
                    f"prod:toggle:{slug}:featured",
                ),
                (
                    ("✅ In stock" if p["inStock"] else "⛔️ Out of stock"),
                    f"prod:toggle:{slug}:in_stock",
                ),
            ],
            [(f"🖼 Photos · {len(p['images'])}", f"prod:img:{slug}")],
            [("🗑 Delete", f"prod:del:{slug}"), ("⬅️ Products", "prod:list:0")],
        ]
    )
    await safe_edit(message, text, markup)


@router.callback_query(F.data.startswith("prod:toggle:"))
async def cb_product_toggle(call: CallbackQuery) -> None:
    _, _, slug, field = call.data.split(":")
    p = db.get_product(slug)
    if p:
        current = {
            "featured": p["featured"],
            "in_stock": p["inStock"],
            "coming_soon": bool(p.get("comingSoon")),
        }
        if field in current:
            db.set_product_field(slug, field, not current[field])
            await render_product(call.message, slug)
    await call.answer("Updated")


def _move_item(items: list[dict], slug: str, delta: int, apply_sort) -> bool:
    """Swap an item with its neighbour and rewrite the sort ladder (10, 20, 30…)."""
    slugs = [item["slug"] for item in items]
    if slug not in slugs:
        return False
    index = slugs.index(slug)
    target = index + delta
    if not (0 <= target < len(items)):
        return False
    reordered = list(items)
    reordered[index], reordered[target] = reordered[target], reordered[index]
    for position, item in enumerate(reordered):
        apply_sort(item["slug"], (position + 1) * 10)
    return True


@router.callback_query(F.data.startswith("prod:move:"))
async def cb_product_move(call: CallbackQuery) -> None:
    _, _, slug, direction = call.data.split(":")
    moved = _move_item(
        db.list_products(),
        slug,
        -1 if direction == "up" else 1,
        lambda s, v: db.set_product_field(s, "sort", v),
    )
    if moved:
        await render_product(call.message, slug)
        await call.answer("Moved")
    else:
        await call.answer("Already at the edge")


@router.callback_query(F.data.startswith("prod:del:"))
async def cb_product_delete(call: CallbackQuery) -> None:
    parts = call.data.split(":")
    slug = parts[2]
    if len(parts) == 3:
        p = db.get_product(slug)
        if not p:
            await call.answer("Already deleted", show_alert=True)
            return
        await safe_edit(
            call.message,
            f"Delete “{p['name']}”?\n\nThis removes it from the website. Photos stay in /media.",
            kb([[("Yes, delete", f"prod:del:yes:{slug}"), ("Cancel", f"prod:view:{slug}")]]),
        )
        await call.answer()
        return
    db.delete_product(slug)
    text, markup = products_list(0)
    await safe_edit(call.message, "Deleted.\n\n" + text, markup)
    await call.answer("Deleted")


@router.callback_query(F.data.startswith("prod:edit:"))
async def cb_product_edit(call: CallbackQuery, state: FSMContext) -> None:
    _, _, slug, field = call.data.split(":")
    p = db.get_product(slug)
    if not p:
        await call.answer("Not found", show_alert=True)
        return
    labels = {
        "name": ("Name", p["name"], "Send the new name."),
        "subtitle": ("Subtitle", p["subtitle"], "Example: Hand-Blown Crystal · 210 ml"),
        "description": ("Description", p["description"], "Send the catalogue description."),
        "price": ("Price", str(p["price"]), "Send a number, e.g. 42"),
        "volume": ("Volume", p["volume"], "Example: 210 ml or 15 / 30 ml"),
        "badge": ("Badge", p["badge"], "Example: New · Signature · Trade — or “-” to clear."),
    }
    title, current, hint = labels[field]
    await state.set_state(EditText.value)
    await state.update_data(kind="product", slug=slug, field=field)
    await call.message.answer(
        f"✏️ {title}\n\nCurrent: {current or '—'}\n\n{hint}\n\nSend /cancel to abort.",
    )
    await call.answer()


@router.callback_query(F.data.startswith("prod:cat:set:"))
async def cb_product_category_set(call: CallbackQuery) -> None:
    _, _, _, slug, category = call.data.split(":")
    db.set_product_field(slug, "category_slug", category)
    await render_product(call.message, slug)
    await call.answer("Category updated")


# --------------------------------------------------------------------- specs
async def render_specs(message: Message, slug: str) -> None:
    p = db.get_product(slug)
    if not p:
        await safe_edit(message, "That piece no longer exists.", kb([[("⬅️  Products", "prod:list:0")]]))
        return
    specs = p.get("specs") or {}
    lines = [f"🧩  Specs — {p['name']}", ""]
    if specs:
        lines += [f"• {key}: {value}" for key, value in specs.items()]
    else:
        lines.append("No specs yet — paste them below (one “Key: value” per line).")
    rows: list[list[tuple[str, str]]] = []
    for index, (key, value) in enumerate(specs.items()):
        rows.append(
            [
                (f"✏️ {clip(str(key), 22)} · {clip(str(value), 22)}", f"spec:edit:{slug}:{index}"),
                ("🗑", f"spec:del:{slug}:{index}"),
            ]
        )
    rows.append([("📄 Paste all specs", f"spec:all:{slug}")])
    rows.append([("⬅️ Back to piece", f"prod:view:{slug}")])
    await safe_edit(message, "\n".join(lines), kb(rows))


@router.callback_query(F.data.startswith("spec:view:"))
async def cb_specs_view(call: CallbackQuery) -> None:
    await render_specs(call.message, call.data.split(":", 2)[2])
    await call.answer()


@router.callback_query(F.data.startswith("spec:edit:"))
async def cb_spec_edit(call: CallbackQuery, state: FSMContext) -> None:
    _, _, slug, index_raw = call.data.split(":")
    p = db.get_product(slug)
    keys = list((p.get("specs") or {}).keys()) if p else []
    index = int(index_raw)
    if not p or not (0 <= index < len(keys)):
        await call.answer("Spec not found", show_alert=True)
        return
    key = keys[index]
    await state.set_state(EditText.value)
    await state.update_data(kind="spec", slug=slug, field=key)
    await call.message.answer(
        f"✏️ {key}\n\nCurrent: {p['specs'][key]}\n\nSend the new value — or “-” to remove it. /cancel to abort."
    )
    await call.answer()


@router.callback_query(F.data.startswith("spec:del:"))
async def cb_spec_delete(call: CallbackQuery) -> None:
    _, _, slug, index_raw = call.data.split(":")
    p = db.get_product(slug)
    if p:
        specs = dict(p.get("specs") or {})
        keys = list(specs.keys())
        index = int(index_raw)
        if 0 <= index < len(keys):
            del specs[keys[index]]
            db.set_product_field(slug, "specs", specs)
            await call.answer("Spec removed")
        else:
            await call.answer("Already removed")
        await render_specs(call.message, slug)
        return
    await call.answer("Not found", show_alert=True)


@router.callback_query(F.data.startswith("spec:all:"))
async def cb_specs_all(call: CallbackQuery, state: FSMContext) -> None:
    slug = call.data.split(":", 2)[2]
    await state.set_state(EditText.value)
    await state.update_data(kind="specs", slug=slug, field="all")
    await call.message.answer(
        "📄 Paste the specs, one per line as “Key: value”:\n"
        "Capacity: 300 ml\nHeight: 100 mm\nCode: AG0021\n\n/cancel to abort."
    )
    await call.answer()


@router.callback_query(F.data.startswith("prod:cat:"))
async def cb_product_category(call: CallbackQuery) -> None:
    slug = call.data.split(":", 2)[2]
    p = db.get_product(slug)
    if not p:
        await call.answer("Not found", show_alert=True)
        return
    rows = [
        [(("✅ " if c["slug"] == p["categorySlug"] else "") + c["name"], f"prod:cat:set:{slug}:{c['slug']}")]
        for c in db.list_categories()
    ]
    rows.append([("⬅️ Back", f"prod:view:{slug}")])
    await safe_edit(call.message, f"🗂 Category for {p['name']}", kb(rows))
    await call.answer()






@router.callback_query(F.data.startswith("prod:img:add:"))
async def cb_product_image_add(call: CallbackQuery, state: FSMContext) -> None:
    slug = call.data.split(":", 3)[3]
    await state.set_state(UploadPhoto.photo)
    await state.update_data(kind="product", slug=slug)
    await call.message.answer("📷 Send the photo now (a photo or an image file). /cancel to abort.")
    await call.answer()


@router.callback_query(F.data.startswith("prod:img:del:"))
async def cb_product_image_delete(call: CallbackQuery) -> None:
    _, _, _, slug, index = call.data.split(":")
    p = db.get_product(slug)
    if p:
        images = p["images"]
        idx = int(index)
        if 0 <= idx < len(images):
            images.pop(idx)
            db.set_product_images(slug, images)
            await call.answer("Photo removed")
        else:
            await call.answer("Already removed")
        await render_product_images(call.message, slug)
        return
    await call.answer("Not found", show_alert=True)


async def render_product_images(message: Message, slug: str) -> None:
    p = db.get_product(slug)
    if not p:
        await safe_edit(message, "That piece no longer exists.", kb([[("⬅️  Products", "prod:list:0")]]))
        return
    rows: list[list[tuple[str, str]]] = [[("➕  Upload photo", f"prod:img:add:{slug}")]]
    for index, image in enumerate(p["images"]):
        label = f"{'🖼 Cover' if index == 0 else f'🖼 Photo {index + 1}'} — {image.split('/')[-1][:18]}"
        rows.append([(label, "noop"), ("🗑", f"prod:img:del:{slug}:{index}")])
    rows.append([("⬅️ Back", f"prod:view:{slug}")])
    text = (
        f"🖼 Photos — {p['name']}\n\n"
        f"{len(p['images'])} uploaded. The first photo is the cover on the site.\n\n"
        "Send a photo (or an image file) to add it — with the caption “cover” it goes first."
    )
    await safe_edit(message, text, kb(rows))


@router.callback_query(F.data.startswith("prod:img:"))
async def cb_product_images(call: CallbackQuery) -> None:
    await render_product_images(call.message, call.data.split(":", 2)[2])
    await call.answer()


@router.callback_query(F.data == "prod:new")
async def cb_product_new(call: CallbackQuery, state: FSMContext) -> None:
    await state.set_state(NewProduct.name)
    await call.message.answer("➕ New piece\n\n1/2 — Send the product name.")
    await call.answer()


# ------------------------------------------------------------------ categories
def categories_text_kb() -> tuple[str, InlineKeyboardMarkup]:
    categories = db.list_categories()
    rows: list[list[tuple[str, str]]] = []
    for c in categories:
        count = sum(1 for p in db.list_products() if p["categorySlug"] == c["slug"])
        rows.append([(f"{clip(c['name'], 22)} · {count}", f"cat:view:{c['slug']}")])
    rows.append([("➕  New category", "cat:new")])
    rows.append([("⬅️  Menu", "menu")])
    return (
        f"🗂  Categories ({len(categories)})\n\nThey appear as filters in the shop and on the home page.",
        kb(rows),
    )


@router.callback_query(F.data == "cat:list")
async def cb_categories(call: CallbackQuery) -> None:
    text, markup = categories_text_kb()
    await safe_edit(call.message, text, markup)
    await call.answer()


def category_text_kb(category: dict) -> tuple[str, InlineKeyboardMarkup]:
    slug = category["slug"]
    text = (
        f"🗂 {category['name']}\n\n"
        f"Blurb: {category['blurb'] or '—'}\n"
        f"Cover: {clip(category.get('cover') or '— (site folder photo)', 60)}\n"
        f"Slug: /{slug}"
    )
    markup = kb(
        [
            [("✏️ Name", f"cat:edit:{slug}:name"), ("📝 Blurb", f"cat:edit:{slug}:blurb")],
            [("🖼 Cover photo", f"cat:img:{slug}"), ("⬆️ Earlier", f"cat:move:{slug}:up")],
            [("⬇️ Later", f"cat:move:{slug}:down"), ("🗑 Delete", f"cat:del:{slug}")],
            [("⬅️ Categories", "cat:list")],
        ]
    )
    return text, markup


async def render_category(message: Message, slug: str) -> None:
    category = next((c for c in db.list_categories() if c["slug"] == slug), None)
    if not category:
        await safe_edit(message, "That category no longer exists.", kb([[("⬅️ Categories", "cat:list")]]))
        return
    text, markup = category_text_kb(category)
    await safe_edit(message, text, markup)


@router.callback_query(F.data.startswith("cat:view:"))
async def cb_category_view(call: CallbackQuery) -> None:
    await render_category(call.message, call.data.split(":", 2)[2])
    await call.answer()


@router.callback_query(F.data.startswith("cat:edit:"))
async def cb_category_edit(call: CallbackQuery, state: FSMContext) -> None:
    _, _, slug, field = call.data.split(":")
    await state.set_state(EditText.value)
    await state.update_data(kind="category", slug=slug, field=field)
    await call.message.answer("Send the new value. /cancel to abort.")
    await call.answer()


@router.callback_query(F.data.startswith("cat:img:"))
async def cb_category_image(call: CallbackQuery, state: FSMContext) -> None:
    slug = call.data.split(":", 2)[2]
    await state.set_state(UploadPhoto.photo)
    await state.update_data(kind="category", slug=slug)
    await call.message.answer("📷 Send the cover photo now (a photo or an image file). /cancel to abort.")
    await call.answer()


@router.callback_query(F.data.startswith("cat:move:"))
async def cb_category_move(call: CallbackQuery) -> None:
    _, _, slug, direction = call.data.split(":")
    categories = db.list_categories()

    def apply_sort(target_slug: str, value: int) -> None:
        category = next((c for c in categories if c["slug"] == target_slug), None)
        if category:
            db.upsert_category(
                slug=target_slug,
                name=category["name"],
                blurb=category.get("blurb", ""),
                sort=value,
                cover=category.get("cover", ""),
            )

    moved = _move_item(categories, slug, -1 if direction == "up" else 1, apply_sort)
    if moved:
        await render_category(call.message, slug)
        await call.answer("Moved")
    else:
        await call.answer("Already at the edge")


@router.callback_query(F.data.startswith("cat:del:"))
async def cb_category_delete(call: CallbackQuery) -> None:
    parts = call.data.split(":")
    if len(parts) == 3:
        slug = parts[2]
        category = next((c for c in db.list_categories() if c["slug"] == slug), None)
        if not category:
            await call.answer("Already deleted", show_alert=True)
            return
        await safe_edit(
            call.message,
            f"Delete “{category['name']}”?\n\nIts pieces stay in the shop without a collection.",
            kb([[("Yes, delete", f"cat:del:yes:{slug}"), ("Cancel", f"cat:view:{slug}")]]),
        )
        await call.answer()
        return
    db.delete_category(parts[3])
    text, markup = categories_text_kb()
    await safe_edit(call.message, "Deleted. Its pieces are now uncategorised.\n\n" + text, markup)
    await call.answer("Deleted")


@router.callback_query(F.data == "cat:new")
async def cb_category_new(call: CallbackQuery, state: FSMContext) -> None:
    await state.set_state(NewCategory.name)
    await call.message.answer("🗂 New category\n\nSend the name (e.g. Glassware).")
    await call.answer()


# ------------------------------------------------------- editorial collections
def editorial_text_kb() -> tuple[str, InlineKeyboardMarkup]:
    collections = db.list_collections()
    rows: list[list[tuple[str, str]]] = []
    for c in collections:
        rows.append([(f"{clip(c['name'], 30)}", f"ed:view:{c['slug']}")])
    rows.append([("➕  New editorial collection", "ed:new")])
    rows.append([("⬅️  Site & content", "set:menu")])
    text = (
        f"📚  Editorial collections ({len(collections)})\n\n"
        "Story-style collections shown on the storefront (name, subtitle, description and picture). "
        "Pieces are linked to them from the product card."
    )
    if not collections:
        text = (
            "📚  Editorial collections\n\nNone yet. Create the first one below."
        )
    return text, kb(rows)


@router.callback_query(F.data == "ed:list")
async def cb_editorial_list(call: CallbackQuery) -> None:
    text, markup = editorial_text_kb()
    await safe_edit(call.message, text, markup)
    await call.answer()


def editorial_view_kb(collection: dict) -> tuple[str, InlineKeyboardMarkup]:
    slug = collection["slug"]
    text = (
        f"📚  {collection['name']}\n\n"
        f"Subtitle: {collection.get('subtitle') or '—'}\n"
        f"Description: {clip(collection.get('description') or '—', 120)}\n"
        f"Picture: {clip(collection.get('image') or '— (none)', 60)}\n"
        f"Slug: /{slug}"
    )
    markup = kb(
        [
            [("✏️ Name", f"ed:edit:{slug}:name"), ("🔤 Subtitle", f"ed:edit:{slug}:subtitle")],
            [("📝 Description", f"ed:edit:{slug}:description"), ("🖼 Picture", f"ed:img:{slug}")],
            [("⬆️ Earlier", f"ed:move:{slug}:up"), ("⬇️ Later", f"ed:move:{slug}:down")],
            [("🗑 Delete", f"ed:del:{slug}")],
            [("⬅️ Editorial collections", "ed:list")],
        ]
    )
    return text, markup


async def render_editorial(message: Message, slug: str) -> None:
    collection = next((c for c in db.list_collections() if c["slug"] == slug), None)
    if not collection:
        await safe_edit(message, "That collection no longer exists.", kb([[("⬅️ Editorial collections", "ed:list")]]))
        return
    text, markup = editorial_view_kb(collection)
    await safe_edit(message, text, markup)


@router.callback_query(F.data.startswith("ed:view:"))
async def cb_editorial_view(call: CallbackQuery) -> None:
    await render_editorial(call.message, call.data.split(":", 2)[2])
    await call.answer()


@router.callback_query(F.data.startswith("ed:edit:"))
async def cb_editorial_edit(call: CallbackQuery, state: FSMContext) -> None:
    _, _, slug, field = call.data.split(":")
    await state.set_state(EditText.value)
    await state.update_data(kind="editorial", slug=slug, field=field)
    await call.message.answer("Send the new value. /cancel to abort.")
    await call.answer()


@router.callback_query(F.data.startswith("ed:img:"))
async def cb_editorial_image(call: CallbackQuery, state: FSMContext) -> None:
    slug = call.data.split(":", 2)[2]
    await state.set_state(UploadPhoto.photo)
    await state.update_data(kind="editorial", slug=slug)
    await call.message.answer("📷 Send the picture now (a photo or an image file). /cancel to abort.")
    await call.answer()


@router.callback_query(F.data.startswith("ed:move:"))
async def cb_editorial_move(call: CallbackQuery) -> None:
    _, _, slug, direction = call.data.split(":")
    collections = db.list_collections()

    def apply_sort(target_slug: str, value: int) -> None:
        c = next((x for x in collections if x["slug"] == target_slug), None)
        if c:
            db.upsert_collection(
                slug=target_slug,
                name=c["name"],
                subtitle=c.get("subtitle", ""),
                description=c.get("description", ""),
                image=c.get("image", ""),
                sort=value,
            )

    if _move_item(collections, slug, -1 if direction == "up" else 1, apply_sort):
        await render_editorial(call.message, slug)
        await call.answer("Moved")
    else:
        await call.answer("Already at the edge")


@router.callback_query(F.data.startswith("ed:del:"))
async def cb_editorial_delete(call: CallbackQuery) -> None:
    parts = call.data.split(":")
    if len(parts) == 3:
        slug = parts[2]
        collection = next((c for c in db.list_collections() if c["slug"] == slug), None)
        if not collection:
            await call.answer("Already deleted", show_alert=True)
            return
        await safe_edit(
            call.message,
            f"Delete “{collection['name']}”?\n\nIts pieces stay in the shop; only the editorial page is removed.",
            kb([[("Yes, delete", f"ed:del:yes:{slug}"), ("Cancel", f"ed:view:{slug}")]]),
        )
        await call.answer()
        return
    db.delete_collection(parts[3])
    text, markup = editorial_text_kb()
    await safe_edit(call.message, "Deleted.\n\n" + text, markup)
    await call.answer("Deleted")


@router.callback_query(F.data == "ed:new")
async def cb_editorial_new(call: CallbackQuery, state: FSMContext) -> None:
    await state.set_state(NewEditorial.name)
    await call.message.answer("📚 New editorial collection\n\nSend the name (e.g. Acids & Essentials).")
    await call.answer()


@router.message(NewEditorial.name, F.text)
async def handle_new_editorial(message: Message, state: FSMContext) -> None:
    name = (message.text or "").strip()
    if not name:
        await message.answer("Send a name.")
        return
    await state.clear()
    slug = db.unique_slug("collections", db.slugify(name))
    db.upsert_collection(slug=slug, name=name, sort=db.next_sort("collection"))
    text, markup = editorial_view_kb(next(c for c in db.list_collections() if c["slug"] == slug))
    await message.answer(f"Collection “{name}” created. Add a subtitle, description and picture.\n\n" + text, reply_markup=markup)


# -------------------------------------------------------------------- settings
SETTING_FIELDS = [
    ("brand", "Brand name", "brand"),
    ("tagline", "Tagline", "tagline"),
    ("announcement", "Announcement bar", "announcement"),
    ("about", "About paragraph", "about"),
    ("priceNote", "Price note", "priceNote"),
    ("requestNote", "Request note", "requestNote"),
    ("shippingNote", "Shipping note", "shippingNote"),
    ("returnsNote", "Returns note", "returnsNote"),
    ("currency", "Currency (EUR/USD/AED)", "currency"),
    ("locale", "Locale (en-AE)", "locale"),
    ("freeShippingFrom", "Free shipping from", "freeShippingFrom"),
    ("shippingCost", "Shipping cost", "shippingCost"),
]

CONTACT_FIELDS = [
    ("contacts.email", "Email", "email"),
    ("contacts.phone", "Phone", "phone"),
    ("contacts.instagram", "Instagram URL", "instagram"),
    ("contacts.telegram", "Telegram URL", "telegram"),
    ("contacts.whatsapp", "WhatsApp link", "whatsapp"),
    ("contacts.address", "Address", "address"),
    ("contacts.hours", "Opening hours", "hours"),
]


def settings_kb() -> InlineKeyboardMarkup:
    rows = [[(label, f"set:edit:{key}")] for key, label, _ in SETTING_FIELDS]
    rows.insert(0, [("📇  Contacts", "set:contacts"), ("🖼  Hero slides", "set:hero")])
    rows.insert(0, [("📣  Running lines", "set:lines")])
    rows.append([("📚  Editorial collections", "ed:list"), ("🖼  Site covers", "set:covers")])
    rows.append([("🚚  Delivery & payment", "set:methods")])
    rows.append([("👥  Staff access", "set:staff")])
    rows.append([("⬅️  Menu", "menu")])
    return kb(rows)


@router.callback_query(F.data == "set:menu")
async def cb_settings(call: CallbackQuery) -> None:
    s = db.all_settings()
    text = (
        "⚙️  Site & content\n\n"
        f"Brand: {s['brand']}\n"
        f"Tagline: {clip(s['tagline'], 60)}\n"
        f"Announcement: {clip(s['announcement'], 60) or '—'}\n"
        f"Currency: {s['currency']}   ·   Locale: {s['locale']}\n"
        f"Hero slides: {len(s.get('hero') or [])}\n"
        f"Free shipping from: {money(float(s.get('freeShippingFrom') or 0))}   ·   Shipping: {money(float(s.get('shippingCost') or 0))}\n"
        f"Site covers: {len(s.get('covers') or {})}   ·   Delivery: {len(s.get('deliveryMethods') or [])}   ·   Payment: {len(s.get('paymentMethods') or [])}\n"
        f"Running lines: {len(s.get('ticker') or [])} ticker · {len(s.get('marquee') or [])} marquee\n"
        f"Email: {s.get('contacts', {}).get('email') or '—'}\n\n"
        "Tap a field to change it."
    )
    await safe_edit(call.message, text, settings_kb())
    await call.answer()


def staff_text_kb(user_id: int = 0) -> tuple[str, InlineKeyboardMarkup]:
    staff = db.list_staff()
    owners = ", ".join(str(i) for i in cfg.ADMIN_IDS) or "—"
    lines = [
        "👥  Staff access\n",
        f"Owner (always allowed): {owners}",
        f"Password: {'configured ✅' if bot_password_configured() else 'not set ⚠️'}",
        f"Session length: {cfg.AUTH_TTL_HOURS} h\n",
    ]
    rows: list[list[tuple[str, str]]] = []
    if staff:
        lines.append("Signed in with the password:")
        for member in staff:
            name = member["full_name"] or member["username"] or str(member["user_id"])
            lines.append(f"• {clip(name, 28)} · {member['user_id']}")
            rows.append([(f"❌ Revoke {clip(name, 22)}", f"set:staff:revoke:{member['user_id']}")])
    else:
        lines.append("Nobody has signed in with the password yet.")
    if is_owner(user_id):
        rows.append([("🔑 Change staff password", "set:pwchange")])
    rows.append([("⬅️ Back", "set:menu")])
    lines.append(
        "\nThe owner can change the password right here. The first password comes from "
        "ADMIN_PASSWORD in the server variables; one set in the bot overrides it."
    )
    return "\n".join(lines), kb(rows)


@router.callback_query(F.data == "set:staff")
async def cb_settings_staff(call: CallbackQuery) -> None:
    text, markup = staff_text_kb(call.from_user.id if call.from_user else 0)
    await safe_edit(call.message, text, markup)
    await call.answer()


@router.callback_query(F.data.startswith("set:staff:revoke:"))
async def cb_settings_staff_revoke(call: CallbackQuery) -> None:
    user_id = int(call.data.split(":")[3])
    db.revoke_staff(user_id)
    text, markup = staff_text_kb()
    await safe_edit(call.message, text, markup)
    await call.answer("Access revoked")


@router.callback_query(F.data == "set:pwchange")
async def cb_staff_pwchange(call: CallbackQuery, state: FSMContext) -> None:
    if not call.from_user or not is_owner(call.from_user.id):
        await call.answer("Only the owner can change the staff password.", show_alert=True)
        return
    await state.set_state(ChangePassword.password)
    await call.message.answer(
        "🔑 Send the new staff password (at least 4 characters).\n\n"
        "It stays visible in this chat history, so pick it carefully — /cancel to abort."
    )
    await call.answer()


@router.callback_query(F.data == "set:contacts")
async def cb_settings_contacts(call: CallbackQuery) -> None:
    contacts = db.get_setting("contacts", {}) or {}
    rows = [[(f"{label}: {clip(str(contacts.get(key, '')), 26) or '—'}", f"set:edit:{path}")] for path, label, key in CONTACT_FIELDS]
    rows.append([("⬅️ Back", "set:menu")])
    await safe_edit(call.message, "📇 Contacts\n\nShown in the footer, on the About page and in the request emails.", kb(rows))
    await call.answer()


@router.callback_query(F.data.startswith("set:edit:"))
async def cb_settings_edit(call: CallbackQuery, state: FSMContext) -> None:
    key = call.data.split(":", 2)[2]
    current: Any = db.get_setting("contacts", {}) if key.startswith("contacts.") else None
    if current is not None:
        current = current.get(key.split(".", 1)[1], "")
    else:
        current = db.get_setting(key, "")
    if isinstance(current, (list, dict)):
        current = ""
    await state.set_state(EditText.value)
    await state.update_data(kind="setting", field=key)
    await call.message.answer(
        f"⚙️ {key}\n\nCurrent: {clip(str(current), 400) or '—'}\n\nSend the new value. /cancel to abort."
    )
    await call.answer()

# --------------------------------------------------------------- site covers
SITE_COVERS = [
    ("homeCraft", "Home craft block"),
    ("infoBanner", "Info banner"),
    ("infoStory", "Info story split"),
    ("ogShare", "Share image (og:image)"),
    ("announcementImage", "Announcement picture"),
]


def covers_text_kb() -> tuple[str, InlineKeyboardMarkup]:
    covers = db.get_setting("covers", {}) or {}
    rows = [
        [(f"{label}: {clip(str(covers.get(key) or '—'), 30)}", f"cov:up:{key}")]
        for key, label in SITE_COVERS
    ]
    rows.append([("⬅️ Back", "set:menu")])
    return (
        "🖼  Site covers\n\nA photo uploaded here replaces that picture on the website.",
        kb(rows),
    )


@router.callback_query(F.data == "set:covers")
async def cb_site_covers(call: CallbackQuery) -> None:
    text, markup = covers_text_kb()
    await safe_edit(call.message, text, markup)
    await call.answer()


@router.callback_query(F.data.startswith("cov:up:"))
async def cb_cover_upload(call: CallbackQuery, state: FSMContext) -> None:
    key = call.data.split(":", 2)[2]
    label = next((label for cover_key, label in SITE_COVERS if cover_key == key), key)
    await state.set_state(UploadPhoto.photo)
    await state.update_data(kind="cover", coverKey=key)
    await call.message.answer(f"🖼 {label} — send the photo now. /cancel to abort.")
    await call.answer()


# ------------------------------------------------------------ delivery/payment
METHOD_LABELS = {
    "deliveryMethods": ("🚚 Delivery methods", "Name | Note | Fee (number)"),
    "paymentMethods": ("💳 Payment methods", "Name | Note"),
}


def methods_text_kb(kind: str) -> tuple[str, InlineKeyboardMarkup]:
    title, fmt = METHOD_LABELS[kind]
    items = db.get_setting(kind, []) or []
    lines = [f"{title} ({len(items)})", ""]
    for index, method in enumerate(items, 1):
        if kind == "deliveryMethods":
            lines.append(
                f"{index}. {clip(str(method.get('name', '')), 30)} — "
                f"{clip(str(method.get('note', '')), 30)} — {money(float(method.get('fee') or 0))}"
            )
        else:
            lines.append(
                f"{index}. {clip(str(method.get('name', '')), 30)} — {clip(str(method.get('note', '')), 40)}"
            )
    if not items:
        lines.append("(empty — the house list is showing)")
    lines.append(f"\nPaste format, one method per line:\n{fmt}")
    return (
        "\n".join(lines),
        kb(
            [
                [("📄 Paste whole list", f"met:all:{kind}")],
                [("♻️ House copy", f"met:reset:{kind}")],
                [("⬅️ Delivery & payment", "set:methods")],
            ]
        ),
    )


@router.callback_query(F.data == "set:methods")
async def cb_methods_menu(call: CallbackQuery) -> None:
    rows = [
        [(f"{METHOD_LABELS[kind][0]} · {len(db.get_setting(kind, []) or [])}", f"met:view:{kind}")]
        for kind in METHOD_LABELS
    ]
    rows.append([("⬅️ Back", "set:menu")])
    await safe_edit(call.message, "🚚💳 Delivery & payment\n\nShown in the request form on the website.", kb(rows))
    await call.answer()


@router.callback_query(F.data.startswith("met:view:"))
async def cb_methods_view(call: CallbackQuery) -> None:
    kind = call.data.split(":", 2)[2]
    if kind not in METHOD_LABELS:
        await call.answer("Unknown list", show_alert=True)
        return
    text, markup = methods_text_kb(kind)
    await safe_edit(call.message, text, markup)
    await call.answer()


@router.callback_query(F.data.startswith("met:all:"))
async def cb_methods_all(call: CallbackQuery, state: FSMContext) -> None:
    kind = call.data.split(":", 2)[2]
    if kind not in METHOD_LABELS:
        await call.answer("Unknown list", show_alert=True)
        return
    title, fmt = METHOD_LABELS[kind]
    await state.set_state(EditText.value)
    await state.update_data(kind="methods", field=kind)
    await call.message.answer(f"📄 Paste the whole {title.lower()}, one per line:\n{fmt}\n\n/cancel to abort.")
    await call.answer()


@router.callback_query(F.data.startswith("met:reset:"))
async def cb_methods_reset(call: CallbackQuery) -> None:
    kind = call.data.split(":", 2)[2]
    if kind in METHOD_LABELS:
        db.set_setting(kind, list(db.DEFAULT_SETTINGS.get(kind, [])))
        await call.answer("House copy restored")
    text, markup = methods_text_kb(kind) if kind in METHOD_LABELS else ("Unknown list", kb([[("⬅️ Back", "set:menu")]]))
    await safe_edit(call.message, text, markup)



def hero_kb(slides: list[dict]) -> InlineKeyboardMarkup:
    rows: list[list[tuple[str, str]]] = []
    for index, slide in enumerate(slides):
        title = slide.get("title") or slide.get("productSlug") or f"Slide {index + 1}"
        rows.append([(f"{index + 1}. {clip(title, 28)}", f"set:hero:slide:{index}")])
    rows.append([("➕  Add slide", "set:hero:add"), ("🗑  Remove last", "set:hero:del")])
    rows.append([("⬅️ Back", "set:menu")])
    return kb(rows)


@router.callback_query(F.data == "set:hero")
async def cb_hero(call: CallbackQuery) -> None:
    slides = db.get_setting("hero", []) or []
    text = (
        "🖼  Hero slides\n\n"
        "The big rotating block on the home page. Each slide shows one piece, a huge headline and a short copy line.\n\n"
        f"Slides: {len(slides)}"
    )
    await safe_edit(call.message, text, hero_kb(slides))
    await call.answer()


async def render_hero_slide(message: Message, index: int) -> None:
    slides = db.get_setting("hero", []) or []
    if not (0 <= index < len(slides)):
        await safe_edit(message, "Slide not found.", kb([[("⬅️ Slides", "set:hero")]]))
        return
    slide = slides[index]
    text = (
        f"🖼 Slide {index + 1}\n\n"
        f"Piece: {slide.get('productSlug') or '—'}\n"
        f"Kicker: {slide.get('kicker') or '—'}\n"
        f"Headline: {slide.get('title') or '—'}\n"
        f"Name: {slide.get('name') or '—'}\n"
        f"Subtitle: {slide.get('subtitle') or '—'}\n"
        f"Copy: {clip(slide.get('copy', ''), 200) or '—'}\n"
        f"Cover: {clip(str(slide.get('cover') or '—'), 60)}\n"
        f"Portrait: {clip(str(slide.get('portraitCover') or '—'), 60)}"
    )
    await safe_edit(
        message,
        text,
        kb(
            [
                [("📦 Choose piece", f"set:hero:pick:{index}")],
                [("Kicker", f"set:hero:field:{index}:kicker"), ("Headline", f"set:hero:field:{index}:title")],
                [("Name", f"set:hero:field:{index}:name"), ("Subtitle", f"set:hero:field:{index}:subtitle")],
                [("Copy line", f"set:hero:field:{index}:copy")],
                [("🖼 Cover photo", f"set:hero:img:{index}:cover"), ("🖼 Portrait photo", f"set:hero:img:{index}:portraitCover")],
                [("🗑 Delete slide", f"set:hero:delone:{index}")],
                [("⬅️ Slides", "set:hero")],
            ]
        ),
    )


@router.callback_query(F.data.startswith("set:hero:slide:"))
async def cb_hero_slide(call: CallbackQuery) -> None:
    await render_hero_slide(call.message, int(call.data.split(":")[3]))
    await call.answer()


@router.callback_query(F.data.startswith("set:hero:img:"))
async def cb_hero_image(call: CallbackQuery, state: FSMContext) -> None:
    _, _, _, index_raw, field = call.data.split(":")
    label = "portrait cover" if field == "portraitCover" else "cover"
    await state.set_state(UploadPhoto.photo)
    await state.update_data(kind="hero", index=int(index_raw), field=field)
    await call.message.answer(f"🖼 Send the {label} photo now. /cancel to abort.")
    await call.answer()


@router.callback_query(F.data.startswith("set:hero:delone:"))
async def cb_hero_delete_one(call: CallbackQuery) -> None:
    index = int(call.data.split(":")[3])
    slides = db.get_setting("hero", []) or []
    if 0 <= index < len(slides):
        slides.pop(index)
        db.set_setting("hero", slides)
        await call.answer("Slide deleted")
    else:
        await call.answer("Already gone")
    await cb_hero(call)


@router.callback_query(F.data.startswith("set:hero:pick:"))
async def cb_hero_pick(call: CallbackQuery) -> None:
    index = int(call.data.split(":")[3])
    products = db.list_products()
    rows = [[(clip(p["name"], 32), f"set:hero:set:{index}:{p['slug']}")] for p in products[:24]]
    rows.append([("⬅️ Back", f"set:hero:slide:{index}")])
    await safe_edit(call.message, "📦 Which piece should this slide show?", kb(rows))
    await call.answer()


@router.callback_query(F.data.startswith("set:hero:set:"))
async def cb_hero_set(call: CallbackQuery) -> None:
    _, _, _, index_raw, slug = call.data.split(":")
    index = int(index_raw)
    slides = db.get_setting("hero", []) or []
    product = db.get_product(slug)
    if not (0 <= index < len(slides)) or not product:
        await call.answer("Not found", show_alert=True)
        return
    slides[index].update(
        {
            "productSlug": slug,
            "name": product["name"],
            "subtitle": product["subtitle"] or "The house",
            "copy": slides[index].get("copy") or product["description"][:150],
        }
    )
    # Folder-based covers follow the piece; photos uploaded in the bot (/media/…) stay.
    if str(slides[index].get("cover") or "").startswith("covers/hero-"):
        slides[index]["cover"] = f"covers/hero-{slug}/cover.webp"
    if str(slides[index].get("portraitCover") or "").startswith("covers/hero-"):
        slides[index]["portraitCover"] = f"covers/hero-{slug}/portrait.webp"
    db.set_setting("hero", slides)
    await render_hero_slide(call.message, index)
    await call.answer("Piece set")


@router.callback_query(F.data.startswith("set:hero:field:"))
async def cb_hero_field(call: CallbackQuery, state: FSMContext) -> None:
    _, _, _, index_raw, field = call.data.split(":")
    await state.set_state(EditText.value)
    await state.update_data(kind="hero", index=int(index_raw), field=field)
    await call.message.answer(f"Send the new {field}. /cancel to abort.")
    await call.answer()


@router.callback_query(F.data == "set:hero:add")
async def cb_hero_add(call: CallbackQuery) -> None:
    slides = db.get_setting("hero", []) or []
    products = db.list_products()
    if not products:
        await call.answer("Add a product first", show_alert=True)
        return
    product = products[len(slides) % len(products)]
    slides.append(
        {
            "productSlug": product["slug"],
            "kicker": "The house",
            "title": product["name"].split(" ")[0],
            "name": product["name"],
            "subtitle": product["subtitle"] or "",
            "copy": product["description"][:160],
        }
    )
    db.set_setting("hero", slides)
    await cb_hero(call)


@router.callback_query(F.data == "set:hero:del")
async def cb_hero_delete(call: CallbackQuery) -> None:
    slides = db.get_setting("hero", []) or []
    if slides:
        slides.pop()
        db.set_setting("hero", slides)
    await cb_hero(call)



# ------------------------------------------------------------- running lines
LINE_TRACKS = {
    "ticker": "Top ticker (the strip under the navigation)",
    "marquee": "Home marquee (the kinetic row under the hero)",
}
LINE_CODES = {"t": "ticker", "m": "marquee"}


def line_list(track: str) -> list[str]:
    value = db.get_setting(track, []) or []
    if isinstance(value, str):
        value = value.splitlines()
    return [str(v).strip() for v in value if str(v).strip()]


def save_lines(track: str, lines: list[str]) -> None:
    db.set_setting(track, [line for line in lines if line.strip()])


def lines_text_kb() -> tuple[str, InlineKeyboardMarkup]:
    rows: list[list[tuple[str, str]]] = []
    out = ["📣  Running lines", "", "Both strips carry your own copy — nothing here is fixed."]
    for code, track in LINE_CODES.items():
        lines = line_list(track)
        out += ["", f"{LINE_TRACKS[track]} — {len(lines)}"]
        if not lines:
            out.append("   (empty — the house copy is showing)")
        for i, line in enumerate(lines):
            out.append(f"   {i + 1}. {clip(line, 70)}")
            rows.append([(f"{code.upper()}{i + 1} · {clip(line, 26)}", f"ln:v:{code}:{i}")])
        rows.append([(f"➕ Add to {track}", f"ln:a:{code}"), (f"📄 Paste {track}", f"ln:b:{code}")])
        rows.append([(f"♻️ House copy ({track})", f"ln:r:{code}")])
    out += ["", "Tap a line to edit, move or delete it. On the marquee, *word* prints in italic."]
    rows.append([("⬅️ Back", "set:menu")])
    return "\n".join(out), kb(rows)


async def render_lines(message: Message, note: str = "") -> None:
    text, markup = lines_text_kb()
    await message.answer((note + "\n\n" if note else "") + text, reply_markup=markup)


@router.callback_query(F.data == "set:lines")
async def cb_lines(call: CallbackQuery) -> None:
    text, markup = lines_text_kb()
    await safe_edit(call.message, text, markup)
    await call.answer()


@router.callback_query(F.data.startswith("ln:v:"))
async def cb_line_view(call: CallbackQuery) -> None:
    _, _, code, index = call.data.split(":")
    track = LINE_CODES.get(code)
    lines = line_list(track) if track else []
    i = int(index)
    if not (0 <= i < len(lines)):
        await call.answer("That line is gone", show_alert=True)
        text, markup = lines_text_kb()
        await safe_edit(call.message, text, markup)
        return
    await safe_edit(
        call.message,
        f"📣  {LINE_TRACKS[track]} · line {i + 1}\n\n{lines[i]}",
        kb(
            [
                [("✏️ Edit", f"ln:e:{code}:{i}")],
                [("⬆️ Move up", f"ln:u:{code}:{i}"), ("⬇️ Move down", f"ln:d:{code}:{i}")],
                [("🗑 Delete", f"ln:x:{code}:{i}")],
                [("⬅️ Running lines", "set:lines")],
            ]
        ),
    )
    await call.answer()


@router.callback_query(F.data.startswith("ln:a:"))
async def cb_line_add(call: CallbackQuery, state: FSMContext) -> None:
    code = call.data.split(":")[2]
    track = LINE_CODES.get(code)
    if not track:
        await call.answer("Unknown strip", show_alert=True)
        return
    await state.set_state(EditText.value)
    await state.update_data(kind="line", track=track, index=None)
    await call.message.answer(f"➕ New line for {LINE_TRACKS[track]}.\n\nSend the text. /cancel to abort.")
    await call.answer()


@router.callback_query(F.data.startswith("ln:e:"))
async def cb_line_edit(call: CallbackQuery, state: FSMContext) -> None:
    _, _, code, index = call.data.split(":")
    track = LINE_CODES.get(code)
    if not track:
        await call.answer("Unknown strip", show_alert=True)
        return
    await state.set_state(EditText.value)
    await state.update_data(kind="line", track=track, index=int(index))
    await call.message.answer("✏️ Send the new text for this line. /cancel to abort.")
    await call.answer()


@router.callback_query(F.data.startswith("ln:b:"))
async def cb_line_bulk(call: CallbackQuery, state: FSMContext) -> None:
    code = call.data.split(":")[2]
    track = LINE_CODES.get(code)
    if not track:
        await call.answer("Unknown strip", show_alert=True)
        return
    await state.set_state(LinesInput.bulk)
    await state.update_data(track=track)
    await call.message.answer(
        f"📄 Paste the whole {track}, one line per message row.\n\n"
        "Send it as one message — every new row becomes one line, in order. /cancel to abort."
    )
    await call.answer()


@router.callback_query(F.data.startswith("ln:u:"))
async def cb_line_up(call: CallbackQuery) -> None:
    _, _, code, index = call.data.split(":")
    await _move_line(call, code, int(index), -1)


@router.callback_query(F.data.startswith("ln:d:"))
async def cb_line_down(call: CallbackQuery) -> None:
    _, _, code, index = call.data.split(":")
    await _move_line(call, code, int(index), +1)


async def _move_line(call: CallbackQuery, code: str, index: int, delta: int) -> None:
    track = LINE_CODES.get(code)
    lines = line_list(track) if track else []
    target = index + delta
    if 0 <= index < len(lines) and 0 <= target < len(lines):
        lines[index], lines[target] = lines[target], lines[index]
        save_lines(track, lines)
        await call.answer("Moved")
    else:
        await call.answer("Already at the edge")
    text, markup = lines_text_kb()
    await safe_edit(call.message, text, markup)


@router.callback_query(F.data.startswith("ln:x:"))
async def cb_line_delete(call: CallbackQuery) -> None:
    _, _, code, index = call.data.split(":")
    track = LINE_CODES.get(code)
    lines = line_list(track) if track else []
    i = int(index)
    if 0 <= i < len(lines):
        lines.pop(i)
        save_lines(track, lines)
        await call.answer("Deleted")
    else:
        await call.answer("Already gone")
    text, markup = lines_text_kb()
    await safe_edit(call.message, text, markup)


@router.callback_query(F.data.startswith("ln:r:"))
async def cb_line_reset(call: CallbackQuery) -> None:
    code = call.data.split(":")[2]
    track = LINE_CODES.get(code)
    if track:
        save_lines(track, list(db.DEFAULT_SETTINGS.get(track, [])))
    await call.answer("House copy restored")
    text, markup = lines_text_kb()
    await safe_edit(call.message, text, markup)


@router.message(LinesInput.bulk, F.text)
async def handle_lines_bulk(message: Message, state: FSMContext) -> None:
    data = await state.get_data()
    await state.clear()
    track = data.get("track")
    if track not in LINE_TRACKS:
        await message.answer("Nothing to update.", reply_markup=main_menu_kb())
        return
    lines = [row.strip() for row in (message.text or "").splitlines()]
    saved = [row for row in lines if row]
    if not saved:
        await message.answer("That was empty — nothing changed.", reply_markup=main_menu_kb())
        return
    save_lines(track, saved)
    await render_lines(message, f"Saved {len(saved)} lines on the {track}.")


# -------------------------------------------------------------------- requests
STATUS_LABELS = {
    "new": "🆕 new",
    "confirmed": "✅ confirmed",
    "packing": "📦 packing",
    "shipped": "🚚 shipped",
    "delivered": "🏁 delivered",
    "cancelled": "🗑 cancelled",
}
STATUS_FLOW = [("confirmed", "✅ Confirm"), ("packing", "📦 Packing"), ("shipped", "🚚 Shipped"), ("delivered", "🏁 Delivered")]


def requests_text_kb(status: str = "new", page: int = 0) -> tuple[str, InlineKeyboardMarkup]:
    counts = db.request_counts()
    requests = db.list_requests(status, limit=100)
    pages = max(1, (len(requests) + 4) // 5)
    page = max(0, min(page, pages - 1))
    chunk = requests[page * 5 : (page + 1) * 5]
    rows: list[list[tuple[str, str]]] = []
    for r in chunk:
        rows.append(
            [
                (
                    f"{r['reference']} · {clip(r['name'], 18)} · {money(r['total'])}",
                    f"req:view:{r['id']}",
                )
            ]
        )
    if page > 0 or page < pages - 1:
        nav = []
        if page > 0:
            nav.append(("◀️", f"req:list:{status}:{page - 1}"))
        nav.append((f"{page + 1}/{pages}", "noop"))
        if page < pages - 1:
            nav.append(("▶️", f"req:list:{status}:{page + 1}"))
        rows.append(nav)
    rows.append(
        [
            ("🆕 New", "req:list:new:0"),
            ("✅ Confirmed", "req:list:confirmed:0"),
            ("📦 Packing", "req:list:packing:0"),
        ]
    )
    rows.append(
        [
            ("🚚 Shipped", "req:list:shipped:0"),
            ("🏁 Delivered", "req:list:delivered:0"),
            ("🗑 Cancelled", "req:list:cancelled:0"),
        ]
    )
    rows.append([("📚 All", "req:list:all:0"), ("⬅️ Menu", "menu")])
    text = (
        "🧾  Orders\n\n"
        f"New: {counts['new']}  ·  Confirmed: {counts['confirmed']}  ·  Packing: {counts['packing']}\n"
        f"Shipped: {counts['shipped']}  ·  Delivered: {counts['delivered']}\n\n"
        f"Showing: {status}"
    )
    return text, kb(rows)


def request_detail(r: dict) -> tuple[str, InlineKeyboardMarkup]:
    lines = [f"🧾  {r['reference']}   ·   {STATUS_LABELS.get(r['status'], r['status'])}", "", f"👤 {r['name']}"]
    if r["company"]:
        lines.append(f"🏢 {r['company']}")
    lines.append(f"✉️ {r['email']}")
    if r["phone"]:
        lines.append(f"📞 {r['phone']}")
    where = ", ".join(part for part in (r.get("city"), r.get("country")) if part)
    if where:
        lines.append(f"🌍 {where}")
    if r.get("address"):
        lines.append(f"📍 {r['address']}")
    if r.get("taxId"):
        lines.append(f"🧾 TRN/VAT {r['taxId']}")
    if r.get("delivery"):
        lines.append(f"🚚 Delivery: {r['delivery']}")
    if r.get("payment"):
        lines.append(f"💳 Payment: {r['payment']}")
    if r.get("shipping"):
        lines.append(f"➕ Shipping: {money(float(r['shipping']))}")
    lines.append(f"🕒 {r['createdAt']}")
    lines.append("")
    lines.append("Items:")
    for item in r["items"]:
        lines.append(f"  {item.get('qty', 1)} × {item.get('name', item.get('slug'))} — {money(float(item.get('sum', 0)))}")
    lines.append("")
    total = float(r["total"]) + float(r.get("shipping") or 0)
    lines.append(f"Goods: {money(r['total'])}")
    if r.get("shipping"):
        lines.append(f"Shipping: {money(float(r['shipping']))}")
    lines.append(f"Total: {money(total)} {r['currency']}")
    if r["note"]:
        lines.append("")
        lines.append(f"Note: {r['note']}")
    rows: list[list[tuple[str, str]]] = []
    step = [row for row in STATUS_FLOW if row[0] != r["status"]][:2]
    if step:
        rows.append([(label, f"req:status:{r['id']}:{value}") for value, label in step])
    rows.append([("✉️ Reply by email", f"req:mail:{r['id']}"), ("🗑 Cancel", f"req:status:{r['id']}:cancelled")])
    rows.append([("⬅️ Requests", "req:list:new:0")])
    return "\n".join(lines), kb(rows)


@router.callback_query(F.data.startswith("req:list:"))
async def cb_requests(call: CallbackQuery) -> None:
    _, _, status, page = call.data.split(":")
    text, markup = requests_text_kb(status, int(page))
    await safe_edit(call.message, text, markup)
    await call.answer()


@router.callback_query(F.data.startswith("req:view:"))
async def cb_request_view(call: CallbackQuery) -> None:
    request_id = int(call.data.split(":")[2])
    r = db.get_request(request_id)
    if not r:
        await call.answer("Not found", show_alert=True)
        return
    text, markup = request_detail(r)
    await safe_edit(call.message, text, markup)
    await call.answer()


@router.callback_query(F.data.startswith("req:status:"))
async def cb_request_status(call: CallbackQuery) -> None:
    _, _, request_id, status = call.data.split(":")
    db.set_request_status(int(request_id), status)
    r = db.get_request(int(request_id))
    if r:
        text, markup = request_detail(r)
        await safe_edit(call.message, text, markup)
    await call.answer(f"Marked {status}")


@router.callback_query(F.data.startswith("req:mail:"))
async def cb_request_mail(call: CallbackQuery) -> None:
    request_id = int(call.data.split(":")[2])
    r = db.get_request(request_id)
    if r:
        await call.message.answer(
            f"Reply to {r['email']} about {r['reference']}.\nSubject: Your Cocktail Embassy request {r['reference']}"
        )
    await call.answer()


# ------------------------------------------------------------------- password
@router.message(AskPassword.password, F.text)
async def handle_password(message: Message, state: FSMContext) -> None:
    raw = (message.text or "").strip()
    await state.clear()
    if not bot_password_configured():
        await message.answer(
            "No staff password is configured yet. The owner can set one in "
            "Site & content → Staff access, or set ADMIN_PASSWORD in the server variables."
        )
        return
    if not bot_password_ok(raw):
        await message.answer("❌ Wrong password. Try again with /login.")
        return
    db.grant_staff(
        message.from_user.id,
        username=message.from_user.username or "",
        full_name=message.from_user.full_name or "",
    )
    await message.answer(
        "✅ Access granted. You stay signed in for "
        f"{cfg.AUTH_TTL_HOURS} hours. Send /logout to end the session.",
    )
    await show_main_menu(message, state)


@router.message(ChangePassword.password, F.text)
async def handle_change_password(message: Message, state: FSMContext) -> None:
    raw = (message.text or "").strip()
    await state.clear()
    if not is_owner(message.from_user.id):
        await message.answer("Only the owner can change the staff password.")
        return
    if len(raw) < 4:
        await message.answer("Password is too short — at least 4 characters. Try again from Staff access.")
        return
    digest = hashlib.sha256(raw.encode("utf-8")).hexdigest()
    db.set_setting("_bot_admin_pw_hash", digest)
    text, markup = staff_text_kb(message.from_user.id)
    await message.answer("✅ Staff password changed.\n\n" + text, reply_markup=markup)


# ------------------------------------------------------------- text input FSM
@router.message(EditText.value, F.text)
async def handle_edit_text(message: Message, state: FSMContext) -> None:
    data = await state.get_data()
    kind = data.get("kind")
    field = data.get("field")
    raw = (message.text or "").strip()
    await state.clear()

    if kind == "product":
        slug = data["slug"]
        p = db.get_product(slug)
        if not p:
            await message.answer("Piece not found.", reply_markup=main_menu_kb())
            return
        if field == "price":
            try:
                value = float(raw.replace(",", ".").replace("€", "").strip())
            except ValueError:
                await message.answer("Price must be a number, e.g. 42")
                return
            db.set_product_field(slug, "price", value)
        elif field == "badge" and raw in {"-", "—", "none", "clear"}:
            db.set_product_field(slug, "badge", "")
        else:
            db.set_product_field(slug, field, raw)
        await render_product(message, slug)
        return

    if kind == "category":
        slug = data["slug"]
        category = next((c for c in db.list_categories() if c["slug"] == slug), None)
        if category:
            db.upsert_category(
                slug=slug,
                name=raw if field == "name" else category["name"],
                blurb=raw if field == "blurb" else category["blurb"],
                sort=category["sort"],
                cover=category.get("cover", ""),
            )
            category = next((c for c in db.list_categories() if c["slug"] == slug), category)
            text, markup = category_text_kb(category)
        else:
            text, markup = categories_text_kb()
        await message.answer("Saved.\n\n" + text, reply_markup=markup)
        return

    if kind == "editorial":
        slug = data["slug"]
        collection = next((c for c in db.list_collections() if c["slug"] == slug), None)
        if collection:
            db.upsert_collection(
                slug=slug,
                name=raw if field == "name" else collection["name"],
                subtitle=raw if field == "subtitle" else collection.get("subtitle", ""),
                description=raw if field == "description" else collection.get("description", ""),
                image=collection.get("image", ""),
                sort=collection["sort"],
            )
            await message.answer("Saved.\n\n" + editorial_view_kb(next(c for c in db.list_collections() if c["slug"] == slug))[0],
                                 reply_markup=editorial_view_kb(next(c for c in db.list_collections() if c["slug"] == slug))[1])
        else:
            text, markup = editorial_text_kb()
            await message.answer("That collection no longer exists.\n\n" + text, reply_markup=markup)
        return

    if kind == "setting":
        if field == "currency":
            raw = raw.upper()[:3]
            if not raw.isalpha():
                await message.answer("Currency must be a three-letter code, e.g. EUR.")
                return
        if field in {"freeShippingFrom", "shippingCost"}:
            try:
                value = float(raw.replace(",", ".").replace("€", "").replace("AED", "").strip())
            except ValueError:
                await message.answer("Send a number, e.g. 750")
                return
            db.set_setting(field, int(value) if value.is_integer() else value)
            await message.answer("Saved.\n\n" + _settings_summary(), reply_markup=settings_kb())
            return
        if field.startswith("contacts."):
            key = field.split(".", 1)[1]
            contacts = db.get_setting("contacts", {}) or {}
            contacts[key] = raw
            db.set_setting("contacts", contacts)
        else:
            db.set_setting(field, raw)
        await message.answer("Saved.\n\n" + _settings_summary(), reply_markup=settings_kb())
        return

    if kind == "spec":
        slug = data["slug"]
        p = db.get_product(slug)
        if not p:
            await message.answer("Piece not found.", reply_markup=main_menu_kb())
            return
        specs = dict(p.get("specs") or {})
        if raw in {"-", "—"}:
            specs.pop(field, None)
        else:
            specs[field] = raw
        db.set_product_field(slug, "specs", specs)
        await render_specs(message, slug)
        return

    if kind == "specs":
        slug = data["slug"]
        if not db.get_product(slug):
            await message.answer("Piece not found.", reply_markup=main_menu_kb())
            return
        specs: dict[str, str] = {}
        for row in raw.splitlines():
            row = row.strip().lstrip("•-* ").strip()
            if not row:
                continue
            if ":" in row:
                key, value = row.split(":", 1)
            elif "=" in row:
                key, value = row.split("=", 1)
            else:
                continue
            key, value = key.strip(), value.strip()
            if key:
                specs[key] = value
        if not specs:
            await message.answer("No “Key: value” lines found — nothing changed.")
            return
        db.set_product_field(slug, "specs", specs)
        await render_specs(message, slug)
        return

    if kind == "methods":
        kind_key = field
        if kind_key not in METHOD_LABELS:
            await message.answer("Unknown list.", reply_markup=main_menu_kb())
            return
        items: list[dict] = []
        used_ids: set[str] = set()
        for row in raw.splitlines():
            parts = [part.strip() for part in row.split("|")]
            name = parts[0] if parts else ""
            if not name:
                continue
            note = parts[1] if len(parts) > 1 else ""
            base = db.slugify(name)
            if base == "item":
                base = f"method-{len(items) + 1}"
            method_id, suffix = base, 2
            while method_id in used_ids:
                method_id = f"{base}-{suffix}"
                suffix += 1
            used_ids.add(method_id)
            item: dict[str, Any] = {"id": method_id, "name": name, "note": note}
            if kind_key == "deliveryMethods":
                fee_raw = parts[2] if len(parts) > 2 else "0"
                try:
                    fee = float(fee_raw.replace(",", ".").replace("€", "").strip() or 0)
                except ValueError:
                    await message.answer(f"Fee “{fee_raw}” for “{name}” is not a number — nothing changed.")
                    return
                item["fee"] = int(fee) if fee.is_integer() else fee
            items.append(item)
        if not items:
            await message.answer("That list was empty — nothing changed.")
            return
        db.set_setting(kind_key, items)
        text, markup = methods_text_kb(kind_key)
        await message.answer("Saved.\n\n" + text, reply_markup=markup)
        return

    if kind == "hero":
        index = int(data["index"])
        slides = db.get_setting("hero", []) or []
        if 0 <= index < len(slides):
            slides[index][field] = raw
            db.set_setting("hero", slides)
        await render_hero_slide(message, index)
        return

    await message.answer("Nothing to update.", reply_markup=main_menu_kb())


def _settings_summary() -> str:
    s = db.all_settings()
    return (
        "⚙️  Site & content\n\n"
        f"Brand: {s['brand']}\n"
        f"Tagline: {clip(s['tagline'], 60)}\n"
        f"Announcement: {clip(s['announcement'], 60) or '—'}\n"
        f"Currency: {s['currency']}   ·   Locale: {s['locale']}\n"
        f"Free shipping from: {money(float(s.get('freeShippingFrom') or 0))}   ·   Shipping: {money(float(s.get('shippingCost') or 0))}\n"
        f"Running lines: {len(s.get('ticker') or [])} ticker · {len(s.get('marquee') or [])} marquee"
    )


@router.message(NewCategory.name, F.text)
async def handle_new_category(message: Message, state: FSMContext) -> None:
    name = (message.text or "").strip()
    await state.clear()
    if not name:
        await message.answer("Send a name.")
        return
    db.upsert_category(slug=db.unique_slug("categories", db.slugify(name)), name=name, sort=db.next_sort("category"))
    text, markup = categories_text_kb()
    await message.answer(f"Category “{name}” created.\n\n" + text, reply_markup=markup)



@router.message(NewProduct.name, F.text)
async def handle_new_product_name(message: Message, state: FSMContext) -> None:
    name = (message.text or "").strip()
    if not name:
        await message.answer("Send a name.")
        return
    await state.update_data(name=name)
    await state.set_state(NewProduct.price)
    await message.answer(f"“{name}”\n\n2/2 — Send the price in {db.get_setting('currency', 'EUR')} (e.g. 42).")


@router.message(NewProduct.price, F.text)
async def handle_new_product_price(message: Message, state: FSMContext) -> None:
    raw = (message.text or "").strip()
    try:
        price = float(raw.replace(",", ".").replace("€", "").strip())
    except ValueError:
        await message.answer("Price must be a number, e.g. 42")
        return
    data = await state.get_data()
    await state.clear()
    categories = db.list_categories()
    slug = db.unique_slug("products", db.slugify(data.get("name", "piece")))
    db.upsert_product(
        slug=slug,
        name=data.get("name", "New piece"),
        price=price,
        category_slug=categories[0]["slug"] if categories else "",
        sort=db.next_sort("product"),
    )
    await message.answer(
        "Created. Now add photos, a description and a category.",
        reply_markup=kb([[("Open piece", f"prod:view:{slug}")], [("All products", "prod:list:0")]]),
    )


# ------------------------------------------------------------------ photo FSM
async def _apply_uploaded_photo(
    message: Message, state: FSMContext, bot: Bot, file_id: str, ext: str, caption: str | None
) -> None:
    data = await state.get_data()
    kind = data.get("kind")
    slug = data.get("slug")
    await state.clear()

    cfg.MEDIA_DIR.mkdir(parents=True, exist_ok=True)
    filename = f"{uuid.uuid4().hex[:12]}.{ext}"
    target = cfg.MEDIA_DIR / filename
    await bot.download(file_id, destination=target)
    url = f"/media/{filename}"

    if kind == "product":
        p = db.get_product(slug)
        if not p:
            await message.answer("Piece not found.")
            return
        images = list(p["images"])
        if caption and caption.strip().lower() in {"cover", "first"}:
            images.insert(0, url)
        else:
            images.append(url)
        db.set_product_images(slug, images)
        await message.answer(f"Photo added ({len(images)} total).")
        await render_product(message, slug)
        return

    if kind == "category":
        category = next((c for c in db.list_categories() if c["slug"] == slug), None)
        if not category:
            await message.answer("Category not found.")
            return
        db.upsert_category(
            slug=slug,
            name=category["name"],
            blurb=category.get("blurb", ""),
            sort=category["sort"],
            cover=url,
        )
        await message.answer("Cover saved.")
        await render_category(message, slug)
        return

    if kind == "editorial":
        collection = next((c for c in db.list_collections() if c["slug"] == slug), None)
        if not collection:
            await message.answer("Collection not found.")
            return
        db.upsert_collection(
            slug=slug,
            name=collection["name"],
            subtitle=collection.get("subtitle", ""),
            description=collection.get("description", ""),
            image=url,
            sort=collection["sort"],
        )
        await message.answer("Picture saved.")
        await render_editorial(message, slug)
        return

    if kind == "cover":
        covers = dict(db.get_setting("covers", {}) or {})
        covers[data.get("coverKey", "")] = url
        db.set_setting("covers", covers)
        text, markup = covers_text_kb()
        await message.answer("Saved.\n\n" + text, reply_markup=markup)
        return

    if kind == "hero":
        index = int(data.get("index", -1))
        slides = db.get_setting("hero", []) or []
        if 0 <= index < len(slides):
            slides[index][data.get("field", "cover")] = url
            db.set_setting("hero", slides)
            await render_hero_slide(message, index)
            return
        await message.answer("Slide not found.")
        return

    await message.answer("Nothing to update.", reply_markup=main_menu_kb())


@router.message(UploadPhoto.photo, F.photo)
async def handle_photo(message: Message, state: FSMContext, bot: Bot) -> None:
    await _apply_uploaded_photo(message, state, bot, message.photo[-1].file_id, "jpg", message.caption)


@router.message(UploadPhoto.photo, F.document)
async def handle_photo_document(message: Message, state: FSMContext, bot: Bot) -> None:
    mime = (message.document.mime_type or "").lower()
    exts = {"image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/jpeg": "jpg"}
    if mime not in exts:
        await message.answer("That file is not an image. Send a photo or an image file. /cancel to abort.")
        return
    await _apply_uploaded_photo(message, state, bot, message.document.file_id, exts[mime], message.caption)


@router.message(UploadPhoto.photo)
async def handle_photo_wrong_type(message: Message) -> None:
    await message.answer("Please send an actual photo (not a file). /cancel to abort.")


@router.message()
async def fallback(message: Message) -> None:
    await message.answer("Use the menu below.", reply_markup=main_menu_kb())


# ------------------------------------------------------------------ lifecycle
_bot: Bot | None = None
_dp: Dispatcher | None = None


def get_bot() -> Bot:
    global _bot
    if _bot is None:
        if not cfg.BOT_TOKEN:
            raise RuntimeError("TELEGRAM_BOT_TOKEN is not configured")
        _bot = Bot(token=cfg.BOT_TOKEN)
    return _bot


def get_dispatcher() -> Dispatcher:
    global _dp
    if _dp is None:
        _dp = Dispatcher(storage=MemoryStorage())
        _dp.message.middleware(AdminOnly())
        _dp.callback_query.middleware(AdminOnly())
        _dp.include_router(router)
    return _dp


async def run_polling() -> None:
    while True:
        try:
            bot = get_bot()
            dp = get_dispatcher()
            await bot.delete_webhook(drop_pending_updates=False)
            log.info("Bot polling started")
            await dp.start_polling(bot, handle_signals=False, allowed_updates=dp.resolve_used_update_types())
            return
        except asyncio.CancelledError:
            raise
        except Exception as exc:  # noqa: BLE001
            log.error("Bot polling crashed: %s — restarting in 10s", exc)
            await asyncio.sleep(10)


async def notify_new_request(record: dict) -> None:
    if not (cfg.ADMIN_IDS or db.list_staff()) or not cfg.BOT_TOKEN:
        return
    bot = get_bot()
    text, markup = request_detail(record)
    header = "🔔  New request from the website\n\n"
    recipients = list(dict.fromkeys(list(cfg.ADMIN_IDS) + [s["user_id"] for s in db.list_staff()]))
    for chat_id in recipients:
        try:
            await bot.send_message(chat_id, header + text, reply_markup=markup)
        except Exception as exc:  # noqa: BLE001
            log.warning("Could not notify %s: %s", chat_id, exc)


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    db.init_db()
    asyncio.run(run_polling())
