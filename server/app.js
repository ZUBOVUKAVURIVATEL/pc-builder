// Сборка приложения: статика + API. Вынесено из index.js, чтобы тесты могли поднять сервер на свободном порту.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { createRouter, sendJson, HttpError } from "./lib/http.js";
import { createStatic } from "./lib/static.js";
import { openShop } from "./lib/shop.js";
import { catalogCache } from "./lib/catalog.js";
import { registerApi } from "./routes/api.js";
import { PROJECT_ROOT } from "./lib/sqlite.js";

export async function createApp({
  publicDir = path.join(PROJECT_ROOT, "public"),
  catalogFile = path.join(PROJECT_ROOT, "public/data/pcparts.db"),
  shopFile = process.env.PCB_SHOP_DB || path.join(PROJECT_ROOT, "server/data/shop.db"),
  log = console,
} = {}) {
  const version = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, "package.json"), "utf8")).version;
  const shop = await openShop(shopFile, { log });
  const getCatalog = catalogCache(catalogFile);
  await getCatalog(); // сразу проверяем, что база читается

  const router = createRouter();
  registerApi(router, { shop, getCatalog, catalogFile, version });
  const serveStatic = createStatic(publicDir);

  async function handle(req, res) {
    const url = new URL(req.url, "http://localhost");
    const { pathname } = url;
    // Общие заголовки безопасности: страницу нельзя встроить в чужой сайт (защита кабинета
    // от кликджекинга), браузер не угадывает тип файла, адрес не утекает на сторонние сайты.
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Content-Security-Policy", "frame-ancestors 'none'");
    res.setHeader("Referrer-Policy", "same-origin");
    try {
      if (pathname.startsWith("/api/")) {
        const found = router.match(req.method, pathname);
        if (!found) throw new HttpError(404, "Нет такого адреса API.");
        if (found.methodNotAllowed) throw new HttpError(405, "Метод не поддерживается.");
        await found.handler(req, res, found.params, url);
        return;
      }
      if (req.method !== "GET" && req.method !== "HEAD") throw new HttpError(405, "Метод не поддерживается.");
      if (!serveStatic(req, res, pathname)) {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Страница не найдена");
      }
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 500;
      if (status === 500) log.error?.("[server]", err);
      if (!res.headersSent) sendJson(res, status, { error: status === 500 ? "Внутренняя ошибка сервера." : err.message });
      else res.end();
    }
  }

  const server = http.createServer((req, res) => {
    handle(req, res);
  });
  return { server, shop, getCatalog, version };
}
