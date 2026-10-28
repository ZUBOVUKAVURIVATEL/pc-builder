// Точка входа: npm start
//   PORT=3000 — порт (по умолчанию 3000)
//   HOST=0.0.0.0 — слушать всю локальную сеть, чтобы открыть сайт с айпада или телефона
import os from "node:os";
import { createApp } from "./app.js";

const PORT = Number(process.env.PORT) || 3000;
// Публичный режим (npm run start:public): наружу сайт выпускает Funnel, поэтому слушаем только этот компьютер.
const PUBLIC = process.env.PCB_PUBLIC === "1";
const HOST = PUBLIC ? "127.0.0.1" : process.env.HOST || "0.0.0.0";

const { server, shop, version } = await createApp();

if (PUBLIC && shop.demoAccounts().length) {
  const logins = shop.demoAccounts().map((a) => a.login).join(", ");
  console.log(`Публичный режим не запущен: у учёток ${logins} ещё пароли по умолчанию.`);
  console.log("Смени их (сервер должен быть остановлен):");
  for (const a of shop.demoAccounts()) console.log(`  npm run user:add -- ${a.login} ${a.login === "admin" ? "admin" : "manager"}`);
  process.exit(1);
}

// Понятное сообщение вместо длинной ошибки Node, если порт уже занят.
server.on("error", (err) => {
  if (err.code === "EADDRINUSE") {
    console.log(`Порт ${PORT} уже занят. Скорее всего, PC Builder уже запущен в другом окне: открой http://localhost:${PORT}.`);
    console.log("Если нужен другой порт, в PowerShell:  $env:PORT=3001; npm start   (в cmd: set PORT=3001 && npm start)");
    process.exit(1);
  }
  throw err;
});

server.listen(PORT, HOST, () => {
  const lan = Object.values(os.networkInterfaces())
    .flat()
    .filter((n) => n && n.family === "IPv4" && !n.internal)
    .map((n) => `http://${n.address}:${PORT}`);
  console.log(`PC Builder ${version}${PUBLIC ? " — публичный режим" : ""}`);
  if (PUBLIC) console.log(`  ссылка для людей:   tailscale funnel ${PORT}   (в другом окне; Ctrl+C — закрыть)`);
  console.log(`  на этом компьютере: http://localhost:${PORT}`);
  if (HOST === "0.0.0.0") for (const url of lan) console.log(`  в локальной сети:   ${url}`);
  console.log(`  кабинет:            http://localhost:${PORT}/#/staff`);
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 1000).unref();
  });
}
