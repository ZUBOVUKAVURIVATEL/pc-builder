// Апгрейд-советник: «вот что у меня есть — что поменять, чтобы стало лучше за эти деньги».
import { getGoal } from "./goals.js";
import { estimate, systemFromCurrent } from "./perf.js";
import { estimatePower, gpuConnectors } from "./power.js";
import { gpuLink, platformCeiling, vramSince, SOCKET_NOTES } from "./platform.js";
import { psuAllowed, bestPsu } from "./psuTier.js";
import { autoBuild, budgetFloor } from "./autobuild.js";
import { fps } from "./format.js";

// Самая дешёвая новая сборка, которая тянет задачу: { price, score }. Апгрейд дороже неё и не быстрее неё
// не бывает «лучшим за деньги». Считается перебором, поэтому запоминаем на каталог и задачу.
const floorMemo = new WeakMap();
function newBuildFor(cat, goalId) {
  if (!floorMemo.has(cat)) floorMemo.set(cat, new Map());
  const m = floorMemo.get(cat);
  if (!m.has(goalId)) {
    let v = null;
    try {
      const price = budgetFloor(cat, { goal: goalId }).forGoal;
      const b = price ? autoBuild(cat, { goal: goalId, budget: price, compare: false }) : null;
      if (b && !b.error) v = { price: b.total, score: b.estimate.score, verdict: b.estimate.verdict };
    } catch { v = null; }
    m.set(goalId, v);
  }
  return m.get(goalId);
}

// Старый кулер встанет на новый сокет?
const COOLER_COMPAT = new Set(["AM4>AM5", "AM5>AM4", "LGA1700>LGA1851", "LGA1851>LGA1700"]);
const coolerFits = (from, to) => from === to || COOLER_COMPAT.has(`${from}>${to}`);
const OLD_AM4_CHIPSETS = new Set(["A320", "B350", "X370", "B450", "X470"]);

// Процессор с меньшим числом ядер, чем стоит сейчас, не советуем, даже если однопоток у него выше:
// i3 вместо i5-12400F или Ryzen 5 5600 вместо 5800X3D — это шаг назад.
// У FX (AM3+) «8 ядер» — это 4 модуля с общими блоками: в играх он ведёт себя как четырёхъядерный.
// У гибридных Intel считаем только P-ядра: E-ядра в играх почти не работают, и с ними у 13600K выходило 14 «ядер» —
// правило отсеивало все 8-ядерные X3D и оставляло 9950X3D (отзыв тестера 28.10).
const coresOf = (c) => (c.socket === "AM3+" ? Math.ceil((c.cores ?? 0) / 2) : c.pCores ?? c.cores ?? 0);
const fewerCores = (next, cur) => coresOf(next) < coresOf(cur);
// Задачи, которым хватает 16 ГБ (решение автора 24.10, как в autobuild.js).
const LIGHT_GOALS = new Set(["esports", "office"]);

function connectorText(gpu) {
  const c = gpu.powerConnector || "none";
  if (c === "none") return "без доп. питания";
  if (/12v|16/i.test(c)) return "12V-2x6 (или переходник из 8-pin)";
  return `${gpu.powerConnectorCount || 1}×${c}`;
}

/** Блок питания для апгрейда: подходящий по мощности и кабелям, без тиров E/F, к мощной карте — от тира B. */
export function cheapestPsu(psus, watts, gpu) {
  return bestPsu(psus.filter((p) => p.price && p.watts >= watts && p.formFactor === "ATX" && (!gpu || gpuConnectors(gpu, p).ok) && psuAllowed(p, gpu)));
}

/**
 * Самый дешёвый комплект нужного объёма. Одну планку не берём: одноканальный режим режет кадры.
 * Две планки лучше четырёх, если дороже не больше чем на 5 %: свободные слоты оставляют место для расширения,
 * а четыре планки тяжелее для контроллера памяти (правило автора; отзыв 28.10 — 4×8 ради 700 ₽).
 */
export function cheapestRam(rams, ddr, sizeGb, slots = 4) {
  const fit = rams
    .filter((r) => r.price && r.ddr === ddr && r.sizeGb >= sizeGb && r.modules <= slots && r.modules >= 2)
    .sort((a, b) => a.price - b.price || a.modules - b.modules);
  if (!fit.length) return null;
  const pair = fit.find((r) => r.modules === 2);
  return pair && pair.price <= fit[0].price * 1.05 ? pair : fit[0];
}

export function cheapestCooler(coolers, cpu) {
  return coolers
    .filter((c) => c.price && c.kind === "air" && c.sockets.includes(cpu.socket) && (c.tdp || 0) >= cpu.tdpMax * 0.85)
    .sort((a, b) => a.price - b.price)[0] || null;
}

/** Плата под процессор по правилам автора: AM5 — B-чипсет, прожорливый Intel — Z. */
export function bestBoardFor(boards, cpu, { preferDdr = null, allowEntry = false, allowItx = false } = {}) {
  const hungryIntel = cpu.vendor === "intel" && cpu.tdpMax >= 180;
  const pool = boards.filter((b) => {
    if (!b.price || b.socket !== cpu.socket) return false;
    if (cpu.memTypes.length && !cpu.memTypes.includes(b.ddr)) return false;
    const tier = b.chipset?.tier;
    if (hungryIntel && tier !== "high") return false;
    // Экономные платы — для процессоров до 105 Вт (так и написано в заметке к A620); после миграции 008
    // у 9600X и 9700X TDP 105 Вт, и порог «65 Вт» молча убрал бы их с A620.
    if (tier === "entry" && (cpu.tdp > 105 || cpu.tdpMax >= 150)) return false;
    if (!allowItx && b.formFactor === "ITX") return false;
    return true;
  });
  // Экономные чипсеты (A620, B840, H610, H810) — только если разрешено бюджетом.
  const mid = pool.filter((b) => b.chipset?.tier !== "entry");
  const ok = allowEntry || !mid.length ? pool : mid;
  const rank = (b) => {
    let r = b.price;
    if (cpu.socket === "AM5" && b.chipset?.tier === "mid") r -= 1500; // B650/B850 — оптимум
    if (preferDdr && b.ddr === preferDdr) r -= 4000; // можно оставить свою память
    return r;
  };
  return ok.sort((a, b) => rank(a) - rank(b))[0] || null;
}

/**
 * current: { cpu, gpu ('igpu' | id модели), ramGb, ramType, storage, psuW, chipset }
 * opts:    { goal, budget }
 */
export function adviseUpgrade(cat, current, { goal: goalId = "aaa1080", budget = 0 } = {}) {
  // Свой блок подходит по ваттам — но старый или безымянный блок под новую карту лучше сменить. Даём пример из каталога.
  const psuAgeTip = (notes, watts, gpu) => {
    const fresh = cheapestPsu(cat.parts.psu, watts, gpu);
    const cables = gpu.powerConnector !== "none" ? `Карте нужно ${connectorText(gpu)} от блока. ` : "";
    notes.push({ level: "tip", text: `${cables}Если блоку больше 5–7 лет или он без известного имени, меняй его вместе с картой${fresh ? `: например, ${fresh.name} за ${fresh.price.toLocaleString("ru-RU")} ₽` : ""}.` });
  };
  // Советы к карте на конкретной платформе: шина, видеопамять, корпус, длина, б/у.
  const cardNotes = (g, cpu, { chipset = null, board = null } = {}) => {
    const out = [];
    const link = gpuLink({ cpu, board, chipset, gpu: g });
    if (link.veryNarrow) {
      out.push({ level: "warn", text: `Карта будет работать по ${link.label}: это очень узкая шина, в тяжёлых играх будут просадки.` });
    } else if (link.narrow && g.vram <= 8) {
      out.push({ level: "warn", text: `На этой плате карта пойдёт по ${link.label}. Пока хватает 8 ГБ — всё хорошо, а когда видеопамять кончится, просадки будут сильнее, чем в обзорах.` });
    }
    if (g.vram <= 8 && goal.kind === "games" && goal.id !== "esports") {
      const since = vramSince(cat, g.vram, g.vendor);
      if (since && since.year <= 2018) out.push({ level: "tip", text: `${g.vram} ГБ видеопамяти — столько же было у ${since.name} в ${since.year} году. Чип быстрее, а объём не вырос.` });
    }
    // Старые корпуса часто с блоком сверху: он дышит горячим воздухом от процессора и карты.
    if ((sys.cpu.year ?? 2020) <= 2016) out.push({ level: "tip", text: "Если в корпусе блок питания стоит сверху, он дышит горячим воздухом от процессора и карты. С новой картой лучше сменить и корпус — на такой, где блок внизу." });
    if (g.lengthMm && g.lengthMm >= 300) out.push({ level: "tip", text: `Карта длинная, ${g.lengthMm} мм: проверь, влезет ли в корпус.` });
    // Для карт прошлых поколений советуем вторичку.
    if (g.year && g.year <= 2023) {
      out.push({ level: "tip", text: "Модель прошлого поколения: на вторичном рынке её часто можно найти заметно дешевле. Проверяй под нагрузкой (FurMark/Superposition)." });
    }
    return out;
  };
  const goal = getGoal(goalId);
  const sys = systemFromCurrent(cat, current);
  if (!sys.cpu) return { error: "Нужен процессор: без него не посчитать." };

  const now = estimate(cat, sys, goal.id);
  const limit = budget > 0 ? budget : Infinity;
  const P = cat.parts;
  const options = [];
  const ramNeed = goal.needs?.ramGb ?? 16;

  const finish = (kind, title, items, changes, notes = []) => {
    const next = { ...sys, ...changes };
    const est = estimate(cat, next, goal.id);
    const price = items.reduce((s, it) => s + (it.price || 0), 0);
    const gain = now.score > 0 ? est.score / now.score - 1 : 0;
    // Новая видеокарта, которую процессор не раскроет: честно предупреждаем.
    if (kind === "gpu" && est.imbalance) {
      notes.push({ level: "warn", text: `С твоим процессором карта раскроется примерно на ${Math.round(est.imbalance.gpuLoad * 100)}%: дальше всё упрётся в процессор.` });
    }
    options.push({
      id: `${kind}:${items.map((i) => i.id).join("+")}`,
      kind,
      title,
      items,
      changes,
      est,
      price,
      gain,
      perPercent: gain > 0 ? price / (gain * 100) : Infinity,
      notes,
    });
  };

  // 1. Видеокарта (и блок питания, если старый не вытянет)
  if (goal.kind !== "office") {
    for (const g of P.gpu) {
      if (!g.price) continue;
      const better = !sys.gpu || g.perf > sys.gpu.perf * 1.08 || (goal.kind === "ai" && g.vram > sys.gpu.vram);
      if (!better) continue;
      if (g.vendor === "intel" && !sys.cpu.rebar) continue; // Arc без Resizable BAR не советуем вовсе

      const items = [g];
      const notes = [];
      const changes = { gpu: g };
      const power = estimatePower(sys.cpu, g);
      if (sys.psuW) {
        const tooWeak = sys.psuW < power.peak * 1.15 || (g.psuRecommendedW && sys.psuW < g.psuRecommendedW * 0.9);
        if (tooWeak) {
          const psu = cheapestPsu(P.psu, power.recommended, g);
          if (!psu) continue;
          items.push(psu);
          changes.psuW = psu.watts;
          notes.push({ level: "info", text: `Старый блок на ${sys.psuW} Вт не потянет пик ~${power.peak} Вт, поэтому в комплекте новый.` });
        } else {
          psuAgeTip(notes, power.recommended, g);
        }
      } else {
        notes.push({ level: "warn", text: `Нужен блок питания от ${power.recommended} Вт с кабелями ${connectorText(g)}.` });
      }
      notes.push(...cardNotes(g, sys.cpu, { chipset: sys.chipset }));
      finish("gpu", "Новая видеокарта", items, changes, notes);
    }
  }

  // 2. Процессор на том же сокете
  for (const c of P.cpu) {
    if (!c.price || c.socket !== sys.cpu.socket) continue;
    if (fewerCores(c, sys.cpu)) continue;
    const better = (c.gameIndex ?? 0) > (sys.cpu.gameIndex ?? 0) * 1.05 || (c.mt ?? 0) > (sys.cpu.mt ?? 0) * 1.15;
    if (!better) continue;
    if (!sys.gpu && !c.igpu) continue;
    if (sys.ramType && c.memTypes.length && !c.memTypes.includes(sys.ramType)) continue;
    const notes = [];
    if (sys.cpu.socket === "AM4" && /ryzen \d 5\d{3}/i.test(c.name)) {
      if (sys.chipset && OLD_AM4_CHIPSETS.has(sys.chipset.name)) {
        notes.push({ level: "warn", text: `На ${sys.chipset.name} Ryzen 5000 заработает только после обновления BIOS. Обнови его заранее, на старом процессоре.` });
      } else if (!sys.chipset && (sys.cpu.year ?? 2020) < 2020) {
        notes.push({ level: "tip", text: "Проверь, что BIOS платы поддерживает Ryzen 5000: на старых платах его нужно обновить." });
      }
    }
    if (c.tdpMax > Math.max(sys.cpu.tdpMax * 1.3, 150)) {
      notes.push({ level: "tip", text: `Новый процессор выделяет до ${c.tdpMax} Вт: проверь, справится ли твой кулер.` });
    }
    const changes = { cpu: c };
    const items = [c];
    const power = estimatePower(c, sys.gpu);
    if (sys.psuW && sys.psuW < power.peak * 1.1) {
      const psu = cheapestPsu(P.psu, power.recommended, sys.gpu);
      if (!psu) continue;
      items.push(psu);
      changes.psuW = psu.watts;
      notes.push({ level: "info", text: `Блок на ${sys.psuW} Вт будет на пределе, поэтому в комплекте новый.` });
    }
    finish("cpu", "Новый процессор", items, changes, notes);
  }

  // 3. Смена платформы: процессор + плата (+ память, кулер, блок питания)
  const platformFor = (c, allowEntry) => {
    const mb = bestBoardFor(P.motherboard, c, { preferDdr: sys.ramType, allowEntry });
    if (!mb) return null;
    const items = [c, mb];
    const changes = { cpu: c, board: mb, chipset: mb.chipset };
    const notes = [{ level: "info", text: `Переезд на ${c.socket}: процессор и плата ${mb.chipsetName}.` }];
    // Тип памяти меняется — старые планки всё равно уходят. Тогда, как в «Собрать за меня», сразу 32 ГБ двумя
    // планками: 16 ГБ через год придётся продавать по низу рынка и докупать дороже. Киберспорт и офис — 16 ГБ.
    const typeChanges = Boolean(sys.ramType) && mb.ddr !== sys.ramType;
    const keepRam = !typeChanges && (sys.ramGb || 0) >= ramNeed;
    if (!keepRam) {
      const want = typeChanges && !LIGHT_GOALS.has(goal.id) ? Math.max(32, ramNeed) : Math.max(ramNeed, Math.min(sys.ramGb || 16, 32));
      const kit = (want >= 32 ? cheapestRam(P.ram.filter((r) => r.modules === 2), mb.ddr, want, mb.ramSlots) : null)
        || cheapestRam(P.ram, mb.ddr, want, mb.ramSlots);
      if (!kit) return null;
      items.push(kit);
      changes.ramGb = kit.sizeGb;
      changes.ramType = kit.ddr;
      if (mb.ddr !== sys.ramType && sys.ramType) notes.push({ level: "info", text: `Память ${sys.ramType} к новой плате не подойдёт, нужна ${mb.ddr}.` });
    }
    // Кулер при переезде берём новый всегда: старый чаще всего боксовый или слабая башня, а свежая — тише и холоднее.
    const cooler = cheapestCooler(P.cooler, c);
    if (cooler) {
      items.push(cooler);
      notes.push({ level: "info", text: coolerFits(sys.cpu.socket, c.socket)
        ? "Кулер в комплекте новый: старый можно оставить, но свежая башня за пару тысяч тише и холоднее."
        : `Старый кулер не встанет на ${c.socket}, поэтому в комплекте новый.` });
    }
    const power = estimatePower(c, sys.gpu);
    if (sys.psuW && sys.psuW < power.peak * 1.15) {
      const psu = cheapestPsu(P.psu, power.recommended, sys.gpu);
      if (!psu) return null;
      items.push(psu);
      changes.psuW = psu.watts;
    }
    const price = items.reduce((s, it) => s + (it.price || 0), 0);
    const kit = items.find((i) => i.type === "ram");
    if (kit && kit.price > price / 3) {
      notes.push({ level: "info", text: `Память ${kit.sizeGb} ГБ ${kit.ddr} — ${kit.price.toLocaleString("ru-RU")} ₽, больше трети переезда: память сейчас дорогая.` });
    }
    return { mb, items, changes, notes, price };
  };
  for (const c of P.cpu) {
    if (!c.price || c.socket === sys.cpu.socket) continue;
    if (fewerCores(c, sys.cpu)) continue;
    const better = (c.gameIndex ?? 0) > (sys.cpu.gameIndex ?? 0) * 1.15 || (c.mt ?? 0) > (sys.cpu.mt ?? 0) * 1.3;
    if (!better) continue;
    if (!sys.gpu && !c.igpu) continue;
    if (goal.id === "office" && (c.x3d || c.tdpMax >= 200)) continue;
    // Сначала нормальная плата; экономная (A620, B840, H610, H810) — только если с нормальной не влезаем в бюджет.
    let opt = platformFor(c, false);
    if ((!opt || opt.price > limit) && Number.isFinite(limit)) {
      const cheap = platformFor(c, true);
      if (cheap && cheap.price <= limit && cheap.mb.chipset?.tier === "entry") {
        cheap.notes.push({ level: "tip", text: `Плата ${cheap.mb.chipsetName} экономная — так переезд влезает в бюджет. Работать будет, но запаса по питанию меньше, чем у B-чипсетов.` });
        opt = cheap;
      }
    }
    if (opt) finish("platform", "Новая платформа", opt.items, opt.changes, opt.notes);
  }

  // 4. Видеокарта и платформа вместе: когда денег хватает, одной картой старый процессор не спасти.
  const pareto = (list) => {
    const out = [];
    for (const o of [...list].sort((a, b) => a.price - b.price)) if (!out.length || o.gain > out[out.length - 1].gain + 0.02) out.push(o);
    return out;
  };
  // Процессор на том же сокете (2600 → 5600) или переезд — вместе с картой.
  const plats = [...pareto(options.filter((o) => o.kind === "cpu")).slice(0, 4), ...pareto(options.filter((o) => o.kind === "platform")).slice(0, 6)];
  // Карты для комбо — по скорости за деньги, а не по приросту со старым процессором: на слабом процессоре
  // приросты всех карт сплющиваются, и сильные карты в комбо никогда бы не попали.
  const cardLine = [];
  for (const g of P.gpu.filter((x) => x.price && x.sold !== false && (!sys.gpu || x.perf > sys.gpu.perf * 1.08)).sort((a, b) => a.price - b.price)) {
    if (!cardLine.length || g.perf > cardLine[cardLine.length - 1].perf * 1.05) cardLine.push(g);
  }
  for (const p of plats) {
    const cpu = p.changes.cpu;
    for (const gpu of cardLine) {
      if (gpu.vendor === "intel" && !cpu.rebar) continue; // Arc без Resizable BAR не советуем
      const items = [...p.items.filter((i) => i.type !== "psu"), gpu];
      const changes = { ...p.changes, gpu };
      delete changes.psuW;
      const notes = [...p.notes.filter((n) => !/^Блок/.test(n.text)),
        ...cardNotes(gpu, cpu, { chipset: p.changes.chipset || sys.chipset, board: p.changes.board || null }).filter((n) => n.level === "warn")];
      const power = estimatePower(cpu, gpu);
      if (!sys.psuW || sys.psuW < power.peak * 1.15 || (gpu.psuRecommendedW && sys.psuW < gpu.psuRecommendedW * 0.9)) {
        const psu = cheapestPsu(P.psu, power.recommended, gpu);
        if (!psu) continue;
        items.push(psu);
        changes.psuW = psu.watts;
        notes.push({ level: "info", text: `Блок питания в комплекте новый: пик сборки ~${power.peak} Вт.` });
      }
      const est = estimate(cat, { ...sys, ...changes }, goal.id);
      if (est.imbalance) notes.push({ level: "warn", text: `Карта раскроется примерно на ${Math.round(est.imbalance.gpuLoad * 100)}%: для этого процессора она сильновата.` });
      finish("combo", p.kind === "cpu" ? "Видеокарта и процессор" : "Видеокарта и платформа", items, changes, notes);
    }
  }

  // 5. Память, если её меньше нужного
  if (sys.ramGb && sys.ramType && sys.ramGb < ramNeed) {
    const kit = cheapestRam(P.ram, sys.ramType, ramNeed);
    if (kit) {
      finish("ram", "Больше памяти", [kit], { ramGb: kit.sizeGb }, [
        { level: "tip", text: "Лучше заменить комплект целиком: разные планки вместе часто не работают на заявленной частоте." },
      ]);
    }
  }

  // Быстрые исправления, которые не про кадры, но заметны сразу
  const quickFixes = [];
  if (sys.storage === "hdd") {
    const ssd = P.storage.filter((s) => s.price && s.media === "SSD" && s.sizeGb >= 500).sort((a, b) => a.price - b.price)[0];
    if (ssd) {
      quickFixes.push({
        kind: "storage",
        title: "Поставить SSD под систему",
        items: [ssd],
        price: ssd.price,
        text: "Windows и игры будут загружаться в несколько раз быстрее. На кадры почти не влияет, на ощущение от компьютера — сильнее всего.",
      });
    }
  }

  // Ранжирование: в бюджете и с заметным приростом; дороже — только если лучше (граница Парето)
  const within = options.filter((o) => o.price <= limit && o.gain >= 0.05).sort((a, b) => a.price - b.price || b.gain - a.gain);
  const frontier = [];
  let bestGain = -Infinity;
  for (const o of within) {
    if (o.gain > bestGain + 0.02) {
      frontier.push(o);
      bestGain = o.gain;
    }
  }

  const picks = [];
  const add = (o, label, why) => {
    if (o && !picks.some((p) => p.option.id === o.id)) picks.push({ label, why, option: o });
  };
  // ПК уже тянет задачу с запасом — честно говорим, что апгрейд не нужен; варианты экран прячет под «если всё же хочется».
  const enough = goal.kind === "games" && now.games.length > 0 ? now.score >= goal.targetFps * 1.3 : now.verdict === "great";
  // Апгрейд дороже новой сборки под задачу, а результат того же класса, что у неё (она тянет задачу впритык или чуть
  // лучше), — выгоднее собрать новый ПК. Если апгрейд даёт намного больше, чем минимальная новая сборка, сравнивать нечестно.
  const fresh = newBuildFor(cat, goal.id);
  const newBuild = fresh?.price ?? null;
  // «Не быстрее»: кадры не больше чем на 10 % выше, чем у новой сборки (в задачах без кадров — по оценке).
  const sameClass = (o) => (o.est.games.length && fresh.score ? o.est.score <= fresh.score * 1.1 : o.est.verdict === fresh.verdict);
  const pricier = (o) => Boolean(fresh) && o.price > newBuild && sameClass(o);
  const affordable = frontier.filter((o) => !pricier(o));
  const meaningful = affordable.filter((o) => o.gain >= 0.15);
  // Метку «лучшее за деньги» не даём, когда ПК и так тянет задачу (тогда это не совет, а «если хочется»),
  // и когда заметного (от +15 %) варианта нет: «лучшее» среди слабых выходило с +5 %.
  const value = (enough ? [] : meaningful.length ? meaningful : affordable).reduce((best, o) => (!best || o.gain / o.price > best.gain / best.price ? o : best), null);
  add(value, "Лучшее за свои деньги", "самый большой прирост на каждый рубль");
  add(frontier[frontier.length - 1], "Максимум в бюджет", "самый сильный апгрейд, который влезает в сумму");
  add(frontier.find((o) => o.gain >= 0.1), "Если хочется подешевле", "самый недорогой заметный апгрейд");

  // Если в бюджет ничего не влезло — что ближайшее и сколько добавить. Когда ПК и так тянет задачу с запасом,
  // не предлагаем: иначе «тратиться не нужно» и тут же «чуть дороже бюджета — RTX 5090 за 906 589 ₽»
  // (9800X3D + 5070 Ti в 2K с бюджетом 52 000, прогон сценария показа 06.11).
  let nearest = null;
  if (!frontier.length && Number.isFinite(limit) && !enough) {
    nearest = options.filter((o) => o.gain >= 0.15).sort((a, b) => a.price - b.price)[0] || null;
  }

  // Когда сейчас почти ничего нет (меньше 20 кадров) или прирост за +300 %, проценты ничего не говорят —
  // экран показывает «было ≈6 → станет ≈70 кадров». Режим один на весь экран, чтобы варианты сравнивались.
  const framesMode = goal.kind === "games" && now.games.length > 0 && (now.score < 20 || options.some((o) => o.price <= limit && o.gain > 3));
  const ceiling = platformCeiling(cat, sys.cpu);
  // Потолок сокета — это скорость процессора; сколько прибавится кадров именно у этого ПК, считаем отдельно.
  if (ceiling && !ceiling.reached && ceiling.top && now.score > 0) {
    ceiling.fpsGain = estimate(cat, { ...sys, cpu: ceiling.top }, goal.id).score / now.score - 1;
  }
  for (const o of frontier) {
    if (pricier(o) && !o.notes.some((n) => n.code === "NEW_BUILD")) {
      o.notes.unshift({ level: "warn", code: "NEW_BUILD", text: `Это дороже новой сборки под «${goal.title}» (от ${newBuild.toLocaleString("ru-RU")} ₽), ${o.est.games.length ? `а кадров она даёт почти столько же — ${fps(fresh.score)}` : "а справляется она не хуже"}. Выгоднее собрать новый ПК, а старый продать.` });
    }
  }
  return {
    goal,
    system: sys,
    now,
    enough,
    newBuild,
    newBuildScore: fresh?.score ?? null,
    newBuildVerdict: fresh?.verdict ?? null,
    options: frontier,
    allOptions: options.length,
    all: options, // все варианты до отбора — для тестов и отладки
    framesMode,
    picks,
    quickFixes,
    nearest,
    ceiling,
    socketNote: SOCKET_NOTES[sys.cpu.socket] || null,
    budget: Number.isFinite(limit) ? limit : 0,
  };
}

/**
 * Ступеньки бюджета для этого ПК и задачи: суммы, после которых прирост заметно растёт.
 * Не зашиты в код, а берутся из каталога — после обновления цен подстраиваются сами.
 * Возвращает { steps: [{ budget, gain, kind }], max } — max для ползунка.
 */
export function budgetLadder(cat, current, { goal = "aaa1080", count = 5 } = {}) {
  const r = adviseUpgrade(cat, current, { goal, budget: 0 });
  if (r.error || !r.options.length) return { steps: [], max: 150000 };
  const pick = (step) => {
    const out = [];
    for (const o of r.options) {
      if (o.gain < 0.05) continue;
      // Следующая ступенька — только если она даёт хотя бы step больше предыдущей.
      if (out.length && 1 + o.gain < (1 + out[out.length - 1].gain) * step) continue;
      const s = { budget: Math.ceil(o.price / 1000) * 1000, gain: o.gain, kind: o.kind, fps: o.est.score };
      // Две ступеньки на одну круглую сумму — одна кнопка, сильнейшая: за эти деньги «Максимум в бюджет» — она.
      // У FX-8350 в киберспорте было «36 000 ₽ → ≈45» и «36 000 ₽ → ≈120» (платформа за 35 747 и карта за 35 999).
      if (out.length && out[out.length - 1].budget === s.budget) out[out.length - 1] = s;
      else out.push(s);
    }
    return out;
  };
  let step = 1.1;
  let steps = pick(step);
  while (steps.length > count) {
    step *= 1.05;
    steps = pick(step);
  }
  const top = r.options[r.options.length - 1].price;
  const framesMode = r.goal.kind === "games" && r.now.games.length > 0 && (r.now.score < 20 || steps.some((x) => x.gain > 3));
  return { steps, max: Math.max(150000, Math.ceil(top / 10000) * 10000), framesMode };
}

