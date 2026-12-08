// 地形生成の共通処理：ワールド座標の関数からグリッドを作り、岩・植物・初期水を配置する
import { WORLD_SIZE, cellSizeFor } from '../app/Config';
import { Rng } from './Noise';
import type { PlantKind, PropPlacement, RockPlacement, TerrainData } from './TerrainData';
import { stampRock } from '../objects/RockGenerator';

export interface TerrainParams {
  seed: number;
  beachSlope: number;
  roughness: number;
}

/** 高さ関数 (x, z) [m] → 高さ [m]。グリッド解像度に依存しない */
export type HeightFn = (x: number, z: number) => number;

export class TerrainBuilder {
  readonly grid: number;
  readonly cell: number;
  readonly height: Float32Array;
  readonly bedrock: Float32Array;
  readonly erodibility: Float32Array;
  readonly water: Float32Array;
  /** 0..1：川筋らしさ（植物を置かない） */
  readonly channel: Float32Array;
  readonly rng: Rng;
  data: Partial<TerrainData> = {};
  props: PropPlacement[] = [];
  rocks: RockPlacement[] = [];

  constructor(grid: number, seed: number) {
    this.grid = grid;
    this.cell = cellSizeFor(grid);
    const n = grid * grid;
    this.height = new Float32Array(n);
    this.bedrock = new Float32Array(n);
    this.erodibility = new Float32Array(n);
    this.water = new Float32Array(n);
    this.channel = new Float32Array(n);
    this.rng = new Rng(seed);
  }

  /** セル中心で関数を評価して各配列を埋める */
  forEachCell(fn: (x: number, z: number, k: number, i: number, j: number) => void): void {
    const g = this.grid;
    for (let j = 0; j < g; j++) {
      for (let i = 0; i < g; i++) {
        fn((i + 0.5) * this.cell, (j + 0.5) * this.cell, j * g + i, i, j);
      }
    }
  }

  /** 侵食しやすさ（粒径のばらつき、±15%）。シードごとに違う砂浜が育つ */
  fillErodibility(base = 1, spread = 0.15): void {
    for (let k = 0; k < this.erodibility.length; k++) {
      this.erodibility[k] = base * (1 + spread * (this.rng.float() * 2 - 1));
    }
  }

  /** 海面下（と指定値以下）の場所に水を張る */
  fillSeaWater(level = 0): void {
    for (let k = 0; k < this.height.length; k++) {
      this.water[k] = Math.max(this.water[k], level - this.height[k]);
    }
  }

  heightAt(x: number, z: number): number {
    const i = Math.min(this.grid - 1, Math.max(0, Math.floor(x / this.cell)));
    const j = Math.min(this.grid - 1, Math.max(0, Math.floor(z / this.cell)));
    return this.height[j * this.grid + i];
  }

  slopeAt(x: number, z: number): number {
    const e = this.cell;
    const dx = (this.heightAt(x + e, z) - this.heightAt(x - e, z)) / (2 * e);
    const dz = (this.heightAt(x, z + e) - this.heightAt(x, z - e)) / (2 * e);
    return Math.hypot(dx, dz);
  }

  channelAt(x: number, z: number): number {
    const i = Math.min(this.grid - 1, Math.max(0, Math.floor(x / this.cell)));
    const j = Math.min(this.grid - 1, Math.max(0, Math.floor(z / this.cell)));
    return this.channel[j * this.grid + i];
  }

  waterAt(x: number, z: number): number {
    const i = Math.min(this.grid - 1, Math.max(0, Math.floor(x / this.cell)));
    const j = Math.min(this.grid - 1, Math.max(0, Math.floor(z / this.cell)));
    return this.water[j * this.grid + i];
  }

  /** 岩を置き、高さ場に刻む（水は岩をよけて流れる） */
  addRock(x: number, z: number, size: number, flatten = 0.75): void {
    const r: RockPlacement = {
      x,
      z,
      sx: size * this.rng.range(0.9, 1.3),
      sy: size * flatten * this.rng.range(0.8, 1.15),
      sz: size * this.rng.range(0.8, 1.2),
      rotation: this.rng.range(0, Math.PI * 2),
      seed: this.rng.int(1, 1e6),
      baseY: 0,
    };
    this.rocks.push(r);
    stampRock(this, r);
  }

  /** 群生的に植物を置く */
  scatterPlants(options: {
    count: number;
    accept: (x: number, z: number, h: number) => boolean;
    kinds: [PlantKind, number][];
    clusterRadius?: number;
    minSpacing?: number;
  }): void {
    const { count, accept, kinds } = options;
    const cr = options.clusterRadius ?? 1.4;
    const spacing = options.minSpacing ?? 0.5;
    const totalW = kinds.reduce((s, k) => s + k[1], 0);
    let tries = 0;
    const start = this.props.length;
    while (this.props.length - start < count && tries < count * 20) {
      tries++;
      const cx = this.rng.range(0.6, WORLD_SIZE - 0.6);
      const cz = this.rng.range(0.6, WORLD_SIZE - 0.6);
      if (!accept(cx, cz, this.heightAt(cx, cz))) continue;
      const n = this.rng.int(3, 9);
      for (let m = 0; m < n && this.props.length - start < count; m++) {
        const x = Math.min(WORLD_SIZE - 0.3, Math.max(0.3, cx + this.rng.range(-cr, cr)));
        const z = Math.min(WORLD_SIZE - 0.3, Math.max(0.3, cz + this.rng.range(-cr, cr)));
        const h = this.heightAt(x, z);
        if (!accept(x, z, h) || this.slopeAt(x, z) > 0.6 || this.waterAt(x, z) > 0) continue;
        if (this.props.some((p) => Math.hypot(p.x - x, p.z - z) < spacing)) continue;
        if (this.rocks.some((r) => Math.hypot(r.x - x, r.z - z) < Math.max(r.sx, r.sz) + 0.2)) continue;
        let pick = this.rng.float() * totalW;
        let kind: PlantKind = kinds[0][0];
        for (const [k, w] of kinds) {
          pick -= w;
          if (pick <= 0) {
            kind = k;
            break;
          }
        }
        this.props.push({ kind, x, z, scale: this.rng.range(0.85, 1.35), rotation: this.rng.range(0, Math.PI * 2), seed: this.rng.int(1, 1e6) });
      }
    }
  }

  finish(rest: Pick<TerrainData, 'seaEdges' | 'waveDirection' | 'rivers' | 'dam' | 'focus'>): TerrainData {
    for (let k = 0; k < this.height.length; k++) {
      this.bedrock[k] = Math.min(this.bedrock[k], this.height[k]);
      if (!Number.isFinite(this.height[k])) throw new Error('地形に NaN が含まれています');
    }
    return {
      grid: this.grid,
      cell: this.cell,
      height: this.height,
      bedrock: this.bedrock,
      erodibility: this.erodibility,
      water: this.water,
      props: this.props,
      rocks: this.rocks,
      ...rest,
    };
  }
}
