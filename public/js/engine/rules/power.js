// Блок питания: мощность, разъёмы видеокарты и процессора.
import { gpuConnectors, epsCheck, psuLoad } from "../power.js";
import { RANK_B, strongGpu, tierRank } from "../psuTier.js";
import { plural } from "../format.js";

export function psuWattage({ sel, add, power }) {
  const { psu, cpu, gpu } = sel;
  if (!psu || !psu.watts || !(cpu || gpu)) return;
  const peak = power.peak;
  if (psu.watts < peak) {
    add("error", "PSU_WEAK", ["psu"], "Блок питания не потянет сборку",
      `Под нагрузкой система может брать до ~${peak} Вт, а блок рассчитан на ${psu.watts} Вт. Возможны выключения.`, "psu");
    return;
  }
  if (psu.watts < peak * 1.15) {
    add("warn", "PSU_EDGE", ["psu"], "Блок питания работает на пределе",
      `Пик ~${peak} Вт при блоке ${psu.watts} Вт: запас меньше 15%. Лучше от ${power.recommended} Вт.`, "psu");
  } else if (gpu?.psuRecommendedW && psu.watts < gpu.psuRecommendedW) {
    add("warn", "PSU_BELOW_VENDOR", ["psu", "gpu"], "Слабее, чем советует производитель карты",
      `Для этой видеокарты производитель рекомендует блок от ${gpu.psuRecommendedW} Вт.`, "psu");
  }
  const load = psuLoad(power, psu.watts);
  if (load != null && load < 0.25 && psu.watts >= 850) {
    add("tip", "PSU_OVERSIZED", ["psu"], "Блок питания с большим запасом",
      `В играх он загружен примерно на ${Math.round(load * 100)}%. Можно взять на 200–300 Вт слабее и сэкономить.`, "psu");
  }
}

export function psuGpuConnectors({ sel, add }) {
  const { psu, gpu } = sel;
  if (!psu || !gpu) return;
  const c = gpuConnectors(gpu, psu);
  if (c.level === "missing") {
    add("error", "PSU_GPU_CONNECTORS", ["psu", "gpu"], "Не хватит разъёмов питания видеокарты",
      `Карте нужно ${c.need}, а у блока ${c.have}.`, "psu");
  } else if (c.level === "adapter") {
    add("tip", "PSU_GPU_ADAPTER", ["psu", "gpu"], "Видеокарта подключится через переходник",
      `У блока нет кабеля 12V-2x6, но хватит ${c.adapterNeed} кабелей 8-pin для переходника из коробки с картой. Надёжнее блок стандарта ATX 3.x.`, "psu");
  }
}

export function psuCpuConnectors({ sel, add }) {
  const { psu, motherboard: mb, cpu } = sel;
  if (!psu || !mb) return;
  const c = epsCheck(mb, psu);
  if (c.ok) return;
  if (c.missingAll) {
    add("error", "PSU_EPS_NONE", ["psu", "motherboard"], "Нечем запитать процессор",
      "У блока нет кабеля питания процессора (EPS 4+4 pin).", "psu");
  } else {
    const needText = `${c.need} ${plural(c.need, ["разъём", "разъёма", "разъёмов"])} EPS`;
    if (cpu && cpu.tdpMax >= 200) {
      add("warn", "PSU_EPS_HUNGRY", ["psu", "motherboard"], "Не хватит второго кабеля питания процессора",
        `Плата просит ${needText}, у блока ${c.have}. Для процессора до ${cpu.tdpMax} Вт это риск перегрева разъёма.`, "psu");
    } else {
      add("tip", "PSU_EPS_SECOND", ["psu", "motherboard"], "Второй разъём питания процессора останется пустым",
        `Плата просит ${needText}, у блока ${c.have}. Для этого процессора не критично.`, "psu");
    }
  }
}

/** Тир блока по тир-листу SPL (таблица автора): слабые платформы не советуем, к мощной карте — от B. */
export function psuTier({ sel, add }) {
  const { psu, gpu } = sel;
  if (!psu || psu.tierRank == null) return;
  const tier = psu.tier.replace(/\*+$/, "");
  if (psu.tierRank < tierRank("D")) {
    add("warn", "PSU_TIER_LOW", ["psu"], `Блок питания из тира ${tier}`,
      "По тир-листу блоков питания (SPL) это слабая платформа: под нагрузкой она работает на пределе. Лучше блок тира B и выше.", "psu");
  } else if (strongGpu(gpu) && psu.tierRank < RANK_B) {
    add("tip", "PSU_TIER_GPU", ["psu", "gpu"], "К мощной карте — блок получше",
      `Карта берёт до ${gpu.tdp} Вт, а у блока тир ${tier}. Для таких карт лучше блок тира B и выше.`, "psu");
  }
}
