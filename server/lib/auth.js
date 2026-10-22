// Пароли и сессии сотрудников магазина.
// Пароль: scrypt с солью, сравнение за постоянное время.
// Сессия: случайный токен в HttpOnly-cookie, в базе хранится только его SHA-256.
import crypto from "node:crypto";

const SCRYPT_N = 16384;
const KEYLEN = 64;

export function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(String(password), salt, KEYLEN, { N: SCRYPT_N });
  return `scrypt$${SCRYPT_N}$${salt.toString("base64")}$${hash.toString("base64")}`;
}

export function verifyPassword(password, stored) {
  const [algo, n, saltB64, hashB64] = String(stored || "").split("$");
  if (algo !== "scrypt" || !saltB64 || !hashB64) return false;
  const expected = Buffer.from(hashB64, "base64");
  const actual = crypto.scryptSync(String(password), Buffer.from(saltB64, "base64"), expected.length, { N: Number(n) || SCRYPT_N });
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

export function newToken() {
  return crypto.randomBytes(32).toString("base64url");
}

export function tokenHash(token) {
  return crypto.createHash("sha256").update(String(token)).digest("hex");
}

export const ROLES = {
  manager: { label: "Менеджер", can: ["requests", "reports", "prices:read"] },
  admin: { label: "Администратор", can: ["requests", "reports", "prices:read", "prices:write", "settings"] },
};

export function can(user, permission) {
  return Boolean(user && ROLES[user.role]?.can.includes(permission));
}
