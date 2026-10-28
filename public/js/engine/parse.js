// Разбор текста «что у меня стоит»: «райзен 5 5600, 1660 супер, 16 гигов, бп 500».
// Работает локально, без нейросети: нормализуем русский сленг, режем на куски,
// в каждом ищем процессор, видеокарту, память, диск, блок питания, плату и чипсет.
// Понимает и вывод команды PowerShell с сайта («CPU : AMD Ryzen 7 7800X3D…»).

const SLANG = [
  [/ё/g, "е"],
  [/р[ао]йзен|раизен|ризен/g, "ryzen"],
  [/интел/g, "intel"],
  [/фуфы?кс|фуфик|фх(?=[-\s]*\d)/g, "fx"],
  [/корай|кор ай/g, "core i"],
  [/(джи|ж|г)е?форс|джифорс/g, "geforce"],
  [/радеон/g, "radeon"],
  [/рыкс|ркс|рх(?=\s*\d)/g, "rx"],
  [/ртх|ртикс/g, "rtx"],
  [/гтх|гтикс/g, "gtx"],
  [/супер/g, "super"],
  [/(?<=\d)\s*ти(?![а-яё])|\sти(?![а-яё])/g, " ti"],
  [/икс\s*3\s*д|х3д|x3д/g, "x3d"],
  [/титан/g, "titan"],
  [/titan\s*(?:хп|икс\s*пи)(?![а-яё])/g, "titan xp"],
  [/titan\s*(?:икс|х)(?![а-яё])/g, "titan x"],
  [/2048\s*сп(?![а-яё])/g, "2048sp"],
  [/гигабайт[а-яё]*|гиг[а-яё]*|гб/g, "gb"],
  [/терабайт[а-яё]*|тб(?![а-яё])/g, "tb"],
  [/ватт[а-яё]*|вт(?![а-яё])/g, "w"],
  [/гддр/g, "gddr"],
  [/ддр/g, "ddr"],
  [/ссд/g, "ssd"],
  [/хдд|жестк[а-яё]*|винт(?:ик|ы|а)?(?![а-яё])/g, "hdd"],
  [/нвме|нвми|м\.?2(?![\dа-яё])|m\.2/g, "nvme"],
  [/оперативк[а-яё]*|оперативн[а-яё]*|озу|оператив[а-яё]*/g, " ram "],
  [/блок[а-яё]* питания|бп(?![а-яё])|блок(?![а-яё])/g, " psu "],
  [/видюх[а-яё]*|видеокарт[а-яё]*|видео(?![а-яё])/g, " gpu "],
  [/встройк[а-яё]*|встроенн[а-яё]*|без видеокарты/g, " igpu "],
  [/проц[а-яё]*/g, " cpu "],
  [/(\d)\s*[хx×]\s*(\d)/g, "$1x$2"],
];

export function normalizeText(text) {
  let s = ` ${String(text || "").toLowerCase()} `;
  for (const [re, to] of SLANG) s = s.replace(re, to);
  return s.replace(/[(){}\[\]"«»]/g, " ").replace(/\s+/g, " ").trim();
}

// ---- процессоры
function cpuKey(name) {
  const n = name.toLowerCase();
  let m = n.match(/ryzen\s*\d\s*(\d{4})\s*(x3d|xt|x|g|gt|f)?/);
  if (m) return { brand: "amd", num: m[1], suffix: m[2] || "" };
  m = n.match(/core\s*ultra\s*\d\s*(\d{3})\s*(kf|k|f)?/);
  if (m) return { brand: "intel", num: m[1], suffix: m[2] || "" };
  m = n.match(/i[3579][-\s]*(\d{4,5})\s*(kf|ks|k|f)?/);
  if (m) return { brand: "intel", num: m[1], suffix: m[2] || "" };
  m = n.match(/\bfx[-\s]*(\d{4})/);
  if (m) return { brand: "amd", num: m[1], suffix: "" };
  return null;
}

function findCpu(cat, s) {
  const re = /(?:ryzen\s*[3579]?\s*|core\s*ultra\s*[579]?\s*|i[3579][-\s]*|\bfx[-\s]*|\b)(\d{3,5})\s*(x3d|xt|x|g|f|kf|ks|k)?\b/g;
  const hasCpuWord = /ryzen|intel|core|\bi[3579]\b|\bcpu\b|ultra|\bfx\b/.test(s);
  let best = null;
  for (const m of s.matchAll(re)) {
    const num = m[1];
    const suffix = m[2] || "";
    const ctx = m[0];
    const explicit = /ryzen|core|i[3579]|fx/.test(ctx);
    // Числа видеокарт (1660, 3060, 4060...) без явного слова не считаем процессором.
    if (!explicit && !hasCpuWord && !suffix) continue;
    for (const cpu of cat.cpuAll) {
      const k = cpuKey(cpu.name);
      if (!k || k.num !== num) continue;
      let score = 2;
      if (k.suffix === suffix) score += 2;
      else if (!suffix && k.suffix === "f") score += 0.5; // «12400» чаще всего 12400F
      else if (suffix && k.suffix !== suffix) score -= 1;
      if (explicit) score += 1;
      if (/ryzen|fx/.test(ctx) && k.brand !== "amd") score -= 3;
      if (/core|i[3579]/.test(ctx) && k.brand !== "intel") score -= 3;
      if (!best || score > best.score) best = { cpu, score, match: m[0] };
    }
  }
  return best && best.score >= 2 ? best : null;
}

// ---- видеокарты
const VRAM_DEFAULT = { gtx1050: 2, gtx1060: 6, rtx3060: 12, rtx2060: 6, rtx3050: 8, rtx3080: 10, rtx4060ti: 8, rtx5060ti: 16, rx580: 8, rx570: 4, rx5500xt: 8, arca770: 16, rx9060xt: 16 };

// Карты без номера в названии.
const NAMED_GPU = [
  [/titan\s*rtx/, "titan_rtx"],
  [/titan\s*xp/, "titan_xp"],
  [/titan\s*x(?![a-z])(?:\s*pascal)?/, "titan_x_pascal"],
  [/radeon\s*(?:vii|7)(?![\w])|\bvii\b/, "radeon_vii"],
];

function modelKey(m) {
  const n = m.name.toLowerCase();
  // Вариант по типу памяти: «GT 1030 DDR4», «GTX 1650 GDDR6». У обычных моделей пусто.
  const mem = (n.match(/\b(g?ddr\d)\b/) || [])[1] || "";
  let r = n.match(/(gtx|rtx|gt)\s*(\d{3,4})\s*(ti super|ti|super)?/);
  if (r) return { series: r[1], num: r[2], suffix: (r[3] || "").replace(" ", ""), vram: m.vram, mem };
  r = n.match(/rx\s*(\d{3,4})\s*(xtx|xt|gre|2048sp)?/);
  if (r) return { series: "rx", num: r[1], suffix: r[2] || "", vram: m.vram, mem };
  r = n.match(/vega\s*(\d{2})/);
  if (r) return { series: "vega", num: r[1], suffix: "", vram: m.vram, mem };
  r = n.match(/arc\s*([ab])(\d{3})/);
  if (r) return { series: "arc", num: r[1] + r[2], suffix: "", vram: m.vram, mem };
  return null;
}

/**
 * Тип памяти рядом с номером карты: «1030 ddr4», «1650 gddr6».
 * Возвращает вариант карты ("ddr4", "gddr6" или "" — обычная) либо null, если это,
 * скорее всего, оперативка («3060 ddr4» — у 3060 нет версии на DDR4).
 */
function gpuMem(token, mems) {
  if (!token) return null;
  const t = token.trim();
  const graphics = t.startsWith("g");
  const norm = /ddr6$/.test(t) ? "gddr6" : t === "ddr4" ? "ddr4" : graphics ? "" : null;
  if (norm === null) return null;
  if (norm && !mems.has(norm)) return graphics ? "" : null;
  return norm;
}

function findGpu(cat, s) {
  if (/\bigpu\b/.test(s) && !/(gtx|rtx|rx|arc|radeon|geforce)\s*\d|titan/.test(s)) return { igpu: true };
  for (const [re, id] of NAMED_GPU) {
    const m = s.match(re);
    const model = m && cat.gpuModels.get(id);
    if (model) return { model, score: 6, match: m[0].trim() };
  }
  const keyed = cat.gpuModelList.map((model) => ({ model, k: modelKey(model) })).filter((x) => x.k);
  const re = /(gtx|rtx|gt|rx|vega|arc|geforce|radeon)?\s*([ab]?\d{2,4})\s*(ti\s*super|ti|super|xtx|xt|gre|2048\s*sp|2048|s\b)?(\s*g?ddr[3-6])?(\s*\d{1,2}\s*gb)?(\s*g?ddr[3-6])?/g;
  let best = null;
  for (const m of s.matchAll(re)) {
    let series = m[1] || "";
    const num = m[2];
    let suffix = (m[3] || "").replace(/\s+/g, "");
    if (suffix === "s") suffix = "super";
    if (suffix === "2048") suffix = "2048sp";
    if (series === "geforce") series = "";
    if (series === "radeon") series = "rx";
    // Варианты одной модели по объёму видеопамяти (3060 8/12, 4060 Ti 8/16...) и по типу памяти (GT 1030 DDR4).
    const same = keyed.filter(({ k }) => k.num === num && k.suffix === suffix);
    const vrams = new Set(same.map(({ k }) => k.vram));
    const mems = new Set(same.map(({ k }) => k.mem));
    const tail = (m[4] || "") + (m[5] || "") + (m[6] || "");
    const head = m[0].slice(0, m[0].length - tail.length);
    const mem1 = gpuMem(m[4], mems);
    const vram = m[5] ? parseInt(m[5], 10) : null;
    // «3060 ddr4 16gb» — после типа оперативки идёт её объём, а не видеопамять.
    const vramIsGpu = vram != null && vrams.has(vram) && !(m[4] && mem1 == null);
    const mem2 = vramIsGpu ? gpuMem(m[6], mems) : null;
    const want = mem1 ?? mem2;
    // «5070 ti 32gb» — 32 ГБ это оперативка, не видеопамять: оставляем её разбору памяти.
    let match = head + (mem1 != null ? m[4] : "");
    if (vramIsGpu) match += m[5] + (mem2 != null ? m[6] : "");
    match = match.trim();
    for (const { model, k } of keyed) {
      if (k.num !== num) continue;
      let score = 2;
      if (series && (k.series === series || (series === "rtx" && k.series === "gtx"))) score += 2;
      else if (series) score -= 2;
      score += suffix === k.suffix ? 2 : -2;
      const defVram = VRAM_DEFAULT[`${k.series}${k.num}${k.suffix}`];
      if (vramIsGpu) score += vram === k.vram ? 1.5 : -1;
      else if (defVram) score += defVram === k.vram ? 0.5 : 0;
      if (want != null) score += k.mem === want ? 1.5 : -1.5;
      else if (k.mem) score -= 1; // без уточнения — обычная версия, а не урезанная
      if (!best || score > best.score) best = { model, score, match };
    }
  }
  return best && best.score >= 3 ? best : null;
}

const CHIPSETS = ["a320", "b350", "x370", "b450", "x470", "a520", "b550", "x570s", "x570", "a620a", "a620", "b650e", "b650", "x670e", "x670", "b840", "b850", "x870e", "x870",
  "h310", "b360", "b365", "h370", "z370", "z390", "h410", "b460", "h470", "z490", "h510", "b560", "h570", "z590", "h610", "b660", "h670", "q670", "w680", "z690", "b760", "h770", "z790", "h810", "b860", "z890"];
// «B550M», «B650I» — та же плата в меньшем форм-факторе: чипсет тот же.
const chipsetRe = (c) => new RegExp(`\\b${c}[mi]?\\b`);

// ---- материнские платы: справочник моделей (миграция 009)
const wordsOf = (s) => String(s).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
const VENDOR_WORDS = { asus: "ASUS", asustek: "ASUS", rog: "ASUS", gigabyte: "Gigabyte", aorus: "Gigabyte", msi: "MSI", asrock: "ASRock", biostar: "Biostar", nzxt: "NZXT", evga: "EVGA", sapphire: "Sapphire" };
// Слова, которые есть у многих плат подряд: по ним одним модель не узнать.
const GENERIC = new Set(["gaming", "plus", "pro", "wifi", "wifi6", "wifi6e", "wifi7", "max", "ii", "iii", "ax", "ac", "edition", "white", "black", "rgb", "lite", "gen5", "ddr4", "ddr5", "d4", "d5", "mini", "itx", "atx", "matx", "rev", "inc", "computer", "asustek", "co", "ltd", "international", "corporation", "corp", "micro", "star"]);
const boardIndexes = new WeakMap();

function boardIndex(cat) {
  if (!cat.boardModelList?.length) return [];
  let idx = boardIndexes.get(cat);
  if (!idx) {
    idx = cat.boardModelList.map((b) => ({ b, words: wordsOf(b.name), chip: b.chipset.toLowerCase() }));
    boardIndexes.set(cat, idx);
  }
  return idx;
}

/**
 * Модель платы в тексте: «b550m aorus elite», «asus tuf gaming b650-plus wifi».
 * Нужен чипсет и хотя бы одно отличительное слово модели (aorus, tomahawk, prime, ds3h…).
 * Возвращает { board, ddrSure } — ddrSure = false, если равные кандидаты расходятся по типу памяти.
 */
function findBoard(cat, s) {
  const words = wordsOf(s);
  if (!words.length) return null;
  const set = new Set(words);
  const vendor = words.map((w) => VENDOR_WORDS[w]).find(Boolean) || null;
  let top = [];
  let topScore = -Infinity;
  for (const x of boardIndex(cat)) {
    if (!words.some((w) => w.startsWith(x.chip))) continue;
    let score = 0;
    let distinctive = 0;
    for (const w of x.words) {
      if (set.has(w)) {
        score += w.length >= 3 ? 2 : 1;
        if (w.length >= 3 && !w.startsWith(x.chip) && !GENERIC.has(w)) distinctive += 1;
      } else if (w.length >= 3 || /^d[45]$/.test(w)) {
        score -= 0.75;
      }
    }
    if (!distinctive) continue;
    if (vendor) score += x.b.vendor === vendor ? 1.5 : -3;
    if (score > topScore + 0.01) {
      topScore = score;
      top = [x.b];
    } else if (Math.abs(score - topScore) <= 0.01) {
      top.push(x.b);
    }
  }
  if (!top.length || topScore < 3) return null;
  const ddrs = new Set(top.map((b) => b.ddr).filter(Boolean));
  return { board: top[0], ddrSure: ddrs.size === 1 };
}

// ---- вывод команды PowerShell с сайта: «CPU : …», «GPU : …», «RAM_GB : 32»…
const PS_KEYS = ["CPU", "BOARD", "RAM_GB", "RAM_TYPE", "RAM_MHZ", "GPU", "DISKS"];

/**
 * Команда для Windows PowerShell (5.1 и 7): только названия железа — без серийных номеров,
 * имени компьютера и ключей. Печатает результат и сама кладёт его в буфер обмена.
 * Ключи совпадают с PS_KEYS; проверено на разборщике (tests/hardware.test.js).
 */
export const HARDWARE_COMMAND = `$pc = [pscustomobject]@{ CPU = (Get-CimInstance Win32_Processor).Name; BOARD = (Get-CimInstance Win32_BaseBoard | ForEach-Object { "$($_.Manufacturer) $($_.Product)" }) -join ' '; RAM_GB = [Math]::Round((Get-CimInstance Win32_PhysicalMemory | Measure-Object Capacity -Sum).Sum / 1GB); RAM_TYPE = (Get-CimInstance Win32_PhysicalMemory | Select-Object -First 1).SMBIOSMemoryType; RAM_MHZ = (Get-CimInstance Win32_PhysicalMemory | Select-Object -First 1).ConfiguredClockSpeed; GPU = (Get-CimInstance Win32_VideoController).Name -join ', '; DISKS = (Get-PhysicalDisk | ForEach-Object { "$($_.FriendlyName) ($($_.MediaType), $($_.BusType))" }) -join ' | ' } | Format-List | Out-String -Width 300; $pc; $pc | Set-Clipboard`;
const IGPU_NAME = /virtual|basic display|microsoft|remote|parsec|citrix|meta|oculus|radeon\s*graphics|uhd graphics|hd graphics|iris|intel graphics|vega \d+ graphics/i;
const DISCRETE_NAME = /rtx|gtx|\bgt\s*\d|rx\s*\d|arc\s*[ab]\s*\d|titan|quadro|radeon\s*pro|radeon\s*vii|vega\s*(56|64)/i;
// Производитель платы так, как его пишет Windows: «Gigabyte Technology Co., Ltd.», «ASUSTeK COMPUTER INC.».
// Запятая внутри названия фирмы иначе разрежет плату на два «непонятных» куска.
const BOARD_VENDOR = [
  [/gigabyte technology/i, "Gigabyte"],
  [/asustek computer/i, "ASUS"],
  [/micro-star international/i, "MSI"],
  [/biostar group/i, "Biostar"],
  [/\b(?:co\.?,?\s*ltd|inc|corp(?:oration)?|limited|ltd)\b\.?/gi, ""],
  [/\(ms-\w+\)/i, ""], // MSI дописывает заводской номер платы: «MAG B550 TOMAHAWK (MS-7C91)»
  [/,/g, " "],
];
const cleanBoard = (s) => BOARD_VENDOR.reduce((acc, [re, to]) => acc.replace(re, to), String(s || "")).replace(/\s+/g, " ").trim();

/** Если это вывод нашей команды — превращаем его в обычный текст «процессор, карта, память…». */
export function fromPowerShell(text) {
  const src = String(text || "");
  // Нужны ключи, которых нет у fastfetch и neofetch: там тоже строки «CPU:» и «GPU:», но объём памяти — в «Memory:».
  if (!/^\s*CPU\s*:/m.test(src) || !/^\s*(RAM_GB|BOARD|DISKS)\s*:/m.test(src)) return null;
  const fields = {};
  let last = null;
  for (const line of src.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_]+)\s*:\s?(.*)$/);
    if (m && PS_KEYS.includes(m[1])) {
      last = m[1];
      fields[last] = m[2].trim();
    } else if (last && /^\s+\S/.test(line)) {
      fields[last] += ` ${line.trim()}`; // Format-List переносит длинные значения на следующую строку
    }
  }
  const clean = (s) => String(s || "").replace(/\((tm|r|c)\)/gi, " ").replace(/\s+/g, " ").trim();
  const parts = [];
  if (fields.CPU) parts.push(clean(fields.CPU).replace(/\b\d+-core processor\b/i, ""));
  const gpus = String(fields.GPU || "").split(",").map(clean).filter(Boolean);
  const discrete = gpus.filter((g) => DISCRETE_NAME.test(g) && !IGPU_NAME.test(g));
  parts.push(discrete.length ? discrete[0] : "встроенная графика");
  const ramGb = Number(fields.RAM_GB);
  const type = { 24: "ddr3", 26: "ddr4", 34: "ddr5" }[Number(fields.RAM_TYPE)]
    || (Number(fields.RAM_MHZ) >= 4400 ? "ddr5" : Number(fields.RAM_MHZ) >= 2133 ? "ddr4" : "");
  if (ramGb > 0) parts.push(`${ramGb} gb ram ${type}`.trim());
  const disks = String(fields.DISKS || "");
  if (/nvme/i.test(disks)) parts.push("nvme");
  else if (/ssd/i.test(disks)) parts.push("ssd");
  else if (/hdd/i.test(disks)) parts.push("hdd");
  if (fields.BOARD) parts.push(cleanBoard(clean(fields.BOARD)));
  return parts.join(", ");
}

// Строки fastfetch / neofetch, которые к железу для апгрейда не относятся: система, оболочка, диск «/», IP и т. п.
const FETCH_NOISE = /^(?:(?:os|host|kernel|uptime|packages|shell|display|de|wm|wm theme|theme|icons|font|cursor|terminal|terminal font|swap|disk|local ip|battery|power adapter|locale|resolution|memory|mem)\b[^:\n]*:|[\w.-]+@[\w.-]+$|-{3,}$)/i;

/**
 * Возвращает { cpu, gpu, ramGb, ramType, storage, psuW, chipset, found: [...], unknown: [...] }.
 * cpu — id процессора, gpu — id модели или 'igpu'.
 */
export function parseHardware(cat, text) {
  const ps = fromPowerShell(text);
  if (ps != null) text = ps;
  const s = normalizeText(text);
  const out = { cpu: null, gpu: null, ramGb: null, ramType: null, storage: null, psuW: null, chipset: null, board: null, found: [], unknown: [], fromCommand: ps != null };
  if (!s) return out;

  const cpu = findCpu(cat, s);
  if (cpu) {
    out.cpu = cpu.cpu.id;
    out.found.push({ field: "cpu", label: cpu.cpu.name });
  }

  // Видеокарту ищем в тексте без найденного процессора, чтобы «5600» не стал RX 5600.
  const sNoCpu = cpu ? s.replace(cpu.match, " ") : s;
  const gpu = findGpu(cat, sNoCpu);
  if (gpu?.igpu) {
    out.gpu = "igpu";
    out.found.push({ field: "gpu", label: "встроенная графика" });
  } else if (gpu) {
    out.gpu = gpu.model.id;
    out.found.push({ field: "gpu", label: gpu.model.name });
  }

  // Оперативку ищем в тексте без видеокарты: «3060 12gb» и «GT 1030 DDR4» — это про карту.
  const rest = gpu?.match ? s.replace(gpu.match, " ") : s;
  const ddr = rest.match(/(?<!g)ddr\s*([345])/);
  if (ddr) out.ramType = `DDR${ddr[1]}`;
  // fastfetch / neofetch в Linux: «Memory: 9.1 GiB / 31.3 GiB» или «Memory: 9318MiB / 32045MiB» — после «/» весь объём,
  // система показывает его чуть меньше настоящего (часть забирает встройка и ядро), поэтому округляем вверх.
  const total = s.match(/(?:memory|mem)\s*:?\s*[\d.,]+\s*([gm])i?b\s*\/\s*([\d.,]+)\s*([gm])i?b/);
  if (total) {
    const gb = Number(total[2].replace(",", ".")) / (total[3] === "m" ? 1024 : 1);
    const size = [4, 6, 8, 12, 16, 24, 32, 48, 64, 96, 128].find((x) => x >= gb * 0.98);
    if (size && gb >= 2) out.ramGb = size;
  }
  let ram = out.ramGb ? null : s.match(/(?<!\d)([1-4])x(\d{1,2})(?![\w])/);
  if (ram && Number(ram[1]) <= 4) out.ramGb = Number(ram[1]) * Number(ram[2]);
  if (!out.ramGb) {
    // «16 gb ram», «ram 16», «16gb ddr4».
    const m = rest.match(/(\d{1,3})\s*gb(?!\s*(?:vram|видео))/) || rest.match(/ram\s*(\d{1,3})/);
    if (m && [4, 6, 8, 12, 16, 24, 32, 48, 64, 96, 128].includes(Number(m[1]))) out.ramGb = Number(m[1]);
  }
  // Плата из справочника: по ней понятны чипсет и тип памяти. Плата не того сокета — значит, узнали неверно.
  const cpuItem = out.cpu ? cat.cpu(out.cpu) : null;
  const board = findBoard(cat, s);
  if (board && (!cpuItem || cpuItem.socket === board.board.socket)) {
    out.board = board.board.id;
    if (board.ddrSure && board.board.ddr) out.ramType = board.board.ddr;
    out.found.push({ field: "board", label: `${board.board.vendor} ${board.board.name}` });
  }
  // Процессор знает только один тип памяти (AM5 — DDR5, AM4 — DDR4): написанное «не то» исправляем.
  if (cpuItem?.memTypes?.length === 1 && out.ramType !== cpuItem.memTypes[0]) {
    if (out.ramType) out.ramTypeFixed = { from: out.ramType, to: cpuItem.memTypes[0], cpu: cpuItem.name };
    out.ramType = cpuItem.memTypes[0];
  }
  if (out.ramGb) out.found.push({ field: "ram", label: `${out.ramGb} ГБ${out.ramType ? ` ${out.ramType}` : ""}` });

  if (/\bnvme\b/.test(s)) out.storage = "nvme";
  else if (/\bssd\b/.test(s)) out.storage = "sata";
  else if (/\bhdd\b/.test(s)) out.storage = "hdd";
  if (out.storage) out.found.push({ field: "storage", label: { nvme: "NVMe SSD", sata: "SSD", hdd: "жёсткий диск" }[out.storage] });

  const psu = s.match(/(\d{3,4})\s*w\b/) || s.match(/psu\s*(?:на\s*)?(\d{3,4})/);
  if (psu && Number(psu[1]) >= 250 && Number(psu[1]) <= 1600) {
    out.psuW = Number(psu[1]);
    out.found.push({ field: "psu", label: `${out.psuW} Вт` });
  }

  const boardItem = out.board ? cat.boardModel(out.board) : null;
  const ch = boardItem ? boardItem.chipset.toLowerCase() : CHIPSETS.find((c) => chipsetRe(c).test(s));
  if (ch) {
    out.chipset = ch.toUpperCase();
    if (!boardItem) out.found.push({ field: "chipset", label: out.chipset });
  }

  // Что не распознали — покажем пользователю, чтобы он поправил руками.
  for (const part of String(text || "").split(/[,;\n+]+/).map((x) => x.trim()).filter(Boolean)) {
    if (FETCH_NOISE.test(part)) continue;
    const n = normalizeText(part);
    const known = (cpu && n.includes(cpu.match.trim())) || (gpu?.match && n.includes(gpu.match.trim().split(" ")[0]))
      || /\d+\s*gb|ddr|ssd|hdd|nvme|\d{3,4}\s*w|ram|psu|igpu/.test(n) || CHIPSETS.some((c) => n.includes(c))
      || (out.board && findBoard(cat, n));
    if (!known) out.unknown.push(part);
  }
  return out;
}
