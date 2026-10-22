// Отчёты: сколько заявок, сколько доводим до выдачи, что людям мешает и что они выбирают.
import { h, mount } from "../../core/dom.js";
import { get } from "../../core/api.js";
import { rub, num, plural, percent } from "../../engine/format.js";
import { columnChart, barList } from "../../ui/charts.js";
import { choiceGroup } from "../../ui/choiceGroup.js";

const PERIODS = [
  { id: 7, label: "7 дней" },
  { id: 30, label: "30 дней" },
  { id: 90, label: "90 дней" },
];
const SHORT_DATE = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "short" });
const LONG_DATE = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "long", weekday: "short" });
const zayavki = (n) => plural(n, ["заявка", "заявки", "заявок"]);

function tile(label, value, note) {
  return h("div", { class: "kpi" },
    h("p", { class: "kpi__label" }, label),
    h("p", { class: "kpi__value" }, value),
    note ? h("p", { class: "kpi__note" }, note) : null);
}

export function renderReports({ container }) {
  let days = 30;
  const body = h("div", { class: "reports__body" });
  const period = choiceGroup({
    label: "Период отчёта",
    value: days,
    options: PERIODS,
    onChange: (d) => {
      days = d;
      load();
    },
  });

  function draw(r) {
    const perDay = r.perDay.map((d) => {
      const date = new Date(`${d.date}T00:00:00`);
      return { label: LONG_DATE.format(date), date, value: d.count };
    });
    // Подписи под осью: не больше 8, чтобы не слипались.
    const step = Math.ceil(perDay.length / 8);
    perDay.forEach((d, i) => {
      d.short = (perDay.length - 1 - i) % step === 0 ? SHORT_DATE.format(d.date).replace(".", "") : "";
    });
    const upgrades = r.byKind.find((k) => k.kind === "upgrade")?.count || 0;
    const builds = r.byKind.find((k) => k.kind === "build")?.count || 0;
    const done = r.byStatus.find((s) => s.status === "done")?.count || 0;

    mount(body,
      h("div", { class: "kpis" },
        tile("Заявок за период", num(r.total), r.total ? `апгрейд ${upgrades}, сборка ${builds}` : "пока ни одной"),
        tile("Доведено до выдачи", r.conversion == null ? "—" : percent(r.conversion), `${done} ${plural(done, ["выдана", "выданы", "выдано"])}, отменённые не в счёт`),
        tile("Сумма готовых и выданных", rub(r.revenue), "по ценам на момент заявки"),
        tile("До готовности", r.avgHoursToReady == null ? "—" : `${num(r.avgHoursToReady, 1)} ч`, "в среднем от заявки до статуса «Готово»"),
        tile("Бюджет клиента", r.budget.median ? rub(r.budget.median) : "—", "медиана: половина клиентов называет меньше")),
      h("section", { class: "panel" },
        columnChart({ title: "Заявки по дням", data: perDay, format: (v) => num(v), unit: zayavki })),
      h("div", { class: "reports__grid" },
        h("section", { class: "panel" },
          barList({ title: "Что тормозит у тех, кто пришёл за апгрейдом", data: r.byBottleneck.map((b) => ({ label: b.label, value: b.count })), format: num, empty: "Заявок на апгрейд пока нет" }),
          h("p", { class: "reports__hint" }, "Подсказка для закупки: чаще всего меняют то, что здесь сверху.")),
        h("section", { class: "panel" },
          barList({ title: "Для чего нужен компьютер", data: r.byGoal.map((g) => ({ label: g.label, value: g.count })), format: num })),
        h("section", { class: "panel" },
          barList({ title: "Статусы заявок", data: r.byStatus.map((s) => ({ label: s.label, value: s.count })), format: num })),
        h("section", { class: "panel" },
          barList({ title: "Самые частые процессоры и видеокарты в заявках", data: r.topParts.map((p) => ({ label: p.name, value: p.count })), format: num }))));
  }

  async function load() {
    body.classList.add("is-loading");
    try {
      draw(await get(`/api/staff/reports?days=${days}`));
    } catch (e) {
      mount(body, h("p", { class: "form-error" }, e.message));
    } finally {
      body.classList.remove("is-loading");
    }
  }

  mount(container,
    h("div", { class: "reports" },
      h("div", { class: "reports__filters" }, h("span", { class: "field__label" }, "Период"), period.node),
      body));
  load();
  return null;
}
