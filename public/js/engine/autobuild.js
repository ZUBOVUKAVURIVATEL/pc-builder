// Автосборка под задачу и бюджет — без нейросети, полным перебором по правилам.
// Перебираем пары «процессор × видеокарта» (около тысячи вариантов), остальное
// подбираем самым дешёвым подходящим, считаем прогноз и берём лучший в бюджет.
// Результат обязательно проходит полную проверку совместимости.
import { getGoal } from "./goals.js";
import { estimate, systemFromBuild } from "./perf.js";
import { estimatePower, gpuConnectors, epsCheck } from "./power.js";
import { validateBuild } from "./validate.js";
import { bestBoardFor, cheapestRam } from "./upgrade.js";
import { psuAllowed, bestPsu } from "./psuTier.js";

const byPrice = (a, b) => a.price - b.price;

// Правило автора (октябрь 2026, память и диски дорожают): берём сразу то, что не придётся менять завтра
// по тройной цене. Поэтому в любой новой сборке не меньше 32 ГБ памяти и 1 ТБ под систему.
export const MIN_RAM_GB = 32;
export const MIN_DISK_GB = 1000;

/**
 * Диск: самый дешёвый SSD от 1 ТБ (NVMe, если просим) и «выгодный» — с лучшей ценой за терабайт
 * до 2 ТБ. Выгодный берём после подбора, если он помещается в бюджет.
 */
function pickStorage(storage, { nvme }) {
  const ssds = storage.filter((s) => s.price && s.media === "SSD" && s.sizeGb >= MIN_DISK_GB);
  const pool = nvme ? ssds.filter((s) => s.interface === "NVMe") : ssds;
  const main = [...pool].sort(byPrice)[0] || null;
  if (!main) return { main: null, value: null };
  const perTb = (s) => s.price / (s.sizeGb / 1000);
  const value = pool
    .filter((s) => s.sizeGb > main.sizeGb && s.sizeGb <= 2000 && perTb(s) < perTb(main) * 0.97)
    .sort((a, b) => perTb(a) - perTb(b))[0] || null;
  return { main, value };
}

/**
 * Плата и память вместе: если процессор умеет и DDR4, и DDR5 (LGA1700), берём ту связку,
 * которая дешевле целиком. На DDR4 так можно сэкономить заметные деньги почти без потери скорости.
 */
function boardAndRam(P, cpu, { allowEntry, ramNeed }) {
  const types = cpu.memTypes.length ? cpu.memTypes : ["DDR4", "DDR5"];
  let best = null;
  for (const ddr of types) {
    const mb = bestBoardFor(P.motherboard.filter((b) => b.ddr === ddr), cpu, { allowEntry, allowItx: false });
    if (!mb) continue;
    // 32 ГБ обязательно; меньше — только если в каталоге вообще нет комплекта 32 ГБ под этот тип памяти.
    const ram = cheapestRam(P.ram, mb.ddr, ramNeed, mb.ramSlots)
      || (!P.ram.some((r) => r.price && r.ddr === mb.ddr && r.sizeGb >= ramNeed) ? cheapestRam(P.ram, mb.ddr, 16, mb.ramSlots) : null);
    if (!ram) continue;
    if (!best || mb.price + ram.price < best.mb.price + best.ram.price) best = { mb, ram };
  }
  return best;
}

function pickPsu(psus, { watts, gpu, mb }) {
  const fits = (p) => p.watts >= watts && p.formFactor === "ATX" && psuAllowed(p, gpu);
  const exact = psus.filter((p) => fits(p) && (!gpu || gpuConnectors(gpu, p).level === "ok") && epsCheck(mb, p).ok);
  if (exact.length) return bestPsu(exact);
  const adapter = psus.filter((p) => fits(p) && (!gpu || gpuConnectors(gpu, p).ok));
  return adapter.length ? bestPsu(adapter) : null;
}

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
  const ramNeed = Math.max(MIN_RAM_GB, goal.needs?.ramRecGb ?? 0, goal.needs?.ramGb ?? 0);

  const cpus = P.cpu.filter((c) => cpuAllowed(c, goal, platform));
  const gpus = P.gpu.filter((g) => g.price);
  const psus = P.psu.filter((p) => p.price).sort(byPrice);
  const cases = P.case.filter((c) => c.price).sort(byPrice);
  const tried = { combos: 0, inBudget: 0 };

  // Сначала по правилам автора: нормальная плата (не A620, B840, H610, H810) и NVMe.
  // Если в бюджет так ничего не помещается — второй заход: экономная плата и SATA SSD.
  const passes = [{ allowEntry: false, nvme: true }, { allowEntry: true, nvme: false }];
  let best = null;
  let disks = null;
  for (const pass of passes) {
    disks = pickStorage(P.storage, pass);
    if (!disks.main) continue;
    best = search(pass, disks.main);
    if (best) break;
  }
  if (!disks?.main) return { error: "В каталоге нет SSD от 1 ТБ." };

  function search({ allowEntry }, storage) {
    let found = null;
    for (const cpu of cpus) {
      const pair = boardAndRam(P, cpu, { allowEntry, ramNeed });
      if (!pair) continue;
      const { mb, ram } = pair;

      const gpuChoices = goal.igpuOk && cpu.igpu ? [null, ...gpus] : gpus;
      for (const gpu of gpuChoices) {
        tried.combos += 1;
        const base = cpu.price + mb.price + ram.price + storage.price + (gpu?.price || 0);
        if (base >= limit) continue;

        const power = estimatePower(cpu, gpu);
        const psu = pickPsu(psus, { watts: power.recommended, gpu, mb });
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
        if (!found || est.score > found.est.score * 1.02 || (est.score >= found.est.score * 0.98 && total < found.total)) {
          found = { sel, total, est };
        }
      }
    }
    return found;
  }

  if (!best) {
    return { error: Number.isFinite(limit) ? "В этот бюджет совместимая сборка не помещается." : "Не удалось подобрать сборку.", tried };
  }

  // Диск на 2 ТБ, если терабайт в нём дешевле, а разница помещается в бюджет.
  let diskUpgrade = false;
  if (disks.value && best.sel.storage.id === disks.main.id && best.total - disks.main.price + disks.value.price <= limit) {
    best.total += disks.value.price - disks.main.price;
    best.sel = { ...best.sel, storage: disks.value };
    diskUpgrade = true;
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
  reasons.push(`Память ${sel.ram.sizeGb} ГБ и диск ${sel.storage.sizeGb >= 2000 ? "2 ТБ" : "1 ТБ"}: память и диски дорожают, лучше взять сразу, чем докупать потом.`);
  if (diskUpgrade) reasons.push("Диск 2 ТБ: терабайт в нём выходит дешевле, чем в диске на 1 ТБ.");
  reasons.push(`Блок ${sel.psu.watts} Вт${sel.psu.tier ? `, тир ${sel.psu.tier.replace(/\*+$/, "")}` : ""}: пик сборки ~${best.est.power.peak} Вт, запас есть.`);
  if (Number.isFinite(limit)) reasons.push(`Осталось ${Math.max(0, limit - best.total).toLocaleString("ru-RU")} ₽ от бюджета.`);

  return { pick, total: best.total, estimate: best.est, check, reasons, tried };
}
