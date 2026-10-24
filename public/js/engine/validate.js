// Проверка сборки: собирает контекст, прогоняет правила, считает итог.
import { PART_TYPES } from "./constants.js";
import { RULES } from "./rules/index.js";
import { estimatePower, psuLoad } from "./power.js";
import { gpuLink } from "./platform.js";
import { getGoal } from "./goals.js";

const LEVEL_ORDER = { error: 0, warn: 1, tip: 2, info: 3 };
const MONEY_CODES = new Set(["PRICE_UNKNOWN", "BUDGET_OVER", "NOT_SOLD"]);

export function emptyPick() {
  return Object.fromEntries(PART_TYPES.map((t) => [t, ""]));
}

export function resolvePick(cat, pick) {
  return Object.fromEntries(PART_TYPES.map((t) => [t, cat.get(t, pick?.[t]) || null]));
}

/**
 * @param cat   каталог из buildCatalog()
 * @param pick  { case: id, motherboard: id, ... }
 * @param opts  { goal: 'aaa1080', budget: 0, allowNoGpu: false }
 */
export function validateBuild(cat, pick, opts = {}) {
  const goal = getGoal(opts.goal);
  const allowNoGpu = Boolean(opts.allowNoGpu);
  const sel = resolvePick(cat, pick);

  const required = PART_TYPES.filter((t) => !(t === "gpu" && allowNoGpu && (!sel.cpu || sel.cpu.igpu)));
  const missing = required.filter((t) => !sel[t]);

  const items = PART_TYPES.map((t) => sel[t]).filter(Boolean);
  const total = items.reduce((sum, it) => sum + (it.price || 0), 0);
  const totalKnown = items.every((it) => it.price != null);

  const power = estimatePower(sel.cpu, sel.gpu);
  const link = sel.cpu && sel.gpu ? gpuLink({ cpu: sel.cpu, board: sel.motherboard, gpu: sel.gpu }) : null;

  const issues = [];
  const add = (level, code, targets, title, text = "", fix = null) => {
    issues.push({ level, code, targets: [].concat(targets), title, text, fix });
  };
  const ctx = {
    cat,
    pick,
    sel,
    goal,
    opts: { allowNoGpu },
    budget: Number(opts.budget) || 0,
    total,
    power,
    link,
    missing,
    add,
  };

  for (const rule of RULES) {
    try {
      rule(ctx);
    } catch (err) {
      // Одно сломанное правило не должно ронять всю проверку.
      add("warn", "RULE_CRASH", [], "Не удалось выполнить одну из проверок", `${rule.name}: ${err.message}`);
    }
  }
  issues.sort((a, b) => LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level]);

  const errors = issues.filter((i) => i.level === "error");
  const warns = issues.filter((i) => i.level === "warn");
  const compatWarns = warns.filter((i) => !MONEY_CODES.has(i.code));

  let status = "ok";
  if (errors.length) status = "error";
  else if (missing.length) status = "incomplete";
  else if (compatWarns.length) status = "warn";

  // Худший уровень по каждой детали — для подсветки слотов.
  const blame = {};
  for (const i of issues) {
    for (const t of i.targets) {
      if (!blame[t] || LEVEL_ORDER[i.level] < LEVEL_ORDER[blame[t]]) blame[t] = i.level;
    }
  }

  const over = ctx.budget > 0 ? Math.max(0, total - ctx.budget) : 0;

  return {
    status,
    issues,
    missing,
    required,
    progress: { chosen: required.length - missing.length, total: required.length },
    total,
    totalKnown,
    budget: { limit: ctx.budget, over },
    power,
    psuLoad: sel.psu ? psuLoad(power, sel.psu.watts) : null,
    link,
    blame,
    stars: starsFor(status, errors.length, compatWarns.length),
    goal: goal.id,
  };
}

/**
 * Звёзды: несовместимая сборка не может получить больше двух,
 * недособранная не оценивается вовсе. Бюджет оценивается отдельно (денежная звезда).
 */
export function starsFor(status, errorCount, warnCount) {
  if (status === "incomplete") return null;
  if (errorCount >= 2) return 1;
  if (errorCount === 1) return 2;
  if (warnCount >= 3) return 3;
  if (warnCount >= 1) return 4;
  return 5;
}

/**
 * Как деталь-кандидат впишется в текущую сборку. Нужна каталогу, чтобы гасить
 * несовместимое заранее, а не ругаться после выбора.
 */
export function rateCandidate(cat, pick, type, id, opts = {}) {
  const res = validateBuild(cat, { ...pick, [type]: id }, opts);
  const mine = res.issues.filter((i) => i.targets.includes(type) && !MONEY_CODES.has(i.code));
  const pickFirst = (level) => mine.find((i) => i.level === level);
  const bad = pickFirst("error");
  if (bad) return { state: "bad", reason: bad, result: res };
  const warn = pickFirst("warn");
  if (warn) return { state: "warn", reason: warn, result: res };
  const tip = pickFirst("tip");
  if (tip) return { state: "tip", reason: tip, result: res };
  return { state: "ok", reason: null, result: res };
}

/**
 * Что из уже выбранного делает варианты несовместимыми: { тип: сколько вариантов гасит }.
 * Нужна, чтобы из «всё затемнено» всегда был выход — убрать мешающую деталь.
 */
export function blockersOf(rated, pick, type) {
  const out = new Map();
  for (const r of rated.values()) {
    if (r.state !== "bad" || !r.reason) continue;
    for (const t of r.reason.targets) {
      if (t !== type && pick[t]) out.set(t, (out.get(t) || 0) + 1);
    }
  }
  return out;
}
