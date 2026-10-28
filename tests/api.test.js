// Тесты API: поднимаем настоящий сервер на свободном порту с временными копиями баз.
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { fileURLToPath } from "node:url";
import { createApp } from "../server/app.js";
import { createStatic } from "../server/lib/static.js";
import { clientIp, cookie } from "../server/lib/http.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pcb-api-"));
const catalogFile = path.join(tmp, "pcparts.db");
fs.copyFileSync(path.join(ROOT, "public/data/pcparts.db"), catalogFile);

let base;
let app;
let upgradeId;
const quiet = { warn() {}, error() {}, log() {} };

before(async () => {
  app = await createApp({ catalogFile, shopFile: path.join(tmp, "shop.db"), log: quiet });
  await new Promise((r) => app.server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${app.server.address().port}`;
});
after(() => {
  app.server.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

async function api(method, url, body, cookie) {
  const res = await fetch(base + url, {
    method,
    headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(cookie ? { Cookie: cookie } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = res.headers.get("content-type")?.includes("json") ? await res.json() : await res.text();
  return { status: res.status, data, headers: res.headers };
}

async function login(login, password) {
  const r = await api("POST", "/api/auth/login", { login, password });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return r.headers.get("set-cookie").split(";")[0];
}

const BUILD = {
  case: "case_atx_3", motherboard: "mb_b850_atx_1", cpu: "cpu_amd_7_7700", gpu: "gpu_kfa2_rtx5070_12_core_oc_2fan",
  psu: "psu_1stplayer_850w_gold_fullmod_white", ram: "ram_kingston_fury_beast_ddr5_32_2_6000_cl36", storage: "st_kingston_nv2_1000_m2", cooler: "cooler_deepcool_ak400_155",
};

describe("публичная часть", () => {
  let code;

  test("сервер жив и отдаёт главную", async () => {
    assert.equal((await api("GET", "/api/health")).status, 200);
    const page = await fetch(`${base}/`);
    assert.equal(page.status, 200);
    assert.match(await page.text(), /<!doctype html>/i);
  });

  test("страницу нельзя встроить в чужой сайт, тип файла браузер не угадывает", async () => {
    const page = await fetch(`${base}/`);
    assert.equal(page.headers.get("x-frame-options"), "DENY");
    assert.match(page.headers.get("content-security-policy"), /frame-ancestors 'none'/);
    assert.equal(page.headers.get("x-content-type-options"), "nosniff");
    const json = await api("GET", "/api/health");
    assert.equal(json.headers.get("x-frame-options"), "DENY");
  });

  test("заявка на сборку: сервер сам пересчитывает итог", async () => {
    const r = await api("POST", "/api/requests", { kind: "build", goal: "aaa1080", budget: 150000, customer: { name: "Тест", contact: "@test_user" }, build: BUILD });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    assert.match(r.data.code, /^PCB-[A-Z2-9]{5}$/);
    assert.ok(r.data.total > 100000);
    code = r.data.code;
  });

  test("заявка на апгрейд", async () => {
    const r = await api("POST", "/api/requests", {
      kind: "upgrade", goal: "aaa1080", budget: 45000, customer: { name: "Тест Два", contact: "+7 900 000-00-00" },
      current: { cpu: "cpu_5600", gpu: "gtx1660s", ramGb: 16, ramType: "DDR4", storage: "sata", psuW: 500, chipset: "B550", board: "mb_msi_mag_b550_tomahawk" },
      choice: { items: [{ type: "gpu", id: "gpu_asrock_rx9060xt_16_challenger_oc" }] },
    });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    upgradeId = r.data.id;
  });

  test("отслеживание по номеру без персональных данных", async () => {
    const r = await api("GET", `/api/track/${code}`);
    assert.equal(r.status, 200);
    assert.equal(r.data.status, "new");
    assert.equal(r.data.contact, undefined);
    assert.equal((await api("GET", "/api/track/PCB-ZZZZZ")).status, 404);
  });

  test("ошибки ввода объясняются по-человечески", async () => {
    const noName = await api("POST", "/api/requests", { kind: "build", customer: { name: "", contact: "@x_user" }, build: BUILD });
    assert.equal(noName.status, 400);
    assert.match(noName.data.error, /имя/i);
    const fake = await api("POST", "/api/requests", { kind: "build", customer: { name: "Тест", contact: "@x_user" }, build: { ...BUILD, gpu: "gpu_rtx_9090" } });
    assert.equal(fake.status, 400);
  });

  test("POST без JSON отклоняется (защита от отправки чужой формой)", async () => {
    const res = await fetch(`${base}/api/requests`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: "kind=build" });
    assert.equal(res.status, 415);
  });
});

describe("кабинет магазина", () => {
  let manager;
  let admin;

  test("в заявке на апгрейд видна модель платы клиента", async () => {
    const m = await login("manager", "manager123");
    const r = await api("GET", `/api/staff/requests/${upgradeId}`, null, m);
    assert.equal(r.status, 200);
    assert.equal(r.data.payload.current.board, "mb_msi_mag_b550_tomahawk");
    assert.equal(r.data.summary.current.board, "MSI MAG B550 TOMAHAWK");
  });

  test("без входа — 401, с неверным паролем — 401", async () => {
    assert.equal((await api("GET", "/api/staff/requests")).status, 401);
    assert.equal((await api("POST", "/api/auth/login", { login: "manager", password: "nope" })).status, 401);
  });

  test("менеджер видит заявки и ведёт их по статусам", async () => {
    manager = await login("manager", "manager123");
    const list = await api("GET", "/api/staff/requests", null, manager);
    assert.equal(list.status, 200);
    assert.ok(list.data.items.length >= 2);
    const id = list.data.items[0].id;

    const bad = await api("PATCH", `/api/staff/requests/${id}`, { status: "done" }, manager);
    assert.equal(bad.status, 409, "нельзя перепрыгнуть из «Новая» в «Выдано»");

    const ok = await api("PATCH", `/api/staff/requests/${id}`, { status: "in_work", note: "Позвонил клиенту" }, manager);
    assert.equal(ok.status, 200);
    assert.equal(ok.data.status, "in_work");
    assert.equal(ok.data.events.length, 2);
    assert.equal(ok.data.assignedName, "Менеджер");
  });

  test("отчёт считается", async () => {
    const r = await api("GET", "/api/staff/reports?days=7", null, manager);
    assert.equal(r.status, 200);
    assert.ok(r.data.total >= 2);
    assert.equal(r.data.perDay.length, 8);
  });

  test("менеджер не может менять цены, админ может — и это видно в каталоге", async () => {
    assert.equal((await api("PUT", "/api/staff/prices/gpu/gpu_palit_rtx5080_16_gamingpro", { price: 129999 }, manager)).status, 403);
    admin = await login("admin", "admin123");
    const put = await api("PUT", "/api/staff/prices/gpu/gpu_palit_rtx5080_16_gamingpro", { price: 129999 }, admin);
    assert.equal(put.status, 200, JSON.stringify(put.data));
    const prices = await api("GET", "/api/staff/prices", null, admin);
    assert.equal(prices.data.items.find((i) => i.id === "gpu_palit_rtx5080_16_gamingpro").price, 129999);
    const hist = await api("GET", "/api/staff/prices/gpu/gpu_palit_rtx5080_16_gamingpro/history", null, admin);
    assert.ok(hist.data.history.some((h) => h.price === 129999));
  });

  test("таблица цен: скачать может и менеджер, загрузить — только админ, и всё или ничего", async () => {
    assert.equal((await api("GET", "/api/staff/prices/export")).status, 401);
    const res = await fetch(`${base}/api/staff/prices/export`, { headers: { Cookie: manager } });
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-type"), /^text\/csv/);
    assert.match(res.headers.get("content-disposition"), /^attachment; filename="prices-\d{4}-\d{2}-\d{2}\.csv"$/);
    const bytes = Buffer.from(await res.arrayBuffer());
    assert.deepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf], "BOM, чтобы Excel узнал UTF-8");
    assert.match(bytes.toString("utf8"), /категория;id;название;цена\r\n/);

    const rows = [{ type: "cpu", id: "cpu_amd_7_7700", price: 23990 }, { type: "cooler", id: "cooler_deepcool_ak620_160", price: null }];
    assert.equal((await api("POST", "/api/staff/prices/import", { rows }, manager)).status, 403);

    const priceOf = async (id) => (await api("GET", "/api/staff/prices", null, admin)).data.items.find((i) => i.id === id).price;
    const before = await priceOf("cpu_amd_7_7700");
    const bad = await api("POST", "/api/staff/prices/import", { rows: [...rows, { type: "gpu", id: "gpu_4070", price: 50000 }] }, admin);
    assert.equal(bad.status, 400);
    assert.match(bad.data.error, /gpu_4070: не продаётся/);
    assert.equal(await priceOf("cpu_amd_7_7700"), before, "из-за одной плохой строки не меняется ничего");

    const ok = await api("POST", "/api/staff/prices/import", { rows, asOf: "2026-10-20", source: "DNS" }, admin);
    assert.equal(ok.status, 200, JSON.stringify(ok.data));
    assert.equal(ok.data.changed, 2);
    assert.equal(await priceOf("cpu_amd_7_7700"), 23990);
    assert.equal(await priceOf("cooler_deepcool_ak620_160"), null);
    const meta = (await api("GET", "/api/staff/prices", null, admin)).data.meta;
    assert.equal(meta.pricesAsOf, "2026-10-20");
    assert.equal(meta.pricesSource, "DNS");
    const hist = await api("GET", "/api/staff/prices/cpu/cpu_amd_7_7700/history", null, admin);
    assert.equal(hist.data.history.at(-1).source, "прайс DNS, цены на 20.10.2026");

    assert.equal((await api("POST", "/api/staff/prices/import", { rows: [], asOf: "2999-01-01" }, admin)).status, 400, "дата из будущего");
    assert.equal((await api("POST", "/api/staff/prices/import", { rows: [], asOf: "2026-02-31" }, admin)).status, 400, "несуществующая дата");
    const confirm = await api("POST", "/api/staff/prices/import", { rows: [], asOf: "2026-10-21", source: "DNS" }, admin);
    assert.equal(confirm.data.changed, 0, "цены сверены и не изменились — обновляется только дата");
    assert.equal((await api("GET", "/api/health")).data.pricesAsOf, "2026-10-21");
  });

  test("настройки: название магазина и курс доллара", async () => {
    assert.equal((await api("PUT", "/api/staff/settings", { storeName: "Байт", usdRate: 90.5 }, admin)).status, 200);
    assert.equal((await api("GET", "/api/store")).data.storeName, "Байт");
    assert.equal((await api("GET", "/api/staff/settings", null, admin)).data.usdRate, 90.5);
    assert.equal((await api("PUT", "/api/staff/settings", { usdRate: 90 }, manager)).status, 403);
  });

  test("выход закрывает сессию", async () => {
    await api("POST", "/api/auth/logout", null, manager);
    const me = await api("GET", "/api/auth/me", null, manager);
    assert.equal(me.status, 200);
    assert.equal(me.data.user, null);
    assert.equal((await api("GET", "/api/staff/requests", null, manager)).status, 401);
  });
});

describe("раздача файлов", () => {
  test("нельзя выйти за пределы public, даже в папку с похожим именем", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pcb-static-"));
    fs.mkdirSync(path.join(dir, "public"));
    fs.mkdirSync(path.join(dir, "public_backup"));
    fs.writeFileSync(path.join(dir, "public/index.html"), "<!doctype html>ok");
    fs.writeFileSync(path.join(dir, "public_backup/secret.txt"), "secret");
    fs.writeFileSync(path.join(dir, "public/package.json"), "{}");
    const serve = createStatic(path.join(dir, "public"));
    const srv = http.createServer((req, res) => {
      if (!serve(req, res, new URL(req.url, "http://x").pathname)) { res.writeHead(404); res.end(); }
    });
    await new Promise((r) => srv.listen(0, "127.0.0.1", r));
    const url = `http://127.0.0.1:${srv.address().port}`;
    const get = (p) => new Promise((resolve) => http.get(url + p, (res) => { let b = ""; res.on("data", (c) => (b += c)); res.on("end", () => resolve({ status: res.statusCode, body: b })); }));
    try {
      assert.equal((await get("/")).status, 200);
      const leak = await get("/..%2Fpublic_backup%2Fsecret.txt");
      assert.notEqual(leak.body, "secret");
      assert.ok([403, 404].includes(leak.status));
      assert.equal((await get("/package.json")).status, 403);
    } finally {
      srv.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("раздача видео", () => {
  test("ролик отдаётся кусками: без ответа 206 Safari на айпаде его не играет", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pcb-range-"));
    fs.writeFileSync(path.join(dir, "clip.mp4"), Buffer.alloc(1000, 7));
    const serve = createStatic(dir);
    const srv = http.createServer((req, res) => {
      if (!serve(req, res, new URL(req.url, "http://x").pathname)) { res.writeHead(404); res.end(); }
    });
    await new Promise((r) => srv.listen(0, "127.0.0.1", r));
    const url = `http://127.0.0.1:${srv.address().port}/clip.mp4`;
    const get = (range) => new Promise((resolve) => http.get(url, { headers: range ? { Range: range } : {} }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, length: Buffer.concat(chunks).length }));
    }));
    try {
      const whole = await get();
      assert.equal(whole.status, 200);
      assert.equal(whole.headers["accept-ranges"], "bytes");
      const part = await get("bytes=0-99");
      assert.equal(part.status, 206);
      assert.equal(part.headers["content-range"], "bytes 0-99/1000");
      assert.equal(part.length, 100);
      const tail = await get("bytes=-10");
      assert.equal(tail.headers["content-range"], "bytes 990-999/1000");
      assert.equal((await get("bytes=5000-")).status, 416);
    } finally {
      srv.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("пароли и демо-доступ", () => {
  test("пока пароли по умолчанию, экран входа получает подсказку", async () => {
    const s = await api("GET", "/api/store");
    assert.deepEqual(s.data.demoAccounts.map((d) => d.login).sort(), ["admin", "manager"]);
  });

  test("смена пароля: проверки, новый пароль работает, другие сеансы закрываются, подсказка пропадает", async () => {
    const phone = await login("manager", "manager123");
    const laptop = await login("manager", "manager123");
    assert.equal((await api("PUT", "/api/staff/password", { current: "wrong-pass", next: "new-password-1" }, laptop)).status, 400);
    assert.equal((await api("PUT", "/api/staff/password", { current: "manager123", next: "short" }, laptop)).status, 400);
    assert.equal((await api("PUT", "/api/staff/password", { current: "manager123", next: "new-password-1" }, laptop)).status, 200);
    assert.equal((await api("GET", "/api/staff/requests", null, laptop)).status, 200, "этот сеанс остаётся");
    assert.equal((await api("GET", "/api/staff/requests", null, phone)).status, 401, "другой сеанс закрыт");
    assert.equal((await api("POST", "/api/auth/login", { login: "manager", password: "manager123" })).status, 401);
    await login("manager", "new-password-1");
    const s = await api("GET", "/api/store");
    assert.deepEqual(s.data.demoAccounts.map((d) => d.login), ["admin"]);
  });

  test("в публичную историю цен не попадает логин сотрудника", async () => {
    const admin = await login("admin", "admin123");
    assert.equal((await api("PUT", "/api/staff/prices/gpu/gpu_palit_rtx5080_16_gamingpro", { price: 131999 }, admin)).status, 200);
    const hist = await api("GET", "/api/staff/prices/gpu/gpu_palit_rtx5080_16_gamingpro/history", null, admin);
    const last = hist.data.history.at(-1);
    assert.equal(last.price, 131999);
    assert.doesNotMatch(last.source, /admin/);
  });
});

describe("публичный режим (Funnel)", () => {
  test("адрес из X-Forwarded-For — только если запрос пришёл с этого компьютера", () => {
    const req = (remote, fwd) => ({ socket: { remoteAddress: remote }, headers: fwd ? { "x-forwarded-for": fwd } : {} });
    assert.equal(clientIp(req("127.0.0.1", "203.0.113.5, 10.0.0.1")), "203.0.113.5");
    assert.equal(clientIp(req("::1", "198.51.100.7")), "198.51.100.7");
    assert.equal(clientIp(req("192.168.1.20", "1.2.3.4")), "192.168.1.20", "снаружи заголовок не подделать");
    assert.equal(clientIp(req("127.0.0.1")), "127.0.0.1");
  });

  test("cookie с Secure — когда сайт идёт через HTTPS", () => {
    assert.match(cookie("s", "x", { secure: true }), /; Secure/);
    assert.doesNotMatch(cookie("s", "x", { secure: false }), /Secure/);
  });
});

