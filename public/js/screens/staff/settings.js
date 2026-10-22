// Настройки: свой пароль — для всех; название магазина и курс доллара — для администратора.
import { h, mount } from "../../core/dom.js";
import { get, put } from "../../core/api.js";
import { store } from "../../core/store.js";
import { loadCatalog } from "../../core/db.js";
import { date } from "../../engine/format.js";
import { toast } from "../../ui/toast.js";
import { renderTopbar, renderFooter } from "../../ui/chrome.js";
import { can } from "./can.js";

function passwordForm() {
  const err = h("p", { class: "form-error", role: "alert" });
  const cur = h("input", { class: "input", id: "pw-cur", type: "password", autocomplete: "current-password", required: true });
  const next = h("input", { class: "input", id: "pw-next", type: "password", autocomplete: "new-password", minlength: 8, required: true });
  const again = h("input", { class: "input", id: "pw-again", type: "password", autocomplete: "new-password", minlength: 8, required: true });
  const submit = h("button", { class: "btn btn--primary", type: "submit" }, "Сменить пароль");
  return h("form", {
    class: "panel stack settings__card",
    onSubmit: async (e) => {
      e.preventDefault();
      err.textContent = "";
      if (next.value !== again.value) {
        err.textContent = "Новый пароль и повтор не совпадают.";
        return;
      }
      submit.disabled = true;
      try {
        await put("/api/staff/password", { current: cur.value, next: next.value });
        cur.value = "";
        next.value = "";
        again.value = "";
        toast("Пароль изменён. На других устройствах нужно войти заново.");
        store.set({ store: { ...store.get("store"), ...(await get("/api/store")) } });
      } catch (ex) {
        err.textContent = ex.message;
      } finally {
        submit.disabled = false;
      }
    },
  },
    h("h2", null, "Мой пароль"),
    h("p", { class: "muted small" }, "Не короче 8 символов. После смены другие ваши сеансы закроются."),
    h("div", { class: "field" }, h("label", { class: "field__label", for: "pw-cur" }, "Текущий пароль"), cur),
    h("div", { class: "settings__pair" },
      h("div", { class: "field" }, h("label", { class: "field__label", for: "pw-next" }, "Новый пароль"), next),
      h("div", { class: "field" }, h("label", { class: "field__label", for: "pw-again" }, "Ещё раз"), again)),
    err,
    h("div", null, submit));
}

function storeForm(s) {
  const err = h("p", { class: "form-error", role: "alert" });
  const name = h("input", { class: "input", id: "set-name", maxlength: 60, required: true, value: s.storeName || "" });
  const rate = h("input", { class: "input", id: "set-rate", type: "number", step: "0.01", min: "1", required: true, value: s.usdRate ?? "" });
  const submit = h("button", { class: "btn btn--primary", type: "submit" }, "Сохранить");
  return h("form", {
    class: "panel stack settings__card",
    onSubmit: async (e) => {
      e.preventDefault();
      err.textContent = "";
      submit.disabled = true;
      try {
        await put("/api/staff/settings", { storeName: name.value, usdRate: Number(rate.value) });
        store.set({ store: { ...store.get("store"), storeName: name.value.trim() }, catalog: await loadCatalog() });
        renderTopbar();
        renderFooter();
        toast("Настройки сохранены");
      } catch (ex) {
        err.textContent = ex.message;
      } finally {
        submit.disabled = false;
      }
    },
  },
    h("h2", null, "Магазин"),
    h("div", { class: "field" }, h("label", { class: "field__label", for: "set-name" }, "Название в шапке сайта"), name),
    h("div", { class: "field" },
      h("label", { class: "field__label", for: "set-rate" }, "Курс доллара, ₽"),
      rate,
      h("span", { class: "field__hint" },
        `Сейчас ${s.usdRate ?? "?"} ₽ на ${date(s.usdRateDate)}. По курсу считается цена производителя: MSRP × курс × (1 + НДС ${Math.round((s.vat ?? 0.22) * 100)}%). Магазинные цены от курса не меняются.`)),
    err,
    h("div", null, submit));
}

export function renderSettings({ container, user }) {
  mount(container, h("div", { class: "settings" }, passwordForm()));
  if (can(user, "settings")) {
    (async () => {
      try {
        const s = await get("/api/staff/settings");
        container.querySelector(".settings")?.prepend(storeForm(s));
      } catch (e) {
        toast(e.message, { tone: "bad" });
      }
    })();
  }
  return null;
}
