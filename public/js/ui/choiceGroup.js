// Группа взаимоисключающих кнопок: чипы целей, плитки, «8 / 16 / 32 ГБ».
// Ведёт себя как системные радиокнопки: Tab попадает только на выбранную, стрелки переключают.
import { h } from "../core/dom.js";
import { icon as iconNode } from "./icons.js";

const STEP = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/**
 * options: [{ id, label, icon?, hint?, className?, disabled? }]
 * render(option) — своё содержимое кнопки вместо «иконка + подпись».
 * Возвращает { node, set(id), get() }; set не вызывает onChange.
 */
export function choiceGroup({ options, value = null, onChange, label, className = "chips", itemClass = "chip", render = null, allowDeselect = false }) {
  let current = value;
  const buttons = options.map((o) => h("button", {
    type: "button",
    class: [itemClass, o.className],
    role: "radio",
    title: o.hint || null,
    disabled: Boolean(o.disabled),
    "aria-disabled": o.disabled ? "true" : null,
    onClick: () => select(o.id, true),
  }, render ? render(o) : [o.icon ? iconNode(o.icon, { size: 18 }) : null, o.label]));

  function sync() {
    let focusable = false;
    buttons.forEach((b, i) => {
      const on = current !== null && current !== undefined && current !== "" && String(options[i].id) === String(current);
      b.setAttribute("aria-checked", String(on));
      b.tabIndex = on ? 0 : -1;
      focusable ||= on;
    });
    if (!focusable && buttons[0]) buttons[0].tabIndex = 0;
  }

  function select(id, fire) {
    const next = (allowDeselect && String(id) === String(current)) ? null : id;
    const changed = String(next) !== String(current);
    current = next;
    sync();
    if (fire && changed) onChange?.(next);
  }

  function onKey(e) {
    const i = buttons.indexOf(document.activeElement);
    if (i < 0) return;
    let next = null;
    if (e.key in STEP) {
      next = i;
      for (let k = 0; k < buttons.length; k++) {
        next = (next + STEP[e.key] + buttons.length) % buttons.length;
        if (!options[next].disabled) break;
      }
    } else if (e.key === "Home") next = options.findIndex((o) => !o.disabled);
    else if (e.key === "End") next = options.length - 1 - [...options].reverse().findIndex((o) => !o.disabled);
    if (next === null || next < 0 || options[next].disabled) return;
    e.preventDefault();
    buttons[next].focus();
    select(options[next].id, true);
  }

  const node = h("div", { class: className, role: "radiogroup", "aria-label": label, onKeydown: onKey }, buttons);
  sync();
  return { node, set: (id) => select(id, false), get: () => current };
}
