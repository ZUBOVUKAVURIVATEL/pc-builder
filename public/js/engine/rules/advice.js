// Советы под задачу и бюджет. Ничего не ломают, но экономят деньги.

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

export function vramForGoal({ sel, add, goal }) {
  const { gpu } = sel;
  if (!gpu) return;
  const need = goal.needs?.vramGb;
  if (need && gpu.vram < need) {
    add(goal.id === "ai" ? "warn" : "tip", "VRAM_LOW_FOR_GOAL", ["gpu"], `Мало видеопамяти для «${goal.title}»`,
      `У карты ${gpu.vram} ГБ, а для этой задачи лучше от ${need} ГБ.`, "gpu");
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
    add("tip", "OFFICE_GPU_OVERKILL", ["gpu"], "Для офиса видеокарта не нужна",
      "Если процессор со встроенной графикой, можно обойтись без карты.", "gpu");
  }
}
