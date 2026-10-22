// Изменения каталога из кабинета: цены и курс доллара.
// Каждое изменение цены пишется в price_history — получается история цен для отчётов.
import { openDatabase, saveDatabase, all, get, run, transaction } from "./sqlite.js";
import { PART_TABLE } from "../../public/js/engine/constants.js";
import { MAX_PRICE } from "../../public/js/engine/priceCsv.js";

const today = () => new Date().toISOString().slice(0, 10);

export async function updatePrice(file, { type, id, price, source = "кабинет" }) {
  const table = PART_TABLE[type];
  if (!table) return { error: "bad_type" };
  const db = await openDatabase(file);
  try {
    if (!get(db, `SELECT id FROM ${table} WHERE id = ?`, [id])) return { error: "not_found" };
    transaction(db, () => {
      run(db, `UPDATE ${table} SET price = ? WHERE id = ?`, [price, id]);
      run(db, "INSERT INTO price_history (part_type, part_id, price, changed_at, source) VALUES (?, ?, ?, ?, ?)", [type, id, price, new Date().toISOString(), source]);
      run(db, "INSERT INTO meta (key, value) VALUES ('prices_as_of', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", [today()]);
    });
    saveDatabase(db, file);
    return { ok: true, pricesAsOf: today() };
  } finally {
    db.close();
  }
}

const ruDate = (iso) => iso.split("-").reverse().join(".");

/**
 * Загрузка прайса: все строки проверяются заранее, записывается всё или ничего.
 * rows — [{ type, id, price }], price = null — «цену уточняйте».
 * Пустой список тоже имеет смысл: цены сверены, ничего не изменилось — обновляем дату.
 */
export async function importPrices(file, rows, { asOf = today(), source = "прайс" } = {}) {
  const db = await openDatabase(file);
  try {
    const problems = [];
    const ready = [];
    const seen = new Set();
    for (const r of rows) {
      const table = PART_TABLE[r?.type];
      const id = String(r?.id ?? "");
      if (!table) {
        problems.push(`${id || "?"}: неизвестная категория`);
        continue;
      }
      if (seen.has(`${r.type}/${id}`)) {
        problems.push(`${id}: встречается дважды`);
        continue;
      }
      seen.add(`${r.type}/${id}`);
      const row = get(db, `SELECT * FROM ${table} WHERE id = ?`, [id]);
      if (!row) {
        problems.push(`${id}: нет в каталоге`);
        continue;
      }
      if (row.sold !== undefined && !Number(row.sold)) {
        problems.push(`${id}: не продаётся`);
        continue;
      }
      const price = r.price === null ? null : Number(r.price);
      if (price !== null && !(Number.isInteger(price) && price > 0 && price <= MAX_PRICE)) {
        problems.push(`${id}: цена должна быть целым числом рублей`);
        continue;
      }
      if ((row.price ?? null) !== price) ready.push({ table, type: r.type, id, price });
    }
    if (problems.length) return { error: "invalid", problems };

    const now = new Date().toISOString();
    const label = `прайс ${source}, цены на ${ruDate(asOf)}`;
    transaction(db, () => {
      for (const r of ready) {
        run(db, `UPDATE ${r.table} SET price = ? WHERE id = ?`, [r.price, r.id]);
        run(db, "INSERT INTO price_history (part_type, part_id, price, changed_at, source) VALUES (?, ?, ?, ?, ?)", [r.type, r.id, r.price, now, label]);
      }
      for (const [key, value] of [["prices_as_of", asOf], ["prices_source", source]]) {
        run(db, "INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", [key, value]);
      }
    });
    saveDatabase(db, file);
    return { ok: true, changed: ready.length, pricesAsOf: asOf, pricesSource: source };
  } finally {
    db.close();
  }
}

export async function setMeta(file, entries) {
  const db = await openDatabase(file);
  try {
    transaction(db, () => {
      for (const [key, value] of Object.entries(entries)) {
        run(db, "INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", [key, String(value)]);
      }
    });
    saveDatabase(db, file);
  } finally {
    db.close();
  }
}

export async function priceHistory(file, type, id) {
  const db = await openDatabase(file);
  try {
    return all(db, "SELECT price, changed_at AS at, source FROM price_history WHERE part_type = ? AND part_id = ? ORDER BY changed_at, id", [type, id]);
  } finally {
    db.close();
  }
}
