// Цены: менеджер смотрит, администратор меняет. Рядом видно, насколько цена выше рекомендованной
// производителем, а у каждой детали есть история изменений.
import { h, mount, debounce } from "../../core/dom.js";
import { get, put } from "../../core/api.js";
import { store } from "../../core/store.js";
import { loadCatalog } from "../../core/db.js";
import { PART_TYPES, PART_SHORT } from "../../engine/constants.js";
import { markupTone } from "../../engine/pricing.js";
import { rub, percent, dateTime, date } from "../../engine/format.js";
import { icon, PART_ICON } from "../../ui/icons.js";
import { toast } from "../../ui/toast.js";
import { renderFooter } from "../../ui/chrome.js";
import { can } from "./can.js";

// После правки цен обновляем каталог и в самом браузере, чтобы конструктор сразу видел новые цены.
const refreshCatalog = debounce(async () => {
  try {
    store.set({ catalog: await loadCatalog() });
    renderFooter();
  } catch {
    /* не страшно: обновится при следующей загрузке страницы */
  }
}, 800);

export function renderPrices({ container, user }) {
  const editable = can(user, "prices:write");
  const state = { type: "gpu", q: "" };
  let items = [];
  let meta = {};
  const tabs = h("div", { class: "chips", role: "group", "aria-label": "Категория" });
  const search = h("input", {
    class: "input",
    type: "search",
    placeholder: "Поиск по названию",
    "aria-label": "Поиск по названию",
    onInput: debounce((e) => {
      state.q = e.target.value.trim().toLowerCase();
      drawRows();
    }, 150),
  });
  const rows = h("div", { class: "price-list" });
  const info = h("p", { class: "prices__info" });

  function drawTabs() {
    mount(tabs, PART_TYPES.map((t) => h("button", {
      type: "button",
      class: "chip",
      "aria-pressed": String(state.type === t),
      onClick: () => {
        state.type = t;
        drawTabs();
        drawRows();
      },
    }, icon(PART_ICON[t], { size: 18 }), PART_SHORT[t], h("span", { class: "chip__count" }, String(items.filter((i) => i.type === t).length)))));
  }

  async function showHistory(it, box) {
    if (!box.hidden) {
      box.hidden = true;
      return;
    }
    box.hidden = false;
    mount(box, h("p", { class: "muted small" }, "Загружаю…"));
    try {
      const { history } = await get(`/api/staff/prices/${it.type}/${encodeURIComponent(it.id)}/history`);
      mount(box, history.length
        ? h("ol", { class: "price-history" }, history.map((x) => h("li", null, h("b", null, rub(x.price)), h("span", null, `${dateTime(x.at)}, ${x.source || "?"}`))))
        : h("p", { class: "muted small" }, "Цена ещё не менялась из кабинета."));
    } catch (e) {
      mount(box, h("p", { class: "form-error" }, e.message));
    }
  }

  function priceCell(it, markupBox) {
    if (!editable) return h("span", { class: "price-row__price" }, rub(it.price));
    const input = h("input", {
      class: "input price-row__input",
      type: "number",
      inputmode: "numeric",
      min: 1,
      step: 1,
      value: it.price ?? "",
      placeholder: "нет цены",
      "aria-label": `Цена: ${it.name}`,
    });
    const save = async () => {
      const raw = input.value.trim();
      const price = raw === "" ? null : Math.round(Number(raw));
      if (price === it.price) return;
      input.disabled = true;
      try {
        const r = await put(`/api/staff/prices/${it.type}/${encodeURIComponent(it.id)}`, { price });
        it.price = r.price;
        if (it.reference) it.markup = it.price ? Math.round((it.price / it.reference - 1) * 100) / 100 : null;
        mount(markupBox, markupTag(it));
        meta.pricesAsOf = r.pricesAsOf;
        info.textContent = infoText();
        toast(`Цена сохранена: ${it.name}`);
        refreshCatalog();
      } catch (e) {
        toast(e.message, { tone: "bad" });
        input.value = it.price ?? "";
      } finally {
        input.disabled = false;
      }
    };
    input.addEventListener("change", save);
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") input.blur();
    });
    return h("span", { class: "price-row__price" }, input, h("span", { "aria-hidden": "true" }, "₽"));
  }

  function markupTag(it) {
    if (it.markup == null) return null;
    return h("span", { class: `tag tag--${markupTone(it.markup)}`, title: `Рекомендованная цена производителя ≈ ${rub(it.reference)}` },
      Math.abs(it.markup) <= 0.1 ? "как у производителя" : `${percent(it.markup, { sign: true })} к производителю`);
  }

  function drawRows() {
    const list = items.filter((i) => i.type === state.type && (!state.q || i.name.toLowerCase().includes(state.q)));
    mount(rows, list.length
      ? list.map((it) => {
        const historyBox = h("div", { class: "price-row__history" });
        historyBox.hidden = true;
        const markupBox = h("span", { class: "price-row__markup" }, markupTag(it));
        return h("div", { class: "price-row" },
          h("span", { class: "offer__thumb" }, it.img ? h("img", { src: it.img, alt: "", loading: "lazy" }) : icon(PART_ICON[it.type], { size: 22 })),
          h("span", { class: "price-row__name" }, it.name),
          markupBox,
          priceCell(it, markupBox),
          h("button", { class: "icon-btn", type: "button", title: "История цены", "aria-label": `История цены: ${it.name}`, onClick: () => showHistory(it, historyBox) }, icon("clock", { size: 18 })),
          historyBox);
      })
      : h("p", { class: "muted" }, "Ничего не нашлось."));
  }

  const infoText = () => `Цены на ${date(meta.pricesAsOf)}. Цена производителя считается как MSRP × курс ${meta.usdRate ?? "?"} ₽ за $ × НДС ${Math.round((meta.vat ?? 0.22) * 100)}%.`;

  mount(container,
    h("div", { class: "prices" },
      h("div", { class: "prices__toolbar" }, tabs, search),
      editable ? h("p", { class: "prices__hint" }, "Измените цену и нажмите Enter: она сразу появится у покупателей. Пустое поле — «цену уточняйте».") : h("p", { class: "prices__hint" }, "Менять цены может администратор."),
      rows,
      info));

  (async () => {
    try {
      const data = await get("/api/staff/prices");
      items = data.items;
      meta = data.meta;
      info.textContent = infoText();
      drawTabs();
      drawRows();
    } catch (e) {
      mount(rows, h("p", { class: "form-error" }, e.message));
    }
  })();
  return null;
}
