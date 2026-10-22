// Раздача статики из public/ с кэшем и сжатием.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import crypto from "node:crypto";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".wasm": "application/wasm",
  ".db": "application/octet-stream",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml; charset=utf-8",
  ".ico": "image/x-icon",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};

const COMPRESSIBLE = new Set([".html", ".css", ".js", ".mjs", ".json", ".svg", ".db", ".wasm", ".txt"]);

/**
 * Безопасно превращает путь из URL в путь внутри root.
 * Важно сравнивать с root + разделитель: иначе «/..%2Fpublic_backup/…» проходил бы
 * проверку startsWith(root), как было в прошлой версии сервера.
 */
export function resolveSafe(root, urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  if (decoded.includes("\0")) return null;
  const full = path.resolve(root, `.${path.posix.normalize(`/${decoded}`)}`);
  if (full !== root && !full.startsWith(root + path.sep)) return null;
  // Служебные файлы не раздаём.
  const rel = path.relative(root, full);
  if (rel.split(path.sep).some((seg) => seg.startsWith("."))) return null;
  if (path.basename(full) === "package.json") return null;
  return full;
}

function cacheControl(rel) {
  if (/^(assets|fonts)\//.test(rel) || rel.endsWith(".wasm")) return "public, max-age=604800";
  // HTML, скрипты, стили и база — всегда спрашиваем, не изменились ли (ответ 304, если нет).
  return "no-cache";
}

export function createStatic(root) {
  root = path.resolve(root);
  const gzCache = new Map(); // путь → { mtime, buf }

  return function serveStatic(req, res, pathname) {
    const urlPath = pathname === "/" ? "/index.html" : pathname;
    const file = resolveSafe(root, urlPath);
    if (!file) {
      res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("403");
      return true;
    }
    let st;
    try {
      st = fs.statSync(file);
    } catch {
      return false;
    }
    if (!st.isFile()) return false;

    const ext = path.extname(file).toLowerCase();
    const rel = path.relative(root, file).split(path.sep).join("/");
    const etag = `"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"`;
    const headers = {
      "Content-Type": MIME[ext] || "application/octet-stream",
      "Cache-Control": cacheControl(rel),
      ETag: etag,
      "Last-Modified": st.mtime.toUTCString(),
      "X-Content-Type-Options": "nosniff",
      "Accept-Ranges": COMPRESSIBLE.has(ext) ? "none" : "bytes",
    };

    if (req.headers["if-none-match"] === etag) {
      res.writeHead(304, headers);
      res.end();
      return true;
    }

    const acceptsGzip = /\bgzip\b/.test(String(req.headers["accept-encoding"] || ""));
    if (acceptsGzip && COMPRESSIBLE.has(ext) && st.size > 1024) {
      let entry = gzCache.get(file);
      if (!entry || entry.mtime !== st.mtimeMs) {
        entry = { mtime: st.mtimeMs, buf: zlib.gzipSync(fs.readFileSync(file), { level: 6 }) };
        gzCache.set(file, entry);
      }
      res.writeHead(200, { ...headers, "Content-Encoding": "gzip", "Content-Length": entry.buf.length, Vary: "Accept-Encoding" });
      res.end(req.method === "HEAD" ? undefined : entry.buf);
      return true;
    }

    // Видео Safari (iPad, iPhone) запрашивает кусками: без ответа 206 ролик не играет.
    const range = !COMPRESSIBLE.has(ext) && parseRange(req.headers.range, st.size);
    if (range === "bad") {
      res.writeHead(416, { ...headers, "Content-Range": `bytes */${st.size}` });
      res.end();
      return true;
    }
    if (range) {
      const { start, end } = range;
      res.writeHead(206, { ...headers, "Content-Range": `bytes ${start}-${end}/${st.size}`, "Content-Length": end - start + 1 });
      if (req.method === "HEAD") {
        res.end();
        return true;
      }
      fs.createReadStream(file, { start, end }).on("error", () => res.destroy()).pipe(res);
      return true;
    }

    res.writeHead(200, { ...headers, "Content-Length": st.size });
    if (req.method === "HEAD") {
      res.end();
      return true;
    }
    fs.createReadStream(file).on("error", () => res.destroy()).pipe(res);
    return true;
  };
}

/** «bytes=0-1023», «bytes=500-», «bytes=-500» → { start, end }; несколько диапазонов не поддерживаем. */
export function parseRange(header, size) {
  if (!header) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(header).trim());
  if (!m || (m[1] === "" && m[2] === "")) return null;
  let start;
  let end;
  if (m[1] === "") {
    const suffix = Number(m[2]);
    if (suffix === 0) return "bad";
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === "" ? size - 1 : Math.min(Number(m[2]), size - 1);
  }
  if (start > end || start >= size) return "bad";
  return { start, end };
}

export function etagOf(buf) {
  return `"${crypto.createHash("sha1").update(buf).digest("hex").slice(0, 16)}"`;
}
