// Сценарий показа (docs/demo-script.md) против движка: цифры и надписи, которые ведущий называет комиссии.
// Каждая проверка считает число движком и ищет его в тексте сценария в том виде, как его пишет экран.
// Цены DNS 27–28.10 финальные, модель кадров — от 05.11. Упал после правки цен или данных — это не ошибка кода:
// пройди сценарий в браузере и поправь цифры в docs/demo-script.md (и здесь, если поменялся состав).
// Запуск: npm test
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadCatalog } from "../server/lib/catalog.js";
import { parseHardware } from "../public/js/engine/parse.js";
import { adviseUpgrade, budgetLadder } from "../public/js/engine/upgrade.js";
import { autoBuild, budgetFloor } from "../public/js/engine/autobuild.js";
import { validateBuild, rateCandidate } from "../public/js/engine/validate.js";
import { sortsFor } from "../public/js/engine/sorts.js";
import { getGoal } from "../public/js/engine/goals.js";
import { REQUEST_FLOW, PART_TYPES } from "../public/js/engine/constants.js";
import { RULES } from "../public/js/engine/rules/index.js";
import { parsePriceCsv, decodeText } from "../public/js/engine/priceCsv.js";
import { rub, fps, percent } from "../public/js/engine/format.js";
import { matchItems } from "../public/js/ui/combo.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const cat = await loadCatalog(path.join(ROOT, "public/data/pcparts.db"));

// Пробелы в числах: Intl ставит неразрывный, в тексте сценария — обычный.
const sp = (s) => String(s).replace(/[  ]/g, " ");
const script = sp(fs.readFileSync(path.join(ROOT, "docs/demo-script.md"), "utf8"));
const source = (file) => fs.readFileSync(path.join(ROOT, file), "utf8");
const says = (...parts) => {
  for (const p of parts) assert.ok(script.includes(sp(p)), `в сценарии показа нет «${sp(p)}»`);
};
const pct = (gain) => `+${Math.round(gain * 100)}%`;
/** Как на экране «Что внутри»: текст → поля ПК. */
function pcFrom(text) {
  const p = parseHardware(cat, text);
  const pc = {};
  for (const k of ["cpu", "gpu", "ramGb", "ramType", "storage", "psuW", "chipset", "board"]) if (p[k] != null) pc[k] = p[k];
  return { pc, found: p.found.map((f) => f.label) };
}
const pick = (r, label) => r.picks.find((p) => p.label === label)?.option;
const names = (o) => o.items.map((i) => i.name);

describe("сценарий показа, шаг 1: главная", () => {
  test("«почему апгрейд»: новая сборка от 131 000 ₽, карта уровня RTX 4060 — от 46 000 ₽", () => {
    // Тот же расчёт, что в upgradeHint (public/js/screens/home.js): «от» — округление вверх до тысячи.
    const build = budgetFloor(cat, { goal: "aaa1080" }).forGoal;
    const gpu = Math.min(...cat.parts.gpu.filter((g) => g.price && g.sold !== false && (g.perf || 0) >= 90 && g.vendor !== "intel").map((g) => g.price));
    const k = (x) => `${Math.ceil(x / 1000).toLocaleString("ru-RU")} 000 ₽`;
    says(`новая игровая сборка — от ${k(build)}, а видеокарта уровня RTX 4060 в старый ПК — от ${k(gpu)}`);
    says(`начинается от ${Math.ceil(build / 1000)} тысячи, а карта в старый ПК — от ${Math.ceil(gpu / 1000)}`);
  });
});

describe("сценарий показа, шаг 2: «Прокачать мой ПК»", () => {
  const PC3600 = pcFrom("райзен 5 3600, 1660 супер, 16 гигов ддр4, ссд, бп 500, b450");

  test("кнопка «Пример» подставляет текст из сценария, и он разбирается в шесть меток", () => {
    const example = source("public/js/screens/upgrade.js").match(/const EXAMPLE = "([^"]+)"/)[1];
    says("Нажми «Пример»", `«${example}»`);
    assert.deepEqual(pcFrom(example).found, ["Ryzen 5 3600", "GeForce GTX 1660 Super", "16 ГБ DDR4", "SSD", "500 Вт", "B450"]);
  });

  test("подсказки в поле процессора: по цифрам модели нужный процессор — первой строкой", () => {
    // Список как в поле процессора: по алфавиту. Без порядка «сначала с начала слова» на «3600» первым шёл Core i5-13600K.
    const byName = (a, b) => a.name.localeCompare(b.name, "ru", { numeric: true });
    const items = [...cat.cpuAll].sort(byName).map((c) => ({ id: c.id, label: c.name, hint: `${c.socket}, ${c.cores} ядер, ${c.year}` }));
    const first = (q) => matchItems(items, q)[0]?.label;
    assert.equal(first("5600"), "Ryzen 5 5600");
    assert.equal(first("3600"), "Ryzen 5 3600");
    assert.equal(first("2600"), "Ryzen 5 2600");
    assert.equal(first("райзен 3600"), "Ryzen 5 3600");
    assert.ok(matchItems(items, "3600").some((x) => x.label === "Core i5-13600K"), "13600K не пропал, просто ниже");
    says("набрать «5600»");
  });

  test("7800X3D — только DDR5: тип памяти ставится сам, а B450 под AM4 сбрасывается", () => {
    const cpu = cat.cpu(pcFrom("7800x3d").pc.cpu);
    assert.deepEqual(cpu.memTypes, ["DDR5"]);
    assert.equal(cpu.socket, "AM5");
    assert.match(source("public/js/screens/upgrade.js"), /Тип памяти: \$\{fixedType\} \(определено автоматически\)/);
    says("«7800x3d»", "«Тип памяти: DDR5 (определено автоматически)»", "Плата B450 при этом сбросится", "Верни всё кнопкой «Пример»");
  });

  test("3600 + 1660 Super, «Новые игры, Full HD»: кнопки бюджета и варианты на 52 000 ₽", () => {
    const { pc } = PC3600;
    const ladder = budgetLadder(cat, pc, { goal: "aaa1080" });
    assert.equal(ladder.framesMode, false, "здесь кнопки в процентах");
    const [a, b] = ladder.steps;
    says(`«${rub(a.budget)} ${pct(a.gain)}» и «${rub(b.budget)} ${pct(b.gain)}»`, `Нажми «${rub(b.budget)}»`);

    const r = adviseUpgrade(cat, pc, { goal: "aaa1080", budget: b.budget });
    assert.equal(r.now.bottleneck?.key, "gpu");
    assert.equal(r.enough, false);
    says(`(${fps(r.now.score)} при цели ${r.goal.targetFps})`);

    const value = pick(r, "Лучшее за свои деньги");
    const cheap = pick(r, "Если хочется подешевле");
    assert.deepEqual(names(value), ["Palit GeForce RTX 5060 Dual 8GB"]);
    assert.deepEqual(names(cheap), ["GIGABYTE GeForce RTX 5050 WINDFORCE OC 8GB"]);
    says(`RTX 5060 за ${rub(value.price)}, ${pct(value.gain)} (${fps(r.now.score)} → ${fps(value.est.score)} кадров)`);
    says(`RTX 5050 за ${rub(cheap.price)}, ${pct(cheap.gain)} (${fps(r.now.score)} → ${fps(cheap.est.score)})`);
    // Предупреждения у карты: шина B450, объём как у GTX 1070, возраст блока питания.
    const notes = value.notes.map((n) => n.text).join(" ");
    assert.match(notes, /PCIe 3\.0 ×8/);
    assert.match(notes, /GTX 1070 в 2016 году/);
    assert.match(notes, /5–7 лет/);

    assert.equal(r.ceiling.socket, "AM4");
    assert.equal(r.ceiling.top.name, "Ryzen 7 5800X3D");
    assert.ok(r.ceiling.fpsGain < 0.05, "«почти ничего не даст» — кадры упираются в карту");
    says(`«Потолок платформы ${r.ceiling.socket}»: ${r.ceiling.top.name}, процессор быстрее на ${Math.round(r.ceiling.gain * 100)}%`);
  });

  test("2600 + 1060: кнопки бюджета в кадрах, на 76 000 ₽ — процессор вместе с картой", () => {
    const { pc } = pcFrom("ryzen 5 2600, gtx 1060 6gb, 16 гб ддр4, ssd, бп 600, b450");
    says("«ryzen 5 2600, gtx 1060 6gb, 16 гб ддр4, ssd, бп 600, b450»");
    const ladder = budgetLadder(cat, pc, { goal: "aaa1080" });
    assert.equal(ladder.framesMode, true, "на дальних ступеньках прирост больше +300 %");
    assert.ok(ladder.steps.some((s) => s.gain > 3));
    says(ladder.steps.slice(0, 3).map((s) => `«${rub(s.budget)} → ${fps(s.fps)} к/с»`).join(", "));

    const budget = ladder.steps[2].budget;
    const r = adviseUpgrade(cat, pc, { goal: "aaa1080", budget });
    says(`Сейчас ${fps(r.now.score)} кадров`, `Нажми «${rub(budget)}»`);
    const max = pick(r, "Максимум в бюджет");
    const value = pick(r, "Лучшее за свои деньги");
    const cheap = pick(r, "Если хочется подешевле");
    assert.deepEqual(names(max), ["Ryzen 5 5500", "ASRock AMD Radeon RX 9060 XT Challenger OC 16GB"]);
    assert.ok(max.notes.some((n) => /BIOS/.test(n.text)), "заметка про BIOS для B450");
    assert.ok(!max.items.some((i) => i.type === "motherboard"), "плату менять не нужно");
    says(`Ryzen 5 5500 + RX 9060 XT 16GB за ${rub(max.price)}, ${pct(max.gain)}`);
    assert.deepEqual(names(value), ["Palit GeForce RTX 5060 Dual 8GB"]);
    assert.deepEqual(names(cheap), ["GIGABYTE GeForce RTX 5050 WINDFORCE OC 8GB"]);
    says(`одна RTX 5060 за ${rub(value.price)}, ${pct(value.gain)}`, `RTX 5050 за ${rub(cheap.price)}, ${pct(cheap.gain)}`);
    // «Старый процессор не даёт карте раскрыться»: с 2600 RTX 5060 упирается в процессор во всех играх задачи.
    assert.ok(value.est.games.every((g) => g.cpuFps < g.gpuFps));
    says(`с RTX 5060 и 2600 ${fps(value.est.score)} кадров, а 5500 с картой сильнее — ${fps(max.est.score)}`);
    const vram = (o) => o.items.find((i) => i.type === "gpu").vram;
    assert.equal(vram(max), vram(value) * 2, "видеопамяти вдвое больше");
  });

  test("9800X3D + 5070 Ti в 2K: апгрейд не нужен; варианты — только если всё же хочется, и без «чуть дороже бюджета»", () => {
    const { pc } = pcFrom("9800x3d, 5070 ti, 32 гб ддр5, nvme, бп 850");
    const free = adviseUpgrade(cat, pc, { goal: "aaa1440", budget: 0 });
    assert.equal(free.enough, true);
    says(`${fps(free.now.score)} кадров при цели ${free.goal.targetFps}`, "бюджет «Не ограничен»");
    assert.match(source("public/js/screens/upgrade.js"), /Тратиться не нужно: апгрейд сейчас не окупается/);
    assert.equal(free.picks.length, 2);
    says(`«Если всё же хочется прибавить — ${free.picks.length} варианта»`);
    const cheap = pick(free, "Если хочется подешевле");
    const max = pick(free, "Максимум в бюджет");
    assert.deepEqual(names(cheap), ["Palit GeForce RTX 5080 GamingPro 16GB"]);
    assert.deepEqual(names(max), ["MSI GeForce RTX 5090 GAMING TRIO OC 32GB", "1STPLAYER NGDP Gold 1000W"]);
    says(`RTX 5080 за ${rub(cheap.price)} даст ${pct(cheap.gain)}`, `RTX 5090 с блоком на 1000 Вт за ${rub(max.price)} — ${pct(max.gain)}`);

    // Меньше первой ступеньки — вариантов нет, и сайт не тянет к покупке «чуть дороже бюджета» (раньше — RTX 5090 за 906 589 ₽).
    const first = budgetLadder(cat, pc, { goal: "aaa1440" }).steps[0].budget;
    says(`С бюджетом меньше ${rub(first)} вариантов нет совсем`);
    for (const budget of [52000, 76000, first - 1000]) {
      const r = adviseUpgrade(cat, pc, { goal: "aaa1440", budget });
      assert.equal(r.picks.length, 0, `бюджет ${budget}`);
      assert.equal(r.nearest, null, `бюджет ${budget}`);
    }
  });

  test("старый FX в киберспорте: «Максимум в бюджет» дороже новой сборки и не быстрее её — «выгоднее собрать новый»", () => {
    const { pc } = pcFrom("fx 8350, gtx 750 ti, 8 гб ddr3, hdd, бп 500");
    says("«fx 8350, gtx 750 ti, 8 гб ddr3, hdd, бп 500», задача «Киберспорт», бюджет «Не ограничен»");
    const r = adviseUpgrade(cat, pc, { goal: "esports", budget: 0 });
    const max = pick(r, "Максимум в бюджет");
    assert.ok(max.notes.some((n) => n.code === "NEW_BUILD"));
    assert.ok(max.items.some((i) => i.type === "gpu" && /RX 9070 GAMING/.test(i.name)));
    says(`новая платформа и RX 9070 за ${rub(max.price)}`, `(от ${rub(r.newBuild)})`);
  });
});

describe("сценарий показа, шаг 3: «Собрать новый»", () => {
  const goal = "aaa1080";
  const floor = budgetFloor(cat, { goal });
  const build = autoBuild(cat, { goal, budget: floor.suggest, platform: "any" });

  test("80 000 — не помещается: подсказка с минимумами и кнопка «Подобрать за 135 000 ₽»", () => {
    says("впиши 80 000", `от ${rub(floor.forGoal)}, самая дешёвая совместимая — от ${rub(floor.min)}`);
    const fail = autoBuild(cat, { goal, budget: 80000, platform: "any" });
    assert.ok(fail.error);
    assert.equal(fail.suggest, floor.suggest);
    says(`«Подобрать за ${rub(floor.suggest)}»`);
    // С пустым бюджетом кнопка собирает сразу на минимум «тянет задачу».
    const direct = autoBuild(cat, { goal, budget: floor.forGoal, platform: "any" });
    assert.equal(direct.total, floor.forGoal);
    assert.match(cat.get("gpu", direct.pick.gpu).name, /RTX 5050/);
    says(`сборка ровно на ${rub(direct.total)} (с RTX 5050)`);
  });

  test("сборка за 135 000 ₽: состав, сумма, остаток, 720 сочетаний", () => {
    const parts = Object.fromEntries(PART_TYPES.map((t) => [t, cat.get(t, build.pick[t])?.name]));
    assert.deepEqual(parts, {
      case: "ARDOR GAMING Crystal СМ2",
      motherboard: "GIGABYTE B550M AORUS ELITE",
      cpu: "Ryzen 5 5500",
      cooler: "DeepCool AK400 (155mm)",
      ram: "Corsair Vengeance LPX 32GB (2x16) DDR4-3600 CL18",
      gpu: "Acer Intel Arc B580 NITRO OC 12GB",
      storage: "Kingston NV2 1TB",
      psu: "Cougar GEX850 850W",
    });
    says(`— ${rub(build.total)}, осталось ${rub(floor.suggest - build.total)}, ${fps(build.estimate.score)} кадров`);
    says(`«Проверено ${build.tried.combos} сочетаний процессора и видеокарты, в бюджет поместились ${build.tried.inBudget}»`);
    assert.equal(cat.get("psu", build.pick.psu).tier, "B");
    assert.ok(build.reasons.some((x) => x.startsWith("Блок 850 Вт, тир B")));
    says("блок Cougar GEX850 850 Вт тира B");
  });

  test("память в сборке: две по 16, четыре по 8 дешевле всего на 700 ₽, DDR5 на 32 ГБ — почти 57 000", () => {
    const ram = cat.get("ram", build.pick.ram);
    assert.equal(ram.modules, 2);
    const four = cat.parts.ram.filter((x) => x.price && x.ddr === ram.ddr && x.sizeGb === ram.sizeGb && x.modules === 4).sort((a, b) => a.price - b.price)[0];
    says(`четыре по 8 дешевле всего на ${rub(ram.price - four.price)}`);
    const ddr5 = Math.min(...cat.parts.ram.filter((x) => x.price && x.ddr === "DDR5" && x.sizeGb === 32).map((x) => x.price));
    assert.equal(Math.ceil(ddr5 / 1000), 57);
    says("DDR5 на 32 ГБ сейчас стоит почти 57 000");
  });

  test("«почему так» честно про Arc со слабым процессором, и в «Что проверить» тот же совет", () => {
    const why = build.reasons.find((x) => x.startsWith("Процессор Ryzen 5 5500"));
    assert.equal(why, "Процессор Ryzen 5 5500: по прогнозу не тормозит видеокарту, но Arc с бюджетным процессором раскрывается не полностью.");
    says(`«${why.slice(0, -1)}»`);
    const mem = build.reasons.find((x) => x.startsWith("Память 32 ГБ и диск 1 ТБ"));
    says(`«${mem.split(", чем")[0]}»`);
    const res = validateBuild(cat, build.pick, { goal, budget: floor.suggest });
    assert.equal(res.status, "ok");
    assert.equal(res.stars, 5);
    assert.deepEqual(res.issues.map((i) => i.code), ["ARC_CPU_OVERHEAD"]);
    says(`«${res.issues[0].title}»`, "пять звёзд");
  });

  test("память к плате B550: DDR5 не выбрать, причина — «память не подходит к плате»", () => {
    const opts = { goal, budget: floor.suggest };
    const rated = cat.parts.ram.map((x) => rateCandidate(cat, build.pick, "ram", x.id, opts));
    const bad = rated.filter((x) => x.state === "bad");
    assert.ok(bad.length > 0 && bad.every((x) => x.reason.code === "RAM_TYPE"));
    assert.deepEqual([...new Set(cat.parts.ram.filter((x, i) => rated[i].state === "bad").map((x) => x.ddr))], ["DDR5"]);
    says(`«Показать и неподходящие (${bad.length}) — с причиной, почему нельзя»`, `«Не подойдёт: ${bad[0].reason.title.toLowerCase()}»`);
    says(`у памяти «${sortsFor("ram", getGoal(goal))[0].label}»`, `у кулеров «${sortsFor("cooler", getGoal(goal))[0].label}»`);
  });

  test("SFX-блок из тира E: «Есть риск», 4 звезды, переходник и денежная звезда", () => {
    const sfx = cat.parts.psu.find((p) => p.name === "1STPLAYER SFX 850W GOLD");
    assert.equal(sfx.tier, "E");
    const opts = { goal, budget: floor.suggest };
    assert.equal(rateCandidate(cat, build.pick, "psu", sfx.id, opts).state, "warn", "слот жёлтый, но выбрать можно");
    const res = validateBuild(cat, { ...build.pick, psu: sfx.id }, opts);
    assert.equal(res.status, "warn");
    assert.equal(res.stars, 4);
    const byCode = Object.fromEntries(res.issues.map((i) => [i.code, i]));
    for (const code of ["PSU_TIER_LOW", "CASE_PSU_ADAPTER", "BUDGET_OVER"]) assert.ok(byCode[code], code);
    says(`«${sfx.name}»`, `«${byCode.PSU_TIER_LOW.title}»`, `«${byCode.CASE_PSU_ADAPTER.title}»`, `бюджет превышен на ${rub(res.budget.over)}`);
  });
});

describe("сценарий показа, шаги 4–5: кабинет, отчёты, цены", () => {
  test("из «Новой» — только в работу или отмена, сразу в «Выдано» нельзя", () => {
    assert.deepEqual(REQUEST_FLOW.new, ["in_work", "cancelled"]);
    assert.match(source("public/js/screens/staff/requests.js"), /Нажмите ещё раз, чтобы отменить/);
    says("только «Взять в работу» и «Отменить заявку»", "«Нажмите ещё раз, чтобы отменить»");
  });

  test("прайс для показа: три цены, наверху подсвечен диск — подешевел в 40 раз", () => {
    const items = PART_TYPES.flatMap((t) => cat.parts[t].map((it) => ({ type: t, id: it.id, name: it.name, price: it.price })));
    const r = parsePriceCsv(decodeText(fs.readFileSync(path.join(ROOT, "docs/demo-prices.csv"))), items);
    assert.equal(r.changes.length, 3);
    says(`«Изменятся ${r.changes.length} цены»`, `«Применить: ${r.changes.length} цены»`);
    const disk = r.changes.find((c) => c.suspicious);
    assert.equal(disk.type, "storage");
    assert.equal(Math.round(disk.old / disk.price), 40);
    says(`«проверьте: ${percent(disk.price / disk.old - 1, { sign: true })}»`, "диск подешевел в 40 раз");
  });

  test("в таблице «где что лежит»: число правил и измеренная точность прогноза", () => {
    says(`${RULES.length} правил, по одному на проверку`);
    says(`видеокарты ≈${Math.round(cat.meta.gpuHoldoutError * 100)} %, процессоры ≈${Math.round(cat.meta.cpuHoldoutError * 100)} %`);
  });
});
