// Мелкие помощники HTTP без фреймворков: маршруты, JSON, cookie, ошибки.

export class HttpError extends Error {
  constructor(status, message, code = undefined) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function sendJson(res, status, data, headers = {}) {
  const body = Buffer.from(JSON.stringify(data));
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": body.length,
    "Cache-Control": "no-store",
    ...headers,
  });
  res.end(body);
}

const JSON_LIMIT = 64 * 1024;

/** Читает JSON-тело. Требует Content-Type: application/json — это же защищает от CSRF через обычные формы. */
export function readJson(req, limit = JSON_LIMIT) {
  return new Promise((resolve, reject) => {
    const type = String(req.headers["content-type"] || "");
    if (!type.toLowerCase().startsWith("application/json")) {
      reject(new HttpError(415, "Нужен JSON (Content-Type: application/json)."));
      req.resume();
      return;
    }
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new HttpError(413, "Слишком большой запрос."));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {});
      } catch {
        reject(new HttpError(400, "Не удалось разобрать JSON."));
      }
    });
    req.on("error", reject);
  });
}

export function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || "").split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    if (k) out[k] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export function cookie(name, value, { maxAge, httpOnly = true, sameSite = "Strict", path = "/", secure = process.env.PCB_PUBLIC === "1" } = {}) {
  const parts = [`${name}=${encodeURIComponent(value)}`, `Path=${path}`, `SameSite=${sameSite}`];
  if (httpOnly) parts.push("HttpOnly");
  if (secure) parts.push("Secure"); // публичный режим идёт через HTTPS (Tailscale Funnel)
  if (maxAge !== undefined) parts.push(`Max-Age=${maxAge}`);
  return parts.join("; ");
}

const LOOPBACK = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);

/**
 * Адрес посетителя для ограничений частоты. За Tailscale Funnel все запросы приходят с этого же компьютера,
 * и без заголовка X-Forwarded-For лимит «10 заявок с адреса» стал бы общим на весь интернет.
 * Заголовку верим, только если запрос пришёл с локального адреса: подделать его снаружи так нельзя.
 */
export function clientIp(req) {
  const remote = req.socket?.remoteAddress || "unknown";
  const fwd = req.headers?.["x-forwarded-for"];
  if (fwd && LOOPBACK.has(remote)) return String(fwd).split(",")[0].trim() || remote;
  return remote;
}

/** Маршрутизатор: router.get('/api/requests/:id', handler). */
export function createRouter() {
  const routes = [];
  const add = (method) => (pattern, handler) => {
    const keys = [];
    const re = new RegExp(`^${pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return "([^/]+)"; })}/?$`);
    routes.push({ method, re, keys, handler });
  };
  return {
    get: add("GET"),
    post: add("POST"),
    put: add("PUT"),
    patch: add("PATCH"),
    delete: add("DELETE"),
    match(method, pathname) {
      let allowed = false;
      for (const r of routes) {
        const m = pathname.match(r.re);
        if (!m) continue;
        allowed = true;
        if (r.method !== method && !(method === "HEAD" && r.method === "GET")) continue;
        const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
        return { handler: r.handler, params };
      }
      return allowed ? { methodNotAllowed: true } : null;
    },
  };
}

/** Простой ограничитель частоты по ключу (IP, логин). */
export function rateLimiter({ windowMs, max }) {
  const hits = new Map();
  return function check(key) {
    const now = Date.now();
    const list = (hits.get(key) || []).filter((t) => now - t < windowMs);
    if (list.length >= max) {
      hits.set(key, list);
      const retry = Math.ceil((windowMs - (now - list[0])) / 1000);
      throw new HttpError(429, `Слишком много попыток. Попробуйте через ${retry} с.`);
    }
    list.push(now);
    hits.set(key, list);
  };
}
