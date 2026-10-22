-- 007_checkpoint_oct22.sql
-- Контрольная точка 22,10,2026: правки по данным, которые автор собрал в этот день.
--
-- 1. Бонус кеша X3D по тестам (вместо «без бонуса, X3D до Zen 5 × 0,94»).
--    Индекс X3D = индекс обычного «брата» × разница из тестов. В game_adj записан итоговый множитель к однопотоку.
--    Тест 1 (9 игр, DDR5-6000 CL30): 7800X3D 100 %, 9800X3D 119 %, 9700X 88 %, i9-14900KF 93 %.
--      9800X3D = 9700X × 1,352; 7800X3D = 9700X × 1,136.
--    Тест 2 (Hardware Tested, RTX 4090, 1080p, 14 сцен): 5800X3D / 5800X = 1,246 (среднее геометрическое):
--      Civilization VI, AI ×1,04; Civilization VI, графика ×1,05; Dota 2 ×1,40; War Thunder, танки ×1,08; War Thunder, Pacific ×1,33; Forza Horizon 5 ×1,26; Cyberpunk 2077, RT + DLSS ×1,26; Cyberpunk 2077, DLSS ×1,33; Cyberpunk 2077, High ×1,31; RDR 2 ×1,32; Witcher 3 ×1,19; Fortnite ×1,39; Rainbow Six Siege ×1,21; CS2 ×1,33.
--    Бонус кеша к своему однопотоку: Zen 3 ≈ 1,33, Zen 4 ≈ 1,33 (7600X3D и 5700X3D — по своему поколению).
--    9950X3D = 9800X3D (игры идут на кристалле с кешем); 9900X3D = 9800X3D × 0,97 (там 6 ядер, а не 8).
-- 2. Zen 5 без X3D × 0,94: в тесте 1 i9-14900KF быстрее 9700X на 6 %, а по однопотоку они равны;
--    в обзорах прирост Zen 5 над Zen 4 в играх 3–5 %, а не 11–12 %, как по однопотоку. Предварительно, до прямого теста.

UPDATE cpu SET game_adj = NULL WHERE id IN ('cpu_r7_5700x3d', 'cpu_r7_5800x3d', 'cpu_amd_5_7600x3d', 'cpu_amd_7_7800x3d');
UPDATE cpu SET game_adj = 0.94 WHERE id = 'cpu_r5_9600x';  -- Ryzen 5 9600X: 119,6 → 112,5
UPDATE cpu SET game_adj = 0.94 WHERE id = 'cpu_r7_9700x';  -- Ryzen 7 9700X: 122,5 → 115,2
UPDATE cpu SET game_adj = 0.94 WHERE id = 'cpu_amd_9_9900x';  -- Ryzen 9 9900X: 122,3 → 114,9
UPDATE cpu SET game_adj = 0.94 WHERE id = 'cpu_r9_9950x';  -- Ryzen 9 9950X: 123,8 → 116,4
UPDATE cpu SET game_adj = 1.3459 WHERE id = 'cpu_amd_7_9800x3d';  -- Ryzen 7 9800X3D: 115,7 → 155,7
UPDATE cpu SET game_adj = 1.2550 WHERE id = 'cpu_amd_9_9950x3d';  -- Ryzen 9 9950X3D: 124,1 → 155,7
UPDATE cpu SET game_adj = 1.2463 WHERE id = 'cpu_amd_9_9900x3d';  -- Ryzen 9 9900X3D: 121,2 → 151,1
UPDATE cpu SET game_adj = 1.3295 WHERE id = 'cpu_amd_7_7800x3d';  -- Ryzen 7 7800X3D: 98,4 → 130,9
UPDATE cpu SET game_adj = 1.3295 WHERE id = 'cpu_amd_5_7600x3d';  -- Ryzen 5 7600X3D: 94,5 → 125,6
UPDATE cpu SET game_adj = 1.3307 WHERE id = 'cpu_r7_5800x3d';  -- Ryzen 7 5800X3D: 84,6 → 112,5
UPDATE cpu SET game_adj = 1.3307 WHERE id = 'cpu_r7_5700x3d';  -- Ryzen 7 5700X3D: 77,7 → 103,5

-- 3. Ассортимент по наличию в DNS на 22,10,2026 (скриншоты фильтра «Графический процессор»):
--    RTX 40 нет вообще, даже под заказ; RX 7900 XTX и Arc B570 тоже нет. Снимаем с продажи, из справочника не удаляем.
--    RTX 3050 в DNS есть (19 моделей) — Palit KalmX остаётся.
ALTER TABLE gpu ADD COLUMN sold INTEGER NOT NULL DEFAULT 1;  -- 0 — снято с продажи, в подборе не участвует
UPDATE gpu SET sold = 0 WHERE id = 'gpu_4070';  -- MSI GeForce RTX 4070 GAMING TRIO OC
UPDATE gpu SET sold = 0 WHERE id = 'gpu_4060';  -- MSI GeForce RTX 4060 GAMING
UPDATE gpu SET sold = 0 WHERE id = 'gpu_inno3d_rtx4060_8_compact';  -- INNO3D GeForce RTX 4060 COMPACT 8GB
UPDATE gpu SET sold = 0 WHERE id = 'gpu_asus_rtx4060_8_dual_v2_oc';  -- ASUS GeForce RTX 4060 DUAL V2 OC Edition 8GB
UPDATE gpu SET sold = 0 WHERE id = 'gpu_asrock_rx7900xtx_24_phantom_oc';  -- ASRock AMD Radeon RX 7900 XTX Phantom Gaming OC
UPDATE gpu SET sold = 0 WHERE id = 'gpu_acer_arc_b570_10_nitro_oc';  -- Acer Intel Arc B570 NITRO OC 10GB

-- 4. 5800X3D — в продажу за 45 000 ₽ (решение автора).
UPDATE cpu SET sold = 1, price = 45000 WHERE id = 'cpu_r7_5800x3d';

-- 5. В справочник — карты, которые есть в DNS: RX 9070 GRE (1 модель) и RX 7650 GRE (2 модели).
--    Индексы: 9070 GRE — рейтинг «Мой Компьютер» (180); 7650 GRE — RX 7600 × 1,03 (Expreview, расчёт автора).
--    Характеристики по анонсам AMD, сверить (verify = 1).
INSERT INTO gpu_model (id, name, vendor, family, year, vram_gb, vram_type, bus_bit, mem_gbps, tdp_w, pcie_gen, pcie_lanes, power_connector, power_connector_count, perf_index, msrp_usd, verify) VALUES
  ('rx9070gre', 'Radeon RX 9070 GRE', 'amd', 'RX 9000', 2025, 12, 'GDDR6', 192, 18, 220, '5.0', 16, '8-pin', 2, 180, 549, 1),
  ('rx7650gre', 'Radeon RX 7650 GRE', 'amd', 'RX 7000', 2025, 8, 'GDDR6', 128, 18, 165, '4.0', 8, '8-pin', 1, 97, NULL, 1);

-- 6. Тир блоков питания — таблица автора docs/sources/PSU_Tier_List_ALL.xlsx (адаптация тир-листа SPL).
UPDATE psu SET tier = 'C' WHERE id = 'psu_msi_550w_bronze_nonmod';  -- MSI MAG A550BN 550W
UPDATE psu SET tier = 'C' WHERE id = 'psu_deepcool_550w_bronze_nonmod';  -- DEEPCOOL GamerStorm PK550D 550W
UPDATE psu SET tier = 'C*' WHERE id = 'psu_cougar_850w_gold_nonmod';  -- Cougar GEC 850 850W: в таблице «мало данных»
UPDATE psu SET tier = 'B' WHERE id = 'psu_cougar_850w_gold_fullmod';  -- Cougar GEX850 850W: исходная версия 2021 года (ATX 2,31)
UPDATE psu SET tier = 'A-' WHERE id = 'psu_1stplayer_850w_gold_fullmod_white';  -- 1STPLAYER NGDP GOLD 850W White
UPDATE psu SET tier = 'C-' WHERE id = 'psu_chieftec_650w_gold_fullmod_sfx_compact';  -- Chieftec COMPACT 650W: серия CSN-C
UPDATE psu SET tier = 'E' WHERE id = 'psu_1stplayer_850w_gold_fullmod_sfx';  -- 1STPLAYER SFX 850W GOLD: в таблице — тир E: та же платформа, что у Lian Li SP850
UPDATE psu SET tier = 'A-' WHERE id = 'psu_1stplayer_1000w_gold_fullmod';  -- 1STPLAYER NGDP Gold 1000W
UPDATE psu SET tier = 'B' WHERE id = 'psu_1stplayer_750w_platinum_fullmod_sfx_white';  -- 1STPLAYER SFX 750W Platinum White
UPDATE psu SET tier = 'A-' WHERE id = 'psu_1stplayer_1000w_platinum_fullmod_white';  -- 1STPLAYER NGDP Platinum 1000W White: версия ATX 3,0

INSERT INTO meta (key, value) VALUES ('prices_source', 'DNS') ON CONFLICT(key) DO UPDATE SET value = excluded.value;
INSERT INTO meta (key, value) VALUES ('psu_tier_source', 'Тир-лист блоков питания SPL, адаптация автора') ON CONFLICT(key) DO UPDATE SET value = excluded.value;
INSERT INTO meta (key, value) VALUES ('gpu_availability_as_of', '2026-10-22') ON CONFLICT(key) DO UPDATE SET value = excluded.value;
