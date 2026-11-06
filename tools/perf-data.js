// Данные модели кадров из таблицы автора → проверка, индексы видеокарт по разрешениям, честная проверка.
//
//   node tools/perf-data.js [файл.xlsx]               отчёт docs/sources/perf-data-report.md
//   node tools/perf-data.js [файл.xlsx] --migration   ещё и миграция индексов видеокарт по разрешениям
//
// По умолчанию файл — docs/sources/perf-data.xlsx. Справочник меняет только миграция
// (после неё — npm run db:migrate), сам отчёт ничего не трогает.
import fs from "node:fs";
import path from "node:path";
import { PROJECT_ROOT } from "../server/lib/sqlite.js";
import { loadCatalog } from "../server/lib/catalog.js";
import { readXlsxSheets } from "../public/js/engine/xlsx.js";
import { checkBook, gpuIndices, holdoutCheck, rowsOf, cpuIndices, cpuHoldout, CPU_EXCLUDED, withExtraRows, cpuFamily, familyShift } from "./perfdata/fit.js";

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith("--")) || path.join(PROJECT_ROOT, "docs/sources/perf-data.xlsx");
const wantMigration = args.includes("--migration");
const MIGRATION = path.join(PROJECT_ROOT, "db/migrations/014_gpu_perf_by_resolution.sql");
const CPU_MIGRATION = path.join(PROJECT_ROOT, "db/migrations/015_cpu_game_by_class.sql");
// Процессор получает измеренный индекс класса игр, если на него не меньше трёх замеров (решение автора 05.11.2026).
const MIN_CPU_N = 3;
// В справочник идут только индексы с опорой на несколько замеров и игр; остальные карты остаются на старом индексе.
const MIN_N = 4;
const MIN_GAMES = 2;
const out = path.join(PROJECT_ROOT, "docs/sources/perf-data-report.md");
const pct = (x, d = 1) => (x == null ? "—" : `${(x * 100).toFixed(d).replace(".", ",")} %`);
const signed = (x) => (x == null ? "—" : `${x > 0 ? "+" : ""}${Math.round(x * 100)} %`);

// Пары из интернета (W-источники) лежат рядом отдельными TSV и добавляются к книге автора.
const web = (f) => (fs.existsSync(path.join(PROJECT_ROOT, "docs/sources", f)) ? fs.readFileSync(path.join(PROJECT_ROOT, "docs/sources", f), "utf8") : null);
const book = withExtraRows(await readXlsxSheets(fs.readFileSync(file)), { Источники: web("perf-data-web-sources.tsv"), Пары: web("perf-data-web.tsv") });
const cat = await loadCatalog(path.join(PROJECT_ROOT, "public/data/pcparts.db"));
const known = { gpu: new Set(cat.gpuModelList.map((m) => m.name)), cpu: new Set([...cat.cpuAll].map((c) => c.name)) };
const current = new Map(cat.gpuModelList.map((m) => [m.name, m.perf]));

const check = checkBook(book, known);
const idx = gpuIndices(book);
const sources = rowsOf(book["Источники"]).filter((r) => r["Код"]);
const gpuSources = [...new Set(rowsOf(book["Пары"]).filter((r) => r["Что сравниваем"] === "видеокарты").map((r) => r["Источник"]))]
  .filter((s) => idx.charts && s !== "S10");
const hold = gpuSources.map((s) => ({ s, name: sources.find((x) => x["Код"] === s)?.["Название обзора"] ?? s, ...holdoutCheck(book, [s]) })).filter((h) => h.pairs);

const L = [];
L.push(`# Данные модели кадров: отчёт`, "");
L.push(`Собрано командой \`node tools/perf-data.js\` из \`${path.relative(PROJECT_ROOT, file)}\`. Справочник сайта этот отчёт не меняет.`, "");
L.push(`## Проверка таблицы`, "");
L.push(`- Источников: ${sources.length}. Графиков видеокарт восстановлено из пар: ${idx.charts}.`);
L.push(`- Ошибок: ${check.errors.length}. Предупреждений: ${check.warnings.length}.`);
if (check.unknownModels.length) L.push(`- Нет в справочнике (нужны характеристики): ${check.unknownModels.map(([m, n]) => `${m} (${n})`).join(", ")}.`);
for (const e of check.errors.slice(0, 30)) L.push(`  - ошибка, лист «${e.sheet}», строка ${e.line}: ${e.text}`);
for (const w of check.warnings.slice(0, 30)) L.push(`  - лист «${w.sheet}», строка ${w.line}: ${w.text}`);
L.push("");
L.push(`## Индексы видеокарт по разрешениям (RTX 4060 = 100)`, "");
L.push(`Одна общая подгонка на разрешение: log(кадры) = сила карты + масштаб графика. Растр без апскейла; без пар с упором в процессор, полос короче 10 кадров и сравнений «8 против 16 ГБ».`);
L.push(`Средняя ошибка подгонки (на своих же данных, это не точность прогноза): 1080p ${pct(idx["1080p"].error)}, 1440p ${pct(idx["1440p"].error)}, 4K ${pct(idx["2160p"].error)}, RT ${pct(idx.rt.error)}.`, "");
L.push(`| Видеокарта | 1080p | 1440p | 4K | RT | Сейчас в модели | 1440p к модели | Замеров 1440p | Игр | Разброс |`);
L.push(`|---|---|---|---|---|---|---|---|---|---|`);
const names = [...new Set(["1080p", "1440p", "2160p"].flatMap((r) => [...idx[r].index.keys()]))];
names.sort((a, b) => (idx["1440p"].index.get(b)?.value ?? 0) - (idx["1440p"].index.get(a)?.value ?? 0));
for (const n of names) {
  const v = (r) => idx[r].index.get(n);
  const r1440 = v("1440p");
  const cur = current.get(n);
  L.push(`| ${n} | ${v("1080p") ? Math.round(v("1080p").value) : "—"} | ${r1440 ? Math.round(r1440.value) : "—"} | ${v("2160p") ? Math.round(v("2160p").value) : "—"} | ${idx.rt.index.get(n) ? Math.round(idx.rt.index.get(n).value) : "—"} | ${cur ?? "—"} | ${r1440 && cur ? signed(r1440.value / cur - 1) : "—"} | ${r1440?.n ?? "—"} | ${r1440?.games ?? "—"} | ${r1440?.spread != null ? pct(r1440.spread, 0) : "—"} |`);
}
L.push("");
L.push(`## Честная проверка: игра, которую подгонка не видела`, "");
L.push(`По очереди убираем один обзор (одну игру) целиком, подгоняем индексы на остальных и предсказываем соотношения карт в убранной: индекс A / индекс B против кадров A / кадров B на каждом её графике.`, "");
L.push(`| Отложено | Пар карт | Средняя ошибка | Медиана | В пределах 15 % |`);
L.push(`|---|---|---|---|---|`);
for (const h of hold) L.push(`| ${h.s} — ${h.name} | ${h.pairs} | ${pct(h.error)} | ${pct(h.median)} | ${pct(h.within15, 0)} |`);
const all = hold.flatMap((h) => Array(h.pairs).fill(h.error));
if (all.length) L.push("", `Среднее по всем отложенным играм: **${pct(all.reduce((s, e) => s + e, 0) / all.length)}**. Это ошибка только индекса видеокарт; процессор и калибровка сцен добавят свою.`);
L.push("");
// ---------------------------------------------------------------- процессоры
const cpuIdx = cpuIndices(book);
const curCpu = new Map([...cat.cpuAll].map((c) => [c.name, c.gameIndex]));
const cpuSources = [...new Set(rowsOf(book["Пары"]).filter((r) => r["Что сравниваем"] === "процессоры" && !CPU_EXCLUDED.has(r["Источник"])).map((r) => r["Источник"]))];
const cpuHold = cpuSources.map((s) => ({ s, ...cpuHoldout(book, [s]) })).filter((h) => h.pairs);
L.push(`## Игровой индекс процессоров по классам игр (Ryzen 5 7500F = 100)`, "");
L.push(`Класс A — игры с упором в процессор на старом движке (CS2 и подобные), класс B — обычные; класс берётся с листа «Типы игр». Средние кадры в режиме упора в процессор (у автора 1080p, у ComputerBase 720p), эмуляторы не учитываются. W-источники — из интернета, файлы docs/sources/perf-data-web*.tsv. Intel 12–14 поколения на DDR4 — отдельной строкой «(DDR4)».`);
L.push(`Графиков: ${cpuIdx.charts}. Ошибка подгонки: класс A ${pct(cpuIdx.A.error)}, класс B ${pct(cpuIdx.B.error)}.`);
for (const [s, why] of CPU_EXCLUDED) L.push(`Не учитывается ${s}: ${why}.`);
for (const cls of ["A", "B"]) {
  const unl = cpuIdx[cls].unlinked || [];
  if (unl.length) L.push(`Класс ${cls}: не связаны с 7500F (нужен график, где они рядом с 7500F или с процессором, который с ним связан): ${unl.join(", ")}.`);
}
L.push("", `| Процессор | Класс B | Замеров B | Класс A | Замеров A | A / B | Сейчас в модели |`, `|---|---|---|---|---|---|---|`);
const cpuNames = [...new Set([...cpuIdx.B.index.keys(), ...cpuIdx.A.index.keys()])]
  .sort((a, b) => (cpuIdx.B.index.get(b)?.value ?? cpuIdx.A.index.get(b)?.value ?? 0) - (cpuIdx.B.index.get(a)?.value ?? cpuIdx.A.index.get(a)?.value ?? 0));
for (const n of cpuNames) {
  const a = cpuIdx.A.index.get(n);
  const b = cpuIdx.B.index.get(n);
  const cur = curCpu.get(n);
  L.push(`| ${n} | ${b ? Math.round(b.value) : "—"} | ${b?.n ?? "—"} | ${a ? Math.round(a.value) : "—"} | ${a?.n ?? "—"} | ${a && b ? (a.value / b.value).toFixed(2).replace(".", ",") : "—"} | ${cur != null ? Math.round(cur) : "нет в справочнике"} |`);
}
L.push("", `Честная проверка (обзор убран из подгонки целиком): ${cpuHold.map((h) => `${h.s} ${pct(h.error)} (${h.pairs} пар)`).join(", ")}.`, "");

fs.writeFileSync(out, L.join("\n"));

if (wantMigration) {
  const byName = new Map(cat.gpuModelList.map((m) => [m.name, m]));
  const usable = (r, n) => {
    const v = idx[r].index.get(n);
    return v && v.n >= MIN_N && v.games >= MIN_GAMES ? Math.round(v.value * 10) / 10 : null;
  };
  const rows = [];
  for (const [name, m] of byName) {
    const v1080 = usable("1080p", name);
    const v1440 = usable("1440p", name);
    if (v1080 != null || v1440 != null) rows.push({ id: m.id, name, v1080, v1440 });
  }
  rows.sort((a, b) => (b.v1440 ?? b.v1080) - (a.v1440 ?? a.v1080));
  const meanHold = all.length ? all.reduce((s, e) => s + e, 0) / all.length : null;
  const srcList = sources.filter((s) => gpuSources.includes(s["Код"])).map((s) => `--   ${s["Код"]} ${s["Название обзора"]} — ${s["Ссылка"]}`);
  const sql = [
    "-- 014_gpu_perf_by_resolution.sql",
    "-- Индекс видеокарты отдельно для 1080p и 1440p вместо одного числа на все разрешения (план наполнения данных, шаг 3).",
    "-- Сгенерировано командой: node tools/perf-data.js --migration — из таблицы автора docs/sources/perf-data.xlsx.",
    "-- Метод: из пар восстановлены графики обзоров, на каждое разрешение одна подгонка log(кадры) = сила карты + масштаб графика,",
    "--   RTX 4060 = 100; растр без апскейла, без пар с упором в процессор и полос короче 10 кадров.",
    `-- В справочник идут индексы, у которых не меньше ${MIN_N} замеров из ${MIN_GAMES}+ игр; у остальных карт остаётся perf_index.`,
    "-- 4K не переносим: опорная RTX 4060 (8 ГБ) в 4K упирается в видеопамять и завышает индексы остальных.",
    `-- Проверка на отложенной игре (обзор убран целиком из подгонки): средняя ошибка ${meanHold == null ? "—" : (meanHold * 100).toFixed(1).replace(".", ",")} %.`,
    "-- perf_index (общий: сортировка, «быстрее ли карта») — теперь 1440p там, где он есть.",
    "-- Источники:",
    ...srcList,
    "",
    "ALTER TABLE gpu_model ADD COLUMN perf_1080 REAL;",
    "ALTER TABLE gpu_model ADD COLUMN perf_1440 REAL;",
    "",
    ...rows.map((r) => `UPDATE gpu_model SET perf_1080 = ${r.v1080 ?? "NULL"}, perf_1440 = ${r.v1440 ?? "NULL"}${r.v1440 != null ? `, perf_index = ${r.v1440}` : ""}, verify = 0 WHERE id = '${r.id}'; -- ${r.name}`),
    "",
    `INSERT OR REPLACE INTO meta (key, value) VALUES ('gpu_perf_source', 'Обзоры видеокарт в играх (${gpuSources.length} источников, docs/sources/perf-data.xlsx), RTX 4060 = 100, отдельно 1080p и 1440p');`,
    "INSERT OR REPLACE INTO meta (key, value) VALUES ('gpu_perf_as_of', '" + new Date().toISOString().slice(0, 10) + "');",
    meanHold == null ? "" : `INSERT OR REPLACE INTO meta (key, value) VALUES ('gpu_perf_holdout_error', '${meanHold.toFixed(3)}');`,
    "",
  ].join("\n");
  fs.writeFileSync(MIGRATION, sql);
  console.log(`Миграция: ${path.relative(PROJECT_ROOT, MIGRATION)} — ${rows.length} карт. Применить: npm run db:migrate`);

  // ---- процессоры: индекс по классам игр
  const cpuNamesInCat = new Set([...cat.cpuAll].map((c) => c.name));
  const byCpu = new Map();
  for (const cls of ["A", "B"]) {
    for (const [name, v] of cpuIdx[cls].index) {
      if (v.n < MIN_CPU_N) continue;
      const ddr4 = name.endsWith(" (DDR4)");
      const base = ddr4 ? name.slice(0, -7) : name;
      if (!cpuNamesInCat.has(base) || base === "Ryzen 5 7500F") continue;
      if (!byCpu.has(base)) byCpu.set(base, {});
      byCpu.get(base)[`game_${cls.toLowerCase()}${ddr4 ? "_ddr4" : ""}`] = Math.round(v.value * 10) / 10;
    }
  }
  // Сдвиг семейства: процессоры без замера в обычных играх получают однопоток × медиану «замер / однопоток» братьев.
  const stIdx = new Map([...cat.cpuAll].map((c) => [c.name, c.gameIndexSt]));
  const measuredB = new Map([...byCpu].filter(([, v]) => v.game_b != null).map(([n, v]) => [n, v.game_b]));
  measuredB.set("Ryzen 5 7500F", 100);
  const measuredA = new Map([...byCpu].filter(([, v]) => v.game_a != null).map(([n, v]) => [n, v.game_a]));
  measuredA.set("Ryzen 5 7500F", 100);
  const shifts = familyShift(measuredB, stIdx);
  const shiftsA = familyShift(measuredA, stIdx);
  const familyRows = [];
  for (const c of cat.cpuAll) {
    if (!c.gameIndexSt || c.name === "Ryzen 5 7500F") continue;
    const fam = cpuFamily(c.name);
    // 16 МБ L3 у Zen 3 (5500, 5600G, 5700G) автор мерил против 5600 (тест 4) — якорь только он, не медиана семейства.
    const anchor = c.cacheClass === "small16" && measuredB.has("Ryzen 5 5600") && stIdx.get("Ryzen 5 5600")
      ? { shift: measuredB.get("Ryzen 5 5600") / stIdx.get("Ryzen 5 5600") } : null;
    const b = !measuredB.has(c.name) && (anchor || shifts.get(fam));
    const a = !measuredA.has(c.name) && shiftsA.get(fam);
    const set = [];
    if (b) set.push(`game_b_family = ${Math.round(c.gameIndexSt * b.shift * 10) / 10}`);
    if (a) set.push(`game_a_family = ${Math.round(c.gameIndexSt * a.shift * 10) / 10}`);
    if (set.length) familyRows.push({ id: c.id, name: c.name, set: set.join(", "), fam: anchor ? `${fam}, 16 МБ L3 — якорь Ryzen 5 5600 (тест 4)` : fam });
  }
  const ex14600 = byCpu.get("Core i5-14600KF");
  const cpuRows = [...byCpu].sort((a, b) => (b[1].game_b ?? b[1].game_a ?? 0) - (a[1].game_b ?? a[1].game_a ?? 0));
  const cpuAllHold = cpuHold.flatMap((h) => Array(h.pairs).fill(h.error));
  const cpuMean = cpuAllHold.length ? cpuAllHold.reduce((s, e) => s + e, 0) / cpuAllHold.length : null;
  const cpuSrc = sources.filter((s) => cpuSources.includes(s["Код"])).map((s) => `--   ${s["Код"]} ${s["Название обзора"]}${s["Ссылка"] ? ` — ${s["Ссылка"]}` : ""}`);
  const cpuSql = [
    "-- 015_cpu_game_by_class.sql",
    "-- Игровой индекс процессора из обзоров, отдельно для двух классов игр (Ryzen 5 7500F = 100).",
    "-- Сгенерировано командой: node tools/perf-data.js --migration — из docs/sources/perf-data.xlsx и docs/sources/perf-data-web*.tsv.",
    "-- Класс A — старый движок с упором в процессор (CS2): X3D здесь сильнее, гибридные Intel слабее.",
    "-- Класс B — обычные игры (Cyberpunk, S.T.A.L.K.E.R. 2, Forza). Класс игры — game.cpu_class.",
    "-- Метод тот же, что у видеокарт: log(кадры) = сила процессора + масштаб графика, только графики с упором в процессор.",
    `-- В справочник идут индексы, у которых не меньше ${MIN_CPU_N} замеров; у остальных процессоров остаётся индекс по однопотоку PassMark.`,
    // Пример в шапке — из тех же данных, а не числом в тексте: прежние «106 против 127» устарели после W2–W5.
    `-- Intel 12–14 поколения на DDR4 — отдельные колонки *_ddr4${ex14600?.game_b && ex14600?.game_b_ddr4 ? ` (14600KF в обычных играх: ${String(ex14600.game_b_ddr4).replace(".", ",")} на DDR4 против ${String(ex14600.game_b).replace(".", ",")} на DDR5)` : ""}.`,
    ...[...CPU_EXCLUDED].map(([s, why]) => `-- Не учитывается ${s}: ${why}.`),
    `-- Проверка (обзор убран из подгонки целиком): средняя ошибка ${cpuMean == null ? "—" : (cpuMean * 100).toFixed(1).replace(".", ",")} %.`,
    "-- Источники:",
    ...cpuSrc,
    "",
    "ALTER TABLE cpu ADD COLUMN game_a REAL;",
    "ALTER TABLE cpu ADD COLUMN game_b REAL;",
    "ALTER TABLE cpu ADD COLUMN game_a_ddr4 REAL;",
    "ALTER TABLE cpu ADD COLUMN game_b_ddr4 REAL;",
    "ALTER TABLE cpu ADD COLUMN game_a_family REAL; -- без своих замеров: однопоток × сдвиг семейства по замерам",
    "ALTER TABLE cpu ADD COLUMN game_b_family REAL;",
    "ALTER TABLE game ADD COLUMN cpu_class TEXT; -- 'A' — упор в процессор на старом движке, 'B' — обычная игра",
    "",
    "UPDATE game SET cpu_class = CASE WHEN id LIKE 'cs2@%' THEN 'A' ELSE 'B' END;",
    "",
    ...cpuRows.map(([name, v]) => `UPDATE cpu SET ${["game_a", "game_b", "game_a_ddr4", "game_b_ddr4"].filter((k) => v[k] != null).map((k) => `${k} = ${v[k]}`).join(", ")} WHERE name = '${name}';`),
    "",
    "-- Сдвиг семейства (медиана «обзоры / однопоток» у измеренных; 7500F = 100 входит в Zen 4):",
    ...[...shifts].map(([f, v]) => `--   ${f}: обычные игры × ${v.shift.toFixed(3).replace(".", ",")} (${v.n} изм.)${shiftsA.get(f) ? `, CS2 × ${shiftsA.get(f).shift.toFixed(3).replace(".", ",")} (${shiftsA.get(f).n} изм.)` : ""}`),
    ...familyRows.map((r) => `UPDATE cpu SET ${r.set} WHERE id = '${r.id}'; -- ${r.name}, ${r.fam}`),
    "",
    `INSERT OR REPLACE INTO meta (key, value) VALUES ('cpu_perf_source', 'Обзоры процессоров в играх (${cpuSources.length} источников), Ryzen 5 7500F = 100, классы игр A и B');`,
    "INSERT OR REPLACE INTO meta (key, value) VALUES ('cpu_perf_as_of', '" + new Date().toISOString().slice(0, 10) + "');",
    cpuMean == null ? "" : `INSERT OR REPLACE INTO meta (key, value) VALUES ('cpu_perf_holdout_error', '${cpuMean.toFixed(3)}');`,
    "",
  ].join("\n");
  fs.writeFileSync(CPU_MIGRATION, cpuSql);
  console.log(`Миграция: ${path.relative(PROJECT_ROOT, CPU_MIGRATION)} — ${cpuRows.length} процессоров.`);
}

console.log(`Отчёт: ${path.relative(PROJECT_ROOT, out)}`);
console.log(`Ошибок: ${check.errors.length}, предупреждений: ${check.warnings.length}, нет в справочнике: ${check.unknownModels.length}.`);
console.log(`Индексов: 1080p ${idx["1080p"].index.size}, 1440p ${idx["1440p"].index.size}, 4K ${idx["2160p"].index.size}, RT ${idx.rt.index.size}.`);
if (all.length) console.log(`Ошибка на отложенной игре: ${hold.map((h) => `${h.s} ${pct(h.error)}`).join(", ")}.`);
process.exitCode = check.errors.length ? 1 : 0;
