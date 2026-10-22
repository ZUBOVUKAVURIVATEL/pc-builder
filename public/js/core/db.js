// Каталог в браузере: скачиваем pcparts.db и читаем его через sql.js (SQLite, собранный в WebAssembly).
import { buildCatalog, CATALOG_TABLES } from "../engine/catalog.js";

const SQLJS_URL = "/js/vendor/sql-wasm.js";

function loadScript(src) {
  return new Promise((resolve, reject) => {
    if (window.initSqlJs) return resolve();
    const s = document.createElement("script");
    s.src = src;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error(`Не загрузился ${src}`));
    document.head.append(s);
  });
}

function rows(db, sql) {
  const res = db.exec(sql);
  if (!res[0]) return [];
  const { columns, values } = res[0];
  return values.map((v) => Object.fromEntries(v.map((x, i) => [columns[i], x])));
}

export async function loadCatalog() {
  await loadScript(SQLJS_URL);
  const [SQL, buf] = await Promise.all([
    window.initSqlJs({ locateFile: (f) => `/js/vendor/${f}` }),
    fetch("/data/pcparts.db", { cache: "no-cache" }).then((r) => {
      if (!r.ok) throw new Error(`База каталога не загрузилась (${r.status})`);
      return r.arrayBuffer();
    }),
  ]);
  const db = new SQL.Database(new Uint8Array(buf));
  try {
    const existing = new Set(rows(db, "SELECT name FROM sqlite_master WHERE type = 'table'").map((r) => r.name));
    const tables = {};
    for (const t of CATALOG_TABLES) if (existing.has(t)) tables[t] = rows(db, `SELECT * FROM "${t}"`);
    return buildCatalog(tables);
  } finally {
    db.close();
  }
}
