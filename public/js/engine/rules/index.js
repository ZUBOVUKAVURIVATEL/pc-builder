// Порядок правил — порядок, в котором проблемы показываются пользователю внутри одного уровня.
import { cpuSocket, ramType, ramCpuType, ramSlots, ramChannels, storagePort, displayOutput } from "./basic.js";
import { caseBoard, caseGpu, casePsu } from "./case.js";
import { coolerSocket, coolerFit, coolerCapacity } from "./cooling.js";
import { psuWattage, psuGpuConnectors, psuCpuConnectors, psuTier } from "./power.js";
import { chipsetPower, pcieLink, arcRebar } from "./platform.js";
import { memoryForGoal, vramForGoal, officeOverkill } from "./advice.js";
import { notSold, unknownPrices, budget } from "./money.js";

export const RULES = [
  cpuSocket,
  ramType,
  ramCpuType,
  ramSlots,
  ramChannels,
  storagePort,
  displayOutput,
  caseBoard,
  caseGpu,
  casePsu,
  coolerSocket,
  coolerFit,
  coolerCapacity,
  psuWattage,
  psuGpuConnectors,
  psuCpuConnectors,
  psuTier,
  chipsetPower,
  pcieLink,
  arcRebar,
  memoryForGoal,
  vramForGoal,
  officeOverkill,
  notSold,
  unknownPrices,
  budget,
];
