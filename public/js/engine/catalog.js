// Каталог: приводит строки из SQLite к единому виду.
// Один и тот же код работает в браузере (sql.js) и на сервере (тот же sql.js в Node),
// поэтому правила совместимости везде видят одинаковые данные.
import { PART_TYPES, PART_TABLE } from "./constants.js";
import { tierRank } from "./psuTier.js";

const toNum = (v) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const toStr = (v) => (v === null || v === undefined ? "" : String(v).trim());
const toBool = (v) => v === true || v === 1 || v === "1" || toStr(v).toLowerCase() === "true";

function parseJson(v, fallback = null) {
  if (Array.isArray(v) || (v && typeof v === "object")) return v;
  const s = toStr(v);
  if (!s || !(s.startsWith("[") || s.startsWith("{"))) return fallback;
  try {
    return JSON.parse(s);
  } catch {
    return fallback;
  }
}

/** Колонки *_json парсятся и кладутся без суффикса: sockets_json → sockets. */
function expandJsonColumns(row) {
  const out = { ...row };
  for (const [k, v] of Object.entries(row)) {
    if (k.endsWith("_json")) out[k.slice(0, -5)] = parseJson(v, null);
  }
  return out;
}

export function normFormFactor(v) {
  const s = toStr(v).toUpperCase().replace(/[\s_-]/g, "");
  if (!s) return "";
  if (s.includes("EATX") || s.includes("EXTENDED")) return "EATX";
  if (s.includes("ITX")) return "ITX";
  if (s.includes("MATX") || s.includes("MICRO")) return "mATX";
  if (s.includes("ATX")) return "ATX";
  return toStr(v);
}

export function normPsuFormFactor(v) {
  const s = toStr(v).toUpperCase().replace(/[\s_]/g, "").replace("SFXL", "SFX-L");
  if (s === "SFX-L" || s === "SFX" || s === "ATX") return s;
  return toStr(v).toUpperCase();
}

export function pcieGen(v) {
  const n = toNum(String(v ?? "").replace(/[^\d.]/g, ""));
  return n ? Math.floor(n) : null;
}

function memTypes(v) {
  return toStr(v)
    .toUpperCase()
    .split(/[\/,\s]+/)
    .filter((x) => /^DDR\d$/.test(x));
}

const IGPU_PERF = [
  [/780m/i, 30],
  [/760m/i, 24],
  [/740m/i, 14],
  [/vega 8/i, 13],
  [/vega 7/i, 12],
  [/uhd graphics 770/i, 8],
  [/uhd graphics 750/i, 7],
  [/uhd graphics 730/i, 6],
  [/uhd graphics 630/i, 5],
  [/^intel graphics/i, 12],
  [/radeon graphics/i, 6],
];

export function igpuPerf(name) {
  for (const [re, perf] of IGPU_PERF) if (re.test(name || "")) return perf;
  return 6;
}

function base(type, r) {
  return {
    type,
    id: toStr(r.id),
    name: toStr(r.name),
    price: toNum(r.price) && toNum(r.price) > 0 ? toNum(r.price) : null,
    img: toStr(r.img) || null,
    sold: r.sold === undefined ? true : toBool(r.sold),
  };
}

/**
 * Игровой индекс процессора (решение автора): однопоток PassMark относительно Ryzen 5 7500F = 100,
 * умноженный на game_adj там, где однопоток врёт об играх. Бонус кеша X3D — по тестам автора
 * (во сколько раз X3D быстрее «брата» без кеша), Zen 4 и Zen 5 — по тестам со снятыми лимитами (миграции 006–008).
 */
export const CPU_GAME_REF_ST = 3820;

function cpuGameIndex(r) {
  // Обычные игры по обзорам (миграция 015); без замеров — однопоток со сдвигом семейства по замерам братьев.
  const measured = toNum(r.game_b) ?? toNum(r.game_b_family);
  if (measured) return measured;
  return cpuGameIndexSt(r);
}

/** Индекс только по однопотоку PassMark с поправками автора — до замеров из обзоров. */
function cpuGameIndexSt(r) {
  const st = toNum(r.pm_single);
  if (!st) return toNum(r.game_index);
  return Math.round((st / CPU_GAME_REF_ST) * 1000 * (toNum(r.game_adj) ?? 1)) / 10;
}

function normCpu(r) {
  const tdp = toNum(r.tdp) ?? 65;
  const name = toStr(r.name);
  const vendor = /ryzen|amd/i.test(name) ? "amd" : "intel";
  return {
    ...base("cpu", r),
    vendor,
    socket: toStr(r.socket),
    cores: toNum(r.cores),
    pCores: toNum(r.pCores), // производительные ядра; у гибридных Intel без E-ядер
    threads: toNum(r.threads),
    boostGhz: toNum(r.boostGhz),
    tdp,
    tdpMax: toNum(r.tdpMaxW) ?? Math.round(tdp * 1.35),
    year: toNum(r.releaseYear),
    pcie: pcieGen(r.pcieVersion) ?? 4,
    memTypes: memTypes(r.memType),
    igpu: toBool(r.igpu),
    igpuName: toStr(r.igpuName),
    gameIndex: cpuGameIndex(r),
    gameIndexSt: cpuGameIndexSt(r),
    gameIndexFrom: toNum(r.game_b) ? "обзоры" : toNum(r.game_b_family) ? "однопоток × сдвиг семейства по обзорам" : "однопоток",
    // Индекс по классам игр из обзоров (миграция 015): A — CS2 и старые движки, B — обычные игры.
    // Пусто — нет трёх замеров, модель берёт gameIndex. ddr4 — Intel 12–14 с памятью DDR4.
    gameByClass: { A: toNum(r.game_a), B: toNum(r.game_b) },
    gameByClassDdr4: { A: toNum(r.game_a_ddr4), B: toNum(r.game_b_ddr4) },
    gameByClassFamily: { A: toNum(r.game_a_family), B: toNum(r.game_b_family) }, // однопоток × сдвиг семейства
    mt: toNum(r.pm_multi), // PassMark CPU Mark: многопоток (монтаж, 3D, нейросети)
    st: toNum(r.pm_single), // PassMark Single Thread Rating: игры и отзывчивость системы
    gpuLanes: toNum(r.gpu_lanes) ?? 16,
    rebar: r.rebar === undefined || r.rebar === null ? true : toBool(r.rebar),
    msrpUsd: toNum(r.msrp_usd),
    verify: toBool(r.verify),
    x3d: /x3d/i.test(name),
    cacheClass: toStr(r.cache_class) || null, // 'small16' — 16 МБ L3 у Zen 3 (миграция 010)
    unlocked: /\d{3,5}KF?\b/i.test(name) || /ryzen/i.test(name),
  };
}

function normGpuModel(r) {
  const bus = toNum(r.bus_bit);
  const gbps = toNum(r.mem_gbps);
  return {
    type: "gpuModel",
    id: toStr(r.id),
    name: toStr(r.name),
    vendor: toStr(r.vendor),
    family: toStr(r.family),
    year: toNum(r.year),
    vram: toNum(r.vram_gb) ?? 0,
    vramType: toStr(r.vram_type),
    bus,
    memGbps: gbps,
    bandwidth: bus && gbps ? Math.round((bus / 8) * gbps) : null,
    tdp: toNum(r.tdp_w),
    pcie: pcieGen(r.pcie_gen) ?? 4,
    lanes: toNum(r.pcie_lanes) ?? 16,
    powerConnector: toStr(r.power_connector) || "none",
    powerConnectorCount: toNum(r.power_connector_count) ?? 0,
    perf: toNum(r.perf_index) ?? 0,
    // Индекс по разрешениям (миграция 014, из обзоров автора). Нет числа — модель берёт общий perf.
    perfByRes: { "1080p": toNum(r.perf_1080), "1440p": toNum(r.perf_1440) },
    msrpUsd: toNum(r.msrp_usd),
    verify: toBool(r.verify),
  };
}

function normGpu(r, models) {
  const model = models.get(toStr(r.chip)) || null;
  return {
    ...base("gpu", r),
    chip: toStr(r.chip),
    model,
    modelName: model?.name || toStr(r.name),
    vendor: model?.vendor || toStr(r.vendor),
    vram: toNum(r.vramGb) ?? model?.vram ?? 0,
    vramType: toStr(r.vramType) || model?.vramType || "",
    bus: toNum(r.busBit) ?? model?.bus,
    lengthMm: toNum(r.lengthMm),
    slots: toNum(r.slots) ?? toNum(r.slotWidth),
    tdp: toNum(r.powerW) ?? toNum(r.tdp) ?? model?.tdp ?? 0,
    peakW: toNum(r.powerBoostW),
    powerConnector: toStr(r.powerConnector) || model?.powerConnector || "none",
    powerConnectorCount: toNum(r.powerConnectorCount) ?? model?.powerConnectorCount ?? 0,
    psuRecommendedW: toNum(r.psuRecommendedW) ?? toNum(r.minPsuW),
    pcie: pcieGen(r.pcieVersion) ?? model?.pcie ?? 4,
    lanes: toNum(r.pcieLanes) ?? model?.lanes ?? 16,
    perf: model?.perf ?? 0,
    perfByRes: model?.perfByRes ?? {},
    msrpUsd: model?.msrpUsd ?? null,
    color: toStr(r.color),
  };
}

function normMotherboard(r, chipsets) {
  const x = expandJsonColumns(r);
  const chipset = chipsets.get(toStr(r.chipset)) || null;
  const cpuPower = Array.isArray(x.cpuPower) ? x.cpuPower.map((s) => toStr(s).toLowerCase()) : [];
  return {
    ...base("motherboard", r),
    socket: toStr(r.socket),
    chipsetName: toStr(r.chipset),
    chipset,
    formFactor: normFormFactor(r.formFactor),
    ddr: toStr(r.ddr || r.ramType).toUpperCase(),
    ramSlots: toNum(r.ramSlots) ?? 4,
    maxRamGb: toNum(r.maxRamGb),
    m2Slots: toNum(r.m2Slots) ?? 0,
    sataPorts: toNum(r.sataPorts) ?? 0,
    pcie: pcieGen(r.pcieVersion) ?? chipset?.pcieGpu ?? 4,
    wifi: toBool(r.wifi),
    cpuPower,
  };
}

function normRam(r) {
  const name = toStr(r.name);
  const ddr = toStr(r.ddr).toUpperCase() || (name.match(/DDR\s*([345])/i) ? `DDR${name.match(/DDR\s*([345])/i)[1]}` : "");
  return {
    ...base("ram", r),
    ddr,
    sizeGb: toNum(r.sizeGb) ?? 0,
    modules: toNum(r.modules) ?? 2,
    speed: toNum(r.speed),
    cl: toNum(r.cl),
  };
}

function normStorage(r) {
  const iface = toStr(r.interface).toLowerCase();
  const media = toStr(r.type).toUpperCase() === "HDD" ? "HDD" : "SSD";
  return {
    ...base("storage", r),
    interface: iface.includes("nvme") ? "NVMe" : "SATA",
    media,
    kind: media === "HDD" ? "hdd" : iface.includes("nvme") ? "nvme" : "sata",
    sizeGb: toNum(r.sizeGb) ?? 0,
    readMBs: toNum(r.readMBs),
  };
}

function normCooler(r) {
  const x = expandJsonColumns(r);
  const kind = toStr(r.kind).toLowerCase() === "aio" || toNum(r.radiatorMm) ? "aio" : "air";
  const sockets = Array.isArray(x.sockets) ? x.sockets.map((s) => toStr(s).toUpperCase()) : [];
  return {
    ...base("cooler", r),
    kind,
    sockets,
    heightMm: toNum(r.heightMm),
    radiatorMm: toNum(r.radiatorMm),
    tdp: toNum(r.tdp),
  };
}

function normPsu(r) {
  return {
    ...base("psu", r),
    watts: toNum(r.wattage) ?? toNum(r.watts) ?? 0,
    formFactor: normPsuFormFactor(r.formFactor),
    efficiency: toStr(r.efficiency),
    modular: toBool(r.modular),
    pcie62: toNum(r.pcie_6_2pin) ?? 0,
    pcie8: toNum(r.pcie_8pin) ?? 0,
    hpwr: toNum(r.twelveVHPWR) ?? 0,
    eps: (toNum(r.cpu_4_4pin) ?? 0) + (toNum(r.cpu_8pin) ?? 0),
    atx3: toBool(r.atx3),
    lengthMm: toNum(r.lengthMm),
    tier: toStr(r.tier) || null,
    tierRank: tierRank(r.tier),
  };
}

function normCase(r) {
  const supported = (parseJson(r.supportedFormFactors, []) || []).map(normFormFactor).filter(Boolean);
  const psuFF = (parseJson(r.supportedPsuFormFactors, []) || []).map(normPsuFormFactor).filter(Boolean);
  // Радиаторы: если в базе есть хоть одно поле про радиаторы — данные известны,
  // и пустой список означает «радиатор поставить некуда».
  const hasRadData = r.radiatorSupportMm != null || r.radiatorSupport != null;
  const sizes = new Set();
  const collect = (v) => {
    const parsed = parseJson(v, v);
    if (Array.isArray(parsed)) parsed.forEach(collect);
    else if (parsed && typeof parsed === "object") Object.values(parsed).forEach(collect);
    else if (toNum(parsed)) sizes.add(toNum(parsed));
  };
  collect(r.radiatorSupportMm);
  collect(r.radiatorSupport);
  return {
    ...base("case", r),
    supportedFF: supported,
    psuFF,
    maxGpuLengthMm: toNum(r.maxGpuLengthMm),
    maxCoolerHeightMm: toNum(r.maxCoolerHeightMm),
    maxPsuLengthMm: toNum(r.maxPsuLengthMm),
    radiators: hasRadData ? [...sizes].sort((a, b) => a - b) : null,
    sizeClass: supported.includes("ATX") || supported.includes("EATX") ? "ATX" : supported.includes("mATX") ? "mATX" : "ITX",
  };
}

function normChipset(r) {
  return {
    name: toStr(r.name),
    vendor: toStr(r.vendor),
    socket: toStr(r.socket),
    tier: toStr(r.tier),
    pcieGpu: pcieGen(r.pcie_gpu) ?? 4,
    mem: toStr(r.mem),
    cpuOc: toBool(r.cpu_oc),
    note: toStr(r.note) || null,
    verify: toBool(r.verify),
  };
}

// Варианты чипсетов, которых нет в справочнике отдельно: ведут себя как «основной».
const CHIPSET_ALIAS = { A620A: "A620", X570S: "X570" };

/** Модель материнской платы из справочника (миграция 009): по ней понятны сокет, чипсет и тип памяти. */
function normBoardModel(r) {
  const chipset = toStr(r.chipset).toUpperCase();
  return {
    id: toStr(r.id),
    vendor: toStr(r.vendor),
    name: toStr(r.name),
    revision: toStr(r.revision) || null,
    socket: toStr(r.socket),
    chipset: CHIPSET_ALIAS[chipset] || chipset,
    formFactor: normFormFactor(r.form_factor) || null,
    ddr: /^DDR[45]$/.test(toStr(r.ddr)) ? toStr(r.ddr) : null,
    vrmPhases: toStr(r.vrm_phases) || null,
    eps: toStr(r.eps) || null,
  };
}

function normGame(r) {
  return {
    id: toStr(r.id),
    name: toStr(r.name),
    resolution: toStr(r.resolution),
    preset: toStr(r.preset),
    goal: toStr(r.goal),
    gpuRef: toNum(r.gpu_fps_ref) ?? 60,
    cpuRef: toNum(r.cpu_fps_ref) ?? 120,
    vramNeed: toNum(r.vram_need_gb) ?? 8,
    sort: toNum(r.sort) ?? 0,
    verify: toBool(r.verify),
    smallCacheAdj: toNum(r.small_cache_adj), // штраф 16 МБ L3 в этой игре (миграция 010)
    cpuClass: toStr(r.cpu_class) || "B", // класс игры для процессора (миграция 015)
  };
}

/**
 * tables: { cpu: [...rows], gpu: [...], gpu_model, motherboard, ram, storage, cooler, psu, pc_case, chipset, game, meta }
 */
export function buildCatalog(tables) {
  const t = (name) => (Array.isArray(tables[name]) ? tables[name] : []);

  const chipsets = new Map(t("chipset").map((r) => [toStr(r.name), normChipset(r)]));
  const gpuModels = new Map(t("gpu_model").map((r) => [toStr(r.id), normGpuModel(r)]));
  const boardModels = new Map(t("board_model").map((r) => [toStr(r.id), normBoardModel(r)]));

  const cpuAll = t("cpu").map(normCpu);
  // Всё, что есть в базе, включая снятое с продажи: по id найдётся и старая сборка из заявки.
  const everything = {
    case: t(PART_TABLE.case).map(normCase),
    motherboard: t("motherboard").map((r) => normMotherboard(r, chipsets)),
    cpu: cpuAll,
    cooler: t("cooler").map(normCooler),
    ram: t("ram").map(normRam),
    gpu: t("gpu").map((r) => normGpu(r, gpuModels)),
    storage: t("storage").map(normStorage),
    psu: t("psu").map(normPsu),
  };
  // В каталоге и в подборе — только то, что продаётся.
  const parts = Object.fromEntries(Object.entries(everything).map(([type, list]) => [type, list.filter((x) => x.sold)]));

  const byId = {};
  for (const type of PART_TYPES) {
    // Справочные процессоры без цены не считаются деталями магазина: их ищут через cat.cpu(id).
    const pool = type === "cpu" ? parts.cpu : everything[type];
    byId[type] = new Map(pool.map((x) => [x.id, x]));
  }
  const cpuById = new Map(cpuAll.map((c) => [c.id, c]));

  const metaRows = t("meta");
  const meta = Object.fromEntries(metaRows.map((r) => [toStr(r.key), toStr(r.value)]));

  return {
    parts,
    cpuAll,
    gpuModels,
    gpuModelList: [...gpuModels.values()].sort((a, b) => a.perf - b.perf),
    boardModels,
    boardModelList: [...boardModels.values()],
    chipsets,
    games: t("game").map(normGame).sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0)),
    meta: {
      pricesAsOf: meta.prices_as_of || null,
      usdRate: toNum(meta.usd_rate),
      usdRateDate: meta.usd_rate_date || null,
      usdRateSource: meta.usd_rate_source || null,
      vat: toNum(meta.vat) ?? 0.22,
      storeName: meta.store_name || null,
      pricesSource: meta.prices_source || null,
      gpuHoldoutError: toNum(meta.gpu_perf_holdout_error),
      cpuHoldoutError: toNum(meta.cpu_perf_holdout_error),
    },
    /** Деталь магазина по категории и id. */
    get(type, id) {
      if (!id) return null;
      return byId[type]?.get(id) ?? null;
    },
    /** Любой процессор, включая справочные. */
    cpu(id) {
      return id ? cpuById.get(id) ?? null : null;
    },
    /** Модель платы из справочника (для апгрейда). */
    boardModel(id) {
      return id ? boardModels.get(id) ?? null : null;
    },
    gpuModel(id) {
      return id ? gpuModels.get(id) ?? null : null;
    },
    chipset(name) {
      return name ? chipsets.get(name) ?? chipsets.get(CHIPSET_ALIAS[name]) ?? null : null;
    },
    game(id) {
      return this.games.find((g) => g.id === id) ?? null;
    },
  };
}

/** Какие таблицы нужно прочитать из базы, чтобы собрать каталог. */
export const CATALOG_TABLES = ["cpu", "gpu", "gpu_model", "board_model", "motherboard", "ram", "storage", "cooler", "psu", "pc_case", "chipset", "game", "meta"];
