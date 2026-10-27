// Цены из DNS → прайс для кабинета. Как пользоваться — tools/dns/README.md.
//
//   node tools/dns-prices.js bookmarklet          ссылка для закладки «Цены DNS»
//   node tools/dns-prices.js queries              страница-список запросов для обхода DNS
//   node tools/dns-prices.js match  <csv|папка>…  подсказать коды DNS для деталей без кода
//   node tools/dns-prices.js accept               перенести проверенные подсказки в карту
//   node tools/dns-prices.js prices <csv|папка>…  собрать прайс для загрузки в кабинете
//
// CSV — файлы, которые скачивает закладка (dns-<город>-<дата>.csv). Можно указать папку:
// возьмутся все dns-*.csv в ней. Каталог читается из public/data/pcparts.db, сервер можно не останавливать:
// команда только читает базу, а цены записывает кабинет при загрузке прайса.
import fs from "node:fs";
import path from "node:path";
import { loadCatalog } from "../server/lib/catalog.js";
import { PROJECT_ROOT } from "../server/lib/sqlite.js";
import { PART_TYPES } from "../public/js/engine/constants.js";
import { decodeText } from "../public/js/engine/priceCsv.js";
import { buildQueries, readDnsRows, readMap, readMapRows, suggest, suggestCsv, buildPrices, toCsv, PRICE_HEAD, MIN_SCORE, JUMP } from "./dns/match.js";

const DIR = path.join(PROJECT_ROOT, "tools/dns");
const MAP = path.join(DIR, "map.csv");
const SUGGEST = path.join(DIR, "map-suggest.csv");
const MAP_HEAD = ["id", "код", "название в DNS", "наше название"];

const rub = (n) => (n == null ? "—" : `${n.toLocaleString("ru-RU")} ₽`);
const pct = (a, b) => `${b > a ? "+" : ""}${Math.round((b / a - 1) * 100)}%`;
const read = (file) => decodeText(fs.readFileSync(file));

function inputFiles(args) {
  const files = [];
  for (const a of args) {
    if (!fs.existsSync(a)) throw new Error(`Нет такого файла или папки: ${a}`);
    if (fs.statSync(a).isDirectory()) {
      for (const f of fs.readdirSync(a).sort()) if (/^dns-.*\.csv$/i.test(f) && !/^dns-prices-/i.test(f)) files.push(path.join(a, f));
    } else files.push(a);
  }
  if (!files.length) throw new Error("Укажи файлы, которые скачала закладка (dns-….csv), или папку с ними.");
  return files;
}

async function parts() {
  const cat = await loadCatalog(path.join(PROJECT_ROOT, "public/data/pcparts.db"));
  return PART_TYPES.flatMap((type) => cat.parts[type].map((it) => ({ type, id: it.id, name: it.name, price: it.price ?? null })));
}

const loadMap = () => (fs.existsSync(MAP) ? readMap(read(MAP)) : new Map());

function loadDns(args) {
  const files = inputFiles(args);
  const dns = readDnsRows(files.map(read));
  const cities = new Set([...dns.values()].map((r) => r.city).filter(Boolean));
  console.log(`Прочитал ${files.length} файл(ов): ${dns.size} товаров DNS${cities.size ? `, город: ${[...cities].join(", ")}` : ""}.`);
  if (cities.size > 1) console.log("⚠ В файлах несколько городов: цены в DNS у разных городов разные.");
  return dns;
}

// ---------------------------------------------------------------- команды

function bookmarklet() {
  const src = fs.readFileSync(path.join(DIR, "bookmarklet.src.js"), "utf8");
  const url = "javascript:" + encodeURIComponent(src);
  fs.writeFileSync(path.join(DIR, "bookmarklet.txt"), url + "\n");
  console.log("Ссылка для закладки записана в tools/dns/bookmarklet.txt.");
  console.log("Firefox: правый клик по панели закладок → «Добавить закладку…», имя «Цены DNS», в поле «Адрес» вставить всё содержимое файла.");
}

async function queries() {
  const list = buildQueries(await parts());
  const data = list.map((q) => ({ type: q.type, query: q.query, url: q.url, parts: q.parts.map((p) => p.name) }));
  const html = fs
    .readFileSync(path.join(DIR, "queries.template.html"), "utf8")
    .replaceAll("__COUNT__", String(list.length))
    .replaceAll("__PARTS__", String(data.reduce((n, q) => n + q.parts.length, 0)))
    .replaceAll("__DATE__", new Date().toLocaleDateString("ru-RU"))
    .replace("__DATA__", JSON.stringify(data).replace(/</g, "\\u003c"));
  const file = path.join(DIR, "queries.html");
  fs.writeFileSync(file, html);
  console.log(`Запросов: ${list.length}. Открой в браузере: ${file}`);
}

async function match(args) {
  const dns = loadDns(args);
  const map = loadMap();
  const list = suggest(await parts(), dns, map);
  if (!list.length) return console.log("У всех деталей каталога уже есть код DNS. Подсказывать нечего.");
  fs.writeFileSync(SUGGEST, suggestCsv(list));
  const sure = list.filter((s) => s.best).length;
  const maybe = list.filter((s) => !s.best && s.cands.length).length;
  console.log(`Деталей без кода: ${list.length}. Подобрал уверенно (похожесть от ${MIN_SCORE}): ${sure}, только варианты: ${maybe}, не нашёл: ${list.length - sure - maybe}.`);
  console.log("Открой tools/dns/map-suggest.csv в Excel:");
  console.log("  • проверь строки с кодом; если код не тот — впиши правильный из «других вариантов» или сотри;");
  console.log("  • строки без кода можно оставить пустыми: их заполнишь, когда соберёшь закладкой нужные страницы.");
  console.log("Потом: node tools/dns-prices.js accept");
}

function accept() {
  if (!fs.existsSync(SUGGEST)) throw new Error("Нет tools/dns/map-suggest.csv. Сначала: node tools/dns-prices.js match <файлы>");
  const map = loadMap();
  const rows = fs.existsSync(MAP) ? [] : [MAP_HEAD];
  let n = 0;
  const codes = new Set(map.values());
  for (const r of readMapRows(read(SUGGEST))) {
    if (map.has(r.id)) continue;
    if (codes.has(r.code)) {
      console.log(`⚠ Код ${r.code} уже стоит у другой детали, ${r.id} пропускаю.`);
      continue;
    }
    codes.add(r.code);
    map.set(r.id, r.code);
    rows.push([r.id, r.code, r.dnsName, r.ourName]);
    n++;
  }
  const body = toCsv(rows).replace(/^﻿/, "");
  if (fs.existsSync(MAP)) {
    const cur = fs.readFileSync(MAP, "utf8");
    fs.writeFileSync(MAP, cur.endsWith("\n") || !cur ? cur + body : cur + "\r\n" + body);
  } else fs.writeFileSync(MAP, "﻿" + body);
  fs.rmSync(SUGGEST);
  console.log(`В карту добавлено: ${n}. Всего с кодом DNS: ${map.size}. Карта: tools/dns/map.csv (её стоит закоммитить).`);
}

async function prices(args) {
  const out = args.find((a) => a.startsWith("--out="))?.slice(6);
  const dns = loadDns(args.filter((a) => !a.startsWith("--")));
  const map = loadMap();
  if (!map.size) throw new Error("Карта пустая: сначала match и accept (см. tools/dns/README.md).");
  const r = buildPrices(await parts(), dns, map);
  const file = out || `dns-prices-${new Date().toISOString().slice(0, 10)}.csv`;
  fs.writeFileSync(file, toCsv([PRICE_HEAD, ...r.rows]));

  console.log(`\nПрайс: ${file} — ${r.rows.length} строк (цена изменилась у ${r.changed.length}, та же у ${r.same}).`);
  if (r.jumps.length) {
    console.log(`\nСкачок больше ${JUMP * 100}% — глянь, тот ли это товар:`);
    for (const j of r.jumps) console.log(`  ${j.part.name}: ${rub(j.old)} → ${rub(j.price)} (${pct(j.old, j.price)})  ${j.dns.url}`);
  }
  if (r.outOfStock.length) {
    console.log(`\nНет в наличии или без цены — в прайс не попали, цена остаётся прежней (${r.outOfStock.length}):`);
    for (const o of r.outOfStock) console.log(`  ${o.part.name}  ${o.dns.url}`);
  }
  if (r.notCollected.length) {
    console.log(`\nЕсть код, но закладкой не собраны (${r.notCollected.length}) — открой страницу товара и нажми закладку:`);
    for (const o of r.notCollected) console.log(`  ${o.part.name} (код ${o.code})`);
  }
  if (r.unmapped.length) console.log(`\nБез кода DNS: ${r.unmapped.length} деталей — их цены не трогаю. Подсказать коды: match.`);
  console.log("\nДальше: Кабинет → Цены → «Загрузить прайс», источник «DNS» и город, дата — сегодня.");
}

// ---------------------------------------------------------------- запуск

const [cmd, ...args] = process.argv.slice(2);
const COMMANDS = { bookmarklet, queries, match, accept, prices };
if (!COMMANDS[cmd]) {
  console.log("Команды: bookmarklet | queries | match <csv|папка>… | accept | prices <csv|папка>… [--out=файл.csv]");
  console.log("Подробно: tools/dns/README.md");
  process.exit(cmd ? 1 : 0);
}
try {
  await COMMANDS[cmd](args);
} catch (e) {
  console.error(e.message);
  process.exit(1);
}
