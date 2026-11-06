// Поле с подсказками: печатаешь «3600» или «райзен 3600» — получаешь «Ryzen 5 3600».
// Для длинных списков процессоров и видеокарт. Клавиатура: стрелки, Enter, Esc.
import { h, mount } from "../core/dom.js";
import { normalizeText } from "../engine/parse.js";

let seq = 0;
const norm = (s) => String(s || "").toLowerCase().replace(/ё/g, "е").replace(/[-‐–]/g, " ");
const haystack = (items) => new Map(items.map((it) => [it.id, norm(`${it.label} ${it.hint || ""}`)]));

/** Слово запроса стоит в начале слова варианта: «3600» в «ryzen 5 3600», но не в «core i5 13600k». */
function atWordStart(s, t) {
  for (let i = s.indexOf(t); i !== -1; i = s.indexOf(t, i + 1)) {
    if (i === 0 || !/[a-zа-я0-9]/.test(s[i - 1])) return true;
  }
  return false;
}

/**
 * Варианты, в которых есть все слова запроса (как написано или после разбора сленга).
 * Сначала те, где слова совпали с началом слова: список идёт по алфавиту, и без этого на «3600»
 * первым вставал Core i5-13600K, а Enter выбирал его вместо Ryzen 5 3600 (прогон сценария показа 06.11).
 */
export function matchItems(items, q, hay = haystack(items)) {
  const tokens = norm(q).split(/\s+/).filter(Boolean);
  const tokens2 = norm(normalizeText(q)).split(/\s+/).filter(Boolean);
  const has = (s, ts) => ts.length > 0 && ts.every((t) => s.includes(t));
  const whole = (s, ts) => ts.length > 0 && ts.every((t) => atWordStart(s, t));
  const shown = items.filter((it) => {
    const s = hay.get(it.id);
    return tokens.length === 0 || has(s, tokens) || has(s, tokens2);
  });
  const rank = (it) => {
    const s = hay.get(it.id);
    return whole(s, tokens) || whole(s, tokens2) ? 0 : 1;
  };
  return shown.map((it, i) => [rank(it), i, it]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2]);
}

/**
 * items: [{ id, label, hint? }]
 * limit — сколько вариантов рисовать за раз (для длинных справочников вроде плат).
 * clearable — стёр текст и ушёл из поля: значение сбрасывается (для необязательных полей).
 * Возвращает { node, input, set(id), get(), setItems(items) }; set не вызывает onChange.
 */
export function combo({ items, value = null, placeholder = "", label, onChange, id = null, limit = Infinity, emptyText = null, clearable = false }) {
  const uid = id || `combo-${++seq}`;
  const listId = `${uid}-list`;
  let hay = haystack(items);
  let current = value;
  let shown = [];
  let active = -1;

  const input = h("input", {
    class: "input combo__input",
    id: uid,
    type: "text",
    role: "combobox",
    autocomplete: "off",
    autocapitalize: "off",
    spellcheck: "false",
    "aria-autocomplete": "list",
    "aria-expanded": "false",
    "aria-controls": listId,
    placeholder,
  });
  const list = h("ul", { class: "combo__list", id: listId, role: "listbox", "aria-label": label });
  list.hidden = true;
  const node = h("div", { class: "combo" }, input, list);

  const labelOf = (key) => items.find((it) => it.id === key)?.label || "";

  function filter(q) {
    shown = matchItems(items, q, hay);
    active = shown.length ? 0 : -1;
  }

  function draw() {
    if (!shown.length) {
      mount(list, h("li", { class: "combo__empty", role: "presentation" }, emptyText || "Ничего не нашлось. Попробуй только цифры модели, например 3600 или 1660."));
      return;
    }
    const more = shown.length - Math.min(shown.length, limit);
    mount(list, shown.slice(0, limit).map((it, i) => h("li", {
      id: `${uid}-o${i}`,
      class: ["combo__option", i === active && "is-active", it.id === current && "is-current"],
      role: "option",
      "aria-selected": String(it.id === current),
      onMousedown: (e) => {
        e.preventDefault();
        choose(it);
      },
    }, h("span", { class: "combo__label" }, it.label), it.hint ? h("span", { class: "combo__hint" }, it.hint) : null)),
    more > 0 ? h("li", { class: "combo__empty", role: "presentation" }, `…и ещё ${more}. Допиши название, чтобы сузить список.`) : null);
    if (active >= 0) {
      input.setAttribute("aria-activedescendant", `${uid}-o${active}`);
      list.children[active]?.scrollIntoView({ block: "nearest" });
    } else {
      input.removeAttribute("aria-activedescendant");
    }
  }

  function open() {
    list.hidden = false;
    input.setAttribute("aria-expanded", "true");
    draw();
  }

  function close() {
    list.hidden = true;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
  }

  function choose(it) {
    const changed = it.id !== current;
    current = it.id;
    input.value = it.label;
    close();
    if (changed) onChange?.(it.id);
  }

  input.addEventListener("focus", () => {
    filter("");
    active = Math.max(0, shown.findIndex((it) => it.id === current));
    open();
    input.select();
  });
  input.addEventListener("input", () => {
    filter(input.value);
    open();
  });
  input.addEventListener("blur", () => {
    close();
    if (clearable && current != null && !input.value.trim()) {
      current = null;
      onChange?.(null);
    }
    input.value = labelOf(current);
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (list.hidden) {
        filter(input.value === labelOf(current) ? "" : input.value);
        open();
        return;
      }
      if (!shown.length) return;
      const count = Math.min(shown.length, limit);
      active = (active + (e.key === "ArrowDown" ? 1 : -1) + count) % count;
      draw();
    } else if (e.key === "Enter") {
      if (!list.hidden && active >= 0 && shown[active]) {
        e.preventDefault();
        choose(shown[active]);
      }
    } else if (e.key === "Escape") {
      if (!list.hidden) {
        e.preventDefault();
        e.stopPropagation();
        close();
        input.value = labelOf(current);
      }
    }
  });

  input.value = labelOf(current);
  return {
    node,
    input,
    get: () => current,
    set(key) {
      current = key;
      if (document.activeElement !== input) input.value = labelOf(key);
    },
    /** Новый список вариантов (например, платы только под сокет выбранного процессора). */
    setItems(next) {
      items = next;
      hay = haystack(items);
      if (current && !items.some((it) => it.id === current)) current = null;
      if (document.activeElement !== input) input.value = labelOf(current);
    },
  };
}
