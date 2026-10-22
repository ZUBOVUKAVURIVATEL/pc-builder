-- 008_unlocked_limits.sql
-- Решение автора 22.10.2026: в стоке никто ничего не тестирует. Лимиты мощности у Ryzen снимаем:
-- раз процессор бустится до 5 с копейками ГГц, пусть держит их. Платы AMD, даже A620, идут
-- с разблокированной настройкой, а B650/B850 тянут даже 9900X и 9950X.
--
-- Калибровка по тесту 3 (DDR5-6000 CL30, 9600X и 9700X с лимитом 142 Вт, остальные Auto),
-- итог по играм, 7700X = 100 %: 9600X 102, 9700X 109, 7800X3D 124, i5-14600KF 104.
--   9600X  = 7700X × 1,02 = 111,6
--   9700X  = 7700X × 1,09 = 119,2; 9900X и 9950X — с той же поправкой, что 9700X (игры на 8-ядерном кристалле)
--   7800X3D = 7700X × 1,24 = 135,7 — прямая пара Zen 4; тест 1 через 9700X даёт то же (119,2 × 1,136 = 135,4)
--   7600X3D — с бонусом кеша 7800X3D
--   9800X3D = 9700X × 119/88 (тест 1) = 161,2; 9950X3D = 9800X3D; 9900X3D = 9800X3D × 0,97
-- Zen 3 (5700X3D, 5800X3D) и Intel не трогаем: 14600KF у нас 102 % от 7700X против 104 % в тесте — в пределах шума.

UPDATE cpu SET game_adj = 0.9329 WHERE id = 'cpu_r5_9600x';       -- Ryzen 5 9600X: 112,5 → 111,6
UPDATE cpu SET game_adj = 0.9730 WHERE id = 'cpu_r7_9700x';       -- Ryzen 7 9700X: 115,2 → 119,2
UPDATE cpu SET game_adj = 0.9730 WHERE id = 'cpu_amd_9_9900x';    -- Ryzen 9 9900X: 114,9 → 119,0
UPDATE cpu SET game_adj = 0.9730 WHERE id = 'cpu_r9_9950x';       -- Ryzen 9 9950X: 116,4 → 120,5
UPDATE cpu SET game_adj = 1.3782 WHERE id = 'cpu_amd_7_7800x3d';  -- Ryzen 7 7800X3D: 130,9 → 135,7
UPDATE cpu SET game_adj = 1.3782 WHERE id = 'cpu_amd_5_7600x3d';  -- Ryzen 5 7600X3D: 125,6 → 130,2
UPDATE cpu SET game_adj = 1.3931 WHERE id = 'cpu_amd_7_9800x3d';  -- Ryzen 7 9800X3D: 155,7 → 161,2
UPDATE cpu SET game_adj = 1.2992 WHERE id = 'cpu_amd_9_9950x3d';  -- Ryzen 9 9950X3D: 155,7 → 161,2
UPDATE cpu SET game_adj = 1.2904 WHERE id = 'cpu_amd_9_9900x3d';  -- Ryzen 9 9900X3D: 151,1 → 156,4

-- Со снятым лимитом 9600X и 9700X работают в режиме 105 Вт (PPT 142 Вт): так и считаем питание.
UPDATE cpu SET tdp = 105, tdpMaxW = 142 WHERE id IN ('cpu_r5_9600x', 'cpu_r7_9700x');

INSERT INTO meta (key, value) VALUES ('cpu_power_limits', 'сняты (решение автора 22.10.2026): калибровка по тестам со снятыми лимитами') ON CONFLICT(key) DO UPDATE SET value = excluded.value;
