-- 011_fx_maxwell.sql
-- Старое железо для «Прокачать мой ПК» (наблюдение 28.10.2026: у знакомого автора FX и GTX 750 Ti — сайт их не узнал).
-- В продаже их нет (sold = 0, без цены): они нужны, чтобы советник понял, что стоит у человека.
--
-- AMD FX (AM3+, DDR3, PCIe 2.0). Однопоток и многопоток — PassMark, страницы сравнения на cpubenchmark.net (28.10.2026).
-- FX-4300 и FX-8300 на сравнениях не было: оценка по соседям той же серии с поправкой на частоту, verify = 1.
-- Поправки для игр (game_adj) нет: у FX в играх, вероятно, хуже, чем обещает однопоток, — нужен тест.
INSERT INTO cpu (id, name, socket, cores, threads, baseGhz, boostGhz, l3Mb, tdp, price, img, releaseYear, pcieVersion, memType, igpu, tdpMaxW, sold, gpu_lanes, rebar, verify, pm_single, pm_multi) VALUES
  ('cpu_fx_4300', 'AMD FX-4300', 'AM3+', 4, 4, 3.8, 4.0, 4, 95, NULL, NULL, 2012, '2.0', 'DDR3', 0, 95, 0, 16, 0, 1, 1440, 2950),
  ('cpu_fx_4350', 'AMD FX-4350', 'AM3+', 4, 4, 4.2, 4.3, 8, 125, NULL, NULL, 2013, '2.0', 'DDR3', 0, 125, 0, 16, 0, 0, 1550, 3184),
  ('cpu_fx_6300', 'AMD FX-6300', 'AM3+', 6, 6, 3.5, 4.1, 8, 95, NULL, NULL, 2012, '2.0', 'DDR3', 0, 95, 0, 16, 0, 0, 1487, 4233),
  ('cpu_fx_6350', 'AMD FX-6350', 'AM3+', 6, 6, 3.9, 4.2, 8, 125, NULL, NULL, 2013, '2.0', 'DDR3', 0, 125, 0, 16, 0, 0, 1578, 4653),
  ('cpu_fx_8300', 'AMD FX-8300', 'AM3+', 8, 8, 3.3, 4.2, 8, 95, NULL, NULL, 2014, '2.0', 'DDR3', 0, 95, 0, 16, 0, 1, 1450, 5300),
  ('cpu_fx_8320', 'AMD FX-8320', 'AM3+', 8, 8, 3.5, 4.0, 8, 125, NULL, NULL, 2012, '2.0', 'DDR3', 0, 125, 0, 16, 0, 0, 1465, 5478),
  ('cpu_fx_8350', 'AMD FX-8350', 'AM3+', 8, 8, 4.0, 4.2, 8, 125, NULL, NULL, 2012, '2.0', 'DDR3', 0, 125, 0, 16, 0, 0, 1580, 6095),
  ('cpu_fx_8370', 'AMD FX-8370', 'AM3+', 8, 8, 4.0, 4.3, 8, 125, NULL, NULL, 2014, '2.0', 'DDR3', 0, 125, 0, 16, 0, 0, 1612, 6166),
  ('cpu_fx_9370', 'AMD FX-9370', 'AM3+', 8, 8, 4.4, 4.7, 8, 220, NULL, NULL, 2013, '2.0', 'DDR3', 0, 220, 0, 16, 0, 0, 1695, 6367),
  ('cpu_fx_9590', 'AMD FX-9590', 'AM3+', 8, 8, 4.7, 5.0, 8, 220, NULL, NULL, 2013, '2.0', 'DDR3', 0, 220, 0, 16, 0, 0, 1807, 6834);

-- GeForce GTX 700/900 (Maxwell). Индекс в шкале RTX 4060 = 100 — оценка по относительной производительности TechPowerUp
-- от соседних карт справочника (GTX 1050 Ti = 28, GTX 1060 6GB = 45, GTX 1070 = 60), verify = 1.
INSERT INTO gpu_model (id, name, vendor, family, year, vram_gb, vram_type, bus_bit, mem_gbps, tdp_w, pcie_gen, pcie_lanes, power_connector, power_connector_count, perf_index, msrp_usd, verify) VALUES
  ('gtx750', 'GeForce GTX 750', 'nvidia', 'GTX 700', 2014, 1, 'GDDR5', 128, 5.0, 55, '3.0', 16, 'none', 0, 17.0, 119, 1),
  ('gtx750ti', 'GeForce GTX 750 Ti', 'nvidia', 'GTX 700', 2014, 2, 'GDDR5', 128, 5.4, 60, '3.0', 16, 'none', 0, 20.0, 149, 1),
  ('gtx950', 'GeForce GTX 950', 'nvidia', 'GTX 900', 2015, 2, 'GDDR5', 128, 6.6, 90, '3.0', 16, '6-pin', 1, 26.0, 159, 1),
  ('gtx960', 'GeForce GTX 960', 'nvidia', 'GTX 900', 2015, 2, 'GDDR5', 128, 7.0, 120, '3.0', 16, '6-pin', 1, 31.0, 199, 1),
  ('gtx970', 'GeForce GTX 970', 'nvidia', 'GTX 900', 2014, 4, 'GDDR5', 256, 7.0, 145, '3.0', 16, '6-pin', 2, 43.0, 329, 1),
  ('gtx980', 'GeForce GTX 980', 'nvidia', 'GTX 900', 2014, 4, 'GDDR5', 256, 7.0, 165, '3.0', 16, '6-pin', 2, 51.0, 549, 1),
  ('gtx980ti', 'GeForce GTX 980 Ti', 'nvidia', 'GTX 900', 2015, 6, 'GDDR5', 384, 7.0, 250, '3.0', 16, '8-pin', 1, 61.0, 649, 1);
