// Обоснованность цены: сравнение с рекомендованной ценой производителя (MSRP).
//
// Эталон в рублях = MSRP × курс ЦБ × (1 + НДС). С 2026 года НДС в России 22%.
// Индекс наценки = цена в магазине / эталон − 1. Курс и импорт сдвигают все позиции одинаково,
// поэтому для сравнения между собой индекс честнее, чем голая цена.
// Что покупать, решает не индекс, а цена за прирост: переплатить можно, если за кадр выходит дешевле.

export function referencePrice(cat, msrpUsd) {
  const rate = cat.meta?.usdRate;
  if (!msrpUsd || !rate) return null;
  return msrpUsd * rate * (1 + (cat.meta.vat ?? 0.22));
}

export function markup(cat, item) {
  const ref = referencePrice(cat, item?.msrpUsd ?? item?.model?.msrpUsd);
  if (!ref || !item?.price) return null;
  return { ref, ratio: item.price / ref - 1 };
}

export function markupTone(ratio) {
  if (ratio == null) return "unknown";
  if (ratio <= 0.1) return "ok";
  if (ratio <= 0.35) return "warn";
  return "bad";
}
