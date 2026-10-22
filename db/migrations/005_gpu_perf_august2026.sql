-- 005_gpu_perf_august2026.sql
-- Производительность видеокарт из одного источника вместо черновых оценок.
-- Цифры собраны и сверены автором проекта (тирлист видеокарт, 21.10.2026):
--   основа — рейтинг «Мой Компьютер», август 2026: тесты TechPowerUp, RTX 4060 = 100,
--   растр без апскейлеров и трассировки лучей (для 2080 Ti и быстрее — 4K, для остальных — 1080p);
--   карт, которых в рейтинге нет, досчитаны в той же шкале: X = якорь × (X / якорь) по базе TechPowerUp,
--   а варианты по памяти — по разнице в тестах Tom's Hardware, TechSpot, ComputerBase.
-- Пометка у строки: «рейтинг» — число с картинки; «расчёт» — досчитано, точность около ±3–5 %;
-- «как у …» — варианта нет ни в рейтинге, ни в расчёте: взята базовая модель (нехватку памяти движок штрафует отдельно).
-- Январские значения (25 карт из benchmarks.js) тоже заменены рейтингом, чтобы вся шкала была из одного источника:
-- расхождение с ними не больше 10 %.
-- verify = 0 — индекс взят из рейтинга или расчёта; verify = 1 — проверить (варианты по памяти, грубая оценка,
-- характеристики новых моделей, записанные по документации производителей).
-- Источники:
--   https://www.techpowerup.com/gpu-specs/ (Relative Performance)
--   https://www.tomshardware.com/reviews/gpu-hierarchy,4388.html (и архивы 2020–21, 2022–24)
--   https://www.techspot.com/review/2581-nvidia-rtx-3060-8gb/
--   https://www.computerbase.de/2018-07/geforce-gt-1030-benchmark/
--   https://www.techspot.com/review/1675-nvidia-geforce-gtx-1050-3gb/

-- 1. Модели, которые уже были в справочнике
UPDATE gpu_model SET perf_index = 410, verify = 0 WHERE id = 'rtx5090';  -- GeForce RTX 5090: было 420; рейтинг
UPDATE gpu_model SET perf_index = 310, verify = 0 WHERE id = 'rtx4090';  -- GeForce RTX 4090: было 325; рейтинг
UPDATE gpu_model SET perf_index = 270, verify = 0 WHERE id = 'rtx5080';  -- GeForce RTX 5080: было 285; рейтинг
UPDATE gpu_model SET perf_index = 240, verify = 0 WHERE id = 'rtx4080s';  -- GeForce RTX 4080 Super: было 260; рейтинг
UPDATE gpu_model SET perf_index = 240, verify = 0 WHERE id = 'rtx4080';  -- GeForce RTX 4080: было 255; рейтинг
UPDATE gpu_model SET perf_index = 240, verify = 0 WHERE id = 'rx7900xtx';  -- Radeon RX 7900 XTX: было 250; рейтинг
UPDATE gpu_model SET perf_index = 235, verify = 0 WHERE id = 'rtx5070ti';  -- GeForce RTX 5070 Ti: было 245; рейтинг
UPDATE gpu_model SET perf_index = 225, verify = 0 WHERE id = 'rx9070xt';  -- Radeon RX 9070 XT: было 230; рейтинг
UPDATE gpu_model SET perf_index = 205, verify = 0 WHERE id = 'rx7900xt';  -- Radeon RX 7900 XT: было 220; рейтинг
UPDATE gpu_model SET perf_index = 205, verify = 0 WHERE id = 'rtx3090ti';  -- GeForce RTX 3090 Ti: было 198; рейтинг
UPDATE gpu_model SET perf_index = 200, verify = 0 WHERE id = 'rtx4070tis';  -- GeForce RTX 4070 Ti Super: было 210; рейтинг
UPDATE gpu_model SET perf_index = 200, verify = 0 WHERE id = 'rx9070';  -- Radeon RX 9070: было 205; рейтинг
UPDATE gpu_model SET perf_index = 185, verify = 0 WHERE id = 'rtx4070ti';  -- GeForce RTX 4070 Ti: было 190; рейтинг
UPDATE gpu_model SET perf_index = 185, verify = 0 WHERE id = 'rtx5070';  -- GeForce RTX 5070: было 190; рейтинг
UPDATE gpu_model SET perf_index = 180, verify = 0 WHERE id = 'rtx3090';  -- GeForce RTX 3090: было 182; рейтинг
UPDATE gpu_model SET perf_index = 180, verify = 0 WHERE id = 'rtx3080ti';  -- GeForce RTX 3080 Ti: было 178; рейтинг
UPDATE gpu_model SET perf_index = 170, verify = 0 WHERE id = 'rtx4070s';  -- GeForce RTX 4070 Super: было 175; рейтинг
UPDATE gpu_model SET perf_index = 170, verify = 0 WHERE id = 'rx7900gre';  -- Radeon RX 7900 GRE: было 180; рейтинг
UPDATE gpu_model SET perf_index = 168, verify = 0 WHERE id = 'rtx3080_12';  -- GeForce RTX 3080 12GB: было 167; расчёт: RTX 3080 × разница в тестах Tom's Hardware (1080p и 1440p)
UPDATE gpu_model SET perf_index = 165, verify = 0 WHERE id = 'rx6950xt';  -- Radeon RX 6950 XT: было 200; рейтинг
UPDATE gpu_model SET perf_index = 165, verify = 0 WHERE id = 'rtx4070';  -- GeForce RTX 4070: было 160; рейтинг
UPDATE gpu_model SET perf_index = 160, verify = 0 WHERE id = 'rx6900xt';  -- Radeon RX 6900 XT: было 190; рейтинг
UPDATE gpu_model SET perf_index = 160, verify = 0 WHERE id = 'rtx3080';  -- GeForce RTX 3080 10GB: было 160; рейтинг
UPDATE gpu_model SET perf_index = 160, verify = 0 WHERE id = 'rx7800xt';  -- Radeon RX 7800 XT: было 165; рейтинг
UPDATE gpu_model SET perf_index = 155, verify = 0 WHERE id = 'rx6800xt';  -- Radeon RX 6800 XT: было 180; рейтинг
UPDATE gpu_model SET perf_index = 140, verify = 0 WHERE id = 'rtx5060ti_16';  -- GeForce RTX 5060 Ti 16GB: было 140; рейтинг
UPDATE gpu_model SET perf_index = 140, verify = 0 WHERE id = 'rtx5060ti_8';  -- GeForce RTX 5060 Ti 8GB: было 136; рейтинг
UPDATE gpu_model SET perf_index = 140, verify = 0 WHERE id = 'rx7700xt';  -- Radeon RX 7700 XT: было 135; рейтинг
UPDATE gpu_model SET perf_index = 135, verify = 0 WHERE id = 'rx9060xt_16';  -- Radeon RX 9060 XT 16GB: было 134; рейтинг
UPDATE gpu_model SET perf_index = 135, verify = 0 WHERE id = 'rtx3070ti';  -- GeForce RTX 3070 Ti: было 133; рейтинг
UPDATE gpu_model SET perf_index = 130, verify = 0 WHERE id = 'rx6800';  -- Radeon RX 6800: было 155; рейтинг
UPDATE gpu_model SET perf_index = 130, verify = 0 WHERE id = 'rx9060xt_8';  -- Radeon RX 9060 XT 8GB: было 130; рейтинг
UPDATE gpu_model SET perf_index = 130, verify = 0 WHERE id = 'rtx3070';  -- GeForce RTX 3070: было 124; рейтинг
UPDATE gpu_model SET perf_index = 125, verify = 0 WHERE id = 'rtx2080ti';  -- GeForce RTX 2080 Ti: было 122; рейтинг
UPDATE gpu_model SET perf_index = 125, verify = 0 WHERE id = 'rtx4060ti_8';  -- GeForce RTX 4060 Ti 8GB: было 120; рейтинг
UPDATE gpu_model SET perf_index = 125, verify = 0 WHERE id = 'rtx4060ti_16';  -- GeForce RTX 4060 Ti 16GB: было 121; рейтинг
UPDATE gpu_model SET perf_index = 120, verify = 0 WHERE id = 'rtx5060';  -- GeForce RTX 5060: было 122; рейтинг
UPDATE gpu_model SET perf_index = 120, verify = 0 WHERE id = 'rx6750xt';  -- Radeon RX 6750 XT: было 119; рейтинг
UPDATE gpu_model SET perf_index = 110, verify = 0 WHERE id = 'rtx3060ti';  -- GeForce RTX 3060 Ti: было 108; рейтинг
UPDATE gpu_model SET perf_index = 110, verify = 0 WHERE id = 'rx6700xt';  -- Radeon RX 6700 XT: было 110; рейтинг
UPDATE gpu_model SET perf_index = 100, verify = 0 WHERE id = 'rtx2080s';  -- GeForce RTX 2080 Super: было 108; рейтинг
UPDATE gpu_model SET perf_index = 100, verify = 0 WHERE id = 'rx7600xt';  -- Radeon RX 7600 XT: было 103; рейтинг
UPDATE gpu_model SET perf_index = 100, verify = 0 WHERE id = 'rtx4060';  -- GeForce RTX 4060: было 100; рейтинг
UPDATE gpu_model SET perf_index = 100, verify = 0 WHERE id = 'arc_b580';  -- Intel Arc B580: было 105; рейтинг
UPDATE gpu_model SET perf_index = 97, verify = 0 WHERE id = 'rtx5050';  -- GeForce RTX 5050: было 90; рейтинг
UPDATE gpu_model SET perf_index = 97, verify = 0 WHERE id = 'rtx2080';  -- GeForce RTX 2080: было 103; рейтинг
UPDATE gpu_model SET perf_index = 94, verify = 0 WHERE id = 'rx7600';  -- Radeon RX 7600: было 95; рейтинг
UPDATE gpu_model SET perf_index = 94, verify = 0 WHERE id = 'rx6650xt';  -- Radeon RX 6650 XT: было 95; рейтинг
UPDATE gpu_model SET perf_index = 94, verify = 0 WHERE id = 'rx6700';  -- Radeon RX 6700 10GB: было 100; рейтинг
UPDATE gpu_model SET perf_index = 90, verify = 0 WHERE id = 'rtx2070s';  -- GeForce RTX 2070 Super: было 98; рейтинг
UPDATE gpu_model SET perf_index = 90, verify = 0 WHERE id = 'gtx1080ti';  -- GeForce GTX 1080 Ti: было 93; рейтинг
UPDATE gpu_model SET perf_index = 90, verify = 0 WHERE id = 'arc_a770_16';  -- Intel Arc A770 16GB: было 95; рейтинг
UPDATE gpu_model SET perf_index = 90, verify = 1 WHERE id = 'arc_a770_8';  -- Intel Arc A770 8GB: было 92; как у Arc A770 16GB
UPDATE gpu_model SET perf_index = 85, verify = 0 WHERE id = 'arc_b570';  -- Intel Arc B570: было 92; рейтинг
UPDATE gpu_model SET perf_index = 85, verify = 0 WHERE id = 'rtx3060_12';  -- GeForce RTX 3060 12GB: было 85; рейтинг
UPDATE gpu_model SET perf_index = 85, verify = 0 WHERE id = 'rx6600xt';  -- Radeon RX 6600 XT: было 90; рейтинг
UPDATE gpu_model SET perf_index = 80, verify = 0 WHERE id = 'arc_a750';  -- Intel Arc A750: было 88; рейтинг
UPDATE gpu_model SET perf_index = 80, verify = 0 WHERE id = 'rx5700xt';  -- Radeon RX 5700 XT: было 86; рейтинг
UPDATE gpu_model SET perf_index = 80, verify = 0 WHERE id = 'rtx2070';  -- GeForce RTX 2070: было 87; рейтинг
UPDATE gpu_model SET perf_index = 75, verify = 0 WHERE id = 'rx6600';  -- Radeon RX 6600: было 80; рейтинг
UPDATE gpu_model SET perf_index = 75, verify = 0 WHERE id = 'arc_a580';  -- Intel Arc A580: было 78; рейтинг
UPDATE gpu_model SET perf_index = 73, verify = 0 WHERE id = 'rtx2060s';  -- GeForce RTX 2060 Super: было 84; рейтинг
UPDATE gpu_model SET perf_index = 73, verify = 0 WHERE id = 'vega64';  -- Radeon RX Vega 64: было 64; рейтинг
UPDATE gpu_model SET perf_index = 73, verify = 0 WHERE id = 'rtx3060_8';  -- GeForce RTX 3060 8GB: было 75; расчёт: RTX 3060 12GB ÷ 1,17 (Hardware Unboxed, TechSpot)
UPDATE gpu_model SET perf_index = 70, verify = 0 WHERE id = 'rtx2060_12';  -- GeForce RTX 2060 12GB: было 77; расчёт: между RTX 2060 и 2060 Super, ближе к 2060
UPDATE gpu_model SET perf_index = 68, verify = 0 WHERE id = 'rtx2060';  -- GeForce RTX 2060: было 74; рейтинг
UPDATE gpu_model SET perf_index = 68, verify = 0 WHERE id = 'rx5700';  -- Radeon RX 5700: было 78; рейтинг
UPDATE gpu_model SET perf_index = 65, verify = 0 WHERE id = 'gtx1080';  -- GeForce GTX 1080: было 74; рейтинг
UPDATE gpu_model SET perf_index = 65, verify = 0 WHERE id = 'gtx1070ti';  -- GeForce GTX 1070 Ti: было 68; рейтинг
UPDATE gpu_model SET perf_index = 65, verify = 0 WHERE id = 'rx5600xt';  -- Radeon RX 5600 XT: было 72; рейтинг
UPDATE gpu_model SET perf_index = 60, verify = 0 WHERE id = 'vega56';  -- Radeon RX Vega 56: было 57; рейтинг
UPDATE gpu_model SET perf_index = 60, verify = 0 WHERE id = 'gtx1070';  -- GeForce GTX 1070: было 61; рейтинг
UPDATE gpu_model SET perf_index = 59, verify = 0 WHERE id = 'rtx3050_8';  -- GeForce RTX 3050 8GB: было 65; расчёт: база TechPowerUp от GTX 1660 Ti/Super, GTX 1070, Vega 56; в рейтинге строка 3050 смешана
UPDATE gpu_model SET perf_index = 56, verify = 0 WHERE id = 'gtx1660ti';  -- GeForce GTX 1660 Ti: было 63; рейтинг
UPDATE gpu_model SET perf_index = 56, verify = 0 WHERE id = 'gtx1660s';  -- GeForce GTX 1660 Super: было 62; рейтинг
UPDATE gpu_model SET perf_index = 52, verify = 0 WHERE id = 'gtx1660';  -- GeForce GTX 1660: было 56; рейтинг
UPDATE gpu_model SET perf_index = 50, verify = 0 WHERE id = 'rx590';  -- Radeon RX 590: было 46; рейтинг
UPDATE gpu_model SET perf_index = 47, verify = 0 WHERE id = 'rtx3050_6';  -- GeForce RTX 3050 6GB: было 52; расчёт: RTX 3050 8GB × 0,8 (ComputerBase)
UPDATE gpu_model SET perf_index = 46, verify = 0 WHERE id = 'gtx1650s';  -- GeForce GTX 1650 Super: было 48; рейтинг
UPDATE gpu_model SET perf_index = 46, verify = 0 WHERE id = 'rx6500xt';  -- Radeon RX 6500 XT: было 45; рейтинг
UPDATE gpu_model SET perf_index = 46, verify = 0 WHERE id = 'rx5500xt_8';  -- Radeon RX 5500 XT 8GB: было 52; расчёт: база TechPowerUp от RX 580, GTX 1060, RX 6500 XT, GTX 1650 Super
UPDATE gpu_model SET perf_index = 45, verify = 0 WHERE id = 'rx580_8';  -- Radeon RX 580 8GB: было 42; рейтинг
UPDATE gpu_model SET perf_index = 45, verify = 0 WHERE id = 'gtx1060_6';  -- GeForce GTX 1060 6GB: было 45; рейтинг
UPDATE gpu_model SET perf_index = 45, verify = 1 WHERE id = 'rx580_4';  -- Radeon RX 580 4GB: было 40; как у RX 580 8GB
UPDATE gpu_model SET perf_index = 43, verify = 0 WHERE id = 'rx480';  -- Radeon RX 480 8GB: было 40; рейтинг
UPDATE gpu_model SET perf_index = 40, verify = 0 WHERE id = 'rx5500xt_4';  -- Radeon RX 5500 XT 4GB: было 47; расчёт: RX 5500 XT 8GB × разница в тестах Tom's Hardware
UPDATE gpu_model SET perf_index = 40, verify = 0 WHERE id = 'rx570_4';  -- Radeon RX 570 4GB: было 35; рейтинг
UPDATE gpu_model SET perf_index = 40, verify = 1 WHERE id = 'rx570_8';  -- Radeon RX 570 8GB: было 36; как у RX 570 4GB
UPDATE gpu_model SET perf_index = 39, verify = 0 WHERE id = 'gtx1060_3';  -- GeForce GTX 1060 3GB: было 40; расчёт: GTX 1060 6GB × разница в тестах Tom's Hardware
UPDATE gpu_model SET perf_index = 37, verify = 0 WHERE id = 'rx470';  -- Radeon RX 470: было 34; рейтинг
UPDATE gpu_model SET perf_index = 34, verify = 0 WHERE id = 'gtx1650';  -- GeForce GTX 1650: было 37; рейтинг
UPDATE gpu_model SET perf_index = 34, verify = 0 WHERE id = 'rx6400';  -- Radeon RX 6400: было 35; рейтинг
UPDATE gpu_model SET perf_index = 34, verify = 0 WHERE id = 'arc_a380';  -- Intel Arc A380: было 40; рейтинг
UPDATE gpu_model SET perf_index = 28, verify = 0 WHERE id = 'gtx1050ti';  -- GeForce GTX 1050 Ti: было 28; расчёт: база TechPowerUp от RX 6400, GTX 1650, Arc A380, RX 470, GTX 1060
UPDATE gpu_model SET perf_index = 22, verify = 0 WHERE id = 'gtx1050';  -- GeForce GTX 1050: было 22; расчёт: база TechPowerUp от RX 6400, GTX 1650, Arc A380, RX 470
UPDATE gpu_model SET perf_index = 11, verify = 0 WHERE id = 'gt1030';  -- GeForce GT 1030: было 11; расчёт: база TechPowerUp от RX 6400, GTX 1650, Arc A380, RX 470

-- 2. Новые модели: чтобы советник узнавал и совсем старые или редкие карты.
--    Индекс — из расчёта в той же шкале; характеристики сверить (verify = 1).
INSERT INTO gpu_model (id, name, vendor, family, year, vram_gb, vram_type, bus_bit, mem_gbps, tdp_w, pcie_gen, pcie_lanes, power_connector, power_connector_count, perf_index, msrp_usd, verify) VALUES
  ('titan_rtx', 'NVIDIA TITAN RTX', 'nvidia', 'RTX 20', 2018, 24, 'GDDR6', 384, 14, 280, '3.0', 16, '8-pin', 2, 129, 2499, 1),  -- RTX 2080 Ti × разница в тестах Tom's Hardware
  ('titan_xp', 'NVIDIA TITAN Xp', 'nvidia', 'GTX 10', 2017, 12, 'GDDR5X', 384, 11.4, 250, '3.0', 16, '8-pin', 2, 95, 1200, 1),  -- GTX 1080 Ti × разница в тестах Tom's Hardware
  ('titan_x_pascal', 'NVIDIA TITAN X (Pascal)', 'nvidia', 'GTX 10', 2016, 12, 'GDDR5X', 384, 10, 250, '3.0', 16, '8-pin', 2, 87, 1200, 1),  -- база TechPowerUp от GTX 1080 Ti
  ('radeon_vii', 'Radeon VII', 'amd', 'Vega', 2019, 16, 'HBM2', 4096, 2, 300, '3.0', 16, '8-pin', 2, 84, 699, 1),  -- база TechPowerUp, 7 соседей от Arc A750 до RTX 2070 Super
  ('rx580_2048sp', 'Radeon RX 580 2048SP', 'amd', 'RX 500', 2018, 8, 'GDDR5', 256, 7, 150, '3.0', 16, '8-pin', 1, 41, NULL, 1),  -- RX 570 × 1,03: это RX 570 8GB с бустом на 40 МГц выше
  ('gtx1650_gddr6', 'GeForce GTX 1650 GDDR6', 'nvidia', 'GTX 16', 2020, 4, 'GDDR6', 128, 12, 75, '3.0', 16, 'none', 0, 38, 149, 1),  -- GTX 1650 × разница в тестах Tom's Hardware
  ('arc_a310', 'Intel Arc A310', 'intel', 'Arc A', 2022, 4, 'GDDR6', 64, 15.5, 75, '4.0', 8, 'none', 0, 25, NULL, 1),  -- грубая оценка: тестов почти нет
  ('gtx1050_3', 'GeForce GTX 1050 3GB', 'nvidia', 'GTX 10', 2018, 3, 'GDDR5', 96, 7, 75, '3.0', 16, 'none', 0, 23, NULL, 1),  -- GTX 1050 × 1,04 (TechSpot, 23 игры)
  ('gtx1630', 'GeForce GTX 1630', 'nvidia', 'GTX 16', 2022, 4, 'GDDR6', 64, 12, 75, '3.0', 16, 'none', 0, 23, NULL, 1),  -- база TechPowerUp от RX 6400, GTX 1650, Arc A380, RX 470
  ('rx560', 'Radeon RX 560', 'amd', 'RX 500', 2017, 4, 'GDDR5', 128, 7, 75, '3.0', 8, 'none', 0, 20, 99, 1),  -- база TechPowerUp от RX 6400, GTX 1650, Arc A380, RX 470
  ('rx460', 'Radeon RX 460', 'amd', 'RX 400', 2016, 4, 'GDDR5', 128, 7, 75, '3.0', 8, 'none', 0, 19, NULL, 1),  -- база TechPowerUp от RX 6400, GTX 1650, Arc A380, RX 470
  ('rx550', 'Radeon RX 550', 'amd', 'RX 500', 2017, 4, 'GDDR5', 128, 7, 50, '3.0', 8, 'none', 0, 14, 79, 1),  -- база TechPowerUp от RX 6400, GTX 1650, Arc A380, RX 470
  ('gt1030_ddr4', 'GeForce GT 1030 DDR4', 'nvidia', 'GT 10', 2018, 2, 'DDR4', 64, 2.1, 20, '3.0', 4, 'none', 0, 5.5, NULL, 1);  -- GT 1030 GDDR5 × 0,5 (ComputerBase, TechSpot)

INSERT INTO meta (key, value) VALUES ('gpu_perf_source', 'Рейтинг «Мой Компьютер» (август 2026) на тестах TechPowerUp, RTX 4060 = 100')
  ON CONFLICT(key) DO UPDATE SET value = excluded.value;
INSERT INTO meta (key, value) VALUES ('gpu_perf_as_of', '2026-10-21')
  ON CONFLICT(key) DO UPDATE SET value = excluded.value;
