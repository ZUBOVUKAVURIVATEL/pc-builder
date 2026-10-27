// Отчёты: что просят, сколько, как быстро делаем.
import { REQUEST_STATUSES } from "../../public/js/engine/constants.js";
import { getGoal } from "../../public/js/engine/goals.js";

const DAY = 24 * 3600 * 1000;

/**
 * Дата «ГГГГ-ММ-ДД» по местному времени сервера. Заявки хранятся в UTC, а день считаем местный:
 * заявка в 01:00 по Самаре — это сегодня, хотя в UTC ещё вчера.
 */
export function localDay(d) {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
}

function median(xs) {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
}

export function buildReport(shop, { days = 30, now = new Date() } = {}) {
  const since = new Date(now.getTime() - days * DAY);
  since.setHours(0, 0, 0, 0);
  const rows = shop.requestsSince(since.toISOString());

  // Заявки по дням (включая дни без заявок, чтобы график не врал)
  const perDayMap = new Map();
  // Шагаем по календарю, а не по 24 часа: при переводе часов сутки бывают 23 и 25 часов.
  for (const d = new Date(since); d <= now; d.setDate(d.getDate() + 1)) perDayMap.set(localDay(d), 0);
  for (const r of rows) {
    const d = localDay(r.created_at);
    perDayMap.set(d, (perDayMap.get(d) || 0) + 1);
  }

  const byStatus = Object.keys(REQUEST_STATUSES).map((s) => ({ status: s, label: REQUEST_STATUSES[s].label, count: rows.filter((r) => r.status === s).length }));
  const byKind = [
    { kind: "upgrade", label: "Апгрейд", count: rows.filter((r) => r.kind === "upgrade").length },
    { kind: "build", label: "Сборка", count: rows.filter((r) => r.kind === "build").length },
  ];
  const goals = new Map();
  for (const r of rows) if (r.goal) goals.set(r.goal, (goals.get(r.goal) || 0) + 1);
  const byGoal = [...goals.entries()].map(([g, n]) => ({ goal: g, label: getGoal(g).title, count: n })).sort((a, b) => b.count - a.count);

  // Что чаще всего покупают/ставят: по выбранным деталям
  const parts = new Map();
  for (const r of rows) {
    for (const it of r.summary?.items || []) {
      if (!["gpu", "cpu"].includes(it.type)) continue;
      const key = `${it.type}:${it.id}`;
      const prev = parts.get(key) || { type: it.type, id: it.id, name: it.name, count: 0 };
      prev.count += 1;
      parts.set(key, prev);
    }
  }
  const topParts = [...parts.values()].sort((a, b) => b.count - a.count).slice(0, 8);

  // Узкие места у тех, кто пришёл за апгрейдом
  const bottlenecks = new Map();
  for (const r of rows) {
    if (r.kind !== "upgrade") continue;
    const key = r.summary?.now?.bottleneck || "none";
    bottlenecks.set(key, (bottlenecks.get(key) || 0) + 1);
  }
  const BN = { gpu: "Видеокарта", cpu: "Процессор", ram: "Память", vram: "Видеопамять", storage: "Накопитель", psu: "Блок питания", none: "Нет узкого места" };
  const byBottleneck = [...bottlenecks.entries()].map(([k, n]) => ({ key: k, label: BN[k] || k, count: n })).sort((a, b) => b.count - a.count);

  const budgets = rows.map((r) => r.budget).filter((b) => b > 0);
  const totals = rows.filter((r) => ["ready", "done"].includes(r.status)).map((r) => r.total || 0);
  const active = rows.filter((r) => r.status !== "cancelled");
  const done = rows.filter((r) => r.status === "done").length;

  const ready = shop.readyTimes(since.toISOString());
  const hours = ready.map((r) => (new Date(r.ready_at) - new Date(r.created_at)) / 3600000).filter((h) => h >= 0);

  return {
    days,
    since: localDay(since),
    total: rows.length,
    perDay: [...perDayMap.entries()].map(([date, count]) => ({ date, count })),
    byStatus,
    byKind,
    byGoal,
    topParts,
    byBottleneck,
    budget: { avg: budgets.length ? Math.round(budgets.reduce((a, b) => a + b, 0) / budgets.length) : null, median: median(budgets) },
    revenue: totals.reduce((a, b) => a + b, 0),
    conversion: active.length ? done / active.length : null,
    avgHoursToReady: hours.length ? Math.round((hours.reduce((a, b) => a + b, 0) / hours.length) * 10) / 10 : null,
  };
}
