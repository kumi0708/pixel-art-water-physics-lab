// 水の物理演算テスト（CPU 参照実装。GPU 版との一致は gpu-test.html で確認する）
import { describe, expect, it } from 'vitest';
import { WORLD_SIZE } from '../src/app/Config';
import { DT, depthAt, makeData, makeSim } from './helpers';

const G = 48; // テスト用の粗いグリッド（セル 0.8 m）

describe('水の物理演算（CPU 参照実装）', () => {
  it('静水状態で水面が安定する', () => {
    const data = makeData(G, (x, z) => ({ b: 0.2 * Math.sin(x * 0.3) * Math.cos(z * 0.2), d: 0 }));
    for (let k = 0; k < G * G; k++) data.water[k] = Math.max(0, 1.0 - data.height[k]);
    const sim = makeSim(data);
    sim.step(240 * 5);
    let maxDev = 0;
    for (let k = 0; k < G * G; k++) maxDev = Math.max(maxDev, Math.abs(sim.terrain[k * 4] + sim.water[k * 4] - 1.0));
    expect(maxDev).toBeLessThan(1e-4);
    // 泡も立たない
    let foam = 0;
    for (let k = 0; k < G * G; k++) foam = Math.max(foam, sim.water[k * 4 + 1]);
    expect(foam).toBeLessThan(0.01);
  });

  it('水が低い場所へ流れる', () => {
    // 西が高く東が低い斜面の上端に水を置く
    const data = makeData(G, (x) => ({ b: 2 - x * 0.05, d: x < 4 ? 0.5 : 0 }));
    const sim = makeSim(data);
    const centroid = (): number => {
      let m = 0;
      let mx = 0;
      for (let j = 0; j < G; j++) {
        for (let i = 0; i < G; i++) {
          m += depthAt(sim, i, j);
          mx += depthAt(sim, i, j) * i;
        }
      }
      return mx / m;
    };
    const c0 = centroid();
    sim.step(240 * 6);
    const c1 = centroid();
    // 水の重心が下流（東）へ 5 セル以上移動する
    expect(c1 - c0).toBeGreaterThan(5);
    // 上流端は水が抜けている
    expect(depthAt(sim, 0, G / 2)).toBeLessThan(0.05);
  });

  it('閉じた領域で水量が保存され、水深が負にならず NaN も出ない', () => {
    const data = makeData(G, (x, z) => ({ b: 0.3 * Math.sin(x * 0.4) + 0.2 * Math.cos(z * 0.5), d: x < 12 ? 1.5 : 0.05 }));
    const sim = makeSim(data);
    const v0 = sim.balance().water;
    sim.step(240 * 10);
    const bal = sim.balance();
    expect(bal.finite).toBe(true);
    expect(bal.minDepth).toBeGreaterThanOrEqual(0);
    expect(Math.abs(bal.water - v0) / v0).toBeLessThan(1e-4);
  });

  it('ダム決壊で波が伝播し、浅い側では √(gh) 程度の速さで進む', () => {
    const g = 96;
    const data = makeData(g, (x) => ({ b: 0, d: x < WORLD_SIZE / 2 ? 1.0 : 0.1 }));
    const sim = makeSim(data, { friction: 0 });
    const cell = WORLD_SIZE / g;
    // 1 秒後の先端位置：理論（Stoker 解）の段波速度は約 2.5 m/s（h1=1, h0=0.1）
    sim.step(240);
    let front = 0;
    for (let i = g / 2; i < g; i++) {
      if (depthAt(sim, i, g / 2) > 0.2) front = (i + 0.5) * cell - WORLD_SIZE / 2;
    }
    expect(front).toBeGreaterThan(1.5);
    expect(front).toBeLessThan(4.5);
  });

  it('波は浅瀬で減速する（深い海より遅い）', () => {
    const g = 96;
    const cell = WORLD_SIZE / g;
    const speedOver = (depth: number): number => {
      const data = makeData(g, (x) => ({ b: -depth, d: depth + (x < 2 ? 0.05 : 0) }));
      const sim = makeSim(data, { friction: 0 });
      sim.step(240 * 2);
      // 波頭（初期水位 + 0.01 を超える最も東のセル）
      let front = 0;
      for (let i = 0; i < g; i++) if (depthAt(sim, i, g / 2) > depth + 0.01) front = (i + 0.5) * cell;
      return front / 2;
    };
    const deep = speedOver(2.0);
    const shallow = speedOver(0.25);
    expect(shallow).toBeLessThan(deep * 0.6);
    // 理論値 √(g h) と 40% 以内で一致
    expect(deep).toBeGreaterThan(Math.sqrt(9.81 * 2.0) * 0.6);
    expect(shallow).toBeGreaterThan(Math.sqrt(9.81 * 0.25) * 0.6);
  });

  it('ブラシで加えた水量と総水量の増加が一致し、収支に記録される', () => {
    const data = makeData(G, () => ({ b: 0, d: 0.2 }));
    const sim = makeSim(data);
    const v0 = sim.balance().water;
    sim.brushWater = { x: 19.2, z: 19.2, radius: 3, rate: 1.0, hardness: 0.5 };
    sim.step(240);
    sim.brushWater.radius = 0;
    const bal = sim.balance();
    expect(bal.other).toBeGreaterThan(0.5);
    expect(Math.abs(bal.water - v0 - bal.other)).toBeLessThan(1e-3 * bal.other + 1e-4);
  });

  it('除去ブラシでも水深は負にならない', () => {
    const data = makeData(G, () => ({ b: 0, d: 0.05 }));
    const sim = makeSim(data);
    sim.brushWater = { x: 19.2, z: 19.2, radius: 4, rate: -5, hardness: 0.5 };
    sim.step(240);
    const bal = sim.balance();
    expect(bal.minDepth).toBeGreaterThanOrEqual(0);
    expect(bal.other).toBeLessThan(0);
    expect(Math.abs(bal.water - 0.05 * WORLD_SIZE * WORLD_SIZE - bal.other)).toBeLessThan(1e-3);
  });

  it('開放境界（海）の流入・流出量が記録され、総量の変化と一致する', () => {
    const data = makeData(G, (x) => ({ b: -1 + x * 0.04, d: 0 }), { seaEdges: [0, 0, 0, 1], waveDirection: 0 });
    for (let k = 0; k < G * G; k++) data.water[k] = Math.max(0, -data.height[k]);
    const sim = makeSim(data, { waveHeight: 0.3 });
    const v0 = sim.balance().water;
    sim.step(240 * 8);
    const bal = sim.balance();
    expect(Math.abs(bal.sea)).toBeGreaterThan(0);
    expect(Math.abs(bal.water - v0 - bal.sea - bal.other - bal.river)).toBeLessThan(1e-3 * v0);
    expect(bal.finite).toBe(true);
  });

  it('波が浜に打ち寄せ、波打ち際が動く（泡も発生する）', () => {
    const g = 96;
    const data = makeData(g, (x) => ({ b: Math.max(0.8 - x * 0.07, -1.8), d: 0 }), { seaEdges: [0, 1, 0, 0], waveDirection: 180 });
    for (let k = 0; k < g * g; k++) data.water[k] = Math.max(0, -data.height[k]);
    const sim = makeSim(data, { waveHeight: 0.4 });
    const wetCounts: number[] = [];
    let foamMax = 0;
    sim.step(240 * 8);
    for (let t = 0; t < 80; t++) {
      sim.step(24);
      let wet = 0;
      for (let k = 0; k < g * g; k++) {
        if (sim.water[k * 4] > 0.01) wet++;
        foamMax = Math.max(foamMax, sim.water[k * 4 + 1]);
      }
      wetCounts.push(wet);
    }
    // 汀線が 1 列以上前後する（遡上と引き波）
    expect(Math.max(...wetCounts) - Math.min(...wetCounts)).toBeGreaterThan(g);
    expect(foamMax).toBeGreaterThan(0.2);
    expect(sim.balance().finite).toBe(true);
  });

  it('時間刻みが 1/240 のとき CFL 数が 1 より十分小さい', () => {
    const cell = WORLD_SIZE / 256;
    const c = (DT * (6 + Math.sqrt(9.81 * 3))) / cell;
    expect(c).toBeLessThan(0.5);
  });
});
