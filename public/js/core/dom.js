// Создание DOM без innerHTML: всё, что пришло из данных, попадает в разметку только как текст.

const SVG_NS = "http://www.w3.org/2000/svg";

function applyAttrs(el, attrs, isSvg) {
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "class" || k === "className") {
      const cls = Array.isArray(v) ? v.filter(Boolean).join(" ") : v;
      if (isSvg) el.setAttribute("class", cls);
      else el.className = cls;
    } else if (k === "style" && typeof v === "object") {
      for (const [p, val] of Object.entries(v)) {
        if (val === undefined || val === null) continue;
        if (p.startsWith("--")) el.style.setProperty(p, String(val));
        else el.style[p] = val;
      }
    } else if (k === "dataset") {
      for (const [dk, dv] of Object.entries(v)) if (dv !== undefined && dv !== null) el.dataset[dk] = dv;
    } else if (k.startsWith("on") && typeof v === "function") {
      el.addEventListener(k.slice(2).toLowerCase(), v);
    } else if (k === "ref" && typeof v === "function") {
      v(el);
    } else if (v === true) {
      el.setAttribute(k, "");
    } else if (!isSvg && (k === "value" || k === "checked" || k === "disabled" || k === "selected")) {
      el[k] = v;
    } else {
      el.setAttribute(k, String(v));
    }
  }
}

function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false || c === true) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

/** h("button", { class: "btn", onClick }, "Текст") */
export function h(tag, attrs, ...children) {
  if (attrs instanceof Node || typeof attrs === "string" || Array.isArray(attrs)) {
    children.unshift(attrs);
    attrs = null;
  }
  const el = document.createElement(tag);
  applyAttrs(el, attrs, false);
  append(el, children);
  return el;
}

export function svg(tag, attrs, ...children) {
  const el = document.createElementNS(SVG_NS, tag);
  applyAttrs(el, attrs, true);
  append(el, children);
  return el;
}

export function mount(root, ...nodes) {
  root.replaceChildren();
  append(root, nodes);
  return root;
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function debounce(fn, ms = 200) {
  let t = null;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

/** Уважение к «уменьшить движение» в настройках системы. */
export const reducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Горячие клавиши не должны срабатывать, когда человек печатает. */
export function isTyping(e) {
  const t = e.target;
  return Boolean(t && (t.closest?.("input, textarea, select, [contenteditable='true']") || t.isContentEditable));
}

/** Текст в буфер обмена. Возвращает Promise; по http без буфера обмена — через выделение. */
export function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
  // По http в локальной сети буфер обмена браузер не даёт — старый способ через выделение.
  // Поле фиксированное и прозрачное, чтобы страница не прыгала; фокус потом возвращаем.
  const prev = document.activeElement;
  const area = h("textarea", { "aria-hidden": "true", tabindex: "-1", style: { position: "fixed", top: "0", left: "0", width: "1px", height: "1px", opacity: "0" } }, text);
  document.body.append(area);
  area.focus({ preventScroll: true });
  area.select();
  area.setSelectionRange(0, text.length);
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  area.remove();
  prev?.focus?.({ preventScroll: true });
  return ok ? Promise.resolve() : Promise.reject(new Error("copy"));
}
