// Применяет миграции из db/migrations к базе каталога (по умолчанию public/data/pcparts.db).
// Уже применённые миграции записаны в таблицу schema_migrations, повторный запуск ничего не ломает.
//
//   npm run db:migrate                 — обновить рабочую базу
//   node tools/migrate.js путь/к/базе.db — обновить другую копию
import fs from "node:fs";
import path from "node:path";
import { openDatabase, saveDatabase, all, PROJECT_ROOT } from "../server/lib/sqlite.js";

const dbFile = path.resolve(process.argv[2] || path.join(PROJECT_ROOT, "public/data/pcparts.db"));
const dir = path.join(PROJECT_ROOT, "db/migrations");

const db = await openDatabase(dbFile);
db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
  version    TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL
)`);

const applied = new Set(all(db, "SELECT version FROM schema_migrations").map((r) => r.version));
const files = fs.readdirSync(dir).filter((f) => /^\d+_.+\.sql$/.test(f)).sort();

let count = 0;
for (const file of files) {
  const version = file.replace(/\.sql$/, "");
  if (applied.has(version)) continue;
  const sql = fs.readFileSync(path.join(dir, file), "utf8");
  try {
    db.exec("BEGIN");
    db.exec(sql);
    // Имя файла — через параметр, а не вставкой в текст запроса: кавычка в имени не сломает SQL.
    db.run("INSERT INTO schema_migrations (version, applied_at) VALUES (?, datetime('now'))", [version]);
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    console.error(`Миграция ${file} не применилась: ${err.message}`);
    process.exit(1);
  }
  console.log(`применена ${file}`);
  count += 1;
}

if (count) {
  saveDatabase(db, dbFile);
  console.log(`Готово: ${count} миграц.; база ${path.relative(process.cwd(), dbFile)}`);
} else {
  console.log("Новых миграций нет, база актуальна.");
}
