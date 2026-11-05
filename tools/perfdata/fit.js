// Данные модели кадров: из таблицы автора (docs/sources/perf-data.xlsx) — проверка и индексы видеокарт.
// Чистые функции без файлов: их проверяют тесты, а файлы читает tools/perf-data.js.
//
// Как считается индекс видеокарты. Из пар на листе «Пары» восстанавливаются графики обзоров:
// один график = один источник, игра, разрешение и пресет; в нём у каждой карты свои кадры.
// Дальше одна общая подгонка на каждое разрешение: log(кадры) = сила карты + масштаб графика.
// Масштаб графика вбирает всё, что общее для всех карт на нём: игру, пресет, стенд обзора.
// Сила карты — одна на все игры этого разрешения. RTX 4060 = 100.

/** Строки листа в объекты по заголовкам: { «Заголовок»: значение }. */
export function rowsOf(sheet) {
  if (!sheet?.length) return [];
  const head = sheet[0].cells;
  return sheet.slice(1).map(({ line, cells }) => {
    const o = { line };
    head.forEach((h, i) => (o[h] = cells[i] ?? ""));
    return o;
  });
}

/**
 * Добавляет к книге автора строки из TSV-файлов с теми же колонками (пары и источники из интернета,
 * docs/sources/perf-data-web*.tsv). Книгу автора не меняем: внешние данные лежат отдельно и видны как W-источники.
 */
export function withExtraRows(book, extra) {
  const out = { ...book };
  for (const [name, text] of Object.entries(extra)) {
    if (!text) continue;
    const lines = text.split(/\r?\n/).filter((l) => l.trim());
    const [head, ...rows] = lines.map((l) => l.split("\t"));
    const base = out[name] ?? [{ line: 1, cells: head }];
    const idx = head.map((h) => base[0].cells.indexOf(h));
    if (idx.includes(-1)) throw new Error(`лист «${name}»: в TSV колонка «${head[idx.indexOf(-1)]}», которой нет в книге`);
    out[name] = [...base, ...rows.map((cells, i) => {
      const c = Array(base[0].cells.length).fill("");
      cells.forEach((v, j) => (c[idx[j]] = v));
      return { line: `web ${i + 2}`, cells: c };
    })];
  }
  return out;
}

const num = (v) => {
  const n = Number(String(v ?? "").replace(",", ".").replace(/\s/g, ""));
  return Number.isFinite(n) ? n : null;
};

/** Пресет из заметки пары: «Пресет High (нативное разрешение); средн. FPS; …» → «High (нативное разрешение)». */
export function presetOf(note) {
  const first = String(note ?? "").split(";")[0].trim();
  return first.replace(/^Пресет\s+/i, "") || "—";
}

/** Растр, трассировка лучей или с апскейлом/генерацией — считаем отдельно, смешивать нельзя. */
export function renderKind(preset) {
  const p = String(preset).toLowerCase();
  if (/balanced|dlss|fsr|xess|апскейл|генерац/.test(p)) return "upscale";
  if (/rt выкл|rt off|без rt/.test(p)) return "raster";
  if (/\brt\b|трассировк|path/.test(p)) return "rt";
  return "raster";
}

/**
 * Проверка таблицы: модели есть в справочнике, у каждого числа есть источник, нет повторов и чисел-выбросов.
 * known — { gpu: Set(названий), cpu: Set(названий) }. Возвращает { errors, warnings, unknownModels }.
 */
export function checkBook(book, known) {
  const errors = [];
  const warnings = [];
  const sources = new Set(rowsOf(book["Источники"]).map((r) => r["Код"]).filter(Boolean));
  const unknown = new Map();
  const seen = new Map();
  for (const r of rowsOf(book["Пары"])) {
    const a = r["Деталь A"];
    const b = r["Деталь B"];
    if (!a && !b) continue;
    const kind = r["Что сравниваем"] === "процессоры" ? "cpu" : "gpu";
    for (const m of [a, b]) if (m && !known[kind].has(m)) unknown.set(m, (unknown.get(m) || 0) + 1);
    if (!sources.has(r["Источник"])) errors.push({ line: r.line, sheet: "Пары", text: `источник «${r["Источник"]}» не найден на листе «Источники»` });
    const fa = num(r["Кадры A"]);
    const fb = num(r["Кадры B"]);
    if (!(fa > 0) || !(fb > 0)) errors.push({ line: r.line, sheet: "Пары", text: "кадры A и B должны быть числами больше нуля" });
    else if (fa / fb > 10 || fb / fa > 10) warnings.push({ line: r.line, sheet: "Пары", text: `${a} и ${b} различаются больше чем в 10 раз (${fa} и ${fb}) — проверь` });
    const key = [a, b, r["Игра или «среднее»"], r["Разрешение"], r["Заметка"], r["Источник"]].join("|");
    if (seen.has(key)) warnings.push({ line: r.line, sheet: "Пары", text: `повтор строки ${seen.get(key)}` });
    else seen.set(key, r.line);
  }
  for (const r of rowsOf(book["Сцены"])) {
    for (const col of ["Источник кадров карты", "Источник кадров процессора"]) {
      if (r[col] && !sources.has(r[col])) errors.push({ line: r.line, sheet: "Сцены", text: `источник «${r[col]}» не найден на листе «Источники»` });
    }
  }
  return { errors, warnings, unknownModels: [...unknown].sort((x, y) => y[1] - x[1]) };
}

/**
 * Графики видеокарт из пар: [{ key, source, game, res, preset, kind, fps: Map(карта → кадры) }].
 * Без пар «упор в процессор» (там карты не различаются), без полос короче 10 кадров
 * и без сравнений «8 ГБ против 16 ГБ одной модели».
 */
export function gpuCharts(book, { minFps = 10 } = {}) {
  const charts = new Map();
  for (const r of rowsOf(book["Пары"])) {
    if (r["Что сравниваем"] !== "видеокарты") continue;
    const note = r["Заметка"] || "";
    if (/упор в процессор/i.test(note) || /^Сравнение \d+ ГБ против/i.test(note)) continue;
    const preset = presetOf(note);
    const key = [r["Источник"], r["Игра или «среднее»"], r["Разрешение"], preset].join("|");
    if (!charts.has(key)) {
      charts.set(key, { key, source: r["Источник"], game: r["Игра или «среднее»"], res: r["Разрешение"], preset, kind: renderKind(preset), fps: new Map() });
    }
    const c = charts.get(key);
    for (const [m, f] of [[r["Деталь A"], num(r["Кадры A"])], [r["Деталь B"], num(r["Кадры B"])]]) {
      if (m && f >= minFps) c.fps.set(m, f);
    }
  }
  return [...charts.values()].filter((c) => c.fps.size >= 2);
}

/**
 * Совместная подгонка: log(кадры) = a[карта] + b[график], a[опора] = log(100).
 * Поочерёдные средние (это и есть метод наименьших квадратов для такой модели). Возвращает
 * { index: Map(карта → { value, n, games, spread }), error } — error — средняя ошибка подгонки,
 * |кадры по подгонке / кадры в обзоре − 1|. Это ошибка на своих же данных, а не точность прогноза.
 */
export function fitIndex(charts, { ref = "GeForce RTX 4060", minCharts = 2, iterations = 200 } = {}) {
  // Карты, которые встречаются хотя бы на minCharts графиках, — остальные не связать со шкалой.
  const count = new Map();
  for (const c of charts) for (const m of c.fps.keys()) count.set(m, (count.get(m) || 0) + 1);
  let pts = [];
  for (const c of charts) {
    for (const [m, f] of c.fps) if (count.get(m) >= minCharts) pts.push({ m, c: c.key, game: c.game, y: Math.log(f) });
  }
  // Шкала держится на общих деталях: считаем только графики, связанные с опорой цепочкой общих деталей.
  // Остальные (например, обзор старых процессоров без 7500F и без моста) отдаём в unlinked — их не к чему привязать.
  const linked = new Set([ref]);
  const chartCards = new Map();
  for (const p of pts) {
    if (!chartCards.has(p.c)) chartCards.set(p.c, new Set());
    chartCards.get(p.c).add(p.m);
  }
  for (let grew = true; grew; ) {
    grew = false;
    for (const set of chartCards.values()) {
      if ([...set].some((m) => linked.has(m)) && [...set].some((m) => !linked.has(m))) {
        for (const m of set) linked.add(m);
        grew = true;
      }
    }
  }
  const unlinked = [...new Set(pts.map((p) => p.m))].filter((m) => !linked.has(m));
  pts = pts.filter((p) => linked.has(p.m));
  const cards = [...new Set(pts.map((p) => p.m))];
  if (!cards.includes(ref)) return { index: new Map(), error: null, missingRef: true, unlinked };
  const a = new Map(cards.map((m) => [m, 0]));
  const b = new Map();
  const byCard = new Map(cards.map((m) => [m, []]));
  const byChart = new Map();
  for (const p of pts) {
    byCard.get(p.m).push(p);
    if (!byChart.has(p.c)) byChart.set(p.c, []);
    byChart.get(p.c).push(p);
  }
  for (let it = 0; it < iterations; it++) {
    for (const [k, list] of byChart) b.set(k, list.reduce((s, p) => s + p.y - a.get(p.m), 0) / list.length);
    for (const [m, list] of byCard) a.set(m, list.reduce((s, p) => s + p.y - b.get(p.c), 0) / list.length);
    const shift = Math.log(100) - a.get(ref);
    for (const m of cards) a.set(m, a.get(m) + shift);
  }
  let errSum = 0;
  const index = new Map();
  for (const [m, list] of byCard) {
    const res = list.map((p) => p.y - a.get(m) - b.get(p.c));
    const sd = Math.sqrt(res.reduce((s, r) => s + r * r, 0) / Math.max(1, res.length - 1));
    index.set(m, { value: Math.exp(a.get(m)), n: list.length, games: new Set(list.map((p) => p.game)).size, spread: res.length > 1 ? Math.exp(sd) - 1 : null });
    for (const r of res) errSum += Math.abs(Math.exp(r) - 1);
  }
  return { index, error: pts.length ? errSum / pts.length : null, unlinked };
}

/** Индексы по разрешениям для растра и общий для трассировки лучей. */
export function gpuIndices(book, opts = {}) {
  const charts = gpuCharts(book, opts);
  const out = {};
  for (const res of ["1080p", "1440p", "2160p"]) out[res] = fitIndex(charts.filter((c) => c.kind === "raster" && c.res === res), opts);
  out.rt = fitIndex(charts.filter((c) => c.kind === "rt"), opts);
  out.charts = charts.length;
  return out;
}

/**
 * Честная проверка индекса: подгонка без отложенных источников, затем прогноз на их графиках.
 * На отложенном графике масштаб неизвестен, поэтому сравниваем отношения внутри графика:
 * для каждой пары карт — индекс A / индекс B против кадры A / кадры B. Возвращает
 * { pairs, error, median, worst: [...] } по растру всех разрешений.
 */
export function holdoutCheck(book, holdout, opts = {}) {
  const hold = new Set(holdout);
  const charts = gpuCharts(book, opts).filter((c) => c.kind === "raster");
  const errs = [];
  for (const res of ["1080p", "1440p", "2160p"]) {
    const { index } = fitIndex(charts.filter((c) => c.res === res && !hold.has(c.source)), opts);
    for (const c of charts.filter((c) => c.res === res && hold.has(c.source))) {
      const cards = [...c.fps.keys()].filter((m) => index.has(m));
      for (let i = 0; i < cards.length; i++) {
        for (let j = i + 1; j < cards.length; j++) {
          const [x, y] = [cards[i], cards[j]];
          const pred = index.get(x).value / index.get(y).value;
          const real = c.fps.get(x) / c.fps.get(y);
          errs.push({ err: Math.abs(pred / real - 1), x, y, game: c.game, res, preset: c.preset, pred, real });
        }
      }
    }
  }
  const sorted = errs.map((e) => e.err).sort((a, b) => a - b);
  return {
    pairs: errs.length,
    error: errs.length ? sorted.reduce((s, e) => s + e, 0) / errs.length : null,
    median: errs.length ? sorted[Math.floor(sorted.length / 2)] : null,
    within15: errs.length ? errs.filter((e) => e.err <= 0.15).length / errs.length : null,
    worst: errs.sort((a, b) => b.err - a.err).slice(0, 10),
  };
}


// ---------------------------------------------------------------- процессоры

/** Класс игры с листа «Типы игр»: A — упор в процессор (старый движок, сотни кадров), B — обычная. */
export function gameClasses(book) {
  const out = new Map();
  for (const r of rowsOf(book["Типы игр"])) if (r["Игра"]) out.set(r["Игра"], /^\s*A\b/.test(r["Класс"] || "") ? "A" : "B");
  return out;
}

/**
 * Обзоры процессоров, которые не идут в индекс, и почему. Решение автора данных, а не подгонки:
 * выбросы по самим цифрам здесь не убираем.
 */
export const CPU_EXCLUDED = new Map([
  ["S16", "ранний тест 7800X3D: у AM5 ещё не было нормального BIOS, AMD в нём занижены (автор, 05.11.2026)"],
]);

/**
 * Графики процессоров из пар. Ключ графика — источник, игра, разрешение и начало заметки
 * («График 3. Low, …»). Эмуляторы (RPCS3) не берём: там свой, ни на что не похожий упор.
 */
export function cpuCharts(book, { exclude = CPU_EXCLUDED } = {}) {
  const cls = gameClasses(book);
  const charts = new Map();
  for (const r of rowsOf(book["Пары"])) {
    if (r["Что сравниваем"] !== "процессоры" || exclude.has(r["Источник"])) continue;
    const game = r["Игра или «среднее»"];
    if (/rpcs3|эмулятор/i.test(game)) continue;
    const preset = presetOf(r["Заметка"]);
    const key = [r["Источник"], game, r["Разрешение"], preset].join("|");
    if (!charts.has(key)) charts.set(key, { key, source: r["Источник"], game, res: r["Разрешение"], preset, cls: cls.get(game) || "B", fps: new Map() });
    const c = charts.get(key);
    const note = r["Заметка"] || "";
    for (const [side, m, f] of [["A", r["Деталь A"], num(r["Кадры A"])], ["B", r["Деталь B"], num(r["Кадры B"])]]) {
      if (m && f > 0) c.fps.set(withMemory(m, new RegExp(`\\b${side}: (DDR\\d)`).exec(note)?.[1]), f);
    }
  }
  return [...charts.values()].filter((c) => c.fps.size >= 2);
}

/**
 * Intel 12–14 поколения ставят и с DDR4, и с DDR5, а в играх разница заметная (14600KF: ~106 против ~127).
 * Такой процессор на DDR4 считаем отдельной позицией «… (DDR4)», чтобы не смешивать две разные сборки.
 */
export function withMemory(name, ddr) {
  return ddr === "DDR4" && /^Core i[3579]-1[234]\d{3}/.test(name) ? `${name} (DDR4)` : name;
}

/** Игровой индекс процессора по классам игр, Ryzen 5 7500F = 100. */
export function cpuIndices(book, opts = {}) {
  const charts = cpuCharts(book, opts);
  const o = { ref: "Ryzen 5 7500F", minCharts: 1, ...opts };
  return { A: fitIndex(charts.filter((c) => c.cls === "A"), o), B: fitIndex(charts.filter((c) => c.cls === "B"), o), charts: charts.length };
}

/** Честная проверка для процессоров: обзор откладывается целиком, как у видеокарт. */
export function cpuHoldout(book, holdout, opts = {}) {
  const hold = new Set(holdout);
  const charts = cpuCharts(book, opts);
  const o = { ref: "Ryzen 5 7500F", minCharts: 1, ...opts };
  const errs = [];
  for (const cls of ["A", "B"]) {
    const { index } = fitIndex(charts.filter((c) => c.cls === cls && !hold.has(c.source)), o);
    for (const c of charts.filter((c) => c.cls === cls && hold.has(c.source))) {
      const cards = [...c.fps.keys()].filter((m) => index.has(m));
      for (let i = 0; i < cards.length; i++) for (let j = i + 1; j < cards.length; j++) {
        const pred = index.get(cards[i]).value / index.get(cards[j]).value;
        const real = c.fps.get(cards[i]) / c.fps.get(cards[j]);
        errs.push(Math.abs(pred / real - 1));
      }
    }
  }
  errs.sort((a, b) => a - b);
  return { pairs: errs.length, error: errs.length ? errs.reduce((s, e) => s + e, 0) / errs.length : null, median: errs.length ? errs[Math.floor(errs.length / 2)] : null };
}

/**
 * Семейство процессора для сдвига шкалы: у процессора без замеров индекс по однопотоку умножается
 * на медиану «замер / однопоток» у измеренных процессоров того же семейства (одна архитектура и класс).
 * null — семейства нет или оно своё (Core Ultra, Ryzen 8000, старые Ryzen): индекс не трогаем.
 */
export function cpuFamily(name) {
  const n = String(name);
  if (/^Ryzen \d 9\d{3}X3D/.test(n)) return "Zen 5 X3D";
  if (/^Ryzen \d 7\d{3}X3D/.test(n)) return "Zen 4 X3D";
  if (/^Ryzen \d 5\d{3}X3D/.test(n)) return "Zen 3 X3D";
  if (/^Ryzen \d 9\d{3}/.test(n)) return "Zen 5";
  if (/^Ryzen \d 7\d{3}/.test(n)) return "Zen 4";
  if (/^Ryzen \d 5\d{3}/.test(n)) return "Zen 3";
  if (/^Ryzen \d 3\d{3}X?$/.test(n)) return "Zen 2";
  // Полный кристалл Raptor Lake — i7, i9 и i5 K; младшие i5 и i3 13–14 поколения — на меньшем кристалле.
  if (/^Core i[79]-1[34]\d{3}/.test(n) || /^Core i5-1[34]\d{3}KF?$/.test(n)) return "Raptor Lake";
  if (/^Core i[35]-1[34]\d{3}/.test(n)) return "Raptor Lake i3/i5";
  if (/^Core i\d-12\d{3}/.test(n)) return "Alder Lake";
  return null;
}

/** Медиана «замер / однопоток» по семействам. measured: Map(имя → замер), st: Map(имя → индекс по однопотоку). */
export function familyShift(measured, st) {
  const by = new Map();
  for (const [name, v] of measured) {
    const f = cpuFamily(name);
    const base = st.get(name);
    if (!f || !base) continue;
    if (!by.has(f)) by.set(f, []);
    by.get(f).push(v / base);
  }
  const out = new Map();
  for (const [f, list] of by) {
    list.sort((a, b) => a - b);
    const m = list.length % 2 ? list[(list.length - 1) / 2] : (list[list.length / 2 - 1] + list[list.length / 2]) / 2;
    out.set(f, { shift: m, n: list.length });
  }
  return out;
}
