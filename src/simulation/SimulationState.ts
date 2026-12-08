// GPU 上の状態テクスチャ一式
import * as THREE from 'three';
import { PingPongTarget, createStateTarget } from './PingPongTarget';
import type { TerrainData } from '../terrain/TerrainData';

export class SimulationState {
  readonly grid: number;
  /** R 地表, G 岩盤, B 侵食しやすさ, A 累積の侵食(−)/堆積(+) */
  readonly terrain: PingPongTarget;
  /** R 水深, G 泡, B 浮遊土砂（河床換算）, A 濡れ度 */
  readonly water: PingPongTarget;
  /** 流出流量 N, E, S, W [m^3/s] */
  readonly flux: PingPongTarget;
  /** 累積の水収支（R 海境界, G 河川, B その他）[m^3], A 河川からの土砂 [m^3] */
  readonly accum: PingPongTarget;
  /** (vx, vz, d0, source) 毎ステップ上書き */
  readonly velocity: THREE.WebGLRenderTarget;
  /** 侵食パスの交換量 (Δb, Δr, ΔS) */
  readonly exchange: THREE.WebGLRenderTarget;

  constructor(grid: number, type: THREE.TextureDataType) {
    this.grid = grid;
    this.terrain = new PingPongTarget('terrain', grid, grid, type);
    this.water = new PingPongTarget('water', grid, grid, type);
    this.flux = new PingPongTarget('flux', grid, grid, type);
    this.accum = new PingPongTarget('accum', grid, grid, type);
    this.velocity = createStateTarget(grid, grid, type);
    this.velocity.texture.name = 'velocity';
    this.exchange = createStateTarget(grid, grid, type);
    this.exchange.texture.name = 'exchange';
  }

  /** 地形データから初期テクスチャ（Float32 RGBA）を作る */
  static buildInitialArrays(data: TerrainData): { terrain: Float32Array; water: Float32Array } {
    const n = data.grid * data.grid;
    const terrain = new Float32Array(n * 4);
    const water = new Float32Array(n * 4);
    for (let k = 0; k < n; k++) {
      terrain[k * 4] = data.height[k];
      terrain[k * 4 + 1] = Math.min(data.bedrock[k], data.height[k]);
      terrain[k * 4 + 2] = data.erodibility[k];
      terrain[k * 4 + 3] = 0;
      water[k * 4] = data.water[k];
      water[k * 4 + 3] = data.water[k] > 0.004 ? 1 : 0;
    }
    return { terrain, water };
  }

  allTargets(): THREE.WebGLRenderTarget[] {
    return [
      this.terrain.read,
      this.terrain.write,
      this.water.read,
      this.water.write,
      this.flux.read,
      this.flux.write,
      this.accum.read,
      this.accum.write,
      this.velocity,
      this.exchange,
    ];
  }

  dispose(): void {
    this.terrain.dispose();
    this.water.dispose();
    this.flux.dispose();
    this.accum.dispose();
    this.velocity.dispose();
    this.exchange.dispose();
  }
}

export function makeDataTexture(data: Float32Array, grid: number): THREE.DataTexture {
  const tex = new THREE.DataTexture(data, grid, grid, THREE.RGBAFormat, THREE.FloatType);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.NoColorSpace;
  tex.flipY = false;
  tex.needsUpdate = true;
  return tex;
}
