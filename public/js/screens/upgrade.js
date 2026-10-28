// Апгрейд-советник. Кот спрашивает, что стоит сейчас, для чего компьютер и сколько не жалко,
// потом показывает узкое место и до трёх вариантов апгрейда с приростом «было → стало».
import { h, mount, debounce, reducedMotion, copyText } from "../core/dom.js";
import { store } from "../core/store.js";
import { navigate, previousRoute } from "../core/router.js";
import { parseHardware, HARDWARE_COMMAND } from "../engine/parse.js";
import { adviseUpgrade, budgetLadder } from "../engine/upgrade.js";
import { VERDICT_TEXT } from "../engine/perf.js";
import { GOAL_LIST, getGoal } from "../engine/goals.js";
import { PART_TITLES } from "../engine/constants.js";
import { rub, fps, plural } from "../engine/format.js";
import { shopLink } from "../engine/shops.js";
import { speech } from "../ui/speech.js";
import { caseView } from "../ui/caseView.js";
import { bars, compareBar, fpsExtras } from "../ui/bars.js";
import { icon, GOAL_ICON, PART_ICON } from "../ui/icons.js";
import { combo } from "../ui/combo.js";
import { choiceGroup } from "../ui/choiceGroup.js";
import { shortName } from "../ui/partInfo.js";
import { openRequestDialog } from "../ui/requestDialog.js";
import { toast } from "../ui/toast.js";

const STEPS = ["Что внутри", "Для чего", "Бюджет"];
const STORAGE = [
  { id: "hdd", label: "Жёсткий диск (HDD)" },
  { id: "sata", label: "SSD SATA" },
  { id: "nvme", label: "SSD NVMe (M.2)" },
];
const STORAGE_SHORT = { hdd: "Жёсткий диск", sata: "SSD SATA", nvme: "SSD NVMe" };
const EXAMPLE = "райзен 5 3600, 1660 супер, 16 гигов ддр4, ссд, бп 500, b450";
const BUDGETS = [15000, 25000, 40000, 60000, 100000];
const NOTE_ICON = { warn: "warn", tip: "info", info: "info" };
const KIND_WHAT = { gpu: "новую видеокарту", cpu: "новый процессор", platform: "новую платформу", combo: "новую видеокарту и платформу", ram: "память" };
const byName = (a, b) => a.name.localeCompare(b.name, "ru", { numeric: true });

const current = () => store.get("current");
const setCurrent = (patch) => store.set({ current: { ...current(), ...patch } });

/** Тип памяти по процессору и плате: что точно известно — то и ставим, иначе оставляем выбор человеку. */
function ramTypeFor(cpu, board, was) {
  if (board?.ddr) return board.ddr;
  if (cpu?.memTypes?.length === 1) return cpu.memTypes[0];
  if (cpu?.memTypes?.length && !cpu.memTypes.includes(was)) return null;
  return was || null;
}

/** Плата и чипсет другого сокета после смены процессора — уже не про этот компьютер. */
function consistent(cat, cur) {
  const cpu = cat.cpu(cur.cpu);
  const next = { ...cur };
  const board = cat.boardModel(next.board);
  if (board && cpu && board.socket !== cpu.socket) next.board = null;
  const ch = cat.chipset(next.chipset);
  if (ch && cpu && ch.socket !== cpu.socket) next.chipset = null;
  next.ramType = ramTypeFor(cpu, cat.boardModel(next.board), next.ramType);
  return next;
}

/** Убрать описанный ПК в «Прошлый ПК»; поля пустые. Задача и бюджет — настройки, их не трогаем. */
function archiveUpgrade() {
  const cur = current();
  if (!cur.cpu && !cur.gpu && !store.get("upgradeText")) return;
  store.set({ lastUpgrade: { current: cur, upgradeText: store.get("upgradeText"), upgradeGoal: store.get("upgradeGoal"), upgradeBudget: store.get("upgradeBudget") } });
  store.reset(["current", "upgradeText"]);
}

function restoreUpgrade() {
  const last = store.get("lastUpgrade");
  if (!last) return;
  store.set({
    current: { ...store.get("current"), ...last.current },
    upgradeText: last.upgradeText || "",
    upgradeGoal: getGoal(last.upgradeGoal).id,
    upgradeBudget: Number(last.upgradeBudget) || store.get("upgradeBudget"),
  });
}

/** Можно ли считать: нужен процессор и понятная графика. */
function hardwareProblem(cat, cur) {
  const cpu = cat.cpu(cur.cpu);
  if (!cpu) return "Выбери процессор: без него не посчитать.";
  if (!cur.gpu) return "Выбери видеокарту или «Встроенная графика».";
  if (cur.gpu === "igpu" && !cpu.igpu) return `У ${cpu.name} нет встроенной графики: выбери видеокарту.`;
  return null;
}

// ---------------------------------------------------------------- мастер: общее

function stepper(step) {
  return h("ol", { class: "stepper" },
    STEPS.map((title, i) => {
      const n = i + 1;
      const done = n < step;
      const inner = [h("span", { class: "stepper__num", "aria-hidden": "true" }, done ? icon("check", { size: 16 }) : String(n)), h("span", null, title)];
      return h("li", { class: ["stepper__item", n === step && "is-current", done && "is-done"], "aria-current": n === step ? "step" : null },
        done ? h("a", { class: "stepper__link", href: n === 1 ? "#/upgrade" : `#/upgrade?step=${n}` }, inner) : h("span", { class: "stepper__link" }, inner));
    }));
}

function wizardFrame(step, { mood, lines, body, next, back }) {
  return h("section", { class: "wizard" },
    h("header", { class: "screen-head wizard__head" },
      h("div", { class: "screen-head__text" },
        h("a", { class: "back-link", href: "#/" }, icon("arrowLeft", { size: 18 }), "На главную"),
        h("h1", null, "Прокачаем твой компьютер")),
      stepper(step)),
    h("div", { class: "wizard__talk" }, speech({ mood, lines, compact: true })),
    h("div", { class: "wizard__body" }, body),
    h("div", { class: "wizard__nav" },
      back ? h("a", { class: "btn btn--ghost", href: back }, icon("arrowLeft", { size: 18 }), "Назад") : h("span"),
      next));
}

// ---------------------------------------------------------------- шаг 1: железо

function stepHardware() {
  const cat = store.get("catalog");
  const cpuItems = [...cat.cpuAll].sort(byName).map((c) => ({
    id: c.id,
    label: c.name,
    hint: `${c.socket}, ${c.cores} ${plural(c.cores, ["ядро", "ядра", "ядер"])}, ${c.year}`,
  }));
  const gpuItems = [
    { id: "igpu", label: "Встроенная графика", hint: "без отдельной видеокарты" },
    ...[...cat.gpuModelList].sort(byName).map((m) => ({ id: m.id, label: m.name, hint: `${m.vram} ГБ, ${m.year}` })),
  ];
  // Платы из справочника — только под сокет процессора, если он уже выбран.
  const boardItems = (socket) => cat.boardModelList
    .filter((b) => !socket || b.socket === socket)
    .map((b) => ({ id: b.id, label: `${b.vendor} ${b.name}${b.revision ? ` (${b.revision})` : ""}`, hint: [b.chipset, b.ddr, b.formFactor].filter(Boolean).join(", ") }))
    .sort((a, b) => a.label.localeCompare(b.label, "ru", { numeric: true }));

  const recognized = h("div", { class: "parsed", "aria-live": "polite" });
  const lastPc = store.get("lastUpgrade");
  const lastPcName = lastPc ? [cat.cpu(lastPc.current?.cpu)?.name, lastPc.current?.gpu === "igpu" ? "встроенная графика" : cat.gpuModel(lastPc.current?.gpu)?.name].filter(Boolean).join(" + ") : "";
  const restoreBtn = h("button", {
    class: "btn btn--sm hw__restore",
    type: "button",
    title: lastPcName ? `Вернуть: ${lastPcName}` : null,
    onClick: () => {
      restoreUpgrade();
      navigate("/upgrade");
    },
  }, icon("clock", { size: 18 }), lastPcName ? `Прошлый ПК: ${lastPcName}` : "Прошлый ПК");
  const problem = h("p", { class: "wizard__problem", role: "status" });
  const nextBtn = h("button", { class: "btn btn--primary btn--lg", type: "button", onClick: () => navigate("/upgrade?step=2") }, "Дальше", icon("arrowRight", { size: 20 }));

  const cpu = combo({
    items: cpuItems,
    value: current().cpu || null,
    label: "Процессор",
    id: "upg-cpu",
    placeholder: "Например, 3600 или 10400",
    onChange: (id) => {
      const c = cat.cpu(id);
      const ch = cat.chipset(current().chipset);
      const b = cat.boardModel(current().board);
      const keepBoard = b && b.socket === c?.socket ? b : null;
      setCurrent({
        cpu: id,
        board: keepBoard?.id || null,
        ramType: ramTypeFor(c, keepBoard, current().ramType),
        chipset: ch && ch.socket === c?.socket ? ch.name : null,
      });
      sync();
    },
  });
  const gpu = combo({
    items: gpuItems,
    value: current().gpu || null,
    label: "Видеокарта",
    id: "upg-gpu",
    placeholder: "Например, 1660 super или rx 580",
    onChange: (id) => {
      setCurrent({ gpu: id });
      sync();
    },
  });

  const board = combo({
    items: boardItems(cat.cpu(current().cpu)?.socket),
    value: current().board || null,
    label: "Материнская плата",
    id: "upg-board",
    placeholder: "Например, b550m aorus elite",
    limit: 60,
    clearable: true,
    emptyText: "Такой платы нет в справочнике. Тогда укажи чипсет ниже — этого хватит.",
    onChange: (id) => {
      const b = cat.boardModel(id);
      const c = cat.cpu(current().cpu);
      setCurrent({
        board: id,
        chipset: b && cat.chipset(b.chipset) ? cat.chipset(b.chipset).name : current().chipset,
        ramType: ramTypeFor(c, b, current().ramType),
      });
      sync();
    },
  });

  const ramBox = h("div");
  const ramTypeBox = h("div");
  const psuBox = h("div");
  const storage = choiceGroup({
    label: "Системный диск",
    value: current().storage || "",
    options: [...STORAGE, { id: "", label: "Не знаю" }],
    onChange: (v) => setCurrent({ storage: v || null }),
  });
  const chipset = h("select", {
    class: "select",
    id: "upg-chipset",
    onChange: (e) => {
      const b = cat.boardModel(current().board);
      // Другой чипсет — значит, плата из справочника не та.
      setCurrent({ chipset: e.target.value || null, board: b && b.chipset === e.target.value ? b.id : null });
      sync();
    },
  });

  // Тип памяти ставится сам: у AM4 — DDR4, у AM5 — DDR5, на LGA1700 — по плате.
  // Выбирать руками нужно, только если процессор умеет оба типа, а плата неизвестна.
  function drawRamType() {
    const cur = current();
    const c = cat.cpu(cur.cpu);
    const b = cat.boardModel(cur.board);
    const allowed = b?.ddr ? [b.ddr] : c?.memTypes?.length ? c.memTypes : ["DDR4", "DDR5"];
    const group = choiceGroup({
      label: "Тип памяти",
      value: cur.ramType,
      // DDR3 показываем только старым платформам (AMD FX, Intel до 6-го поколения), чтобы не путать остальных.
      options: [...(allowed.includes("DDR3") ? ["DDR3"] : []), "DDR4", "DDR5"].map((t) => ({ id: t, label: t, disabled: !allowed.includes(t) })),
      onChange: (v) => setCurrent({ ramType: v }),
    });
    const hint = b?.ddr
      ? `По плате ${b.name}: ${b.ddr}.`
      : c?.memTypes?.length === 1
        ? `У ${c.name} бывает только ${c.memTypes[0]}.`
        : c ? "На этом сокете бывают платы и с DDR4, и с DDR5: выбери тип или укажи модель платы." : "";
    mount(ramTypeBox, group.node, hint ? h("span", { class: "field__hint" }, hint) : null);
  }

  function drawRam() {
    const v = current().ramGb;
    const sizes = [...new Set([8, 16, 24, 32, 48, 64, 96, v].filter(Boolean))].sort((a, b) => a - b);
    mount(ramBox, choiceGroup({
      label: "Объём памяти",
      value: v || "",
      options: [...sizes.map((x) => ({ id: x, label: `${x} ГБ` })), { id: "", label: "Не знаю" }],
      onChange: (x) => setCurrent({ ramGb: x || null }),
    }).node);
  }

  function drawPsu() {
    const v = current().psuW;
    const watts = [...new Set([400, 500, 600, 650, 750, 850, 1000, v].filter(Boolean))].sort((a, b) => a - b);
    mount(psuBox, choiceGroup({
      label: "Мощность блока питания",
      value: v || "",
      options: [...watts.map((x) => ({ id: x, label: `${x} Вт` })), { id: "", label: "Не знаю" }],
      onChange: (x) => setCurrent({ psuW: x || null }),
    }).node);
  }

  function drawChipsets() {
    const c = cat.cpu(current().cpu);
    const list = c ? [...cat.chipsets.values()].filter((x) => x.socket === c.socket) : [];
    mount(chipset,
      h("option", { value: "" }, c ? "Не знаю" : "Сначала выбери процессор"),
      list.map((x) => h("option", { value: x.name }, x.name)));
    chipset.value = current().chipset || "";
    chipset.disabled = !c;
  }

  function sync() {
    const cur = current();
    cpu.set(cur.cpu || null);
    gpu.set(cur.gpu || null);
    board.setItems(boardItems(cat.cpu(cur.cpu)?.socket));
    board.input.placeholder = cat.cpu(cur.cpu) && !boardItems(cat.cpu(cur.cpu).socket).length
      ? `Для ${cat.cpu(cur.cpu).socket} плат в справочнике нет — можно пропустить`
      : "Например, b550m aorus elite";
    board.set(cur.board || null);
    storage.set(cur.storage || "");
    drawRamType();
    drawRam();
    drawPsu();
    drawChipsets();
    const p = hardwareProblem(cat, cur);
    problem.textContent = p || "";
    nextBtn.disabled = Boolean(p);
    restoreBtn.hidden = !(lastPcName && !cur.cpu && !cur.gpu);
  }

  const text = h("textarea", {
    class: "textarea wizard__text",
    id: "upg-text",
    rows: 3,
    maxlength: 1500,
    placeholder: `Например: ${EXAMPLE}`,
    "aria-describedby": "upg-text-hint",
  });
  text.value = store.get("upgradeText") || "";

  function parseNow() {
    const value = text.value;
    store.set({ upgradeText: value });
    if (!value.trim()) {
      mount(recognized);
      return;
    }
    const p = parseHardware(cat, value);
    const patch = {};
    for (const k of ["cpu", "gpu", "ramGb", "ramType", "storage", "psuW", "chipset", "board"]) if (p[k] != null) patch[k] = p[k];
    if (patch.chipset && !cat.chipset(patch.chipset)) delete patch.chipset;
    store.set({ current: consistent(cat, { ...current(), ...patch }) });
    sync();
    if (p.fromCommand) showCommand(false);
    mount(recognized,
      p.found.length
        ? h("div", { class: "parsed__row" }, h("span", { class: "parsed__label" }, p.fromCommand ? "Понял из команды:" : "Понял:"), p.found.map((f) => h("span", { class: "tag tag--ok" }, icon("check", { size: 14 }), f.label)))
        : null,
      p.ramTypeFixed
        ? h("p", { class: "parsed__hint" }, `У ${p.ramTypeFixed.cpu} бывает только ${p.ramTypeFixed.to}, поэтому поставил ${p.ramTypeFixed.to} вместо ${p.ramTypeFixed.from}.`)
        : null,
      p.unknown.length
        ? h("div", { class: "parsed__row" }, h("span", { class: "parsed__label" }, "Не понял:"), p.unknown.map((u) => h("span", { class: "tag tag--warn" }, u)),
          h("span", { class: "parsed__hint" }, "Выбери это ниже вручную."))
        : null);
  }
  text.addEventListener("input", debounce(parseNow, 350));

  // Самый точный способ: одна команда в PowerShell. Результат она сама кладёт в буфер обмена.
  const copyLabel = h("span", null, "Скопировать команду");
  const copyBtn = h("button", {
    class: "btn btn--primary btn--sm",
    type: "button",
    onClick: () => copyText(HARDWARE_COMMAND).then(
      () => {
        copyLabel.textContent = "Скопировано";
        toast("Команда скопирована. Теперь открой терминал и вставь её.");
      },
      () => toast("Не получилось скопировать: выдели команду мышкой и нажми Ctrl + C.", { tone: "bad" })),
  }, icon("copy", { size: 18 }), copyLabel);
  const cmdBox = h("div", { class: "pscmd", id: "upg-cmd", hidden: true },
    h("ol", { class: "pscmd__steps" },
      h("li", null, "Скопируй команду кнопкой ниже."),
      h("li", null, "Нажми Win + X и открой «Терминал» (на Windows 10 — «Windows PowerShell»)."),
      h("li", null, "Вставь команду (Ctrl + V) и нажми Enter."),
      h("li", null, "Результат команда скопирует сама: вернись сюда и вставь его в поле выше.")),
    h("pre", { class: "pscmd__code", tabindex: "0", "aria-label": "Команда для PowerShell" }, h("code", null, HARDWARE_COMMAND)),
    h("div", { class: "row pscmd__actions" },
      copyBtn,
      h("span", { class: "field__hint" }, "Команда только читает названия деталей: ничего не меняет и никуда не отправляет.")));
  const cmdToggle = h("button", {
    class: "btn btn--sm",
    type: "button",
    "aria-expanded": "false",
    "aria-controls": "upg-cmd",
    onClick: () => showCommand(cmdBox.hidden),
  }, icon("terminal", { size: 18 }), "Узнать командой (Windows)");
  function showCommand(open) {
    cmdBox.hidden = !open;
    cmdToggle.setAttribute("aria-expanded", String(open));
  }

  const body = h("div", { class: "hw" },
    h("div", { class: "panel hw__text" },
      h("div", { class: "hw__text-head" },
        h("label", { class: "field__label", for: "upg-text" }, "Опиши своими словами"),
        restoreBtn),
      text,
      h("div", { class: "row hw__text-actions" },
        cmdToggle,
        h("button", {
          class: "btn btn--sm",
          type: "button",
          onClick: () => {
            text.value = EXAMPLE;
            parseNow();
          },
        }, "Подставить пример"),
        h("span", { class: "field__hint", id: "upg-text-hint" }, "Можно по-русски и с ошибками: «райзен», «гигов», «бп 500».")),
      cmdBox,
      recognized),
    h("div", { class: "panel hw__fields" },
      h("div", { class: "hw__grid" },
        h("div", { class: "field" }, h("label", { class: "field__label", for: "upg-cpu" }, "Процессор"), cpu.node),
        h("div", { class: "field" }, h("label", { class: "field__label", for: "upg-gpu" }, "Видеокарта"), gpu.node),
        h("div", { class: "field" }, h("span", { class: "field__label" }, "Оперативная память"), ramBox, ramTypeBox),
        h("div", { class: "field" }, h("span", { class: "field__label" }, "Системный диск"), storage.node),
        h("div", { class: "field" }, h("span", { class: "field__label" }, "Блок питания"), psuBox,
          h("span", { class: "field__hint" }, "Мощность написана на наклейке сбоку блока, рядом с буквой W.")),
        h("div", { class: "field" }, h("label", { class: "field__label", for: "upg-board" }, "Материнская плата"), board.node,
          h("span", { class: "field__hint" }, "Необязательно. По модели пойму чипсет и тип памяти. Название — на самой плате или в «Сведениях о системе».")),
        h("div", { class: "field" }, h("label", { class: "field__label", for: "upg-chipset" }, "Чипсет платы"), chipset,
          h("span", { class: "field__hint" }, "Если модель платы не знаешь. Помогает точнее посчитать шину видеокарты и предупредить про BIOS."))),
      h("details", { class: "hw__help" },
        h("summary", null, "Не знаешь, что внутри?"),
        h("ul", null,
          h("li", null, "Проще всего — кнопка «Узнать командой» вверху: команда соберёт всё сама, вместе с платой."),
          h("li", null, "Нажми Ctrl + Shift + Esc, вкладка «Производительность»: там процессор, память, диск и видеокарта."),
          h("li", null, "Или Win + R, набери dxdiag: процессор и память на первой вкладке, видеокарта на вкладке «Экран»."),
          h("li", null, "Блок питания можно не указывать: я предупрежу, если для апгрейда понадобится новый.")))));

  sync();
  if (text.value.trim()) parseNow();

  return wizardFrame(1, {
    mood: "hi",
    lines: ["Что у тебя сейчас стоит? Напиши как помнишь, а я разберу.", "Если что-то не узнаю, выбери ниже из списка."],
    body,
    next: h("div", { class: "wizard__next" }, problem, nextBtn),
  });
}

// ---------------------------------------------------------------- шаг 2: задача

function stepGoal() {
  if (hardwareProblem(store.get("catalog"), current())) {
    navigate("/upgrade");
    return h("div");
  }
  const tiles = choiceGroup({
    label: "Для чего компьютер",
    value: store.get("upgradeGoal"),
    className: "goal-tiles",
    itemClass: "goal-tile",
    options: GOAL_LIST.map((g) => ({ id: g.id, label: g.title })),
    render: (o) => {
      const g = getGoal(o.id);
      return [
        h("span", { class: "goal-tile__icon", "aria-hidden": "true" }, icon(GOAL_ICON[g.id], { size: 30 })),
        h("span", { class: "goal-tile__title" }, g.title),
        h("span", { class: "goal-tile__hint" }, g.hint),
      ];
    },
    onChange: (id) => store.set({ upgradeGoal: id }),
  });
  return wizardFrame(2, {
    mood: "think",
    lines: ["Для чего тебе компьютер? От этого зависит, что считать узким местом.", "Для игр важны кадры, для монтажа — ядра, для нейросетей — видеопамять."],
    body: tiles.node,
    back: "#/upgrade",
    next: h("a", { class: "btn btn--primary btn--lg", href: "#/upgrade?step=3" }, "Дальше", icon("arrowRight", { size: 20 })),
  });
}

// ---------------------------------------------------------------- шаг 3: бюджет

function stepBudget() {
  const cat = store.get("catalog");
  if (hardwareProblem(cat, current())) {
    navigate("/upgrade");
    return h("div");
  }
  // Ступеньки бюджета считаем по каталогу для этого ПК и задачи: «за 43 000 ₽ — +57%».
  const goal = getGoal(store.get("upgradeGoal"));
  const ladder = budgetLadder(cat, current(), { goal: goal.id });
  const steps = ladder.steps.length ? ladder.steps : BUDGETS.map((b) => ({ budget: b, gain: null }));
  // Бюджет по умолчанию (40 000) после новых цен часто ниже любого заметного апгрейда — тогда ставим первую ступеньку.
  // Выбранное человеком не трогаем.
  if (ladder.steps.length && store.get("upgradeBudget") === 40000 && ladder.steps[0].budget > 40000) {
    store.set({ upgradeBudget: ladder.steps[0].budget });
  }
  const MIN = 5000;
  const MAX = ladder.max;
  const presetValues = steps.map((s) => s.budget);
  const big = h("output", { class: "budget-big display", for: "upg-budget" });
  const range = h("input", { class: "range", type: "range", id: "upg-budget", min: MIN, max: MAX, step: 1000, "aria-label": "Бюджет на апгрейд" });
  const presets = choiceGroup({
    label: "Быстрый выбор бюджета",
    value: store.get("upgradeBudget"),
    options: [...steps.map((s) => ({ id: s.budget, label: rub(s.budget), gain: s.gain, fps: s.fps })), { id: 0, label: "Не ограничен", gain: null }],
    render: (o) => [h("span", null, o.label), o.gain != null ? h("span", { class: "ladder__gain" }, ladder.framesMode ? `→ ${fps(o.fps)} к/с` : `+${Math.round(o.gain * 100)}%`) : null],
    onChange: (b) => {
      store.set({ upgradeBudget: b });
      sync();
    },
  });
  range.addEventListener("input", () => {
    store.set({ upgradeBudget: Number(range.value) });
    sync();
  });

  function sync() {
    const b = store.get("upgradeBudget");
    big.textContent = b ? rub(b) : "Без ограничений";
    if (b) range.value = String(Math.min(b, MAX));
    range.style.setProperty("--fill", `${b ? Math.min(100, ((b - MIN) / (MAX - MIN)) * 100) : 100}%`);
    presets.set(presetValues.includes(b) || b === 0 ? b : null);
  }
  sync();

  return wizardFrame(3, {
    mood: "money",
    lines: ["Сколько готов потратить? Покажу лучшее, что влезает в эту сумму.", "А если чуть-чуть не хватает до заметно лучшего варианта, тоже скажу."],
    body: h("div", { class: "panel budget-step" },
      big,
      range,
      h("div", { class: "budget-step__scale", "aria-hidden": "true" }, h("span", null, rub(MIN)), h("span", null, rub(MAX))),
      ladder.steps.length
        ? h("p", { class: "budget-step__hint" }, ladder.framesMode
          ? `На кнопках — сколько кадров будет с лучшим апгрейдом в эту сумму для твоего ПК в задаче «${goal.title}».`
          : `На кнопках — сколько прибавит лучший апгрейд в эту сумму для твоего ПК в задаче «${goal.title}».`)
        : null,
      presets.node),
    back: "#/upgrade?step=2",
    next: h("a", { class: "btn btn--primary btn--lg", href: "#/upgrade/result" }, icon("sparkle", { size: 20 }), "Показать, что улучшить"),
  });
}

export function renderUpgrade(route) {
  const step = Number(route?.query?.get("step")) || 1;
  // Пришли со стороны (или обновили страницу на первом шаге): начинаем с чистого листа.
  if (step === 1 && !previousRoute()?.path.startsWith("/upgrade")) archiveUpgrade();
  if (step === 2) return stepGoal();
  if (step === 3) return stepBudget();
  return stepHardware();
}

// ---------------------------------------------------------------- результат

/** Слоты корпуса для системы «как есть» или «после апгрейда». */
function systemSlots(sys, { bottleneck = null, fresh = {} } = {}) {
  const focusKey = { gpu: "gpu", vram: "gpu", cpu: "cpu", ram: "ram", storage: "storage", psu: "psu" }[bottleneck] || null;
  const slot = (type, title, name, meta, img) => {
    const isNew = Boolean(fresh[type]);
    const it = fresh[type];
    return {
      title,
      name: isNew ? shortName(it) : name,
      meta: isNew ? (name ? `было: ${name}` : "новая") : meta,
      img: isNew ? it.img : img,
      state: isNew ? "new" : type === focusKey ? "focus" : name ? "ok" : "empty",
    };
  };
  const gpuName = sys.gpu ? sys.gpu.name : sys.cpu?.igpu ? "Встроенная графика" : "";
  return {
    cpu: slot("cpu", "Процессор", sys.cpu?.name || "", sys.cpu?.socket || "", sys.cpu?.img),
    cooler: slot("cooler", "Кулер", "Свой кулер", "", null),
    ram: slot("ram", "Память", sys.ramGb ? `${sys.ramGb} ГБ ${sys.ramType || ""}`.trim() : "Не указана", "", null),
    gpu: slot("gpu", "Видеокарта", gpuName, sys.gpu ? `${sys.gpu.vram} ГБ видеопамяти` : "", null),
    motherboard: slot("motherboard", "Плата", sys.boardModel ? `${sys.boardModel.vendor} ${sys.boardModel.name}` : sys.chipset ? `на чипсете ${sys.chipset.name}` : "Не указана", sys.boardModel?.ddr || "", null),
    psu: slot("psu", "Блок питания", sys.psuW ? `${sys.psuW} Вт` : "Не указан", "", null),
    storage: slot("storage", "Диск", STORAGE_SHORT[sys.storage] || "Не указан", "", null),
  };
}

function gainLine(goal, now, est) {
  return goal.kind === "games" && est.games.length
    ? `${fps(now.score)} → ${fps(est.score)} кадров`
    : `${VERDICT_TEXT[now.verdict]} → ${VERDICT_TEXT[est.verdict].toLowerCase()}`;
}

function catVerdict(r) {
  const { goal, now } = r;
  const lines = [];
  lines.push(goal.kind === "games" && now.games.length
    ? `Сейчас в «${goal.title}» в среднем ${fps(now.score)} кадров при цели ${goal.targetFps}: ${VERDICT_TEXT[now.verdict].toLowerCase()}.`
    : `Для задачи «${goal.title}» сейчас: ${VERDICT_TEXT[now.verdict].toLowerCase()}.`);
  if (now.bottleneck) lines.push(now.bottleneck.text);
  else if (now.imbalance) lines.push(now.imbalance.text);
  const best = r.picks[0]?.option;
  let mood = "think";
  if (r.enough) {
    // Отзыв тестера 28.10: с 4080 Super сайт советовал апгрейд за 320 тысяч ради +20 %. Честный ответ — «не нужно».
    mood = "wow";
    lines.push(r.picks.length
      ? "Тратиться не нужно: апгрейд сейчас не окупается. Если всё же хочется прибавить — варианты ниже."
      : "Тратиться не нужно: компьютер и так справляется с запасом.");
  } else if (best) {
    mood = best.gain >= 0.5 ? "wow" : "happy";
    const what = best.kind === "combo" && !best.items.some((i) => i.type === "motherboard") ? "новую видеокарту и процессор" : KIND_WHAT[best.kind] || "апгрейд";
    lines.push(`Лучше всего вложиться в ${what}: ${gainLine(goal, now, best.est)} за ${rub(best.price)}.`);
  } else if (r.nearest) {
    mood = "money";
    lines.push(`В ${rub(r.budget)} заметного апгрейда нет. Ближайший стоит ${rub(r.nearest.price)}.`);
  } else if (now.verdict === "great") {
    mood = "wow";
    lines.push("Тратиться не нужно: компьютер и так справляется с запасом.");
  } else {
    mood = "sad";
    lines.push("В этих рамках заметно ускорить компьютер не получится. Посмотри на потолок платформы ниже.");
  }
  return { mood, lines };
}

function requestFor(r, option, label) {
  const cur = current();
  openRequestDialog({
    payload: {
      kind: "upgrade",
      goal: r.goal.id,
      budget: r.budget,
      current: { cpu: cur.cpu, gpu: cur.gpu, ramGb: cur.ramGb, ramType: cur.ramType, storage: cur.storage, psuW: cur.psuW, chipset: cur.chipset, board: cur.board || null },
      choice: { items: option.items.map((it) => ({ type: it.type, id: it.id })) },
    },
    summary: {
      title: `Апгрейд: ${label}`,
      items: option.items.map((it) => ({ name: `${PART_TITLES[it.type]}: ${it.name}`, price: it.price })),
      total: option.price,
    },
  });
}

function itemsList(items) {
  const source = store.get("catalog")?.meta?.pricesSource;
  return h("ul", { class: "offer__items" }, items.map((it) => {
    const link = shopLink(it, source);
    return h("li", null,
      h("span", { class: "offer__thumb" }, it.img ? h("img", { src: it.img, alt: "", loading: "lazy" }) : icon(PART_ICON[it.type], { size: 22 })),
      h("span", { class: "offer__name" }, h("span", { class: "offer__type" }, PART_TITLES[it.type]), it.name,
        link ? h("a", { class: "shop-link", href: link.url, target: "_blank", rel: "noopener noreferrer", "aria-label": `Найти в ${link.shop}: ${it.name}` },
          `в ${link.shop}`, icon("external", { size: 14 })) : null),
      h("span", { class: "offer__price" }, rub(it.price)));
  }));
}

function notesList(notes) {
  if (!notes?.length) return null;
  return h("ul", { class: "offer__notes" }, notes.map((n) => h("li", { class: `offer__note offer__note--${n.level}` },
    icon(NOTE_ICON[n.level] || "info", { size: 16 }), h("span", null, n.text))));
}

function offerCard(r, pick, { selected, onTry }) {
  const o = pick.option;
  const games = r.goal.kind === "games" && o.est.games.length;
  return h("article", { class: ["offer", selected && "is-selected"], "aria-label": pick.label },
    h("header", { class: "offer__head" },
      h("p", { class: "offer__label" }, pick.label),
      h("p", { class: "offer__why" }, `${pick.why[0].toUpperCase()}${pick.why.slice(1)}`)),
    h("div", { class: "offer__gain" },
      h("b", { class: "display" }, r.framesMode ? fps(o.est.score) : `+${Math.round(o.gain * 100)}%`),
      h("span", null, r.framesMode ? `кадров вместо ${fps(r.now.score)}` : games ? "к кадрам" : "к скорости")),
    games
      ? compareBar({ label: "Кадры в среднем", before: r.now.score, after: o.est.score, format: (v) => fps(v) })
      : compareBar({ label: "Производительность", before: 100, after: 100 * (1 + o.gain), format: (v) => `${Math.round(v)}%` }),
    itemsList(o.items),
    h("p", { class: "offer__total" }, h("span", null, "Итого"), h("b", { class: "display" }, rub(o.price))),
    Number.isFinite(o.perPercent) && !r.framesMode ? h("p", { class: "offer__per" }, `${rub(o.perPercent)} за каждый +1%`) : null,
    notesList(o.notes),
    h("div", { class: "offer__actions" },
      h("button", { class: "btn", type: "button", "aria-pressed": String(selected), onClick: onTry }, icon("case", { size: 18 }), selected ? "Примерено" : "Примерить"),
      h("button", { class: "btn btn--primary", type: "button", onClick: () => requestFor(r, o, pick.label) }, "Хочу этот вариант")));
}

function perfPanel(r, view) {
  const est = view.option ? view.option.est : r.now;
  const games = r.goal.kind === "games" && est.games.length;
  return h("section", { class: "panel forecast", "aria-labelledby": "up-perf" },
    h("h2", { class: "panel__title", id: "up-perf" }, view.option ? `С апгрейдом: ${r.goal.title}` : `Сейчас: ${r.goal.title}`),
    games
      ? h("ul", { class: "fps-list" }, est.games.map((g, i) => h("li", { class: "fps-list__item" },
        h("span", { class: "fps-list__game" }, g.name),
        h("span", { class: "fps-list__val" }, h("b", { class: "display" }, fps(g.fps)), h("span", null, "к/с")),
        view.option ? h("span", { class: "fps-list__was" }, `было ${fps(r.now.games[i]?.fps)}`) : null)))
      : h("p", { class: "verdict-chip" }, VERDICT_TEXT[est.verdict]),
    games ? fpsExtras(est, view.option ? r.now : null) : null,
    bars(est.bars, { bottleneck: est.bottleneck?.key }),
    h("p", { class: "forecast__note" }, "Это прогноз по модели, а не замер: в отдельной игре реальные кадры могут отличаться примерно на 30%."));
}

export function renderUpgradeResult() {
  const cat = store.get("catalog");
  const cur = current();
  if (hardwareProblem(cat, cur)) {
    navigate("/upgrade");
    return h("div");
  }
  const r = adviseUpgrade(cat, cur, { goal: store.get("upgradeGoal"), budget: store.get("upgradeBudget") });
  if (r.error) {
    navigate("/upgrade");
    return h("div");
  }

  const view = { option: null, label: "" };
  const stage = h("div", { class: "result__stage" });
  const perfBox = h("div");
  const offersBox = h("div", { class: "offers" });
  const say = catVerdict(r);

  const toggle = choiceGroup({
    label: "Что показать в корпусе",
    value: "now",
    className: "segmented",
    itemClass: "segmented__item",
    options: [{ id: "now", label: "Сейчас" }, { id: "after", label: "С апгрейдом" }],
    onChange: (v) => {
      if (v === "after" && !view.option && r.picks[0]) {
        view.option = r.picks[0].option;
        view.label = r.picks[0].label;
      }
      if (v === "now") view.option = null;
      draw();
    },
  });

  function draw() {
    const fresh = {};
    for (const it of view.option?.items || []) fresh[it.type] = it;
    const est = view.option ? view.option.est : r.now;
    toggle.set(view.option ? "after" : "now");
    mount(stage,
      h("div", { class: "result__case-head" },
        h("h2", { class: "result__case-title" }, view.option ? `Твой ПК с вариантом «${view.label}»` : "Твой ПК сейчас"),
        r.picks.length ? toggle.node : null),
      caseView({
        // Названия берём из текущей системы: новые детали встают поверх, а в подписи видно, что было.
        slots: systemSlots(r.system, { bottleneck: est.bottleneck?.key, fresh }),
        status: view.option ? "ok" : "incomplete",
        interactive: false,
        label: view.option ? "Компьютер после апгрейда" : "Компьютер сейчас",
      }));
    mount(perfBox, perfPanel(r, view));
    mount(offersBox, r.picks.map((p) => offerCard(r, p, {
      selected: view.option?.id === p.option.id,
      onTry: () => {
        view.option = view.option?.id === p.option.id ? null : p.option;
        view.label = p.label;
        draw();
        stage.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "start" });
      },
    })));
  }

  const extras = [];
  for (const q of r.quickFixes) {
    extras.push(h("section", { class: "panel extra" },
      h("p", { class: "extra__kicker" }, "Быстро и заметно"),
      h("h3", null, q.title),
      h("p", { class: "extra__text" }, q.text),
      itemsList(q.items),
      h("button", { class: "btn btn--primary btn--sm", type: "button", onClick: () => requestFor(r, { items: q.items, price: q.price }, q.title) }, `Хочу за ${rub(q.price)}`)));
  }
  if (r.nearest) {
    const n = r.nearest;
    const need = Math.ceil(n.price / 1000) * 1000;
    extras.push(h("section", { class: "panel extra extra--nearest" },
      h("p", { class: "extra__kicker" }, "Чуть дороже бюджета"),
      h("h3", null, r.framesMode ? `${n.title}: ${gainLine(r.goal, r.now, n.est)}` : `${n.title}: +${Math.round(n.gain * 100)}%`),
      h("p", { class: "extra__text" }, `${gainLine(r.goal, r.now, n.est)} за ${rub(n.price)}. Это на ${rub(n.price - r.budget)} больше, чем ты указал.`),
      itemsList(n.items),
      h("button", {
        class: "btn btn--sm",
        type: "button",
        onClick: () => {
          store.set({ upgradeBudget: need });
          navigate("/upgrade/result");
        },
      }, `Посчитать с бюджетом ${rub(need)}`)));
  }
  if (r.ceiling) {
    const c = r.ceiling;
    extras.push(h("section", { class: "panel extra extra--ceiling" },
      h("p", { class: "extra__kicker" }, `Потолок платформы ${c.socket}`),
      c.reached
        ? h("h3", null, "Твой процессор уже почти самый быстрый для этого сокета")
        : h("h3", null, `Самый быстрый для игр на ${c.socket}: ${c.top.name} — процессор быстрее на ${Math.round(c.gain * 100)}%`),
      !c.reached && c.fpsGain != null
        ? h("p", { class: "extra__text" }, c.fpsGain < 0.05
          ? "Тебе сейчас это почти ничего не даст: кадры упираются не в процессор."
          : `Тебе это даст около +${Math.round(c.fpsGain * 100)}% к кадрам${c.fpsGain < c.gain * 0.6 ? ": дальше упор не в процессор" : ""}.`)
        : null,
      h("p", { class: "extra__text" },
        r.socketNote || "",
        c.sold && !c.reached && c.sold.id !== c.top.id
          ? c.sold.gameIndex >= c.top.gameIndex * 0.97
            ? ` В продаже есть ${c.sold.name}: в играх почти то же самое.`
            : ` Из того, что сейчас продаётся, самый быстрый на этом сокете — ${c.sold.name}.`
          : "")));
  }

  draw();

  const budgetText = r.budget ? `до ${rub(r.budget)}` : "без ограничения бюджета";
  return h("section", { class: "result" },
    h("header", { class: "screen-head" },
      h("div", { class: "screen-head__text" },
        h("a", { class: "back-link", href: "#/upgrade" }, icon("arrowLeft", { size: 18 }), "Изменить данные"),
        h("h1", null, "Что улучшить"),
        h("p", { class: "screen-head__lead" }, `${r.goal.title}, ${budgetText}.`))),
    h("div", { class: "result__talk" }, speech({ mood: say.mood, lines: say.lines, compact: true })),
    h("div", { class: "result__layout" }, stage, perfBox),
    r.picks.length
      ? h("section", { class: "result__offers", "aria-labelledby": "offers-title" },
        h("h2", { id: "offers-title" }, `Варианты ${budgetText}`),
        h("p", { class: "muted" }, `Перебрал ${r.allOptions} ${plural(r.allOptions, ["вариант", "варианта", "вариантов"])} и оставил лучшие: дороже — только если заметно сильнее. Всё, что не меняем, остаётся твоим.`),
        r.enough
          ? h("details", { class: "offers-more" },
            h("summary", { class: "btn btn--sm" }, `Если всё же хочется прибавить — ${r.picks.length} ${plural(r.picks.length, ["вариант", "варианта", "вариантов"])}`),
            offersBox)
          : offersBox)
      : null,
    extras.length ? h("div", { class: "extras" }, extras) : null);
}
