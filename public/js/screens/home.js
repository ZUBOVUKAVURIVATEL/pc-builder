// Главная: кот-помощник, два пути — прокачать свой ПК или собрать новый — и как работаю я сам.
import { h, svg } from "../core/dom.js";
import { store } from "../core/store.js";
import { navigate } from "../core/router.js";
import { mascot } from "../ui/mascot.js";
import { icon } from "../ui/icons.js";
import { normalizeTrackCode } from "./track.js";
import { budgetFloor } from "../engine/autobuild.js";

function illusUpgrade() {
  return svg("svg", { viewBox: "0 0 120 96", class: "choice__art", "aria-hidden": "true" },
    svg("rect", { x: 14, y: 6, width: 74, height: 84, rx: 12, fill: "var(--case-body)" }),
    svg("rect", { x: 21, y: 13, width: 60, height: 70, rx: 8, fill: "#15202a" }),
    svg("rect", { x: 27, y: 20, width: 18, height: 16, rx: 3, fill: "#2b3846" }),
    svg("rect", { x: 49, y: 20, width: 7, height: 16, rx: 2, fill: "#2b3846" }),
    svg("rect", { x: 59, y: 20, width: 7, height: 16, rx: 2, fill: "#2b3846" }),
    svg("rect", { x: 27, y: 44, width: 48, height: 13, rx: 3, fill: "var(--bad-fill)" }),
    svg("rect", { x: 27, y: 66, width: 20, height: 11, rx: 3, fill: "#2b3846" }),
    svg("circle", { cx: 96, cy: 40, r: 18, fill: "var(--brand)" }),
    svg("path", { d: "M96 50V31M88 38l8-8 8 8", stroke: "#fff", "stroke-width": 4, fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }));
}

function illusBuild() {
  return svg("svg", { viewBox: "0 0 120 96", class: "choice__art", "aria-hidden": "true" },
    svg("rect", { x: 34, y: 6, width: 74, height: 84, rx: 12, fill: "var(--case-body)" }),
    svg("rect", { x: 41, y: 13, width: 60, height: 70, rx: 8, fill: "#15202a" }),
    svg("rect", { x: 47, y: 20, width: 18, height: 16, rx: 3, fill: "none", stroke: "var(--rgb)", "stroke-width": 1.8, "stroke-dasharray": "4 3" }),
    svg("rect", { x: 47, y: 44, width: 48, height: 13, rx: 3, fill: "none", stroke: "var(--rgb)", "stroke-width": 1.8, "stroke-dasharray": "4 3" }),
    svg("rect", { x: 47, y: 66, width: 20, height: 11, rx: 3, fill: "#2b3846" }),
    svg("g", { transform: "rotate(-14 22 34)" },
      svg("rect", { x: 8, y: 22, width: 26, height: 24, rx: 4, fill: "#d9e1ea" }),
      svg("rect", { x: 14, y: 28, width: 14, height: 12, rx: 2, fill: "#9aa6b4" })),
    svg("g", { transform: "rotate(10 26 70)" },
      svg("rect", { x: 4, y: 62, width: 46, height: 15, rx: 3, fill: "var(--brand)" }),
      svg("circle", { cx: 17, cy: 69.5, r: 5, fill: "none", stroke: "#fff", "stroke-width": 1.6 }),
      svg("circle", { cx: 34, cy: 69.5, r: 5, fill: "none", stroke: "#fff", "stroke-width": 1.6 })));
}

/** Почему апгрейд: новая игровая сборка против одной видеокарты уровня RTX 4060 (индекс от 90; Arc не берём — старым ПК без Resizable BAR он не подходит) — по ценам каталога. */
function upgradeHint(cat) {
  if (!cat) return null;
  const build = budgetFloor(cat, { goal: "aaa1080" }).forGoal;
  const gpu = Math.min(...cat.parts.gpu.filter((g) => g.price && g.sold !== false && (g.perf || 0) >= 90 && g.vendor !== "intel").map((g) => g.price));
  if (!build || !Number.isFinite(gpu)) return null;
  const k = (x) => `${Math.ceil(x / 1000).toLocaleString("ru-RU")} 000 ₽`; // «от» — значит не меньше: округляем вверх
  return h("p", { class: "home__why" }, `Сейчас новая игровая сборка — от ${k(build)}, а видеокарта уровня RTX 4060 в старый ПК — от ${k(gpu)}.`);
}

function choice(href, art, title, text) {
  return h("a", { class: "choice", href },
    art,
    h("span", { class: "choice__text" },
      h("span", { class: "choice__title" }, title),
      h("span", { class: "choice__hint" }, text)),
    h("span", { class: "choice__go" }, icon("arrowRight", { size: 22 })));
}

export function renderHome() {
  const code = h("input", { class: "input", name: "code", placeholder: "PCB-XXXXX", autocomplete: "off", "aria-label": "Номер заявки", maxlength: 12 });

  const trackForm = h("form", {
    class: "home__track",
    onSubmit: (e) => {
      e.preventDefault();
      const v = normalizeTrackCode(code.value);
      if (v) navigate(`/track/${encodeURIComponent(v)}`);
    },
  },
    h("label", { class: "home__track-label", for: "track-code" }, "Статус заявки"),
    h("div", { class: "home__track-row" },
      Object.assign(code, { id: "track-code" }),
      h("button", { class: "btn btn--sm", type: "submit" }, "Найти")));

  return h("section", { class: "home" },
    h("div", { class: "home__stage" },
      h("div", { class: "home__cat" },
        mascot({ mood: "hi", size: 260 }),
        trackForm),
      h("div", { class: "home__talk" },
        h("p", { class: "speech__name" }, "Шуруп, кот-помощник"),
        h("div", { class: "speech__bubble home__bubble" },
          h("p", { class: "home__hello display" }, "Привет! Разберёмся с твоим компьютером?"),
          h("p", null, "Расскажи, что у тебя стоит, и я покажу, что даст больше всего кадров за свои деньги, а что можно оставить. Или соберём новый: несовместимое я просто не дам поставить.")),
        h("div", { class: "home__choices" },
          choice("#/upgrade", illusUpgrade(), "Прокачать мой ПК", "Найду узкое место, остальное оставим. Сейчас это выгоднее всего"),
          choice("#/build", illusBuild(), "Собрать новый", "Соберу под задачу сам или помогу по шагам")),
        upgradeHint(store.get("catalog")))),
    servicesBlock());
}

// Услуги автора сайта: примерять можно бесплатно и самому, а дальше — сам или ко мне.
const SERVICES = [
  { icon: "list", title: "Подбор на бумаге", price: "от 1 000 ₽", text: "Смотрю, что у тебя уже есть, и пишу список: что купить и почему именно это. Покупаешь сам, где удобно." },
  { icon: "wrench", title: "Сборка", price: "от 1 000 ₽", text: "Собираю как себе: кабели аккуратно, разъёмы не путаю, слоты не ломаю. Помогу и с б/у железом." },
  { icon: "shield", title: "Гарантия", price: null, text: "На работу — моя: если накосячил при сборке, исправлю бесплатно. На само железо действует официальная гарантия магазинов, где покупали." },
];

function servicesBlock() {
  return h("section", { class: "services", "aria-labelledby": "svc-title" },
    h("h2", { id: "svc-title", class: "services__title" }, "Примерить можно и самому. А если не хочется — ко мне"),
    h("ul", { class: "services__list" }, SERVICES.map((x) => h("li", { class: "services__item" },
      h("span", { class: "services__icon", "aria-hidden": "true" }, icon(x.icon, { size: 22 })),
      h("div", null,
        h("p", { class: "services__name" }, x.title, x.price ? h("span", { class: "services__price" }, x.price) : null),
        h("p", { class: "services__text" }, x.text))))));
}
