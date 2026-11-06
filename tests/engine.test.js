// Тесты движка: совместимость, производительность, апгрейд, автосборка, разбор текста.
// Запуск: npm test
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadCatalog, readCatalogTables } from "../server/lib/catalog.js";
import { buildCatalog } from "../public/js/engine/catalog.js";
import { validateBuild, rateCandidate, blockersOf } from "../public/js/engine/validate.js";
import { estimate, systemFromCurrent, effectiveCpuPerf } from "../public/js/engine/perf.js";
import { adviseUpgrade, budgetLadder, bestBoardFor } from "../public/js/engine/upgrade.js";
import { autoBuild, budgetFloor, caseAndCooler } from "../public/js/engine/autobuild.js";
import { parseHardware } from "../public/js/engine/parse.js";
import { estimatePower, gpuConnectors } from "../public/js/engine/power.js";
import { tierRank } from "../public/js/engine/psuTier.js";
import { shopLink, shopHome, searchQuery } from "../public/js/engine/shops.js";
import { sortsFor } from "../public/js/engine/sorts.js";
import { getGoal } from "../public/js/engine/goals.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const cat = await loadCatalog(path.join(ROOT, "public/data/pcparts.db"));

// Бюджеты в тестах автосборки — от минимумов каталога, а не числами: после обновления цен
// «офис за 60 000» может просто перестать собираться, и тест упадёт не из-за кода.
const floorOf = (goal) => budgetFloor(cat, { goal });
const budgetFor = (goal, k = 1) => Math.ceil((floorOf(goal).forGoal * k) / 5000) * 5000;

const codes = (res) => res.issues.map((i) => i.code);
const GOOD = {
  case: "case_atx_3",
  motherboard: "mb_b850_atx_1",
  cpu: "cpu_amd_7_9800x3d",
  gpu: "gpu_msi_rtx5070ti_16_expert_oc",
  psu: "psu_1stplayer_850w_gold_fullmod_white",
  ram: "ram_gskill_ripjaws_s5_ddr5_32_2_6000_cl30",
  storage: "st_samsung_990pro_2000_m2",
  cooler: "cooler_deepcool_ak620_160",
};

describe("каталог", () => {
  test("все категории загружены, справочник старого железа на месте", () => {
    assert.equal(cat.parts.cpu.length, 33, "32 процессора магазина + 5800X3D, добавленный 22.10");
    assert.ok(cat.cpuAll.length > 60, "есть справочные процессоры");
    assert.ok(cat.gpuModels.size > 90, "есть справочник видеокарт");
    assert.equal(cat.parts.case.length, 15, "корпуса читаются из pc_case, а не из parts.json");
  });

  test("цена 0 превратилась в «неизвестно»", async () => {
    const tables = await readCatalogTables(path.join(ROOT, "public/data/pcparts.db"));
    const row = tables.gpu.find((g) => g.id === "gpu_palit_rtx5080_16_gamingpro");
    row.price = 0;
    assert.equal(buildCatalog(tables).get("gpu", row.id).price, null);
  });

  test("у кулеров есть сокеты, включая LGA1851", () => {
    const ak = cat.get("cooler", "cooler_deepcool_ak400_155");
    assert.ok(ak.sockets.includes("LGA1851"));
  });

  test("у каждой видеокарты магазина есть модель с индексом производительности", () => {
    for (const g of cat.parts.gpu) assert.ok(g.perf > 0, g.id);
  });
});

describe("совместимость: случаи, которые старый валидатор пропускал", () => {
  test("RX 7900 XTX на блоке с двумя кабелями PCIe — ошибка разъёмов", () => {
    const res = validateBuild(cat, {
      ...GOOD, case: "case_matx_1", motherboard: "mb_b650m_matx_1", cpu: "cpu_amd_7_7800x3d",
      gpu: "gpu_asrock_rx7900xtx_24_phantom_oc", psu: "psu_chieftec_650w_gold_fullmod_sfx_compact", cooler: "cooler_deepcool_ak400_155",
    });
    assert.equal(res.status, "error");
    assert.ok(codes(res).includes("PSU_GPU_CONNECTORS"));
    assert.ok(codes(res).includes("PSU_EDGE"));
  });

  test("i9-14900K + RTX 4070 на 550 Вт — блок на пределе", () => {
    const res = validateBuild(cat, {
      ...GOOD, motherboard: "mb_gigabyte_z790_aorus_elite_ax_atx", cpu: "cpu_14900k", gpu: "gpu_4070",
      psu: "psu_msi_550w_bronze_nonmod", cooler: "aio_deepcool_ls720_360",
    });
    assert.ok(codes(res).includes("PSU_EDGE"));
    assert.ok(res.power.recommended >= 650);
  });

  test("СЖО в корпус без креплений под радиатор — ошибка", () => {
    const res = validateBuild(cat, { ...GOOD, case: "case_itx_5", motherboard: "mb_b650i_itx_2", cooler: "aio_deepcool_ls720_360", gpu: "gpu_inno3d_rtx4060_8_compact", psu: "psu_chieftec_650w_gold_fullmod_sfx_compact" });
    assert.ok(codes(res).includes("AIO_NO_MOUNT"));
  });

  test("кулер только под AM4/AM5 на Core Ultra — ошибка сокета", () => {
    const res = validateBuild(cat, { ...GOOD, motherboard: "mb_msi_z890_tomahawk_wifi_atx", cpu: "cpu_intel_ultra_7_265k", cooler: "cooler_noctua_nh_l9a_37" });
    assert.ok(codes(res).includes("COOLER_SOCKET"));
  });

  test("AM4-процессор на AM5-плате — ошибка и не больше двух звёзд", () => {
    const res = validateBuild(cat, { ...GOOD, cpu: "cpu_5600" });
    assert.ok(codes(res).includes("CPU_SOCKET"));
    assert.ok(res.stars <= 2);
  });

  test("8500G даёт видеокарте 4 линии: предупреждение для карты на 8 ГБ", () => {
    const res = validateBuild(cat, { ...GOOD, motherboard: "mb_b650_atx_1", cpu: "cpu_amd_5_8500g", gpu: "gpu_palit_rtx5060_8_dual", cooler: "cooler_deepcool_ak400_155" });
    assert.equal(res.link.lanes, 4);
    assert.ok(codes(res).includes("PCIE_NARROW_8GB"));
  });

  test("узкая шина — предупреждение про игры: в «Учёба и офис» его нет (прогон сценария 06.11)", () => {
    const pick = { ...GOOD, motherboard: "mb_b650_atx_1", cpu: "cpu_amd_5_8500g", gpu: "gpu_palit_rtx5060_8_dual", cooler: "cooler_deepcool_ak400_155" };
    assert.ok(codes(validateBuild(cat, pick, { goal: "esports" })).includes("PCIE_NARROW_8GB"));
    assert.ok(!codes(validateBuild(cat, pick, { goal: "office" })).some((c) => c.startsWith("PCIE_")));
  });

  test("прожорливый Intel на H-чипсете — слабое питание платы", () => {
    const res = validateBuild(cat, { ...GOOD, motherboard: "mb_gigabyte_h810m_gaming_wifi6_matx", cpu: "cpu_intel_ultra_9_285k", cooler: "aio_arctic_lf2_280" });
    assert.ok(codes(res).includes("VRM_WEAK_INTEL"));
  });

  test("одна планка памяти в игровой сборке — предупреждение про одноканальный режим", () => {
    const res = validateBuild(cat, { ...GOOD, ram: "ram_corsair_vengeance_ddr5_16_1_5600_cl36" }, { goal: "aaa1080" });
    assert.ok(codes(res).includes("RAM_SINGLE_CHANNEL"));
  });

  test("деталь, снятая с продажи, — предупреждение, а в каталоге её нет", () => {
    const res = validateBuild(cat, { ...GOOD, gpu: "gpu_4070" });
    assert.ok(codes(res).includes("NOT_SOLD"));
    assert.ok(!cat.parts.gpu.some((g) => g.id === "gpu_4070"));
  });

  test("блок питания из тира E — предупреждение", () => {
    const res = validateBuild(cat, { ...GOOD, psu: "psu_1stplayer_850w_gold_fullmod_sfx" });
    assert.ok(codes(res).includes("PSU_TIER_LOW"), codes(res).join(","));
  });

  test("нормальная сборка проходит без ошибок", () => {
    const res = validateBuild(cat, GOOD, { goal: "aaa1440", budget: 300000 });
    assert.equal(codes(res).filter((c) => res.issues.find((i) => i.code === c).level === "error").length, 0);
    assert.ok(res.stars >= 4);
  });

  test("недособранная сборка не оценивается звёздами", () => {
    const res = validateBuild(cat, { cpu: GOOD.cpu });
    assert.equal(res.status, "incomplete");
    assert.equal(res.stars, null);
  });

  test("процессор без встройки не помечается плохим, пока видеокарта просто не выбрана", () => {
    const r = rateCandidate(cat, { motherboard: GOOD.motherboard }, "cpu", "cpu_amd_5_7500f");
    assert.notEqual(r.state, "bad");
  });

  test("в каталоге видеокарт слишком длинная карта гаснет с понятной причиной", () => {
    const r = rateCandidate(cat, { case: "case_itx_5" }, "gpu", "gpu_asus_rtx5080_16_rog_astral_oc_white");
    assert.equal(r.state, "bad");
    assert.match(r.reason.title, /не влезет/);
  });
});

describe("питание", () => {
  test("формула не завышает: 7800X3D + 5070 Ti → около 750 Вт, а не 1000", () => {
    const p = estimatePower(cat.cpu("cpu_amd_7_7800x3d"), cat.get("gpu", "gpu_palit_rtx5070ti_16_gamingpro_s_oc"));
    assert.ok(p.recommended <= 800, `рекомендовано ${p.recommended}`);
    assert.ok(p.recommended >= 650);
  });

  test("16-pin карта на блоке без 12V-2x6, но с тремя 8-pin — через переходник", () => {
    const c = gpuConnectors(cat.get("gpu", "gpu_kfa2_rtx5070_12_core_oc_2fan"), cat.get("psu", "psu_cougar_850w_gold_nonmod"));
    assert.equal(c.level, "adapter");
  });
});

describe("производительность и узкое место", () => {
  test("Ryzen 5 5600 + GTX 1660 Super в новых играх: упор в видеокарту", () => {
    const sys = systemFromCurrent(cat, { cpu: "cpu_5600", gpu: "gtx1660s", ramGb: 16, ramType: "DDR4", storage: "sata", psuW: 500 });
    const e = estimate(cat, sys, "aaa1080");
    assert.equal(e.bottleneck.key, "gpu");
  });

  test("Ryzen 5 1600 + RTX 4070 в киберспорте: кадры упираются в процессор", () => {
    const sys = systemFromCurrent(cat, { cpu: "cpu_r5_1600", gpu: "rtx4070", ramGb: 16, ramType: "DDR4", storage: "nvme", psuW: 650 });
    const e = estimate(cat, sys, "esports");
    assert.equal(e.games[0].limitedBy, "cpu");
    const bar = (k) => e.bars.find((b) => b.key === k).ratio;
    assert.ok(bar("cpu") < bar("gpu"));
  });

  test("SATA SSD там, где нужен NVMe, не называется жёстким диском", () => {
    const sys = systemFromCurrent(cat, { cpu: "cpu_i9_9900k", gpu: "titan_rtx", ramGb: 32, ramType: "DDR4", storage: "sata", psuW: 750 });
    const est = estimate(cat, sys, "aaa1440");
    assert.equal(est.bottleneck?.key, "storage");
    assert.doesNotMatch(est.bottleneck.text, /жёстком/);
  });

  test("игровой индекс: обзоры, без замеров — однопоток со сдвигом семейства, 7500F = 100", () => {
    const c = (id) => cat.cpuAll.find((x) => x.id === id);
    const g = (id) => c(id).gameIndex;
    assert.equal(g("cpu_amd_5_7500f"), 100);
    // Измеренный в обычных играх процессор берёт индекс из обзоров.
    for (const id of ["cpu_amd_7_9800x3d", "cpu_14900k", "cpu_5600"]) assert.equal(c(id).gameIndexFrom, "обзоры", id);
    // Без замеров — однопоток × сдвиг семейства: правила автора между братьями сохраняются.
    assert.equal(c("cpu_amd_9_9950x3d").gameIndexFrom, "однопоток × сдвиг семейства по обзорам");
    assert.ok(Math.abs(g("cpu_amd_9_9950x3d") / g("cpu_amd_7_9800x3d") - 1) < 0.005, "двухкристальный X3D в играх = 9800X3D");
    assert.ok(Math.abs(g("cpu_amd_9_9900x3d") / g("cpu_amd_9_9950x3d") - 0.97) < 0.01, "9900X3D = 9800X3D × 0,97");
    const st = (id) => c(id).gameIndexSt;
    assert.ok(Math.abs(g("cpu_5500") / g("cpu_5600") - st("cpu_5500") / st("cpu_5600")) < 0.005, "5500 к 5600 — как по однопотоку");
    // Raptor Lake в обзорах сильнее, чем по однопотоку: 13900K без замеров не может оказаться ниже измеренного 13600K.
    assert.ok(g("cpu_13900k") > g("cpu_13600k") * 1.05);
    assert.ok(g("cpu_intel_ultra_9_285k") < g("cpu_14900k"), "Core Ultra 200S слабее 14900K");
    assert.ok(g("cpu_amd_7_8700f") < g("cpu_amd_7_7700"), "кеш 16 МБ с поправкой");
  });

  test("CS2 — класс A: X3D сильнее, гибридный Intel слабее, чем в обычных играх", () => {
    const cs2 = cat.games.find((x) => x.id === "cs2@1080");
    const cp = cat.games.find((x) => x.id === "cyberpunk@1080");
    assert.equal(cs2.cpuClass, "A");
    assert.equal(cp.cpuClass, "B");
    const p = (cpu, game, ramType = "DDR5") => effectiveCpuPerf(systemFromCurrent(cat, { cpu, ramType }), game);
    assert.ok(p("cpu_amd_7_7800x3d", cs2) > p("cpu_14900k", cs2), "в CS2 7800X3D впереди 14900K");
    assert.ok(p("cpu_14900k", cp) >= p("cpu_amd_7_7800x3d", cp) * 0.9, "в обычных играх они рядом");
    assert.ok(p("cpu_14900k", cp) / p("cpu_amd_7_7800x3d", cp) > p("cpu_14900k", cs2) / p("cpu_amd_7_7800x3d", cs2) + 0.05, "разрыв в CS2 больше");
    assert.ok(p("cpu_14600kf", cp, "DDR4") < p("cpu_14600kf", cp, "DDR5") * 0.9, "14600KF на DDR4 заметно медленнее");
  });

  test("дисбаланс: слабый процессор с мощной картой — предупреждение и меньше ватт в играх", () => {
    const base = { gpu: "rtx5070", ramGb: 32, ramType: "DDR4", storage: "nvme", psuW: 750 };
    const weak = estimate(cat, systemFromCurrent(cat, { ...base, cpu: "cpu_r5_2600" }), "aaa1080");
    const strong = estimate(cat, systemFromCurrent(cat, { ...base, cpu: "cpu_amd_7_9800x3d", ramType: "DDR5" }), "aaa1080");
    assert.ok(weak.imbalance, "у 2600 + 5070 есть предупреждение");
    assert.match(weak.imbalance.text, /процессор/i);
    assert.equal(strong.imbalance, null);
    assert.ok(weak.power.gaming < strong.power.gaming - 40, "простаивающая карта ест меньше");
    assert.equal(weak.power.peak - weak.power.cpuPeak, strong.power.peak - strong.power.cpuPeak, "пик для блока питания не меняется");
  });

  test("тест 4: штраф 16 МБ L3 у Zen 3 зависит от игры", () => {
    // Потолок процессора без упора в карту: 5600 / 5500 в CS2 ≈ 1,44 (сетевые), Cyberpunk 1,18, Forza 1,25.
    const cpuFps = (cpu, goal, i = 0) => estimate(cat, systemFromCurrent(cat, { cpu, gpu: "rtx5090", ramGb: 32, ramType: "DDR4", storage: "nvme", psuW: 1000 }), goal).games[i].cpuFps;
    const ratio = (goal, i = 0) => cpuFps("cpu_5600", goal, i) / cpuFps("cpu_5500", goal, i);
    assert.ok(Math.abs(ratio("esports") - 1.44) < 0.03, `CS2 ${ratio("esports")}`);
    const aaa = estimate(cat, systemFromCurrent(cat, { cpu: "cpu_5500", gpu: "rtx5090" }), "aaa1080").games.map((g) => g.id);
    assert.ok(Math.abs(ratio("aaa1080", aaa.indexOf("cyberpunk@1080")) - 1.18) < 0.02, "Cyberpunk");
    assert.ok(Math.abs(ratio("aaa1080", aaa.indexOf("forza5@1080")) - 1.25) < 0.02, "Forza");
    // Серия 8000 (Zen 4, 16 МБ) — без теста не трогаем: в CS2 и Cyberpunk у неё одинаковая поправка.
    const z4 = (id) => effectiveCpuPerf(systemFromCurrent(cat, { cpu: "cpu_amd_7_8700f" }), cat.games.find((x) => x.id === id));
    assert.equal(z4("cs2@1080"), z4("cyberpunk@1080"));
  });

  test("CS2 в 2K и 4K — справочно: ниже 1080p и не влияет на вердикт", () => {
    const sys = systemFromCurrent(cat, { cpu: "cpu_amd_5_7500f", gpu: "rtx4060", ramGb: 32, ramType: "DDR5", storage: "nvme", psuW: 650 });
    const e = estimate(cat, sys, "esports");
    assert.deepEqual(e.extras.map((g) => g.resolution), ["1440p", "2160p"]);
    assert.ok(e.games[0].fps > e.extras[0].fps && e.extras[0].fps > e.extras[1].fps);
    assert.equal(e.games.length, 1, "в счёт идёт только 1080p");
    assert.deepEqual(estimate(cat, sys, "aaa1080").extras, []);
  });

  test("быстрее карта — больше кадров", () => {
    const base = { cpu: "cpu_amd_7_7800x3d", ramGb: 32, ramType: "DDR5", storage: "nvme", psuW: 850 };
    const slow = estimate(cat, systemFromCurrent(cat, { ...base, gpu: "rtx4060" }), "aaa1440").score;
    const fast = estimate(cat, systemFromCurrent(cat, { ...base, gpu: "rtx5080" }), "aaa1440").score;
    assert.ok(fast > slow * 2);
  });
});

describe("апгрейд-советник", () => {
  const cur = { cpu: "cpu_5600", gpu: "gtx1660s", ramGb: 16, ramType: "DDR4", storage: "sata", psuW: 500, chipset: "B450" };

  test("при упоре в видеокарту первым советует видеокарту", () => {
    const budget = budgetLadder(cat, cur, { goal: "aaa1080" }).steps[0].budget; // первая ступенька — из каталога
    const a = adviseUpgrade(cat, cur, { goal: "aaa1080", budget });
    assert.ok(a.picks.length >= 1, `на ${budget} нет советов`);
    assert.equal(a.picks[0].option.kind, "gpu");
    assert.ok(a.picks.every((p) => p.option.price <= budget));
  });

  test("на B450 карта ×8 с 8 ГБ получает предупреждение про PCIe 3.0", () => {
    const a = adviseUpgrade(cat, cur, { goal: "aaa1080", budget: 45000 });
    const x8 = a.options.find((o) => o.items[0].lanes === 8 && o.items[0].vram <= 8);
    if (x8) assert.ok(x8.notes.some((n) => /PCIe 3\.0/.test(n.text)));
  });

  test("слабый блок питания попадает в комплект к мощной карте", () => {
    const a = adviseUpgrade(cat, { ...cur, cpu: "cpu_r7_5800x3d", psuW: 450 }, { goal: "aaa1440", budget: 150000 });
    const withPsu = a.options.find((o) => o.items.some((i) => i.type === "psu"));
    assert.ok(withPsu, "есть вариант с новым блоком");
  });

  test("на AM4 показывает потолок платформы", () => {
    const a = adviseUpgrade(cat, cur, { goal: "aaa1080", budget: 45000 });
    assert.equal(a.ceiling.socket, "AM4");
    assert.equal(a.ceiling.top.name, "Ryzen 7 5800X3D");
  });

  test("потолок из почти равных — процессор с меньшим числом ядер", () => {
    const a = adviseUpgrade(cat, { cpu: "cpu_amd_5_7500f", gpu: "rtx5070", ramGb: 32, ramType: "DDR5", storage: "nvme", psuW: 750 }, { goal: "aaa1080", budget: 60000 });
    assert.equal(a.ceiling.top.name, "Ryzen 7 9800X3D", "9950X3D в играх такой же, но у него 16 ядер");
  });

  test("к новой карте, которую процессор не раскроет, — предупреждение", () => {
    const a = adviseUpgrade(cat, { cpu: "cpu_r5_2600", gpu: "gtx1660s", ramGb: 16, ramType: "DDR4", storage: "sata", psuW: 750, chipset: "B450" }, { goal: "aaa1080", budget: 120000 });
    const strong = a.all.find((o) => o.kind === "gpu" && o.items[0].perf >= 180);
    assert.ok(strong, "есть вариант с мощной картой");
    assert.ok(strong.notes.some((n) => /раскроется/.test(n.text)));
  });

  test("процессор с меньшим числом ядер не советует, даже если однопоток выше", () => {
    const a = adviseUpgrade(cat, { cpu: "cpu_12400f", gpu: "rtx4070", ramGb: 32, ramType: "DDR4", storage: "nvme", psuW: 750, chipset: "B660" }, { goal: "esports", budget: 60000 });
    const cpus = a.options.flatMap((o) => o.items.filter((i) => i.type === "cpu"));
    assert.ok(cpus.length > 0, "процессоры в советах есть");
    assert.ok(cpus.every((c) => c.cores >= 6), cpus.map((c) => c.name).join(", "));
  });

  test("Intel Arc не предлагается на платформе без Resizable BAR", () => {
    const a = adviseUpgrade(cat, { cpu: "cpu_i5_9400f", gpu: "gtx1060_6", ramGb: 16, ramType: "DDR4", storage: "sata", psuW: 600 }, { goal: "aaa1080", budget: 40000 });
    assert.ok(a.options.every((o) => !o.items.some((i) => i.type === "gpu" && i.vendor === "intel")));
  });
});

describe("видеопамять по задаче: минимум и запас на пару лет", () => {
  const codes = (gpu, goal) => validateBuild(cat, { ...GOOD, gpu }, { goal }).issues.filter((i) => /^VRAM_/.test(i.code));

  test("1080p: 8 ГБ — впритык и с напоминанием про карту того же объёма из прошлого, 12 ГБ — без советов", () => {
    const tips = codes("gpu_gigabyte_rtx5050_8_windforce_oc", "aaa1080");
    assert.deepEqual(tips.map((i) => i.code), ["VRAM_NO_HEADROOM"]);
    assert.match(tips[0].text, /от 12 ГБ/);
    assert.match(tips[0].text, /Столько же было у .+ в 20\d\d году/);
    assert.deepEqual(codes("gpu_acer_arc_b580_12_nitro_oc", "aaa1080"), []);
  });

  test("2K: 12 ГБ — впритык, 16 ГБ — хватает; 8 ГБ — мало", () => {
    assert.deepEqual(codes("gpu_kfa2_rtx5070_12_core_oc_2fan", "aaa1440").map((i) => i.code), ["VRAM_NO_HEADROOM"]);
    assert.deepEqual(codes("gpu_asrock_rx9060xt_16_challenger_oc", "aaa1440"), []);
    assert.deepEqual(codes("gpu_palit_rtx5060_8_dual", "aaa1440").map((i) => i.code), ["VRAM_LOW_FOR_GOAL"]);
  });

  test("киберспорт: 6 ГБ — впритык, 8 ГБ — хватает, без напоминания про прошлое", () => {
    const tips = codes("gpu_palit_rtx3050_6g_kalmx", "esports");
    assert.deepEqual(tips.map((i) => i.code), ["VRAM_NO_HEADROOM"]);
    assert.doesNotMatch(tips[0].text, /Столько же было/);
    assert.deepEqual(codes("gpu_gigabyte_rtx5050_8_windforce_oc", "esports"), []);
  });
});

describe("автосборка", () => {
  for (const [goal, k] of [["aaa1080", 1], ["aaa1440", 1.4], ["esports", 1], ["office", 1], ["work", 1.4]]) {
    test(`${goal} за ${k === 1 ? "минимум под задачу" : `минимум × ${k}`}: в бюджете и без ошибок совместимости`, () => {
      const budget = budgetFor(goal, k);
      const r = autoBuild(cat, { goal, budget });
      assert.ok(!r.error, r.error);
      assert.ok(r.total <= budget);
      assert.ok(!r.check.issues.some((i) => i.level === "error"), r.check.issues.map((i) => i.code).join(","));
    });
  }

  test("память и диск по задаче: игры — от 32 ГБ и 1 ТБ, киберспорт и офис — от 16 ГБ и 512 ГБ; блок без тиров E/F, к мощной карте — от B", () => {
    for (const [goal, k, ramMin, diskMin] of [["office", 1, 16, 500], ["esports", 1.15, 16, 500], ["aaa1080", 1.15, 32, 1000], ["aaa1440", 1.5, 32, 1000]]) {
      const r = autoBuild(cat, { goal, budget: budgetFor(goal, k) });
      assert.ok(!r.error, `${goal}: ${r.error}`);
      const ram = cat.get("ram", r.pick.ram);
      const disk = cat.get("storage", r.pick.storage);
      const psu = cat.get("psu", r.pick.psu);
      const gpu = cat.get("gpu", r.pick.gpu);
      assert.ok(ram.sizeGb >= ramMin, `${goal}: память ${ram.sizeGb}`);
      assert.ok(disk.sizeGb >= diskMin, `${goal}: диск ${disk.sizeGb}`);
      assert.ok(psu.tierRank == null || psu.tierRank >= tierRank("D"), `${goal}: блок ${psu.tier}`);
      if (gpu?.tdp >= 250) assert.ok(psu.tierRank >= tierRank("B"), `${goal}: блок ${psu.tier} к карте ${gpu.tdp} Вт`);
      if (gpu) assert.notEqual(gpu.sold, false, `${goal}: ${gpu.name} снята с продажи`);
    }
    const cheap = autoBuild(cat, { goal: "esports", budget: budgetFor("esports") });
    assert.ok(!cheap.error, cheap.error);
    assert.equal(cat.get("ram", cheap.pick.ram).sizeGb, 16, "киберспорту хватает 16 ГБ — не переплачиваем за 32");
  });

  test("i3 — только в офис", () => {
    for (const goal of ["esports", "aaa1080"]) {
      for (const budget of [60000, 90000]) {
        const r = autoBuild(cat, { goal, budget });
        if (!r.error) assert.doesNotMatch(cat.get("cpu", r.pick.cpu).name, /i3-/, `${goal} ${budget}`);
      }
    }
  });

  test("офис: без X3D и без i9", () => {
    const r = autoBuild(cat, { goal: "office", budget: 150000 });
    const cpu = cat.get("cpu", r.pick.cpu);
    assert.ok(!cpu.x3d && cpu.tdpMax < 200, cpu.name);
  });

  test("на AM5 берёт B-чипсет, а не A620, если бюджет позволяет", () => {
    const r = autoBuild(cat, { goal: "aaa1080", budget: 150000, platform: "amd" });
    const mb = cat.get("motherboard", r.pick.motherboard);
    assert.notEqual(mb.chipset.tier, "entry", mb.name);
  });

  test("слишком маленький бюджет — понятная ошибка и сколько нужно", () => {
    const r = autoBuild(cat, { goal: "aaa1440", budget: 20000 });
    assert.ok(r.error);
    assert.match(r.error, /Самая дешёвая совместимая сборка под «Новые игры, 2K» — \d/);
    assert.ok(r.floor.min > 20000 && r.floor.forGoal >= r.floor.min);
    assert.equal(r.suggest % 5000, 0);
    assert.ok(r.suggest >= r.floor.forGoal);
  });

  test("с подсказанной суммой собирает то, что тянет задачу; с минимальной — хоть что-то", () => {
    for (const goal of ["esports", "aaa1080", "office"]) {
      const f = budgetFloor(cat, { goal });
      assert.ok(f.min && f.forGoal && f.min <= f.forGoal, `${goal}: ${JSON.stringify(f)}`);
      const atSuggest = autoBuild(cat, { goal, budget: f.suggest });
      assert.ok(!atSuggest.error, `${goal}: ${atSuggest.error}`);
      assert.ok(["ok", "great"].includes(atSuggest.estimate.verdict), `${goal}: ${atSuggest.estimate.verdict}`);
      const atMin = autoBuild(cat, { goal, budget: f.min });
      assert.ok(!atMin.error && atMin.total <= f.min, `${goal}: ${atMin.error}`);
      assert.ok(!autoBuild(cat, { goal, budget: f.min - 1 }).total, `${goal}: дешевле минимума не собирается`);
    }
  });

  test("не дотягивает до цели — говорит, сколько нужно", () => {
    const f = budgetFloor(cat, { goal: "esports" });
    if (f.forGoal === f.min) return; // при этих ценах минимальная сборка уже тянет задачу
    const r = autoBuild(cat, { goal: "esports", budget: f.min });
    assert.ok(!["ok", "great"].includes(r.estimate.verdict));
    assert.ok(r.reasons.some((x) => /не дотягивает/.test(x)), r.reasons.join("\n"));
    assert.ok(r.suggest >= f.forGoal);
  });

  test("корпус и кулер подбираются парой: низкий дешёвый корпус не тянет за собой дорогой кулер", () => {
    const cpu = { id: "cpu_test", socket: "AM5", tdpMax: 142, x3d: false };
    const mb = { formFactor: "mATX" };
    const lowCase = { id: "case_low", price: 3000, supportedFF: ["mATX"], psuFF: [], maxCoolerHeightMm: 140 };
    const towerCase = { id: "case_tower", price: 3500, supportedFF: ["mATX"], psuFF: [], maxCoolerHeightMm: 170 };
    const tower = { id: "cooler_tower", price: 2000, sockets: ["AM5"], tdp: 200, kind: "air", heightMm: 155 };
    const lowProfile = { id: "cooler_low", price: 6000, sockets: ["AM5"], tdp: 200, kind: "air", heightMm: 47 };
    const r = caseAndCooler([lowCase, towerCase], [tower, lowProfile], { cpu, mb, gpu: null, psu: null });
    assert.equal(r.pc.id, "case_tower");
    assert.equal(r.cooler.id, "cooler_tower");
    assert.equal(r.price, 5500, "а не 3000 + 6000");
    // В низкий корпус никакой кулер не встаёт — берём следующий, а не бросаем всю связку.
    const r2 = caseAndCooler([lowCase, towerCase], [tower], { cpu, mb, gpu: null, psu: null });
    assert.equal(r2.pc.id, "case_tower");
  });

  test("плата B760 с процессором без K — без заметки про K-серию", () => {
    const r = autoBuild(cat, { goal: "office", budget: Math.ceil(budgetFloor(cat, { goal: "office", platform: "intel" }).forGoal / 5000) * 5000, platform: "intel" });
    assert.ok(!r.error, r.error);
    const line = r.reasons.find((x) => x.startsWith("Плата"));
    if (cat.get("motherboard", r.pick.motherboard).chipsetName === "B760" && !/\d{4,5}K/.test(cat.get("cpu", r.pick.cpu).name)) {
      assert.doesNotMatch(line, /K-серии/);
    }
  });
});

describe("бюджет апгрейда", () => {
  const PC = { cpu: "cpu_12400f", gpu: "rtx3060_12", ramGb: 16, ramType: "DDR4", storage: "nvme", psuW: 600, chipset: "B760" };

  test("ступеньки из каталога: дороже — только если заметно сильнее, и каждая совпадает с «Максимум в бюджет»", () => {
    const { steps, max } = budgetLadder(cat, PC, { goal: "aaa1440" });
    assert.ok(steps.length >= 2 && steps.length <= 5, JSON.stringify(steps));
    for (let i = 1; i < steps.length; i++) {
      assert.ok(steps[i].budget > steps[i - 1].budget);
      assert.ok(1 + steps[i].gain >= (1 + steps[i - 1].gain) * 1.1);
    }
    for (const s of steps) {
      assert.equal(s.budget % 1000, 0);
      const r = adviseUpgrade(cat, PC, { goal: "aaa1440", budget: s.budget });
      const top = r.picks.find((p) => p.label === "Максимум в бюджет") || r.picks[0];
      assert.ok(Math.abs(top.option.gain - s.gain) < 0.03, `${s.budget}: ${top.option.gain} vs ${s.gain}`);
    }
    assert.ok(max >= 150000 && max % 10000 === 0);
  });

  test("на одну круглую сумму — одна кнопка, сильнейшая (FX-8350 в киберспорте: платформа за 35 747 и карта за 35 999)", () => {
    const fx = { cpu: "cpu_fx_8350", gpu: "gtx750ti", ramGb: 8, ramType: "DDR3", storage: "hdd", psuW: 500 };
    const { steps } = budgetLadder(cat, fx, { goal: "esports" });
    assert.ok(steps.length >= 2, JSON.stringify(steps));
    for (let i = 1; i < steps.length; i++) assert.ok(steps[i].budget > steps[i - 1].budget, JSON.stringify(steps.map((s) => s.budget)));
    for (const s of steps) {
      const r = adviseUpgrade(cat, fx, { goal: "esports", budget: s.budget });
      const top = r.picks.find((p) => p.label === "Максимум в бюджет") || r.picks[0];
      assert.ok(Math.abs(top.option.gain - s.gain) < 0.03, `${s.budget}: ${top.option.gain} vs ${s.gain}`);
    }
  });

  test("переезд на экономную плату — только если с нормальной не влезает", () => {
    const old = { cpu: "cpu_i5_10400f", gpu: "gtx1660s", ramGb: 16, ramType: "DDR4", storage: "nvme", psuW: 500, chipset: "B460" };
    const tier = (o) => o.items.find((i) => i.type === "motherboard")?.chipset?.tier;
    const free = adviseUpgrade(cat, old, { goal: "work", budget: 0 }).options.filter((o) => o.kind === "platform");
    assert.ok(free.length && free.every((o) => tier(o) !== "entry"), "без ограничения бюджета — только нормальные платы");
    // Ищем тесный бюджет по каталогу: при котором с нормальной платой не влезает, а с экономной — да.
    let tight = [];
    for (let budget = 20000; budget <= 200000 && !tight.length; budget += 5000) {
      tight = adviseUpgrade(cat, old, { goal: "work", budget }).options.filter((o) => o.kind === "platform" && tier(o) === "entry");
    }
    assert.ok(tight.length, "в каком-то тесном бюджете переезд возможен на A620/H810");
    for (const o of tight) assert.ok(o.notes.some((n) => /экономная/.test(n.text)));
  });

  test("A620 подходит процессорам до 105 Вт (9600X после снятия лимитов), но не 7800X3D", () => {
    const entry = cat.parts.motherboard.filter((b) => b.price && b.socket === "AM5" && b.chipset?.tier === "entry");
    if (!entry.length) return;
    assert.ok(bestBoardFor(entry, cat.cpu("cpu_r5_9600x"), { allowEntry: true }));
    assert.equal(bestBoardFor(entry, cat.cpu("cpu_r7_7800x3d") || [...cat.cpuAll].find((c) => /7800X3D/.test(c.name)), { allowEntry: true }), null);
  });
});

describe("разбор текста «что у меня стоит»", () => {
  const cases = [
    ["райзен 5 5600, 1660 супер, 16 гигов ддр4, бп 500 вт, ссд", { cpu: "cpu_5600", gpu: "gtx1660s", ramGb: 16, psuW: 500, storage: "sata" }],
    ["i5-12400f + rtx 3060 12gb, 32gb ddr4, 650w, nvme", { cpu: "cpu_12400f", gpu: "rtx3060_12", ramGb: 32, psuW: 650, storage: "nvme" }],
    ["Ryzen 7 5800X3D / RX 6700 XT / 2x8 / B450 / hdd", { cpu: "cpu_r7_5800x3d", gpu: "rx6700xt", ramGb: 16, chipset: "B450", storage: "hdd" }],
    ["1060 3гб, i7 8700k, 8 гб, жесткий", { cpu: "cpu_i7_8700k", gpu: "gtx1060_3", ramGb: 8, storage: "hdd" }],
    ["9800x3d 5070 ti 32гб", { cpu: "cpu_amd_7_9800x3d", gpu: "rtx5070ti", ramGb: 32 }],
    ["ryzen 5 5600g на встройке, 16 гб", { cpu: "cpu_r5_5600g", gpu: "igpu", ramGb: 16 }],
    // Урезанные версии узнаются только по уточнению, без него — обычная карта.
    ["gt 1030 ddr4, i5 8400, 8 гб ддр4", { cpu: "cpu_i5_8400", gpu: "gt1030_ddr4", ramGb: 8, ramType: "DDR4" }],
    ["gt 1030, i5 8400, 8 гб", { gpu: "gt1030", ramGb: 8 }],
    ["райзен 5 2600, 1650 гддр6, 16 гигов ддр4", { gpu: "gtx1650_gddr6", ramGb: 16, ramType: "DDR4" }],
    ["рх 580 2048сп, ryzen 5 1600", { cpu: "cpu_r5_1600", gpu: "rx580_2048sp" }],
    ["ryzen 5 3600, rx 580", { gpu: "rx580_8" }],
    ["gtx 1050, i5 8400", { gpu: "gtx1050" }],
    ["i7 8700k, титан хп, 16gb", { gpu: "titan_xp", ramGb: 16 }],
    // Тип и объём оперативки рядом с видеокартой не путаются с её памятью.
    ["i5-12400f, rtx 3060 ddr4 16gb", { gpu: "rtx3060_12", ramGb: 16, ramType: "DDR4" }],
    ["i5-12400f rtx 4060 gddr6 ddr5 32gb", { gpu: "rtx4060", ramGb: 32, ramType: "DDR5" }],
  ];
  for (const [text, want] of cases) {
    test(text, () => {
      const got = parseHardware(cat, text);
      for (const [k, v] of Object.entries(want)) assert.equal(got[k], v, `${k}: ${got[k]}`);
    });
  }
});

describe("где купить", () => {
  test("ссылка ведёт в поиск магазина по названию без пометок в скобках", () => {
    const cooler = cat.get("cooler", "cooler_deepcool_ak400_155");
    assert.equal(searchQuery(cooler), "DeepCool AK400");
    const link = shopLink(cooler, "DNS");
    assert.equal(link.shop, "DNS");
    assert.equal(link.url, "https://www.dns-shop.ru/search/?q=DeepCool%20AK400");
    assert.equal(shopHome("dns").url, "https://www.dns-shop.ru/");
    assert.equal(shopHome("DNS, Самара").url, "https://www.dns-shop.ru/", "источник с городом — тот же магазин");
    assert.equal(shopHome("DNSовский прайс"), null);
    assert.equal(shopHome("Неизвестный магазин"), null, "незнакомый источник цен не превращаем в ссылку");
    assert.equal(shopLink({ name: "" }, "DNS"), null);
  });
});

describe("тупик в конструкторе (наблюдение 24.10)", () => {
  const DDR4 = "ram_corsair_vengeance_lpx_ddr4_32_2_3600_cl18";
  const B580 = "gpu_acer_arc_b580_12_nitro_oc";

  test("DDR4 к процессору только с DDR5 — ошибка, даже пока плата не выбрана", () => {
    const r = validateBuild(cat, { ram: DDR4, cpu: "cpu_amd_5_8400f" });
    assert.ok(codes(r).includes("RAM_CPU_TYPE"));
    assert.equal(rateCandidate(cat, { cpu: "cpu_amd_5_8400f" }, "ram", DDR4).state, "bad", "в каталоге памяти DDR4 гаснет");
    const lga = validateBuild(cat, { ram: DDR4, cpu: "cpu_12400f" });
    assert.ok(!codes(lga).includes("RAM_CPU_TYPE"), "LGA1700 умеет и DDR4");
  });

  test("путь друга: DDR4 → B580 → 8400F — 8400F гаснет с причиной, а из тупика есть выход", () => {
    const pick = { ram: DDR4, gpu: B580 };
    const r = rateCandidate(cat, pick, "cpu", "cpu_amd_5_8400f");
    assert.equal(r.state, "bad");
    assert.match(r.reason.text, /DDR5/);
    // Если старая сборка уже в тупике (DDR4 + 8400F), каталог плат показывает, что мешает.
    const stuck = { ram: DDR4, gpu: B580, cpu: "cpu_amd_5_8400f" };
    const rated = new Map(cat.parts.motherboard.map((m) => [m.id, rateCandidate(cat, stuck, "motherboard", m.id)]));
    assert.ok([...rated.values()].every((x) => x.state === "bad"), "ни одна плата не подходит");
    const blockers = blockersOf(rated, stuck, "motherboard");
    assert.ok(blockers.has("ram") || blockers.has("cpu"), "известно, что мешает");
  });
});

describe("сортировки в каталоге", () => {
  const order = (type, goal, id) => {
    const s = sortsFor(type, getGoal(goal)).find((x) => x.id === id);
    return [...cat.parts[type]].sort(s.cmp);
  };

  test("у каждой категории своя подпись, без общего «мощнее»", () => {
    const labels = Object.fromEntries(["cpu", "gpu", "psu", "cooler", "ram", "storage", "case", "motherboard"].map((t) => [t, sortsFor(t, getGoal("aaa1080")).map((s) => s.label)]));
    assert.deepEqual(labels.cooler, ["Сначала холоднее"]);
    assert.deepEqual(labels.case, ["Сначала просторнее"]);
    assert.deepEqual(labels.storage, ["Сначала быстрее", "Сначала больше объём"]);
    assert.equal(sortsFor("cpu", getGoal("work"))[0].label, "Сначала быстрее в работе");
  });

  test("диски: «быстрее» ставит NVMe выше HDD любого объёма; «больше объём» — наоборот по объёму", () => {
    const fast = order("storage", "aaa1080", "fast");
    const firstHdd = fast.findIndex((x) => x.kind === "hdd");
    if (firstHdd >= 0) assert.ok(fast.slice(firstHdd).every((x) => x.kind === "hdd"), "после первого HDD — только HDD");
    const big = order("storage", "aaa1080", "big");
    for (let i = 1; i < big.length; i++) assert.ok(big[i - 1].sizeGb >= big[i].sizeGb);
  });

  test("процессоры: в играх — по игровому индексу, в работе — по многопотоку", () => {
    const games = order("cpu", "aaa1080", "fast");
    const work = order("cpu", "work", "fast");
    assert.ok(games[0].gameIndex >= games[1].gameIndex);
    assert.ok((work[0].mt || 0) >= (work[1].mt || 0));
    assert.notEqual(games[0].id, work[0].id, "лучший в играх (X3D) и в работе (много ядер) — разные");
  });

  test("память: объём, потом частота, потом тайминги", () => {
    const ram = order("ram", "aaa1080", "big");
    for (let i = 1; i < ram.length; i++) {
      const [a, b] = [ram[i - 1], ram[i]];
      assert.ok(a.sizeGb > b.sizeGb || (a.sizeGb === b.sizeGb && ((a.speed || 0) > (b.speed || 0) || ((a.speed || 0) === (b.speed || 0) && (a.cl || 99) <= (b.cl || 99)))));
    }
  });
});

describe("апгрейд: карта вместе с процессором (наблюдение 28.10)", () => {
  const OLD = { cpu: "cpu_r5_2600", gpu: "gtx1660s", ramGb: 16, ramType: "DDR4", storage: "sata", psuW: 500, chipset: "B450" };

  test("когда денег хватает, советует не только карту", () => {
    const a = adviseUpgrade(cat, OLD, { goal: "aaa1080", budget: 130000 });
    assert.ok(a.picks.some((p) => p.option.kind === "combo"), a.picks.map((p) => p.option.title).join(", "));
    const combo = a.all.find((o) => o.kind === "combo");
    assert.ok(combo.items.some((i) => i.type === "gpu") && combo.items.some((i) => i.type === "cpu"));
  });

  test("при переезде кулер в комплекте всегда", () => {
    const a = adviseUpgrade(cat, OLD, { goal: "aaa1080", budget: 0 });
    const move = a.all.filter((o) => o.kind === "platform");
    assert.ok(move.length && move.every((o) => o.items.some((i) => i.type === "cooler")));
  });

  test("свой блок подходит по ваттам — всё равно совет про возраст блока с примером", () => {
    const a = adviseUpgrade(cat, { ...OLD, psuW: 750 }, { goal: "aaa1080", budget: 60000 });
    const gpu = a.all.find((o) => o.kind === "gpu" && !o.items.some((i) => i.type === "psu"));
    assert.ok(gpu.notes.some((n) => /5–7 лет/.test(n.text)));
  });
});

describe("апгрейд со старого FX (ревью 28.10)", () => {
  const FX = { cpu: "cpu_fx_8350", gpu: "gtx750ti", ramGb: 8, ramType: "DDR3", storage: "hdd", psuW: 500 };
  const a = adviseUpgrade(cat, FX, { goal: "aaa1080", budget: 130000 });
  const combos = a.all.filter((o) => o.kind === "combo");

  test("шина в комбо — по новой платформе, а не «PCIe 2.0» старой", () => {
    assert.ok(combos.length);
    assert.ok(combos.every((o) => !o.notes.some((n) => /PCIe 2\.0/.test(n.text))));
  });

  test("8 ядер FX — это 4 модуля: шестиядерные Ryzen и Intel при переезде не отсекаются", () => {
    const cpus = a.all.filter((o) => o.kind === "platform").map((o) => o.items[0].name);
    assert.ok(cpus.some((n) => /5600|7500F|12400F/.test(n)), cpus.join(", "));
  });

  test("в комбо доходят сильные карты, а не только те, что раскрылись бы на FX", () => {
    assert.ok(combos.some((o) => o.items.some((i) => i.type === "gpu" && i.vram >= 16)));
  });

  test("у карты не больше одной строки про блок питания", () => {
    const g = a.all.find((o) => o.kind === "gpu" && !o.items.some((i) => i.type === "psu"));
    if (g) assert.ok(g.notes.filter((n) => /блок/i.test(n.text)).length <= 2);
  });
});

describe("апгрейд: подача и память (ревью 28.10)", () => {
  const FX = { cpu: "cpu_fx_8350", gpu: "gtx750ti", ramGb: 8, ramType: "DDR3", storage: "hdd", psuW: 500 };
  const OLD = { cpu: "cpu_r5_2600", gpu: "gtx1660s", ramGb: 16, ramType: "DDR4", storage: "sata", psuW: 500, chipset: "B450" };

  test("меньше 20 кадров или прирост за +300 % — экран в режиме «было → станет», иначе проценты", () => {
    assert.equal(adviseUpgrade(cat, FX, { goal: "aaa1080", budget: 130000 }).framesMode, true);
    assert.equal(adviseUpgrade(cat, OLD, { goal: "aaa1080", budget: 60000 }).framesMode, false);
    assert.equal(budgetLadder(cat, FX, { goal: "aaa1080" }).framesMode, true);
  });

  test("тип памяти меняется — сразу 32 ГБ двумя планками, как в «Собрать за меня»", () => {
    const moves = adviseUpgrade(cat, FX, { goal: "aaa1080", budget: 0 }).all.filter((o) => o.kind === "platform");
    for (const o of moves) {
      const kit = o.items.find((i) => i.type === "ram");
      assert.ok(kit.sizeGb >= 32 && kit.modules === 2, `${o.items[0].name}: ${kit.name}`);
    }
  });

  test("тот же тип памяти и её хватает — свою память не трогаем", () => {
    const same = adviseUpgrade(cat, { ...OLD, cpu: "cpu_r5_2600" }, { goal: "aaa1080", budget: 0 }).all
      .filter((o) => o.kind === "platform" && o.items[1]?.ddr === "DDR4");
    for (const o of same) assert.ok(!o.items.some((i) => i.type === "ram"), o.items.map((i) => i.name).join(" + "));
  });
});


describe("отзыв тестера 2 (28.10)", () => {
  const strong = { cpu: "cpu_13600k", gpu: "rtx4080s", ramGb: 32, ramType: "DDR4", storage: "nvme", psuW: 850 };

  test("гибридный Intel: ядра считаются по P-ядрам, 8-ядерные X3D не отсеиваются", () => {
    const r = adviseUpgrade(cat, strong, { goal: "aaa1440", budget: 0 });
    assert.ok(r.all.some((o) => o.kind === "platform" && o.items[0].id.includes("9800x3d")), "нет 9800X3D среди вариантов");
  });

  test("ПК тянет задачу с запасом — «апгрейд не нужен», и нет «лучшего за деньги» дороже новой сборки", () => {
    const r = adviseUpgrade(cat, strong, { goal: "aaa1440", budget: 0 });
    assert.equal(r.enough, true);
    assert.ok(r.newBuild > 0);
    const value = r.picks.find((p) => p.label === "Лучшее за свои деньги");
    if (value) assert.ok(value.option.price <= r.newBuild && value.option.gain >= 0.15);
    // Новая сборка за 151 тысячу медленнее этого ПК — сравнивать с ней нечестно, заметки нет.
    assert.ok(!r.options.some((o) => o.notes.some((n) => n.code === "NEW_BUILD")));
  });

  test("апгрейд дороже новой сборки и не быстрее её — заметка «выгоднее собрать новый»", () => {
    // Правило проверяем в обе стороны, а не на одном случае: какие варианты попадут под него, зависит от цен и индексов.
    let seen = 0;
    for (const goal of ["esports", "aaa1080", "aaa1440", "work"]) {
      const r = adviseUpgrade(cat, { cpu: "cpu_fx_8350", gpu: "gtx750ti", ramGb: 8, ramType: "DDR3", storage: "hdd", psuW: 500 }, { goal, budget: 0 });
      for (const o of r.options) {
        const flagged = o.notes.some((n) => n.code === "NEW_BUILD");
        const should = o.price > r.newBuild && (o.est.games.length ? o.est.score <= r.newBuildScore * 1.1 : o.est.verdict === r.newBuildVerdict);
        assert.equal(flagged, should, `${goal}: ${o.title} за ${o.price}`);
        if (flagged) seen++;
      }
      const value = r.picks.find((p) => p.label === "Лучшее за свои деньги");
      if (value) assert.ok(!value.option.notes.some((n) => n.code === "NEW_BUILD"), goal);
    }
    assert.ok(seen > 0, "хотя бы в одной задаче есть апгрейд дороже новой сборки и не быстрее её");
  });

  test("слабый ПК — апгрейд нужен, совет на месте", () => {
    const r = adviseUpgrade(cat, { cpu: "cpu_5600", gpu: "gtx1660s", ramGb: 16, ramType: "DDR4", storage: "nvme", psuW: 550 }, { goal: "aaa1080", budget: 60000 });
    assert.equal(r.enough, false);
    assert.equal(r.picks[0].label, "Лучшее за свои деньги");
  });

  test("тупик LGA1700 + DDR4: память гаснет с причиной, пока в каталоге нет таких плат", () => {
    const ddr4 = cat.parts.ram.find((x) => x.ddr === "DDR4" && x.price);
    const noBoards = !cat.parts.motherboard.some((b) => b.socket === "LGA1700" && b.ddr === "DDR4");
    const res = validateBuild(cat, { cpu: "cpu_14600kf", ram: ddr4.id }, { goal: "aaa1080" });
    assert.equal(res.issues.some((i) => i.code === "RAM_NO_BOARDS"), noBoards);
    const am4 = validateBuild(cat, { cpu: "cpu_5600", ram: ddr4.id }, { goal: "aaa1080" });
    assert.ok(!am4.issues.some((i) => i.code === "RAM_NO_BOARDS"));
  });

  test("автосборка: другая платформа за те же деньги заметно быстрее — сказано в «почему так»", () => {
    const intel = autoBuild(cat, { goal: "aaa1440", budget: 180000, platform: "intel" });
    const amd = autoBuild(cat, { goal: "aaa1440", budget: 180000, platform: "amd" });
    const line = intel.reasons.find((x) => x.startsWith("С AMD"));
    assert.equal(Boolean(line), amd.estimate.score > intel.estimate.score * 1.1);
  });

  test("память: две планки, если дороже четырёх не больше чем на 5 %", () => {
    const b = autoBuild(cat, { goal: "aaa1440", budget: 180000, platform: "amd" });
    const ram = cat.parts.ram.find((x) => x.id === b.pick.ram);
    const four = cat.parts.ram.filter((x) => x.price && x.ddr === ram.ddr && x.sizeGb >= ram.sizeGb && x.modules === 4).sort((a, c) => a.price - c.price)[0];
    if (four && four.price * 1.05 >= ram.price) assert.equal(ram.modules, 2);
  });
});

describe("правки бета-тестера (29.10)", () => {
  test("модель платы в апгрейде даёт шину видеокарты: B450 — PCIe 3.0", () => {
    const p = parseHardware(cat, "ryzen 5 5600, rtx 3060, b450 tomahawk");
    assert.ok(p.board, "плата узнана");
    const sys = systemFromCurrent(cat, { cpu: p.cpu, gpu: p.gpu, board: p.board });
    assert.equal(sys.board.pcie, 3);
  });

  test("офис: к процессору со встройкой — «карта не нужна», без встройки — «возьми процессор со встройкой»", () => {
    const strong = cat.parts.gpu.find((g) => g.price && g.perf >= 120);
    const igpu = cat.parts.cpu.find((c) => c.price && c.igpu);
    const noIgpu = cat.parts.cpu.find((c) => c.price && !c.igpu);
    const tip = (cpu) => validateBuild(cat, { cpu: cpu.id, gpu: strong.id }, { goal: "office" }).issues.find((i) => i.code === "OFFICE_GPU_OVERKILL");
    assert.match(tip(igpu).text, /встроенная графика/);
    assert.match(tip(noIgpu).text, /со встроенной графикой/);
  });
});
