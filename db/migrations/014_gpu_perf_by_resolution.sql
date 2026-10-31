-- 014_gpu_perf_by_resolution.sql
-- Индекс видеокарты отдельно для 1080p и 1440p вместо одного числа на все разрешения (план наполнения данных, шаг 3).
-- Сгенерировано командой: node tools/perf-data.js --migration — из таблицы автора docs/sources/perf-data.xlsx.
-- Метод: из пар восстановлены графики обзоров, на каждое разрешение одна подгонка log(кадры) = сила карты + масштаб графика,
--   RTX 4060 = 100; растр без апскейла, без пар с упором в процессор и полос короче 10 кадров.
-- В справочник идут индексы, у которых не меньше 4 замеров из 2+ игр; у остальных карт остаётся perf_index.
-- 4K не переносим: опорная RTX 4060 (8 ГБ) в 4K упирается в видеопамять и завышает индексы остальных.
-- Проверка на отложенной игре (обзор убран целиком из подгонки): средняя ошибка 11,2 %.
-- perf_index (общий: сортировка, «быстрее ли карта») — теперь 1440p там, где он есть.
-- Источники:
--   S1 3DNews: групповое тестирование 46 видеокарт в The Witcher 3: Wild Hunt — Remastered (В. Косихин) — https://3dnews.ru/1149770/testirovanie-46-videokart-v-the-witcher-3-wild-hunt-remastered
--   S2 3DNews: групповое тестирование 48 видеокарт в Black Myth: Wukong (В. Косихин) — https://3dnews.ru/1110311/gruppovoe-testirovanie-48-videokart-v-black-myth-wukong
--   S3 TechSpot: Battlefield 6 Benchmark, 43 GPUs Tested (Steven Walton) — https://www.techspot.com/review/3042-battlefield-6-benchmark/
--   S4 TechSpot: Gears of War: E-Day GPU Benchmark, 44 GPUs Tested (Steven Walton) — https://www.techspot.com/review/3182-gears-of-war-e-day-benchmarks/
--   S5 TechSpot: Crimson Desert Benchmark, 40 GPUs Tested (Steven Walton) — https://www.techspot.com/article/3104-crimson-desert-benchmark/
--   S6 TechSpot: Doom: The Dark Ages, 36 GPU Benchmark (Steven Walton) — https://www.techspot.com/review/2984-doom-dark-ages-benchmark/
--   S7 TechSpot: Kingdom Come: Deliverance II GPU Benchmark (Steven Walton) — https://www.techspot.com/review/2952-kingdom-come-deliverance-2-benchmark/
--   S8 TechSpot: Assassin's Creed Black Flag Resynced, 50 GPU Benchmark (Steven Walton) — https://www.techspot.com/review/3146-assassins-creed-black-flag-benchmark/
--   S9 TechSpot: Forza Horizon 6 Benchmark, 47 GPUs Tested (Steven Walton) — https://www.techspot.com/article/3128-forza-horizon-6-benchmark/
--   S11 GameGPU: Counter-Strike 2 — PC performance benchmarks (тест видеокарт) — https://en.gamegpu.com/test-gpu/mmorpg-onlajn-igry/counter-strike-2-test-gpu-cpu

ALTER TABLE gpu_model ADD COLUMN perf_1080 REAL;
ALTER TABLE gpu_model ADD COLUMN perf_1440 REAL;

UPDATE gpu_model SET perf_1080 = 338.1, perf_1440 = 407.2, perf_index = 407.2, verify = 0 WHERE id = 'rtx5090'; -- GeForce RTX 5090
UPDATE gpu_model SET perf_1080 = 283.5, perf_1440 = 323.4, perf_index = 323.4, verify = 0 WHERE id = 'rtx4090'; -- GeForce RTX 4090
UPDATE gpu_model SET perf_1080 = 262.5, perf_1440 = 289.3, perf_index = 289.3, verify = 0 WHERE id = 'rtx5080'; -- GeForce RTX 5080
UPDATE gpu_model SET perf_1080 = 237.5, perf_1440 = 260.8, perf_index = 260.8, verify = 0 WHERE id = 'rtx4080s'; -- GeForce RTX 4080 Super
UPDATE gpu_model SET perf_1080 = 234.3, perf_1440 = 258, perf_index = 258, verify = 0 WHERE id = 'rx9070xt'; -- Radeon RX 9070 XT
UPDATE gpu_model SET perf_1080 = 237.3, perf_1440 = 257.4, perf_index = 257.4, verify = 0 WHERE id = 'rtx5070ti'; -- GeForce RTX 5070 Ti
UPDATE gpu_model SET perf_1080 = 233.6, perf_1440 = 257, perf_index = 257, verify = 0 WHERE id = 'rtx4080'; -- GeForce RTX 4080
UPDATE gpu_model SET perf_1080 = 224.8, perf_1440 = 249.3, perf_index = 249.3, verify = 0 WHERE id = 'rx7900xtx'; -- Radeon RX 7900 XTX
UPDATE gpu_model SET perf_1080 = 218, perf_1440 = 236.4, perf_index = 236.4, verify = 0 WHERE id = 'rx9070'; -- Radeon RX 9070
UPDATE gpu_model SET perf_1080 = 209.2, perf_1440 = 223.7, perf_index = 223.7, verify = 0 WHERE id = 'rtx4070tis'; -- GeForce RTX 4070 Ti Super
UPDATE gpu_model SET perf_1080 = 198.8, perf_1440 = 216.9, perf_index = 216.9, verify = 0 WHERE id = 'rx7900xt'; -- Radeon RX 7900 XT
UPDATE gpu_model SET perf_1080 = 199.8, perf_1440 = 209.4, perf_index = 209.4, verify = 0 WHERE id = 'rtx4070ti'; -- GeForce RTX 4070 Ti
UPDATE gpu_model SET perf_1080 = 200.2, perf_1440 = 209.3, perf_index = 209.3, verify = 0 WHERE id = 'rtx5070'; -- GeForce RTX 5070
UPDATE gpu_model SET perf_1080 = 193.2, perf_1440 = 205.9, perf_index = 205.9, verify = 0 WHERE id = 'rx9070gre'; -- Radeon RX 9070 GRE
UPDATE gpu_model SET perf_1080 = 185.4, perf_1440 = 196.1, perf_index = 196.1, verify = 0 WHERE id = 'rtx4070s'; -- GeForce RTX 4070 Super
UPDATE gpu_model SET perf_1080 = 175.6, perf_1440 = 192.6, perf_index = 192.6, verify = 0 WHERE id = 'rtx3090'; -- GeForce RTX 3090
UPDATE gpu_model SET perf_1080 = 168.7, perf_1440 = 182.5, perf_index = 182.5, verify = 0 WHERE id = 'rx7900gre'; -- Radeon RX 7900 GRE
UPDATE gpu_model SET perf_1080 = 159.3, perf_1440 = 172.4, perf_index = 172.4, verify = 0 WHERE id = 'rx6950xt'; -- Radeon RX 6950 XT
UPDATE gpu_model SET perf_1080 = 157.7, perf_1440 = 170.3, perf_index = 170.3, verify = 0 WHERE id = 'rx7800xt'; -- Radeon RX 7800 XT
UPDATE gpu_model SET perf_1080 = 161.3, perf_1440 = 168.9, perf_index = 168.9, verify = 0 WHERE id = 'rtx4070'; -- GeForce RTX 4070
UPDATE gpu_model SET perf_1080 = 154.2, perf_1440 = 168.8, perf_index = 168.8, verify = 0 WHERE id = 'rtx3080'; -- GeForce RTX 3080 10GB
UPDATE gpu_model SET perf_1080 = 155.6, perf_1440 = 157.5, perf_index = 157.5, verify = 0 WHERE id = 'rtx5060ti_16'; -- GeForce RTX 5060 Ti 16GB
UPDATE gpu_model SET perf_1080 = 145.2, perf_1440 = 155.3, perf_index = 155.3, verify = 0 WHERE id = 'rx6800xt'; -- Radeon RX 6800 XT
UPDATE gpu_model SET perf_1080 = 147.3, perf_1440 = 150.4, perf_index = 150.4, verify = 0 WHERE id = 'rx9060xt_16'; -- Radeon RX 9060 XT 16GB
UPDATE gpu_model SET perf_1080 = 138.7, perf_1440 = 147.6, perf_index = 147.6, verify = 0 WHERE id = 'rx7700xt'; -- Radeon RX 7700 XT
UPDATE gpu_model SET perf_1080 = 143.8, perf_1440 = 145, perf_index = 145, verify = 0 WHERE id = 'rx9060xt_8'; -- Radeon RX 9060 XT 8GB
UPDATE gpu_model SET perf_1080 = 146.6, perf_1440 = 141.8, perf_index = 141.8, verify = 0 WHERE id = 'rtx5060ti_8'; -- GeForce RTX 5060 Ti 8GB
UPDATE gpu_model SET perf_1080 = NULL, perf_1440 = 139.9, perf_index = 139.9, verify = 0 WHERE id = 'rtx3070ti'; -- GeForce RTX 3070 Ti
UPDATE gpu_model SET perf_1080 = 127.3, perf_1440 = 137.2, perf_index = 137.2, verify = 0 WHERE id = 'rx6800'; -- Radeon RX 6800
UPDATE gpu_model SET perf_1080 = 130.1, perf_1440 = 131.2, perf_index = 131.2, verify = 0 WHERE id = 'rtx4060ti_16'; -- GeForce RTX 4060 Ti 16GB
UPDATE gpu_model SET perf_1080 = 121.9, perf_1440 = 128.5, perf_index = 128.5, verify = 0 WHERE id = 'rtx3070'; -- GeForce RTX 3070
UPDATE gpu_model SET perf_1080 = 129.3, perf_1440 = 127.7, perf_index = 127.7, verify = 0 WHERE id = 'rtx5060'; -- GeForce RTX 5060
UPDATE gpu_model SET perf_1080 = 122.8, perf_1440 = 122, perf_index = 122, verify = 0 WHERE id = 'rtx4060ti_8'; -- GeForce RTX 4060 Ti 8GB
UPDATE gpu_model SET perf_1080 = 110.3, perf_1440 = 118.8, perf_index = 118.8, verify = 0 WHERE id = 'rtx2080ti'; -- GeForce RTX 2080 Ti
UPDATE gpu_model SET perf_1080 = 110.9, perf_1440 = 116.6, perf_index = 116.6, verify = 0 WHERE id = 'rx6750xt'; -- Radeon RX 6750 XT
UPDATE gpu_model SET perf_1080 = 110.1, perf_1440 = 115.7, perf_index = 115.7, verify = 0 WHERE id = 'rtx3060ti'; -- GeForce RTX 3060 Ti
UPDATE gpu_model SET perf_1080 = 106.6, perf_1440 = 114.6, perf_index = 114.6, verify = 0 WHERE id = 'arc_b580'; -- Intel Arc B580
UPDATE gpu_model SET perf_1080 = 96.9, perf_1440 = 108.6, perf_index = 108.6, verify = 0 WHERE id = 'rx6700xt'; -- Radeon RX 6700 XT
UPDATE gpu_model SET perf_1080 = 100, perf_1440 = 100, perf_index = 100, verify = 0 WHERE id = 'rtx4060'; -- GeForce RTX 4060
UPDATE gpu_model SET perf_1080 = 98.8, perf_1440 = 98, perf_index = 98, verify = 0 WHERE id = 'rx7600xt'; -- Radeon RX 7600 XT
UPDATE gpu_model SET perf_1080 = 91.5, perf_1440 = 96.6, perf_index = 96.6, verify = 0 WHERE id = 'arc_a770_16'; -- Intel Arc A770 16GB
UPDATE gpu_model SET perf_1080 = 89.6, perf_1440 = 95, perf_index = 95, verify = 0 WHERE id = 'arc_b570'; -- Intel Arc B570
UPDATE gpu_model SET perf_1080 = 90.6, perf_1440 = 92.7, perf_index = 92.7, verify = 0 WHERE id = 'rtx5050'; -- GeForce RTX 5050
UPDATE gpu_model SET perf_1080 = 87.7, perf_1440 = 90.9, perf_index = 90.9, verify = 0 WHERE id = 'rtx3060_12'; -- GeForce RTX 3060 12GB
UPDATE gpu_model SET perf_1080 = 91.9, perf_1440 = 88.9, perf_index = 88.9, verify = 0 WHERE id = 'rx7600'; -- Radeon RX 7600
UPDATE gpu_model SET perf_1080 = 84.1, perf_1440 = 85.3, perf_index = 85.3, verify = 0 WHERE id = 'rx5700xt'; -- Radeon RX 5700 XT
UPDATE gpu_model SET perf_1080 = 75.4, perf_1440 = 84.2, perf_index = 84.2, verify = 0 WHERE id = 'arc_a750'; -- Intel Arc A750
UPDATE gpu_model SET perf_1080 = 82.9, perf_1440 = 82.4, perf_index = 82.4, verify = 0 WHERE id = 'rx6650xt'; -- Radeon RX 6650 XT
UPDATE gpu_model SET perf_1080 = 82.3, perf_1440 = 80.6, perf_index = 80.6, verify = 0 WHERE id = 'rx6600xt'; -- Radeon RX 6600 XT
UPDATE gpu_model SET perf_1080 = 71.2, perf_1440 = 75.4, perf_index = 75.4, verify = 0 WHERE id = 'arc_a580'; -- Intel Arc A580
UPDATE gpu_model SET perf_1080 = 72.8, perf_1440 = 71.9, perf_index = 71.9, verify = 0 WHERE id = 'rx6600'; -- Radeon RX 6600
UPDATE gpu_model SET perf_1080 = 66.4, perf_1440 = 69.8, perf_index = 69.8, verify = 0 WHERE id = 'rtx2060'; -- GeForce RTX 2060
UPDATE gpu_model SET perf_1080 = 63.9, perf_1440 = 64.5, perf_index = 64.5, verify = 0 WHERE id = 'rtx3050_8'; -- GeForce RTX 3050 8GB

INSERT OR REPLACE INTO meta (key, value) VALUES ('gpu_perf_source', 'Обзоры видеокарт в играх (10 источников, docs/sources/perf-data.xlsx), RTX 4060 = 100, отдельно 1080p и 1440p');
INSERT OR REPLACE INTO meta (key, value) VALUES ('gpu_perf_as_of', '2026-10-31');
INSERT OR REPLACE INTO meta (key, value) VALUES ('gpu_perf_holdout_error', '0.112');
