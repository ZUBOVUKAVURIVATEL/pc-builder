// Прайс: выгрузка таблицы цен в CSV и разбор присланной таблицы (CSV или строки листа xlsx).
// Разбор работает в кабинете (предпросмотр до записи) и в тестах; сервер потом
// ещё раз проверяет каждую строку. Excel в русской локали сохраняет CSV через «;»
// и часто в Windows-1251 — оба случая понимаем.
import { PART_TYPES, PART_TITLES, PART_SHORT } from "./constants.js";

export const MAX_IMPORT_ROWS = 2000;
export const MAX_PRICE = 10_000_000;

const HEADER = ["категория", "id", "название", "цена"];

/** Во сколько раз цена должна измениться, чтобы попросить перепроверить строку. */
const SUSPICIOUS_RATIO = 2;

// ---------------------------------------------------------------- выгрузка

function cell(v, delimiter) {
  let s = v == null ? "" : String(v);
  // Текст, начинающийся с «=», «+», «-» или «@», Excel принял бы за формулу.
  if (typeof v === "string" && /^[=+\-@]/.test(s)) s = `'${s}`;
  return /["\n\r]/.test(s) || s.includes(delimiter) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * Таблица цен для Excel: «категория;id;название;цена», UTF-8 с BOM.
 * items — детали в продаже: [{ type, id, name, price }].
 */
export function priceCsv(items, { delimiter = ";" } = {}) {
  const order = new Map(PART_TYPES.map((t, i) => [t, i]));
  const rows = [...items]
    .sort((a, b) => order.get(a.type) - order.get(b.type) || a.name.localeCompare(b.name, "ru"))
    .map((it) => [PART_TITLES[it.type] ?? it.type, it.id, it.name, it.price ?? ""]);
  return "\uFEFF" + [HEADER, ...rows].map((r) => r.map((v) => cell(v, delimiter)).join(delimiter)).join("\r\n") + "\r\n";
}

// ---------------------------------------------------------------- чтение

/**
 * Байты файла → текст. UTF-8; «Текст Юникод» из Excel — UTF-16 с меткой порядка байтов;
 * всё остальное считаем Windows-1251: так Excel сохраняет CSV в русской локали.
 */
export function decodeText(bytes) {
  const buf = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (buf[0] === 0xff && buf[1] === 0xfe) return new TextDecoder("utf-16le").decode(buf);
  if (buf[0] === 0xfe && buf[1] === 0xff) return new TextDecoder("utf-16be").decode(buf);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buf).replace(/^\uFEFF/, "");
  } catch {
    return new TextDecoder("windows-1251").decode(buf);
  }
}

function countOutsideQuotes(line, ch) {
  let n = 0;
  let quoted = false;
  for (const c of line) {
    if (c === '"') quoted = !quoted;
    else if (c === ch && !quoted) n++;
  }
  return n;
}

/** Разделитель по первой непустой строке: «;», табуляция или запятая. */
export function detectDelimiter(text) {
  const first = text.split("\n").find((l) => l.trim()) ?? "";
  let best = ";";
  let bestCount = 0;
  for (const d of [";", "\t", ","]) {
    const n = countOutsideQuotes(first, d);
    if (n > bestCount) {
      best = d;
      bestCount = n;
    }
  }
  return best;
}

/** CSV по RFC 4180: поля в кавычках, "" внутри кавычек, переносы строк внутри поля. */
export function parseCsv(text, delimiter = detectDelimiter(text)) {
  const src = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const rows = [];
  let cells = [];
  let field = "";
  let quoted = false;
  let line = 1;
  let rowLine = 1;
  const endRow = () => {
    cells.push(field);
    if (cells.some((c) => c.trim())) rows.push({ line: rowLine, cells: cells.map((c) => c.trim()) });
    cells = [];
    field = "";
  };
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') {
        quoted = false;
      } else {
        if (c === "\n") line++;
        field += c;
      }
    } else if (c === '"' && !field.trim()) {
      quoted = true;
      field = "";
    } else if (c === delimiter) {
      cells.push(field);
      field = "";
    } else if (c === "\n") {
      endRow();
      line++;
      rowLine = line;
    } else {
      field += c;
    }
  }
  if (field || cells.length) endRow();
  return rows;
}

const NO_PRICE = /^(-|—|–|нет|нет цены|уточняйте|цену уточняйте)$/i;

/**
 * Цена из ячейки: «12 999», «12 999 ₽», «12999,00», «12.999 руб.».
 * Пустая ячейка или «нет» — цены нет (покупатель увидит «цену уточняйте»).
 */
export function parsePrice(raw) {
  let s = String(raw ?? "").trim();
  if (!s || NO_PRICE.test(s)) return { value: null };
  s = s
    .replace(/[\s   ']/g, "")
    .replace(/^(₽|руб\.?|р\.)/i, "")
    .replace(/(₽|руб\.?|р\.?|rub)$/i, "");
  if (/^\d{1,3}([.,]\d{3})+$/.test(s)) s = s.replace(/[.,]/g, "");
  else s = s.replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(s)) return { bad: true };
  const n = Math.round(Number(s));
  if (!(n > 0) || n > MAX_PRICE) return { bad: true };
  return { value: n };
}

const HEADS = {
  id: /^(id|ид|код|артикул)$/i,
  price: /(цена|стоимость|price)/i,
  type: /^(категория|тип|раздел|type|category)$/i,
  name: /(назван|наименован|модель|товар|^name$)/i,
};

const normName = (s) => String(s ?? "").toLowerCase().replace(/[«»"']/g, "").replace(/\s+/g, " ").trim();

function typeOf(label) {
  const s = String(label ?? "").trim().toLowerCase();
  if (!s) return null;
  return PART_TYPES.find((t) => t === s || PART_TITLES[t].toLowerCase() === s || PART_SHORT[t].toLowerCase() === s) ?? null;
}

function headerColumns(cells) {
  const cols = {};
  cells.forEach((c, i) => {
    for (const [key, re] of Object.entries(HEADS)) {
      if (cols[key] === undefined && re.test(c)) {
        cols[key] = i;
        break;
      }
    }
  });
  return cols;
}

/** Без строки заголовков: id — столбец, где больше всего известных id; цена — где больше всего чисел. */
function guessColumns(rows, byId) {
  const width = Math.max(...rows.map((r) => r.cells.length));
  const sample = rows.slice(0, 200);
  const score = (fn) => Array.from({ length: width }, (_, i) => sample.filter((r) => fn(r.cells[i] ?? "")).length);
  const ids = score((c) => byId.has(c.toLowerCase()));
  const id = ids.indexOf(Math.max(...ids));
  if (ids[id] === 0) return null;
  const prices = score((c) => parsePrice(c).value != null);
  let price = -1;
  prices.forEach((n, i) => {
    if (i !== id && n > 0 && (price < 0 || n >= prices[price])) price = i;
  });
  return price < 0 ? null : { id, price };
}

const fail = (msg) => ({ changes: [], unchanged: 0, errors: [{ line: null, text: msg }], fatal: true });

/** Разбор прайса из CSV-текста. */
export function parsePriceCsv(text, items) {
  return parsePriceRows(parseCsv(String(text ?? "")), items);
}

/**
 * Разбор прайса по строкам таблицы [{ line, cells }] (из CSV или с листа xlsx).
 * items — детали в продаже с текущими ценами: [{ type, id, name, price }].
 * Возвращает изменения (что было → что станет), число строк без изменений и ошибки по строкам.
 */
export function parsePriceRows(rows, items) {
  if (!rows.length) return fail("Файл пустой.");

  const byId = new Map(items.map((it) => [it.id.toLowerCase(), it]));
  const byName = new Map();
  for (const it of items) {
    const key = normName(it.name);
    byName.set(key, byName.has(key) ? null : it); // одинаковые названия — по имени не ищем
  }

  let cols = headerColumns(rows[0].cells);
  let body = rows.slice(1);
  if (cols.price === undefined || (cols.id === undefined && cols.name === undefined)) {
    const guess = guessColumns(rows, byId);
    if (!guess) return fail("Не нашёл столбцы с id деталей и ценой. Проще всего скачать таблицу цен, поправить цены и загрузить её обратно.");
    cols = guess;
    body = rows;
  }
  if (body.length > MAX_IMPORT_ROWS) return fail(`В файле больше ${MAX_IMPORT_ROWS} строк: столько деталей в каталоге нет. Проверь, тот ли это файл.`);

  const changes = [];
  const errors = [];
  const seen = new Map();
  let unchanged = 0;
  for (const { line, cells } of body) {
    const rawId = cols.id !== undefined ? (cells[cols.id] ?? "").replace(/^'/, "") : "";
    const rawName = cols.name !== undefined ? cells[cols.name] ?? "" : "";
    const rawPrice = cells[cols.price] ?? "";
    let it = rawId ? byId.get(rawId.toLowerCase()) : null;
    let by = "id";
    if (!it && rawName) {
      it = byName.get(normName(rawName)) ?? null;
      by = "name";
    }
    const type = cols.type !== undefined ? typeOf(cells[cols.type]) : null;
    if (it && type && type !== it.type) it = null;
    if (!it) {
      const what = rawId || rawName;
      errors.push({ line, text: what ? `«${what}» нет среди того, что сейчас продаётся.` : "Нет ни id, ни названия детали." });
      continue;
    }
    if (seen.has(it.id)) {
      errors.push({ line, text: `«${it.name}» уже есть в строке ${seen.get(it.id)}, оставляю первую.` });
      continue;
    }
    seen.set(it.id, line);
    const p = parsePrice(rawPrice);
    if (p.bad) {
      errors.push({ line, text: `${it.name}: «${rawPrice}» не похоже на цену.` });
      continue;
    }
    if (p.value === (it.price ?? null)) {
      unchanged++;
      continue;
    }
    const suspicious = Boolean(it.price && p.value && (p.value > it.price * SUSPICIOUS_RATIO || p.value * SUSPICIOUS_RATIO < it.price));
    changes.push({ line, type: it.type, id: it.id, name: it.name, old: it.price ?? null, price: p.value, by, suspicious });
  }
  return { changes, unchanged, errors, fatal: false };
}
