// SQLite на сервере через тот же sql.js (WASM), что и в браузере.
// Плюсы: ноль нативных зависимостей (не нужен компилятор, как для better-sqlite3),
// одна и та же СУБД и один формат файла на клиенте и на сервере.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const VENDOR_DIR = path.join(ROOT, "public/js/vendor");

let sqlPromise = null;

export function loadSqlJs() {
  if (!sqlPromise) {
    const initSqlJs = require(path.join(VENDOR_DIR, "sql-wasm.js"));
    sqlPromise = initSqlJs({ locateFile: (file) => path.join(VENDOR_DIR, file) });
  }
  return sqlPromise;
}

/** Открывает файл БД (или создаёт пустую БД, если файла нет). */
export async function openDatabase(file, { create = false } = {}) {
  const SQL = await loadSqlJs();
  if (fs.existsSync(file)) return new SQL.Database(fs.readFileSync(file));
  if (!create) throw new Error(`Нет файла базы: ${file}`);
  return new SQL.Database();
}

/** Атомарная запись: сначала во временный файл, потом rename. Читатель никогда не увидит полфайла. */
export function saveDatabase(db, file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, Buffer.from(db.export()));
  fs.renameSync(tmp, file);
}

/** SELECT → массив объектов. */
export function all(db, sql, params = []) {
  const stmt = db.prepare(sql);
  try {
    stmt.bind(params);
    const rows = [];
    while (stmt.step()) rows.push(stmt.getAsObject());
    return rows;
  } finally {
    stmt.free();
  }
}

export function get(db, sql, params = []) {
  return all(db, sql, params)[0] ?? null;
}

/** INSERT/UPDATE/DELETE. Возвращает число изменённых строк и id последней вставки. */
export function run(db, sql, params = []) {
  const stmt = db.prepare(sql);
  try {
    stmt.run(params);
  } finally {
    stmt.free();
  }
  const changes = db.getRowsModified();
  const lastId = get(db, "SELECT last_insert_rowid() AS id")?.id ?? null;
  return { changes, lastId };
}

/** Выполняет fn внутри транзакции; при ошибке откатывает. */
export function transaction(db, fn) {
  db.exec("BEGIN");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

export const PROJECT_ROOT = ROOT;
