// Цены DNS: разбор файлов закладки, подбор кодов, прайс для кабинета.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { dnsQuery, buildQueries, readDnsRows, readMap, readMapRows, similarity, kindFits, isGeneric, suggest, suggestCsv, buildPrices, shortName, toCsv } from "../tools/dns/match.js";
import { parsePriceCsv } from "../public/js/engine/priceCsv.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// Так выглядит файл, который скачивает закладка (строки — с настоящих страниц DNS, 27.10.2026).
const DNS_CSV = [
  "﻿код;название;цена;наличие;ссылка;город;когда",
  "5456434;Процессор AMD Ryzen 5 8400F OEM;8499;now;https://www.dns-shop.ru/product/7c16c17ff883d582/;Самара;2026-10-27T05:00:00.000Z",
  "5625910;Видеокарта Palit GeForce RTX 5060 Dual [NE75060019P1-GB2063D] [PCIe 5.0, GPU 2280 МГц, 8 ГБ GDDR7, 128 бит, 3 x DisplayPort, HDMI];51499;now;https://www.dns-shop.ru/product/701949711f27d9cb/;Самара;2026-10-27T05:00:00.000Z",
  "5625909;Видеокарта Palit GeForce RTX 5060 Dual OC [NE75060S19P1-GB2063D] [PCIe 5.0, GPU 2280 МГц, 8 ГБ GDDR7, 128 бит, 3 x DisplayPort, HDMI];50999;now;;Самара;2026-10-27T05:00:00.000Z",
  "5622526;Видеокарта Palit GeForce RTX 5060 Ti Dual [NE7506T019P1-GB2062D] [PCIe 5.0, GPU 2407 МГц, 8 ГБ GDDR7, 128 бит, 3 x DisplayPort, HDMI];56499;now;;Самара;2026-10-27T05:00:00.000Z",
  "5631273;Видеокарта ASUS GeForce RTX 5060 Dual OC Edition [DUAL-RTX5060-O8G] [PCIe 5.0, GPU 2280 МГц, 8 ГБ GDDR7, 128 бит, 3 x DisplayPort, HDMI];53999;now;;Самара;2026-10-27T05:00:00.000Z",
  "5943062;Видеокарта PNY GeForce RTX 5060 DUAL [VCG50608DFXPB1] [PCIe 5.0, GPU 2280 МГц, 8 ГБ GDDR7, 128 бит, 3 x DisplayPort, HDMI];;out_of_stock;;Самара;2026-10-27T05:00:00.000Z",
].join("\r\n");

const PARTS = [
  { type: "cpu", id: "cpu_amd_5_8400f", name: "Ryzen 5 8400F", price: 12799 },
  { type: "gpu", id: "gpu_palit_rtx5060_8_dual", name: "Palit GeForce RTX 5060 Dual 8GB", price: 34999 },
  { type: "gpu", id: "gpu_asus_rtx5060_8_tuf_gaming_oc", name: "ASUS GeForce RTX 5060 TUF Gaming OC Edition 8GB", price: 44999 },
  { type: "gpu", id: "gpu_pny_rtx5060", name: "PNY GeForce RTX 5060 DUAL 8GB", price: 33000 },
  { type: "case", id: "case_atx_1", name: "Корпус ATX", price: 9000 },
];

describe("цены DNS", () => {
  test("файл закладки: код, цена, наличие; из повторов — самая свежая строка", () => {
    const later = "код;название;цена;наличие;ссылка;город;когда\r\n5456434;Процессор AMD Ryzen 5 8400F OEM;8 299 ₽;now;;Самара;2026-10-28T05:00:00.000Z";
    const rows = readDnsRows([DNS_CSV, later]);
    assert.equal(rows.size, 6);
    assert.equal(rows.get("5456434").price, 8299);
    assert.equal(rows.get("5943062").price, null);
    assert.equal(rows.get("5943062").avail, "out_of_stock");
    assert.equal(rows.get("5625910").city, "Самара");
  });

  test("похожесть: точное совпадение выше OC, OC выше Ti, чужая серия и бренд — не уверенно", () => {
    const dns = readDnsRows([DNS_CSV]);
    const ours = "Palit GeForce RTX 5060 Dual 8GB";
    const exact = similarity(ours, dns.get("5625910").name);
    const oc = similarity(ours, dns.get("5625909").name);
    const ti = similarity(ours, dns.get("5622526").name);
    assert.equal(exact, 1, "«8 ГБ» в характеристиках DNS = «8GB» у нас");
    assert.ok(exact > oc && oc > ti, `${exact} > ${oc} > ${ti}`);
    assert.ok(ti < 0.75, "Ti — другая карта");
    assert.equal(similarity(ours, dns.get("5943062").name), 0, "другой бренд");
    assert.ok(similarity("ASUS GeForce RTX 5060 TUF Gaming OC Edition 8GB", dns.get("5631273").name) < 0.75, "TUF ≠ Dual");
    assert.equal(similarity("Ryzen 5 8400F", "Процессор AMD Ryzen 5 7500F OEM"), 0, "другой номер модели");
    assert.ok(similarity("Core i5-13600K", "Процессор Intel Core i5-13600K OEM") >= 0.75);
  });

  test("категория по первому слову DNS и обобщённые позиции", () => {
    assert.ok(kindFits("gpu", "Видеокарта Palit GeForce RTX 5060"));
    assert.ok(!kindFits("cpu", "Видеокарта Palit GeForce RTX 5060"));
    assert.ok(kindFits("cpu", "что-то без категории"), "неизвестный формат не отсекаем");
    assert.ok(isGeneric("Корпус ATX") && isGeneric("SSD NVMe M.2 1TB") && isGeneric("B550 (AM4, mATX)"));
    assert.ok(!isGeneric("Corsair H60 120mm") && !isGeneric("Ryzen 5 8400F"));
  });

  test("подсказки: уверенные — с кодом, сомнительные — только варианты, обобщённые и уже размеченные пропускаем", () => {
    const dns = readDnsRows([DNS_CSV]);
    const list = suggest(PARTS, dns, new Map([["gpu_pny_rtx5060", "5943062"]]));
    const by = Object.fromEntries(list.map((s) => [s.part.id, s]));
    assert.equal(by.cpu_amd_5_8400f.best.code, "5456434");
    assert.equal(by.gpu_palit_rtx5060_8_dual.best.code, "5625910");
    assert.equal(by.gpu_asus_rtx5060_8_tuf_gaming_oc.best, null);
    assert.equal(by.gpu_asus_rtx5060_8_tuf_gaming_oc.cands[0].code, "5631273");
    assert.ok(!by.case_atx_1 && !by.gpu_pny_rtx5060);

    const map = readMap(suggestCsv(list));
    assert.deepEqual([...map.keys()].sort(), ["cpu_amd_5_8400f", "gpu_palit_rtx5060_8_dual"], "в карту попадают только строки с кодом");
    const rows = readMapRows(suggestCsv(list));
    assert.equal(rows.find((r) => r.id === "gpu_palit_rtx5060_8_dual").dnsName, "Видеокарта Palit GeForce RTX 5060 Dual [NE75060019P1-GB2063D]");
    assert.equal(shortName("Процессор AMD Ryzen 5 8400F OEM"), "Процессор AMD Ryzen 5 8400F OEM");
  });

  test("прайс: нет в наличии и без кода не трогаем, скачки показываем, кабинет файл принимает", () => {
    const dns = readDnsRows([DNS_CSV]);
    const map = new Map([
      ["cpu_amd_5_8400f", "5456434"],
      ["gpu_palit_rtx5060_8_dual", "5625910"],
      ["gpu_pny_rtx5060", "5943062"],
      ["case_atx_1", "999"],
    ]);
    const r = buildPrices(PARTS, dns, map);
    assert.deepEqual(r.rows.map((x) => [x[1], x[3]]), [["cpu_amd_5_8400f", 8499], ["gpu_palit_rtx5060_8_dual", 51499]]);
    assert.equal(r.jumps.length, 2, "−34 % и +47 %");
    assert.deepEqual(r.outOfStock.map((o) => o.part.id), ["gpu_pny_rtx5060"]);
    assert.deepEqual(r.notCollected.map((o) => o.part.id), ["case_atx_1"]);
    assert.deepEqual(r.unmapped.map((p) => p.id), ["gpu_asus_rtx5060_8_tuf_gaming_oc"]);

    const csv = toCsv([["категория", "id", "название", "цена"], ...r.rows]);
    const parsed = parsePriceCsv(csv, PARTS);
    assert.equal(parsed.errors.length, 0, JSON.stringify(parsed.errors));
    assert.deepEqual(parsed.changes.map((c) => [c.id, c.price]), [["cpu_amd_5_8400f", 8499], ["gpu_palit_rtx5060_8_dual", 51499]]);
  });

  test("поисковые запросы: без объёма, цвета и OC; одинаковые склеиваются; обобщённые пропускаем", () => {
    assert.equal(dnsQuery("gpu", "ASUS GeForce RTX 5060 TUF Gaming OC Edition 8GB"), "ASUS RTX 5060 TUF Gaming");
    assert.equal(dnsQuery("cpu", "Ryzen 7 8700F"), "Ryzen 7 8700");
    assert.equal(dnsQuery("cpu", "Ryzen 7 9800X3D"), "Ryzen 7 9800");
    assert.equal(dnsQuery("ram", "Kingston FURY Beast 16GB (2x8) DDR4-3200 CL16"), "Kingston FURY Beast DDR4");
    assert.equal(dnsQuery("cooler", "ARCTIC Liquid Freezer II 240mm"), "ARCTIC Liquid Freezer II");
    const q = buildQueries([
      { type: "cpu", id: "a", name: "Ryzen 7 8700F" },
      { type: "cpu", id: "b", name: "Ryzen 7 8700G" },
      { type: "gpu", id: "c", name: "Palit GeForce RTX 5060 Dual 8GB" },
      { type: "case", id: "d", name: "Корпус ATX" },
    ]);
    assert.deepEqual(q.map((x) => [x.type, x.query, x.parts.length]), [["gpu", "Palit RTX 5060 Dual", 1], ["cpu", "Ryzen 7 8700", 2]], "видеокарты первыми");
    assert.equal(q[0].url, "https://www.dns-shop.ru/search/?q=Palit%20RTX%205060%20Dual");
  });

  test("ссылка для закладки собрана из текущего исходника", () => {
    const src = fs.readFileSync(path.join(ROOT, "tools/dns/bookmarklet.src.js"), "utf8");
    const txt = fs.readFileSync(path.join(ROOT, "tools/dns/bookmarklet.txt"), "utf8").trim();
    assert.equal(txt, "javascript:" + encodeURIComponent(src), "после правки исходника: node tools/dns-prices.js bookmarklet");
    assert.doesNotThrow(() => new Function(src), "исходник закладки разбирается без ошибок");
  });
});
