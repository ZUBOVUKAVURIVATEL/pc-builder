// Цены: менеджер смотрит, администратор меняет. Рядом видно, насколько цена выше рекомендованной
// производителем, а у каждой детали есть история изменений. Много цен разом — через таблицу:
// скачать, поправить в Excel, загрузить обратно и проверить изменения до записи.
import { h, mount, debounce } from "../../core/dom.js";
import { get, put, post } from "../../core/api.js";
import { store } from "../../core/store.js";
import { loadCatalog } from "../../core/db.js";
import { PART_TYPES, PART_SHORT } from "../../engine/constants.js";
import { markupTone } from "../../engine/pricing.js";
import { rub, percent, dateTime, date, plural } from "../../engine/format.js";
import { parsePriceCsv, parsePriceRows, decodeText } from "../../engine/priceCsv.js";
import { readXlsx, isZip } from "../../engine/xlsx.js";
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

const localToday = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

const PRICES = ["цена", "цены", "цен"];
const LINES = ["строка", "строки", "строк"];

async function downloadCsv() {
  try {
    const res = await fetch("/api/staff/prices/export", { credentials: "same-origin" });
    if (!res.ok) throw new Error((await res.json().catch(() => null))?.error || `Ошибка ${res.status}`);
    const name = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") || "")?.[1] || "prices.csv";
    const url = URL.createObjectURL(await res.blob());
    const a = h("a", { href: url, download: name, hidden: true });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  } catch (e) {
    toast(e.message, { tone: "bad" });
  }
}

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

  // ---------------------------------------------------------------- загрузка прайса
  const importBox = h("section", { class: "panel price-import", "aria-label": "Загрузка прайса" });
  importBox.hidden = true;
  const fileInput = h("input", {
    type: "file",
    accept: ".csv,.txt,.xlsx,text/csv,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    hidden: true,
    onChange: async (e) => {
      const file = e.target.files?.[0];
      e.target.value = "";
      if (!file) return;
      if (file.size > 5 * 1024 * 1024) {
        toast("Файл больше 5 МБ: это не похоже на таблицу цен.", { tone: "bad" });
        return;
      }
      try {
        showImport(file.name, await readPriceFile(new Uint8Array(await file.arrayBuffer())));
      } catch (ex) {
        toast(ex.message, { tone: "bad" });
      }
    },
  });

  // xlsx — это zip; старый .xls (OLE) не читаем и честно об этом говорим.
  async function readPriceFile(bytes) {
    if (isZip(bytes)) return parsePriceRows(await readXlsx(bytes), items);
    if (bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0) {
      throw new Error("Старый формат .xls не читаю: сохраните таблицу как .xlsx или CSV.");
    }
    return parsePriceCsv(decodeText(bytes), items);
  }

  function closeImport() {
    importBox.hidden = true;
    importBox.replaceChildren();
  }

  function changeRow(c) {
    const delta = c.old && c.price ? percent(c.price / c.old - 1, { sign: true }) : null;
    return h("li", { class: ["price-import__row", c.suspicious && "is-suspicious"] },
      h("span", { class: "price-import__type" }, PART_SHORT[c.type]),
      h("span", { class: "price-import__name" }, c.name, c.by === "name" ? h("span", { class: "muted" }, " (нашёл по названию)") : null),
      h("span", { class: "price-import__prices" },
        h("s", null, rub(c.old)), h("span", { "aria-hidden": "true" }, " → "), h("b", null, rub(c.price))),
      h("span", { class: "price-import__delta" },
        c.suspicious ? h("span", { class: "tag tag--warn", title: "Цена изменилась больше чем вдвое: проверьте, нет ли опечатки" }, `проверьте: ${delta}`) : delta));
  }

  function showImport(fileName, result) {
    const n = result.changes.length;
    const head = h("h2", { class: "price-import__title", tabindex: "-1" }, `Прайс «${fileName}»`);
    const err = h("p", { class: "form-error", role: "alert" });
    const parts = [];
    if (n) parts.push(`${n % 10 === 1 && n % 100 !== 11 ? "Изменится" : "Изменятся"} ${n} ${plural(n, PRICES)}`);
    if (result.unchanged) parts.push(`${n ? "без изменений" : "Без изменений"} ${result.unchanged}`);
    const bad = result.errors.length;
    const summary = result.fatal
      ? result.errors[0].text
      : `${parts.join(", ") || "Ни одна строка не подошла"}.${bad ? ` ${bad} ${plural(bad, LINES)} не ${bad === 1 ? "загрузится" : "загрузятся"}: список ниже.` : ""}`;
    const asOf = h("input", { class: "input", type: "date", id: "imp-date", value: localToday(), max: localToday(), required: true });
    const source = h("input", { class: "input", id: "imp-source", maxlength: 40, value: meta.pricesSource || "DNS", placeholder: "Например, DNS" });
    const apply = h("button", {
      class: "btn btn--primary",
      type: "button",
      disabled: result.fatal || (!n && !result.unchanged),
      onClick: async () => {
        err.textContent = "";
        apply.disabled = true;
        try {
          const r = await post("/api/staff/prices/import", {
            rows: result.changes.map(({ type, id, price }) => ({ type, id, price })),
            asOf: asOf.value,
            source: source.value.trim(),
          });
          closeImport();
          toast(r.changed ? `Цены обновлены: ${r.changed} ${plural(r.changed, PRICES)}` : `Цены актуальны на ${date(r.pricesAsOf)}`);
          await load();
          refreshCatalog();
        } catch (e) {
          err.textContent = e.message;
          apply.disabled = false;
        }
      },
    }, n ? `Применить: ${n} ${plural(n, PRICES)}` : "Цены совпадают, обновить дату");
    const shown = result.changes.slice().sort((a, b) => Number(b.suspicious) - Number(a.suspicious) || a.line - b.line);
    mount(importBox,
      h("div", { class: "price-import__head" },
        head,
        h("button", { class: "icon-btn", type: "button", "aria-label": "Закрыть без изменений", title: "Закрыть без изменений", onClick: closeImport }, icon("close", { size: 18 }))),
      h("p", { class: "price-import__summary" }, summary),
      result.fatal ? null : h("div", { class: "price-import__fields" },
        h("div", { class: "field" }, h("label", { class: "field__label", for: "imp-date" }, "Цены на дату"), asOf),
        h("div", { class: "field" }, h("label", { class: "field__label", for: "imp-source" }, "Откуда цены"), source)),
      n ? h("ul", { class: "price-import__list" }, shown.slice(0, 300).map(changeRow),
        n > 300 ? h("li", { class: "muted small" }, `…и ещё ${n - 300}`) : null) : null,
      bad && !result.fatal ? h("details", { class: "price-import__errors", open: bad <= 5 },
        h("summary", null, `Не загрузится: ${bad} ${plural(bad, LINES)}`),
        h("ul", null, result.errors.slice(0, 200).map((e) => h("li", null, e.line ? h("b", null, `Строка ${e.line}. `) : null, e.text)))) : null,
      err,
      h("div", { class: "price-import__actions" },
        result.fatal ? null : apply,
        h("button", { class: "btn btn--ghost", type: "button", onClick: closeImport }, result.fatal ? "Закрыть" : "Отмена")));
    importBox.hidden = false;
    head.focus();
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

  const infoText = () => `Цены на ${date(meta.pricesAsOf)}${meta.pricesSource ? `, источник: ${meta.pricesSource}` : ""}. Цена производителя считается как MSRP × курс ${meta.usdRate ?? "?"} ₽ за $ × НДС ${Math.round((meta.vat ?? 0.22) * 100)}%.`;

  const actions = h("div", { class: "prices__actions" },
    h("button", { class: "btn btn--sm", type: "button", onClick: downloadCsv }, icon("download", { size: 18 }), "Скачать таблицу цен"),
    editable ? h("button", { class: "btn btn--sm", type: "button", onClick: () => fileInput.click() }, icon("upload", { size: 18 }), "Загрузить прайс") : null,
    editable ? fileInput : null);

  mount(container,
    h("div", { class: "prices" },
      h("div", { class: "prices__toolbar" }, tabs, search),
      h("div", { class: "prices__bar" },
        editable
          ? h("p", { class: "prices__hint" }, "Измените цену и нажмите Enter: она сразу появится на сайте. Пустое поле — «цену уточни». Много цен разом удобнее поменять в таблице: скачайте её, поправьте в Excel и загрузите обратно (CSV или xlsx).")
          : h("p", { class: "prices__hint" }, "Менять цены может администратор."),
        actions),
      importBox,
      rows,
      info));

  async function load() {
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
  }
  load();
  return null;
}
