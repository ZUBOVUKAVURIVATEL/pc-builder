// Реплика кота-консультанта в духе визуальной новеллы: портрет, имя, облачко, варианты ответа.
import { h } from "../core/dom.js";
import { mascot } from "./mascot.js";

export function speech({ mood = "hi", lines = [], size = 200, compact = false, after = null, name = "Шуруп" } = {}) {
  return h("div", { class: ["speech", compact && "speech--compact"] },
    h("div", { class: "speech__cat" }, mascot({ mood, size })),
    h("div", { class: "speech__body" },
      h("p", { class: "speech__name" }, name),
      h("div", { class: "speech__bubble" }, ...lines.filter(Boolean).map((l) => (typeof l === "string" ? h("p", null, l) : l))),
      after));
}
