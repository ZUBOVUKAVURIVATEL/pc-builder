// Ползунок с дискретными засечками для расширяемых диапазонов (ОЗУ, мощность БП).
import { h } from "../core/dom.js";
import { icon } from "./icons.js";

/**
 * options:
 *   label: string
 *   unit: string (например, "ГБ" или "Вт")
 *   values: number[] (например, [8, 16, 24, 32, 48, 64, 96, 128])
 *   value: number | null
 *   onChange: (val: number | null) => void
 *   majorTicks?: number[] | ((val: number, i: number, arr: number[]) => boolean)
 *   allowClear?: boolean
 */
export function steppedSlider({
  label,
  unit = "",
  values = [],
  value = null,
  onChange,
  majorTicks = null,
  allowClear = true,
}) {
  let current = value != null ? Number(value) : null;

  // Если переданное значение нестандартное, добавляем его в список и сортируем
  const allValues = [...new Set([...values, current].filter((x) => x != null && Number.isFinite(x)))].sort((a, b) => a - b);

  function indexOf(val) {
    if (val == null) return -1;
    let closestIdx = 0;
    let minDiff = Infinity;
    for (let i = 0; i < allValues.length; i++) {
      const diff = Math.abs(allValues[i] - val);
      if (diff < minDiff) {
        minDiff = diff;
        closestIdx = i;
      }
    }
    return closestIdx;
  }

  const badge = h("span", { class: "stepped-slider__badge" });
  const clearBtn = h("button", {
    type: "button",
    class: "stepped-slider__clear",
    title: "Снять выбор",
    "aria-label": "Снять выбор",
    onClick: () => select(null, true),
  }, icon("close", { size: 14 }));

  const range = h("input", {
    type: "range",
    class: "stepped-slider__input",
    min: 0,
    max: Math.max(0, allValues.length - 1),
    step: 1,
    "aria-label": label,
    onInput: (e) => {
      const idx = Number(e.target.value);
      select(allValues[idx], true);
    },
  });

  const ticksContainer = h("div", { class: "stepped-slider__ticks", "aria-hidden": "true" });

  function isMajor(v, i) {
    if (typeof majorTicks === "function") return majorTicks(v, i, allValues);
    if (Array.isArray(majorTicks)) return majorTicks.includes(v);
    // По умолчанию: первый, последний и каждый второй/третий
    return i === 0 || i === allValues.length - 1 || allValues.length <= 7 || i % 2 === 0;
  }

  // Создаем засечки
  allValues.forEach((v, i) => {
    const pct = (i / (allValues.length - 1)) * 100;
    const major = isMajor(v, i);
    const mark = h("button", {
      type: "button",
      class: ["stepped-slider__mark", major && "is-major"],
      style: { left: `${pct}%` },
      title: `${v} ${unit}`.trim(),
      onClick: (e) => {
        e.preventDefault();
        select(v, true);
      },
    },
      h("span", { class: "stepped-slider__pip" }),
      major ? h("span", { class: "stepped-slider__mark-label" }, String(v)) : null);
    ticksContainer.appendChild(mark);
  });

  function sync() {
    const idx = indexOf(current);
    const hasValue = current != null;
    clearBtn.hidden = !allowClear || !hasValue;

    if (hasValue) {
      badge.textContent = `${current} ${unit}`.trim();
      badge.classList.remove("is-empty");
      range.value = String(idx);
      const pct = (idx / (allValues.length - 1)) * 100;
      range.style.setProperty("--progress", `${pct}%`);
      range.setAttribute("aria-valuetext", `${current} ${unit}`.trim());
    } else {
      badge.textContent = "не указано";
      badge.classList.add("is-empty");
      range.value = "0";
      range.style.setProperty("--progress", "0%");
      range.setAttribute("aria-valuetext", "не указано");
    }

    // Подсветка засечек
    Array.from(ticksContainer.children).forEach((el, i) => {
      const active = hasValue && allValues[i] === current;
      el.classList.toggle("is-active", active);
    });
  }

  function select(val, fire) {
    const changed = val !== current;
    current = val;
    sync();
    if (fire && changed) onChange?.(current);
  }

  sync();

  const node = h("div", { class: "stepped-slider" },
    h("div", { class: "stepped-slider__head" },
      h("span", { class: "field__label" }, label),
      h("div", { class: "stepped-slider__value-wrap" }, badge, clearBtn)),
    h("div", { class: "stepped-slider__track-wrap" },
      range,
      ticksContainer));

  return {
    node,
    set: (v) => select(v != null ? Number(v) : null, false),
    get: () => current,
  };
}
