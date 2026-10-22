// Тир блоков питания — по таблице автора docs/sources/PSU_Tier_List_ALL.xlsx (адаптация тир-листа SPL).
// A — лучшие платформы, B — надёжные, C — для простых сборок, D–F — лучше не брать.
// Звёздочка в таблице («C*») значит «данных мало»: для правил она не важна.

const ORDER = ["F", "E", "D", "C-", "C", "C+", "B-", "B", "B+", "A-", "A", "A+"];

/** Числовой ранг тира: чем больше, тем лучше; null — тир неизвестен. */
export function tierRank(tier) {
  const t = String(tier ?? "").trim().replace(/\*+$/, "").toUpperCase();
  const i = ORDER.indexOf(t);
  return i >= 0 ? i : null;
}

export const RANK_B = tierRank("B");
const RANK_D = tierRank("D");

/** Карта, которой нужен блок получше: от 250 Вт. */
export const strongGpu = (gpu) => (gpu?.tdp || 0) >= 250;

/** Можно ли советовать блок. Неизвестный тир не запрещаем: в базе может не быть оценки. */
export function psuAllowed(psu, gpu) {
  const r = psu.tierRank;
  if (r == null) return true;
  if (r < RANK_D) return false; // E и F — не советуем вообще
  if (strongGpu(gpu) && r < RANK_B) return false;
  return true;
}

/**
 * Лучший блок из подходящих: самый дешёвый, но если блок тиром выше стоит не больше
 * чем на 15 % дороже — берём его. Экономия в пару сотен рублей не стоит худшей платформы.
 */
export function bestPsu(candidates) {
  const list = [...candidates].sort((a, b) => a.price - b.price);
  if (!list.length) return null;
  const cheapest = list[0];
  const near = list.filter((p) => p.price <= cheapest.price * 1.15);
  return near.sort((a, b) => (b.tierRank ?? -1) - (a.tierRank ?? -1) || a.price - b.price)[0];
}

export function tierText(psu) {
  return psu?.tier ? `тир ${psu.tier.replace(/\*+$/, "")}` : null;
}
