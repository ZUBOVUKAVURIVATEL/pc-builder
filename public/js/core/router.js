// Маршруты на hash (#/upgrade): работает с любым статическим сервером и на айпаде.
const routes = [];
let current = null;
let previous = null;
let onChange = () => {};

export function route(pattern, render) {
  const keys = [];
  const re = new RegExp(`^${pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return "([^/]+)"; })}$`);
  routes.push({ re, keys, render, pattern });
}

export function parseHash() {
  const raw = location.hash.replace(/^#/, "") || "/";
  const [path, query = ""] = raw.split("?");
  return { path: path || "/", query: new URLSearchParams(query) };
}

export function navigate(to) {
  if (location.hash === `#${to}`) resolve();
  else location.hash = to;
}

export function resolve() {
  const { path, query } = parseHash();
  for (const r of routes) {
    const m = path.match(r.re);
    if (!m) continue;
    const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
    previous = current;
    current = { pattern: r.pattern, path, params, query };
    onChange(current, r.render);
    return;
  }
  location.hash = "/";
}

export function startRouter(handler) {
  onChange = handler;
  window.addEventListener("hashchange", resolve);
  resolve();
}

export const currentRoute = () => current;
/** Откуда пришли: null — страницу только что открыли или обновили. */
export const previousRoute = () => previous;
