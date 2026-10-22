-- 002_schema.sql
-- Новые поля и таблицы для апгрейд-советника и кабинета магазина.

-- Процессоры: справочные (старые) модели живут в той же таблице с sold = 0.
ALTER TABLE cpu ADD COLUMN sold INTEGER NOT NULL DEFAULT 1;          -- 1 = продаётся в магазине
ALTER TABLE cpu ADD COLUMN game_index REAL;                          -- игровой индекс, Ryzen 7 7800X3D = 100
ALTER TABLE cpu ADD COLUMN cb23_multi INTEGER;                       -- Cinebench R23 multi, для работы/монтажа
ALTER TABLE cpu ADD COLUMN gpu_lanes INTEGER NOT NULL DEFAULT 16;    -- сколько линий PCIe процессор даёт видеокарте
ALTER TABLE cpu ADD COLUMN rebar INTEGER NOT NULL DEFAULT 1;         -- поддержка Resizable BAR (важно для Intel Arc)
ALTER TABLE cpu ADD COLUMN msrp_usd REAL;                            -- рекомендованная цена на старте, $
ALTER TABLE cpu ADD COLUMN verify INTEGER NOT NULL DEFAULT 0;        -- 1 = черновые цифры, сверить

-- Блоки питания: тир надёжности (заполняется по таблице сообщества).
ALTER TABLE psu ADD COLUMN tier TEXT;

-- Справочник моделей видеокарт (уровень чипа, а не конкретного вендора).
-- gpu.chip ссылается сюда; производительность и MSRP хранятся здесь один раз.
CREATE TABLE gpu_model (
  id          TEXT PRIMARY KEY,        -- 'rtx4060', 'gtx1060_6', 'rx9060xt_16'
  name        TEXT NOT NULL,           -- 'GeForce RTX 4060'
  vendor      TEXT NOT NULL,           -- nvidia | amd | intel
  family      TEXT,                    -- 'RTX 40', 'RX 500', 'Arc B'
  year        INTEGER,
  vram_gb     INTEGER NOT NULL,
  vram_type   TEXT,
  bus_bit     INTEGER,
  mem_gbps    REAL,                    -- эффективная скорость памяти, Гбит/с
  tdp_w       INTEGER,
  pcie_gen    TEXT,                    -- '3.0' | '4.0' | '5.0'
  pcie_lanes  INTEGER,                 -- 16 | 8 | 4
  power_connector TEXT,                -- референс: '8-pin', '12V-2x6', 'none'
  power_connector_count INTEGER,
  perf_index  REAL NOT NULL,           -- относительная производительность, RTX 4060 = 100
  msrp_usd    REAL,
  verify      INTEGER NOT NULL DEFAULT 1
);

-- Чипсеты: поколение PCIe для видеокарты, класс питания, разгон.
CREATE TABLE chipset (
  name      TEXT PRIMARY KEY,
  vendor    TEXT NOT NULL,
  socket    TEXT NOT NULL,
  tier      TEXT NOT NULL,             -- entry | mid | high
  pcie_gpu  TEXT NOT NULL,             -- поколение PCIe слота видеокарты
  mem       TEXT NOT NULL,             -- DDR4 | DDR5 | DDR4/DDR5
  cpu_oc    INTEGER NOT NULL DEFAULT 0,
  note      TEXT,
  verify    INTEGER NOT NULL DEFAULT 0
);

-- Игры для прогноза кадров. fps_ref = кадры при индексе 100 (RTX 4060 / Ryzen 7 7800X3D).
CREATE TABLE game (
  id          TEXT PRIMARY KEY,        -- 'cyberpunk@1080'
  name        TEXT NOT NULL,
  resolution  TEXT NOT NULL,
  preset      TEXT NOT NULL,
  goal        TEXT NOT NULL,           -- цель, к которой относится замер
  gpu_fps_ref REAL NOT NULL,           -- кадры видеокарты с индексом 100 без упора в процессор
  cpu_fps_ref REAL NOT NULL,           -- потолок кадров процессора с индексом 100
  vram_need_gb INTEGER NOT NULL DEFAULT 8,
  sort        INTEGER NOT NULL DEFAULT 0,
  verify      INTEGER NOT NULL DEFAULT 1,
  note        TEXT
);

-- История цен: каждая правка из кабинета магазина пишется сюда.
CREATE TABLE price_history (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  part_type  TEXT NOT NULL,
  part_id    TEXT NOT NULL,
  price      INTEGER,
  changed_at TEXT NOT NULL,
  source     TEXT
);
CREATE INDEX idx_price_history_part ON price_history(part_type, part_id);

-- Служебные значения каталога: дата цен, курс доллара, НДС.
CREATE TABLE meta (
  key   TEXT PRIMARY KEY,
  value TEXT
);

CREATE INDEX idx_cpu_socket ON cpu(socket);
CREATE INDEX idx_gpu_chip ON gpu(chip);
