// Платформа: связь процессор ↔ плата ↔ видеокарта, потолки апгрейда.

const GEN_WEIGHT = { 2: 0.5, 3: 1, 4: 2, 5: 4 };

/**
 * Реальная шина до видеокарты: поколение — минимум из процессора, платы и карты;
 * линии — минимум из того, что даёт процессор, и того, что умеет карта.
 * score — ширина в «линиях PCIe 3.0»: 3.0 x16 = 16, 4.0 x8 = 16, 3.0 x8 = 8, 4.0 x4 = 8.
 */
export function gpuLink({ cpu, board = null, chipset = null, gpu }) {
  const boardGen = board?.pcie ?? chipset?.pcieGpu ?? null;
  const gens = [cpu?.pcie, boardGen, gpu?.pcie].filter((g) => Number.isFinite(g));
  const gen = gens.length ? Math.min(...gens) : 4;
  const lanes = Math.min(gpu?.lanes ?? 16, cpu?.gpuLanes ?? 16);
  const score = lanes * (GEN_WEIGHT[gen] ?? 1);
  return { gen, lanes, score, narrow: score <= 8, veryNarrow: score <= 4, label: `PCIe ${gen}.0 ×${lanes}` };
}

/** Год, когда этот объём видеопамяти уже был в массовых картах (для пояснения «прогресса»). */
export function vramSince(catalog, vram, vendor = null) {
  const pool = catalog.gpuModelList.filter((m) => m.vram === vram && m.year);
  const same = vendor ? pool.filter((m) => m.vendor === vendor) : [];
  let best = null;
  for (const m of same.length ? same : pool) {
    if (!best || m.year < best.year || (m.year === best.year && m.perf < best.perf)) best = m;
  }
  return best;
}

/**
 * Самый быстрый в играх. Разницу меньше 3 % в играх не заметить, поэтому из почти равных
 * берём процессор с меньшим числом ядер: лишние ядра играм не нужны, а стоят дороже.
 */
function simplestOfFastest(list) {
  if (!list.length) return null;
  const best = Math.max(...list.map((c) => c.gameIndex));
  return list
    .filter((c) => c.gameIndex >= best * 0.97)
    .sort((a, b) => (a.cores ?? 99) - (b.cores ?? 99) || b.gameIndex - a.gameIndex)[0];
}

/**
 * Потолок платформы: самый быстрый в играх процессор на том же сокете (из справочника),
 * и самый быстрый, который продаётся в магазине.
 */
export function platformCeiling(catalog, cpu) {
  if (!cpu?.socket) return null;
  const same = catalog.cpuAll.filter((c) => c.socket === cpu.socket && Number.isFinite(c.gameIndex));
  if (!same.length) return null;
  const top = simplestOfFastest(same);
  const sold = simplestOfFastest(same.filter((c) => c.sold && c.price));
  const gain = cpu.gameIndex ? top.gameIndex / cpu.gameIndex - 1 : null;
  const deadEnd = ["AM3+", "AM4", "LGA1151v2", "LGA1200", "LGA1151"].includes(cpu.socket);
  return { socket: cpu.socket, top, sold, gain, deadEnd, reached: gain != null && gain < 0.08 };
}

export const SOCKET_NOTES = {
  "AM3+": "AM3+ (AMD FX) — тупик с 2014 года: память DDR3 и PCIe 2.0. Дальше только новая платформа.",
  AM4: "AM4 больше не развивается: дальше только смена платформы.",
  LGA1151v2: "LGA1151 (8–9 поколение Intel) — тупик: новых процессоров не будет.",
  LGA1200: "LGA1200 (10–11 поколение Intel) — тупик: новых процессоров не будет.",
  LGA1700: "LGA1700 — последнее поколение 14-е, дальше смена платформы.",
  AM5: "AM5 — живая платформа: AMD обещает новые процессоры.",
  LGA1851: "LGA1851 — текущая платформа Intel.",
};
