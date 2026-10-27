// Цены DNS → прайс для кабинета. Чистые функции без файлов: их проверяют тесты,
// а файлы читает и пишет tools/dns-prices.js.
import { parseCsv, parsePrice } from "../../public/js/engine/priceCsv.js";
import { PART_TITLES } from "../../public/js/engine/constants.js";

/** Изменение цены больше этого — просим глянуть глазами (часто значит «ссылка не на тот товар»). */
export const JUMP = 0.3;
/** Ниже этой похожести вариант не подставляем, только показываем. */
export const MIN_SCORE = 0.85;

// ---------------------------------------------------------------- CSV букмарклета и карты

function columns(head, wanted) {
  const cols = {};
  head.forEach((c, i) => {
    const k = c.toLowerCase();
    for (const [key, re] of Object.entries(wanted)) if (cols[key] === undefined && re.test(k)) cols[key] = i;
  });
  return cols;
}

/**
 * Файлы букмарклета → строки DNS по коду. Если код встретился в нескольких файлах,
 * остаётся самая свежая строка (по полю «когда»).
 */
export function readDnsRows(texts) {
  const byCode = new Map();
  for (const text of texts) {
    const rows = parseCsv(text);
    if (!rows.length) continue;
    const c = columns(rows[0].cells, { code: /^код/, name: /назван/, price: /цена/, avail: /налич/, url: /ссылк/, city: /город/, at: /когда/ });
    if (c.code === undefined || c.price === undefined) continue;
    for (const { cells } of rows.slice(1)) {
      const code = (cells[c.code] ?? "").trim();
      if (!code) continue;
      const row = {
        code,
        name: cells[c.name] ?? "",
        price: parsePrice(cells[c.price]).value ?? null,
        avail: cells[c.avail] ?? "",
        url: cells[c.url] ?? "",
        city: cells[c.city] ?? "",
        at: cells[c.at] ?? "",
      };
      const prev = byCode.get(code);
      if (!prev || row.at >= prev.at) byCode.set(code, row);
    }
  }
  return byCode;
}

/** Карта «наш id → код DNS»: строки id;код;название в DNS;наше название. */
export function readMap(text) {
  const map = new Map();
  const rows = parseCsv(text ?? "");
  if (!rows.length) return map;
  const c = columns(rows[0].cells, { id: /^id$/, code: /^код/ });
  if (c.id === undefined || c.code === undefined) return map;
  for (const { cells } of rows.slice(1)) {
    const id = (cells[c.id] ?? "").trim();
    const code = (cells[c.code] ?? "").trim();
    if (id && code && !map.has(id)) map.set(id, code);
  }
  return map;
}

/** Строки карты или подсказок целиком: [{ id, code, dnsName, ourName }], только с кодом. */
export function readMapRows(text) {
  const rows = parseCsv(text ?? "");
  if (!rows.length) return [];
  const c = columns(rows[0].cells, { id: /^id$/, code: /^код/, dnsName: /в dns/, ourName: /наше/ });
  if (c.id === undefined || c.code === undefined) return [];
  return rows
    .slice(1)
    .map(({ cells }) => ({
      id: (cells[c.id] ?? "").trim(),
      code: (cells[c.code] ?? "").trim(),
      dnsName: c.dnsName !== undefined ? cells[c.dnsName] ?? "" : "",
      ourName: c.ourName !== undefined ? cells[c.ourName] ?? "" : "",
    }))
    .filter((r) => r.id && r.code);
}

const cell = (v) => {
  const s = v == null ? "" : String(v);
  return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const toCsv = (rows) => "﻿" + rows.map((r) => r.map(cell).join(";")).join("\r\n") + "\r\n";

// ---------------------------------------------------------------- похожесть названий

/** С чего начинается название в DNS у каждой нашей категории. */
const DNS_KIND = {
  cpu: /^процессор/,
  gpu: /^видеокарт/,
  motherboard: /^материнск/,
  ram: /^оперативн/,
  storage: /^(\d[\d.,]* ?(тб|гб|tb|gb) )?(.{0,20})?(ssd|жестк|накопител|внутренн)/,
  psu: /^блок питания/,
  case: /^корпус/,
  cooler: /^(кулер|система жидкостного|сжо|башенн)/,
};

/** Слова, которые меняют саму модель: «5060» и «5060 Ti» — разные карты. Штраф большой. */
const MODEL_SUFFIX = new Set(["ti", "super", "xt", "xtx", "x3d", "gre"]);
/** Слова, которые отличают исполнение: OC, белая, OEM. Штраф поменьше — вариант всё равно покажем. */
const DISTINCT = new Set([
  "oc", "white", "evo", "oem", "box", "pro", "plus", "max", "ultra", "lite",
  "mini", "v2", "ii", "iii", "argb", "rgb", "wifi", "ax", "elite", "gen5", "d4", "ddr4", "ddr5", "advanced", "sfx", "ice",
]);
/** Слова DNS, которые ничего не говорят о модели: категория, производитель чипа, цвет. */
const NEUTRAL = new Set([
  "процессор", "процессора", "для", "видеокарта", "материнская", "плата", "оперативная", "память", "udimm", "nas",
  "кулер", "система", "жидкостного", "охлаждения", "блок", "питания", "корпус", "накопитель", "жесткий", "диск",
  "ssd", "m", "2", "nvme", "sata", "amd", "intel", "nvidia", "geforce", "radeon", "rx",
  "черный", "белый", "серый", "серебристый", "черная", "белая", "серая",
]);

/** Цена штрафов. Слова нашего названия, которых в DNS нет, — самое серьёзное: «EXPERT» не равно «VENTUS». */
const MISSING = 0.2;
const ONLY_IN_SPECS = 0.02;
const EXTRA = { suffix: 0.35, distinct: 0.1, other: 0.04 };

function norm(s) {
  return String(s ?? "")
    .toLowerCase()
    .replace(/ё/g, "е")
    // комплект памяти: у DNS «8 ГБ x 2 шт», у нас «(2x8)» — оба превращаем в «kit2x8»
    .replace(/(\d+)\s*гб\s*[xх]\s*(\d+)\s*шт/g, " kit$2x$1 ")
    .replace(/\((\d+)\s*[xх]\s*(\d+)\)/g, " kit$1x$2 ")
    // \b в JS не видит границу у кириллицы, поэтому «конец слова» — через просмотр вперёд
    .replace(/(\d)\s*(gb|гб)(?![a-zа-я0-9])/g, "$1gb")
    .replace(/(\d+(?:[.,]\d+)?)\s*(tb|тб)(?![a-zа-я0-9])/g, (_, n) => `${Math.round(Number(n.replace(",", ".")) * 1000)}gb`)
    .replace(/(\d)\s*(w|вт)(?![a-zа-я0-9])/g, "$1w")
    .replace(/(\d)\s*(mm|мм)(?![a-zа-я0-9])/g, "$1")
    // частота памяти: у нас «DDR4-3200», у DNS «3200 МГц»
    .replace(/ddr(\d)-(\d{3,5})/g, "ddr$1 $2mhz")
    .replace(/(\d{3,5})\s*(мгц|mhz)(?![a-zа-я0-9])/g, "$1mhz")
    // размер HDD в дюймах ничего не различает
    .replace(/\d(?:[.,]\d)?\s*("|дюйм)/g, " ")
    .replace(/wi-?fi/g, "wifi");
}
const tokens = (s) => norm(s).split(/[^a-zа-я0-9]+/i).filter(Boolean);

/** Объём, мощность, комплект, частота: их ищем по всему названию DNS вместе с характеристиками. */
const isSpec = (t) => /^\d+(gb|w|mhz)$/.test(t) || /^kit\d+x\d+$/.test(t);
/** Номер модели: «5060», «8400f», «b650m», «13600k». Ищем в заголовке: «B760» не должна найти «B760M». */
const isModel = (t) => /\d/.test(t) && !isSpec(t) && !/^ddr\d/.test(t) && !/^cl\d+$/.test(t) && !(t.length < 3 && /^\d+$/.test(t));

/** Обобщённые позиции каталога вроде «Корпус ATX» или «SSD SATA 1TB»: конкретного товара в DNS у них нет. */
export const isGeneric = (name) => /^(корпус|ssd|hdd)(?![a-zа-я])/i.test(String(name).trim()) || /^[a-z]\d{3} \(/i.test(String(name).trim());

/**
 * Насколько название в DNS похоже на нашу деталь: 0…1.
 * Заголовок DNS — название без квадратных скобок (в них артикул и характеристики).
 * Ноль, если нет первого слова (обычно бренда), номера модели в заголовке или объёма/мощности/комплекта.
 */
export function similarity(ourName, dnsName) {
  const kit = String(ourName).match(/\(\d+\s*[xх]\s*\d+\)/)?.[0] ?? "";
  const ours = tokens(String(ourName).replace(/\([^)]*\)/g, " ") + " " + kit);
  if (!ours.length) return 0;
  const titleTok = new Set(tokens(String(dnsName).replace(/\[[^\]]*\]?/g, " ")));
  const allTok = new Set(tokens(dnsName));
  if (!allTok.has(ours[0])) return 0;
  for (const t of ours) {
    if (isModel(t) && !titleTok.has(t)) return 0;
    if (isSpec(t) && !allTok.has(t)) return 0;
  }
  const missing = ours.filter((t) => !allTok.has(t) && !NEUTRAL.has(t)).length;
  const specsOnly = ours.filter((t) => allTok.has(t) && !titleTok.has(t)).length;
  const oursSet = new Set(ours);
  const extra = [...titleTok].filter((t) => !oursSet.has(t) && !NEUTRAL.has(t) && !isSpec(t) && !/^\d+$/.test(t));
  const penalty =
    MISSING * missing +
    ONLY_IN_SPECS * specsOnly +
    extra.reduce((p, t) => p + (MODEL_SUFFIX.has(t) ? EXTRA.suffix : DISTINCT.has(t) ? EXTRA.distinct : EXTRA.other), 0);
  return Math.max(0, Math.round((1 - penalty) * 100) / 100);
}

/** Тип детали подходит к строке DNS (по первому слову названия). Неизвестный формат — не отсекаем. */
export function kindFits(type, dnsName) {
  const re = DNS_KIND[type];
  const n = norm(dnsName);
  if (!re) return true;
  if (re.test(n)) return true;
  return !Object.values(DNS_KIND).some((r) => r.test(n));
}

const inStock = (r) => (r.price != null && !/out_of_stock/i.test(r.avail) ? 1 : 0);

/**
 * Подсказки для карты: по каждой нашей детали без кода — лучшие варианты из собранного.
 * parts — [{ type, id, name, price }], dns — Map из readDnsRows, map — Map из readMap.
 */
export function suggest(parts, dns, map, { top = 3 } = {}) {
  const pool = [...dns.values()];
  const used = new Set(map.values());
  const out = [];
  for (const p of parts) {
    if (map.has(p.id) || isGeneric(p.name)) continue;
    const cands = pool
      .filter((r) => !used.has(r.code) && kindFits(p.type, r.name))
      .map((r) => ({ ...r, score: similarity(p.name, r.name) }))
      .filter((r) => r.score > 0)
      // при равной похожести — то, что в наличии, потом дешевле: цвета и OEM/BOX обычно отличаются только этим
      .sort((a, b) => b.score - a.score || inStock(b) - inStock(a) || (a.price ?? Infinity) - (b.price ?? Infinity))
      .slice(0, top);
    out.push({ part: p, best: cands[0]?.score >= MIN_SCORE ? cands[0] : null, cands });
  }
  return out.sort((a, b) => (b.cands[0]?.score ?? 0) - (a.cands[0]?.score ?? 0));
}

/** Название из DNS без длинного списка характеристик: заголовок и артикул в первых скобках. */
export const shortName = (s) => String(s ?? "").replace(/^([^[]*(\[[^\]]*\])?).*$/s, "$1").trim();

/** Файл подсказок: те же столбцы, что у карты, плюс «похожесть» и «другие варианты». */
export function suggestCsv(list) {
  const head = ["id", "код", "название в DNS", "наше название", "цена DNS", "похожесть", "другие варианты"];
  const rows = list.map(({ part, best, cands }) => [
    part.id,
    best?.code ?? "",
    shortName(best?.name),
    part.name,
    best?.price ?? "",
    cands[0]?.score ?? "",
    cands
      .filter((c) => c !== best)
      .map((c) => `${c.code} ${shortName(c.name)} (${c.score})`)
      .join(" | "),
  ]);
  return toCsv([head, ...rows]);
}

// ---------------------------------------------------------------- прайс

const OUT = /out_of_stock|нет в наличии/i;

/**
 * Прайс для кабинета и отчёт.
 * Возвращает { rows: [[категория, id, название, цена]], changed, same, jumps, outOfStock, notCollected, unmapped }.
 */
export function buildPrices(parts, dns, map) {
  const rows = [];
  const report = { changed: [], same: 0, jumps: [], outOfStock: [], notCollected: [], unmapped: [] };
  for (const p of parts) {
    const code = map.get(p.id);
    if (!code) {
      report.unmapped.push(p);
      continue;
    }
    const r = dns.get(code);
    if (!r) {
      report.notCollected.push({ part: p, code });
      continue;
    }
    if (r.price == null || OUT.test(r.avail)) {
      report.outOfStock.push({ part: p, dns: r });
      continue;
    }
    rows.push([PART_TITLES[p.type] ?? p.type, p.id, p.name, r.price]);
    if (r.price === p.price) {
      report.same++;
      continue;
    }
    const change = { part: p, dns: r, old: p.price ?? null, price: r.price };
    report.changed.push(change);
    if (p.price && Math.abs(r.price / p.price - 1) > JUMP) report.jumps.push(change);
  }
  return { rows, ...report };
}

export const PRICE_HEAD = ["категория", "id", "название", "цена"];

// ---------------------------------------------------------------- поисковые запросы

/** В каком порядке обходить: сначала то, что дорожает и дешевеет быстрее всего. */
export const QUERY_ORDER = ["gpu", "ram", "storage", "cpu", "motherboard", "psu", "cooler", "case"];

/** Слова исполнения, без которых поиск DNS всё равно найдёт нужную модель (и её варианты рядом). */
const QUERY_DROP = /^(oc|edition|white|black|wifi\d?e?|wi-fi|ax|led|2fan|argb|rgb|nas|snow|wh|bw|3f|4f|silver)$/i;

/**
 * Что набрать в поиске DNS, чтобы найти деталь: бренд и модель без объёма, ватт, цвета и «OC».
 * Процессоры — без буквы в конце номера: «Ryzen 7 8700» найдёт и 8700F, и 8700G.
 */
export function dnsQuery(type, name) {
  let s = String(name).replace(/\([^)]*\)/g, " ");
  if (type === "cpu") return s.trim().replace(/(\d{3,5})(x3d|kf|k|f|g|x)$/i, "$1");
  s = s
    .replace(/\b(GeForce|AMD Radeon|Radeon|Intel)\b/g, " ")
    .replace(/\b\d+\s?(GB|TB|W|mm)\b/gi, " ")
    .replace(/DDR(\d)-\d+/i, "DDR$1")
    .replace(/\bCL\d+\b/i, " ")
    .replace(/\d(\.\d)?"/g, " ");
  return s
    .split(/\s+/)
    .filter(Boolean)
    .filter((w, i) => i < 2 || !QUERY_DROP.test(w))
    .join(" ");
}

/** Запросы по каталогу: одинаковые склеиваются, у каждого — какие наши детали он покрывает. */
export function buildQueries(parts) {
  const groups = new Map();
  for (const p of parts) {
    if (isGeneric(p.name)) continue;
    const query = dnsQuery(p.type, p.name);
    const key = `${p.type}|${query.toLowerCase()}`;
    if (!groups.has(key)) groups.set(key, { type: p.type, query, url: "https://www.dns-shop.ru/search/?q=" + encodeURIComponent(query), parts: [] });
    groups.get(key).parts.push({ id: p.id, name: p.name });
  }
  const order = (t) => (QUERY_ORDER.includes(t) ? QUERY_ORDER.indexOf(t) : QUERY_ORDER.length);
  return [...groups.values()].sort((a, b) => order(a.type) - order(b.type) || a.query.localeCompare(b.query, "ru"));
}
