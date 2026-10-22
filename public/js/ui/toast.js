// Короткие уведомления внизу экрана. Можно добавить действие, например «Вернуть».
import { h } from "../core/dom.js";
import { icon } from "./icons.js";

export function toast(text, { tone = "ok", ms = 3200, action = null } = {}) {
  const root = document.getElementById("toasts");
  if (!root) return;
  const close = () => {
    el.classList.remove("is-in");
    setTimeout(() => el.remove(), 250);
  };
  const el = h("div", { class: ["toast", `toast--${tone}`], role: tone === "bad" ? "alert" : "status" },
    icon(tone === "bad" ? "warn" : tone === "warn" ? "info" : "check", { size: 20 }),
    h("span", null, text),
    action
      ? h("button", {
        class: "toast__action",
        type: "button",
        onClick: () => {
          action.onClick();
          close();
        },
      }, action.label)
      : null);
  root.append(el);
  requestAnimationFrame(() => el.classList.add("is-in"));
  setTimeout(close, action ? Math.max(ms, 6000) : ms);
}
