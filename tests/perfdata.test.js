// Данные модели кадров: разбор таблицы автора, подгонка индексов, честная проверка на отложенной игре.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { presetOf, renderKind, gpuCharts, fitIndex, gpuIndices, holdoutCheck, checkBook } from "../tools/perfdata/fit.js";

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
});
