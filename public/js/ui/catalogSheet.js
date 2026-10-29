// Каталог одной категории. Несовместимое не прячется и не ругается — оно гаснет
// и честно пишет, почему не подойдёт. Выбрать его нельзя: собрать неправильно не получится.
import { h, mount, debounce } from "../core/dom.js";
import { PART_ACCUSATIVE, PART_TITLES, PART_SHORT } from "../engine/constants.js";
import { rateCandidate, resolvePick, blockersOf } from "../engine/validate.js";
import { estimate, systemFromBuild } from "../engine/perf.js";
import { markup, markupTone } from "../engine/pricing.js";
import { estimatePower } from "../engine/power.js";
import { rub, fps, percent } from "../engine/format.js";
import { getGoal } from "../engine/goals.js";
import { sortsFor } from "../engine/sorts.js";
import { icon, PART_ICON } from "./icons.js";
import { specsLine } from "./partInfo.js";

const FILTERS = {
  cpu: [
    { id: "amd", label: "AMD", test: (x) => x.vendor === "amd" },
    { id: "intel", label: "Intel", test: (x) => x.vendor === "intel" },
    { id: "igpu", label: "Со встройкой", test: (x) => x.igpu },
    { id: "x3d", label: "X3D для игр", test: (x) => x.x3d },
  ],
  gpu: [
    { id: "nvidia", label: "NVIDIA", test: (x) => x.vendor === "nvidia" },
    { id: "amd", label: "AMD", test: (x) => x.vendor === "amd" },
    { id: "intel", label: "Intel", test: (x) => x.vendor === "intel" },
    { id: "vram12", label: "От 12 ГБ", test: (x) => x.vram >= 12 },
    { id: "short", label: "Короткие, до 280 мм", test: (x) => (x.lengthMm || 999) <= 280 },
  ],
  motherboard: [
    { id: "atx", label: "ATX", test: (x) => x.formFactor === "ATX" },
    { id: "matx", label: "mATX", test: (x) => x.formFactor === "mATX" },
    { id: "itx", label: "ITX", test: (x) => x.formFactor === "ITX" },
    { id: "wifi", label: "С Wi-Fi", test: (x) => x.wifi },
  ],
  ram: [
    { id: "ddr4", label: "DDR4", test: (x) => x.ddr === "DDR4" },
    { id: "ddr5", label: "DDR5", test: (x) => x.ddr === "DDR5" },
    { id: "big", label: "От 32 ГБ", test: (x) => x.sizeGb >= 32 },
  ],
  storage: [
    { id: "nvme", label: "NVMe", test: (x) => x.interface === "NVMe" },
    { id: "sata", label: "SATA SSD", test: (x) => x.media === "SSD" && x.interface === "SATA" },
    { id: "hdd", label: "Жёсткие диски", test: (x) => x.media === "HDD" },
  ],
  cooler: [
    { id: "air", label: "Башни", test: (x) => x.kind === "air" },
    { id: "aio", label: "Водяные", test: (x) => x.kind === "aio" },
    { id: "low", label: "Низкие, до 75 мм", test: (x) => x.kind === "air" && (x.heightMm || 999) <= 75 },
  ],
  psu: [
    { id: "atx", label: "ATX", test: (x) => x.formFactor === "ATX" },
    { id: "sfx", label: "SFX", test: (x) => Boolean(x.formFactor?.startsWith("SFX")) },
    { id: "gold", label: "Gold и выше", test: (x) => /gold|platinum|titanium/i.test(x.efficiency || "") },
    { id: "hpwr", label: "С 12V-2x6", test: (x) => (x.hpwr || 0) > 0 },
  ],
  case: [
    { id: "atx", label: "Под ATX", test: (x) => Boolean(x.supportedFF?.includes("ATX")) },
    { id: "matx", label: "Средние, mATX", test: (x) => x.sizeClass === "mATX" },
    { id: "itx", label: "Компактные, ITX", test: (x) => x.sizeClass === "ITX" },
  ],
};

const STATE_ORDER = { ok: 0, tip: 1, warn: 2, bad: 3 };
const norm = (s) => String(s || "").toLowerCase().replace(/ё/g, "е");

function benefitFor(cat, type, item, pick, goalId) {
  const goal = getGoal(goalId);
  if (type === "gpu" || type === "cpu") {
    const sel = resolvePick(cat, { ...pick, [type]: item.id });
    if (goal.kind !== "games") return null;
    const est = estimate(cat, systemFromBuild(sel), goal.id);
    if (type === "gpu" && !sel.cpu) {
      const cap = est.games.length ? Math.exp(est.games.reduce((s, g) => s + Math.log(g.gpuFps), 0) / est.games.length) : 0;
      return `Сама карта: ${fps(cap)} кадров в «${goal.title}»`;
    }
    if (type === "cpu" && !sel.gpu) {
      const cap = est.games.length ? Math.exp(est.games.reduce((s, g) => s + Math.log(g.cpuFps), 0) / est.games.length) : 0;
      return `Потолок процессора: ${fps(cap)} кадров`;
    }
    return `${fps(est.score)} кадров в «${goal.title}»`;
  }
  if (type === "psu") {
    const sel = resolvePick(cat, pick);
    if (!sel.cpu && !sel.gpu) return null;
    const p = estimatePower(sel.cpu, sel.gpu);
    return `В играх загружен на ${Math.round((p.gaming / item.watts) * 100)}%`;
  }
  return null;
}

export function openCatalog({ cat, type, pick, opts = {}, onPick, onClear, onClearOther }) {
  const items = cat.parts[type] || [];
  // showBad: неподходящее по умолчанию свёрнуто в конце списка (отзыв 28.10: «взял AMD, а предлагает интеловский сокет»).
  const state = { q: "", filters: new Set(), sort: "fit", showBad: false };
  const qualitySorts = sortsFor(type, getGoal(opts.goal));
  const rated = new Map(items.map((it) => [it.id, rateCandidate(cat, pick, type, it.id, opts)]));
  const benefits = new Map(items.map((it) => [it.id, benefitFor(cat, type, it, pick, opts.goal)]));
  const current = pick[type];

  const grid = h("div", { class: "sheet__grid", role: "list" });
  const counter = h("span", { class: "sheet__count" });

  // Выход из тупика: что из выбранного гасит варианты и кнопка «Убрать».
  const blockers = blockersOf(rated, pick, type);
  const selectable = items.filter((it) => rated.get(it.id).state !== "bad").length;
  const unblock = blockers.size && onClearOther
    ? h("div", { class: ["sheet__unblock", !selectable && "is-stuck"], role: "status" },
      icon(selectable ? "info" : "warn", { size: 18 }),
      h("p", null, selectable
        ? `Часть вариантов не подойдёт к уже выбранному.`
        : `Сейчас ни один вариант не подойдёт к уже выбранному.`,
      " Мешает: ", [...blockers.keys()].map((t, i) => [i ? ", " : "", h("b", null, `${PART_SHORT[t].toLowerCase()} — ${cat.get(t, pick[t])?.name || ""}`)]), "."),
      h("div", { class: "sheet__unblock-actions" }, [...blockers.keys()].slice(0, 2).map((t) => h("button", {
        class: "btn btn--sm",
        type: "button",
        onClick: () => {
          dlg.close();
          onClearOther(t);
        },
      }, `Убрать: ${PART_SHORT[t].toLowerCase()}`))))
    : null;

  function card(it) {
    const r = rated.get(it.id);
    const st = r.state;
    const picked = current === it.id;
    const m = type === "gpu" || type === "cpu" ? markup(cat, it) : null;
    const reason = r.reason;
    const body = [
      h("div", { class: "pcard__media" },
        it.img ? h("img", { src: it.img, alt: "", loading: "lazy", decoding: "async" }) : icon(PART_ICON[type], { size: 48 })),
      h("div", { class: "pcard__body" },
        h("h3", { class: "pcard__name" }, it.name),
        h("p", { class: "pcard__specs" }, specsLine(it)),
        benefits.get(it.id) ? h("p", { class: "pcard__benefit" }, benefits.get(it.id)) : null,
        h("div", { class: "pcard__foot" },
          h("span", { class: "pcard__price" }, rub(it.price)),
          picked ? h("span", { class: "tag tag--brand" }, "В сборке") : null,
          m ? h("span", { class: `tag tag--${markupTone(m.ratio)}`, title: `Рекомендованная цена производителя ≈ ${rub(m.ref)}` },
            Math.abs(m.ratio) <= 0.1 ? "по цене производителя" : `${percent(m.ratio, { sign: true })} к цене производителя`) : null),
        reason && st !== "ok"
          ? h("p", { class: `pcard__reason pcard__reason--${st}` }, icon(st === "bad" ? "close" : st === "warn" ? "warn" : "info", { size: 16 }),
            h("span", null, st === "bad" ? `Не подойдёт: ${reason.title.toLowerCase()}. ` : `${reason.title}. `, reason.text))
          : null),
    ];
    if (st === "bad") {
      return h("div", { class: ["pcard", "is-bad"], role: "listitem", "aria-disabled": "true" }, body);
    }
    return h("button", {
      type: "button",
      class: ["pcard", `is-${st}`, picked && "is-picked"],
      role: "listitem",
      onClick: () => {
        onPick(it.id);
        dlg.close();
      },
    }, body);
  }

  function renderList() {
    const tokens = norm(state.q).split(/\s+/).filter(Boolean);
    const active = (FILTERS[type] || []).filter((f) => state.filters.has(f.id));
    let list = items.filter((it) => {
      if (tokens.length) {
        const hay = norm(`${it.name} ${specsLine(it)}`);
        if (!tokens.every((t) => hay.includes(t))) return false;
      }
      return active.every((f) => f.test(it));
    });
    const price = (x) => (x.price == null ? Infinity : x.price);
    if (state.sort === "cheap") list.sort((a, b) => price(a) - price(b));
    else if (state.sort === "expensive") list.sort((a, b) => (b.price ?? -1) - (a.price ?? -1));
    else if (qualitySorts.some((s) => s.id === state.sort)) list.sort(qualitySorts.find((s) => s.id === state.sort).cmp);
    else list.sort((a, b) => STATE_ORDER[rated.get(a.id).state] - STATE_ORDER[rated.get(b.id).state] || price(a) - price(b));
    const bad = list.filter((it) => rated.get(it.id).state === "bad").length;
    counter.textContent = `${list.length} шт.${bad ? `, не подойдут: ${bad}` : ""}`;
    if (!list.length) {
      mount(grid, h("div", { class: "sheet__empty" },
        h("p", null, "Под эти условия ничего не нашлось."),
        h("button", { class: "btn btn--sm", type: "button", onClick: () => { state.q = ""; state.filters.clear(); search.value = ""; renderControls(); renderList(); } }, "Сбросить фильтры")));
      return;
    }
    const good = list.filter((it) => rated.get(it.id).state !== "bad");
    const hidden = list.length - good.length;
    if (state.showBad || !hidden || !good.length) {
      mount(grid, list.map(card));
      return;
    }
    mount(grid, good.map(card), h("div", { class: "sheet__more" },
      h("button", { class: "btn btn--sm", type: "button", onClick: () => { state.showBad = true; renderList(); } },
        `Показать и неподходящие (${hidden}) — с причиной, почему нельзя`)));
  }

  const search = h("input", {
    class: "input sheet__search",
    type: "search",
    placeholder: "Поиск: например, «rtx 16»",
    "aria-label": "Поиск по каталогу",
    autocomplete: "off",
    onInput: debounce((e) => {
      state.q = e.target.value;
      renderList();
    }, 120),
  });

  const chipsBox = h("div", { class: "chips sheet__filters" });
  function renderControls() {
    mount(chipsBox, (FILTERS[type] || []).map((f) => h("button", {
      type: "button",
      class: "chip",
      "aria-pressed": String(state.filters.has(f.id)),
      onClick: () => {
        if (state.filters.has(f.id)) state.filters.delete(f.id);
        else state.filters.add(f.id);
        renderControls();
        renderList();
      },
    }, f.label)));
  }

  const sortSel = h("select", { class: "select sheet__sort", "aria-label": "Сортировка", onChange: (e) => { state.sort = e.target.value; renderList(); } },
    h("option", { value: "fit" }, "Сначала подходящие"),
    h("option", { value: "cheap" }, "Сначала дешевле"),
    h("option", { value: "expensive" }, "Сначала дороже"),
    qualitySorts.map((s) => h("option", { value: s.id }, s.label)));

  const dlg = h("dialog", { class: "sheet", "aria-labelledby": "sheet-title" },
    h("div", { class: "sheet__inner" },
      h("header", { class: "sheet__head" },
        h("div", { class: "sheet__title" },
          h("span", { class: "sheet__icon" }, icon(PART_ICON[type], { size: 26 })),
          h("div", null,
            h("h2", { id: "sheet-title" }, `Выбери ${PART_ACCUSATIVE[type]}`),
            counter)),
        current && onClear
          ? h("button", { class: "btn btn--ghost btn--sm", type: "button", onClick: () => { onClear(); dlg.close(); } }, "Убрать", h("span", { class: "hide-sm" }, "из сборки"))
          : null,
        h("button", { class: "icon-btn", type: "button", "aria-label": "Закрыть", onClick: () => dlg.close() }, icon("close"))),
      h("div", { class: "sheet__controls" }, search, sortSel, chipsBox),
      h("div", { class: "sheet__notice" }, unblock),
      grid));

  dlg.addEventListener("close", () => dlg.remove());
  dlg.addEventListener("click", (e) => {
    if (e.target === dlg) dlg.close();
  });
  document.body.append(dlg);
  renderControls();
  renderList();
  dlg.showModal();
  if (window.matchMedia("(pointer: fine)").matches) search.focus();
  return dlg;
}

export { PART_TITLES };
