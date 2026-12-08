// プリセットが生成する地形データ（CPU 側、リセット時に 1 回だけ GPU へ転送する）

export interface RiverSource {
  x: number;
  z: number;
  radius: number;
  /** 水深の増加速度 [m/s] */
  rate: number;
}

export type PlantKind = 'cactus' | 'bush' | 'grass' | 'agave' | 'palm' | 'hibiscus';

export interface PropPlacement {
  kind: PlantKind;
  x: number;
  z: number;
  scale: number;
  rotation: number;
  seed: number;
}

export interface RockPlacement {
  x: number;
  z: number;
  /** 楕円体の半径 [m] */
  sx: number;
  sy: number;
  sz: number;
  rotation: number;
  seed: number;
  /** 楕円体の中心の高さ（刻印時に決まる） */
  baseY: number;
}

export interface DamInfo {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  /** 撤去後の高さ */
  floor: number;
}

export interface TerrainData {
  grid: number;
  cell: number;
  /** 地表（砂）の高さ [m] */
  height: Float32Array;
  /** 岩盤の高さ [m] */
  bedrock: Float32Array;
  /** 侵食しやすさ係数（0.8–1.2） */
  erodibility: Float32Array;
  /** 初期水深 [m] */
  water: Float32Array;
  /** 海境界（N, E, S, W） */
  seaEdges: [number, number, number, number];
  /** 波の進行方向 [deg]（0 = +X, 90 = +Z） */
  waveDirection: number;
  rivers: RiverSource[];
  dam: DamInfo | null;
  props: PropPlacement[];
  rocks: RockPlacement[];
  /** 初期のカメラ注視点 */
  focus: { x: number; z: number };
}

export function cellIndex(grid: number, i: number, j: number): number {
  return j * grid + i;
}

/** 双線形補間で高さを得る（ワールド座標） */
export function sampleGrid(values: Float32Array, grid: number, cell: number, x: number, z: number): number {
  const fx = Math.min(Math.max(x / cell - 0.5, 0), grid - 1.0001);
  const fz = Math.min(Math.max(z / cell - 0.5, 0), grid - 1.0001);
  const i0 = Math.floor(fx);
  const j0 = Math.floor(fz);
  const tx = fx - i0;
  const tz = fz - j0;
  const i1 = Math.min(i0 + 1, grid - 1);
  const j1 = Math.min(j0 + 1, grid - 1);
  const a = values[j0 * grid + i0];
  const b = values[j0 * grid + i1];
  const c = values[j1 * grid + i0];
  const d = values[j1 * grid + i1];
  return (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz;
}
