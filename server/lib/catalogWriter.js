// Изменения каталога из кабинета: цены и курс доллара.
// Каждое изменение цены пишется в price_history — получается история цен для отчётов.
import { openDatabase, saveDatabase, all, get, run, transaction } from "./sqlite.js";
import { PART_TABLE } from "../../public/js/engine/constants.js";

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
