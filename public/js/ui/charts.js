// Простые графики для отчётов на HTML/CSS: столбцы по дням и горизонтальные полоски.
// Один цвет на серию, тонкие метки, подсказка при наведении и та же информация таблицей.
import { h } from "../core/dom.js";

/** «Красивый» верх шкалы: 1, 2, 5 × 10ⁿ. */
function niceMax(v) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

function tableView(caption, rows, headers) {
  return h("details", { class: "viz-table" },
    h("summary", null, "Показать таблицей"),
    h("table", null,
      h("caption", { class: "visually-hidden" }, caption),
      h("thead", null, h("tr", null, headers.map((x) => h("th", { scope: "col" }, x)))),
      h("tbody", null, rows.map((r) => h("tr", null, r.map((c, i) => (i === 0 ? h("th", { scope: "row" }, c) : h("td", null, c))))))));
}

/**
 * Столбцы: data = [{ label, short, value }], short — подпись под осью (можно пустую).
 * format(value) — как писать значение; unit(value) — слово после числа в подсказке.
 */
export function columnChart({ title, data, format = String, unit = () => "", height = 180 }) {
  const max = niceMax(Math.max(...data.map((d) => d.value), 1));
  const ticks = [0, max / 2, max];
  const tip = h("div", { class: "viz-tip", role: "presentation" });
  tip.hidden = true;
  const plot = h("div", { class: "colchart__plot", style: { height: `${height}px` } });

  const show = (el, d) => {
    tip.replaceChildren(h("b", null, `${format(d.value)} ${unit(d.value)}`.trim()), h("span", null, d.label));
    tip.hidden = false;
    const box = plot.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    tip.style.left = `${r.left - box.left + r.width / 2}px`;
    tip.style.top = `${Math.max(0, r.top - box.top)}px`;
  };
  const hide = () => {
    tip.hidden = true;
  };

  plot.append(
    h("div", { class: "colchart__grid", "aria-hidden": "true" },
      ticks.map((t) => h("span", { class: "colchart__tick", style: { bottom: `${(t / max) * 100}%` } }, h("i", null, format(t))))),
    h("div", { class: "colchart__cols" },
      data.map((d) => {
        const col = h("button", {
          type: "button",
          class: ["colchart__col", d.value === 0 && "is-zero"],
          "aria-label": `${d.label}: ${format(d.value)} ${unit(d.value)}`.trim(),
          onPointerenter: (e) => show(e.currentTarget, d),
          onPointerleave: hide,
          onFocus: (e) => show(e.currentTarget, d),
          onBlur: hide,
        }, h("span", { class: "colchart__bar", style: { height: `${(d.value / max) * 100}%` } }));
        return col;
      })),
    tip);

  return h("figure", { class: "viz colchart" },
    title ? h("figcaption", { class: "viz__title" }, title) : null,
    plot,
    h("div", { class: "colchart__x", "aria-hidden": "true" }, data.map((d) => h("span", null, d.short || ""))),
    tableView(title || "Данные графика", data.map((d) => [d.label, `${format(d.value)} ${unit(d.value)}`.trim()]), ["Период", "Значение"]));
}

/** Горизонтальные полоски с подписью значения на конце: data = [{ label, value }]. */
export function barList({ title, data, format = String, empty = "Пока нет данных" }) {
  const max = Math.max(...data.map((d) => d.value), 0);
  return h("figure", { class: "viz barlist" },
    title ? h("figcaption", { class: "viz__title" }, title) : null,
    data.length && max > 0
      ? h("ul", { class: "barlist__rows" }, data.map((d) => h("li", { class: "barlist__row" },
        h("span", { class: "barlist__label" }, d.label),
        h("span", { class: "barlist__track", "aria-hidden": "true" },
          h("span", { class: "barlist__bar", style: { width: `${Math.max(1.5, (d.value / max) * 100)}%` } })),
        h("span", { class: "barlist__value" }, format(d.value)))))
      : h("p", { class: "muted small" }, empty));
}
