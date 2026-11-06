// Тесты прайса: выгрузка таблицы цен и разбор файлов, какими их сохраняет Excel (CSV и xlsx).
// Запуск: npm test
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadCatalog } from "../server/lib/catalog.js";
import { PART_TYPES } from "../public/js/engine/constants.js";
import { priceCsv, parsePriceCsv, parsePriceRows, parsePrice, decodeText, MAX_IMPORT_ROWS } from "../public/js/engine/priceCsv.js";
import { readXlsx } from "../public/js/engine/xlsx.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const cat = await loadCatalog(path.join(ROOT, "public/data/pcparts.db"));
const items = PART_TYPES.flatMap((t) => cat.parts[t].map((it) => ({ type: t, id: it.id, name: it.name, price: it.price })));
const byId = (id) => items.find((it) => it.id === id);

const GPU = "gpu_kfa2_rtx5070_12_core_oc_2fan";
const CPU = "cpu_amd_7_7700";

describe("прайс: выгрузка", () => {
  test("таблица для Excel: BOM, «;», заголовок, все детали в продаже", () => {
    const csv = priceCsv(items);
    assert.ok(csv.startsWith("\uFEFFкатегория;id;название;цена\r\n"));
    assert.equal(csv.trim().split("\r\n").length, items.length + 1);
    assert.ok(!csv.includes("gpu_4070;"), "снятое с продажи в таблицу не попадает");
  });

  test("скачал и загрузил обратно без правок — ничего не меняется", () => {
    const r = parsePriceCsv(priceCsv(items), items);
    assert.equal(r.changes.length, 0);
    assert.equal(r.errors.length, 0);
    assert.equal(r.unchanged, items.length);
  });

  test("название с «;» и кавычками не ломает столбцы", () => {
    const tricky = [{ type: "case", id: "case_x", name: 'Корпус "Тест"; белый', price: 4990 }];
    const csv = priceCsv(tricky).replace("4990", "5490");
    const r = parsePriceCsv(csv, tricky);
    assert.deepEqual(r.changes.map((c) => [c.id, c.old, c.price]), [["case_x", 4990, 5490]]);
  });

  test("название, похожее на формулу, Excel не посчитает: в начале апостроф, обратно загружается без изменений", () => {
    const formula = [
      { type: "case", id: "case_f", name: '=HYPERLINK("http://x";"y")', price: 1000 },
      { type: "case", id: "case_m", name: "-20% скидка", price: 1500 },
      { type: "case", id: "case_p", name: "+1 вентилятор", price: 2500 },
      { type: "case", id: "case_a", name: "@home", price: 2000 },
      { type: "case", id: "case_ok", name: "Корпус 4000D", price: 3000 },
    ];
    const lines = priceCsv(formula).trim().split("\r\n").slice(1);
    assert.ok(lines.includes(`Корпус;case_f;"'=HYPERLINK(""http://x"";""y"")";1000`), "формула — текстом, кавычки удвоены");
    assert.ok(lines.includes("Корпус;case_m;'-20% скидка;1500"));
    assert.ok(lines.includes("Корпус;case_p;'+1 вентилятор;2500"));
    assert.ok(lines.includes("Корпус;case_a;'@home;2000"));
    assert.ok(lines.includes("Корпус;case_ok;Корпус 4000D;3000"), "обычное название — без апострофа");
    const r = parsePriceCsv(priceCsv(formula), formula);
    assert.deepEqual([r.changes.length, r.errors.length, r.unchanged], [0, 0, formula.length]);
  });
});

describe("прайс: разбор", () => {
  test("цены в любом виде: пробелы, ₽, копейки, точки-разделители", () => {
    assert.equal(parsePrice("12 999").value, 12999);
    assert.equal(parsePrice("12\u00a0999 ₽").value, 12999);
    assert.equal(parsePrice("12999,00").value, 12999);
    assert.equal(parsePrice("12.999 руб.").value, 12999);
    assert.equal(parsePrice("1,299").value, 1299);
    assert.equal(parsePrice("").value, null, "пусто — «цену уточняйте»");
    assert.equal(parsePrice("нет").value, null);
    assert.ok(parsePrice("abc").bad);
    assert.ok(parsePrice("0").bad);
    assert.ok(parsePrice("-500").bad);
  });

  test("файл Excel в Windows-1251 с запятой вместо «;»", () => {
    const text = `id,цена\n${GPU},"54 999"\n${CPU},21990\n`;
    // кодируем как сохранил бы Excel: кириллица в Windows-1251
    const bytes = Uint8Array.from([...text].map((ch) => (ch === "ц" ? 0xf6 : ch === "е" ? 0xe5 : ch === "н" ? 0xed : ch === "а" ? 0xe0 : ch.charCodeAt(0))));
    const decoded = decodeText(bytes);
    assert.match(decoded, /^id,цена/);
    const r = parsePriceCsv(decoded, items);
    assert.deepEqual(r.errors, []);
    const gpu = r.changes.find((c) => c.id === GPU);
    assert.equal(gpu.price, 54999);
  });

  test("без строки заголовков: id и цену находим сами", () => {
    const r = parsePriceCsv(`${GPU};1;55 990\n${CPU};1;23 490\n`, items);
    assert.deepEqual(r.changes.map((c) => c.price).sort(), [23490, 55990]);
  });

  test("по названию, если id нет", () => {
    const it = byId(CPU);
    const r = parsePriceCsv(`Наименование;Цена, руб.\n${it.name};19 990\n`, items);
    assert.equal(r.changes[0].id, CPU);
    assert.equal(r.changes[0].by, "name");
  });

  test("ошибки по строкам: неизвестная деталь, снятая с продажи, не цена, повтор", () => {
    const r = parsePriceCsv(`id;цена\ngpu_4070;59990\nнет_такой;100\n${GPU};много\n${CPU};20000\n${CPU};21000\n`, items);
    assert.equal(r.errors.length, 4);
    assert.match(r.errors[0].text, /нет среди того, что сейчас продаётся/);
    assert.equal(r.errors[2].line, 4);
    assert.match(r.errors[2].text, /не похоже на цену/);
    assert.match(r.errors[3].text, /уже есть в строке 5/);
    assert.deepEqual(r.changes.map((c) => c.id), [CPU], "годные строки всё равно загружаются");
  });

  test("цена изменилась больше чем вдвое — просим проверить", () => {
    const it = byId(GPU);
    const r = parsePriceCsv(`id;цена\n${GPU};${Math.round(it.price / 10)}\n`, items);
    assert.equal(r.changes[0].suspicious, true);
  });

  test("пустой файл и файл без нужных столбцов объясняют, что не так", () => {
    assert.match(parsePriceCsv("", items).errors[0].text, /пустой/);
    const r = parsePriceCsv("a;b\nc;d\n", items);
    assert.equal(r.fatal, true);
    assert.match(r.errors[0].text, /скачать таблицу цен/);
  });

  test("прайс для показа (docs/demo-prices.csv) подходит к каталогу", () => {
    const r = parsePriceCsv(decodeText(fs.readFileSync(path.join(ROOT, "docs/demo-prices.csv"))), items);
    assert.deepEqual(r.errors, [], "все детали из файла продаются");
    assert.equal(r.changes.length + r.unchanged, 3);
    // Сценарий показа, шаг 5: «проверьте» подсвечена только у диска — он подешевел почти в 40 раз.
    assert.deepEqual(r.changes.filter((c) => c.suspicious).map((c) => c.type), ["storage"]);
  });

  test("слишком длинный файл не разбираем", () => {
    const lines = Array.from({ length: MAX_IMPORT_ROWS + 1 }, () => `${GPU};1000`).join("\n");
    assert.equal(parsePriceCsv(`id;цена\n${lines}`, items).fatal, true);
  });
});

describe("прайс: файл Excel (xlsx)", () => {
  const fixture = (name) => fs.readFileSync(path.join(ROOT, "tests/fixtures", name));

  test("первый лист, общие строки, спецсимволы, пустые строки и ячейки", async () => {
    const rows = await readXlsx(fixture("prices-openpyxl.xlsx"));
    assert.deepEqual(rows[0].cells.slice(0, 4), ["Категория", "id", "Название", "Цена, ₽"]);
    assert.equal(rows[1].cells[2], "KFA2 RTX 5070 & «кавычки» <тест>");
    assert.equal(rows[1].cells[3], "54999", "число из ячейки — без хвостов");
    assert.deepEqual(rows.map((r) => r.line), [1, 2, 3, 5], "пустая строка 4 пропущена, номера строк как в Excel");
    const r = parsePriceRows(rows, items);
    assert.deepEqual(r.errors, []);
    assert.deepEqual(r.changes.map((c) => [c.id, c.price]).sort(), [
      [CPU, 23490],
      [GPU, 54999],
      ["cooler_deepcool_ak620_160", null],
    ].sort());
  });

  test("файл из LibreOffice читается так же", async () => {
    const r = parsePriceRows(await readXlsx(fixture("prices-libreoffice.xlsx")), items);
    assert.deepEqual(r.changes.map((c) => [c.id, c.price]).sort(), [[CPU, 24990], [GPU, 56990]].sort());
  });

  test("настоящая книга автора: тир-лист блоков питания, 329 строк", async () => {
    const rows = await readXlsx(fs.readFileSync(path.join(ROOT, "docs/sources/PSU_Tier_List_ALL.xlsx")));
    assert.equal(rows.length, 329);
    assert.equal(rows[0].cells[4], "Tier");
    assert.equal(rows[2].cells[4], "E", "1STPLAYER ACK Bronze 850W — тир E");
  });

  test("не xlsx — понятная ошибка", async () => {
    await assert.rejects(readXlsx(Buffer.from("id;цена\n")), /не файл xlsx/);
  });
});
