// Автосборка под задачу и бюджет — без нейросети, полным перебором по правилам.
// Перебираем пары «процессор × видеокарта» (около тысячи вариантов), остальное
// подбираем самым дешёвым подходящим, считаем прогноз и берём лучший в бюджет.
// Результат обязательно проходит полную проверку совместимости.
import { getGoal } from "./goals.js";
import { estimate, systemFromBuild } from "./perf.js";
import { estimatePower, gpuConnectors, epsCheck } from "./power.js";
import { validateBuild } from "./validate.js";
import { bestBoardFor, cheapestRam } from "./upgrade.js";

const byPrice = (a, b) => a.price - b.price;

function cpuAllowed(cpu, goal, platform) {
  if (!cpu.price || !Number.isFinite(cpu.gameIndex)) return false;
  if (platform !== "any" && cpu.vendor !== platform) return false;
  if (goal.id === "office") {
    // Экспертное правило: в офисе X3D и прожорливые i7/i9 — пустая трата.
    if (cpu.x3d || cpu.tdpMax >= 200) return false;
  }
  return true;
}

function pickCooler(coolers, cpu, pc) {
  const need = cpu.tdpMax * (cpu.x3d ? 0.8 : 0.9);
  return coolers
    .filter((c) => c.price && c.sockets.includes(cpu.socket) && (c.tdp || 0) >= need)
    .filter((c) => {
      if (!pc) return true;
      if (c.kind === "air") return !pc.maxCoolerHeightMm || !c.heightMm || c.heightMm + 5 <= pc.maxCoolerHeightMm;
      return Array.isArray(pc.radiators) ? pc.radiators.includes(c.radiatorMm) : true;
    })
    .sort(byPrice)[0] || null;
}

function caseFits(pc, mb, gpu, psu) {
  if (!pc.price) return false;
  if (!pc.supportedFF.includes(mb.formFactor)) return false;
  if (gpu && gpu.lengthMm && pc.maxGpuLengthMm && gpu.lengthMm + 15 > pc.maxGpuLengthMm) return false;
  if (psu && pc.psuFF.length && !pc.psuFF.includes(psu.formFactor)) return false;
  if (psu && psu.lengthMm && pc.maxPsuLengthMm && psu.lengthMm > pc.maxPsuLengthMm) return false;
  return true;
}

/**
 * opts: { goal, budget, platform: 'any'|'amd'|'intel' }
 * Возвращает { pick, total, estimate, check, reasons } или { error }.
 */
export function autoBuild(cat, { goal: goalId = "aaa1080", budget = 0, platform = "any" } = {}) {
  const goal = getGoal(goalId);
  const P = cat.parts;
  const limit = budget > 0 ? budget : Infinity;
  // Память: при нормальном бюджете — рекомендуемый объём (32 ГБ для игр), иначе минимум.
  const roomy = !Number.isFinite(limit) || limit >= 90000;
  const ramNeed = roomy ? goal.needs?.ramRecGb ?? goal.needs?.ramGb ?? 16 : goal.needs?.ramGb ?? 16;
  const diskNeed = goal.id === "office" ? 500 : 1000;
  const wantNvme = goal.needs?.storage === "nvme" || !Number.isFinite(limit) || limit >= 50000;
  const allowEntry = Number.isFinite(limit) && limit < 75000;

  const cpus = P.cpu.filter((c) => cpuAllowed(c, goal, platform));
  const gpus = P.gpu.filter((g) => g.price);
  const psus = P.psu.filter((p) => p.price).sort(byPrice);
  const cases = P.case.filter((c) => c.price).sort(byPrice);
  const ssds = P.storage.filter((s) => s.price && s.media === "SSD" && s.sizeGb >= diskNeed).sort(byPrice);
  const storage = (wantNvme && ssds.find((s) => s.interface === "NVMe")) || ssds[0];
  if (!storage) return { error: "В каталоге нет подходящего SSD." };

  let best = null;
  const tried = { combos: 0, inBudget: 0 };

  for (const cpu of cpus) {
    const mb = bestBoardFor(P.motherboard, cpu, { allowEntry, allowItx: false });
    if (!mb) continue;
    const ram = cheapestRam(P.ram, mb.ddr, ramNeed, mb.ramSlots) || cheapestRam(P.ram, mb.ddr, goal.needs?.ramGb ?? 16, mb.ramSlots);
    if (!ram) continue;

    const gpuChoices = goal.igpuOk && cpu.igpu ? [null, ...gpus] : gpus;
    for (const gpu of gpuChoices) {
      tried.combos += 1;
      const base = cpu.price + mb.price + ram.price + storage.price + (gpu?.price || 0);
      if (base >= limit) continue;

      const power = estimatePower(cpu, gpu);
      const psu = psus.find((p) => p.watts >= power.recommended && (!gpu || gpuConnectors(gpu, p).level === "ok") && epsCheck(mb, p).ok && p.formFactor === "ATX")
        || psus.find((p) => p.watts >= power.recommended && (!gpu || gpuConnectors(gpu, p).ok) && p.formFactor === "ATX");
      if (!psu) continue;
      const pc = cases.find((c) => caseFits(c, mb, gpu, psu));
      if (!pc) continue;
      const cooler = pickCooler(P.cooler, cpu, pc);
      if (!cooler) continue;

      const total = base + psu.price + pc.price + cooler.price;
      if (total > limit) continue;
      tried.inBudget += 1;

      const sel = { case: pc, motherboard: mb, cpu, cooler, ram, gpu, storage, psu };
      const est = estimate(cat, systemFromBuild(sel), goal.id);
      // Лучший прогноз; при равенстве (в пределах 2%) — дешевле.
      if (!best || est.score > best.est.score * 1.02 || (est.score >= best.est.score * 0.98 && total < best.total)) {
        best = { sel, total, est };
      }
    }
  }

  if (!best) {
    return { error: Number.isFinite(limit) ? "В этот бюджет совместимая сборка не помещается." : "Не удалось подобрать сборку.", tried };
  }

  const pick = Object.fromEntries(Object.entries(best.sel).map(([t, it]) => [t, it?.id || ""]));
  const check = validateBuild(cat, pick, { goal: goal.id, budget, allowNoGpu: !best.sel.gpu });
  const { sel } = best;
  const reasons = [];
  reasons.push(sel.gpu
    ? `Видеокарта ${sel.gpu.modelName}: самая сильная, что помещается в бюджет вместе с остальным.`
    : `Без видеокарты: для этой задачи хватает встроенной графики ${sel.cpu.igpuName || ""}.`.trim());
  reasons.push(`Процессор ${sel.cpu.name}: ${best.est.bottleneck?.key === "cpu" ? "самый быстрый из подходящих по цене" : "не тормозит видеокарту в этих задачах"}.`);
  reasons.push(`Плата ${sel.motherboard.chipsetName}: ${sel.motherboard.chipset?.note || "подходит по сокету и питанию"}.`);
  reasons.push(`Блок ${sel.psu.watts} Вт: пик сборки ~${best.est.power.peak} Вт, запас есть.`);
  if (Number.isFinite(limit)) reasons.push(`Осталось ${Math.max(0, limit - best.total).toLocaleString("ru-RU")} ₽ от бюджета.`);

  return { pick, total: best.total, estimate: best.est, check, reasons, tried };
}
