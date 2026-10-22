// Кабинет магазина: вход, заявки, отчёты, цены, настройки. Что видно — зависит от роли.
import { h, mount } from "../../core/dom.js";
import { get, post } from "../../core/api.js";
import { store } from "../../core/store.js";
import { navigate } from "../../core/router.js";
import { icon } from "../../ui/icons.js";
import { mascot } from "../../ui/mascot.js";
import { toast } from "../../ui/toast.js";
import { renderRequests, renderRequest } from "./requests.js";
import { renderReports } from "./reports.js";
import { renderPrices } from "./prices.js";
import { renderSettings } from "./settings.js";
import { can } from "./can.js";

const SECTIONS = [
  { id: "requests", title: "Заявки", icon: "list", perm: "requests" },
  { id: "reports", title: "Отчёты", icon: "chart", perm: "reports" },
  { id: "prices", title: "Цены", icon: "tag", perm: "prices:read" },
  { id: "settings", title: "Настройки", icon: "gear", perm: null },
];


function loginView() {
  const err = h("p", { class: "form-error", role: "alert" });
  const login = h("input", { class: "input", id: "st-login", name: "username", autocomplete: "username", required: true, autocapitalize: "off", spellcheck: "false" });
  const pass = h("input", { class: "input", id: "st-pass", name: "password", type: "password", autocomplete: "current-password", required: true });
  const submit = h("button", { class: "btn btn--primary btn--lg btn--block", type: "submit" }, "Войти");
  const demo = store.get("store")?.demoAccounts || [];

  return h("section", { class: "staff-login" },
    h("div", { class: "staff-login__cat" }, mascot({ mood: "think", size: 150 })),
    h("form", {
      class: "panel staff-login__form stack",
      onSubmit: async (e) => {
        e.preventDefault();
        err.textContent = "";
        submit.disabled = true;
        try {
          const { user } = await post("/api/auth/login", { login: login.value, password: pass.value });
          store.set({ user });
          toast(`Здравствуйте, ${user.name}`);
          navigate(location.hash.slice(1) || "/staff");
        } catch (ex) {
          err.textContent = ex.message;
          pass.select();
        } finally {
          submit.disabled = false;
        }
      },
    },
      h("h1", null, "Кабинет магазина"),
      h("p", { class: "muted" }, "Заявки клиентов, отчёты и цены. Только для сотрудников."),
      h("div", { class: "field" }, h("label", { class: "field__label", for: "st-login" }, "Логин"), login),
      h("div", { class: "field" }, h("label", { class: "field__label", for: "st-pass" }, "Пароль"), pass),
      err,
      submit,
      demo.length
        ? h("div", { class: "staff-login__demo" },
          h("p", null, h("b", null, "Демо-доступ."), " Пароли по умолчанию ещё не сменены:"),
          h("ul", null, demo.map((d) => h("li", null,
            h("button", {
              class: "linklike",
              type: "button",
              onClick: () => {
                login.value = d.login;
                pass.value = d.password;
                submit.focus();
              },
            }, `${d.login} / ${d.password}`),
            d.login === "admin" ? " — администратор: всё, включая цены и настройки" : " — менеджер: заявки, отчёты, просмотр цен"))),
          h("p", { class: "xsmall" }, "Смените их в «Настройках» после входа, и эта подсказка исчезнет."))
        : null));
}

export function renderStaff(route) {
  const root = h("section", { class: "staff" });
  let cleanup = null;
  let alive = true;

  (async () => {
    let user;
    try {
      ({ user } = await get("/api/auth/me"));
      store.set({ user });
    } catch (e) {
      if (!alive) return;
      mount(root, h("div", { class: "boot boot--error" }, mascot({ mood: "worry", size: 140 }), h("p", null, e.message)));
      return;
    }
    if (!alive) return;
    if (!user) {
      mount(root, loginView());
      root.querySelector("#st-login")?.focus();
      return;
    }

    const allowed = SECTIONS.filter((s) => can(user, s.perm));
    const sectionId = route.params.section || allowed[0]?.id;
    const section = allowed.find((s) => s.id === sectionId);
    const content = h("div", { class: "staff__content" });

    mount(root,
      h("header", { class: "staff__head" },
        h("div", { class: "staff__title" },
          h("p", { class: "staff__kicker" }, store.get("store")?.storeName || "Магазин"),
          h("h1", null, "Кабинет")),
        h("div", { class: "staff__user" },
          h("span", { class: "staff__avatar", "aria-hidden": "true" }, icon("user", { size: 20 })),
          h("span", null, h("b", null, user.name), user.roleLabel !== user.name ? h("span", { class: "staff__role" }, user.roleLabel) : null),
          h("button", {
            class: "btn btn--ghost btn--sm",
            type: "button",
            onClick: async () => {
              try {
                await post("/api/auth/logout");
              } catch {
                /* сессия и так недействительна */
              }
              store.set({ user: null });
              navigate("/staff");
            },
          }, icon("logout", { size: 18 }), "Выйти"))),
      h("nav", { class: "staff__tabs", "aria-label": "Разделы кабинета" },
        allowed.map((s) => h("a", { class: "staff__tab", href: `#/staff/${s.id}`, "aria-current": s.id === section?.id ? "page" : "false" }, icon(s.icon, { size: 18 }), s.title))),
      content);

    if (!section) {
      mount(content, h("p", { class: "muted" }, "Этот раздел недоступен для вашей роли."));
      return;
    }
    const ctx = { user, container: content, id: route.params.id, query: route.query };
    let r;
    if (section.id === "requests") r = route.params.id ? renderRequest(ctx) : renderRequests(ctx);
    else if (section.id === "reports") r = renderReports(ctx);
    else if (section.id === "prices") r = renderPrices(ctx);
    else r = renderSettings(ctx);
    cleanup = typeof r === "function" ? r : null;
    if (!alive && cleanup) cleanup();
  })();

  return {
    node: root,
    cleanup: () => {
      alive = false;
      cleanup?.();
    },
  };
}
