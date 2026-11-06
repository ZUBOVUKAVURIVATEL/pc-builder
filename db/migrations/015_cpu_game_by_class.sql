-- 015_cpu_game_by_class.sql
-- Игровой индекс процессора из обзоров, отдельно для двух классов игр (Ryzen 5 7500F = 100).
-- Сгенерировано командой: node tools/perf-data.js --migration — из docs/sources/perf-data.xlsx и docs/sources/perf-data-web*.tsv.
-- Класс A — старый движок с упором в процессор (CS2): X3D здесь сильнее, гибридные Intel слабее.
-- Класс B — обычные игры (Cyberpunk, S.T.A.L.K.E.R. 2, Forza). Класс игры — game.cpu_class.
-- Метод тот же, что у видеокарт: log(кадры) = сила процессора + масштаб графика, только графики с упором в процессор.
-- В справочник идут индексы, у которых не меньше 3 замеров; у остальных процессоров остаётся индекс по однопотоку PassMark.
-- Intel 12–14 поколения на DDR4 — отдельные колонки *_ddr4 (14600KF в обычных играх: 107 на DDR4 против 123,6 на DDR5).
-- Не учитывается S16: ранний тест 7800X3D: у AM5 ещё не было нормального BIOS, AMD в нём занижены (автор, 05.11.2026).
-- Проверка (обзор убран из подгонки целиком): средняя ошибка 7,2 %.
-- Источники:
--   S12 i2HARD (YouTube): серия тестов процессоров в Counter-Strike 2, 12 графиков — канал i2HARD на YouTube (ссылки на видео не сохранялись)
--   S13 i2HARD (YouTube): «Тест R5 9600X в играх» — канал i2HARD на YouTube
--   S14 i2HARD (YouTube): тест Ryzen 5 9500F в играх — канал i2HARD на YouTube
--   S15 i2HARD (YouTube): Core i5-11400 против i5-12400 против Ryzen 5 5600X в играх — канал i2HARD на YouTube
--   S17 i2HARD (YouTube): тест Ryzen 7 9700X (против 7800X3D, i5-14600KF, 7700X, 9600X) — канал i2HARD на YouTube
--   S18 i2HARD (YouTube): «Лучший. Игровой.» — тест Ryzen 7 9800X3D (против i9-14900KF, 7800X3D, 9700X) — канал i2HARD на YouTube
--   W1 ComputerBase: AMD Ryzen 5 7500F im Test (Benchmarks in Spielen); те же замеры, что «CPU-Gaming-Benchmark 2023» — https://www.computerbase.de/artikel/prozessoren/amd-ryzen-5-7500f-test.86216/seite-3
--   W2 ComputerBase: Ryzen 9 9950X & 9900X im Test — Gaming-Benchmarks mit RTX 4090 — https://www.computerbase.de/artikel/prozessoren/ryzen-9-9950x-ryzen-9-9900x-gaming-benchmark-test.89110/seite-2
--   W3 ComputerBase: AMD Ryzen 7 9800X3D im Test — Gaming-Benchmarks — https://www.computerbase.de/artikel/prozessoren/amd-ryzen-7-9800x3d-test.90151/seite-2
--   W4 ComputerBase: AMD Ryzen 5 7600X3D im Test — https://www.computerbase.de/2024-09/amd-ryzen-5-7600x3d-test/
--   W5 ichip.ru: Эксперт сравнил Core i5-14400F, Core i5-12400F и 12400F с разгоном (пересказ ролика YouTube L7LcMoxAuCA) — https://ichip.ru/novosti/ekspert-sravnil-processory-intel-core-i5-14400f-core-i5-12400f-i-core-i5-12400f-s-razgonom-874262/amp

ALTER TABLE cpu ADD COLUMN game_a REAL;
ALTER TABLE cpu ADD COLUMN game_b REAL;
ALTER TABLE cpu ADD COLUMN game_a_ddr4 REAL;
ALTER TABLE cpu ADD COLUMN game_b_ddr4 REAL;
ALTER TABLE cpu ADD COLUMN game_a_family REAL; -- без своих замеров: однопоток × сдвиг семейства по замерам
ALTER TABLE cpu ADD COLUMN game_b_family REAL;
ALTER TABLE game ADD COLUMN cpu_class TEXT; -- 'A' — упор в процессор на старом движке, 'B' — обычная игра

UPDATE game SET cpu_class = CASE WHEN id LIKE 'cs2@%' THEN 'A' ELSE 'B' END;

UPDATE cpu SET game_a = 171.8, game_b = 164.4 WHERE name = 'Ryzen 7 9800X3D';
UPDATE cpu SET game_a = 144.9, game_b = 142.1 WHERE name = 'Ryzen 7 7800X3D';
UPDATE cpu SET game_a = 124.1, game_b = 134 WHERE name = 'Core i9-14900K';
UPDATE cpu SET game_b = 132.3 WHERE name = 'Ryzen 5 7600X3D';
UPDATE cpu SET game_b = 130.4 WHERE name = 'Core i7-14700KF';
UPDATE cpu SET game_b = 123.7 WHERE name = 'Core i5-13600K';
UPDATE cpu SET game_a = 104.9, game_b = 123.6, game_a_ddr4 = 108.3, game_b_ddr4 = 107 WHERE name = 'Core i5-14600KF';
UPDATE cpu SET game_a = 128.4, game_b = 121.2 WHERE name = 'Ryzen 9 9950X';
UPDATE cpu SET game_a = 123.4, game_b = 121.2 WHERE name = 'Ryzen 7 9700X';
UPDATE cpu SET game_a = 127.6, game_b = 120.3 WHERE name = 'Core Ultra 9 285K';
UPDATE cpu SET game_b = 117.4 WHERE name = 'Ryzen 9 9900X';
UPDATE cpu SET game_a = 109.1, game_b = 117.1 WHERE name = 'Core Ultra 7 265K';
UPDATE cpu SET game_b = 115.2 WHERE name = 'Ryzen 7 5800X3D';
UPDATE cpu SET game_a = 121.1, game_b = 114.6 WHERE name = 'Ryzen 5 9600X';
UPDATE cpu SET game_b = 114.1 WHERE name = 'Ryzen 9 7950X';
UPDATE cpu SET game_b = 112.6 WHERE name = 'Ryzen 7 7700X';
UPDATE cpu SET game_b = 111.6 WHERE name = 'Core Ultra 5 245K';
UPDATE cpu SET game_a = 109.4, game_b = 109.8 WHERE name = 'Ryzen 7 7700';
UPDATE cpu SET game_a = 116.8, game_b = 105.7 WHERE name = 'Ryzen 5 7600X';
UPDATE cpu SET game_b = 103.9 WHERE name = 'Core i5-14400F';
UPDATE cpu SET game_b = 101.3 WHERE name = 'Ryzen 5 7600';
UPDATE cpu SET game_b = 100.6 WHERE name = 'Core i5-12600K';
UPDATE cpu SET game_b = 96.2, game_b_ddr4 = 81.3 WHERE name = 'Core i5-12400F';
UPDATE cpu SET game_b = 94.1 WHERE name = 'Ryzen 9 5950X';
UPDATE cpu SET game_b = 86.7 WHERE name = 'Ryzen 5 5600X';
UPDATE cpu SET game_b = 80 WHERE name = 'Core i5-11400F';
UPDATE cpu SET game_b = 80 WHERE name = 'Ryzen 5 5600';
UPDATE cpu SET game_b = 69.7 WHERE name = 'Ryzen 5 3600';

-- Сдвиг семейства (медиана «обзоры / однопоток» у измеренных; 7500F = 100 входит в Zen 4):
--   Zen 5 X3D: обычные игры × 1,020 (1 изм.), CS2 × 1,066 (1 изм.)
--   Zen 5: обычные игры × 1,011 (4 изм.), CS2 × 1,066 (3 изм.)
--   Zen 4: обычные игры × 1,013 (6 изм.), CS2 × 1,032 (3 изм.)
--   Raptor Lake: обычные игры × 1,112 (4 изм.), CS2 × 0,976 (2 изм.)
--   Zen 4 X3D: обычные игры × 1,032 (2 изм.), CS2 × 1,068 (1 изм.)
--   Raptor Lake i3/i5: обычные игры × 1,061 (1 изм.)
--   Zen 3: обычные игры × 0,983 (3 изм.)
--   Alder Lake: обычные игры × 1,018 (2 изм.)
--   Zen 3 X3D: обычные игры × 1,024 (1 изм.)
--   Zen 2: обычные игры × 1,040 (1 изм.)
UPDATE cpu SET game_a_family = 105 WHERE id = 'cpu_13600k'; -- Core i5-13600K, Raptor Lake
UPDATE cpu SET game_b_family = 67.8 WHERE id = 'cpu_5500'; -- Ryzen 5 5500, Zen 3, 16 МБ L3 — якорь Ryzen 5 5600 (тест 4)
UPDATE cpu SET game_b_family = 133.8, game_a_family = 117.5 WHERE id = 'cpu_13900k'; -- Core i9-13900K, Raptor Lake
UPDATE cpu SET game_b_family = 88.9 WHERE id = 'cpu_12100'; -- Core i3-12100, Alder Lake
UPDATE cpu SET game_b_family = 100 WHERE id = 'cpu_13100'; -- Core i3-13100, Raptor Lake i3/i5
UPDATE cpu SET game_b_family = 104.7 WHERE id = 'cpu_14100'; -- Core i3-14100, Raptor Lake i3/i5
UPDATE cpu SET game_a_family = 114.2 WHERE id = 'cpu_14700kf'; -- Core i7-14700KF, Raptor Lake
UPDATE cpu SET game_b_family = 106.6 WHERE id = 'cpu_12700kf'; -- Core i7-12700KF, Alder Lake
UPDATE cpu SET game_b_family = 119.9, game_a_family = 105.3 WHERE id = 'cpu_13700f'; -- Core i7-13700F, Raptor Lake
UPDATE cpu SET game_a_family = 139 WHERE id = 'cpu_amd_5_7600x3d'; -- Ryzen 5 7600X3D, Zen 4 X3D
UPDATE cpu SET game_a_family = 112.9 WHERE id = 'cpu_amd_7_7700x'; -- Ryzen 7 7700X, Zen 4
UPDATE cpu SET game_b_family = 111.9, game_a_family = 114 WHERE id = 'cpu_amd_9_7900x'; -- Ryzen 9 7900X, Zen 4
UPDATE cpu SET game_a_family = 126.8 WHERE id = 'cpu_amd_9_9900x'; -- Ryzen 9 9900X, Zen 5
UPDATE cpu SET game_b_family = 159.5, game_a_family = 166.7 WHERE id = 'cpu_amd_9_9900x3d'; -- Ryzen 9 9900X3D, Zen 5 X3D
UPDATE cpu SET game_b_family = 164.4, game_a_family = 171.8 WHERE id = 'cpu_amd_9_9950x3d'; -- Ryzen 9 9950X3D, Zen 5 X3D
UPDATE cpu SET game_b_family = 72.2 WHERE id = 'cpu_r7_3700x'; -- Ryzen 7 3700X, Zen 2
UPDATE cpu SET game_b_family = 70.4 WHERE id = 'cpu_r5_5600g'; -- Ryzen 5 5600G, Zen 3, 16 МБ L3 — якорь Ryzen 5 5600 (тест 4)
UPDATE cpu SET game_b_family = 72.7 WHERE id = 'cpu_r7_5700g'; -- Ryzen 7 5700G, Zen 3, 16 МБ L3 — якорь Ryzen 5 5600 (тест 4)
UPDATE cpu SET game_b_family = 87.2 WHERE id = 'cpu_r7_5700x'; -- Ryzen 7 5700X, Zen 3
UPDATE cpu SET game_b_family = 88.8 WHERE id = 'cpu_r7_5800x'; -- Ryzen 7 5800X, Zen 3
UPDATE cpu SET game_b_family = 106 WHERE id = 'cpu_r7_5700x3d'; -- Ryzen 7 5700X3D, Zen 3 X3D
UPDATE cpu SET game_b_family = 89.1 WHERE id = 'cpu_r9_5900x'; -- Ryzen 9 5900X, Zen 3
UPDATE cpu SET game_a_family = 105.7 WHERE id = 'cpu_r5_7600'; -- Ryzen 5 7600, Zen 4
UPDATE cpu SET game_a_family = 114.9 WHERE id = 'cpu_r9_7950x'; -- Ryzen 9 7950X, Zen 4
UPDATE cpu SET game_b_family = 88.9 WHERE id = 'cpu_i3_12100f'; -- Core i3-12100F, Alder Lake
UPDATE cpu SET game_b_family = 110.1 WHERE id = 'cpu_i9_12900k'; -- Core i9-12900K, Alder Lake
UPDATE cpu SET game_b_family = 100.8 WHERE id = 'cpu_i5_13400f'; -- Core i5-13400F, Raptor Lake i3/i5
UPDATE cpu SET game_b_family = 126, game_a_family = 110.6 WHERE id = 'cpu_i7_13700k'; -- Core i7-13700K, Raptor Lake

INSERT OR REPLACE INTO meta (key, value) VALUES ('cpu_perf_source', 'Обзоры процессоров в играх (11 источников), Ryzen 5 7500F = 100, классы игр A и B');
INSERT OR REPLACE INTO meta (key, value) VALUES ('cpu_perf_as_of', '2026-11-05');
INSERT OR REPLACE INTO meta (key, value) VALUES ('cpu_perf_holdout_error', '0.072');
