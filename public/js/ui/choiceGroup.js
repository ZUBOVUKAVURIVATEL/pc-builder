// Группа взаимоисключающих кнопок: чипы целей, плитки, «8 / 16 / 32 ГБ».
// Ведёт себя как системные радиокнопки: Tab попадает только на выбранную, стрелки переключают.
import { h } from "../core/dom.js";
import { icon as iconNode } from "./icons.js";

const STEP = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/**
 * options: [{ id, label, icon?, hint?, className? }]
 * render(option) — своё содержимое кнопки вместо «иконка + подпись».
 * Возвращает { node, set(id), get() }; set не вызывает onChange.
 */
export function choiceGroup({ options, value = null, onChange, label, className = "chips", itemClass = "chip", render = null }) {
  let current = value;
  const buttons = options.map((o) => h("button", {
    type: "button",
    class: [itemClass, o.className],
    role: "radio",
    title: o.hint || null,
    onClick: () => select(o.id, true),
  }, render ? render(o) : [o.icon ? iconNode(o.icon, { size: 18 }) : null, o.label]));

  function sync() {
    let focusable = false;
    buttons.forEach((b, i) => {
      const on = String(options[i].id) === String(current);
      b.setAttribute("aria-checked", String(on));
      b.tabIndex = on ? 0 : -1;
      focusable ||= on;
    });
    if (!focusable && buttons[0]) buttons[0].tabIndex = 0;
  }

  function select(id, fire) {
    const changed = String(id) !== String(current);
    current = id;
    sync();
    if (fire && changed) onChange?.(id);
  }

  function onKey(e) {
    const i = buttons.indexOf(document.activeElement);
    if (i < 0) return;
    let next = null;
    if (e.key in STEP) next = (i + STEP[e.key] + buttons.length) % buttons.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = buttons.length - 1;
    if (next === null) return;
    e.preventDefault();
    buttons[next].focus();
    select(options[next].id, true);
  }

  const node = h("div", { class: className, role: "radiogroup", "aria-label": label, onKeydown: onKey }, buttons);
  sync();
  return { node, set: (id) => select(id, false), get: () => current };
}
