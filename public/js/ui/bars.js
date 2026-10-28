// Полоски вместо цифр: где норма, где не хватает. 100% = ровно столько, сколько нужно для цели.
import { h } from "../core/dom.js";
import { fps } from "../engine/format.js";

const MAX = 1.5;
const pct = (r) => Math.round((Math.min(Math.max(r, 0), MAX) / MAX) * 1000) / 10;

export function bars(list, { bottleneck = null, title = null } = {}) {
  return h("div", { class: "bars" },
    title ? h("p", { class: "bars__title" }, title) : null,
    ...list.map((b) => h("div", { class: ["bar", `bar--${b.status}`, b.key === bottleneck && "is-bottleneck"] },
      h("div", { class: "bar__head" },
        h("span", { class: "bar__label" }, b.label, b.key === bottleneck ? h("span", { class: "bar__flag" }, "узкое место") : null),
        h("span", { class: "bar__caption" }, b.caption)),
      h("div", {
        class: "bar__track",
        role: "meter",
        "aria-label": `${b.label}: ${Math.round(b.ratio * 100)}% от нужного`,
        "aria-valuemin": "0",
        "aria-valuemax": String(MAX * 100),
        "aria-valuenow": String(Math.round(b.ratio * 100)),
      },
        h("span", { class: "bar__fill", style: { width: `${pct(b.ratio)}%` } }),
        h("span", { class: "bar__target", title: "столько нужно" })))),
    h("p", { class: "bars__legend" }, h("span", { class: "bars__tick" }), "черта — столько нужно для задачи; «до N кадров» — потолок детали, вместе они дают меньше"));
}

/** Сравнение «было → стало» для одной величины. */
export function compareBar({ label, before, after, max, format = (v) => String(Math.round(v)) }) {
  const top = max || Math.max(before, after) * 1.1 || 1;
  return h("div", { class: "cbar" },
    h("div", { class: "cbar__head" },
      h("span", { class: "cbar__label" }, label),
      h("span", { class: "cbar__values" }, h("span", { class: "cbar__before" }, format(before)), " → ", h("b", null, format(after)))),
    h("div", { class: "cbar__track", "aria-hidden": "true" },
      h("span", { class: "cbar__after", style: { width: `${Math.min(100, (after / top) * 100)}%` } }),
      h("span", { class: "cbar__before-fill", style: { width: `${Math.min(100, (before / top) * 100)}%` } })));
}

const RES_NAME = { "1440p": "в 2K", "2160p": "в 4K" };

/**
 * Справочная строка под кадрами: та же игра на мониторе побольше (CS2 в 2K и 4K).
 * В вердикт не входит — прикидка, пока нет тестов. prev — прогноз «как было», для апгрейда.
 */
export function fpsExtras(est, prev = null) {
  if (!est?.extras?.length) return null;
  const parts = est.extras.map((g, i) => {
    const was = prev?.extras?.[i];
    return `${RES_NAME[g.resolution] || g.resolution} ${fps(g.fps)}${was ? ` (было ${fps(was.fps)})` : ""}`;
  });
  return h("p", { class: "fps-extras" }, `${est.extras[0].name} ${parts.join(", ")} к/с — прикидка по видеокарте, без тестов.`);
}

