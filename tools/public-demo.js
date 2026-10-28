// Публичное демо для чужих людей: только папка public, без API, кабинета и рабочей базы.
// Апгрейд и конструктор работают целиком в браузере; заявки в этом режиме выключены — ломать и хранить нечего.
//
//   npm run demo:public            — http://127.0.0.1:3000
//   затем в другом окне:  tailscale funnel 3000   (публичная ссылка *.ts.net, Ctrl+C — закрыть)
import http from "node:http";
import path from "node:path";
import { createStatic } from "../server/lib/static.js";
import { PROJECT_ROOT } from "../server/lib/sqlite.js";

const PORT = Number(process.env.PORT) || 3000;
const serveStatic = createStatic(path.join(PROJECT_ROOT, "public"));

const server = http.createServer((req, res) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Content-Security-Policy", "frame-ancestors 'none'");
  res.setHeader("Referrer-Policy", "same-origin");
  const { pathname } = new URL(req.url, "http://localhost");
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { "Content-Type": "text/plain; charset=utf-8" });
    return res.end("405");
  }
  if (pathname.startsWith("/api/")) {
    res.writeHead(404, { "Content-Type": "application/json; charset=utf-8" });
    return res.end(JSON.stringify({ error: "Это демо без сервера." }));
  }
  if (!serveStatic(req, res, decodeURIComponent(pathname))) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("404");
  }
});

// Только этот компьютер: наружу сайт выпускает Funnel, а не открытый порт.
server.listen(PORT, "127.0.0.1", () => {
  console.log(`PC Builder — публичное демо без кабинета и заявок: http://127.0.0.1:${PORT}`);
  console.log(`Ссылка для людей:  tailscale funnel ${PORT}   (в другом окне; Ctrl+C — закрыть)`);
});
