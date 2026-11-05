// Форматирование чисел и слов. Общий модуль для браузера и сервера.

const nf = new Intl.NumberFormat("ru-RU");

export function rub(value) {
  if (value == null || !Number.isFinite(Number(value))) return "цену уточни";
  return `${nf.format(Math.round(Number(value)))} ₽`;
}

export function num(value, digits = 0) {
  if (value == null || !Number.isFinite(Number(value))) return "—";
  return new Intl.NumberFormat("ru-RU", { maximumFractionDigits: digits, minimumFractionDigits: 0 }).format(Number(value));
}

/** plural(5, ["кадр", "кадра", "кадров"]) → "кадров" */
export function plural(n, forms) {
  const a = Math.abs(Math.trunc(n)) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return forms[2];
  if (b > 1 && b < 5) return forms[1];
  if (b === 1) return forms[0];
  return forms[2];
}

export function fps(value) {
  if (!Number.isFinite(value)) return "—";
  const v = value >= 200 ? Math.round(value / 10) * 10 : Math.round(value / 5) * 5;
  return `≈${nf.format(Math.max(5, v))}`;
}

export function percent(ratio, { sign = false } = {}) {
  if (!Number.isFinite(ratio)) return "—";
  const p = Math.round(ratio * 100);
  return `${sign && p > 0 ? "+" : ""}${p}%`;
}

export function date(iso) {
  if (!iso) return "—";
  const d = new Date(iso.length <= 10 ? `${iso}T00:00:00` : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit", year: "numeric" });
}

export function dateTime(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

export function gb(value) {
  if (!Number.isFinite(value)) return "—";
  return value >= 1000 ? `${num(value / 1000, 1)} ТБ` : `${num(value)} ГБ`;
}

/**
 * Подпись под прогнозом кадров. Точность измеренная: обзор целиком убирается из подгонки и
 * предсказывается по остальным (видеокарты — миграция 014, процессоры — 015). Процессоры без своих
 * замеров считаются по однопотоку со сдвигом семейства — для них остаётся допуск автора, 30 %.
 */
export function forecastNote(meta) {
  const e = meta?.gpuHoldoutError;
  const c = meta?.cpuHoldoutError;
  if (!e) return "Это прогноз по модели, а не замер: в отдельной игре реальные кадры могут отличаться примерно на 30%.";
  const cpu = c
    ? `Процессоры — тоже по обзорам: у измеренных ошибка около ${Math.round(c * 100)}%, у остальных (оценка по однопотоку) кадры могут разойтись до 30%.`
    : "Процессоры оценены грубее — в отдельной игре кадры могут разойтись до 30%.";
  return `Это прогноз по модели, а не замер. Видеокарты сравнены по обзорам в играх: на игре, которой не было в данных, ошибка в среднем около ${Math.round(e * 100)}%. ${cpu}`;
}
