// Короткие человеческие описания деталей: одна строка характеристик вместо таблицы.
import { gb, num, plural } from "../engine/format.js";

export function specsLine(item) {
  if (!item) return "";
  switch (item.type) {
    case "cpu":
      return [`${item.cores} ${item.cores >= 5 ? "ядер" : "ядра"}`, item.socket, item.boostGhz ? `до ${num(item.boostGhz, 1)} ГГц` : null, item.igpu ? "есть встройка" : null].filter(Boolean).join(", ");
    case "gpu":
      return [`${item.vram} ГБ ${item.vramType}`.trim(), item.lengthMm ? `${item.lengthMm} мм` : null, item.tdp ? `${item.tdp} Вт` : null].filter(Boolean).join(", ");
    case "motherboard":
      return [item.socket, item.chipsetName, item.formFactor, item.ddr,
        item.ramSlots ? `${item.ramSlots} ${plural(item.ramSlots, ["слот", "слота", "слотов"])} памяти${item.maxRamGb ? ` до ${item.maxRamGb} ГБ` : ""}` : null,
        item.m2Slots ? `M.2 × ${item.m2Slots}` : null,
        item.wifi ? "Wi-Fi" : null].filter(Boolean).join(", ");
    case "ram":
      return [`${item.sizeGb} ГБ (${item.modules}×${Math.round(item.sizeGb / item.modules)})`, item.speed ? `${item.ddr}-${item.speed}` : item.ddr, item.cl ? `CL${item.cl}` : null].filter(Boolean).join(", ");
    case "storage":
      return [item.media === "HDD" ? "Жёсткий диск" : item.interface === "NVMe" ? "NVMe SSD" : "SATA SSD", gb(item.sizeGb)].join(", ");
    case "cooler":
      return item.kind === "aio"
        ? [`Водяное ${item.radiatorMm} мм`, item.tdp ? `до ${item.tdp} Вт` : null].filter(Boolean).join(", ")
        : [`Башня ${item.heightMm} мм`, item.tdp ? `до ${item.tdp} Вт` : null].filter(Boolean).join(", ");
    case "psu":
      return [`${item.watts} Вт`, item.formFactor, item.efficiency, item.modular ? "модульный" : null, item.hpwr ? "есть 12V-2x6" : null, item.tier ? `тир ${item.tier.replace(/\*+$/, "")}` : null].filter(Boolean).join(", ");
    case "case":
      return [item.supportedFF.join("/"), item.maxGpuLengthMm ? `карта до ${item.maxGpuLengthMm} мм` : null, item.maxCoolerHeightMm ? `кулер до ${item.maxCoolerHeightMm} мм` : null].filter(Boolean).join(", ");
    default:
      return "";
  }
}

/** Короткое имя для плитки: без бренда видеокарты, если он слишком длинный. */
export function shortName(item) {
  if (!item) return "";
  if (item.type === "gpu") return item.name.replace(/^(MSI|ASUS|GIGABYTE|Palit|Sapphire|ACER|Acer|ASRock|KFA2|ZOTAC|INNO3D)\s+/i, "");
  return item.name;
}
