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

// Пароль при вводе не показываем: терминал переводим в «сырой» режим и читаем символы сами,
// ничего не печатая. Иначе пароль остаётся на экране и в логе консоли.
let pipedLines = null;
async function askHidden(question) {
  if (!input.isTTY) {
    // Ввод из файла или трубы: экрана нет, показывать нечего. Строки читаем одним потоком на оба вопроса.
    pipedLines ??= readline.createInterface({ input, terminal: false })[Symbol.asyncIterator]();
    const { value } = await pipedLines.next();
    return value ?? "";
  }
  output.write(question);
  input.setRawMode(true);
  input.resume();
  input.setEncoding("utf8");
  return new Promise((resolve) => {
    let value = "";
    const onData = (chunk) => {
      for (const ch of chunk) {
        if (ch === "\r" || ch === "\n") {
          input.setRawMode(false);
          input.pause();
          input.off("data", onData);
          output.write("\n");
          resolve(value);
          return;
        }
        if (ch === "\u0003") { // Ctrl+C
          input.setRawMode(false);
          output.write("\n");
          process.exit(130);
        }
        if (ch === "\u007f" || ch === "\b") value = value.slice(0, -1); // Backspace
        else if (ch >= " ") value += ch;
      }
    };
    input.on("data", onData);
  });
}

let password = process.env.PCB_PASSWORD;
if (!password) {
  password = await askHidden("Пароль (от 8 символов, при вводе не виден): ");
  const again = await askHidden("Ещё раз: ");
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
