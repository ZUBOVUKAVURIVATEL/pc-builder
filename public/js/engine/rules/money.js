// Деньги: неизвестные цены и бюджет.
import { rub } from "../format.js";
import { PART_SHORT } from "../constants.js";

export function unknownPrices({ sel, add }) {
  const unknown = Object.entries(sel).filter(([, item]) => item && item.price == null);
  if (!unknown.length) return;
  const names = unknown.map(([type]) => PART_SHORT[type].toLowerCase()).join(", ");
  add("warn", "PRICE_UNKNOWN", unknown.map(([type]) => type), "Не у всех деталей есть цена",
    `Цену уточни у продавца: ${names}. Итог посчитан без них.`);
}

export function budget({ add, budget, total }) {
  if (!budget || budget <= 0) return;
  const over = total - budget;
  if (over > 0) {
    add("warn", "BUDGET_OVER", ["budget"], "Сборка дороже бюджета",
      `Не хватает ${rub(over)}. Самое дорогое обычно видеокарта и процессор — начни с них.`);
  }
}

/** Деталь из старой сборки или заявки, которой больше нет в продаже. */
export function notSold({ sel, add }) {
  const gone = Object.entries(sel).filter(([, item]) => item && item.sold === false);
  if (!gone.length) return;
  add("warn", "NOT_SOLD", gone.map(([type]) => type), "Этого уже нет в продаже",
    `${gone.map(([, it]) => it.name).join(", ")}: сейчас не продаётся. Выбери замену из того, что есть.`, gone[0][0]);
}
