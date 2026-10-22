// Демо-заявки, чтобы на защите кабинет и отчёты не были пустыми.
//   npm run demo:seed
// Заявки считаются тем же движком, что и настоящие. Имена и контакты вымышленные.
import path from "node:path";
import { openShop } from "../server/lib/shop.js";
import { loadCatalog } from "../server/lib/catalog.js";
import { PROJECT_ROOT, run } from "../server/lib/sqlite.js";
import { adviseUpgrade } from "../public/js/engine/upgrade.js";
import { autoBuild } from "../public/js/engine/autobuild.js";
import { summarizeBuild, summarizeUpgrade } from "../public/js/engine/summary.js";

// Сервер держит базу магазина в памяти и при следующем сохранении перезапишет файл.
// Поэтому менять базу из консоли можно только при остановленном сервере.
async function ensureServerStopped() {
  const port = Number(process.env.PORT) || 3000;
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(500) });
    if (res.ok) {
      console.log(`Похоже, сервер запущен (порт ${port}). Остановите его (Ctrl+C) и повторите команду.`);
      process.exit(1);
    }
  } catch {
    /* сервер не отвечает — можно работать с базой */
  }
}
await ensureServerStopped();

const shop = await openShop(process.env.PCB_SHOP_DB || path.join(PROJECT_ROOT, "server/data/shop.db"));
const cat = await loadCatalog(path.join(PROJECT_ROOT, "public/data/pcparts.db"));

if (process.argv.includes("--reset")) {
  shop.db.exec("DELETE FROM request_events; DELETE FROM requests;");
  shop.persist();
}

const PEOPLE = [
  ["Артём", "artem"], ["Дарья", "dasha"], ["Илья", "ilya"], ["Ксения", "ksu"], ["Максим", "max"], ["Полина", "polly"],
  ["Тимур", "timur"], ["Алина", "alina"], ["Егор", "egor"], ["Вероника", "nika"], ["Никита", "nikita"], ["Софья", "sonya"],
  ["Глеб", "gleb"], ["Ева", "eva"], ["Роман", "roma"], ["Мирон", "miron"], ["Ульяна", "ulya"], ["Данил", "danil"],
  ["Ярослава", "yara"], ["Кирилл", "kirill"], ["Лев", "lev"], ["Майя", "maya"], ["Савелий", "sava"], ["Арина", "arina"],
];
const UPGRADES = [
  { cpu: "cpu_5600", gpu: "gtx1660s", ramGb: 16, ramType: "DDR4", storage: "sata", psuW: 500, chipset: "B450", goal: "aaa1080", budget: 45000 },
  { cpu: "cpu_r5_2600", gpu: "gtx1060_6", ramGb: 16, ramType: "DDR4", storage: "hdd", psuW: 500, chipset: "B450", goal: "aaa1080", budget: 60000 },
  { cpu: "cpu_i5_10400f", gpu: "rtx2060", ramGb: 16, ramType: "DDR4", storage: "sata", psuW: 550, chipset: "B460", goal: "esports", budget: 35000 },
  { cpu: "cpu_12400f", gpu: "rtx3060_12", ramGb: 32, ramType: "DDR4", storage: "nvme", psuW: 650, chipset: "B660", goal: "aaa1440", budget: 90000 },
  { cpu: "cpu_r5_3600", gpu: "rx580_8", ramGb: 16, ramType: "DDR4", storage: "sata", psuW: 600, chipset: "B450", goal: "aaa1080", budget: 50000 },
  { cpu: "cpu_5500", gpu: "rx6600", ramGb: 16, ramType: "DDR4", storage: "nvme", psuW: 550, chipset: "A520", goal: "aaa1080", budget: 40000 },
  { cpu: "cpu_i5_9400f", gpu: "gtx1050ti", ramGb: 8, ramType: "DDR4", storage: "hdd", psuW: 450, chipset: "H310", goal: "esports", budget: 30000 },
  { cpu: "cpu_r7_5800x3d", gpu: "rtx3070", ramGb: 32, ramType: "DDR4", storage: "nvme", psuW: 750, chipset: "B550", goal: "aaa1440", budget: 100000 },
  { cpu: "cpu_r5_5600x", gpu: "gtx1070", ramGb: 16, ramType: "DDR4", storage: "sata", psuW: 550, chipset: "B550", goal: "ai", budget: 70000 },
  { cpu: "cpu_i5_11400f", gpu: "gtx1660", ramGb: 16, ramType: "DDR4", storage: "sata", psuW: 500, chipset: "B560", goal: "work", budget: 80000 },
  { cpu: "cpu_r5_1600", gpu: "rx570_4", ramGb: 8, ramType: "DDR4", storage: "hdd", psuW: 450, chipset: "B350", goal: "aaa1080", budget: 70000 },
  { cpu: "cpu_r5_5600g", gpu: "igpu", ramGb: 16, ramType: "DDR4", storage: "nvme", psuW: 450, chipset: "B450", goal: "esports", budget: 30000 },
  { cpu: "cpu_i7_8700k", gpu: "gtx1080", ramGb: 16, ramType: "DDR4", storage: "sata", psuW: 650, chipset: "Z370", goal: "aaa1080", budget: 75000 },
  { cpu: "cpu_r7_3700x", gpu: "rtx2070s", ramGb: 32, ramType: "DDR4", storage: "nvme", psuW: 650, chipset: "X570", goal: "aaa1440", budget: 80000 },
];
const BUILDS = [
  { goal: "aaa1080", budget: 110000 }, { goal: "aaa1440", budget: 200000 }, { goal: "esports", budget: 85000 },
  { goal: "office", budget: 55000 }, { goal: "work", budget: 170000 }, { goal: "aaa1080", budget: 90000 },
  { goal: "ai", budget: 180000 }, { goal: "aaa1440", budget: 260000 }, { goal: "esports", budget: 120000 }, { goal: "office", budget: 70000 },
];
// Сколько заявок в каком статусе и путь по диаграмме состояний
const PATHS = [
  ...Array(5).fill(["new"]),
  ...Array(5).fill(["new", "in_work"]),
  ...Array(3).fill(["new", "in_work", "waiting_parts"]),
  ...Array(3).fill(["new", "in_work", "ready"]),
  ...Array(6).fill(["new", "in_work", "waiting_parts", "in_work", "ready", "done"]),
  ...Array(2).fill(["new", "cancelled"]),
];
const NOTES = { in_work: "Взял в работу, созвонился с клиентом", waiting_parts: "Ждём поставку видеокарты", ready: "Собрано, прошло стресс-тест", done: "Выдано клиенту", cancelled: "Клиент передумал" };

const manager = shop.findUser("manager");
const now = Date.now();
let created = 0;
for (let i = 0; i < PATHS.length; i += 1) {
  const isUpgrade = i % 5 !== 1 && i % 5 !== 3;
  const createdAt = new Date(now - (PATHS.length - i) * 13.5 * 3600 * 1000 - (i % 4) * 2.1 * 3600 * 1000);
  const [name, handle] = PEOPLE[i % PEOPLE.length];
  const contact = `@${handle}_${["pc", "gamer", "build", "fps"][i % 4]}_demo`;
  let reqData;
  if (isUpgrade) {
    const u = UPGRADES[i % UPGRADES.length];
    const { goal, budget, ...current } = u;
    const advice = adviseUpgrade(cat, current, { goal, budget });
    const pick = advice.picks[0]?.option || advice.nearest;
    if (!pick) continue;
    const summary = summarizeUpgrade(cat, current, pick.items, { goal });
    reqData = { kind: "upgrade", goal, budget, payload: { current, choice: pick.items.map((x) => ({ type: x.type, id: x.id })) }, summary };
  } else {
    const b = BUILDS[i % BUILDS.length];
    const r = autoBuild(cat, b);
    if (r.error) continue;
    const summary = summarizeBuild(cat, r.pick, b);
    reqData = { kind: "build", goal: b.goal, budget: b.budget, payload: { build: r.pick }, summary };
  }
  const { id } = shop.createRequest({ ...reqData, customerName: name, contact, comment: i % 3 === 0 ? "Можно в выходные?" : "", total: reqData.summary.total, createdAt: createdAt.toISOString() });
  // Проводим по статусам с правдоподобными интервалами
  const path_ = PATHS[i];
  let t = createdAt.getTime();
  for (let s = 1; s < path_.length; s += 1) {
    t += (2 + ((i * 7 + s * 5) % 20)) * 3600 * 1000;
    if (t > now) t = now - (path_.length - s) * 60 * 1000;
    shop.updateRequest(id, { status: path_[s], note: NOTES[path_[s]] }, manager, new Date(t).toISOString());
  }
  created += 1;
}
run(shop.db, "UPDATE requests SET updated_at = created_at WHERE status = 'new'");
shop.persist();
console.log(`Добавлено демо-заявок: ${created}. Откройте кабинет: /#/staff (manager / manager123)`);
