// Тонкости платформы: питание платы под процессор, шина PCIe, Resizable BAR.
// Правила по чипсетам — экспертиза автора проекта:
//  • AM5: B-чипсет — оптимум (B650 спокойно тянет 9950X3D); A620 — только для простых процессоров;
//    X/E-чипсеты обычно переплата.
//  • Intel: для прожорливых 13600K–14900K минимум B760, а лучше Z790 с питанием от 14 фаз.

export function chipsetPower({ sel, add }) {
  const { cpu, motherboard: mb } = sel;
  if (!cpu || !mb || !mb.chipset || cpu.socket !== mb.socket) return;
  const ch = mb.chipset;

  if (cpu.vendor === "intel" && cpu.tdpMax >= 180) {
    if (ch.tier === "entry") {
      add("warn", "VRM_WEAK_INTEL", ["motherboard", "cpu"], "Слабое питание платы для такого процессора",
        `${ch.name} рассчитан на i3 и i5 без K. ${cpu.name} будет сбрасывать частоты. Нужна Z-плата или хотя бы B760 с мощным питанием.`, "motherboard");
    } else if (ch.tier === "mid") {
      add("tip", "VRM_MID_INTEL", ["motherboard"], "Для этого процессора лучше Z-чипсет",
        `На ${ch.name} заработает, но у Z-плат питание от 14 фаз и разгон. Для ${cpu.name} это заметно.`, "motherboard");
    }
  }

  if (cpu.socket === "AM5") {
    if (ch.name === "A620" && cpu.tdp >= 120) {
      add("warn", "VRM_A620", ["motherboard", "cpu"], "A620 не для такого процессора",
        `У A620 упрощённое питание без разгона, оно рассчитано на процессоры до 105 Вт. Для ${cpu.name} возьми B650 или B850.`, "motherboard");
    } else if (ch.name === "A620" && cpu.tdp > 65) {
      add("tip", "VRM_A620_EDGE", ["motherboard"], "Лучше B-чипсет",
        "На A620 заработает, но B650/B850 стоит немного дороже и снимает все ограничения по питанию.", "motherboard");
    } else if (ch.tier === "high" && cpu.tdp <= 120) {
      add("tip", "CHIPSET_OVERPAY", ["motherboard"], "Можно сэкономить на плате",
        `Для ${cpu.name} хватит B650 или B850. X-чипсет нужен для разгона и множества NVMe, а разница уйдёт в видеокарту.`, "motherboard");
    }
  }
}

export function pcieLink({ sel, add, link, goal }) {
  const { cpu, gpu } = sel;
  if (!cpu || !gpu || !link) return;
  // Оба предупреждения — про просадки в играх. В «Учёба и офис» видеопамять не кончается, а своя же автосборка
  // получала «Есть риск» и 4 звезды за шину (прогон сценария показа 06.11).
  if (goal?.kind === "office") return;
  if (link.veryNarrow) {
    add("warn", "PCIE_VERY_NARROW", ["gpu", "cpu"], "Видеокарте достанется очень узкая шина",
      `Карта будет работать по ${link.label}. ${cpu.gpuLanes <= 4 ? `${cpu.name} даёт видеокарте только ${cpu.gpuLanes} линии. ` : ""}В тяжёлых играх это заметные просадки.`, "gpu");
  } else if (link.narrow && gpu.vram <= 8) {
    const lanesNote = cpu.gpuLanes < gpu.lanes ? `${cpu.name} даёт видеокарте только ${cpu.gpuLanes} линии PCIe. ` : "";
    add("warn", "PCIE_NARROW_8GB", ["gpu", "cpu"], "Узкая шина для карты на 8 ГБ",
      `${lanesNote}Карта будет работать по ${link.label}. Пока игре хватает 8 ГБ, разницы нет, а когда видеопамять кончится, просадки будут сильнее, чем в обзорах.`, "gpu");
  }
}

export function arcRebar({ sel, add }) {
  const { cpu, gpu } = sel;
  if (!cpu || !gpu || gpu.vendor !== "intel") return;
  if (!cpu.rebar) {
    add("warn", "ARC_NO_REBAR", ["gpu", "cpu"], "Intel Arc без Resizable BAR",
      `${cpu.name} не поддерживает Resizable BAR, а без него Arc теряет до трети кадров.`, "gpu");
  } else if (/arc b/i.test(gpu.modelName || gpu.name) && (cpu.gameIndex ?? 100) < 80) { // слабее Ryzen 5 5600 (80,7 по обзорам)
    add("tip", "ARC_CPU_OVERHEAD", ["gpu", "cpu"], "Arc чувствителен к слабому процессору",
      "С бюджетным процессором прирост от B570/B580 будет меньше, чем в обзорах на топовых системах.", "gpu");
  }
}
