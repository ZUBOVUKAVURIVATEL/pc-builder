// Сводка для заявки: сервер пересчитывает всё сам и не доверяет цифрам из браузера.
import { PART_TYPES, PART_TITLES } from "./constants.js";
import { validateBuild, resolvePick } from "./validate.js";
import { estimate, systemFromBuild, systemFromCurrent } from "./perf.js";
import { getGoal } from "./goals.js";

const itemView = (it) => ({ type: it.type, id: it.id, name: it.name, price: it.price, img: it.img || null });
const gamesView = (est) => est.games.map((g) => ({ name: g.name, resolution: g.resolution, fps: Math.round(g.fps) }));

export function summarizeBuild(cat, pick, { goal: goalId, budget = 0 } = {}) {
  const goal = getGoal(goalId);
  const check = validateBuild(cat, pick, { goal: goal.id, budget });
  const sel = resolvePick(cat, pick);
  const est = estimate(cat, systemFromBuild(sel), goal.id);
  const items = PART_TYPES.filter((t) => sel[t]).map((t) => itemView(sel[t]));
  const headline = [sel.cpu?.name, sel.gpu?.modelName].filter(Boolean).join(" + ") || "Сборка";
  return {
    headline: `Сборка: ${headline}`,
    goal: goal.id,
    items,
    total: check.total,
    totalKnown: check.totalKnown,
    check: {
      status: check.status,
      stars: check.stars,
      missing: check.missing.map((t) => PART_TITLES[t]),
      issues: check.issues.filter((i) => i.level === "error" || i.level === "warn").map(({ level, code, title, text }) => ({ level, code, title, text })),
    },
    perf: { score: Math.round(est.score), verdict: est.verdict, games: gamesView(est), bottleneck: est.bottleneck?.key || null },
    power: { peak: check.power.peak, recommended: check.power.recommended },
  };
}

/** Что меняется в системе при установке выбранных деталей. */
export function applyItems(system, items) {
  const changes = {};
  for (const it of items) {
    if (it.type === "gpu") changes.gpu = it;
    if (it.type === "cpu") changes.cpu = it;
    if (it.type === "motherboard") {
      changes.board = it;
      changes.chipset = it.chipset;
    }
    if (it.type === "ram") {
      changes.ramGb = it.sizeGb;
      changes.ramType = it.ddr;
    }
    if (it.type === "psu") changes.psuW = it.watts;
    if (it.type === "storage") changes.storage = it.kind;
  }
  return { ...system, ...changes };
}

export function summarizeUpgrade(cat, current, items, { goal: goalId } = {}) {
  const goal = getGoal(goalId);
  const sys = systemFromCurrent(cat, current);
  const now = estimate(cat, sys, goal.id);
  const after = estimate(cat, applyItems(sys, items), goal.id);
  const total = items.reduce((s, it) => s + (it.price || 0), 0);
  return {
    headline: `Апгрейд: ${items.map((i) => i.modelName || i.name).join(" + ")}`,
    goal: goal.id,
    current: {
      cpu: sys.cpu?.name || null,
      gpu: sys.gpu?.name || (sys.cpu?.igpu ? "встроенная графика" : null),
      ramGb: sys.ramGb,
      ramType: sys.ramType,
      storage: sys.storage,
      psuW: sys.psuW,
      chipset: sys.chipset?.name || null,
      board: sys.boardModel ? `${sys.boardModel.vendor} ${sys.boardModel.name}` : null,
    },
    items: items.map(itemView),
    total,
    totalKnown: items.every((i) => i.price != null),
    gain: now.score > 0 ? after.score / now.score - 1 : 0,
    now: { score: Math.round(now.score), verdict: now.verdict, bottleneck: now.bottleneck?.key || null, games: gamesView(now) },
    after: { score: Math.round(after.score), verdict: after.verdict, bottleneck: after.bottleneck?.key || null, games: gamesView(after) },
  };
}
