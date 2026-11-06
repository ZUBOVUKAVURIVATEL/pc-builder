// Автосборка под задачу и бюджет — без нейросети, полным перебором по правилам.
// Перебираем пары «процессор × видеокарта» (около тысячи вариантов), остальное
// подбираем самым дешёвым подходящим, считаем прогноз и берём лучший в бюджет.
// Результат обязательно проходит полную проверку совместимости.
import { getGoal } from "./goals.js";
import { estimate, systemFromBuild } from "./perf.js";
import { estimatePower, gpuConnectors, epsCheck } from "./power.js";
import { validateBuild } from "./validate.js";
import { bestBoardFor, cheapestRam } from "./upgrade.js";
import { psuAllowed, bestPsu } from "./psuTier.js";
import { fps } from "./format.js";

const byPrice = (a, b) => a.price - b.price;
const rubText = (x) => `${Math.round(x).toLocaleString("ru-RU")} ₽`;

// Правило автора (октябрь 2026, память и диски дорожают): берём сразу то, что не придётся менять завтра
// по тройной цене. Поэтому в новой сборке не меньше 32 ГБ памяти и 1 ТБ под систему.
export const MIN_RAM_GB = 32;
export const MIN_DISK_GB = 1000;
// Исключение (решение автора 24.10.2026): киберспорту и офису хватает 16 ГБ и диска на 512 ГБ —
// «миллионы людей так сидят и не жалуются».
const LIGHT_GOALS = new Set(["esports", "office"]);
const LIGHT_RAM_GB = 16;
const LIGHT_DISK_GB = 500;

/** Минимум памяти и диска для задачи. */
export function minimumsFor(goalId) {
  return LIGHT_GOALS.has(goalId) ? { ramGb: LIGHT_RAM_GB, diskGb: LIGHT_DISK_GB } : { ramGb: MIN_RAM_GB, diskGb: MIN_DISK_GB };
}

/**
 * Диск: самый дешёвый SSD от нужного объёма (NVMe, если просим) и «выгодный» — с лучшей ценой за терабайт
 * до 2 ТБ. Выгодный берём после подбора, если он помещается в бюджет.
 */
function pickStorage(storage, { nvme, minGb }) {
  const ssds = storage.filter((s) => s.price && s.media === "SSD" && s.sizeGb >= minGb);
  const pool = nvme ? ssds.filter((s) => s.interface === "NVMe") : ssds;
  const main = [...pool].sort(byPrice)[0] || null;
  if (!main) return { main: null, value: null };
  const perTb = (s) => s.price / (s.sizeGb / 1000);
  const value = pool
    .filter((s) => s.sizeGb > main.sizeGb && s.sizeGb <= 2000 && perTb(s) < perTb(main) * 0.97)
    .sort((a, b) => perTb(a) - perTb(b))[0] || null;
  return { main, value };
}

/**
 * Плата и память вместе: если процессор умеет и DDR4, и DDR5 (LGA1700), берём ту связку,
 * которая дешевле целиком. На DDR4 так можно сэкономить заметные деньги почти без потери скорости.
 */
function boardAndRam(P, cpu, { allowEntry, ramNeed }) {
  const types = cpu.memTypes.length ? cpu.memTypes : ["DDR4", "DDR5"];
  let best = null;
  for (const ddr of types) {
    const mb = bestBoardFor(P.motherboard.filter((b) => b.ddr === ddr), cpu, { allowEntry, allowItx: false });
    if (!mb) continue;
    // Нужный объём обязателен; меньше — только если в каталоге вообще нет такого комплекта под этот тип памяти.
    const ram = cheapestRam(P.ram, mb.ddr, ramNeed, mb.ramSlots)
      || (ramNeed > 16 && !P.ram.some((r) => r.price && r.ddr === mb.ddr && r.sizeGb >= ramNeed) ? cheapestRam(P.ram, mb.ddr, 16, mb.ramSlots) : null);
    if (!ram) continue;
    if (!best || mb.price + ram.price < best.mb.price + best.ram.price) best = { mb, ram };
  }
  return best;
}

function pickPsu(psus, { watts, gpu, mb }) {
  const fits = (p) => p.watts >= watts && p.formFactor === "ATX" && psuAllowed(p, gpu);
  const exact = psus.filter((p) => fits(p) && (!gpu || gpuConnectors(gpu, p).level === "ok") && epsCheck(mb, p).ok);
  if (exact.length) return bestPsu(exact);
  const adapter = psus.filter((p) => fits(p) && (!gpu || gpuConnectors(gpu, p).ok));
  return adapter.length ? bestPsu(adapter) : null;
}

function cpuAllowed(cpu, goal, platform) {
  if (!cpu.price || !Number.isFinite(cpu.gameIndex)) return false;
  if (platform !== "any" && cpu.vendor !== platform) return false;
  // Решение автора: i3 — только для офиса, в игровые сборки их не берём.
  if (goal.id !== "office" && /\bi3-/.test(cpu.name)) return false;
  if (goal.id === "office") {
    // Экспертное правило: в офисе X3D и прожорливые i7/i9 — пустая трата.
    if (cpu.x3d || cpu.tdpMax >= 200) return false;
  }
  return true;
}

function pickCooler(coolers, cpu, pc) {
  const need = cpu.tdpMax * (cpu.x3d ? 0.8 : 0.9);
  return coolers
    .filter((c) => c.price && c.sockets.includes(cpu.socket) && (c.tdp || 0) >= need)
    .filter((c) => {
      if (!pc) return true;
      if (c.kind === "air") return !pc.maxCoolerHeightMm || !c.heightMm || c.heightMm + 5 <= pc.maxCoolerHeightMm;
      return Array.isArray(pc.radiators) ? pc.radiators.includes(c.radiatorMm) : true;
    })
    .sort(byPrice)[0] || null;
}

function caseFits(pc, mb, gpu, psu) {
  if (!pc.price) return false;
  if (!pc.supportedFF.includes(mb.formFactor)) return false;
  if (gpu && gpu.lengthMm && pc.maxGpuLengthMm && gpu.lengthMm + 15 > pc.maxGpuLengthMm) return false;
  if (psu && pc.psuFF.length && !pc.psuFF.includes(psu.formFactor)) return false;
  if (psu && psu.lengthMm && pc.maxPsuLengthMm && psu.lengthMm > pc.maxPsuLengthMm) return false;
  return true;
}

/**
 * Корпус и кулер вместе: самый дешёвый корпус бывает низким, и тогда влезает только дорогой кулер
 * (или никакой). Берём пару, которая дешевле целиком. cases отсортированы по цене.
 */
export function caseAndCooler(cases, coolers, { cpu, mb, gpu, psu }, memo = new Map()) {
  let best = null;
  for (const pc of cases) {
    if (best && pc.price >= best.price) break; // дальше корпуса дороже всей найденной пары
    if (!caseFits(pc, mb, gpu, psu)) continue;
    const key = `${cpu.id}|${pc.id}`;
    if (!memo.has(key)) memo.set(key, pickCooler(coolers, cpu, pc));
    const cooler = memo.get(key);
    if (!cooler) continue;
    if (!best || pc.price + cooler.price < best.price) best = { pc, cooler, price: pc.price + cooler.price };
  }
  return best;
}

const MEETS = new Set(["ok", "great"]);

/** Почему такая плата. Заметка «B760 — минимум для K-серии» нужна только процессорам с K. */
function boardReason(mb, cpu) {
  const note = mb.chipset?.note || "";
  if (/K-серии/.test(note) && !/\d{4,5}K/i.test(cpu.name)) return `Плата ${mb.chipsetName}: для ${cpu.name} питания хватает с запасом.`;
  return `Плата ${mb.chipsetName}: ${note || "подходит по сокету и питанию"}.`;
}
const roundUp = (x, step = 5000) => Math.ceil(x / step) * step;

/** Минимальные бюджеты под задачу: { min, forGoal, suggest } — для бюджета по умолчанию. */
export function budgetFloor(cat, { goal = "aaa1080", platform = "any" } = {}) {
  const r = autoBuild(cat, { goal, budget: 1, platform, compare: false });
  return { min: r.floor?.min ?? null, forGoal: r.floor?.forGoal ?? null, suggest: r.suggest ?? null };
}

/**
 * opts: { goal, budget, platform: 'any'|'amd'|'intel' }
 * Возвращает { pick, total, estimate, check, reasons } или { error }.
 */
export function autoBuild(cat, { goal: goalId = "aaa1080", budget = 0, platform = "any", compare = true } = {}) {
  const goal = getGoal(goalId);
  const P = cat.parts;
  const limit = budget > 0 ? budget : Infinity;
  const mins = minimumsFor(goal.id);
  const ramNeed = Math.max(mins.ramGb, goal.needs?.ramGb ?? 0, LIGHT_GOALS.has(goal.id) ? 0 : goal.needs?.ramRecGb ?? 0);

  const cpus = P.cpu.filter((c) => cpuAllowed(c, goal, platform));
  const gpus = P.gpu.filter((g) => g.price);
  const psus = P.psu.filter((p) => p.price).sort(byPrice);
  const cases = P.case.filter((c) => c.price).sort(byPrice);
  const tried = { combos: 0, inBudget: 0 };
  const coolerMemo = new Map();

  // Сначала по правилам автора: нормальная плата (не A620, B840, H610, H810) и NVMe.
  // Если в бюджет так ничего не помещается — второй заход: экономная плата и SATA SSD.
  const passes = [{ allowEntry: false, nvme: true }, { allowEntry: true, nvme: false }];
  let best = null;
  let disks = null;
  for (const pass of passes) {
    disks = pickStorage(P.storage, { ...pass, minGb: mins.diskGb });
    if (!disks.main) continue;
    best = search(pass, disks.main);
    if (best) break;
  }
  if (!disks?.main) return { error: `В каталоге нет SSD от ${mins.diskGb >= 1000 ? `${mins.diskGb / 1000} ТБ` : `${mins.diskGb} ГБ`}.` };

  function search({ allowEntry }, storage, { floor = null } = {}) {
    let found = null;
    const cap = floor ? Infinity : limit;
    for (const cpu of cpus) {
      const pair = boardAndRam(P, cpu, { allowEntry, ramNeed });
      if (!pair) continue;
      const { mb, ram } = pair;

      const gpuChoices = goal.igpuOk && cpu.igpu ? [null, ...gpus] : gpus;
      for (const gpu of gpuChoices) {
        tried.combos += 1;
        const base = cpu.price + mb.price + ram.price + storage.price + (gpu?.price || 0);
        if (base >= cap) continue;
        // Для «сколько нужно минимум» дороже уже найденной подходящей сборки смотреть незачем.
        if (floor && floor.forGoal && base >= floor.forGoal) continue;

        const power = estimatePower(cpu, gpu);
        const psu = pickPsu(psus, { watts: power.recommended, gpu, mb });
        if (!psu) continue;
        const shell = caseAndCooler(cases, P.cooler, { cpu, mb, gpu, psu }, coolerMemo);
        if (!shell) continue;
        const { pc, cooler } = shell;

        const total = base + psu.price + shell.price;
        if (total > cap) continue;

        const sel = { case: pc, motherboard: mb, cpu, cooler, ram, gpu, storage, psu };
        const est = estimate(cat, systemFromBuild(sel), goal.id);
        if (floor) {
          floor.min = Math.min(floor.min ?? Infinity, total);
          if (MEETS.has(est.verdict)) floor.forGoal = Math.min(floor.forGoal ?? Infinity, total);
          continue;
        }
        tried.inBudget += 1;
        // Лучший прогноз; при равенстве (в пределах 2%) — дешевле.
        if (!found || est.score > found.est.score * 1.02 || (est.score >= found.est.score * 0.98 && total < found.total)) {
          found = { sel, total, est };
        }
      }
    }
    return found;
  }

  // Сколько нужно минимум: на любую совместимую сборку и на ту, что тянет цель задачи.
  function floorOf() {
    const floor = { min: null, forGoal: null };
    for (const pass of passes) {
      const d = pickStorage(P.storage, { ...pass, minGb: mins.diskGb });
      if (d.main) search(pass, d.main, { floor });
    }
    return floor;
  }

  if (!best) {
    if (!Number.isFinite(limit)) return { error: "Не удалось подобрать сборку.", tried };
    const floor = floorOf();
    const parts = [];
    if (floor.min) parts.push(`Самая дешёвая совместимая сборка под «${goal.title}» — ${rubText(floor.min)}`);
    if (floor.forGoal && floor.forGoal !== floor.min) parts.push(`а та, что тянет цель задачи, — ${rubText(floor.forGoal)}`);
    return {
      error: `В этот бюджет совместимая сборка не помещается.${parts.length ? ` ${parts.join(", ")}.` : ""}`,
      tried,
      floor,
      suggest: floor.min ? roundUp(floor.forGoal || floor.min) : null,
    };
  }

  // Диск на 2 ТБ, если терабайт в нём дешевле, а разница помещается в бюджет.
  let diskUpgrade = false;
  if (disks.value && best.sel.storage.id === disks.main.id && best.total - disks.main.price + disks.value.price <= limit) {
    best.total += disks.value.price - disks.main.price;
    best.sel = { ...best.sel, storage: disks.value };
    diskUpgrade = true;
  }

  const pick = Object.fromEntries(Object.entries(best.sel).map(([t, it]) => [t, it?.id || ""]));
  const check = validateBuild(cat, pick, { goal: goal.id, budget, allowNoGpu: !best.sel.gpu });
  const { sel } = best;
  const reasons = [];
  reasons.push(sel.gpu
    ? `Видеокарта ${sel.gpu.modelName}: самая сильная, что помещается в бюджет вместе с остальным.`
    : `Без видеокарты: для этой задачи хватает встроенной графики ${sel.cpu.igpuName || ""}.`.trim());
  // С Arc B и бюджетным процессором «не тормозит» спорило бы с советом ARC_CPU_OVERHEAD в «Что проверить»:
  // модель этого не учитывает, поэтому так и говорим (прогон сценария показа 06.11, сборка за 135 000).
  const arcCaveat = check.issues.some((i) => i.code === "ARC_CPU_OVERHEAD");
  reasons.push(`Процессор ${sel.cpu.name}: ${best.est.bottleneck?.key === "cpu"
    ? "самый быстрый из подходящих по цене"
    : arcCaveat
      ? "по прогнозу не тормозит видеокарту, но Arc с бюджетным процессором раскрывается не полностью"
      : "не тормозит видеокарту в этих задачах"}.`);
  reasons.push(boardReason(sel.motherboard, sel.cpu));
  const sizeText = (gb) => (gb >= 1000 ? `${Math.round(gb / 1000)} ТБ` : `${gb} ГБ`);
  const diskText = sizeText(sel.storage.sizeGb);
  const light = LIGHT_GOALS.has(goal.id);
  const ramWhy = sel.ram.sizeGb > ramNeed
    ? `комплект на ${ramNeed} ГБ под эту плату сейчас не дешевле`
    : light ? "для этой задачи хватает, переплачивать за запас незачем" : "память дорожает, лучше взять сразу, чем докупать потом";
  if (diskUpgrade) {
    reasons.push(`Память ${sel.ram.sizeGb} ГБ: ${ramWhy}.`);
    reasons.push(`Диск ${diskText}: гигабайт в нём дешевле, чем в диске на ${sizeText(disks.main.sizeGb)}, а разница влезает в бюджет.`);
  } else if (sel.ram.sizeGb > ramNeed) {
    reasons.push(`Память ${sel.ram.sizeGb} ГБ: ${ramWhy}.`);
    reasons.push(`Диск ${diskText}: ${light ? "для этой задачи хватает" : "диски дорожают, лучше взять сразу, чем докупать потом"}.`);
  } else {
    reasons.push(light
      ? `Память ${sel.ram.sizeGb} ГБ и диск ${diskText}: для этой задачи хватает, переплачивать за запас незачем.`
      : `Память ${sel.ram.sizeGb} ГБ и диск ${diskText}: память и диски дорожают, лучше взять сразу, чем докупать потом.`);
  }
  reasons.push(`Блок ${sel.psu.watts} Вт${sel.psu.tier ? `, тир ${sel.psu.tier.replace(/\*+$/, "")}` : ""}: пик сборки ~${best.est.power.peak} Вт, запас есть.`);
  if (Number.isFinite(limit)) reasons.push(`Осталось ${Math.max(0, limit - best.total).toLocaleString("ru-RU")} ₽ от бюджета.`);

  // Выбрана платформа, а другая за те же деньги даёт заметно больше кадров — говорим (отзыв тестера 28.10:
  // Intel за 180 тысяч — ≈69 кадров, AMD — ≈91: под LGA1700 в каталоге только платы DDR5, а она дороже).
  if (compare && platform !== "any" && Number.isFinite(limit) && goal.kind === "games" && best.est.games?.length) {
    const otherId = platform === "intel" ? "amd" : "intel";
    const other = autoBuild(cat, { goal: goal.id, budget, platform: otherId, compare: false });
    if (!other.error && other.estimate?.score > best.est.score * 1.1) {
      const name = { amd: "AMD", intel: "Intel" };
      const oRam = P.ram.find((r) => r.id === other.pick.ram);
      const cpu = sel.cpu;
      const ddr = sel.ram.ddr;
      const otherDdr = oRam?.ddr;
      let why = "";
      if (oRam && otherDdr !== ddr && sel.ram.price - oRam.price >= 3000) {
        const onlyThis = otherDdr && cpu.memTypes.includes(otherDdr) && !P.motherboard.some((b) => b.socket === cpu.socket && b.ddr === otherDdr);
        why = `${onlyThis ? `: под ${name[platform]} в каталоге сейчас только платы ${ddr}, а` : ":"} память ${ddr} дороже на ${rubText(sel.ram.price - oRam.price)}`;
      }
      // Кадры — тем же округлением, что на экране («≈70 кадров в среднем» рядом), иначе рядом стояли бы ≈70 и ≈72.
      reasons.push(`С ${name[otherId]} за те же деньги — ${fps(other.estimate.score)} к/с вместо ${fps(best.est.score)}${why}.`);
    }
  }

  // Не дотягивает до цели — честно говорим, сколько нужно, чтобы дотянуть.
  let floor = null;
  if (!MEETS.has(best.est.verdict) && Number.isFinite(limit)) {
    floor = floorOf();
    if (floor.forGoal && floor.forGoal > limit) {
      reasons.push(`До цели задачи эта сборка не дотягивает: та, что тянет её, начинается от ${rubText(floor.forGoal)}.`);
    }
  }

  return { pick, total: best.total, estimate: best.est, check, reasons, tried, floor, suggest: floor?.forGoal && floor.forGoal > limit ? roundUp(floor.forGoal) : null };
}
