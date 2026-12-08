// 侵食・堆積・土砂輸送のテスト（CPU 参照実装）
import { describe, expect, it } from 'vitest';
import { WORLD_SIZE } from '../src/app/Config';
import type { TerrainData } from '../src/terrain/TerrainData';
import { makeData, makeSim, terrainAt } from './helpers';

const G = 32; // セル 1.2 m
const CELL = WORLD_SIZE / G;

/** 西が高い斜面 + 東端の平らな池。西端の河川ソースから水を流す */
function slopeWithRiver(sand = 5): TerrainData {
  return makeData(
    G,
    (x) => {
      const b = x < 26 ? 2.4 - x * 0.08 : 0.32;
      return { b, r: b - sand };
    },
    { rivers: [{ x: 2, z: WORLD_SIZE / 2, radius: 2.4, rate: 0.25 }] },
  );
}

function bedDiff(sim: ReturnType<typeof makeSim>, data: TerrainData): Float32Array {
  const out = new Float32Array(G * G);
  for (let k = 0; k < G * G; k++) out[k] = sim.terrain[k * 4] - data.height[k];
  return out;
}

describe('侵食（CPU 参照実装）', () => {
  it('静水では侵食されない', () => {
    const data = makeData(G, (x, z) => ({ b: 0.3 * Math.sin(x * 0.4) * Math.cos(z * 0.3) }));
    for (let k = 0; k < G * G; k++) data.water[k] = Math.max(0, 1.2 - data.height[k]);
    const sim = makeSim(data, { erosionEnabled: true, morphFactor: 32 });
    sim.step(240 * 5);
    const diff = bedDiff(sim, data);
    let max = 0;
    for (const v of diff) max = Math.max(max, Math.abs(v));
    expect(max).toBeLessThan(1e-4);
  });

  it('流れがある場所は侵食され、流れが弱まる場所に堆積する', () => {
    const data = slopeWithRiver();
    const sim = makeSim(data, { erosionEnabled: true, morphFactor: 24, riverSediment: 0 });
    // 水の先端が東端の池に届くまで約 18 秒かかる
    sim.step(240 * 24);
    const diff = bedDiff(sim, data);
    let minUp = 0;
    let maxDown = 0;
    for (let j = 0; j < G; j++) {
      for (let i = 0; i < G; i++) {
        const x = (i + 0.5) * CELL;
        const v = diff[j * G + i];
        if (x > 4 && x < 24) minUp = Math.min(minUp, v);
        if (x > 24) maxDown = Math.max(maxDown, v);
      }
    }
    // 斜面の途中で河床が削られ、
    expect(minUp).toBeLessThan(-0.05);
    // 平らな池（流れが弱まる場所）では堆積して河床が上がる
    expect(maxDown).toBeGreaterThan(0.02);
  });

  it('土砂の総量（河床 + 浮遊土砂）が保存される', () => {
    const data = slopeWithRiver();
    const sim = makeSim(data, { erosionEnabled: true, morphFactor: 24, riverSediment: 0 });
    const b0 = sim.balance();
    sim.step(240 * 8);
    // 途中で Morphological Factor を変えても保存が破綻しない
    sim.setParams({ ...sim.params, morphFactor: 64 });
    sim.step(240 * 4);
    const b1 = sim.balance();
    const total0 = b0.bed + b0.suspended;
    const total1 = b1.bed + b1.suspended;
    expect(b1.suspended).toBeGreaterThan(0);
    expect(Math.abs(total1 - total0) / Math.abs(total0)).toBeLessThan(1e-5);
  });

  it('岩盤より下は削れず、岩盤自体はほとんど削れない', () => {
    // 砂の層は 2 cm だけ
    const data = slopeWithRiver(0.02);
    const sim = makeSim(data, { erosionEnabled: true, morphFactor: 48, riverSediment: 0 });
    sim.step(240 * 10);
    let maxRockLoss = 0;
    for (let k = 0; k < G * G; k++) {
      const b = sim.terrain[k * 4];
      const r = sim.terrain[k * 4 + 1];
      expect(b).toBeGreaterThanOrEqual(r - 1e-6);
      maxRockLoss = Math.max(maxRockLoss, data.bedrock[k] - r);
    }
    // 砂の層（2 cm）を大きく超えて削れることはない
    let maxLoss = 0;
    const diff = bedDiff(sim, data);
    for (const v of diff) maxLoss = Math.max(maxLoss, -v);
    expect(maxLoss).toBeLessThan(0.02 + 0.01);
    expect(maxRockLoss).toBeLessThan(0.01);
  });

  it('Morphological Factor 256 でも発散しない', () => {
    const data = slopeWithRiver();
    const sim = makeSim(data, { erosionEnabled: true, morphFactor: 256, riverSediment: 0 });
    const b0 = sim.balance();
    sim.step(240 * 6);
    const b1 = sim.balance();
    expect(b1.finite).toBe(true);
    // 1 ステップあたりの変化上限があるので、6 秒で 1 セルの変化は有限
    const diff = bedDiff(sim, data);
    let max = 0;
    for (const v of diff) max = Math.max(max, Math.abs(v));
    expect(max).toBeLessThan(2.2);
    expect(Math.abs(b1.bed + b1.suspended - b0.bed - b0.suspended) / (b0.bed + b0.suspended)).toBeLessThan(1e-4);
    // 地形が水平方向に極端に尖っていない（安息角崩落が働く）
    let maxStep = 0;
    for (let j = 0; j < G; j++) {
      for (let i = 0; i < G - 1; i++) maxStep = Math.max(maxStep, Math.abs(terrainAt(sim, i + 1, j) - terrainAt(sim, i, j)));
    }
    expect(maxStep).toBeLessThan(CELL * 1.5);
  });
});
