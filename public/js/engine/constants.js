// Категории комплектующих и общие подписи.

/** Порядок важен: так детали идут в сводке и в заявке. */
export const PART_TYPES = ["case", "motherboard", "cpu", "cooler", "ram", "gpu", "storage", "psu"];

export const PART_TITLES = {
  case: "Корпус",
  motherboard: "Материнская плата",
  cpu: "Процессор",
  cooler: "Охлаждение",
  ram: "Оперативная память",
  gpu: "Видеокарта",
  storage: "Накопитель",
  psu: "Блок питания",
};

/** Короткие подписи для плиток. */
export const PART_SHORT = {
  case: "Корпус",
  motherboard: "Плата",
  cpu: "Процессор",
  cooler: "Кулер",
  ram: "Память",
  gpu: "Видеокарта",
  storage: "Диск",
  psu: "Блок питания",
};

/** Винительный падеж: «Выбери видеокарту». */
export const PART_ACCUSATIVE = {
  case: "корпус",
  motherboard: "материнскую плату",
  cpu: "процессор",
  cooler: "охлаждение",
  ram: "память",
  gpu: "видеокарту",
  storage: "накопитель",
  psu: "блок питания",
};

/** Таблица в базе для каждой категории. */
export const PART_TABLE = {
  case: "pc_case",
  motherboard: "motherboard",
  cpu: "cpu",
  cooler: "cooler",
  ram: "ram",
  gpu: "gpu",
  storage: "storage",
  psu: "psu",
};

export const LEVELS = ["error", "warn", "tip", "info"];

export const REQUEST_STATUSES = {
  new: { label: "Новая", tone: "brand" },
  in_work: { label: "В работе", tone: "warn" },
  waiting_parts: { label: "Ждём детали", tone: "warn" },
  ready: { label: "Готово к выдаче", tone: "ok" },
  done: { label: "Выдано", tone: "muted" },
  cancelled: { label: "Отменена", tone: "muted" },
};

/** Разрешённые переходы статусов заявки (диаграмма состояний). */
export const REQUEST_FLOW = {
  new: ["in_work", "cancelled"],
  in_work: ["waiting_parts", "ready", "cancelled"],
  waiting_parts: ["in_work", "cancelled"],
  ready: ["done", "in_work"],
  done: [],
  cancelled: [],
};
