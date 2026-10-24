-- 010_small_cache_cs2_res.sql
-- 1. Штраф за малый кеш — по играм (тест 4: Ryzen 5 5500 против 5600 и 5600X, Hardware Tested, RTX 4090, 22.10.2026).
--    Слова автора: у 5500 только 16 МБ L3 вместо 32, и в киберспорте он физически не выдаст столько, сколько собратья.
--    Тест подтвердил: сверх разницы в однопотоке 5500 теряет в сетевых играх около 26 %, в одиночных AAA около 13 %,
--    с трассировкой лучей около 4 %. Раньше на все игры была одна поправка game_adj = 0,9.
--    Теперь game_adj = 0,9 остаётся средним, а в каждой игре он заменяется её поправкой (perf.js: C × adj / 0,9):
--      CS2 — 0,74 (среднее по 7 сетевым играм теста, самого CS2 в тесте нет),
--      Cyberpunk 2077 — 0,90 (замер), Forza Horizon 5 — 0,85 (замер), S.T.A.L.K.E.R. 2 — 0,87 (среднее по AAA).
--    Класс «16 МБ» — только у Zen 3 (5500, 5600G, 5700G). Серия 8000 на AM5 тоже с 16 МБ, но это Zen 4 с DDR5:
--    переносить на неё цифры Zen 3 не стали, нужен тест 8400F против 7500F.
-- 2. CS2 в 2K и 4K (решение автора 24.10.2026: «просто фоновым расчётом, срезаем процент»). В вердикт не входят,
--    показываются строкой под кадрами. Потолок процессора тот же, что в 1080p; потолок видеокарты — 1080p × 0,72
--    и × 0,42 (черновой расчёт по росту числа пикселей с поправкой на лёгкую графику CS2). Ждёт фото тестов от автора.

ALTER TABLE cpu ADD COLUMN cache_class TEXT;     -- 'small16': 16 МБ L3 у Zen 3; NULL — обычный кеш (X3D — по game_adj)
ALTER TABLE game ADD COLUMN small_cache_adj REAL; -- во сколько раз 16 МБ Zen 3 медленнее, чем обещает однопоток

UPDATE cpu SET cache_class = 'small16' WHERE id IN ('cpu_5500', 'cpu_r5_5600g', 'cpu_r7_5700g');

INSERT INTO game (id, name, resolution, preset, goal, gpu_fps_ref, cpu_fps_ref, vram_need_gb, sort, verify, note) VALUES
  ('cs2@1440', 'Counter-Strike 2', '1440p', 'низкие', 'esports', 237.6, 507.0, 4, 8, 1, 'черновой расчёт: видеокарта 1080p × 0,72; ждёт тестов автора'),
  ('cs2@2160', 'Counter-Strike 2', '2160p', 'низкие', 'esports', 138.6, 507.0, 4, 9, 1, 'черновой расчёт: видеокарта 1080p × 0,42; ждёт тестов автора');

UPDATE game SET small_cache_adj = 0.74 WHERE id LIKE 'cs2@%';
UPDATE game SET small_cache_adj = 0.90 WHERE id LIKE 'cyberpunk@%';
UPDATE game SET small_cache_adj = 0.85 WHERE id LIKE 'forza5@%';
UPDATE game SET small_cache_adj = 0.87 WHERE id LIKE 'stalker2@%';

INSERT INTO meta (key, value) VALUES ('small_cache', 'поправка за 16 МБ L3 по играм — тест 4 (22.10.2026)') ON CONFLICT(key) DO UPDATE SET value = excluded.value;
