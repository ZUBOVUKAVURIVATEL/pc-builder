// Точка входа: npm start
//   PORT=3000 — порт (по умолчанию 3000)
//   HOST=0.0.0.0 — слушать всю локальную сеть, чтобы открыть сайт с айпада или телефона
import os from "node:os";
import { createApp } from "./app.js";

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || "0.0.0.0";

const { server, version } = await createApp();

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
  console.log(`PC Builder ${version}`);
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
