// Шуруп — кот-консультант. Нарисован кодом (SVG), меняет настроение по ситуации.
// Настроения: hi, happy, think, worry, wow, sad, money.
import { svg } from "../core/dom.js";

const S = svg;

function eyes(mood) {
  const L = 92;
  const R = 148;
  const Y = 108;
  const pupil = (x, y, rx = 11, ry = 14) => [
    S("ellipse", { cx: x, cy: y, rx, ry, fill: "var(--cat-eye)" }),
    S("circle", { cx: x + 4, cy: y - 5, r: 4.2, fill: "#fff" }),
    S("circle", { cx: x - 3, cy: y + 5, r: 1.8, fill: "#fff", opacity: 0.85 }),
  ];
  switch (mood) {
    case "happy":
      return S("g", { class: "cat__eyes" },
        S("path", { d: `M${L - 12} ${Y + 3} Q${L} ${Y - 12} ${L + 12} ${Y + 3}`, stroke: "var(--cat-eye)", "stroke-width": 6, fill: "none", "stroke-linecap": "round" }),
        S("path", { d: `M${R - 12} ${Y + 3} Q${R} ${Y - 12} ${R + 12} ${Y + 3}`, stroke: "var(--cat-eye)", "stroke-width": 6, fill: "none", "stroke-linecap": "round" }));
    case "think":
      return S("g", { class: "cat__eyes" },
        S("ellipse", { cx: L, cy: Y, rx: 11, ry: 14, fill: "var(--cat-eye)" }),
        S("ellipse", { cx: R, cy: Y, rx: 11, ry: 14, fill: "var(--cat-eye)" }),
        S("circle", { cx: L + 5, cy: Y - 8, r: 4.2, fill: "#fff" }),
        S("circle", { cx: R + 5, cy: Y - 8, r: 4.2, fill: "#fff" }),
        S("path", { d: `M${L - 13} ${Y - 22} L${L + 10} ${Y - 25}`, stroke: "var(--cat-stripe)", "stroke-width": 5, "stroke-linecap": "round" }));
    case "worry":
      return S("g", { class: "cat__eyes" },
        ...pupil(L, Y + 2, 9.5, 12),
        ...pupil(R, Y + 2, 9.5, 12),
        S("path", { d: `M${L - 14} ${Y - 18} L${L + 9} ${Y - 25}`, stroke: "var(--cat-stripe)", "stroke-width": 5, "stroke-linecap": "round" }),
        S("path", { d: `M${R + 14} ${Y - 18} L${R - 9} ${Y - 25}`, stroke: "var(--cat-stripe)", "stroke-width": 5, "stroke-linecap": "round" }));
    case "wow":
      return S("g", { class: "cat__eyes" },
        S("circle", { cx: L, cy: Y, r: 15, fill: "var(--cat-eye)" }),
        S("circle", { cx: R, cy: Y, r: 15, fill: "var(--cat-eye)" }),
        S("path", { d: `M${L + 4} ${Y - 12} l2 5 5 2 -5 2 -2 5 -2 -5 -5 -2 5 -2z`, fill: "#fff" }),
        S("path", { d: `M${R + 4} ${Y - 12} l2 5 5 2 -5 2 -2 5 -2 -5 -5 -2 5 -2z`, fill: "#fff" }));
    case "sad":
      return S("g", { class: "cat__eyes" },
        S("path", { d: `M${L - 12} ${Y - 2} Q${L} ${Y + 10} ${L + 12} ${Y - 2}`, stroke: "var(--cat-eye)", "stroke-width": 6, fill: "none", "stroke-linecap": "round" }),
        S("path", { d: `M${R - 12} ${Y - 2} Q${R} ${Y + 10} ${R + 12} ${Y - 2}`, stroke: "var(--cat-eye)", "stroke-width": 6, fill: "none", "stroke-linecap": "round" }));
    case "money":
      return S("g", { class: "cat__eyes" },
        S("circle", { cx: L, cy: Y, r: 15, fill: "#2a9d63" }),
        S("circle", { cx: R, cy: Y, r: 15, fill: "#2a9d63" }),
        S("text", { x: L, y: Y + 7, "text-anchor": "middle", "font-size": 22, "font-weight": 700, fill: "#fff", "font-family": "var(--font-display)" }, "₽"),
        S("text", { x: R, y: Y + 7, "text-anchor": "middle", "font-size": 22, "font-weight": 700, fill: "#fff", "font-family": "var(--font-display)" }, "₽"));
    default:
      return S("g", { class: "cat__eyes" }, ...pupil(L, Y), ...pupil(R, Y));
  }
}

function mouth(mood) {
  const stroke = { stroke: "var(--cat-eye)", "stroke-width": 3.2, fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" };
  switch (mood) {
    case "hi":
    case "happy":
      return S("path", { d: "M108 134 Q120 152 132 134 Z", fill: "#b5475c", stroke: "var(--cat-eye)", "stroke-width": 3, "stroke-linejoin": "round" });
    case "wow":
      return S("ellipse", { cx: 120, cy: 141, rx: 7, ry: 9, fill: "#b5475c", stroke: "var(--cat-eye)", "stroke-width": 3 });
    case "worry":
      return S("path", { d: "M108 140 q4 -5 8 0 q4 5 8 0 q4 -5 8 0", ...stroke });
    case "sad":
      return S("path", { d: "M110 142 Q120 132 130 142", ...stroke });
    case "think":
      return S("path", { d: "M113 138 L128 136", ...stroke });
    default:
      return S("path", { d: "M110 133 Q115 140 120 133 Q125 140 130 133", ...stroke });
  }
}

function extras(mood) {
  const out = [];
  if (mood === "happy" || mood === "hi") {
    out.push(S("ellipse", { cx: 72, cy: 128, rx: 11, ry: 7, fill: "#f4a7b9", opacity: 0.55 }));
    out.push(S("ellipse", { cx: 168, cy: 128, rx: 11, ry: 7, fill: "#f4a7b9", opacity: 0.55 }));
  }
  if (mood === "worry") {
    out.push(S("path", { d: "M212 62 q9 13 0 20 q-9 -7 0 -20z", fill: "#7cc8ee", stroke: "#3d8fb8", "stroke-width": 2 }));
  }
  if (mood === "think") {
    out.push(S("circle", { cx: 196, cy: 56, r: 5, fill: "var(--cat-light)", stroke: "var(--cat-stripe)", "stroke-width": 2 }));
    out.push(S("circle", { cx: 210, cy: 38, r: 8, fill: "var(--cat-light)", stroke: "var(--cat-stripe)", "stroke-width": 2 }));
  }
  return out;
}

function paw(mood) {
  if (mood === "hi") {
    // Лапа машет: локоть у тела, ладошка с подушечками повёрнута к зрителю.
    return S("g", { class: "cat__wave" },
      S("path", { d: "M72 198 C60 188 46 176 37 161", stroke: "var(--cat-fur)", "stroke-width": 20, fill: "none", "stroke-linecap": "round" }),
      S("ellipse", { cx: 33, cy: 150, rx: 16, ry: 18, fill: "var(--cat-fur)" }),
      S("ellipse", { cx: 33, cy: 155, rx: 7.5, ry: 6.5, fill: "var(--cat-ear)" }),
      S("circle", { cx: 23.5, cy: 144.5, r: 3.4, fill: "var(--cat-ear)" }),
      S("circle", { cx: 32.5, cy: 140, r: 3.4, fill: "var(--cat-ear)" }),
      S("circle", { cx: 42, cy: 144.5, r: 3.4, fill: "var(--cat-ear)" }));
  }
  if (mood === "think") {
    return S("ellipse", { cx: 108, cy: 172, rx: 16, ry: 13, fill: "var(--cat-fur)", stroke: "var(--cat-stripe)", "stroke-width": 2.5 });
  }
  return null;
}

/**
 * mascot({ mood: 'hi', size: 280 }) → <svg>
 */
export function mascot({ mood = "hi", size = 240, label = "Кот Шуруп" } = {}) {
  const fur = "var(--cat-fur)";
  const stripe = "var(--cat-stripe)";
  const light = "var(--cat-light)";
  const gear = "var(--cat-gear)";
  return S("svg", { class: ["cat", `cat--${mood}`], viewBox: "0 0 240 250", width: size, height: size * (250 / 240), role: "img", "aria-label": label },
    // хвост
    S("path", { class: "cat__tail", d: "M178 222 C214 222 222 186 206 162 C198 150 210 140 218 150", stroke: fur, "stroke-width": 16, fill: "none", "stroke-linecap": "round" }),
    S("path", { d: "M207 166 l10 -6 M212 182 l11 -2", stroke: stripe, "stroke-width": 4, "stroke-linecap": "round" }),
    // тело
    S("ellipse", { cx: 120, cy: 206, rx: 66, ry: 44, fill: fur }),
    S("ellipse", { cx: 120, cy: 212, rx: 36, ry: 32, fill: light }),
    S("ellipse", { cx: 94, cy: 244, rx: 18, ry: 9, fill: light, stroke: stripe, "stroke-width": 2 }),
    S("ellipse", { cx: 146, cy: 244, rx: 18, ry: 9, fill: light, stroke: stripe, "stroke-width": 2 }),
    // уши
    S("path", { d: "M54 84 L60 26 L104 62 Z", fill: fur, stroke: fur, "stroke-width": 12, "stroke-linejoin": "round" }),
    S("path", { d: "M186 84 L180 26 L136 62 Z", fill: fur, stroke: fur, "stroke-width": 12, "stroke-linejoin": "round" }),
    S("path", { d: "M66 72 L69 42 L92 61 Z", fill: "var(--cat-ear)" }),
    S("path", { d: "M174 72 L171 42 L148 61 Z", fill: "var(--cat-ear)" }),
    // голова
    S("ellipse", { cx: 120, cy: 112, rx: 80, ry: 62, fill: fur }),
    S("path", { d: "M108 58 L110 76 M120 54 L120 74 M132 58 L130 76", stroke: stripe, "stroke-width": 5, "stroke-linecap": "round" }),
    S("path", { d: "M42 112 l12 2 M42 124 l13 -1 M198 112 l-12 2 M198 124 l-13 -1", stroke: stripe, "stroke-width": 4, "stroke-linecap": "round" }),
    // мордочка
    S("ellipse", { cx: 106, cy: 136, rx: 19, ry: 16, fill: light }),
    S("ellipse", { cx: 134, cy: 136, rx: 19, ry: 16, fill: light }),
    S("path", { d: "M113 122 h14 l-7 8 z", fill: "var(--cat-nose)", stroke: "var(--cat-nose)", "stroke-width": 3, "stroke-linejoin": "round" }),
    S("path", { d: "M88 132 L52 126 M88 140 L54 144 M152 132 L188 126 M152 140 L186 144", stroke: stripe, "stroke-width": 1.8, "stroke-linecap": "round", opacity: 0.7 }),
    eyes(mood),
    mouth(mood),
    ...extras(mood),
    // гарнитура консультанта
    S("path", { d: "M44 112 C40 40 200 40 196 112", stroke: gear, "stroke-width": 9, fill: "none", "stroke-linecap": "round" }),
    S("rect", { x: 30, y: 96, width: 22, height: 36, rx: 10, fill: gear }),
    S("rect", { x: 188, y: 96, width: 22, height: 36, rx: 10, fill: gear }),
    S("path", { d: "M42 130 C46 156 70 160 92 152", stroke: gear, "stroke-width": 5, fill: "none", "stroke-linecap": "round" }),
    S("circle", { cx: 95, cy: 151, r: 6.5, fill: "#2a313c" }),
    paw(mood),
  );
}

/** Подбор настроения по оценке сборки или системы. */
export function moodFor({ stars = null, status = null, overBudget = false, verdict = null } = {}) {
  if (overBudget) return "money";
  if (status === "error" || stars === 1 || stars === 2) return "worry";
  if (verdict === "bad") return "sad";
  if (verdict === "edge") return "think";
  if (stars === 5 || verdict === "great") return "wow";
  if (stars === 4 || stars === 3 || verdict === "ok") return "happy";
  return "hi";
}
