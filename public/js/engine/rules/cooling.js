// Охлаждение процессора: крепление, высота, радиатор, запас по теплу.

export function coolerSocket({ sel, add }) {
  const { cooler, cpu } = sel;
  if (!cooler || !cpu || !cooler.sockets.length || !cpu.socket) return;
  if (!cooler.sockets.includes(cpu.socket.toUpperCase())) {
    add("error", "COOLER_SOCKET", ["cooler", "cpu"], "Кулер не крепится к этому процессору",
      `Кулер поддерживает ${cooler.sockets.join(", ")}, а процессору нужен ${cpu.socket}.`, "cooler");
  }
}

export function coolerFit({ sel, add }) {
  const { cooler, case: pc } = sel;
  if (!cooler || !pc) return;

  if (cooler.kind === "air" && cooler.heightMm && pc.maxCoolerHeightMm) {
    const gap = pc.maxCoolerHeightMm - cooler.heightMm;
    if (gap < 0) {
      add("error", "COOLER_HEIGHT", ["cooler", "case"], "Кулер не влезет по высоте",
        `Высота кулера ${cooler.heightMm} мм, а в корпус помещается до ${pc.maxCoolerHeightMm} мм.`, "cooler");
    } else if (gap < 5) {
      add("warn", "COOLER_TIGHT", ["cooler", "case"], "Кулер встанет впритык",
        `До боковой крышки останется ${gap} мм.`, "cooler");
    }
  }

  if (cooler.kind === "aio" && cooler.radiatorMm && pc.radiators) {
    if (!pc.radiators.length) {
      add("error", "AIO_NO_MOUNT", ["cooler", "case"], "В корпусе некуда поставить радиатор",
        "Корпус не поддерживает водяное охлаждение. Нужен воздушный кулер.", "cooler");
    } else if (!pc.radiators.includes(cooler.radiatorMm)) {
      add("error", "AIO_SIZE", ["cooler", "case"], "Радиатор не поместится",
        `Радиатор ${cooler.radiatorMm} мм, а корпус принимает ${pc.radiators.join(", ")} мм.`, "cooler");
    }
  }
}

export function coolerCapacity({ sel, add }) {
  const { cooler, cpu } = sel;
  if (!cooler || !cpu || !cooler.tdp || !cpu.tdpMax) return;
  const ratio = cooler.tdp / cpu.tdpMax;
  if (ratio < 0.75) {
    add("warn", "COOLER_WEAK", ["cooler", "cpu"], "Кулер не справится с процессором",
      `Под нагрузкой процессор выделяет до ${cpu.tdpMax} Вт, а кулер рассчитан на ${cooler.tdp} Вт. Будет перегрев и сброс частот.`, "cooler");
  } else if (ratio < 0.9) {
    add("tip", "COOLER_EDGE", ["cooler"], "Кулер на пределе",
      `Процессор до ${cpu.tdpMax} Вт, кулер — ${cooler.tdp} Вт. В играх хватит, в рендере будет шумно.`, "cooler");
  } else if (cpu.cores >= 12 && cpu.tdpMax >= 150 && cooler.kind === "air" && ratio < 1.4) {
    add("tip", "COOLER_RENDER", ["cooler"], "Под долгую нагрузку — кулер мощнее",
      `${cpu.name} в рендере часами держит до ${cpu.tdpMax} Вт. Для этого лучше двухбашенный кулер или водянка 360–420 мм: этот справится, но будет шумно и жарко.`, "cooler");
  }
}
