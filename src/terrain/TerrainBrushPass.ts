// 地形ブラシ（GPU 上で地形テクスチャを直接編集する。フレームごとに最大 1 回）
import * as THREE from 'three';
import { SimulationPass, type UniformMap } from '../simulation/SimulationPass';
import type { SimulationState } from '../simulation/SimulationState';
import fragment from '../shaders/simulation/terrainBrush.frag?raw';

export const TERRAIN_BRUSH_MODE = {
  raise: 1,
  lower: 2,
  smooth: 3,
  rock: 4,
  flattenRect: 5,
} as const;

export type TerrainBrushMode = (typeof TERRAIN_BRUSH_MODE)[keyof typeof TERRAIN_BRUSH_MODE];

export class TerrainBrushPass {
  readonly pass: SimulationPass;

  constructor(shared: UniformMap) {
    this.pass = new SimulationPass('TerrainBrush', fragment, shared, {
      uTerrain: { value: null },
      uMode: { value: 1 },
      uBrush: { value: new THREE.Vector4() },
      uHardness: { value: 0.5 },
      uRect: { value: new THREE.Vector4() },
      uRectHeight: { value: 0 },
    });
  }

  /** 円形ブラシ（amount はこの 1 回で動かす最大量 [m]） */
  applyBrush(
    renderer: THREE.WebGLRenderer,
    s: SimulationState,
    mode: TerrainBrushMode,
    x: number,
    z: number,
    radius: number,
    amount: number,
    hardness: number,
  ): void {
    const u = this.pass.uniforms;
    u.uMode.value = mode;
    (u.uBrush.value as THREE.Vector4).set(x, z, radius, amount);
    u.uHardness.value = hardness;
    this.run(renderer, s);
  }

  /** 矩形を指定高さまで下げる（ダム撤去） */
  flattenRect(renderer: THREE.WebGLRenderer, s: SimulationState, x0: number, z0: number, x1: number, z1: number, height: number): void {
    const u = this.pass.uniforms;
    u.uMode.value = TERRAIN_BRUSH_MODE.flattenRect;
    (u.uRect.value as THREE.Vector4).set(x0, z0, x1, z1);
    u.uRectHeight.value = height;
    this.run(renderer, s);
  }

  private run(renderer: THREE.WebGLRenderer, s: SimulationState): void {
    this.pass.setTexture('uTerrain', s.terrain.read.texture);
    this.pass.render(renderer, s.terrain.write);
    s.terrain.swap();
  }

  dispose(): void {
    this.pass.dispose();
  }
}
