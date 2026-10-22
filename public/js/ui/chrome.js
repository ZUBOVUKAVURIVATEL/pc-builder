// Шапка и подвал: логотип, подпись сайта, переключатели темы, проектора и мем-реакций.
import { h, mount } from "../core/dom.js";
import { store } from "../core/store.js";
import { icon } from "./icons.js";
import { date } from "../engine/format.js";
import { shopHome } from "../engine/shops.js";

export function applyPrefs(prefs) {
  const root = document.documentElement;
  if (prefs.theme === "light" || prefs.theme === "dark") root.dataset.theme = prefs.theme;
  else delete root.dataset.theme;
  if (prefs.projector) root.dataset.projector = "on";
  else delete root.dataset.projector;
}

const THEME_NEXT = { auto: "light", light: "dark", dark: "auto" };
const THEME_LABEL = { auto: "Тема как в системе", light: "Светлая тема", dark: "Тёмная тема" };
const THEME_ICON = { auto: "auto", light: "sun", dark: "moon" };

export function renderTopbar() {
  const el = document.getElementById("topbar");
  const prefs = store.get("prefs");
  const storeName = store.get("store")?.storeName;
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
      storeName ? h("span", { class: "brand__store" }, storeName) : null,
      h("nav", { class: "topnav", "aria-label": "Разделы" },
        h("a", { href: "#/upgrade", class: "topnav__link" }, "Прокачать ПК"),
        h("a", { href: "#/build", class: "topnav__link" }, "Собрать новый"),
        h("a", { href: "#/track", class: "topnav__link" }, "Моя заявка")),
      h("div", { class: "topbar__tools" },
        h("button", {
          class: "icon-btn", type: "button", title: THEME_LABEL[prefs.theme || "auto"], "aria-label": THEME_LABEL[prefs.theme || "auto"],
          onClick: () => setPrefs({ theme: THEME_NEXT[prefs.theme || "auto"] }),
        }, icon(THEME_ICON[prefs.theme || "auto"])),
        h("button", {
          class: "icon-btn", type: "button", title: "Режим проектора: всё крупнее", "aria-label": "Режим проектора", "aria-pressed": String(Boolean(prefs.projector)),
          onClick: () => setPrefs({ projector: !prefs.projector }),
        }, icon("screen")),
        h("button", {
          class: "icon-btn", type: "button", title: "Мем-реакции на сборку", "aria-label": "Мем-реакции", "aria-pressed": String(prefs.memes !== false),
          onClick: () => setPrefs({ memes: prefs.memes === false }),
        }, icon("cat")))));
}

/** Цены на сайте — рыночный ориентир: откуда и на какую дату. Купить можно где угодно. */
export function priceNote(meta) {
  const src = meta?.pricesSource ? ` (${meta.pricesSource})` : "";
  const when = meta?.pricesAsOf ? ` на ${date(meta.pricesAsOf)}` : "";
  return `Цены — рыночный ориентир${src}${when}. Перед покупкой проверь цену у продавца.`;
}

/** То же, но название магазина-источника — ссылка на его сайт. */
function priceNoteNode(meta) {
  const home = shopHome(meta?.pricesSource);
  if (!home) return priceNote(meta);
  const when = meta?.pricesAsOf ? ` на ${date(meta.pricesAsOf)}` : "";
  return [
    "Цены — рыночный ориентир (",
    h("a", { href: home.url, target: "_blank", rel: "noopener noreferrer" }, home.shop),
    `)${when}. Перед покупкой проверь цену у продавца.`,
  ];
}

export function renderFooter() {
  const cat = store.get("catalog");
  const el = document.getElementById("footer");
  mount(el,
    h("div", { class: "footer__inner" },
      h("p", null, priceNoteNode(cat?.meta)),
      h("a", { href: "#/staff", class: "footer__staff" }, "Вход в кабинет")));
}
