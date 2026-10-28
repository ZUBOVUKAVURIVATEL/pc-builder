// Цели пользователя. От цели зависит, что считается «узким местом» и что предлагать.
// Пороги — стартовые значения, их легко поправить здесь же.
// Видеопамять: vramGb — минимум, ниже него совет «мало»; vramRecGb — с запасом на пару лет, ниже — совет «впритык».
// Нормы 28.10.2026 (решение автора по обзорам 2025–2026: PCGH, Digital Citizen, тесты 5060 Ti 8/16 ГБ):
// 1080p — 8 / 12, 1440p — 12 / 16, киберспорт — 6 / 8, монтаж — 8 / 12, нейросети — от 16.
// Скорость процессора — по PassMark: mt = CPU Mark (многопоток), st = Single Thread Rating (однопоток).

export const GOALS = {
  esports: {
    id: "esports",
    title: "Киберспорт",
    hint: "CS2, Valorant, Dota 2: много кадров важнее красоты",
    kind: "games",
    games: ["cs2@1080"],
    // Решение автора 24.10.2026: 2K и 4K — фоновым расчётом, строкой под кадрами, без влияния на вердикт.
    extraGames: ["cs2@1440", "cs2@2160"],
    targetFps: 240,
    needs: { ramGb: 16, vramGb: 6, vramRecGb: 8, storage: "ssd" },
  },
  aaa1080: {
    id: "aaa1080",
    title: "Новые игры, Full HD",
    hint: "Киберпанк, Сталкер 2, Форза на высоких в 1080p",
    kind: "games",
    games: ["cyberpunk@1080", "stalker2@1080", "forza5@1080"],
    targetFps: 60,
    needs: { ramGb: 16, ramRecGb: 32, vramGb: 8, vramRecGb: 12, storage: "ssd" },
  },
  aaa1440: {
    id: "aaa1440",
    title: "Новые игры, 2K",
    hint: "Те же игры, но на мониторе 1440p",
    kind: "games",
    games: ["cyberpunk@1440", "stalker2@1440", "forza5@1440"],
    targetFps: 60,
    needs: { ramGb: 32, vramGb: 12, vramRecGb: 16, storage: "nvme" },
  },
  work: {
    id: "work",
    title: "Монтаж и 3D",
    hint: "Premiere, DaVinci, Blender: решают ядра и память",
    kind: "work",
    needs: { mt: 35000, gpu: 80, ramGb: 32, vramGb: 8, vramRecGb: 12, storage: "nvme" }, // 35 000 ≈ Ryzen 7 7700X
  },
  ai: {
    id: "ai",
    title: "Нейросети",
    hint: "Локальные модели и генерация картинок: решает видеопамять",
    kind: "ai",
    needs: { vramGb: 16, gpu: 120, ramGb: 32, mt: 21000, storage: "nvme" }, // 21 000 ≈ Ryzen 5 5600
  },
  office: {
    id: "office",
    title: "Учёба и офис",
    hint: "Браузер, документы, 1С: важны отзывчивость и SSD",
    kind: "office",
    needs: { st: 2400, ramGb: 16, storage: "ssd" }, // 2 400 ≈ Core i5-9400F: для документов и браузера хватает
    igpuOk: true,
  },
};

export const GOAL_LIST = Object.values(GOALS);

export function getGoal(id) {
  return GOALS[id] || GOALS.aaa1080;
}
