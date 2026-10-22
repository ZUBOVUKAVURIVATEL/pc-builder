// Точка входа: загружаем каталог, рисуем шапку, включаем маршруты.
import { h, mount } from "./core/dom.js";
import { store } from "./core/store.js";
import { route, startRouter } from "./core/router.js";
import { loadCatalog } from "./core/db.js";
import { get } from "./core/api.js";
import { applyPrefs, renderTopbar, renderFooter } from "./ui/chrome.js";
import { mascot } from "./ui/mascot.js";
import { renderHome } from "./screens/home.js";
import { renderUpgrade, renderUpgradeResult } from "./screens/upgrade.js";
import { renderBuilder } from "./screens/builder.js";
import { renderTrack } from "./screens/track.js";
import { renderStaff } from "./screens/staff/shell.js";

const app = document.getElementById("app");
let cleanup = null;

applyPrefs(store.get("prefs"));
renderTopbar();

function bootScreen(text, mood = "think") {
  mount(app, h("div", { class: "boot" }, mascot({ mood, size: 160 }), h("p", { class: "boot__text" }, text)));
}

async function start() {
  bootScreen("Раскладываю детали по полочкам…");
  try {
    const catalog = await loadCatalog();
    store.set({ catalog });
  } catch (err) {
    console.error(err);
    mount(app, h("div", { class: "boot boot--error" },
      mascot({ mood: "worry", size: 160 }),
      h("h1", null, "Каталог не загрузился"),
      h("p", null, "Проверьте, что сервер запущен командой npm start и открыт адрес из его сообщения. Подробности в консоли браузера (F12)."),
      h("button", { class: "btn btn--primary", type: "button", onClick: () => location.reload() }, "Попробовать снова")));
    return;
  }
  try {
    store.set({ store: await get("/api/store") });
  } catch {
    store.set({ store: { storeName: null, offline: true } });
  }
  renderTopbar();
  renderFooter();

  route("/", renderHome);
  route("/upgrade", renderUpgrade);
  route("/upgrade/result", renderUpgradeResult);
  route("/build", renderBuilder);
  route("/track", renderTrack);
  route("/track/:code", renderTrack);
  route("/staff", renderStaff);
  route("/staff/:section", renderStaff);
  route("/staff/:section/:id", renderStaff);

  startRouter((current, render) => {
    if (typeof cleanup === "function") cleanup();
    cleanup = null;
    document.body.dataset.area = current.path.startsWith("/staff") ? "staff" : "shop";
    for (const a of document.querySelectorAll(".topnav__link")) {
      a.setAttribute("aria-current", current.path.startsWith(a.getAttribute("href").slice(1)) ? "page" : "false");
    }
    const result = render(current);
    const node = result?.node ?? result;
    cleanup = result?.cleanup ?? null;
    if (node instanceof Node) mount(app, node);
    window.scrollTo({ top: 0 });
    app.focus({ preventScroll: true });
  });
}

start();
