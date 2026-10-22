// Рабочая база сайта: заявки, учётные записи кабинета, сессии, настройки.
// Лежит отдельно от каталога и НЕ раздаётся браузеру: каталог публичный
// (его скачивает каждый посетитель), а здесь контакты клиентов и хэши паролей.
import crypto from "node:crypto";
import { openDatabase, saveDatabase, all, get, run, transaction } from "./sqlite.js";
import { hashPassword, verifyPassword, newToken, tokenHash } from "./auth.js";
import { REQUEST_FLOW, REQUEST_STATUSES } from "../../public/js/engine/constants.js";

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  login      TEXT NOT NULL UNIQUE,
  name       TEXT NOT NULL,
  role       TEXT NOT NULL CHECK (role IN ('manager', 'admin')),
  pass_hash  TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS requests (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  code          TEXT NOT NULL UNIQUE,
  kind          TEXT NOT NULL CHECK (kind IN ('build', 'upgrade')),
  status        TEXT NOT NULL DEFAULT 'new',
  customer_name TEXT NOT NULL,
  contact       TEXT NOT NULL,
  comment       TEXT,
  goal          TEXT,
  budget        INTEGER,
  payload       TEXT NOT NULL,
  summary       TEXT NOT NULL,
  total         INTEGER,
  assigned_to   INTEGER REFERENCES users(id),
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_requests_status ON requests(status);
CREATE INDEX IF NOT EXISTS idx_requests_created ON requests(created_at);
CREATE TABLE IF NOT EXISTS request_events (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  request_id  INTEGER NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
  at          TEXT NOT NULL,
  user_id     INTEGER REFERENCES users(id),
  from_status TEXT,
  to_status   TEXT,
  note        TEXT
);
CREATE INDEX IF NOT EXISTS idx_events_request ON request_events(request_id);
CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT
);
`;

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // без 0/O и 1/I, чтобы не путать

function newCode() {
  const bytes = crypto.randomBytes(5);
  let s = "";
  for (const b of bytes) s += CODE_ALPHABET[b % CODE_ALPHABET.length];
  return `PCB-${s}`;
}

const nowIso = () => new Date().toISOString();

export async function openShop(file, { seedUsers = true, log = console } = {}) {
  const db = await openDatabase(file, { create: true });
  db.exec("PRAGMA foreign_keys = ON");
  db.exec(SCHEMA);
  const persist = () => saveDatabase(db, file);

  if (seedUsers && !get(db, "SELECT id FROM users LIMIT 1")) {
    const adminPass = process.env.PCB_ADMIN_PASSWORD || "admin123";
    const managerPass = process.env.PCB_MANAGER_PASSWORD || "manager123";
    run(db, "INSERT INTO users (login, name, role, pass_hash, created_at) VALUES (?, ?, ?, ?, ?)", ["admin", "Администратор", "admin", hashPassword(adminPass), nowIso()]);
    run(db, "INSERT INTO users (login, name, role, pass_hash, created_at) VALUES (?, ?, ?, ?, ?)", ["manager", "Менеджер", "manager", hashPassword(managerPass), nowIso()]);
    persist();
    const fromEnv = Boolean(process.env.PCB_ADMIN_PASSWORD || process.env.PCB_MANAGER_PASSWORD);
    log.warn?.(fromEnv
      ? "Созданы учётные записи кабинета admin и manager с паролями из переменных окружения."
      : "Созданы демо-учётки кабинета admin / admin123 и manager / manager123. Смените пароли в кабинете: Настройки → Мой пароль.");
  }
  if (!get(db, "SELECT value FROM settings WHERE key = 'store_name'")) {
    run(db, "INSERT INTO settings (key, value) VALUES ('store_name', ?)", ["Подбор и сборка ПК"]);
    persist();
  }

  const DEMO = [["admin", "admin123"], ["manager", "manager123"]];
  let demoCache = null;

  const shop = {
    db,
    persist,

    /**
     * Какие демо-пароли ещё действуют. Экран входа показывает подсказку только в этом случае:
     * как только пароль сменили, подсказка пропадает сама.
     */
    demoAccounts() {
      if (demoCache && Date.now() - demoCache.at < 60_000) return demoCache.value;
      const value = DEMO.filter(([login, pass]) => {
        const u = this.findUser(login);
        return u && verifyPassword(pass, u.pass_hash);
      }).map(([login, password]) => ({ login, password }));
      demoCache = { at: Date.now(), value };
      return value;
    },

    // ---------- сотрудники и сессии
    findUser(login) {
      return get(db, "SELECT * FROM users WHERE login = ?", [String(login || "").trim().toLowerCase()]);
    },
    upsertUser({ login, name, role, password }) {
      const existing = this.findUser(login);
      const hash = hashPassword(password);
      if (existing) {
        run(db, "UPDATE users SET name = ?, role = ?, pass_hash = ? WHERE id = ?", [name || existing.name, role || existing.role, hash, existing.id]);
      } else {
        run(db, "INSERT INTO users (login, name, role, pass_hash, created_at) VALUES (?, ?, ?, ?, ?)", [login.toLowerCase(), name || login, role || "manager", hash, nowIso()]);
      }
      persist();
      demoCache = null;
      return this.findUser(login);
    },
    /** Смена своего пароля: остальные сессии этого сотрудника закрываются. */
    changePassword(userId, password, keepToken = null) {
      transaction(db, () => {
        run(db, "UPDATE users SET pass_hash = ? WHERE id = ?", [hashPassword(password), userId]);
        if (keepToken) run(db, "DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?", [userId, tokenHash(keepToken)]);
        else run(db, "DELETE FROM sessions WHERE user_id = ?", [userId]);
      });
      persist();
      demoCache = null;
    },
    checkPassword(login, password) {
      const user = this.findUser(login);
      if (!user) {
        // Тратим столько же времени, сколько на настоящую проверку, чтобы не выдавать, есть ли логин.
        verifyPassword(password, hashPassword("timing"));
        return null;
      }
      return verifyPassword(password, user.pass_hash) ? user : null;
    },
    createSession(userId, ttlHours = 8) {
      const token = newToken();
      const expires = new Date(Date.now() + ttlHours * 3600 * 1000).toISOString();
      run(db, "DELETE FROM sessions WHERE expires_at < ?", [nowIso()]);
      run(db, "INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)", [tokenHash(token), userId, nowIso(), expires]);
      persist();
      return { token, maxAge: ttlHours * 3600 };
    },
    sessionUser(token) {
      if (!token) return null;
      const row = get(db, `SELECT u.id, u.login, u.name, u.role, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`, [tokenHash(token)]);
      if (!row || row.expires_at < nowIso()) return null;
      return { id: row.id, login: row.login, name: row.name, role: row.role };
    },
    deleteSession(token) {
      if (!token) return;
      run(db, "DELETE FROM sessions WHERE token_hash = ?", [tokenHash(token)]);
      persist();
    },

    // ---------- заявки
    createRequest(r) {
      let code;
      do code = newCode(); while (get(db, "SELECT id FROM requests WHERE code = ?", [code]));
      const at = r.createdAt || nowIso();
      const id = transaction(db, () => {
        const { lastId } = run(db, `INSERT INTO requests (code, kind, status, customer_name, contact, comment, goal, budget, payload, summary, total, created_at, updated_at)
          VALUES (?, ?, 'new', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
          code, r.kind, r.customerName, r.contact, r.comment || null, r.goal || null, r.budget || null,
          JSON.stringify(r.payload), JSON.stringify(r.summary), r.total ?? null, at, at,
        ]);
        run(db, "INSERT INTO request_events (request_id, at, to_status, note) VALUES (?, ?, 'new', ?)", [lastId, at, "Заявка создана"]);
        return lastId;
      });
      persist();
      return { id, code };
    },

    listRequests({ status = "", q = "", limit = 100, offset = 0 } = {}) {
      const where = [];
      const params = [];
      if (status) {
        where.push("r.status = ?");
        params.push(status);
      }
      if (q) {
        where.push("(r.code LIKE ? OR r.customer_name LIKE ? OR r.contact LIKE ?)");
        params.push(`%${q}%`, `%${q}%`, `%${q}%`);
      }
      const sql = `SELECT r.id, r.code, r.kind, r.status, r.customer_name, r.contact, r.goal, r.budget, r.total, r.summary,
          r.created_at, r.updated_at, u.name AS assigned_name
        FROM requests r LEFT JOIN users u ON u.id = r.assigned_to
        ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
        ORDER BY r.created_at DESC LIMIT ? OFFSET ?`;
      const rows = all(db, sql, [...params, Math.min(Number(limit) || 100, 500), Number(offset) || 0]);
      const counts = Object.fromEntries(all(db, "SELECT status, COUNT(*) AS n FROM requests GROUP BY status").map((r) => [r.status, r.n]));
      return {
        items: rows.map((r) => {
          const summary = safeJson(r.summary, {});
          return {
            id: r.id,
            code: r.code,
            kind: r.kind,
            status: r.status,
            customerName: r.customer_name,
            contact: r.contact,
            goal: r.goal,
            budget: r.budget,
            total: r.total,
            headline: summary.headline || null,
            check: summary.check?.status || null,
            assignedName: r.assigned_name || null,
            createdAt: r.created_at,
            updatedAt: r.updated_at,
          };
        }),
        counts,
      };
    },

    getRequest(id) {
      const r = get(db, `SELECT r.*, u.name AS assigned_name FROM requests r LEFT JOIN users u ON u.id = r.assigned_to WHERE r.id = ?`, [Number(id)]);
      if (!r) return null;
      const events = all(db, `SELECT e.at, e.from_status, e.to_status, e.note, u.name AS user_name FROM request_events e
        LEFT JOIN users u ON u.id = e.user_id WHERE e.request_id = ? ORDER BY e.at, e.id`, [r.id]);
      return {
        id: r.id,
        code: r.code,
        kind: r.kind,
        status: r.status,
        customerName: r.customer_name,
        contact: r.contact,
        comment: r.comment,
        goal: r.goal,
        budget: r.budget,
        total: r.total,
        payload: safeJson(r.payload, {}),
        summary: safeJson(r.summary, {}),
        assignedName: r.assigned_name || null,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
        next: REQUEST_FLOW[r.status] || [],
        events: events.map((e) => ({ at: e.at, from: e.from_status, to: e.to_status, note: e.note, user: e.user_name })),
      };
    },

    trackRequest(code) {
      const r = get(db, "SELECT id, code, kind, status, created_at, updated_at FROM requests WHERE code = ?", [String(code || "").trim().toUpperCase()]);
      if (!r) return null;
      const events = all(db, "SELECT at, to_status FROM request_events WHERE request_id = ? AND to_status IS NOT NULL ORDER BY at, id", [r.id]);
      return {
        code: r.code,
        kind: r.kind,
        status: r.status,
        statusLabel: REQUEST_STATUSES[r.status]?.label || r.status,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
        history: events.map((e) => ({ status: e.to_status, label: REQUEST_STATUSES[e.to_status]?.label || e.to_status, at: e.at })),
      };
    },

    /** Смена статуса строго по диаграмме состояний REQUEST_FLOW. */
    updateRequest(id, { status, note, assignToMe }, user, at = nowIso()) {
      const r = get(db, "SELECT id, status, assigned_to FROM requests WHERE id = ?", [Number(id)]);
      if (!r) return { error: "not_found" };
      if (status && status !== r.status && !(REQUEST_FLOW[r.status] || []).includes(status)) {
        return { error: "bad_transition", from: r.status, to: status };
      }
      const cleanNote = note ? String(note).trim().slice(0, 1000) : null;
      transaction(db, () => {
        if (status && status !== r.status) {
          run(db, "UPDATE requests SET status = ?, updated_at = ? WHERE id = ?", [status, at, r.id]);
          run(db, "INSERT INTO request_events (request_id, at, user_id, from_status, to_status, note) VALUES (?, ?, ?, ?, ?, ?)", [r.id, at, user?.id ?? null, r.status, status, cleanNote]);
          if (!r.assigned_to && user) run(db, "UPDATE requests SET assigned_to = ? WHERE id = ?", [user.id, r.id]);
        } else if (cleanNote) {
          run(db, "INSERT INTO request_events (request_id, at, user_id, note) VALUES (?, ?, ?, ?)", [r.id, at, user?.id ?? null, cleanNote]);
          run(db, "UPDATE requests SET updated_at = ? WHERE id = ?", [at, r.id]);
        }
        if (assignToMe && user) run(db, "UPDATE requests SET assigned_to = ?, updated_at = ? WHERE id = ?", [user.id, at, r.id]);
      });
      persist();
      return { ok: true };
    },

    requestsSince(isoDate) {
      return all(db, "SELECT id, kind, status, goal, budget, total, payload, summary, created_at, updated_at FROM requests WHERE created_at >= ? ORDER BY created_at", [isoDate])
        .map((r) => ({ ...r, payload: safeJson(r.payload, {}), summary: safeJson(r.summary, {}) }));
    },

    readyTimes(isoDate) {
      return all(db, `SELECT r.id, r.created_at, MIN(e.at) AS ready_at FROM requests r
        JOIN request_events e ON e.request_id = r.id AND e.to_status = 'ready'
        WHERE r.created_at >= ? GROUP BY r.id`, [isoDate]);
    },

    // ---------- настройки
    settings() {
      return Object.fromEntries(all(db, "SELECT key, value FROM settings").map((r) => [r.key, r.value]));
    },
    setSetting(key, value) {
      run(db, "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", [key, String(value)]);
      persist();
    },
  };
  return shop;
}

function safeJson(s, fallback) {
  try {
    return JSON.parse(s);
  } catch {
    return fallback;
  }
}
