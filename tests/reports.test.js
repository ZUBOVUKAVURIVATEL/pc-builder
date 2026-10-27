// Отчёт по дням считается по местному времени сервера, а не по UTC.
// Проверяем в нескольких поясах: тест запускает сам себя с другим TZ.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { buildReport, localDay } from "../server/lib/reports.js";

const fakeShop = (rows) => ({ requestsSince: () => rows, readyTimes: () => [] });

function check() {
  // Сейчас 12:00 местного 27.10.2026; заявка в 00:30 местного того же дня.
  const now = new Date(2026, 9, 27, 12, 0);
  const early = new Date(2026, 9, 27, 0, 30);
  const r = buildReport(fakeShop([{ created_at: early.toISOString(), status: "new", kind: "build", goal: null, summary: null }]), { days: 7, now });
  assert.equal(r.perDay.length, 8, `${process.env.TZ}: 7 дней назад + сегодня`);
  assert.equal(r.perDay.at(-1).date, "2026-10-27");
  assert.equal(r.perDay.at(-1).count, 1, `${process.env.TZ}: заявка в 00:30 — сегодня`);
  assert.equal(r.since, "2026-10-20");
  assert.equal(localDay(early), "2026-10-27");
}

if (process.env.PCB_REPORT_CHILD) {
  check();
} else {
  for (const tz of ["Europe/Samara", "UTC", "America/New_York", "Asia/Vladivostok"]) {
    test(`отчёт по дням в поясе ${tz}`, () => {
      execFileSync(process.execPath, [fileURLToPath(import.meta.url)], { env: { ...process.env, TZ: tz, PCB_REPORT_CHILD: "1" }, stdio: "pipe" });
    });
  }
}
