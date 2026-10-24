// Сортировка «по сути» у каждой категории своя: процессор и видеокарта — «быстрее», кулер — «холоднее»,
// корпус — «просторнее». Раньше на всех было одно «Сначала мощнее», и непонятно, мощнее в чём.
const desc = (f) => (a, b) => f(b) - f(a);
const MEDIA_RANK = { nvme: 3, sata: 2, hdd: 1 };
const TIER_RANK = { high: 3, mid: 2, entry: 1 };
const chipNum = (x) => Number(String(x.chipsetName || "").replace(/\D/g, "")) || 0;
const CPU_SPEED = {
  games: { label: "Сначала быстрее в играх", key: (x) => x.gameIndex || 0 },
  work: { label: "Сначала быстрее в работе", key: (x) => x.mt || 0 },
  ai: { label: "Сначала быстрее в работе", key: (x) => x.mt || 0 },
  office: { label: "Сначала отзывчивее", key: (x) => x.st || 0 },
};
export function sortsFor(type, goal) {
  switch (type) {
    case "cpu": {
      const s = CPU_SPEED[goal.kind] || CPU_SPEED.games;
      return [{ id: "fast", label: s.label, cmp: desc(s.key) }];
    }
    case "gpu":
      return [{ id: "fast", label: "Сначала быстрее", cmp: desc((x) => x.perf || 0) }];
    case "psu":
      return [{ id: "power", label: "Сначала мощнее", cmp: (a, b) => b.watts - a.watts || (b.tierRank ?? -1) - (a.tierRank ?? -1) }];
    case "cooler":
      return [{ id: "cool", label: "Сначала холоднее", cmp: desc((x) => x.tdp || 0) }];
    case "ram":
      return [{ id: "big", label: "Сначала больше объём", cmp: (a, b) => b.sizeGb - a.sizeGb || (b.speed || 0) - (a.speed || 0) || (a.cl || 99) - (b.cl || 99) }];
    case "storage":
      return [
        { id: "fast", label: "Сначала быстрее", cmp: (a, b) => MEDIA_RANK[b.kind] - MEDIA_RANK[a.kind] || (b.readMBs || 0) - (a.readMBs || 0) },
        { id: "big", label: "Сначала больше объём", cmp: (a, b) => b.sizeGb - a.sizeGb || MEDIA_RANK[b.kind] - MEDIA_RANK[a.kind] },
      ];
    case "case":
      return [{ id: "roomy", label: "Сначала просторнее", cmp: (a, b) => (b.maxGpuLengthMm || 0) - (a.maxGpuLengthMm || 0) || (b.maxCoolerHeightMm || 0) - (a.maxCoolerHeightMm || 0) }];
    case "motherboard":
      return [{
        id: "chipset",
        label: "Сначала старше чипсет",
        cmp: (a, b) => (TIER_RANK[b.chipset?.tier] || 0) - (TIER_RANK[a.chipset?.tier] || 0) || chipNum(b) - chipNum(a)
          || Number(/E$/.test(b.chipsetName)) - Number(/E$/.test(a.chipsetName)),
      }];
    default:
      return [];
  }
}
