// Заявка на подбор или сборку: имя, контакт, согласие на обработку данных, номер для отслеживания.
import { h, mount } from "../core/dom.js";
import { post } from "../core/api.js";
import { store } from "../core/store.js";
import { rub } from "../engine/format.js";
import { icon } from "./icons.js";
import { mascot } from "./mascot.js";
import { toast } from "./toast.js";

/**
 * payload — тело для POST /api/requests без блока customer.
 * summary — { title, items: [{name, price}], total } для показа клиенту.
 */
export function openRequestDialog({ payload, summary }) {
  const offline = store.get("store")?.offline;
  const err = h("p", { class: "form-error", role: "alert" });
  const name = h("input", { class: "input", name: "name", autocomplete: "name", required: true, maxlength: 80, placeholder: "Как к тебе обращаться" });
  const contact = h("input", { class: "input", name: "contact", autocomplete: "tel", required: true, maxlength: 120, placeholder: "+7 900 000-00-00 или @ник в Telegram" });
  const comment = h("textarea", { class: "textarea", name: "comment", maxlength: 1000, rows: 3, placeholder: "Когда удобно забрать, что ещё важно" });
  const consent = h("input", { type: "checkbox", required: true });
  const submit = h("button", { class: "btn btn--primary btn--lg btn--block", type: "submit", disabled: Boolean(offline) }, "Отправить заявку");

  const body = h("div", { class: "dialog__body" });
  const dlg = h("dialog", { class: "dialog", "aria-labelledby": "req-title" },
    h("div", { class: "dialog__inner" },
      h("header", { class: "dialog__head" },
        h("h2", { id: "req-title" }, "Заявка на подбор и сборку"),
        h("button", { class: "icon-btn", type: "button", "aria-label": "Закрыть", onClick: () => dlg.close() }, icon("close"))),
      body));

  // Проверяем сами, а не всплывающими подсказками браузера: так сообщения одинаковые
  // на айпаде и компьютере и звучат одним голосом. Сервер всё равно проверит ещё раз.
  const problem = () => {
    if (name.value.trim().length < 2) return [name, "Укажи имя, чтобы я знал, как к тебе обращаться."];
    if (contact.value.trim().length < 5) return [contact, "Укажи телефон, почту или ник в Telegram: иначе я не смогу с тобой связаться."];
    if (!consent.checked) return [consent, "Поставь галочку согласия: без неё я не могу использовать контакт."];
    return null;
  };

  const form = h("form", {
    class: "stack",
    novalidate: true,
    onSubmit: async (e) => {
      e.preventDefault();
      err.textContent = "";
      for (const el of [name, contact, consent]) el.removeAttribute("aria-invalid");
      const bad = problem();
      if (bad) {
        bad[0].setAttribute("aria-invalid", "true");
        bad[0].focus();
        err.textContent = bad[1];
        return;
      }
      submit.disabled = true;
      submit.textContent = "Отправляю…";
      try {
        const res = await post("/api/requests", { ...payload, customer: { name: name.value, contact: contact.value, comment: comment.value } });
        showDone(res);
      } catch (ex) {
        err.textContent = ex.message;
        submit.disabled = false;
        submit.textContent = "Отправить заявку";
      }
    },
  },
    h("div", { class: "req-summary" },
      h("p", { class: "req-summary__title" }, summary.title),
      h("ul", { class: "req-summary__list" }, summary.items.map((it) => h("li", null, h("span", null, it.name), h("span", null, rub(it.price))))),
      h("p", { class: "req-summary__total" }, h("span", null, "Итого"), h("b", null, rub(summary.total)))),
    h("label", { class: "field" }, h("span", { class: "field__label" }, "Имя"), name),
    h("label", { class: "field" }, h("span", { class: "field__label" }, "Телефон, Telegram или почта"), contact),
    h("label", { class: "field" }, h("span", { class: "field__label" }, "Комментарий"), comment),
    h("label", { class: "check" }, consent, h("span", null, "Согласен, чтобы мои данные использовали, чтобы связаться со мной по заявке")),
    err,
    offline ? h("p", { class: "form-error" }, "Это демо-версия сайта: заявки здесь не отправляются. Список деталей со ссылками в магазин — в «Соберу сам: где купить детали».") : null,
    submit);

  function showDone(res) {
    mount(body,
      h("div", { class: "req-done" },
        mascot({ mood: "happy", size: 150 }),
        h("p", { class: "req-done__lead" }, "Заявка принята"),
        h("p", { class: "req-done__code display" }, res.code),
        h("p", { class: "muted" }, "Сохрани номер: по нему можно проверить, на каком этапе заявка. Я свяжусь с тобой."),
        h("div", { class: "row req-done__actions" },
          h("button", {
            class: "btn",
            type: "button",
            onClick: async () => {
              try {
                await navigator.clipboard.writeText(res.code);
                toast("Номер скопирован");
              } catch {
                toast("Не получилось скопировать — перепиши номер", { tone: "warn" });
              }
            },
          }, icon("copy", { size: 18 }), "Скопировать номер"),
          h("a", { class: "btn btn--primary", href: `#/track/${res.code}`, onClick: () => dlg.close() }, "Следить за заявкой"))));
  }

  mount(body, form);
  dlg.addEventListener("close", () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
  return dlg;
}
