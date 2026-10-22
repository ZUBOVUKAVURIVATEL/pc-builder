-- 004_cpu_passmark.sql
-- Скорость процессоров по PassMark вместо черновых оценок Cinebench R23.
-- Цифры собраны и сверены автором проекта (тирлист процессоров, 21.10.2026):
--   pm_single — Single Thread Rating (однопоток): отзывчивость системы, офисные задачи;
--   pm_multi  — CPU Mark (многопоток): монтаж, 3D, нейросети.
-- Где у PassMark варианты с F и без F расходятся больше чем на 4 %, взята середина диапазона.
-- Источники: https://www.cpubenchmark.net/single-thread и страницы по сокетам https://www.cpubenchmark.net/socket-type/…
-- Игровой индекс (game_index) этой миграцией НЕ меняется: как считать его — решение автора, поэтому verify остаётся 1.

ALTER TABLE cpu ADD COLUMN pm_single INTEGER;  -- PassMark Single Thread Rating
ALTER TABLE cpu ADD COLUMN pm_multi INTEGER;   -- PassMark CPU Mark

UPDATE cpu SET pm_single = 5090, pm_multi = 67200 WHERE id = 'cpu_intel_ultra_9_285k';  -- Core Ultra 9 285K
UPDATE cpu SET pm_single = 4930, pm_multi = 58600 WHERE id = 'cpu_intel_ultra_7_265k';  -- Core Ultra 7 265K (KF)
UPDATE cpu SET pm_single = 4740, pm_multi = 70100 WHERE id = 'cpu_amd_9_9950x3d';  -- Ryzen 9 9950X3D
UPDATE cpu SET pm_single = 4730, pm_multi = 65700 WHERE id = 'cpu_r9_9950x';  -- Ryzen 9 9950X
UPDATE cpu SET pm_single = 4720, pm_multi = 43000 WHERE id = 'cpu_intel_ultra_5_245k';  -- Core Ultra 5 245K (KF)
UPDATE cpu SET pm_single = 4690, pm_multi = 58200 WHERE id = 'cpu_14900k';  -- Core i9-14900K (KF)
UPDATE cpu SET pm_single = 4680, pm_multi = 36900 WHERE id = 'cpu_r7_9700x';  -- Ryzen 7 9700X (F)
UPDATE cpu SET pm_single = 4670, pm_multi = 54300 WHERE id = 'cpu_amd_9_9900x';  -- Ryzen 9 9900X
UPDATE cpu SET pm_single = 4630, pm_multi = 56000 WHERE id = 'cpu_amd_9_9900x3d';  -- Ryzen 9 9900X3D
UPDATE cpu SET pm_single = 4600, pm_multi = 58000 WHERE id = 'cpu_13900k';  -- Core i9-13900K (KF)
UPDATE cpu SET pm_single = 4570, pm_multi = 30000 WHERE id = 'cpu_r5_9600x';  -- Ryzen 5 9600X
UPDATE cpu SET pm_single = 4470, pm_multi = 51900 WHERE id = 'cpu_14700kf';  -- Core i7-14700K (KF)
UPDATE cpu SET pm_single = 4420, pm_multi = 39900 WHERE id = 'cpu_amd_7_9800x3d';  -- Ryzen 7 9800X3D
UPDATE cpu SET pm_single = 4410, pm_multi = 30900 WHERE id = 'cpu_intel_ultra_5_225';  -- Core Ultra 5 225 (F)
UPDATE cpu SET pm_single = 4330, pm_multi = 45600 WHERE id = 'cpu_i7_13700k';  -- Core i7-13700K (KF)
UPDATE cpu SET pm_single = 4260, pm_multi = 38400 WHERE id = 'cpu_14600kf';  -- Core i5-14600K (KF)
UPDATE cpu SET pm_single = 4250, pm_multi = 62100 WHERE id = 'cpu_r9_7950x';  -- Ryzen 9 7950X
UPDATE cpu SET pm_single = 4220, pm_multi = 51200 WHERE id = 'cpu_amd_9_7900x';  -- Ryzen 9 7900X
UPDATE cpu SET pm_single = 4180, pm_multi = 35500 WHERE id = 'cpu_amd_7_7700x';  -- Ryzen 7 7700X
UPDATE cpu SET pm_single = 4130, pm_multi = 41100 WHERE id = 'cpu_i9_12900k';  -- Core i9-12900K (KF)
UPDATE cpu SET pm_single = 4130, pm_multi = 28300 WHERE id = 'cpu_r5_7600x';  -- Ryzen 5 7600X
UPDATE cpu SET pm_single = 4120, pm_multi = 36750 WHERE id = 'cpu_13700f';  -- Core i7-13700 (F): 35 800–37 700
UPDATE cpu SET pm_single = 4110, pm_multi = 37400 WHERE id = 'cpu_13600k';  -- Core i5-13600K (KF)
UPDATE cpu SET pm_single = 4050, pm_multi = 34300 WHERE id = 'cpu_amd_7_7700';  -- Ryzen 7 7700
UPDATE cpu SET pm_single = 4000, pm_multi = 34200 WHERE id = 'cpu_12700kf';  -- Core i7-12700K (KF)
UPDATE cpu SET pm_single = 3920, pm_multi = 31400 WHERE id = 'cpu_amd_7_8700g';  -- Ryzen 7 8700G (F)
UPDATE cpu SET pm_single = 3920, pm_multi = 31400 WHERE id = 'cpu_amd_7_8700f';  -- Ryzen 7 8700G (F)
UPDATE cpu SET pm_single = 3920, pm_multi = 27500 WHERE id = 'cpu_i5_12600k';  -- Core i5-12600K (KF)
UPDATE cpu SET pm_single = 3910, pm_multi = 27000 WHERE id = 'cpu_r5_7600';  -- Ryzen 5 7600
UPDATE cpu SET pm_single = 3880, pm_multi = 25200 WHERE id = 'cpu_r5_8600g';  -- Ryzen 5 8600G
UPDATE cpu SET pm_single = 3870, pm_multi = 21400 WHERE id = 'cpu_amd_5_8500g';  -- Ryzen 5 8500G
UPDATE cpu SET pm_single = 3820, pm_multi = 26500 WHERE id = 'cpu_amd_5_7500f';  -- Ryzen 5 7500F
UPDATE cpu SET pm_single = 3770, pm_multi = 15400 WHERE id = 'cpu_14100';  -- Core i3-14100 (F)
UPDATE cpu SET pm_single = 3760, pm_multi = 34300 WHERE id = 'cpu_amd_7_7800x3d';  -- Ryzen 7 7800X3D
UPDATE cpu SET pm_single = 3740, pm_multi = 25400 WHERE id = 'cpu_i5_14400f';  -- Core i5-14400 (F)
UPDATE cpu SET pm_single = 3680, pm_multi = 24400 WHERE id = 'cpu_amd_5_8400f';  -- Ryzen 5 8400F
UPDATE cpu SET pm_single = 3630, pm_multi = 24400 WHERE id = 'cpu_i5_13400f';  -- Core i5-13400 (F): 23 900–24 900
UPDATE cpu SET pm_single = 3610, pm_multi = 25900 WHERE id = 'cpu_amd_5_7600x3d';  -- Ryzen 5 7600X3D
UPDATE cpu SET pm_single = 3600, pm_multi = 14700 WHERE id = 'cpu_13100';  -- Core i3-13100 (F)
UPDATE cpu SET pm_single = 3480, pm_multi = 19500 WHERE id = 'cpu_12400f';  -- Core i5-12400 (F)
UPDATE cpu SET pm_single = 3480, pm_multi = 45200 WHERE id = 'cpu_5950x';  -- Ryzen 9 5950X
UPDATE cpu SET pm_single = 3460, pm_multi = 38900 WHERE id = 'cpu_r9_5900x';  -- Ryzen 9 5900X
UPDATE cpu SET pm_single = 3450, pm_multi = 27700 WHERE id = 'cpu_r7_5800x';  -- Ryzen 7 5800X
UPDATE cpu SET pm_single = 3390, pm_multi = 26500 WHERE id = 'cpu_r7_5700x';  -- Ryzen 7 5700X
UPDATE cpu SET pm_single = 3380, pm_multi = 24300 WHERE id = 'cpu_i7_11700k';  -- Core i7-11700K (KF)
UPDATE cpu SET pm_single = 3370, pm_multi = 21800 WHERE id = 'cpu_r5_5600x';  -- Ryzen 5 5600X
UPDATE cpu SET pm_single = 3335, pm_multi = 13250 WHERE id = 'cpu_12100';  -- Core i3-12100 (F): 3 240–3 430 / 12 500–14 000
UPDATE cpu SET pm_single = 3335, pm_multi = 13250 WHERE id = 'cpu_i3_12100f';  -- Core i3-12100 (F): 3 240–3 430 / 12 500–14 000
UPDATE cpu SET pm_single = 3280, pm_multi = 24200 WHERE id = 'cpu_r7_5700g';  -- Ryzen 7 5700G
UPDATE cpu SET pm_single = 3250, pm_multi = 21500 WHERE id = 'cpu_5600';  -- Ryzen 5 5600
UPDATE cpu SET pm_single = 3230, pm_multi = 28300 WHERE id = 'cpu_r7_5800x3d';  -- Ryzen 7 5800X3D
UPDATE cpu SET pm_single = 3180, pm_multi = 19600 WHERE id = 'cpu_r5_5600g';  -- Ryzen 5 5600G
UPDATE cpu SET pm_single = 3120, pm_multi = 22200 WHERE id = 'cpu_i9_10900k';  -- Core i9-10900K (KF)
UPDATE cpu SET pm_single = 3060, pm_multi = 19200 WHERE id = 'cpu_5500';  -- Ryzen 5 5500
UPDATE cpu SET pm_single = 3040, pm_multi = 18500 WHERE id = 'cpu_i7_10700k';  -- Core i7-10700K (KF)
UPDATE cpu SET pm_single = 2980, pm_multi = 16900 WHERE id = 'cpu_i5_11400f';  -- Core i5-11400 (F)
UPDATE cpu SET pm_single = 2970, pm_multi = 26300 WHERE id = 'cpu_r7_5700x3d';  -- Ryzen 7 5700X3D
UPDATE cpu SET pm_single = 2910, pm_multi = 14200 WHERE id = 'cpu_i5_10600k';  -- Core i5-10600K (KF)
UPDATE cpu SET pm_single = 2910, pm_multi = 18000 WHERE id = 'cpu_i9_9900k';  -- Core i9-9900K (KF)
UPDATE cpu SET pm_single = 2860, pm_multi = 14400 WHERE id = 'cpu_i7_9700k';  -- Core i7-9700K (KF)
UPDATE cpu SET pm_single = 2710, pm_multi = 13600 WHERE id = 'cpu_i7_8700k';  -- Core i7-8700K
UPDATE cpu SET pm_single = 2650, pm_multi = 22400 WHERE id = 'cpu_r7_3700x';  -- Ryzen 7 3700X
UPDATE cpu SET pm_single = 2560, pm_multi = 17600 WHERE id = 'cpu_r5_3600';  -- Ryzen 5 3600
UPDATE cpu SET pm_single = 2560, pm_multi = 12100 WHERE id = 'cpu_i5_10400f';  -- Core i5-10400 (F)
UPDATE cpu SET pm_single = 2420, pm_multi = 9500 WHERE id = 'cpu_i5_9400f';  -- Core i5-9400 (F)
UPDATE cpu SET pm_single = 2410, pm_multi = 17400 WHERE id = 'cpu_r7_2700x';  -- Ryzen 7 2700X
UPDATE cpu SET pm_single = 2360, pm_multi = 9200 WHERE id = 'cpu_i5_8400';  -- Core i5-8400
UPDATE cpu SET pm_single = 2230, pm_multi = 13100 WHERE id = 'cpu_r5_2600';  -- Ryzen 5 2600
UPDATE cpu SET pm_single = 2060, pm_multi = 12200 WHERE id = 'cpu_r5_1600';  -- Ryzen 5 1600
UPDATE cpu SET pm_single = 2000, pm_multi = 14700 WHERE id = 'cpu_r7_1700';  -- Ryzen 7 1700

-- Черновой Cinebench больше не нужен: его заменил PassMark.
ALTER TABLE cpu DROP COLUMN cb23_multi;

INSERT INTO meta (key, value) VALUES ('cpu_bench_source', 'PassMark CPU Mark и Single Thread Rating')
  ON CONFLICT(key) DO UPDATE SET value = excluded.value;
INSERT INTO meta (key, value) VALUES ('cpu_bench_as_of', '2026-10-21')
  ON CONFLICT(key) DO UPDATE SET value = excluded.value;
