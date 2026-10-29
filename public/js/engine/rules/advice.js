// Советы под задачу и бюджет. Ничего не ломают, но экономят деньги.
import { vramSince } from "../platform.js";

export function memoryForGoal({ sel, add, goal }) {
  const { ram, cpu } = sel;
  if (!ram) return;
  const need = goal.needs?.ramGb ?? 16;
  if (ram.sizeGb < need) {
    add(ram.sizeGb < need / 2 ? "warn" : "tip", "RAM_LOW_FOR_GOAL", ["ram"], `Для «${goal.title}» маловато памяти`,
      `${ram.sizeGb} ГБ, а для этой задачи стоит взять от ${need} ГБ.`, "ram");
  } else if (cpu?.x3d && ram.sizeGb < 32 && goal.kind === "games") {
    add("tip", "X3D_RAM", ["ram"], "Для X3D возьми 32 ГБ",
      "Скорость памяти для X3D почти не важна, на частоте можно сэкономить. Оптимум — 32 ГБ 6000 МГц CL30–40.", "ram");
  }
}

export function vramForGoal({ cat, sel, add, goal }) {
  const { gpu } = sel;
  if (!gpu) return;
  const need = goal.needs?.vramGb;
  const rec = goal.needs?.vramRecGb;
  // «Столько же было у GTX 1070 в 2016 году» — как в апгрейде: человеку проще понять, чем «8 ГБ».
  const since = gpu.vram <= 8 && goal.kind === "games" && goal.id !== "esports" && cat ? vramSince(cat, gpu.vram, gpu.vendor) : null;
  const sinceText = since ? ` Столько же было у ${since.name} в ${since.year} году: чип быстрее, а объём не вырос.` : "";
  if (need && gpu.vram < need) {
    add(goal.id === "ai" ? "warn" : "tip", "VRAM_LOW_FOR_GOAL", ["gpu"], `Мало видеопамяти для «${goal.title}»`,
      `У карты ${gpu.vram} ГБ, а для этой задачи лучше от ${need} ГБ.${sinceText}`, "gpu");
  } else if (rec && gpu.vram < rec) {
    add("tip", "VRAM_NO_HEADROOM", ["gpu"], `Видеопамяти впритык для «${goal.title}»`,
      `${gpu.vram} ГБ хватает сейчас, но новые игры каждый год просят больше. На пару лет вперёд лучше от ${rec} ГБ.${sinceText}`, "gpu");
  }
}

export function officeOverkill({ sel, add, goal }) {
  if (goal.id !== "office") return;
  const { cpu, gpu } = sel;
  if (cpu && (cpu.x3d || cpu.tdpMax >= 200)) {
    add("tip", "OFFICE_CPU_OVERKILL", ["cpu"], "Для офиса процессор избыточен",
      "В офисных задачах важны частота и от 4 ядер. X3D и i9 тут не дают ничего, кроме счёта. Хватит i3/i5 или Ryzen 5.", "cpu");
  }
  if (gpu && gpu.perf >= 120) {
    if (cpu?.igpu) {
      add("tip", "OFFICE_GPU_OVERKILL", ["gpu"], "Для офиса отдельная видеокарта не нужна",
        `У ${cpu.name} есть встроенная графика: для офиса и браузера отдельная карта — лишняя переплата.`, "gpu");
    } else if (cpu) {
      add("tip", "OFFICE_GPU_OVERKILL", ["gpu", "cpu"], "Для офиса можно сэкономить",
        `Вместо связки из ${cpu.name} и видеокарты выгоднее взять процессор со встроенной графикой и обойтись без отдельной карты.`, "gpu");
    }
  }
}
