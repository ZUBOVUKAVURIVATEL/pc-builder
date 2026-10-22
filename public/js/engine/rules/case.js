// Всё, что должно поместиться в корпус.

export function caseBoard({ sel, add }) {
  const { case: pc, motherboard: mb } = sel;
  if (!pc || !mb || !mb.formFactor || !pc.supportedFF.length) return;
  if (!pc.supportedFF.includes(mb.formFactor)) {
    add("error", "CASE_BOARD", ["case", "motherboard"], "Плата не поместится в корпус",
      `Плата формата ${mb.formFactor}, а корпус рассчитан на ${pc.supportedFF.join(", ")}.`, "case");
  }
}

export function caseGpu({ sel, add }) {
  const { case: pc, gpu } = sel;
  if (!pc || !gpu || !gpu.lengthMm || !pc.maxGpuLengthMm) return;
  const gap = pc.maxGpuLengthMm - gpu.lengthMm;
  if (gap < 0) {
    add("error", "CASE_GPU_LENGTH", ["gpu", "case"], "Видеокарта не влезет в корпус",
      `Длина карты ${gpu.lengthMm} мм, а корпус вмещает до ${pc.maxGpuLengthMm} мм.`, "case");
  } else if (gap < 15) {
    add("warn", "CASE_GPU_TIGHT", ["gpu", "case"], "Видеокарта встанет впритык",
      `Запас всего ${gap} мм: кабели питания и передние вентиляторы могут мешать.`, "case");
  }
}

export function casePsu({ sel, add }) {
  const { case: pc, psu } = sel;
  if (!pc || !psu) return;
  if (pc.psuFF.length && psu.formFactor && !pc.psuFF.includes(psu.formFactor)) {
    const sfxIntoAtx = (psu.formFactor === "SFX" || psu.formFactor === "SFX-L") && pc.psuFF.includes("ATX");
    if (sfxIntoAtx) {
      add("warn", "CASE_PSU_ADAPTER", ["psu", "case"], "Понадобится переходник для блока питания",
        "Блок SFX в корпус под ATX ставится через рамку-переходник. Часто она есть в комплекте с БП, проверь.", "psu");
    } else {
      add("error", "CASE_PSU_FF", ["psu", "case"], "Блок питания не поместится",
        `Блок формата ${psu.formFactor}, а корпус принимает ${pc.psuFF.join(", ")}.`, "psu");
    }
  }
  if (psu.lengthMm && pc.maxPsuLengthMm && psu.lengthMm > pc.maxPsuLengthMm) {
    add("error", "CASE_PSU_LENGTH", ["psu", "case"], "Блок питания слишком длинный",
      `Длина блока ${psu.lengthMm} мм, а место в корпусе — до ${pc.maxPsuLengthMm} мм.`, "psu");
  }
}
