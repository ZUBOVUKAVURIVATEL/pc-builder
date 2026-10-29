// Шапка и подвал: логотип, подпись сайта, переключатели темы и мем-реакций.
import { h, mount } from "../core/dom.js";
import { store } from "../core/store.js";
import { icon } from "./icons.js";
import { date } from "../engine/format.js";
import { shopHome } from "../engine/shops.js";

export function applyPrefs(prefs) {
  const root = document.documentElement;
  const current = (prefs.theme === "dark" || prefs.theme === "light")
    ? prefs.theme
    : (window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  root.dataset.theme = current;
}

const THEME_NEXT = { light: "dark", dark: "light" };
const THEME_LABEL = { light: "Включить тёмную тему", dark: "Включить светлую тему" };
const THEME_ICON = { light: "moon", dark: "sun" };

export function renderTopbar() {
  const el = document.getElementById("topbar");
  const prefs = store.get("prefs");
  const activeTheme = document.documentElement.dataset.theme === "dark" ? "dark" : "light";
  const setPrefs = (patch) => {
    const next = { ...store.get("prefs"), ...patch };
    store.set({ prefs: next });
    applyPrefs(next);
    renderTopbar();
  };
  mount(el,
    h("div", { class: "topbar__inner" },
      h("a", { class: "brand", href: "#/", "aria-label": "PC Builder, на главную" },
        h("img", { class: "brand__mark", src: "/favicon.svg", alt: "", width: 34, height: 34 }),
        h("span", { class: "brand__name" }, "PC Builder")),
      h("nav", { class: "topnav", "aria-label": "Разделы" },
        h("a", { href: "#/upgrade", class: "topnav__link" }, "Прокачать ПК"),
        h("a", { href: "#/build", class: "topnav__link" }, "Собрать новый")),
      h("div", { class: "topbar__tools" },
        h("button", {
          class: "icon-btn",
          type: "button",
          title: THEME_LABEL[activeTheme],
          "aria-label": THEME_LABEL[activeTheme],
          onClick: () => setPrefs({ theme: THEME_NEXT[activeTheme] }),
        }, icon(THEME_ICON[activeTheme])))));
}

/** Цены на сайте: источник и дата обновления. */
export function priceNote(meta) {
  const src = meta?.pricesSource ? ` ${meta.pricesSource}` : "";
  const when = meta?.pricesAsOf ? ` на ${date(meta.pricesAsOf)}` : "";
  return `Цены по каталогу${src}${when}. Перед покупкой проверь цену у продавца.`;
}

/** То же, но название магазина-источника — ссылка на его сайт. */
function priceNoteNode(meta) {
  const home = shopHome(meta?.pricesSource);
  if (!home) return priceNote(meta);
  const when = meta?.pricesAsOf ? ` на ${date(meta.pricesAsOf)}` : "";
  return [
    "Цены по каталогу ",
    h("a", { href: home.url, target: "_blank", rel: "noopener noreferrer" }, home.shop),
    `${when}. Перед покупкой проверь цену у продавца.`,
  ];
}

export function renderFooter() {
  const cat = store.get("catalog");
  const el = document.getElementById("footer");
  mount(el,
    h("div", { class: "footer__inner" },
      h("p", null, priceNoteNode(cat?.meta)),
      store.get("store")?.offline ? null : h("a", { href: "#/staff", class: "footer__staff" }, "Вход в кабинет")));
}
