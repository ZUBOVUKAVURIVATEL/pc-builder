// Создать учётную запись кабинета или сменить ей пароль.
//   npm run user:add -- <логин> <manager|admin> ["Имя Фамилия"]
// Пароль спросит в консоли (или передайте через переменную PCB_PASSWORD).
import path from "node:path";
import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { openShop } from "../server/lib/shop.js";
import { PROJECT_ROOT } from "../server/lib/sqlite.js";

// Сервер держит базу магазина в памяти и при следующем сохранении перезапишет файл.
// Поэтому менять базу из консоли можно только при остановленном сервере.
async function ensureServerStopped() {
  const port = Number(process.env.PORT) || 3000;
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(500) });
    if (res.ok) {
      console.log(`Похоже, сервер запущен (порт ${port}). Остановите его (Ctrl+C) и повторите команду.`);
      process.exit(1);
    }
  } catch {
    /* сервер не отвечает — можно работать с базой */
  }
}
await ensureServerStopped();

const [login, role = "manager", name] = process.argv.slice(2);
if (!login || !["manager", "admin"].includes(role)) {
  console.log('Использование: npm run user:add -- <логин> <manager|admin> ["Имя"]');
  process.exit(1);
}

let password = process.env.PCB_PASSWORD;
if (!password) {
  const rl = readline.createInterface({ input, output });
  password = await rl.question("Пароль (от 8 символов): ");
  const again = await rl.question("Ещё раз: ");
  rl.close();
  if (password !== again) {
    console.log("Пароли не совпали.");
    process.exit(1);
  }
}
if (String(password).length < 8) {
  console.log("Пароль короче 8 символов.");
  process.exit(1);
}

const shop = await openShop(process.env.PCB_SHOP_DB || path.join(PROJECT_ROOT, "server/data/shop.db"), { seedUsers: false });
const user = shop.upsertUser({ login, role, name: name || login, password });
console.log(`Готово: ${user.login} (${user.role})`);
