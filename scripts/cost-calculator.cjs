#!/usr/bin/env node

const args = process.argv.slice(2);

function value(flag, fallback) {
  const idx = args.indexOf(flag);
  if (idx === -1 || idx === args.length - 1) return fallback;
  return args[idx + 1];
}

function has(flag) {
  return args.includes(flag);
}

const slideCount = Number(value('--slides', '4'));
const seedanceUnitCost = Number(value('--seedance-unit', '0.18'));
const ttsCost = Number(value('--tts', '0'));
const sttCost = Number(value('--stt', '0'));
const imageCost = Number(value('--images', '0'));
const seedance = has('--seedance');
const openingLoop = seedance && !has('--no-opening-loop');

const seedanceJobs = seedance
  ? (openingLoop ? 1 : 0) + Math.max(0, slideCount - 1)
  : 0;

const total = (seedanceJobs * seedanceUnitCost) + ttsCost + sttCost + imageCost;

const report = {
  slideCount,
  seedanceEnabled: seedance,
  openingLoop,
  seedanceJobs,
  seedanceUnitCostUsd: seedanceUnitCost,
  seedanceCostUsd: Number((seedanceJobs * seedanceUnitCost).toFixed(4)),
  ttsCostUsd: ttsCost,
  sttCostUsd: sttCost,
  imageGenerationCostUsd: imageCost,
  totalUsd: Number(total.toFixed(4)),
};

console.log(JSON.stringify(report, null, 2));
