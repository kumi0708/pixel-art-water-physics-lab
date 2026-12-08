// テスト用の地形データ生成
import { WORLD_SIZE, physicsDtFor } from '../src/app/Config';
import { createDefaultSimParams, type SimParams } from '../src/app/Settings';
import type { TerrainData } from '../src/terrain/TerrainData';
import { CpuReferenceSim } from '../src/simulation/cpu/CpuReferenceSim';

export const DT = physicsDtFor(4);

export function makeData(
  grid: number,
  fn: (x: number, z: number) => { b: number; d?: number; r?: number; e?: number },
  extra: Partial<TerrainData> = {},
): TerrainData {
  const n = grid * grid;
  const cell = WORLD_SIZE / grid;
  const height = new Float32Array(n);
  const bedrock = new Float32Array(n);
  const erodibility = new Float32Array(n);
  const water = new Float32Array(n);
  for (let j = 0; j < grid; j++) {
    for (let i = 0; i < grid; i++) {
      const k = j * grid + i;
      const v = fn((i + 0.5) * cell, (j + 0.5) * cell);
      height[k] = v.b;
      bedrock[k] = v.r ?? v.b - 5;
      erodibility[k] = v.e ?? 1;
      water[k] = v.d ?? 0;
    }
  }
  return {
    grid,
    cell,
    height,
    bedrock,
    erodibility,
    water,
    seaEdges: [0, 0, 0, 0],
    waveDirection: 180,
    rivers: [],
    dam: null,
    props: [],
    rocks: [],
    focus: { x: WORLD_SIZE / 2, z: WORLD_SIZE / 2 },
    ...extra,
  };
}

export function params(overrides: Partial<SimParams> = {}): SimParams {
  return { ...createDefaultSimParams(), erosionEnabled: false, waveHeight: 0, ...overrides };
}

export function makeSim(data: TerrainData, overrides: Partial<SimParams> = {}): CpuReferenceSim {
  return new CpuReferenceSim(data, params(overrides), DT);
}

export function depthAt(sim: CpuReferenceSim, i: number, j: number): number {
  return sim.water[(j * sim.grid + i) * 4];
}

export function terrainAt(sim: CpuReferenceSim, i: number, j: number): number {
  return sim.terrain[(j * sim.grid + i) * 4];
}
