// Корпус ПК в разрезе: детали «встают» в свои места. Главный визуальный объект интерфейса.
// Используется и в конструкторе (слоты кликабельны), и в апгрейде («твой ПК», узкое место светится).
import { h } from "../core/dom.js";
import { icon, PART_ICON } from "./icons.js";

const STATE_LABEL = { bad: "Не подходит", warn: "Есть риск", focus: "Узкое место", new: "Новая" };

function media(slot) {
  if (slot.img) return h("span", { class: "slot__media slot__media--photo" }, h("img", { src: slot.img, alt: "", loading: "lazy", decoding: "async" }));
  return h("span", { class: "slot__media" }, icon(PART_ICON[slot.type] || "box", { size: 28 }));
}

function slotNode(slot, interactive) {
  const state = slot.state || (slot.name ? "ok" : "empty");
  const content = [
    media(slot),
    h("span", { class: "slot__text" },
      h("span", { class: "slot__title" }, slot.title),
      h("span", { class: "slot__name" }, slot.name || (interactive ? "Выбрать" : "не указано")),
      slot.meta ? h("span", { class: "slot__meta" }, slot.meta) : null),
    STATE_LABEL[state] ? h("span", { class: "slot__badge" }, STATE_LABEL[state]) : null,
  ];
  const cls = ["slot", `slot--${slot.type}`, `is-${state}`];
  if (interactive && slot.onClick) {
    return h("button", {
      type: "button",
      class: cls,
      "aria-label": `${slot.title}: ${slot.name || "не выбрано"}${STATE_LABEL[state] ? `, ${STATE_LABEL[state]}` : ""}`,
      onClick: () => slot.onClick(slot.type),
    }, content);
  }
  return h("div", { class: cls }, content);
}

/**
 * slots: { case, motherboard, cpu, cooler, ram, gpu, storage, psu } →
 *        { type, title, name, meta, img, state: empty|ok|warn|bad|focus|new, onClick }
 * status: incomplete | ok | warn | error — от него зависит подсветка вентиляторов.
 */
export function caseView({ slots, status = "incomplete", interactive = true, celebrate = false, label = "Корпус компьютера" }) {
  const s = (t) => (slots[t] ? slotNode({ type: t, ...slots[t] }, interactive) : null);
  return h("div", { class: ["pccase", `pccase--${status}`, celebrate && "is-celebrate"], role: "group", "aria-label": label },
    slots.case ? h("div", { class: "pccase__top" }, s("case")) : null,
    h("div", { class: "pccase__frame" },
      h("div", { class: "pccase__fans", "aria-hidden": "true" }, h("span"), h("span"), h("span")),
      h("div", { class: "pccase__board" },
        s("cpu"),
        s("cooler"),
        s("ram"),
        s("gpu"),
        s("motherboard")),
      h("div", { class: "pccase__basement" },
        s("psu"),
        s("storage")),
      h("div", { class: "pccase__glass", "aria-hidden": "true" })),
    h("div", { class: "pccase__feet", "aria-hidden": "true" }, h("span"), h("span")));
}
