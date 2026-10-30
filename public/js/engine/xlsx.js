// Первый лист файла Excel (.xlsx) без библиотек. Файл xlsx — это zip с XML внутри:
// zip распаковывает встроенный DecompressionStream (есть и в браузерах, и в Node 18+),
// XML листа простой и стабильный, его хватает разобрать регулярными выражениями.
// На выходе те же строки, что у разбора CSV: [{ line, cells }].

const utf8 = new TextDecoder();

const u16 = (b, o) => b[o] | (b[o + 1] << 8);
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

export class XlsxError extends Error {}

/** Похоже ли содержимое на zip (а значит, на xlsx). */
export const isZip = (bytes) => bytes.length > 4 && u32(bytes, 0) === 0x04034b50;

/** Оглавление zip из центрального каталога: имя файла → где лежат данные и как сжаты. */
function zipEntries(buf) {
  let end = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 0xffff); i--) {
    if (u32(buf, i) === 0x06054b50) {
      end = i;
      break;
    }
  }
  if (end < 0) throw new XlsxError("Файл повреждён: это не похоже на xlsx.");
  const entries = new Map();
  let p = u32(buf, end + 16);
  for (let n = u16(buf, end + 10); n > 0; n--) {
    if (u32(buf, p) !== 0x02014b50) throw new XlsxError("Файл повреждён: это не похоже на xlsx.");
    const nameLen = u16(buf, p + 28);
    const name = utf8.decode(buf.subarray(p + 46, p + 46 + nameLen)).replace(/\\/g, "/");
    entries.set(name, { method: u16(buf, p + 10), size: u32(buf, p + 20), local: u32(buf, p + 42) });
    p += 46 + nameLen + u16(buf, p + 30) + u16(buf, p + 32);
  }
  return entries;
}

async function readEntry(buf, entries, name) {
  const e = entries.get(name);
  if (!e) return null;
  const start = e.local + 30 + u16(buf, e.local + 26) + u16(buf, e.local + 28);
  const data = buf.subarray(start, start + e.size);
  if (e.method === 0) return utf8.decode(data);
  if (e.method !== 8) throw new XlsxError("Файл сжат необычным способом: сохраните его в Excel заново или как CSV.");
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Response(stream).text();
}

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const unxml = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
  if (e[0] !== "#") return ENTITIES[e] ?? m;
  return String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
});

const attr = (attrs, name) => new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(attrs)?.[1];

/** Текст ячейки из <t>-кусков; подсказки произношения (<rPh>) не берём. */
const runsText = (xml) => [...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "").matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => unxml(m[1])).join("");

function colIndex(letters) {
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

function cellValue(attrs, inner, strings) {
  const type = attr(attrs, "t");
  if (type === "inlineStr") return runsText(inner);
  const raw = /<v>([\s\S]*?)<\/v>/.exec(inner)?.[1];
  if (raw == null) return "";
  if (type === "s") return strings[Number(raw)] ?? "";
  if (type === "str" || type === "e") return unxml(raw);
  if (type === "b") return raw === "1" ? "ИСТИНА" : "ЛОЖЬ";
  // Число: Excel хранит его с хвостами вроде 12998.999999999998 или как 1.2999E4.
  const n = Number(raw);
  return Number.isFinite(n) ? String(Math.round(n * 100) / 100) : raw;
}

function sheetRows(xml, strings) {
  const rows = [];
  for (const row of xml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const line = Number(attr(row[1], "r")) || rows.length + 1;
    const cells = [];
    for (const c of (row[2] ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = /^([A-Z]+)\d+$/.exec(attr(c[1], "r") ?? "")?.[1];
      cells[ref ? colIndex(ref) : cells.length] = cellValue(c[1], c[2] ?? "", strings);
    }
    const filled = Array.from(cells, (v) => String(v ?? "").trim());
    if (filled.some(Boolean)) rows.push({ line, cells: filled });
  }
  return rows;
}

/** Путь к первому листу книги (как он идёт во вкладках Excel). */
function firstSheetPath(workbook, rels) {
  const rid = workbook && /<sheet\b[^>]*?\s(?:\w+:)?id="([^"]+)"/.exec(workbook)?.[1];
  if (rid && rels) {
    for (const m of rels.matchAll(/<Relationship\b([^>]*?)\/?>/g)) {
      if (attr(m[1], "Id") !== rid) continue;
      const target = attr(m[1], "Target") ?? "";
      return target.startsWith("/") ? target.slice(1) : `xl/${target.replace(/^\.\//, "")}`;
    }
  }
  return "xl/worksheets/sheet1.xml";
}

/** Все листы книги: [{ name, path }] в порядке вкладок. */
function sheetList(workbook, rels) {
  const targets = new Map();
  for (const m of (rels ?? "").matchAll(/<Relationship\b([^>]*?)\/?>/g)) {
    const target = attr(m[1], "Target") ?? "";
    targets.set(attr(m[1], "Id"), target.startsWith("/") ? target.slice(1) : `xl/${target.replace(/^\.\//, "")}`);
  }
  return [...(workbook ?? "").matchAll(/<sheet\b([^>]*?)\/?>/g)].map((m) => {
    const rid = /\s(?:\w+:)?id="([^"]+)"/.exec(m[1])?.[1];
    return { name: unxml(attr(m[1], "name") ?? ""), path: targets.get(rid) };
  }).filter((s) => s.path);
}

/** Строки всех листов: { «Имя листа»: [{ line, cells }] }. Нужно для книг из нескольких листов (данные модели). */
export async function readXlsxSheets(bytes) {
  const buf = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (!isZip(buf)) throw new XlsxError("Это не файл xlsx.");
  const entries = zipEntries(buf);
  const [workbook, rels, shared] = await Promise.all([
    readEntry(buf, entries, "xl/workbook.xml"),
    readEntry(buf, entries, "xl/_rels/workbook.xml.rels"),
    readEntry(buf, entries, "xl/sharedStrings.xml"),
  ]);
  const strings = shared ? [...shared.matchAll(/<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g)].map((m) => runsText(m[1] ?? "")) : [];
  const out = {};
  for (const s of sheetList(workbook, rels)) {
    const xml = await readEntry(buf, entries, s.path);
    if (xml) out[s.name] = sheetRows(xml, strings);
  }
  return out;
}

/** Строки первого листа: [{ line, cells }], line — номер строки в Excel. */
export async function readXlsx(bytes) {
  const buf = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (!isZip(buf)) throw new XlsxError("Это не файл xlsx. Старый формат .xls не читаю: сохраните таблицу как .xlsx или CSV.");
  const entries = zipEntries(buf);
  const [workbook, rels, shared] = await Promise.all([
    readEntry(buf, entries, "xl/workbook.xml"),
    readEntry(buf, entries, "xl/_rels/workbook.xml.rels"),
    readEntry(buf, entries, "xl/sharedStrings.xml"),
  ]);
  const sheet = await readEntry(buf, entries, firstSheetPath(workbook, rels));
  if (!sheet) throw new XlsxError("В файле не нашёл листа с таблицей.");
  const strings = shared ? [...shared.matchAll(/<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g)].map((m) => runsText(m[1] ?? "")) : [];
  return sheetRows(sheet, strings);
}
