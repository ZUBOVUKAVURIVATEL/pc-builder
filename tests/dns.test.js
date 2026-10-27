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
    assert.ok(exact >= 0.95, `«8 ГБ» в характеристиках DNS = «8GB» у нас: ${exact}`);
    assert.ok(exact > oc && oc > ti, `${exact} > ${oc} > ${ti}`);
    assert.ok(ti < 0.75, "Ti — другая карта");
    assert.equal(similarity(ours, dns.get("5943062").name), 0, "другой бренд");
    assert.ok(similarity("ASUS GeForce RTX 5060 TUF Gaming OC Edition 8GB", dns.get("5631273").name) < 0.75, "TUF ≠ Dual");
    assert.equal(similarity("Ryzen 5 8400F", "Процессор AMD Ryzen 5 7500F OEM"), 0, "другой номер модели");
    assert.ok(similarity("Core i5-13600K", "Процессор Intel Core i5-13600K OEM") >= 0.75);
  });

  test("похожесть на настоящих названиях DNS: модель, объём, комплект, частота", () => {
    const sure = (a, b) => assert.ok(similarity(a, b) >= 0.85, `${a} ≈ ${b}: ${similarity(a, b)}`);
    const not = (a, b) => assert.ok(similarity(a, b) < 0.85, `${a} ≠ ${b}: ${similarity(a, b)}`);
    const board = (n) => `Материнская плата ${n} [LGA 1700, Intel B760, 4xDDR5-5600 МГц, 5xPCI-Ex16, 2xM.2, Standard-ATX]`;
    sure("MSI B760 GAMING PLUS WIFI", board("MSI B760 GAMING PLUS WIFI"));
    not("MSI B760 GAMING PLUS WIFI", board("MSI B760M GAMING PLUS WIFI"));
    assert.ok(similarity("MSI B760 GAMING PLUS WIFI", board("MSI B760 GAMING PLUS WIFI")) > similarity("MSI B760 GAMING PLUS WIFI", board("MSI B760 GAMING PLUS WIFI DDR4")), "DDR4-версия платы хуже");
    not("MSI GeForce RTX 5070 Ti EXPERT OC 16GB", "Видеокарта MSI GeForce RTX 5070 Ti VENTUS 3X OC [RTX 5070 Ti 16G VENTUS 3X OC] [PCIe 5.0, 16 ГБ GDDR7]");
    sure("GIGABYTE AMD Radeon RX 9070 GAMING OC 16GB", "Видеокарта GIGABYTE AMD Radeon 9070 GAMING OC [GV-R9070GAMING OC-16GD] [PCIe 5.0, 16 ГБ GDDR6]");

    const ssd = (gb, pn) => `${gb} ГБ M.2 NVMe накопитель WD Black SN770 [${pn}] [PCIe 4.0 x4, чтение - 5150 Мбайт/сек]`;
    sure("WD Black SN770 1TB", ssd(1000, "WDS100T3X0E"));
    not("WD Black SN770 1TB", ssd(500, "WDS500G3X0E"));
    sure("WD Blue 1TB 3.5\"", "1 ТБ Жесткий диск WD Blue [WD10EZEX] [SATA III, 6 Гбит/с, 7200 об/мин, кэш память - 64 МБ]");

    const ram = (pn, total, per, n, cl) => `Оперативная память DDR4 UDIMM G.Skill Aegis [${pn}] ${total} ГБ [${per} ГБ x ${n} шт, 3200 МГц, CL${cl}-18-18-38]`;
    sure("G.Skill Aegis 16GB (2x8) DDR4-3200 CL16", ram("F4-3200C16D-16GIS", 16, 8, 2, 16));
    not("G.Skill Aegis 16GB (2x8) DDR4-3200 CL16", ram("F4-3200C16S-16GIS", 16, 16, 1, 16));
    not("G.Skill Aegis 16GB (2x8) DDR4-3200 CL14", ram("F4-3200C16D-16GIS", 16, 8, 2, 16));
    not("G.Skill Aegis 16GB (2x8) DDR4-3600 CL16", ram("F4-3200C16D-16GIS", 16, 8, 2, 16));

    const psu = "1STPLAYER NGDP Gold 1000W";
    assert.ok(
      similarity(psu, "Блок питания 1STPLAYER NGDP Gold 1000W [HA-1000BA4] черный [1000 Вт, 80+ Gold]") > similarity(psu, "Блок питания 1STPLAYER NGDP GOLD [HA-1000BA4-WH] белый [1000 Вт, 80+ Gold]"),
      "мощность в заголовке лучше, чем только в характеристиках",
    );
    not("1STPLAYER NGDP GOLD 850W", "Блок питания 1STPLAYER NGDP GOLD [HA-1000BA4-WH] белый [1000 Вт, 80+ Gold]");
    not("Thermalright Peerless Assassin 120 SE", "Кулер для процессора Thermalright Peerless Assassin 140 SE [PA140-SE] [основание - медь, вентилятор - 120 мм]");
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
