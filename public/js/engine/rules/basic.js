// Базовая совместимость: сокет, память, накопитель, видеовыход.

export function cpuSocket({ sel, add }) {
  const { cpu, motherboard: mb } = sel;
  if (!cpu || !mb || !cpu.socket || !mb.socket) return;
  if (cpu.socket !== mb.socket) {
    add("error", "CPU_SOCKET", ["cpu", "motherboard"], "Процессор не встанет в плату",
      `У процессора сокет ${cpu.socket}, а у платы ${mb.socket}.`, "motherboard");
  }
}

export function ramType({ sel, add }) {
  const { ram, motherboard: mb } = sel;
  if (!ram || !mb || !ram.ddr || !mb.ddr) return;
  if (ram.ddr !== mb.ddr) {
    add("error", "RAM_TYPE", ["ram", "motherboard"], "Память не подходит к плате",
      `Плата рассчитана на ${mb.ddr}, а память ${ram.ddr}. Разъёмы разные, она физически не вставится.`, "ram");
  }
}

/**
 * Память и процессор, пока плата не выбрана. Плата ставится под процессор, а у AM5 и LGA1851
 * плат с DDR4 не бывает — значит, DDR4 к такому процессору не подойдёт ни на какой плате.
 * Без этой проверки конструктор заводил в тупик: DDR4 + 8400F, и ни одна плата не подходит.
 */
export function ramCpuType({ cat, sel, add }) {
  const { ram, cpu, motherboard: mb } = sel;
  if (!ram || !cpu || mb || !ram.ddr) return;
  if (cpu.memTypes?.length && !cpu.memTypes.includes(ram.ddr)) {
    add("error", "RAM_CPU_TYPE", ["ram", "cpu"], "Память не подходит к процессору",
      `${cpu.name} работает только с ${cpu.memTypes.join(" и ")}, а эта память ${ram.ddr}: плат под такую связку не бывает.`, "ram");
    return;
  }
  // Процессор память поддерживает, но плат под эту связку нет в каталоге (отзыв тестера 28.10: 14600KF + DDR4 —
  // в каталоге LGA1700 только DDR5). Иначе тупик: виноватыми выглядят и процессор, и память, хотя дело в каталоге.
  const onSocket = (cat?.parts?.motherboard || []).filter((b) => b.socket === cpu.socket);
  if (onSocket.length && !onSocket.some((b) => b.ddr === ram.ddr)) {
    const have = [...new Set(onSocket.map((b) => b.ddr).filter(Boolean))].join(" и ");
    add("error", "RAM_NO_BOARDS", ["ram", "cpu"], "Под эту связку в каталоге нет плат",
      `${cpu.name} работает и с ${ram.ddr}, но в каталоге сейчас только платы ${cpu.socket} под ${have}. Возьми память ${have}.`, "ram");
  }
}

export function ramSlots({ sel, add }) {
  const { ram, motherboard: mb } = sel;
  if (!ram || !mb || !ram.modules || !mb.ramSlots) return;
  if (ram.modules > mb.ramSlots) {
    add("error", "RAM_SLOTS", ["ram", "motherboard"], "Не хватит слотов под память",
      `В комплекте ${ram.modules} планки, а на плате ${mb.ramSlots} слота.`, "ram");
  } else if (ram.modules === mb.ramSlots && ram.sizeGb < 32 && mb.ramSlots >= 2) {
    add("tip", "RAM_SLOTS_FULL", ["ram"], "Все слоты памяти заняты",
      "Докупить ещё планку потом не получится — только менять комплект целиком.", "ram");
  }
}

export function ramChannels({ sel, add, goal }) {
  const { ram, cpu } = sel;
  if (!ram || ram.modules !== 1) return;
  const heavy = goal.kind === "games" || (cpu?.igpu && !sel.gpu);
  add(heavy ? "warn" : "tip", "RAM_SINGLE_CHANNEL", ["ram"], "Одна планка памяти — одноканальный режим",
    "Память работает вдвое медленнее, чем могла бы. В играх это минус 10–20% кадров, со встроенной графикой ещё больше. Лучше комплект из двух планок.", "ram");
}

export function storagePort({ sel, add }) {
  const { storage: st, motherboard: mb } = sel;
  if (!st || !mb) return;
  if (st.interface === "NVMe" && mb.m2Slots < 1) {
    add("error", "STORAGE_M2", ["storage", "motherboard"], "Некуда поставить NVMe-диск",
      "На плате нет разъёмов M.2.", "storage");
  }
  if (st.interface === "SATA" && mb.sataPorts < 1) {
    add("error", "STORAGE_SATA", ["storage", "motherboard"], "Некуда подключить SATA-диск",
      "На плате нет портов SATA.", "storage");
  }
}

export function displayOutput({ sel, add, opts, missing }) {
  const { cpu, gpu } = sel;
  if (gpu || !cpu) return;
  if (cpu.igpu) {
    if (opts.allowNoGpu) {
      add("info", "IGPU_MODE", ["gpu"], "Без видеокарты, на встроенной графике",
        `Картинку выведет ${cpu.igpuName || "встроенная графика"}. Видеокарту можно докупить позже.`);
    }
    return;
  }
  // Предупреждаем, только когда остальное уже выбрано, иначе в каталоге процессоров
  // все модели без встройки выглядели бы «плохими» просто потому, что карта ещё не выбрана.
  if (missing.length === 1 && missing[0] === "gpu") {
    add("error", "NO_VIDEO", ["gpu", "cpu"], "Не будет изображения",
      "У процессора нет встроенной графики, нужна видеокарта.", "gpu");
  }
}
