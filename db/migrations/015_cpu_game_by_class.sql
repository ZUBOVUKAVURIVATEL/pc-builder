-- 015_cpu_game_by_class.sql
-- Игровой индекс процессора из обзоров, отдельно для двух классов игр (Ryzen 5 7500F = 100).
-- Сгенерировано командой: node tools/perf-data.js --migration — из docs/sources/perf-data.xlsx и docs/sources/perf-data-web*.tsv.
-- Класс A — старый движок с упором в процессор (CS2): X3D здесь сильнее, гибридные Intel слабее.
-- Класс B — обычные игры (Cyberpunk, S.T.A.L.K.E.R. 2, Forza). Класс игры — game.cpu_class.
-- Метод тот же, что у видеокарт: log(кадры) = сила процессора + масштаб графика, только графики с упором в процессор.
-- В справочник идут индексы, у которых не меньше 3 замеров; у остальных процессоров остаётся индекс по однопотоку PassMark.
-- Intel 12–14 поколения на DDR4 — отдельные колонки *_ddr4 (14600KF: 106 на DDR4 против 127 на DDR5).
-- Не учитывается S16: ранний тест 7800X3D: у AM5 ещё не было нормального BIOS, AMD в нём занижены (автор, 05.11.2026).
-- Проверка (обзор убран из подгонки целиком): средняя ошибка 7,6 %.
-- Источники:
--   S12 i2HARD (YouTube): серия тестов процессоров в Counter-Strike 2, 12 графиков — канал i2HARD на YouTube (ссылки на видео не сохранялись)
--   S13 i2HARD (YouTube): «Тест R5 9600X в играх» — канал i2HARD на YouTube
--   S14 i2HARD (YouTube): тест Ryzen 5 9500F в играх — канал i2HARD на YouTube
--   S15 i2HARD (YouTube): Core i5-11400 против i5-12400 против Ryzen 5 5600X в играх — канал i2HARD на YouTube
--   S17 i2HARD (YouTube): тест Ryzen 7 9700X (против 7800X3D, i5-14600KF, 7700X, 9600X) — канал i2HARD на YouTube
--   S18 i2HARD (YouTube): «Лучший. Игровой.» — тест Ryzen 7 9800X3D (против i9-14900KF, 7800X3D, 9700X) — канал i2HARD на YouTube
--   W1 ComputerBase: AMD Ryzen 5 7500F im Test (Benchmarks in Spielen); те же замеры, что «CPU-Gaming-Benchmark 2023» — https://www.computerbase.de/artikel/prozessoren/amd-ryzen-5-7500f-test.86216/seite-3

ALTER TABLE cpu ADD COLUMN game_a REAL;
ALTER TABLE cpu ADD COLUMN game_b REAL;
ALTER TABLE cpu ADD COLUMN game_a_ddr4 REAL;
ALTER TABLE cpu ADD COLUMN game_b_ddr4 REAL;
ALTER TABLE cpu ADD COLUMN game_a_family REAL; -- без своих замеров: однопоток × сдвиг семейства по замерам
ALTER TABLE cpu ADD COLUMN game_b_family REAL;
ALTER TABLE game ADD COLUMN cpu_class TEXT; -- 'A' — упор в процессор на старом движке, 'B' — обычная игра

UPDATE game SET cpu_class = CASE WHEN id LIKE 'cs2@%' THEN 'A' ELSE 'B' END;

UPDATE cpu SET game_a = 170.6, game_b = 158.2 WHERE name = 'Ryzen 7 9800X3D';
UPDATE cpu SET game_a = 144.5, game_b = 138.9 WHERE name = 'Ryzen 7 7800X3D';
UPDATE cpu SET game_a = 124, game_b = 138.2 WHERE name = 'Core i9-14900K';
UPDATE cpu SET game_a = 105.1, game_b = 127, game_a_ddr4 = 108.1, game_b_ddr4 = 106.4 WHERE name = 'Core i5-14600KF';
UPDATE cpu SET game_a = 126.4 WHERE name = 'Core Ultra 9 285K';
UPDATE cpu SET game_b = 124.7 WHERE name = 'Core i5-13600K';
UPDATE cpu SET game_a = 124.5 WHERE name = 'Ryzen 9 9950X';
UPDATE cpu SET game_a = 122.4, game_b = 121.1 WHERE name = 'Ryzen 7 9700X';
UPDATE cpu SET game_b = 117.7 WHERE name = 'Ryzen 7 5800X3D';
UPDATE cpu SET game_b = 113 WHERE name = 'Ryzen 7 7700X';
UPDATE cpu SET game_a = 120.9, game_b = 111.8 WHERE name = 'Ryzen 5 9600X';
UPDATE cpu SET game_a = 109.3, game_b = 110.8 WHERE name = 'Ryzen 7 7700';
UPDATE cpu SET game_a = 108.5 WHERE name = 'Core Ultra 7 265K';
UPDATE cpu SET game_b = 105.9 WHERE name = 'Ryzen 5 7600X';
UPDATE cpu SET game_b = 102.7 WHERE name = 'Core i5-14400F';
UPDATE cpu SET game_b = 101.4 WHERE name = 'Core i5-12600K';
UPDATE cpu SET game_b = 80.7 WHERE name = 'Ryzen 5 5600';
UPDATE cpu SET game_b = 70.3 WHERE name = 'Ryzen 5 3600';

-- Сдвиг семейства (медиана «обзоры / однопоток» у измеренных; 7500F = 100 входит в Zen 4):
--   Zen 5 X3D: обычные игры × 0,981 (1 изм.), CS2 × 1,058 (1 изм.)
--   Zen 5: обычные игры × 1,009 (2 изм.), CS2 × 1,033 (3 изм.)
--   Zen 4: обычные игры × 1,016 (4 изм.), CS2 × 1,016 (2 изм.)
--   Raptor Lake: обычные игры × 1,139 (3 изм.), CS2 × 0,976 (2 изм.)
--   Zen 4 X3D: обычные игры × 1,024 (1 изм.), CS2 × 1,065 (1 изм.)
--   Raptor Lake i3/i5: обычные игры × 1,049 (1 изм.)
--   Zen 3 X3D: обычные игры × 1,046 (1 изм.)
--   Zen 3: обычные игры × 0,948 (1 изм.)
--   Zen 2: обычные игры × 1,049 (1 изм.)
--   Alder Lake: обычные игры × 0,988 (1 изм.)
UPDATE cpu SET game_a_family = 105 WHERE id = 'cpu_13600k'; -- Core i5-13600K, Raptor Lake
UPDATE cpu SET game_b_family = 68.4 WHERE id = 'cpu_5500'; -- Ryzen 5 5500, Zen 3
UPDATE cpu SET game_b_family = 137.1, game_a_family = 117.5 WHERE id = 'cpu_13900k'; -- Core i9-13900K, Raptor Lake
UPDATE cpu SET game_b_family = 86.3 WHERE id = 'cpu_12100'; -- Core i3-12100, Alder Lake
UPDATE cpu SET game_b_family = 98.8 WHERE id = 'cpu_13100'; -- Core i3-13100, Raptor Lake i3/i5
UPDATE cpu SET game_b_family = 103.5 WHERE id = 'cpu_14100'; -- Core i3-14100, Raptor Lake i3/i5
UPDATE cpu SET game_b_family = 133.3, game_a_family = 114.2 WHERE id = 'cpu_14700kf'; -- Core i7-14700KF, Raptor Lake
UPDATE cpu SET game_b_family = 103.5 WHERE id = 'cpu_12700kf'; -- Core i7-12700KF, Alder Lake
UPDATE cpu SET game_b_family = 122.9, game_a_family = 105.3 WHERE id = 'cpu_13700f'; -- Core i7-13700F, Raptor Lake
UPDATE cpu SET game_b_family = 90 WHERE id = 'cpu_12400f'; -- Core i5-12400F, Alder Lake
UPDATE cpu SET game_b_family = 86.4 WHERE id = 'cpu_5950x'; -- Ryzen 9 5950X, Zen 3
UPDATE cpu SET game_b_family = 133.3, game_a_family = 138.6 WHERE id = 'cpu_amd_5_7600x3d'; -- Ryzen 5 7600X3D, Zen 4 X3D
UPDATE cpu SET game_a_family = 111.1 WHERE id = 'cpu_amd_7_7700x'; -- Ryzen 7 7700X, Zen 4
UPDATE cpu SET game_b_family = 112.3, game_a_family = 112.2 WHERE id = 'cpu_amd_9_7900x'; -- Ryzen 9 7900X, Zen 4
UPDATE cpu SET game_b_family = 120.1, game_a_family = 123 WHERE id = 'cpu_amd_9_9900x'; -- Ryzen 9 9900X, Zen 5
UPDATE cpu SET game_b_family = 153.5, game_a_family = 165.5 WHERE id = 'cpu_amd_9_9900x3d'; -- Ryzen 9 9900X3D, Zen 5 X3D
UPDATE cpu SET game_b_family = 158.2, game_a_family = 170.6 WHERE id = 'cpu_amd_9_9950x3d'; -- Ryzen 9 9950X3D, Zen 5 X3D
UPDATE cpu SET game_b_family = 72.8 WHERE id = 'cpu_r7_3700x'; -- Ryzen 7 3700X, Zen 2
UPDATE cpu SET game_b_family = 83.6 WHERE id = 'cpu_r5_5600x'; -- Ryzen 5 5600X, Zen 3
UPDATE cpu SET game_b_family = 71 WHERE id = 'cpu_r5_5600g'; -- Ryzen 5 5600G, Zen 3
UPDATE cpu SET game_b_family = 73.3 WHERE id = 'cpu_r7_5700g'; -- Ryzen 7 5700G, Zen 3
UPDATE cpu SET game_b_family = 84.1 WHERE id = 'cpu_r7_5700x'; -- Ryzen 7 5700X, Zen 3
UPDATE cpu SET game_b_family = 85.6 WHERE id = 'cpu_r7_5800x'; -- Ryzen 7 5800X, Zen 3
UPDATE cpu SET game_b_family = 108.3 WHERE id = 'cpu_r7_5700x3d'; -- Ryzen 7 5700X3D, Zen 3 X3D
UPDATE cpu SET game_b_family = 85.9 WHERE id = 'cpu_r9_5900x'; -- Ryzen 9 5900X, Zen 3
UPDATE cpu SET game_b_family = 104.1, game_a_family = 104 WHERE id = 'cpu_r5_7600'; -- Ryzen 5 7600, Zen 4
UPDATE cpu SET game_a_family = 109.8 WHERE id = 'cpu_r5_7600x'; -- Ryzen 5 7600X, Zen 4
UPDATE cpu SET game_b_family = 113.1, game_a_family = 113 WHERE id = 'cpu_r9_7950x'; -- Ryzen 9 7950X, Zen 4
UPDATE cpu SET game_b_family = 121.6 WHERE id = 'cpu_r9_9950x'; -- Ryzen 9 9950X, Zen 5
UPDATE cpu SET game_b_family = 86.3 WHERE id = 'cpu_i3_12100f'; -- Core i3-12100F, Alder Lake
UPDATE cpu SET game_b_family = 106.8 WHERE id = 'cpu_i9_12900k'; -- Core i9-12900K, Alder Lake
UPDATE cpu SET game_b_family = 99.7 WHERE id = 'cpu_i5_13400f'; -- Core i5-13400F, Raptor Lake i3/i5
UPDATE cpu SET game_b_family = 129.2, game_a_family = 110.7 WHERE id = 'cpu_i7_13700k'; -- Core i7-13700K, Raptor Lake

INSERT OR REPLACE INTO meta (key, value) VALUES ('cpu_perf_source', 'Обзоры процессоров в играх (7 источников), Ryzen 5 7500F = 100, классы игр A и B');
INSERT OR REPLACE INTO meta (key, value) VALUES ('cpu_perf_as_of', '2026-11-05');
INSERT OR REPLACE INTO meta (key, value) VALUES ('cpu_perf_holdout_error', '0.076');
