// Данные модели кадров: разбор таблицы автора, подгонка индексов, честная проверка на отложенной игре.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { withExtraRows, presetOf, renderKind, gpuCharts, fitIndex, gpuIndices, holdoutCheck, checkBook, cpuIndices, withMemory } from "../tools/perfdata/fit.js";

const HEAD = ["Деталь A", "Деталь B", "Что сравниваем", "Игра или «среднее»", "Разрешение", "Кадры A", "Кадры B", "B быстрее A", "Стенд", "Источник", "Статус", "Заметка"];
const sheet = (head, rows) => [{ line: 1, cells: head }, ...rows.map((cells, i) => ({ line: i + 2, cells: cells.map(String) }))];

// Три «настоящие» силы: 4060 = 100, 5060 = 130, 9070 XT = 250. Две игры с разным масштабом, по 1080p.
const TRUE = { "GeForce RTX 4060": 100, "GeForce RTX 5060": 130, "Radeon RX 9070 XT": 250 };
function pairsFor(source, game, scale, note = "Пресет High; средн. FPS") {
  const cards = Object.keys(TRUE);
  const rows = [];
  for (let i = 0; i + 1 < cards.length; i++) {
    const [a, b] = [cards[i], cards[i + 1]];
    rows.push([a, b, "видеокарты", game, "1080p", TRUE[a] * scale, TRUE[b] * scale, "", "стенд", source, "в калибровку", note]);
  }
  return rows;
}
const book = {
  Источники: sheet(["Код", "Название обзора"], [["S1", "Игра 1"], ["S2", "Игра 2"], ["S3", "Игра 3"]]),
  Пары: sheet(HEAD, [
    ...pairsFor("S1", "Игра 1", 0.5),
    ...pairsFor("S2", "Игра 2", 1.2),
    ...pairsFor("S3", "Игра 3", 0.8),
    ["GeForce RTX 4060", "Radeon RX 9070 XT", "видеокарты", "Игра 1", "1080p", 250, 250, "", "", "S1", "", "Пресет Very high; средн. FPS; упор в процессор"],
  ]),
  Сцены: sheet(["Игра", "Источник кадров карты", "Источник кадров процессора"], [["Игра 1", "S1", ""]]),
};

describe("данные модели кадров", () => {
  test("пресет и вид рендера из заметки", () => {
    assert.equal(presetOf("Пресет Ultra High + RT Extended (нативное разрешение); средн. FPS"), "Ultra High + RT Extended (нативное разрешение)");
    assert.equal(renderKind("Ultra High, RT выкл. (нативное разрешение)"), "raster");
    assert.equal(renderKind("Extreme+RT (нативное разрешение)"), "rt");
    assert.equal(renderKind("RT Ultra + Balanced (апскейл)"), "upscale");
    assert.equal(renderKind("High (нативное разрешение, TAA)"), "raster");
  });

  test("графики восстанавливаются из пар, «упор в процессор» не попадает", () => {
    const charts = gpuCharts(book);
    assert.equal(charts.length, 3);
    assert.ok(charts.every((c) => c.fps.size === 3));
    assert.ok(!charts.some((c) => c.preset.startsWith("Very high")));
  });

  test("подгонка находит настоящие силы карт при разном масштабе игр", () => {
    const { index, error } = gpuIndices(book)["1080p"];
    for (const [m, v] of Object.entries(TRUE)) assert.ok(Math.abs(index.get(m).value - v) < 0.5, `${m}: ${index.get(m).value}`);
    assert.ok(error < 1e-6);
  });

  test("отложенная игра: подгонка её не видит, а соотношения в ней предсказаны", () => {
    const h = holdoutCheck(book, ["S3"]);
    assert.equal(h.pairs, 3);
    assert.ok(h.error < 1e-6);
  });

  test("проверка таблицы: неизвестная модель и чужой источник", () => {
    const bad = { ...book, Пары: sheet(HEAD, [["GeForce RTX 4060", "Radeon RX 9050 8GB", "видеокарты", "Игра 1", "1080p", 100, 60, "", "", "S9", "", "Пресет High"]]) };
    const r = checkBook(bad, { gpu: new Set(["GeForce RTX 4060"]), cpu: new Set() });
    assert.deepEqual(r.unknownModels, [["Radeon RX 9050 8GB", 1]]);
    assert.match(r.errors[0].text, /S9/);
    assert.equal(fitIndex([], {}).missingRef, true);
  });

  test("процессоры: классы игр, Intel на DDR4 отдельно, несвязанные с опорой — в unlinked", () => {
    assert.equal(withMemory("Core i5-14600KF", "DDR4"), "Core i5-14600KF (DDR4)");
    assert.equal(withMemory("Core i5-14600KF", "DDR5"), "Core i5-14600KF");
    assert.equal(withMemory("Ryzen 7 5800X3D", "DDR4"), "Ryzen 7 5800X3D");
    const P = (a, b, game, fa, fb, src, note) => [a, b, "процессоры", game, "1080p", fa, fb, "", "", src, "", note];
    const cpuBook = {
      Источники: sheet(["Код"], [["S1"], ["S2"]]),
      "Типы игр": sheet(["Игра", "Класс"], [["CS2", "A — старый движок"], ["Игра Б", "B — обычная игра"]]),
      Пары: sheet(HEAD, [
        P("Ryzen 5 7500F", "Ryzen 7 9800X3D", "CS2", 400, 700, "S1", "График 1; A: DDR5-6000; B: DDR5-6000"),
        P("Ryzen 5 7500F", "Ryzen 7 9800X3D", "Игра Б", 100, 150, "S1", "График 2; A: DDR5-6000; B: DDR5-6000"),
        P("Ryzen 5 7500F", "Core i5-14600KF", "Игра Б", 100, 106, "S1", "График 2; A: DDR5-6000; B: DDR4-3600"),
        P("Core i5-11400F", "Ryzen 5 5600X", "Игра Б", 90, 95, "S2", "График 1; A: DDR4-3200; B: DDR4-3200"),
      ]),
    };
    const r = cpuIndices(cpuBook, { exclude: new Map() });
    assert.equal(cpuIndices(cpuBook, { exclude: new Map([["S1", "тест"]]) }).B.index.size, 0);
    assert.equal(Math.round(r.A.index.get("Ryzen 7 9800X3D").value), 175);
    assert.equal(Math.round(r.B.index.get("Ryzen 7 9800X3D").value), 150);
    assert.equal(Math.round(r.B.index.get("Core i5-14600KF (DDR4)").value), 106);
    assert.deepEqual(r.B.unlinked.sort(), ["Core i5-11400F", "Ryzen 5 5600X"]);
  });

  test("пары из интернета добавляются к книге по именам колонок", () => {
    const extra = withExtraRows(book, {
      Источники: "Код\tНазвание обзора\nW1\tобзор",
      Пары: "Источник\tДеталь A\tДеталь B\tЧто сравниваем\tИгра или «среднее»\tРазрешение\tКадры A\tКадры B\nW1\tGeForce RTX 4060\tGeForce RTX 5060\tвидеокарты\tИгра 4\t1080p\t100\t130",
    });
    assert.equal(extra.Пары.length, book.Пары.length + 1);
    assert.equal(checkBook(extra, { gpu: new Set(Object.keys(TRUE)), cpu: new Set() }).errors.length, 0);
    assert.throws(() => withExtraRows(book, { Пары: "Нет такой\nx" }), /Нет такой/);
  });
});
