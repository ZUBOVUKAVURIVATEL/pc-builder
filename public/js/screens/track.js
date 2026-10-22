// Отслеживание заявки по номеру: что уже сделали и что будет дальше. Обновляется само.
import { h, mount } from "../core/dom.js";
import { get, ApiError } from "../core/api.js";
import { navigate } from "../core/router.js";
import { dateTime } from "../engine/format.js";
import { REQUEST_STATUSES } from "../engine/constants.js";
import { speech } from "../ui/speech.js";
import { icon } from "../ui/icons.js";

const POLL_MS = 15000;
const NEXT = {
  new: ["in_work", "ready", "done"],
  in_work: ["ready", "done"],
  waiting_parts: ["in_work", "ready", "done"],
  ready: ["done"],
  done: [],
  cancelled: [],
};
const SAY = {
  new: { mood: "happy", line: "Заявку получили. Менеджер скоро возьмёт её в работу и свяжется с тобой." },
  in_work: { mood: "think", line: "Мастер уже занимается заявкой: проверяет наличие и готовит детали." },
  waiting_parts: { mood: "think", line: "Ждём детали со склада. Как только приедут, продолжим." },
  ready: { mood: "wow", line: "Готово! Можно приходить за покупкой." },
  done: { mood: "happy", line: "Заявка выполнена. Спасибо, что пришёл к нам!" },
  cancelled: { mood: "sad", line: "Заявка отменена. Если это ошибка, напиши или позвони в магазин." },
};

function normalize(code) {
  const v = String(code || "").trim().toUpperCase().replace(/\s+/g, "");
  if (!v) return "";
  return v.startsWith("PCB-") ? v : `PCB-${v.replace(/^PCB/, "")}`;
}

function timeline(t) {
  const steps = t.history.map((e, i) => ({ status: e.status, label: e.label, at: e.at, state: i === t.history.length - 1 ? "current" : "done" }));
  for (const s of NEXT[t.status] || []) steps.push({ status: s, label: REQUEST_STATUSES[s].label, at: null, state: "future" });
  return h("ol", { class: "timeline", "aria-label": "Этапы заявки" },
    steps.map((s) => h("li", { class: ["timeline__step", `is-${s.state}`, s.status === "cancelled" && "is-cancelled"] },
      h("span", { class: "timeline__dot", "aria-hidden": "true" }, s.state === "done" ? icon("check", { size: 14 }) : null),
      h("div", { class: "timeline__text" },
        h("p", { class: "timeline__label" }, s.label, s.state === "current" ? h("span", { class: "visually-hidden" }, " (сейчас)") : null),
        h("p", { class: "timeline__at" }, s.at ? dateTime(s.at) : "впереди")))));
}

export function renderTrack(route) {
  const code = normalize(route?.params?.code || "");
  const out = h("div", { class: "track__out", "aria-live": "polite" });
  const input = h("input", { class: "input", id: "track-input", name: "code", placeholder: "PCB-XXXXX", autocomplete: "off", maxlength: 12, value: code });
  let timer = null;

  async function load(quiet = false) {
    if (!code) {
      mount(out, speech({ mood: "hi", compact: true, lines: ["Введи номер заявки: он вида PCB-XXXXX и был на экране после отправки."] }));
      return;
    }
    if (!quiet) mount(out, h("p", { class: "muted" }, "Ищу заявку…"));
    try {
      const t = await get(`/api/track/${encodeURIComponent(code)}`);
      const say = SAY[t.status] || SAY.new;
      mount(out,
        speech({ mood: say.mood, compact: true, lines: [say.line] }),
        h("section", { class: "panel track__card" },
          h("header", { class: "track__head" },
            h("div", null,
              h("p", { class: "track__kind" }, t.kind === "upgrade" ? "Апгрейд" : "Сборка"),
              h("p", { class: "track__code display" }, t.code)),
            h("span", { class: `tag tag--${REQUEST_STATUSES[t.status]?.tone || "brand"} track__status` }, t.statusLabel)),
          timeline(t),
          h("p", { class: "track__updated" }, `Обновлено ${dateTime(new Date().toISOString())}. Страница проверяет статус сама.`)));
    } catch (err) {
      clearInterval(timer);
      const notFound = err instanceof ApiError && err.status === 404;
      mount(out, speech({
        mood: "sad",
        compact: true,
        lines: [notFound ? `Заявку ${code} не нашёл.` : "Не получилось связаться с магазином.", notFound ? "Проверь номер: он вида PCB-XXXXX, буквы латинские." : err.message],
      }));
    }
  }

  const root = h("section", { class: "track" },
    h("header", { class: "screen-head" },
      h("div", { class: "screen-head__text" },
        h("a", { class: "back-link", href: "#/" }, icon("arrowLeft", { size: 18 }), "На главную"),
        h("h1", null, "Моя заявка"))),
    h("form", {
      class: "track__form",
      onSubmit: (e) => {
        e.preventDefault();
        const v = normalize(input.value);
        if (v) navigate(`/track/${encodeURIComponent(v)}`);
      },
    },
      h("label", { class: "field__label", for: "track-input" }, "Номер заявки"),
      h("div", { class: "track__row" }, input, h("button", { class: "btn btn--primary", type: "submit" }, "Проверить"))),
    out);

  load();
  if (code) timer = setInterval(() => load(true), POLL_MS);
  return { node: root, cleanup: () => clearInterval(timer) };
}
