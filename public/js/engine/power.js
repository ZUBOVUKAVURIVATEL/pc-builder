// Питание: сколько потребляет система и хватит ли блока питания.
//
// Почему не «(TDP CPU + TDP GPU) × 1,2 × 2», как было в курсовой:
// эта формула для 7800X3D + 5070 Ti давала ~1000 Вт при рекомендации производителя 750 Вт.
// Теперь считаем реальный пик (предел мощности процессора + мощность платы видеокарты + остальное)
// и сравниваем с тремя порогами. «Зона 50% нагрузки» осталась, но как подсказка про КПД и шум,
// а не как жёсткое требование.

export const REST_W = 60; // плата, память, диски, вентиляторы, USB

const roundUp50 = (w) => Math.ceil(w / 50) * 50;

/**
 * cpu: нормализованный процессор; gpu: видеокарта магазина или модель (нужны tdp, psuRecommendedW).
 * opts.gpuLoad — насколько загружена видеокарта в играх (0..1). Если всё упирается в процессор,
 * карта простаивает и ест меньше. Пик и рекомендуемый блок от этого не меняются: в другой игре
 * или в другом месте карта может нагрузиться полностью.
 */
export function estimatePower(cpu, gpu, { gpuLoad = 1 } = {}) {
  const cpuPeak = cpu ? cpu.tdpMax : 0;
  const gpuPeak = gpu ? gpu.tdp || 0 : 0;
  const peak = cpuPeak + gpuPeak + REST_W;
  // В играх процессор обычно далёк от своего предела мощности, а видеокарта — близка к своему.
  const cpuGame = cpu ? Math.round(cpu.tdpMax * (cpu.x3d ? 0.45 : 0.55)) : 0;
  const load = Math.min(1, Math.max(0.3, Number.isFinite(gpuLoad) ? gpuLoad : 1));
  const gpuGame = Math.round(gpuPeak * 0.92 * load);
  const gaming = cpuGame + gpuGame + REST_W;
  const byFormula = roundUp50(peak * 1.2);
  const recommended = Math.max(byFormula, gpu?.psuRecommendedW || 0);
  return { cpuPeak, gpuPeak, rest: REST_W, peak, gaming, recommended, gpuLoad: load };
}

/** Нагрузка на блок питания в играх, 0..1+ */
export function psuLoad(power, watts) {
  if (!watts) return null;
  return power.gaming / watts;
}

/** Зоны нагрузки для полоски «нагрузка на БП в играх». */
export function loadZone(load) {
  if (load == null) return "unknown";
  if (load > 0.9) return "bad";
  if (load > 0.75) return "warn";
  if (load < 0.25) return "oversized";
  return "ok";
}

const is16pin = (c) => /12vhpwr|12v-2x6|16/i.test(c || "");
const is8pin = (c) => /8/.test(c || "") && !is16pin(c);
const is6pin = (c) => /6/.test(c || "") && !is8pin(c) && !is16pin(c);

/**
 * Хватит ли разъёмов питания видеокарты.
 * Кабели 6+2 считаются и за 8-pin, и за 6-pin.
 * Возвращает { ok, level: 'ok'|'adapter'|'missing', need, have, text }.
 */
export function gpuConnectors(gpu, psu) {
  const conn = gpu?.powerConnector || "none";
  const count = gpu?.powerConnectorCount || (conn === "none" ? 0 : 1);
  const have8 = (psu?.pcie62 || 0) + (psu?.pcie8 || 0);
  const have16 = psu?.hpwr || 0;
  if (!conn || conn === "none" || count === 0) return { ok: true, level: "ok", need: "не нужно", have: describePsu(psu) };

  if (is16pin(conn)) {
    if (have16 >= count) return { ok: true, level: "ok", need: "12V-2x6", have: describePsu(psu) };
    // Переходник из комплекта: столько 8-pin, сколько нужно по мощности (150 Вт на кабель).
    const adapterNeed = Math.min(4, Math.max(2, Math.ceil((gpu.tdp || 300) / 150)));
    if (have8 >= adapterNeed) {
      return {
        ok: true,
        level: "adapter",
        need: `12V-2x6 или ${adapterNeed}×8-pin через переходник`,
        have: describePsu(psu),
        adapterNeed,
      };
    }
    return { ok: false, level: "missing", need: `12V-2x6 или ${adapterNeed}×8-pin`, have: describePsu(psu), adapterNeed };
  }

  if (is8pin(conn)) {
    return have8 >= count
      ? { ok: true, level: "ok", need: `${count}×8-pin`, have: describePsu(psu) }
      : { ok: false, level: "missing", need: `${count}×8-pin`, have: describePsu(psu) };
  }

  if (is6pin(conn)) {
    return have8 >= count
      ? { ok: true, level: "ok", need: `${count}×6-pin`, have: describePsu(psu) }
      : { ok: false, level: "missing", need: `${count}×6-pin`, have: describePsu(psu) };
  }
  return { ok: true, level: "ok", need: conn, have: describePsu(psu) };
}

function describePsu(psu) {
  if (!psu) return "—";
  const parts = [];
  const have8 = (psu.pcie62 || 0) + (psu.pcie8 || 0);
  if (have8) parts.push(`${have8}×8-pin`);
  if (psu.hpwr) parts.push(`${psu.hpwr}×12V-2x6`);
  return parts.join(" + ") || "нет кабелей PCIe";
}

/** Сколько разъёмов питания процессора (EPS 4+4/8-pin) хочет плата и сколько даёт БП. */
export function epsCheck(board, psu) {
  const need = board?.cpuPower?.length || 0;
  const have = psu?.eps || 0;
  if (!need || !psu) return { ok: true, need, have };
  return { ok: have >= need, need, have, missingAll: have === 0 };
}
