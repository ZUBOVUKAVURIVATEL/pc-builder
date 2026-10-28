// Тесты разбора «что у меня стоит»: модели плат из справочника, тип памяти, вывод команды PowerShell.
// Запуск: npm test
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadCatalog } from "../server/lib/catalog.js";
import { parseHardware, fromPowerShell, HARDWARE_COMMAND } from "../public/js/engine/parse.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const cat = await loadCatalog(path.join(ROOT, "public/data/pcparts.db"));
const boardName = (r) => cat.boardModel(r.board)?.name;

describe("справочник плат", () => {
  test("загружен: AM4, AM5 и LGA1700, тип памяти почти у всех", () => {
    const list = cat.boardModelList;
    assert.ok(list.length > 1400, `плат: ${list.length}`);
    assert.deepEqual([...new Set(list.map((b) => b.socket))].sort(), ["AM4", "AM5", "LGA1700"]);
    assert.ok(list.filter((b) => b.ddr).length / list.length > 0.95);
    assert.ok(list.some((b) => b.socket === "LGA1700" && b.ddr === "DDR4"), "есть платы LGA1700 на DDR4");
  });

  test("плата по названию: сокет, чипсет и тип памяти сами", () => {
    const r = parseHardware(cat, "ryzen 5 5600, b550m aorus elite");
    assert.equal(boardName(r), "B550M AORUS ELITE");
    assert.equal(r.chipset, "B550");
    assert.equal(r.ramType, "DDR4");
  });

  test("LGA1700: DDR4 или DDR5 решает модель платы", () => {
    const d4 = parseHardware(cat, "i5 12400f, gigabyte b760m ds3h ddr4, 16 гигов");
    assert.equal(boardName(d4), "B760M DS3H DDR4");
    assert.equal(d4.ramType, "DDR4");
    const d5 = parseHardware(cat, "i5 12400f, gigabyte b760m ds3h gen5");
    assert.equal(boardName(d5), "B760M DS3H GEN5");
    assert.equal(d5.ramType, "DDR5");
  });

  test("ASUS с серией и дефисами", () => {
    const r = parseHardware(cat, "7800x3d, 5070 ti, asus tuf gaming b650-plus wifi");
    assert.equal(boardName(r), "TUF GAMING B650-PLUS WIFI");
    assert.equal(r.ramType, "DDR5");
  });

  test("без производителя и серии: «b550 tomahawk» — MSI MAG B550 TOMAHAWK", () => {
    const r = parseHardware(cat, "b550 tomahawk");
    assert.equal(boardName(r), "MAG B550 TOMAHAWK");
  });

  test("только общие слова — платы не угадываем, чипсет оставляем", () => {
    const r = parseHardware(cat, "ryzen 5 3600, b450 gaming");
    assert.equal(r.board, null);
    assert.equal(r.chipset, "B450");
  });

  test("чипсет с буквой форм-фактора: b650m — это B650", () => {
    assert.equal(parseHardware(cat, "7600, b650m").chipset, "B650");
  });

  test("плата другого сокета, чем процессор, — не она", () => {
    const r = parseHardware(cat, "ryzen 5 7600, b550m aorus elite");
    assert.equal(r.board, null);
  });
});

describe("тип памяти", () => {
  test("AM5 бывает только с DDR5: написанное «ddr4» исправляется", () => {
    const r = parseHardware(cat, "9950x, 32 гига ddr4, 4090");
    assert.equal(r.ramType, "DDR5");
    assert.deepEqual(r.ramTypeFixed, { from: "DDR4", to: "DDR5", cpu: cat.cpu(r.cpu).name });
  });

  test("на LGA1700 без платы тип не угадываем", () => {
    assert.equal(parseHardware(cat, "i5 12400f, 16 gb").ramType, null);
  });
});

describe("вывод команды PowerShell", () => {
  // Настоящий вывод с ПК автора (старая команда: без платы, типа памяти и шины дисков).
  const OLD = `CPU    : AMD Ryzen 7 7800X3D 8-Core Processor
RAM_GB : 32
GPU    : Virtual Display Driver, NVIDIA GeForce RTX 5070 Ti, AMD Radeon(TM) Graphics
DISKS  : WDC WD10EZEX-22MFCA0 (HDD) | ADATA LEGEND 960 (SSD) | XPG GAMMIX S11 Pro (SSD) | Samsung SSD 870 QVO 1TB (SSD)`;

  test("старая команда: процессор, дискретная карта, память, SSD", () => {
    const r = parseHardware(cat, OLD);
    assert.equal(r.fromCommand, true);
    assert.equal(cat.cpu(r.cpu).name, "Ryzen 7 7800X3D");
    assert.equal(cat.gpuModel(r.gpu).name, "GeForce RTX 5070 Ti", "не встройка и не виртуальный дисплей");
    assert.equal(r.ramGb, 32);
    assert.equal(r.ramType, "DDR5", "AM5 — только DDR5");
    assert.equal(r.storage, "sata");
    assert.deepEqual(r.unknown, []);
  });

  test("новая команда: плата, тип памяти и NVMe; длинная строка перенесена", () => {
    const NEW = `CPU      : 12th Gen Intel(R) Core(TM) i5-12400F
BOARD    : Gigabyte Technology Co., Ltd. B760M DS3H DDR4
RAM_GB   : 16
RAM_TYPE : 26
RAM_MHZ  : 3200
GPU      : NVIDIA GeForce RTX 3060
DISKS    : Kingston NV2 1TB (SSD, NVMe) | ST1000DM010-2EP102 (HDD,
           SATA)`;
    const r = parseHardware(cat, NEW);
    assert.equal(cat.cpu(r.cpu).name, "Core i5-12400F");
    assert.equal(boardName(r), "B760M DS3H DDR4");
    assert.equal(r.ramType, "DDR4");
    assert.equal(r.ramGb, 16);
    assert.equal(r.storage, "nvme");
    assert.equal(r.chipset, "B760");
    assert.deepEqual(r.unknown, [], "«Co., Ltd.» в названии фирмы — не отдельная деталь");
  });

  test("как Windows пишет производителей плат", () => {
    const run = (cpu, board) => parseHardware(cat, `CPU : ${cpu}\nBOARD : ${board}\nRAM_GB : 16\nGPU : NVIDIA GeForce RTX 3060`);
    const cases = [
      ["AMD Ryzen 5 5600X 6-Core Processor", "ASUSTeK COMPUTER INC. ROG STRIX B550-F GAMING (WI-FI)", "ROG STRIX B550-F GAMING (WI-FI)"],
      ["AMD Ryzen 5 5600X 6-Core Processor", "Micro-Star International Co., Ltd. MAG B550 TOMAHAWK (MS-7C91)", "MAG B550 TOMAHAWK"],
      ["AMD Ryzen 5 3600 6-Core Processor", "ASRock B450M Pro4", "B450M Pro4"],
      ["AMD Ryzen 7 5800X3D 8-Core Processor", "Gigabyte Technology Co., Ltd. X570 AORUS ELITE", "X570 AORUS ELITE"],
    ];
    for (const [cpu, board, want] of cases) {
      const r = run(cpu, board);
      assert.equal(boardName(r), want, board);
      assert.deepEqual(r.unknown, [], board);
    }
  });

  test("команда с сайта: все ключи на месте, вывод разбирается целиком", () => {
    for (const key of ["CPU", "BOARD", "RAM_GB", "RAM_TYPE", "RAM_MHZ", "GPU", "DISKS"]) assert.match(HARDWARE_COMMAND, new RegExp(`\\b${key} = `), key);
    assert.doesNotMatch(HARDWARE_COMMAND, /Serial|UUID|CSName|ProductKey|UserName/i, "только названия железа");
    // Настоящий вывод этой команды (PowerShell 7.4, железо подставлено заглушками Get-CimInstance/Get-PhysicalDisk).
    const OUT = `
CPU      : AMD Ryzen 7 7800X3D 8-Core Processor           
BOARD    : ASUSTeK COMPUTER INC. TUF GAMING B650-PLUS WIFI
RAM_GB   : 32
RAM_TYPE : 34
RAM_MHZ  : 6000
GPU      : Virtual Display Driver, NVIDIA GeForce RTX 5070 Ti, AMD Radeon(TM) Graphics
DISKS    : WDC WD10EZEX-22MFCA0 (HDD, SATA) | ADATA LEGEND 960 (SSD, NVMe) | Samsung SSD 870 QVO 1TB (SSD, SATA)


`;
    const r = parseHardware(cat, OUT);
    assert.equal(r.fromCommand, true);
    assert.equal(cat.cpu(r.cpu).name, "Ryzen 7 7800X3D");
    assert.equal(cat.gpuModel(r.gpu).name, "GeForce RTX 5070 Ti");
    assert.equal(boardName(r), "TUF GAMING B650-PLUS WIFI");
    assert.equal(r.chipset, "B650");
    assert.equal(r.ramGb, 32);
    assert.equal(r.ramType, "DDR5");
    assert.equal(r.storage, "nvme");
    assert.deepEqual(r.unknown, []);
  });

  test("только встройка — так и пишем", () => {
    const text = fromPowerShell("CPU : AMD Ryzen 5 5600G with Radeon Graphics\nRAM_GB : 16\nGPU : AMD Radeon(TM) Graphics");
    assert.match(text, /встроенная графика/);
    assert.equal(parseHardware(cat, "CPU : AMD Ryzen 5 5600G with Radeon Graphics\nRAM_GB : 16\nGPU : AMD Radeon(TM) Graphics").gpu, "igpu");
  });

  test("обычный текст командой не считается", () => {
    assert.equal(fromPowerShell("райзен 5 3600, 1660 супер"), null);
  });
});

describe("старое железо (наблюдение 28.10)", () => {
  test("«фуфыкс 8350, 750ти, 8 гб ддр3» — FX-8350, GTX 750 Ti, DDR3", () => {
    const r = parseHardware(cat, "фуфыкс 8350, 750ти, 8 гб ддр3, hdd, бп 500");
    assert.equal(cat.cpu(r.cpu).name, "AMD FX-8350");
    assert.equal(cat.gpuModel(r.gpu).name, "GeForce GTX 750 Ti");
    assert.equal(r.ramType, "DDR3");
    assert.deepEqual(r.unknown, []);
  });

  test("вывод команды с FX: «AMD FX(tm)-8350», SMBIOS 24 = DDR3", () => {
    const r = parseHardware(cat, "CPU : AMD FX(tm)-8350 Eight-Core Processor\nRAM_GB : 16\nRAM_TYPE : 24\nGPU : NVIDIA GeForce GTX 750 Ti");
    assert.equal(r.cpu, "cpu_fx_8350");
    assert.equal(r.gpu, "gtx750ti");
    assert.equal(r.ramType, "DDR3");
  });
});

describe("вывод fastfetch из Linux (отзыв 28.10)", () => {
  const text = "user@pc\n-------\nOS: Arch Linux x86_64\nCPU: AMD Ryzen 5 5600 (12) @ 4.47 GHz\nGPU: NVIDIA GeForce RTX 4080 SUPER [Discrete]\nMemory: 9.10 GiB / 31.30 GiB (29%)\nSwap: 2.10 GiB / 12.30 GiB (17%)\nDisk (/): 81.09 GiB / 220.63 GiB (37%) - ext4\nLocal IP (eno1): 10.17.117.115/24\nLocale: ru_RU.UTF-8";

  test("это не вывод нашей команды PowerShell", () => {
    assert.equal(fromPowerShell(text), null);
  });

  test("процессор, карта и объём памяти; служебные строки не просят поправить", () => {
    const r = parseHardware(cat, text);
    assert.equal(r.cpu, "cpu_5600");
    assert.equal(r.gpu, "rtx4080s");
    assert.equal(r.ramGb, 32);
    assert.deepEqual(r.unknown, []);
  });

  test("память в MiB, как у neofetch", () => {
    assert.equal(parseHardware(cat, "CPU: Intel i5-12400F (12) @ 4.40GHz\nMemory: 3200MiB / 15890MiB").ramGb, 16);
  });
});

