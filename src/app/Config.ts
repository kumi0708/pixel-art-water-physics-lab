// アプリ全体の定数と品質プリセット

/** ワールドの一辺 [m]（グリッド解像度に関係なく固定） */
export const WORLD_SIZE = 38.4;
/** 海面の高さ [m] */
export const SEA_LEVEL = 0;
/** 海境界スポンジ層の幅 [m] */
export const SPONGE_WIDTH = 3.2;
/** 物理の基準ティック [Hz]（1 ティック = substeps 回の物理ステップ） */
export const BASE_TICK_HZ = 60;
/** 1 ステップあたりの河床変化の上限 [m]（240Hz 基準、参考実装の BMAX） */
export const BED_MAX_PER_STEP_240 = 0.0015;
/** 流速の上限 [m/s] */
export const MAX_FLOW_SPEED = 6.0;
/** 地形の最下面（ジオラマ側面の下端） */
export const DIORAMA_BOTTOM = -4.5;

export type QualityName = 'low' | 'medium' | 'high' | 'ultra';

export interface QualityPreset {
  grid: number;
  renderHeight: number;
  label: string;
}

export const QUALITY_PRESETS: Record<QualityName, QualityPreset> = {
  low: { grid: 64, renderHeight: 180, label: 'Low (64² / 320×180)' },
  medium: { grid: 128, renderHeight: 360, label: 'Medium (128² / 640×360)' },
  high: { grid: 192, renderHeight: 360, label: 'High (192² / 640×360)' },
  ultra: { grid: 256, renderHeight: 720, label: 'Ultra (256² / 1280×720)' },
};

export const QUALITY_ORDER: QualityName[] = ['low', 'medium', 'high', 'ultra'];

/** 描画解像度モード（縦の画素数。0 はネイティブ） */
export const RESOLUTION_MODES: { label: string; height: number }[] = [
  { label: '320 × 180', height: 180 },
  { label: '640 × 360', height: 360 },
  { label: '1280 × 720', height: 720 },
  { label: 'Native', height: 0 },
];

export const GRID_SIZES = [64, 128, 192, 256];

export const MORPH_FACTORS = [1, 4, 12, 32, 64, 128, 256];

/** グリッド解像度から物理定数を求める */
export function cellSizeFor(grid: number): number {
  return WORLD_SIZE / grid;
}

export function physicsDtFor(substeps: number): number {
  return 1 / (BASE_TICK_HZ * substeps);
}

/**
 * CFL 数の見積もり：C = Δt (|v| + √(g d)) / L
 * 1 を大きく下回っていれば陽解法として安定。
 */
export function estimateCfl(dt: number, cell: number, maxSpeed: number, maxDepth: number, gravity: number): number {
  return (dt * (maxSpeed + Math.sqrt(Math.max(0, gravity * maxDepth)))) / cell;
}
