// REST API: публичная часть (заявки, отслеживание) и кабинет (заявки, отчёты, цены, настройки).
import { HttpError, sendJson, readJson, parseCookies, cookie, clientIp, rateLimiter } from "../lib/http.js";
import { can, ROLES } from "../lib/auth.js";
import { buildReport } from "../lib/reports.js";
import { updatePrice, importPrices, setMeta, priceHistory } from "../lib/catalogWriter.js";
import { summarizeBuild, summarizeUpgrade } from "../../public/js/engine/summary.js";
import { PART_TYPES, REQUEST_STATUSES } from "../../public/js/engine/constants.js";
import { GOALS } from "../../public/js/engine/goals.js";
import { markup } from "../../public/js/engine/pricing.js";
import { priceCsv, MAX_IMPORT_ROWS } from "../../public/js/engine/priceCsv.js";

const SESSION_COOKIE = "pcb_session";
const str = (v, max) => String(v ?? "").trim().slice(0, max);

export function registerApi(router, { shop, getCatalog, catalogFile, version }) {
  const requestLimit = rateLimiter({ windowMs: 10 * 60 * 1000, max: 10 });
  const loginLimit = rateLimiter({ windowMs: 10 * 60 * 1000, max: 10 });

  const userOf = (req) => shop.sessionUser(parseCookies(req)[SESSION_COOKIE]);
  const requireUser = (req, permission) => {
    const user = userOf(req);
    if (!user) throw new HttpError(401, "Нужно войти в кабинет.");
    if (permission && !can(user, permission)) throw new HttpError(403, "Недостаточно прав для этого действия.");
    return user;
  };

  // ---------------------------------------------------------------- служебное
  router.get("/api/health", async (req, res) => {
    const cat = await getCatalog();
    sendJson(res, 200, { ok: true, version, pricesAsOf: cat.meta.pricesAsOf });
  });

  router.get("/api/store", (req, res) => {
    const s = shop.settings();
    // Старая подпись по умолчанию из версии «для магазина» заменяется новой.
    const storeName = !s.store_name || s.store_name === "Компьютерная мастерская" ? "Подбор и сборка ПК" : s.store_name;
    sendJson(res, 200, { storeName, demoAccounts: shop.demoAccounts() });
  });

  // ---------------------------------------------------------------- заявки (публично)
  router.post("/api/requests", async (req, res) => {
    requestLimit(clientIp(req));
    const body = await readJson(req);
    const cat = await getCatalog();

    const kind = body.kind === "upgrade" ? "upgrade" : body.kind === "build" ? "build" : null;
    if (!kind) throw new HttpError(400, "Неизвестный тип заявки.");
    const customerName = str(body.customer?.name, 80);
    const contact = str(body.customer?.contact, 120);
    const comment = str(body.customer?.comment, 1000);
    if (customerName.length < 2) throw new HttpError(400, "Укажи имя.");
    if (contact.length < 5) throw new HttpError(400, "Укажи телефон, почту или ник в Telegram.");
    const goal = GOALS[body.goal] ? body.goal : "aaa1080";
    const budget = Math.max(0, Math.min(10_000_000, Math.round(Number(body.budget) || 0)));

    let payload;
    let summary;
    if (kind === "build") {
      const pick = {};
      for (const t of PART_TYPES) {
        const id = str(body.build?.[t], 120);
        if (id && !cat.get(t, id)) throw new HttpError(400, `Нет такой детали в каталоге: ${id}`);
        pick[t] = id;
      }
      if (!Object.values(pick).some(Boolean)) throw new HttpError(400, "В сборке нет ни одной детали.");
      payload = { build: pick };
      summary = summarizeBuild(cat, pick, { goal, budget });
    } else {
      const c = body.current || {};
      const current = {
        cpu: str(c.cpu, 80),
        gpu: str(c.gpu, 80),
        ramGb: Math.max(0, Math.min(1024, Number(c.ramGb) || 0)) || null,
        ramType: /^DDR[345]$/.test(c.ramType) ? c.ramType : null,
        storage: ["hdd", "sata", "nvme"].includes(c.storage) ? c.storage : null,
        psuW: Math.max(0, Math.min(3000, Number(c.psuW) || 0)) || null,
        chipset: str(c.chipset, 12) || null,
        board: cat.boardModel(str(c.board, 120)) ? str(c.board, 120) : null,
      };
      if (!cat.cpu(current.cpu)) throw new HttpError(400, "Не указан текущий процессор.");
      if (current.gpu && current.gpu !== "igpu" && !cat.gpuModel(current.gpu)) throw new HttpError(400, "Неизвестная видеокарта.");
      const items = (Array.isArray(body.choice?.items) ? body.choice.items : []).slice(0, 8).map((x) => {
        const it = cat.get(x?.type, str(x?.id, 120));
        if (!it) throw new HttpError(400, "В выбранном варианте есть деталь не из каталога.");
        return it;
      });
      if (!items.length) throw new HttpError(400, "Не выбран вариант апгрейда.");
      payload = { current, choice: items.map((i) => ({ type: i.type, id: i.id })) };
      summary = summarizeUpgrade(cat, current, items, { goal });
    }

    const { id, code } = shop.createRequest({ kind, customerName, contact, comment, goal, budget, payload, summary, total: summary.total });
    sendJson(res, 201, { id, code, status: "new", statusLabel: REQUEST_STATUSES.new.label, total: summary.total });
  });

  router.get("/api/track/:code", (req, res, { code }) => {
    const t = shop.trackRequest(code);
    if (!t) throw new HttpError(404, "Заявка с таким номером не найдена. Проверь номер: он вида PCB-XXXXX.");
    sendJson(res, 200, t);
  });

  // ---------------------------------------------------------------- вход
  router.post("/api/auth/login", async (req, res) => {
    const body = await readJson(req);
    const login = str(body.login, 40).toLowerCase();
    loginLimit(`${clientIp(req)}:${login}`);
    const user = shop.checkPassword(login, String(body.password ?? ""));
    if (!user) throw new HttpError(401, "Неверный логин или пароль.");
    const { token, maxAge } = shop.createSession(user.id);
    sendJson(res, 200, { user: { login: user.login, name: user.name, role: user.role, roleLabel: ROLES[user.role]?.label } }, {
      "Set-Cookie": cookie(SESSION_COOKIE, token, { maxAge }),
    });
  });

  router.post("/api/auth/logout", (req, res) => {
    shop.deleteSession(parseCookies(req)[SESSION_COOKIE]);
    sendJson(res, 200, { ok: true }, { "Set-Cookie": cookie(SESSION_COOKIE, "", { maxAge: 0 }) });
  });

  // Без входа это не ошибка, а ответ «никто не вошёл»: так экран входа не сыплет 401 в консоль.
  router.get("/api/auth/me", (req, res) => {
    const user = userOf(req);
    sendJson(res, 200, { user: user ? { ...user, roleLabel: ROLES[user.role]?.label, can: ROLES[user.role]?.can || [] } : null });
  });

  router.put("/api/staff/password", async (req, res) => {
    const user = requireUser(req);
    const body = await readJson(req);
    loginLimit(`${clientIp(req)}:${user.login}:password`);
    const next = String(body.next ?? "");
    if (!shop.checkPassword(user.login, String(body.current ?? ""))) throw new HttpError(400, "Текущий пароль указан неверно.");
    if (next.length < 8) throw new HttpError(400, "Новый пароль должен быть не короче 8 символов.");
    if (next === String(body.current)) throw new HttpError(400, "Новый пароль совпадает со старым.");
    shop.changePassword(user.id, next, parseCookies(req)[SESSION_COOKIE]);
    sendJson(res, 200, { ok: true });
  });

  // ---------------------------------------------------------------- кабинет: заявки
  router.get("/api/staff/requests", (req, res, params, url) => {
    requireUser(req, "requests");
    const status = url.searchParams.get("status") || "";
    if (status && !REQUEST_STATUSES[status]) throw new HttpError(400, "Неизвестный статус.");
    sendJson(res, 200, shop.listRequests({ status, q: str(url.searchParams.get("q"), 60), limit: url.searchParams.get("limit") || 200 }));
  });

  router.get("/api/staff/requests/:id", (req, res, { id }) => {
    requireUser(req, "requests");
    const r = shop.getRequest(id);
    if (!r) throw new HttpError(404, "Заявка не найдена.");
    sendJson(res, 200, r);
  });

  router.patch("/api/staff/requests/:id", async (req, res, { id }) => {
    const user = requireUser(req, "requests");
    const body = await readJson(req);
    const status = body.status ? String(body.status) : null;
    if (status && !REQUEST_STATUSES[status]) throw new HttpError(400, "Неизвестный статус.");
    const r = shop.updateRequest(id, { status, note: body.note, assignToMe: Boolean(body.assignToMe) }, user);
    if (r.error === "not_found") throw new HttpError(404, "Заявка не найдена.");
    if (r.error === "bad_transition") {
      throw new HttpError(409, `Нельзя перевести заявку из «${REQUEST_STATUSES[r.from].label}» в «${REQUEST_STATUSES[r.to].label}».`);
    }
    sendJson(res, 200, shop.getRequest(id));
  });

  // ---------------------------------------------------------------- кабинет: отчёты
  router.get("/api/staff/reports", async (req, res, params, url) => {
    requireUser(req, "reports");
    const days = Math.max(1, Math.min(365, Number(url.searchParams.get("days")) || 30));
    const report = buildReport(shop, { days });
    const cat = await getCatalog();
    report.topParts = report.topParts.map((p) => ({ ...p, name: cat.get(p.type, p.id)?.name || p.name }));
    sendJson(res, 200, report);
  });

  // ---------------------------------------------------------------- кабинет: цены
  router.get("/api/staff/prices", async (req, res) => {
    requireUser(req, "prices:read");
    const cat = await getCatalog();
    const items = [];
    for (const t of PART_TYPES) {
      for (const it of cat.parts[t]) {
        const m = markup(cat, it);
        items.push({ type: t, id: it.id, name: it.name, price: it.price, img: it.img, markup: m ? Math.round(m.ratio * 100) / 100 : null, reference: m ? Math.round(m.ref) : null });
      }
    }
    sendJson(res, 200, { items, meta: cat.meta });
  });

  // Таблица цен для Excel: скачать, поправить цены, загрузить обратно.
  router.get("/api/staff/prices/export", async (req, res) => {
    requireUser(req, "prices:read");
    const cat = await getCatalog();
    const items = PART_TYPES.flatMap((t) => cat.parts[t].map((it) => ({ type: t, id: it.id, name: it.name, price: it.price })));
    const body = Buffer.from(priceCsv(items), "utf8");
    res.writeHead(200, {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="prices-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Content-Length": body.length,
      "Cache-Control": "no-store",
    });
    res.end(body);
  });

  // Прайс разбирается в браузере (там предпросмотр), сюда приходят готовые строки.
  // Записывается всё или ничего: если хоть одна строка не годится, цены не меняются.
  router.post("/api/staff/prices/import", async (req, res) => {
    requireUser(req, "prices:write");
    const body = await readJson(req, 512 * 1024);
    if (!Array.isArray(body.rows)) throw new HttpError(400, "Нет строк с ценами.");
    if (body.rows.length > MAX_IMPORT_ROWS) throw new HttpError(400, `Слишком много строк: больше ${MAX_IMPORT_ROWS}.`);
    const todayIso = new Date().toISOString().slice(0, 10);
    const latest = new Date(Date.now() + 24 * 3600 * 1000).toISOString().slice(0, 10); // у кабинета свой часовой пояс
    const asOf = body.asOf ? str(body.asOf, 10) : todayIso;
    const realDate = /^\d{4}-\d{2}-\d{2}$/.test(asOf) && new Date(Date.parse(asOf) || 0).toISOString().slice(0, 10) === asOf;
    if (!realDate || asOf > latest) {
      throw new HttpError(400, "Дата цен должна быть не позже сегодняшней.");
    }
    const source = str(body.source, 40) || "прайс";
    const rows = body.rows.map((r) => ({ type: str(r?.type, 20), id: str(r?.id, 120), price: r?.price ?? null }));
    const r = await importPrices(catalogFile, rows, { asOf, source });
    if (r.error) {
      const more = r.problems.length > 3 ? ` и ещё ${r.problems.length - 3}` : "";
      throw new HttpError(400, `Прайс не загружен, цены не изменились. ${r.problems.slice(0, 3).join("; ")}${more}.`);
    }
    sendJson(res, 200, r);
  });

  router.get("/api/staff/prices/:type/:id/history", async (req, res, { type, id }) => {
    requireUser(req, "prices:read");
    sendJson(res, 200, { history: await priceHistory(catalogFile, type, id) });
  });

  router.put("/api/staff/prices/:type/:id", async (req, res, { type, id }) => {
    const user = requireUser(req, "prices:write");
    const body = await readJson(req);
    const price = body.price === null || body.price === "" ? null : Math.round(Number(body.price));
    if (price !== null && (!Number.isFinite(price) || price <= 0 || price > 10_000_000)) throw new HttpError(400, "Цена должна быть положительным числом.");
    // База каталога публичная (её скачивает каждый посетитель), поэтому в историю пишем роль, а не логин.
    const r = await updatePrice(catalogFile, { type, id, price, source: `кабинет, ${ROLES[user.role]?.label?.toLowerCase() || "сотрудник"}` });
    if (r.error === "bad_type") throw new HttpError(400, "Неизвестная категория.");
    if (r.error === "not_found") throw new HttpError(404, "Деталь не найдена.");
    sendJson(res, 200, { ok: true, price, pricesAsOf: r.pricesAsOf });
  });

  // ---------------------------------------------------------------- кабинет: настройки
  router.get("/api/staff/settings", async (req, res) => {
    requireUser(req, "settings");
    const cat = await getCatalog();
    const s = shop.settings();
    sendJson(res, 200, { storeName: s.store_name || "", usdRate: cat.meta.usdRate, usdRateDate: cat.meta.usdRateDate, vat: cat.meta.vat });
  });

  router.put("/api/staff/settings", async (req, res) => {
    requireUser(req, "settings");
    const body = await readJson(req);
    if (body.storeName !== undefined) {
      const name = str(body.storeName, 60);
      if (name.length < 2) throw new HttpError(400, "Подпись в шапке слишком короткая.");
      shop.setSetting("store_name", name);
    }
    if (body.usdRate !== undefined) {
      const rate = Number(body.usdRate);
      if (!Number.isFinite(rate) || rate <= 0 || rate > 1000) throw new HttpError(400, "Курс должен быть числом.");
      await setMeta(catalogFile, { usd_rate: rate.toFixed(4), usd_rate_date: new Date().toISOString().slice(0, 10), usd_rate_source: "введено вручную" });
    }
    sendJson(res, 200, { ok: true });
  });
}
