// 海境界に与える外洋の波（GPU・CPU 共通の uniform 値を求める）
import type { SimParams } from '../app/Settings';

/** 波数を決める基準水深 [m]（境界付近の海の深さ） */
export const WAVE_REFERENCE_DEPTH = 2.0;

export interface WaveUniforms {
  height: number;
  omega: number;
  k: number;
  dir: [number, number];
  dir2: [number, number];
}

export function deriveWaveUniforms(p: SimParams, baseDirectionDeg: number): WaveUniforms {
  const omega = 2 * Math.PI * Math.max(p.waveFrequency, 0.01);
  const c = Math.sqrt(Math.max(p.gravity, 0.1) * WAVE_REFERENCE_DEPTH);
  const a = ((baseDirectionDeg + p.waveDirectionOffset) * Math.PI) / 180;
  const a2 = a + (25 * Math.PI) / 180;
  return {
    height: Math.max(0, p.waveHeight),
    omega,
    k: omega / c,
    dir: [Math.cos(a), Math.sin(a)],
    dir2: [Math.cos(a2), Math.sin(a2)],
  };
}
