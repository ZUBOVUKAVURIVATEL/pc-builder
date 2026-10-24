// Состояние приложения. Один объект, подписки по изменению, автосохранение нужных полей.
import { load, save } from "./storage.js";
import { emptyPick } from "../engine/validate.js";

const PERSISTED = ["pick", "goal", "budget", "allowNoGpu", "current", "upgradeText", "upgradeGoal", "upgradeBudget", "prefs", "lastBuild", "lastUpgrade"];

const defaults = {
  catalog: null,
  store: { storeName: "Подбор и сборка ПК", demoAccounts: false },
  // конструктор
  pick: emptyPick(),
  goal: "aaa1080",
  budget: 0,
  allowNoGpu: false,
  // апгрейд
  current: { cpu: "", gpu: "", ramGb: null, ramType: null, storage: null, psuW: null, chipset: null, board: null },
  upgradeText: "",
  upgradeGoal: "aaa1080",
  upgradeBudget: 40000,
  // «Прошлая сборка» и «Прошлый ПК»: что было до того, как человек зашёл в раздел заново
  lastBuild: null,
  lastUpgrade: null,
  // настройки
  prefs: { theme: "auto", memes: true },
  // кабинет
  user: null,
};

const state = { ...defaults };
for (const k of PERSISTED) {
  const v = load(k);
  if (v !== null && v !== undefined) state[k] = typeof defaults[k] === "object" && !Array.isArray(defaults[k]) && defaults[k] ? { ...defaults[k], ...v } : v;
}

const listeners = new Set();

export const store = {
  get: (k) => state[k],
  all: () => state,
  set(patch) {
    Object.assign(state, patch);
    for (const k of Object.keys(patch)) if (PERSISTED.includes(k)) save(k, state[k]);
    for (const fn of listeners) fn(patch, state);
  },
  /** Подписка; возвращает функцию отписки. */
  on(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  reset(keys) {
    const patch = {};
    for (const k of keys) patch[k] = typeof defaults[k] === "object" && defaults[k] ? structuredClone(defaults[k]) : defaults[k];
    store.set(patch);
  },
};
