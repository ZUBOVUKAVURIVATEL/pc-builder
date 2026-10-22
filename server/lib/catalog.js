// Каталог на сервере: тот же файл базы и тот же код нормализации, что в браузере.
import fs from "node:fs";
import { openDatabase, all } from "./sqlite.js";
import { buildCatalog, CATALOG_TABLES } from "../../public/js/engine/catalog.js";

export async function readCatalogTables(file) {
  const db = await openDatabase(file);
  try {
    const existing = new Set(all(db, "SELECT name FROM sqlite_master WHERE type = 'table'").map((r) => r.name));
    const tables = {};
    for (const t of CATALOG_TABLES) if (existing.has(t)) tables[t] = all(db, `SELECT * FROM "${t}"`);
    return tables;
  } finally {
    db.close();
  }
}

export async function loadCatalog(file) {
  return buildCatalog(await readCatalogTables(file));
}

/**
 * Держит каталог в памяти и перечитывает его, когда файл базы изменился
 * (например, админ поправил цену в кабинете или кто-то открыл базу в DB Browser).
 */
export function catalogCache(file) {
  let cached = null;
  let mtime = 0;
  return async function getCatalog() {
    const stat = fs.statSync(file);
    if (!cached || stat.mtimeMs !== mtime) {
      cached = await loadCatalog(file);
      mtime = stat.mtimeMs;
    }
    return cached;
  };
}
