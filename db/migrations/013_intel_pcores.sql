-- 013_intel_pcores.sql
-- Отзыв тестера 28.10.2026: у ПК на i5-13600K апгрейд советовал только Ryzen 9 9950X3D за 58 тысяч.
-- Причина: правило «не советовать процессор с меньшим числом ядер» сравнивало все ядра, а у гибридных
-- Intel это P-ядра вместе с E-ядрами (у 13600K 6 + 8 = 14), и все 8-ядерные X3D отсеивались.
-- Теперь правило сравнивает производительные ядра; здесь — те, у кого P- и E-ядра не были заполнены.

UPDATE cpu SET pCores = 6, eCores = 4 WHERE id IN ('cpu_i5_12600k', 'cpu_i5_13400f', 'cpu_i5_14400f');
UPDATE cpu SET pCores = 8, eCores = 8 WHERE id IN ('cpu_i9_12900k', 'cpu_i7_13700k');
UPDATE cpu SET pCores = 4, eCores = 0 WHERE id = 'cpu_i3_12100f';
-- До 12-го поколения E-ядер у Intel нет.
UPDATE cpu SET pCores = cores, eCores = 0
  WHERE pCores IS NULL AND name LIKE 'Core i%' AND id IN (
    'cpu_i5_8400', 'cpu_i7_8700k', 'cpu_i5_9400f', 'cpu_i7_9700k', 'cpu_i9_9900k', 'cpu_i5_10400f',
    'cpu_i5_10600k', 'cpu_i7_10700k', 'cpu_i9_10900k', 'cpu_i5_11400f', 'cpu_i7_11700k');
