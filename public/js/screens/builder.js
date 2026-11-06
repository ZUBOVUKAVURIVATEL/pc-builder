// Конструктор: корпус в разрезе, детали встают по местам, справа — ценник, прогноз и советы.
import { h, mount, debounce, copyText } from "../core/dom.js";
import { store } from "../core/store.js";
import { previousRoute } from "../core/router.js";
import { PART_TYPES, PART_TITLES, PART_SHORT, PART_ACCUSATIVE } from "../engine/constants.js";
import { validateBuild, resolvePick, emptyPick } from "../engine/validate.js";
import { estimate, systemFromBuild, VERDICT_TEXT } from "../engine/perf.js";
import { loadZone } from "../engine/power.js";
import { GOAL_LIST, getGoal } from "../engine/goals.js";
import { autoBuild, budgetFloor } from "../engine/autobuild.js";
import { rub, fps, plural, date, forecastNote } from "../engine/format.js";
import { shopLink } from "../engine/shops.js";
import { caseView } from "../ui/caseView.js";
import { openCatalog } from "../ui/catalogSheet.js";
import { bars, fpsExtras } from "../ui/bars.js";
import { speech } from "../ui/speech.js";
import { icon, GOAL_ICON, PART_ICON } from "../ui/icons.js";
import { shortName } from "../ui/partInfo.js";
import { choiceGroup } from "../ui/choiceGroup.js";
import { openRequestDialog } from "../ui/requestDialog.js";
import { toast } from "../ui/toast.js";

const LEVEL_ICON = { error: "close", warn: "warn", tip: "info" };
const LEVEL_LABEL = { error: "Мешает собрать", warn: "Стоит поправить", tip: "Совет" };
const ZONE_TEXT = {
  oversized: "Блок с большим запасом: можно взять слабее и сэкономить.",
  ok: "В этой зоне блок тише всего и тратит меньше электричества.",
  warn: "Блок работает тяжело: лучше взять на ступень мощнее.",
  bad: "Блок на пределе: возможны выключения под нагрузкой.",
};

const opts = () => ({ goal: store.get("goal"), budget: store.get("budget"), allowNoGpu: store.get("allowNoGpu") });

function setPart(type, id) {
  store.set({ pick: { ...store.get("pick"), [type]: id } });
}

function openPart(type) {
  openCatalog({
    cat: store.get("catalog"),
    type,
    pick: store.get("pick"),
    opts: opts(),
    onPick: (id) => setPart(type, id),
    onClear: () => setPart(type, ""),
    onClearOther: (other) => {
      const before = store.get("pick");
      setPart(other, "");
      toast(`Убрал из сборки: ${PART_SHORT[other].toLowerCase()}`, { action: { label: "Вернуть", onClick: () => store.set({ pick: before }) } });
      openPart(type);
    },
  });
}

// ---------------------------------------------------------------- корпус

function slotsFor(res, sel) {
  const slots = {};
  for (const t of PART_TYPES) {
    const it = sel[t];
    const noGpu = t === "gpu" && !it && store.get("allowNoGpu");
    const blame = it || noGpu ? res.blame[t] : null;
    slots[t] = {
      title: PART_SHORT[t],
      name: it ? shortName(it) : noGpu ? "Встроенная графика" : "",
      meta: it ? rub(it.price) : noGpu ? "0 ₽" : "",
      img: it?.img || null,
      state: blame === "error" ? "bad" : blame === "warn" ? "warn" : it || noGpu ? "ok" : "empty",
      onClick: openPart,
    };
  }
  return slots;
}

// ---------------------------------------------------------------- что говорит кот

function catSays(res, est, sel, goal) {
  const firstError = res.issues.find((i) => i.level === "error");
  const chosen = PART_TYPES.filter((t) => sel[t]).length;
  const result = est && goal.kind === "games" && est.games.length
    ? `В «${goal.title}» в среднем ${fps(est.score)} кадров.`
    : est ? `Для задачи «${goal.title}»: ${VERDICT_TEXT[est.verdict].toLowerCase()}.` : null;

  if (firstError) {
    return { mood: "worry", lines: [`Так не соберётся: ${firstError.title.toLowerCase()}.`, firstError.text] };
  }
  if (res.status === "incomplete") {
    if (!chosen) {
      return {
        mood: "hi",
        lines: [
          "Начни с процессора и видеокарты: на них уходит большая часть денег.",
          "Потом нажимай на пустые места в корпусе. Что не подойдёт, я затемню и объясню почему.",
        ],
      };
    }
    const left = res.missing.map((t) => PART_ACCUSATIVE[t]);
    const ready = sel.cpu && (sel.gpu || store.get("allowNoGpu")) && result;
    return {
      mood: "think",
      lines: [`Осталось выбрать ${left.join(", ")}.`, ready ? `Уже видно: ${result[0].toLowerCase()}${result.slice(1)}` : null],
    };
  }
  if (res.budget.over > 0) {
    return {
      mood: "money",
      lines: [
        `Всё совместимо, но дороже бюджета на ${rub(res.budget.over)}.`,
        "Проще всего сэкономить на видеокарте или процессоре: открой их, у каждой модели видно, сколько кадров она даст.",
      ],
    };
  }
  const warns = res.issues.filter((i) => i.level === "warn" && i.code !== "PRICE_UNKNOWN").length;
  if (warns) return { mood: "happy", lines: ["Собрано! Работать будет, но кое-что стоит поправить, смотри справа.", result] };
  if (est?.imbalance) return { mood: "think", lines: ["Всё совместимо, но связка неровная.", est.imbalance.text] };
  return { mood: "wow", lines: ["Отличная сборка, всё совместимо!", result] };
}

// ---------------------------------------------------------------- боковые панели

function goalPanel({ onAutoBuild } = {}) {
  const goals = choiceGroup({
    label: "Для чего компьютер",
    value: store.get("goal"),
    className: "chips goal-chips",
    options: GOAL_LIST.map((g) => ({ id: g.id, label: g.title, icon: GOAL_ICON[g.id], hint: g.hint })),
    onChange: (goal) => store.set({ goal }),
  });
  const hint = h("p", { class: "goal-panel__hint" });
  const budget = h("input", {
    class: "input",
    id: "build-budget",
    type: "number",
    inputmode: "numeric",
    min: 0,
    step: 5000,
    placeholder: "без ограничений",
    "aria-describedby": "build-budget-hint",
    onInput: debounce((e) => store.set({ budget: Math.max(0, Math.round(Number(e.target.value) || 0)) }), 400),
  });
  const noGpu = h("input", { type: "checkbox", onChange: (e) => store.set({ allowNoGpu: e.target.checked }) });
  const noGpuRow = h("label", { class: "check" }, noGpu,
    h("span", null, "Пока без видеокарты: картинку даст встроенная графика процессора"));

  const autoBtn = h("button", {
    class: "btn btn--primary btn--block",
    type: "button",
    onClick: onAutoBuild,
  }, icon("sparkle", { size: 18 }), "Собрать под эту задачу");

  const node = h("section", { class: "panel goal-panel", "aria-labelledby": "goal-title" },
    h("h2", { class: "panel__title", id: "goal-title" }, "Для чего компьютер"),
    goals.node,
    hint,
    h("div", { class: "field" },
      h("label", { class: "field__label", for: "build-budget" }, "Бюджет, ₽"),
      budget,
      h("span", { class: "field__hint", id: "build-budget-hint" }, "Оставь пустым, если бюджет не важен")),
    noGpuRow,
    autoBtn);

  function sync() {
    const goal = getGoal(store.get("goal"));
    goals.set(goal.id);
    hint.textContent = goal.hint;
    if (document.activeElement !== budget) budget.value = store.get("budget") || "";
    const cpu = store.get("catalog").get("cpu", store.get("pick").cpu);
    noGpuRow.hidden = !(goal.igpuOk || cpu?.igpu || store.get("allowNoGpu"));
    noGpu.checked = Boolean(store.get("allowNoGpu"));
  }
  return { node, sync };
}

function reaction(res) {
  if (store.get("prefs").memes === false || res.stars == null) return null;
  const name = res.budget.over > 0 ? "money" : `r${res.stars}`;
  return h("div", { class: "reaction" },
    h("video", {
      autoplay: true,
      loop: true,
      playsinline: true,
      preload: "auto",
      "aria-hidden": "true",
      ref: (v) => {
        v.muted = true;
      },
    },
    h("source", { src: `/assets/reactions/${name}.webm`, type: "video/webm" }),
    h("source", { src: `/assets/reactions/${name}.mp4`, type: "video/mp4" })));
}

function pricePanel(res) {
  const limit = res.budget.limit;
  const ratio = limit ? res.total / limit : 0;
  const over = res.budget.over > 0;
  const stars = res.stars;
  const note = over ? "совместимо, но дороже бюджета" : stars === 5 ? "всё сходится" : stars >= 3 ? "есть что поправить" : "есть несовместимость";
  return h("section", { class: "pricetag", "aria-label": "Итог по сборке" },
    h("span", { class: "pricetag__hole", "aria-hidden": "true" }),
    h("div", { class: "pricetag__main" },
      h("p", { class: "pricetag__label" }, "Итого"),
      h("p", { class: "pricetag__sum display" }, rub(res.total)),
      limit
        ? h("div", { class: ["budget-meter", over && "is-over"] },
          h("div", { class: "budget-meter__track", "aria-hidden": "true" }, h("span", { style: { width: `${Math.min(100, ratio * 100)}%` } })),
          h("p", { class: "budget-meter__text" }, over ? `Бюджет ${rub(limit)}, не хватает ${rub(res.total - limit)}` : `Бюджет ${rub(limit)}, в запасе ${rub(limit - res.total)}`))
        : null,
      stars != null
        ? h("div", { class: "pricetag__stars" },
          h("span", { class: "stars", role: "img", "aria-label": `Оценка сборки: ${stars} из 5${over ? ", бюджет превышен" : ""}` },
            [1, 2, 3, 4, 5].map((i) => h("span", { class: ["star", i <= stars && "is-on"], "aria-hidden": "true" }, "★")),
            over ? h("span", { class: "star star--money is-on", "aria-hidden": "true" }, "₽") : null),
          h("span", { class: "pricetag__note" }, note))
        : h("p", { class: "pricetag__note" }, `Выбрано ${res.progress.chosen} из ${res.progress.total}. Оценку поставлю, когда соберём всё.`),
      res.totalKnown ? null : h("p", { class: "pricetag__note" }, "У части деталей нет цены: уточню её при подборе.")),
    reaction(res));
}

function forecastPanel(res, est, sel, goal) {
  if (!est) return null;
  const pair = sel.cpu && (sel.gpu || store.get("allowNoGpu"));
  // Нагрузка на блок — по прогнозу: если карта упирается в процессор, она ест меньше.
  const load = sel.psu?.watts && pair ? est.power.gaming / sel.psu.watts : res.psuLoad;
  const zone = loadZone(load);
  return h("section", { class: "panel forecast", "aria-labelledby": "fc-title" },
    h("h2", { class: "panel__title", id: "fc-title" }, `Прогноз: ${goal.title}`),
    est.games.length && pair
      ? h("ul", { class: "fps-list", "aria-label": "Кадры в секунду по играм" }, est.games.map((g) => h("li", { class: "fps-list__item" },
        h("span", { class: "fps-list__game" }, g.name),
        h("span", { class: "fps-list__val" }, h("b", { class: "display" }, fps(g.fps)), h("span", null, "к/с")))))
      : null,
    pair ? fpsExtras(est) : null,
    bars(est.bars.filter((b) => b.key !== "psu"), { bottleneck: pair ? est.bottleneck?.key : null }),
    pair && est.imbalance
      ? h("p", { class: "forecast__imbalance" }, icon("warn", { size: 18 }), est.imbalance.text)
      : null,
    load != null
      ? h("div", { class: ["psu-meter", `psu-meter--${zone}`] },
        h("div", { class: "bar__head" },
          h("span", { class: "bar__label" }, "Нагрузка на блок питания в играх"),
          h("span", { class: "bar__caption" }, `${Math.round(load * 100)}% от ${sel.psu.watts} Вт`)),
        h("div", { class: "psu-meter__track", role: "meter", "aria-label": "Нагрузка на блок питания", "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": String(Math.round(load * 100)) },
          h("span", { class: "psu-meter__zone", title: "Лучшая зона: 25–75%" }),
          h("span", { class: "psu-meter__mark", style: { left: `${Math.min(100, load * 100)}%` } })),
        h("p", { class: "psu-meter__text" }, ZONE_TEXT[zone]))
      : null,
    h("p", { class: "forecast__note" }, forecastNote(store.get("catalog")?.meta)));
}

// «Соберу сам»: список покупок со ссылками в магазин. Состояние «открыт/закрыт» переживает перерисовку.
let buyListOpen = false;

function buyList(sel, res, goal) {
  const chosen = PART_TYPES.filter((t) => sel[t]);
  if (!chosen.length) return null;
  const meta = store.get("catalog").meta;
  const asOf = meta.pricesAsOf ? ` на ${date(meta.pricesAsOf)}` : "";
  const text = [
    `Сборка: ${goal.title}`,
    ...chosen.map((t) => `${PART_TITLES[t]}: ${sel[t].name} — ${rub(sel[t].price)}`),
    `Итого: ${rub(res.total)}`,
    `Цены — ориентир${meta.pricesSource ? ` (${meta.pricesSource})` : ""}${asOf}.`,
  ].join("\n");
  return h("details", {
    class: "panel buylist",
    open: buyListOpen,
    onToggle: (e) => {
      buyListOpen = e.currentTarget.open;
    },
  },
  h("summary", { class: "buylist__summary" }, icon("list", { size: 20 }), "Соберу сам: где купить детали"),
  h("ul", { class: "buylist__items" }, chosen.map((t) => {
    const it = sel[t];
    const link = shopLink(it, meta.pricesSource);
    return h("li", { class: "buylist__item" },
      h("span", { class: "buylist__name" }, h("span", { class: "buylist__type" }, PART_SHORT[t]), it.name),
      h("span", { class: "buylist__price" }, rub(it.price)),
      link ? h("a", { class: "shop-link", href: link.url, target: "_blank", rel: "noopener noreferrer", "aria-label": `Найти в ${link.shop}: ${it.name}` },
        `в ${link.shop}`, icon("external", { size: 14 })) : null);
  })),
  h("p", { class: "buylist__note" }, `Цены${asOf} — ориентир, у продавца могут отличаться. Не хочется возиться со сборкой — оставь заявку, соберу я.`),
  h("button", {
    class: "btn btn--sm",
    type: "button",
    onClick: () => copyText(text).then(() => toast("Список скопирован"), () => toast("Не получилось скопировать: выдели список вручную.", { tone: "bad" })),
  }, icon("copy", { size: 16 }), "Скопировать список"));
}

function issuesPanel(res) {
  const list = res.issues.filter((i) => i.level !== "info" && i.code !== "BUDGET_OVER");
  if (!list.length) return null;
  return h("section", { class: "panel issues", "aria-labelledby": "iss-title" },
    h("h2", { class: "panel__title", id: "iss-title" }, "Что проверить"),
    h("ul", { class: "issues__list" },
      list.map((i) => h("li", { class: ["issue", `issue--${i.level}`] },
        h("span", { class: "issue__icon", "aria-hidden": "true" }, icon(LEVEL_ICON[i.level], { size: 18 })),
        h("div", { class: "issue__body" },
          h("p", { class: "issue__title" }, h("span", { class: "visually-hidden" }, `${LEVEL_LABEL[i.level]}: `), i.title),
          // Ошибки и предупреждения читать нужно сразу; советы — по желанию, их текст под «Подробнее».
          i.text && i.level === "tip"
            ? h("details", { class: "issue__more" }, h("summary", null, "Подробнее"), h("p", { class: "issue__text" }, i.text))
            : i.text ? h("p", { class: "issue__text" }, i.text) : null,
          i.fix
            ? h("button", { class: "btn btn--sm issue__fix", type: "button", onClick: () => openPart(i.fix) },
              icon(PART_ICON[i.fix], { size: 16 }), `Выбрать ${PART_ACCUSATIVE[i.fix]}`)
            : null)))));
}

// ---------------------------------------------------------------- «Собрать за меня»

const dateOfPrices = () => {
  const asOf = store.get("catalog")?.meta?.pricesAsOf;
  return asOf ? date(asOf) : "сегодня";
};

function openAutoBuild() {
  const cat = store.get("catalog");
  let goal = store.get("goal");
  let platform = "any";
  // Бюджет, который человек ввёл сам, не трогаем; пока не вводил — подставляем минимум под задачу.
  let budgetTouched = Boolean(store.get("budget"));
  const goals = choiceGroup({
    label: "Задача",
    value: goal,
    options: GOAL_LIST.map((g) => ({ id: g.id, label: g.title, icon: GOAL_ICON[g.id] })),
    onChange: (v) => {
      goal = v;
      syncFloor();
    },
  });
  const platforms = choiceGroup({
    label: "Платформа",
    value: platform,
    options: [{ id: "any", label: "Не важно" }, { id: "amd", label: "AMD" }, { id: "intel", label: "Intel" }],
    onChange: (v) => {
      platform = v;
      syncFloor();
    },
  });
  const budget = h("input", { class: "input", id: "ab-budget", type: "number", inputmode: "numeric", min: 0, step: 5000, value: store.get("budget") || 100000, "aria-describedby": "ab-floor" });
  budget.addEventListener("input", () => {
    budgetTouched = true;
  });
  const floorHint = h("p", { class: "field__hint autobuild__floor", id: "ab-floor" });
  const out = h("div", { class: "autobuild__out", "aria-live": "polite" });

  /** Сколько нужно минимум под задачу: подсказка под бюджетом и бюджет по умолчанию. */
  function syncFloor() {
    const f = budgetFloor(cat, { goal, platform });
    const g = getGoal(goal);
    floorHint.textContent = f.forGoal
      ? `Под «${g.title}» сборка, которая тянет задачу, — от ${rub(f.forGoal)}${f.min && f.min < f.forGoal ? `, самая дешёвая совместимая — от ${rub(f.min)}` : ""}. Цены на ${dateOfPrices()}.`
      : f.min ? `Самая дешёвая совместимая сборка под «${g.title}» — от ${rub(f.min)}.` : "";
    if (!budgetTouched && f.suggest) budget.value = String(f.suggest);
  }

  function retryWith(sum) {
    budget.value = String(sum);
    budgetTouched = true;
    run();
  }

  function run() {
    const b = Math.max(0, Math.round(Number(budget.value) || 0));
    const r = autoBuild(cat, { goal, budget: b, platform });
    if (r.error) {
      mount(out, h("div", { class: "autobuild__fail" },
        h("p", { class: "form-error" }, r.error),
        r.suggest
          ? h("button", { class: "btn btn--sm", type: "button", onClick: () => retryWith(r.suggest) }, icon("sparkle", { size: 18 }), `Подобрать за ${rub(r.suggest)}`)
          : h("p", { class: "muted small" }, "Попробуй увеличить бюджет или выбрать «Не важно» в платформе.")));
      return;
    }
    const sel = resolvePick(cat, r.pick);
    const g = getGoal(goal);
    const est = r.estimate;
    mount(out,
      h("div", { class: "autobuild__result" },
        h("ul", { class: "autobuild__list" }, PART_TYPES.filter((t) => sel[t]).map((t) => h("li", null,
          h("span", { class: "autobuild__icon", "aria-hidden": "true" }, icon(PART_ICON[t], { size: 20 })),
          h("span", { class: "autobuild__name" }, h("span", { class: "autobuild__type" }, PART_TITLES[t]), sel[t].name),
          h("span", { class: "autobuild__price" }, rub(sel[t].price))))),
        h("div", { class: "autobuild__summary" },
          h("p", { class: "autobuild__total" }, h("span", null, "Итого"), h("b", { class: "display" }, rub(r.total))),
          g.kind === "games" && est.games.length
            ? h("p", { class: "autobuild__fps" }, h("b", { class: "display" }, fps(est.score)), ` кадров в среднем, «${g.title}»`)
            : h("p", { class: "autobuild__fps" }, h("b", null, VERDICT_TEXT[est.verdict]), ` для задачи «${g.title}»`),
          h("ul", { class: "autobuild__why" }, r.reasons.map((x) => h("li", null, x))),
          r.suggest
            ? h("button", { class: "btn btn--sm autobuild__more", type: "button", onClick: () => retryWith(r.suggest) }, icon("sparkle", { size: 18 }), `Подобрать за ${rub(r.suggest)}, чтобы тянула задачу`)
            : null,
          h("p", { class: "xsmall muted" },
            `Проверено ${r.tried.combos} ${plural(r.tried.combos, ["сочетание", "сочетания", "сочетаний"])} процессора и видеокарты, в бюджет поместились ${r.tried.inBudget}.`),
          h("button", {
            class: "btn btn--primary btn--block",
            type: "button",
            onClick: () => {
              const before = store.get("pick");
              store.set({ pick: { ...emptyPick(), ...r.pick }, goal, budget: b, allowNoGpu: !r.pick.gpu });
              dlg.close();
              toast("Сборка в корпусе. Любую деталь можно заменить.", { action: { label: "Вернуть мою", onClick: () => store.set({ pick: before }) } });
            },
          }, "Взять эту сборку"))));
  }

  const dlg = h("dialog", { class: "dialog dialog--wide autobuild", "aria-labelledby": "ab-title" },
    h("header", { class: "dialog__head" },
      h("h2", { id: "ab-title" }, "Собрать за меня"),
      h("button", { class: "icon-btn", type: "button", "aria-label": "Закрыть", onClick: () => dlg.close() }, icon("close"))),
    h("div", { class: "dialog__body stack" },
      h("p", { class: "muted" }, "Переберу все пары «процессор и видеокарта» из каталога, к каждой подберу остальное по правилам совместимости и выберу самую быструю сборку, которая влезает в бюджет."),
      h("div", { class: "field" }, h("span", { class: "field__label" }, "Задача"), goals.node),
      h("div", { class: "autobuild__row" },
        h("div", { class: "field" }, h("label", { class: "field__label", for: "ab-budget" }, "Бюджет, ₽"), budget),
        h("div", { class: "field" }, h("span", { class: "field__label" }, "Платформа"), platforms.node),
        h("button", { class: "btn btn--primary autobuild__go", type: "button", onClick: run }, icon("sparkle", { size: 20 }), "Подобрать")),
      floorHint,
      out));
  syncFloor();
  dlg.addEventListener("close", () => dlg.remove());
  budget.addEventListener("keydown", (e) => {
    if (e.key === "Enter") run();
  });
  document.body.append(dlg);
  dlg.showModal();
}

// ---------------------------------------------------------------- прошлая сборка

const hasParts = (pick) => Object.values(pick || {}).some(Boolean);

/** Убрать текущую сборку в «Прошлую сборку»; корпус пуст. */
function archiveBuild() {
  const pick = store.get("pick");
  if (!hasParts(pick)) return null;
  store.set({ lastBuild: { pick, goal: store.get("goal"), budget: store.get("budget"), allowNoGpu: store.get("allowNoGpu") }, pick: emptyPick() });
  return pick;
}

function restoreBuild() {
  const cat = store.get("catalog");
  const last = store.get("lastBuild");
  if (!last) return;
  // Деталь могли снять с продажи, пока сборка лежала: такие места остаются пустыми.
  const pick = Object.fromEntries(PART_TYPES.map((t) => [t, cat.get(t, last.pick?.[t]) ? last.pick[t] : ""]));
  store.set({ pick, goal: getGoal(last.goal).id, budget: Number(last.budget) || 0, allowNoGpu: Boolean(last.allowNoGpu) });
}

function lastBuildHint(cat, last) {
  const sel = resolvePick(cat, last?.pick);
  const names = ["cpu", "gpu"].map((t) => sel[t] && shortName(sel[t])).filter(Boolean);
  const total = PART_TYPES.reduce((s, t) => s + (sel[t]?.price || 0), 0);
  return [names.join(" + "), total ? rub(total) : ""].filter(Boolean).join(", ");
}

// ---------------------------------------------------------------- экран

export function renderBuilder() {
  // Пришли со стороны (или обновили страницу): корпус пустой, прошлая сборка — по кнопке.
  if (previousRoute()?.path !== "/build") archiveBuild();

  function handleAutoBuild() {
    const cat = store.get("catalog");
    const goal = store.get("goal");
    const currentBudget = store.get("budget");
    const floor = budgetFloor(cat, { goal }).forGoal || 70000;
    const targetBudget = currentBudget > 0 ? currentBudget : floor;
    const res = autoBuild(cat, { goal, budget: targetBudget, platform: "any" });
    if (res.pick) {
      // Как «Взять эту сборку» в «Собрать за меня»: собранное руками не пропадает молча — его возвращает «Вернуть мою».
      const before = store.get("pick");
      store.set({ pick: { ...emptyPick(), ...res.pick }, budget: targetBudget, allowNoGpu: !res.pick.gpu });
      toast(`Собрал конфигурацию под задачу «${getGoal(goal).title}» на ${rub(res.total)}`,
        hasParts(before) ? { action: { label: "Вернуть мою", onClick: () => store.set({ pick: before }) } } : {});
    } else {
      openAutoBuild();
    }
  }

  const goalBox = goalPanel({ onAutoBuild: handleAutoBuild });
  const speechBox = h("div", { class: "builder__speech" });
  const status = h("p", { class: "visually-hidden", role: "status" });
  const caseBox = h("div", { class: "builder__case" });
  const priceBox = h("div", { class: "builder__price" });
  const forecastBox = h("div");
  const issuesBox = h("div");
  const ctaBox = h("div", { class: "builder__cta" });
  let lastStatus = null;
  let lastLine = "";

  const resetBtn = h("button", {
    class: "btn btn--sm btn--ghost",
    type: "button",
    title: "Очистить все выбранные детали",
    onClick: () => {
      archiveBuild();
    },
  }, icon("reset", { size: 16 }), "Очистить");
  const lastBtn = h("button", {
    class: "btn btn--sm btn--ghost",
    type: "button",
    onClick: () => {
      restoreBuild();
    },
  }, icon("clock", { size: 16 }), "Вернуть прошлую");

  function rerender() {
    const cat = store.get("catalog");
    const pick = store.get("pick");
    const goal = getGoal(store.get("goal"));
    const res = validateBuild(cat, pick, opts());
    const sel = resolvePick(cat, pick);
    const est = sel.cpu || sel.gpu ? estimate(cat, systemFromBuild(sel), goal.id) : null;
    const assembled = res.status === "ok" || res.status === "warn";
    const celebrate = assembled && (lastStatus === "incomplete" || lastStatus === "error");
    lastStatus = res.status;
    const chosen = PART_TYPES.filter((t) => sel[t]);
    const say = catSays(res, est, sel, goal);

    goalBox.sync();
    const last = store.get("lastBuild");
    const canRestore = !chosen.length && Boolean(last && hasParts(last.pick));
    resetBtn.hidden = !chosen.length;
    lastBtn.hidden = !canRestore;
    lastBtn.title = canRestore ? `Вернуть: ${lastBuildHint(cat, last)}` : "";
    mount(speechBox, speech({ mood: say.mood, lines: say.lines, compact: true }));
    if (say.lines[0] !== lastLine) {
      lastLine = say.lines[0];
      status.textContent = say.lines.filter(Boolean).join(" ");
    }
    mount(caseBox, caseView({ slots: slotsFor(res, sel), status: res.status, celebrate, label: "Корпус: нажми на место, чтобы выбрать деталь" }));
    mount(priceBox, pricePanel(res));
    mount(forecastBox, forecastPanel(res, est, sel, goal));
    mount(issuesBox, issuesPanel(res));
    mount(ctaBox,
      h("button", {
        class: "btn btn--primary btn--lg btn--block",
        type: "button",
        disabled: !chosen.length,
        onClick: () => openRequestDialog({
          payload: { kind: "build", goal: goal.id, budget: store.get("budget"), build: pick },
          summary: { title: `Сборка: ${goal.title}`, items: chosen.map((t) => ({ name: `${PART_TITLES[t]}: ${sel[t].name}`, price: sel[t].price })), total: res.total },
        }),
      }, "Оставить заявку на сборку"),
      h("p", { class: "builder__cta-note" }, !chosen.length
        ? "Выбери хотя бы одну деталь, и заявку можно будет отправить."
        : res.status === "error"
          ? "Можно отправить и с ошибками: подскажу, что заменить."
          : res.status === "incomplete"
            ? "Можно отправить и недособранной: недостающее подберу сам."
            : "Проверю наличие и свяжусь с тобой."),
      buyList(sel, res, goal));
  }

  const root = h("section", { class: "builder" },
    h("header", { class: "screen-head" },
      h("div", { class: "screen-head__text" },
        h("h1", null, "Собираем новый компьютер")),
      h("div", { class: "row" },
        resetBtn,
        lastBtn)),
    h("div", { class: "builder__layout" },
      h("div", { class: "builder__stage" }, speechBox, caseBox),
      h("aside", { class: "builder__side", "aria-label": "Итог и проверка" },
        goalBox.node,
        priceBox,
        forecastBox,
        issuesBox,
        ctaBox)),
    status);

  rerender();
  const off = store.on((patch) => {
    if (["pick", "goal", "budget", "allowNoGpu", "prefs", "catalog", "lastBuild"].some((k) => k in patch)) rerender();
  });
  return { node: root, cleanup: off };
}
