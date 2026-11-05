// Модель производительности: сколько кадров, кто узкое место.
//
// Идея из обсуждения с автором проекта: для каждой игры нужны два среза.
//  • потолок видеокарты — кадры при индексе 100 (RTX 4060) без упора в процессор;
//  • потолок процессора — кадры при индексе 100 (Ryzen 5 7500F) с топовой картой.
//    Индекс процессора — из обзоров по классам игр (A — CS2 и старые движки, B — обычные, миграция 015);
//    без замеров — однопоток PassMark × сдвиг семейства, см. cpuGameIndex в catalog.js и effectiveCpuPerf.
// Итог — «мягкий минимум» двух потолков: в реальности они слегка душат друг друга.
// Калибровка лежит в таблице game и помечена как черновая.
import { getGoal } from "./goals.js";
import { igpuPerf } from "./catalog.js";
import { gpuLink } from "./platform.js";
import { estimatePower } from "./power.js";
import { fps as fmtFps } from "./format.js";

const smoothMin = (a, b, k = 6) => (a <= 0 || b <= 0 ? 0 : Math.pow(Math.pow(a, -k) + Math.pow(b, -k), -1 / k));
const geomean = (xs) => (xs.length ? Math.exp(xs.reduce((s, x) => s + Math.log(Math.max(x, 0.01)), 0) / xs.length) : 0);

const STORAGE_SCORE = { hdd: 0.35, sata: 1.0, nvme: 1.1 };
const STORAGE_LABEL = { hdd: "жёсткий диск (HDD)", sata: "SATA SSD", nvme: "NVMe SSD" };

/** Система из выбранных в магазине деталей. */
export function systemFromBuild(sel) {
  return {
    cpu: sel.cpu || null,
    gpu: sel.gpu || null,
    board: sel.motherboard || null,
    chipset: sel.motherboard?.chipset || null,
    ramGb: sel.ram?.sizeGb ?? null,
    ramType: sel.ram?.ddr ?? null,
    storage: sel.storage?.kind ?? null,
    psuW: sel.psu?.watts ?? null,
  };
}

/**
 * Система из описания «что у меня сейчас».
 * current: { cpu: id, gpu: modelId | 'igpu', ramGb, ramType, storage, psuW, chipset, board: id модели платы }
 */
export function systemFromCurrent(cat, current) {
  const cpu = cat.cpu(current.cpu);
  const gpu = current.gpu && current.gpu !== "igpu" ? cat.gpuModel(current.gpu) : null;
  const boardModel = cat.boardModel?.(current.board) || null;
  const chipset = cat.chipset(current.chipset) || cat.chipset(boardModel?.chipset);
  return {
    cpu,
    gpu,
    board: boardModel ? { ...boardModel, pcie: chipset?.pcieGpu ?? 4 } : null,
    boardModel,
    chipset,
    ramGb: Number(current.ramGb) || null,
    ramType: current.ramType || cpu?.memTypes?.[0] || null,
    storage: current.storage || null,
    psuW: Number(current.psuW) || null,
  };
}

/**
 * Сила видеокарты для сцены. Есть индекс под разрешение сцены (1080p, 1440p) — берём его;
 * для 4K и для карт без замеров — общий индекс (для карт с замерами это 1440p).
 */
export function effectiveGpuPerf(system, resolution = null) {
  if (system.gpu) return (resolution && system.gpu.perfByRes?.[resolution]) || system.gpu.perf || 0;
  if (system.cpu?.igpu) return igpuPerf(system.cpu.igpuName);
  return 0;
}

// Малый кеш (16 МБ L3 у Zen 3: 5500, 5600G, 5700G). В game_adj у них заложено среднее 0,9,
// а по тесту 4 штраф зависит от игры: CS2 0,74, Cyberpunk 0,90. Меняем среднее на поправку игры.
const SMALL_CACHE_AVG = 0.9;
function cacheAdj(cpu, game) {
  if (cpu?.cacheClass !== "small16" || game.smallCacheAdj == null) return 1;
  return game.smallCacheAdj / SMALL_CACHE_AVG;
}

/**
 * Сила процессора для сцены. Есть измеренный индекс класса игры (обзоры, миграция 015) — берём его,
 * для Intel 12–14 на DDR4 — замер на DDR4, если он есть. Нет замеров — однопоток × сдвиг семейства
 * для этого класса (или общий индекс), с поправкой за малый кеш.
 */
export function effectiveCpuPerf(system, game) {
  const cpu = system.cpu;
  if (!cpu) return 50;
  const cls = game?.cpuClass || "B";
  const measured = (system.ramType === "DDR4" && cpu.gameByClassDdr4?.[cls]) || cpu.gameByClass?.[cls];
  if (measured) return measured;
  return (cpu.gameByClassFamily?.[cls] ?? cpu.gameIndex ?? 50) * cacheAdj(cpu, game);
}

function gameFps(system, game, link) {
  const G = effectiveGpuPerf(system, game.resolution);
  const C = effectiveCpuPerf(system, game);
  const gpuFps = (game.gpuRef * G) / 100;
  const cpuFps = (game.cpuRef * C) / 100;
  const raw = smoothMin(gpuFps, cpuFps);
  let value = raw;
  const flags = [];
  const vram = system.gpu ? system.gpu.vram : 2;
  if (vram < game.vramNeed) {
    const deficit = (game.vramNeed - vram) / game.vramNeed;
    value *= (1 - Math.min(0.35, deficit * 0.6)) * (link?.narrow ? 0.88 : 1);
    flags.push("vram");
  }
  if (system.ramGb && system.ramGb < 16) {
    value *= 0.8;
    flags.push("ram");
  }
  if (system.gpu?.vendor === "intel" && system.cpu && !system.cpu.rebar) {
    value *= 0.7;
    flags.push("rebar");
  }
  if (system.storage === "hdd" && game.goal !== "esports") flags.push("hdd");
  const limitedBy = gpuFps < cpuFps * 0.9 ? "gpu" : cpuFps < gpuFps * 0.9 ? "cpu" : "both";
  return { id: game.id, name: game.name, resolution: game.resolution, preset: game.preset, fps: value, raw, gpuFps, cpuFps, limitedBy, flags };
}

function bar(key, label, ratio, caption) {
  const r = Number.isFinite(ratio) ? ratio : 0;
  return { key, label, ratio: r, status: r >= 1 ? "ok" : r >= 0.75 ? "warn" : "bad", caption };
}

function storageRatio(kind, need) {
  if (!kind) return null;
  const s = STORAGE_SCORE[kind] ?? 0.5;
  return need === "nvme" ? (kind === "nvme" ? 1 : s * 0.85) : Math.min(s, 1.1);
}

const BOTTLENECK_TEXT = {
  gpu: (b) => `Видеокарта не успевает: ${b.caption}. Процессор готов к большему.`,
  cpu: (b) => `Процессор сдерживает систему: ${b.caption}.`,
  ram: () => "Не хватает оперативной памяти: игра будет подгружать данные с диска и подтормаживать.",
  vram: () => "Мало видеопамяти: в новых играх на высоких текстурах начнутся фризы.",
  storage: (b) => b.caption === STORAGE_LABEL.hdd
    ? "Система стоит на жёстком диске: всё грузится долго, в открытых мирах бывают подлагивания."
    : "Для этой задачи лучше NVMe: с SATA SSD проекты и игры грузятся дольше. На кадры это почти не влияет.",
  psu: () => "Блок питания на пределе для такой системы.",
};

/**
 * Оценка системы под цель.
 * Возвращает кадры по играм, полоски по компонентам (1.0 = ровно столько, сколько нужно), узкое место.
 */
export function estimate(cat, system, goalId) {
  const goal = getGoal(goalId);
  const needs = goal.needs || {};
  const link = system.cpu && system.gpu ? gpuLink({ cpu: system.cpu, board: system.board, chipset: system.chipset, gpu: system.gpu }) : null;
  const G = effectiveGpuPerf(system);
  const vram = system.gpu ? system.gpu.vram : 0;

  const games = goal.kind === "games"
    ? (goal.games || []).map((id) => cat.game(id)).filter(Boolean).map((g) => gameFps(system, g, link))
    : [];
  // Справочные сцены (CS2 в 2K и 4K): считаются фоном, в вердикт и узкое место не входят.
  const extras = goal.kind === "games" && system.cpu && (system.gpu || system.cpu.igpu)
    ? (goal.extraGames || []).map((id) => cat.game(id)).filter(Boolean).map((g) => gameFps(system, g, link))
    : [];

  const bars = [];
  let score;
  if (goal.kind === "games") {
    const target = goal.targetFps;
    const cpuCap = geomean(games.map((g) => g.cpuFps));
    const gpuCap = geomean(games.map((g) => g.gpuFps));
    bars.push(bar("cpu", "Процессор", cpuCap / target, `сам по себе — до ${fmtFps(cpuCap)} кадров`));
    bars.push(bar("gpu", "Видеокарта", gpuCap / target, system.gpu ? `сама по себе — до ${fmtFps(gpuCap)} кадров` : `встройка: ${fmtFps(gpuCap)} кадров`));
    score = geomean(games.map((g) => g.fps));
  } else if (goal.kind === "work") {
    const mt = system.cpu?.mt ?? 0;
    bars.push(bar("cpu", "Процессор", mt / needs.mt, `${system.cpu?.cores ?? "?"} ядер, ${Math.round((mt / needs.mt) * 100)}% от нужного`));
    bars.push(bar("gpu", "Видеокарта", G / needs.gpu, system.gpu ? "ускоряет рендер и эффекты" : "без видеокарты рендер медленный"));
    score = 100 * Math.pow(mt / needs.mt, 0.65) * Math.pow(Math.max(G, 5) / needs.gpu, 0.15) * Math.pow(Math.min((system.ramGb || 8) / needs.ramGb, 1.25), 0.2);
  } else if (goal.kind === "ai") {
    bars.push(bar("vram", "Видеопамять", vram / needs.vramGb, vram ? `${vram} ГБ` : "нет видеокарты"));
    bars.push(bar("gpu", "Видеокарта", G / needs.gpu, system.gpu ? "скорость генерации" : "на процессоре очень медленно"));
    const mt = system.cpu?.mt ?? 0;
    bars.push(bar("cpu", "Процессор", mt / needs.mt, "подготовка данных"));
    score = 100 * Math.pow(Math.min(Math.max(vram, 1) / needs.vramGb, 2), 0.6) * Math.pow(Math.max(G, 5) / needs.gpu, 0.3) * Math.pow(Math.min((system.ramGb || 8) / needs.ramGb, 1.25), 0.1);
  } else {
    const st = system.cpu?.st ?? 0;
    bars.push(bar("cpu", "Процессор", st / needs.st, "отзывчивость системы"));
    bars.push(bar("gpu", "Графика", system.gpu || system.cpu?.igpu ? 1.2 : 0, system.gpu ? "есть видеокарта" : system.cpu?.igpu ? "встройки хватает" : "нет видеовыхода"));
    const disk = STORAGE_SCORE[system.storage] ?? 0.5;
    score = 100 * Math.pow(Math.max(st, 100) / needs.st, 0.5) * Math.pow(Math.min((system.ramGb || 8) / needs.ramGb, 1.25), 0.2) * Math.pow(disk, 0.3);
  }

  if (system.ramGb) {
    bars.push(bar("ram", "Оперативная память", system.ramGb / (needs.ramGb || 16), `${system.ramGb} ГБ${needs.ramGb > system.ramGb ? `, нужно ${needs.ramGb}` : ""}`));
  }
  if (goal.kind === "games" || goal.kind === "work") {
    if (system.gpu) bars.push(bar("vram", "Видеопамять", vram / (needs.vramGb || 8), `${vram} ГБ`));
  }
  const stRatio = storageRatio(system.storage, needs.storage);
  if (stRatio != null) bars.push(bar("storage", "Накопитель", stRatio, STORAGE_LABEL[system.storage]));

  // Насколько загружена видеокарта: сколько кадров выходит из-за процессора против того, что она нарисовала бы сама.
  const gpuLoad = games.length && system.gpu
    ? Math.min(1, geomean(games.map((g) => Math.min(1, g.raw / Math.max(g.gpuFps, 0.01)))))
    : 1;
  // Дисбаланс: карта простаивает треть времени и больше, даже если кадров по цели хватает.
  const imbalance = games.length && system.gpu && system.cpu && gpuLoad < 0.7
    ? {
      gpuLoad,
      text: `Процессор не даёт видеокарте раскрыться: в этих играх она загружена примерно на ${Math.round(gpuLoad * 100)}%. Переплачивать за видеокарту в этой связке нет смысла.`,
    }
    : null;

  const power = estimatePower(system.cpu, system.gpu, { gpuLoad });
  if (system.psuW) {
    const need = Math.max(power.peak * 1.15, system.gpu?.psuRecommendedW ? system.gpu.psuRecommendedW * 0.9 : 0);
    bars.push(bar("psu", "Блок питания", system.psuW / need, `${system.psuW} Вт при пике ~${power.peak} Вт`));
  }

  // Узкое место — самая короткая полоска ниже нормы.
  const below = bars.filter((b) => b.ratio < 1).sort((a, b) => a.ratio - b.ratio);
  const worst = below[0] || null;
  const bottleneck = worst ? { key: worst.key, ratio: worst.ratio, text: (BOTTLENECK_TEXT[worst.key] || (() => worst.caption))(worst) } : null;

  let verdict;
  if (goal.kind === "games") {
    const r = score / goal.targetFps;
    verdict = r >= 1.5 ? "great" : r >= 1 ? "ok" : r >= 0.75 ? "edge" : "bad";
  } else {
    verdict = score >= 130 ? "great" : score >= 95 ? "ok" : score >= 70 ? "edge" : "bad";
  }

  return { goal, games, extras, score, bars, bottleneck, link, power, verdict, gpuLoad, imbalance };
}

export const VERDICT_TEXT = {
  great: "С запасом",
  ok: "Комфортно",
  edge: "На пределе",
  bad: "Не тянет",
};
