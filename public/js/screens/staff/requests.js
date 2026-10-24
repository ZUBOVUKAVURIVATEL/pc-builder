// Заявки: список с фильтром по статусу и поиском, карточка заявки со сменой статуса.
import { h, mount, debounce } from "../../core/dom.js";
import { get, patch } from "../../core/api.js";
import { navigate } from "../../core/router.js";
import { REQUEST_STATUSES } from "../../engine/constants.js";
import { getGoal } from "../../engine/goals.js";
import { VERDICT_TEXT } from "../../engine/perf.js";
import { rub, fps, dateTime } from "../../engine/format.js";
import { icon, PART_ICON } from "../../ui/icons.js";
import { toast } from "../../ui/toast.js";

const POLL_MS = 15000;
const STATUS_ORDER = ["new", "in_work", "waiting_parts", "ready", "done", "cancelled"];
const KIND = { upgrade: "Апгрейд", build: "Сборка" };
const STORAGE = { hdd: "жёсткий диск", sata: "SSD SATA", nvme: "SSD NVMe" };
const CHECK = { ok: ["ok", "совместима"], warn: ["warn", "есть замечания"], error: ["bad", "есть несовместимость"], incomplete: ["muted", "собрана не полностью"] };

/** Подпись кнопки зависит не только от нового статуса, но и от того, откуда переходим. */
function actionLabel(from, to) {
  if (to === "in_work") return from === "new" ? "Взять в работу" : from === "waiting_parts" ? "Детали приехали" : "Вернуть в работу";
  return { waiting_parts: "Ждём детали", ready: "Готово к выдаче", done: "Выдано клиенту", cancelled: "Отменить заявку" }[to] || REQUEST_STATUSES[to].label;
}

const statusTag = (s) => h("span", { class: `tag tag--${REQUEST_STATUSES[s]?.tone || "muted"} status-tag` }, REQUEST_STATUSES[s]?.label || s);

// ---------------------------------------------------------------- список

export function renderRequests({ container, query }) {
  const state = { status: query.get("status") || "", q: query.get("q") || "" };
  const filters = h("div", { class: "chips req-filters", role: "group", "aria-label": "Статус заявки" });
  const search = h("input", {
    class: "input req-search",
    type: "search",
    placeholder: "Номер, имя или контакт",
    "aria-label": "Поиск заявок",
    value: state.q,
    onInput: debounce((e) => {
      state.q = e.target.value.trim();
      sync();
    }, 300),
  });
  const list = h("div", { class: "req-list", "aria-live": "polite" });
  const updated = h("p", { class: "req-updated" });
  let known = null;

  function sync() {
    const qs = new URLSearchParams();
    if (state.status) qs.set("status", state.status);
    if (state.q) qs.set("q", state.q);
    history.replaceState(null, "", `#/staff/requests${qs.toString() ? `?${qs}` : ""}`);
    load();
  }

  function drawFilters(counts) {
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    const chip = (id, label, n) => h("button", {
      type: "button",
      class: "chip",
      "aria-pressed": String(state.status === id),
      onClick: () => {
        state.status = id;
        sync();
      },
    }, label, h("span", { class: "chip__count" }, String(n)));
    mount(filters, chip("", "Все", total), STATUS_ORDER.map((s) => chip(s, REQUEST_STATUSES[s].label, counts[s] || 0)));
  }

  function row(r, fresh) {
    return h("a", { class: ["req-row", fresh && "is-fresh"], href: `#/staff/requests/${r.id}` },
      h("span", { class: "req-row__code" }, h("b", null, r.code), h("span", null, dateTime(r.createdAt))),
      h("span", { class: "req-row__who" }, h("b", null, r.customerName), h("span", null, r.contact)),
      h("span", { class: "req-row__what" },
        h("span", { class: "req-row__headline" }, r.headline || KIND[r.kind]),
        h("span", { class: "req-row__meta" }, r.goal ? getGoal(r.goal).title : KIND[r.kind])),
      h("span", { class: "req-row__sum" }, rub(r.total)),
      h("span", { class: "req-row__status" }, statusTag(r.status), r.assignedName ? h("span", { class: "req-row__who-works" }, r.assignedName) : null));
  }

  async function load(quiet = false) {
    const qs = new URLSearchParams();
    if (state.status) qs.set("status", state.status);
    if (state.q) qs.set("q", state.q);
    try {
      if (!quiet) list.classList.add("is-loading");
      const data = await get(`/api/staff/requests?${qs}`);
      drawFilters(data.counts);
      const ids = new Set(data.items.map((r) => r.id));
      const fresh = known ? data.items.filter((r) => !known.has(r.id)) : [];
      if (fresh.length && quiet) toast(`Новая заявка: ${fresh[0].code}`);
      known = known ? new Set([...known, ...ids]) : ids;
      mount(list, data.items.length
        ? [h("div", { class: "req-row req-row--head", "aria-hidden": "true" },
          h("span", null, "Номер"), h("span", null, "Клиент"), h("span", null, "Что нужно"), h("span", null, "Сумма"), h("span", null, "Статус")),
        ...data.items.map((r) => row(r, fresh.some((f) => f.id === r.id)))]
        : h("p", { class: "req-empty" }, state.q || state.status ? "Под этот фильтр заявок нет." : "Заявок пока нет. Они появятся, когда клиенты отправят их с сайта."));
      updated.textContent = `Обновлено ${dateTime(new Date().toISOString())}, список обновляется сам.`;
    } catch (e) {
      mount(list, h("p", { class: "form-error" }, e.message));
    } finally {
      list.classList.remove("is-loading");
    }
  }

  mount(container,
    h("div", { class: "req-toolbar" }, filters, search),
    list,
    updated);
  load();
  const timer = setInterval(() => {
    if (!document.hidden) load(true);
  }, POLL_MS);
  return () => clearInterval(timer);
}

// ---------------------------------------------------------------- карточка

function itemsTable(items, total) {
  return h("div", { class: "req-items" },
    h("ul", { class: "offer__items" }, items.map((it) => h("li", null,
      h("span", { class: "offer__thumb" }, it.img ? h("img", { src: it.img, alt: "", loading: "lazy" }) : icon(PART_ICON[it.type] || "box", { size: 22 })),
      h("span", { class: "offer__name" }, it.name),
      h("span", { class: "offer__price" }, rub(it.price))))),
    h("p", { class: "offer__total" }, h("span", null, "Итого"), h("b", { class: "display" }, rub(total))));
}

function buildSummary(s) {
  const [tone, text] = CHECK[s.check?.status] || CHECK.incomplete;
  return [
    h("div", { class: "row" },
      h("span", { class: `tag tag--${tone}` }, `Сборка ${text}`),
      s.check?.stars ? h("span", { class: "tag" }, `${s.check.stars} из 5`) : null,
      s.perf?.verdict ? h("span", { class: "tag" }, VERDICT_TEXT[s.perf.verdict]) : null),
    itemsTable(s.items || [], s.total),
    s.check?.missing?.length ? h("p", { class: "small" }, h("b", null, "Не выбрано: "), s.check.missing.join(", ").toLowerCase()) : null,
    s.check?.issues?.length
      ? h("ul", { class: "offer__notes" }, s.check.issues.map((i) => h("li", { class: `offer__note offer__note--${i.level}` }, icon(i.level === "error" ? "close" : "warn", { size: 16 }), h("span", null, h("b", null, i.title), ". ", i.text))))
      : null,
    s.perf?.games?.length ? h("p", { class: "small muted" }, "Прогноз: ", s.perf.games.map((g) => `${g.name} ${fps(g.fps)}`).join(", ")) : null,
    s.power?.recommended ? h("p", { class: "small muted" }, `Пик потребления ~${s.power.peak} Вт, рекомендуемый блок от ${s.power.recommended} Вт.`) : null,
  ];
}

function upgradeSummary(s) {
  const c = s.current || {};
  const now = s.now || {};
  const after = s.after || {};
  const games = (now.games || []).length;
  return [
    h("div", { class: "req-current" },
      h("p", { class: "req-current__title" }, "Сейчас у клиента"),
      h("dl", null,
        h("dt", null, "Процессор"), h("dd", null, c.cpu || "не указан"),
        h("dt", null, "Видеокарта"), h("dd", null, c.gpu || "не указана"),
        h("dt", null, "Память"), h("dd", null, c.ramGb ? `${c.ramGb} ГБ ${c.ramType || ""}` : "не указана"),
        h("dt", null, "Диск"), h("dd", null, STORAGE[c.storage] || "не указан"),
        h("dt", null, "Блок питания"), h("dd", null, c.psuW ? `${c.psuW} Вт` : "не указан"),
        h("dt", null, "Плата"), h("dd", null, c.board || (c.chipset ? `на чипсете ${c.chipset}` : "не указана")))),
    h("div", { class: "row" },
      h("span", { class: "tag tag--ok" }, `+${Math.round((s.gain || 0) * 100)}%`),
      games ? h("span", { class: "tag" }, `${fps(now.score)} → ${fps(after.score)} кадров`) : h("span", { class: "tag" }, `${VERDICT_TEXT[now.verdict] || "?"} → ${VERDICT_TEXT[after.verdict] || "?"}`)),
    itemsTable(s.items || [], s.total),
  ];
}

export function renderRequest({ container, id }) {
  let busy = false;

  async function act(body, okText) {
    if (busy) return;
    busy = true;
    try {
      const r = await patch(`/api/staff/requests/${id}`, body);
      draw(r);
      toast(okText);
    } catch (e) {
      toast(e.message, { tone: "bad" });
    } finally {
      busy = false;
    }
  }

  function draw(r) {
    const s = r.summary || {};
    const note = h("textarea", { class: "textarea", id: "req-note", rows: 2, maxlength: 1000, placeholder: "Например: созвонился, клиент придёт в субботу" });
    // Главная кнопка — обычный следующий шаг: из «В работе» это «Готово к выдаче», а не «Ждём детали».
    const primary = r.next.includes("ready") ? "ready" : r.next.find((s2) => s2 !== "cancelled");
    const ordered = [primary, ...r.next.filter((s2) => s2 !== primary && s2 !== "cancelled"), r.next.includes("cancelled") ? "cancelled" : null].filter(Boolean);
    const actions = ordered.map((to) => {
      const danger = to === "cancelled";
      const btn = h("button", {
        class: ["btn", danger ? "btn--danger" : to === primary ? "btn--primary" : ""],
        type: "button",
        onClick: () => {
          // Отмену подтверждаем вторым нажатием: случайно не нажмёшь, а лишних окон нет.
          if (danger && btn.dataset.armed !== "1") {
            btn.dataset.armed = "1";
            btn.textContent = "Нажмите ещё раз, чтобы отменить";
            setTimeout(() => {
              if (btn.isConnected) {
                btn.dataset.armed = "";
                btn.textContent = actionLabel(r.status, to);
              }
            }, 4000);
            return;
          }
          act({ status: to, note: note.value }, `Статус: ${REQUEST_STATUSES[to].label}`);
        },
      }, actionLabel(r.status, to));
      return btn;
    });

    mount(container,
      h("div", { class: "req-detail" },
        h("header", { class: "req-detail__head" },
          h("a", { class: "back-link", href: "#/staff/requests" }, icon("arrowLeft", { size: 18 }), "Все заявки"),
          h("div", { class: "req-detail__title" },
            h("h2", { class: "display" }, r.code),
            statusTag(r.status),
            h("span", { class: "tag" }, KIND[r.kind]),
            r.goal ? h("span", { class: "tag" }, getGoal(r.goal).title) : null),
          h("p", { class: "muted small" }, `Создана ${dateTime(r.createdAt)}`, r.budget ? `, бюджет ${rub(r.budget)}` : "", r.assignedName ? `, ведёт ${r.assignedName}` : "")),
        h("div", { class: "req-detail__grid" },
          h("div", { class: "stack" },
            h("section", { class: "panel req-client" },
              h("h3", null, "Клиент"),
              h("p", { class: "req-client__name" }, r.customerName),
              h("p", { class: "req-client__contact" },
                h("span", null, r.contact),
                h("button", {
                  class: "icon-btn",
                  type: "button",
                  "aria-label": "Скопировать контакт",
                  title: "Скопировать контакт",
                  onClick: async () => {
                    try {
                      await navigator.clipboard.writeText(r.contact);
                      toast("Контакт скопирован");
                    } catch {
                      toast("Не удалось скопировать", { tone: "warn" });
                    }
                  },
                }, icon("copy", { size: 18 }))),
              r.comment ? h("p", { class: "req-client__comment" }, r.comment) : null),
            h("section", { class: "panel stack" },
              h("h3", null, s.headline || "Состав заявки"),
              ...(r.kind === "upgrade" ? upgradeSummary(s) : buildSummary(s)))),
          h("div", { class: "stack" },
            h("section", { class: "panel stack req-status" },
              h("h3", null, "Что дальше"),
              r.next.length
                ? [h("div", { class: "field" }, h("label", { class: "field__label", for: "req-note" }, "Заметка к смене статуса или просто заметка"), note),
                  h("div", { class: "req-status__actions" }, actions),
                  h("button", {
                    class: "btn btn--ghost btn--sm",
                    type: "button",
                    onClick: () => {
                      if (!note.value.trim()) {
                        note.focus();
                        return;
                      }
                      act({ note: note.value }, "Заметка добавлена");
                    },
                  }, "Только добавить заметку")]
                : h("p", { class: "muted" }, r.status === "done" ? "Заявка выполнена, дальше ничего делать не нужно." : "Заявка отменена.")),
            h("section", { class: "panel req-history" },
              h("h3", null, "История"),
              h("ol", { class: "timeline" }, r.events.map((e, i) => h("li", { class: ["timeline__step", i === r.events.length - 1 ? "is-current" : "is-done"] },
                h("span", { class: "timeline__dot", "aria-hidden": "true" }, i === r.events.length - 1 ? null : icon("check", { size: 14 })),
                h("div", { class: "timeline__text" },
                  h("p", { class: "timeline__label" }, e.to ? REQUEST_STATUSES[e.to]?.label || e.to : "Заметка"),
                  h("p", { class: "timeline__at" }, dateTime(e.at), e.user ? `, ${e.user}` : ""),
                  e.note ? h("p", { class: "timeline__note" }, e.note) : null)))))))));
  }

  (async () => {
    try {
      draw(await get(`/api/staff/requests/${id}`));
    } catch (e) {
      if (e.status === 404) {
        toast("Заявка не найдена", { tone: "warn" });
        navigate("/staff/requests");
        return;
      }
      mount(container, h("p", { class: "form-error" }, e.message));
    }
  })();
  return null;
}
