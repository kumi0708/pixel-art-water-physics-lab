// 6. 侵食パス（交換量の決定）と 7. 地形更新パス（交換量の反映＋安息角崩落）
import type * as THREE from 'three';
import { SimulationPass, type UniformMap } from './SimulationPass';
import type { SimulationState } from './SimulationState';
import erosionFragment from '../shaders/simulation/erosion.frag?raw';
import terrainFragment from '../shaders/simulation/terrainUpdate.frag?raw';

export interface ErosionUniformValues {
  morph: number;
  erosionRate: number;
  depositionRate: number;
  capacity: number;
  threshold: number;
  rockFactor: number;
  bedMax: number;
  slumpRate: number;
}

export class ErosionPass {
  readonly erosion: SimulationPass;
  readonly terrainUpdate: SimulationPass;

  constructor(shared: UniformMap) {
    this.erosion = new SimulationPass('Erosion', erosionFragment, shared, {
      uTerrain: { value: null },
      uWater: { value: null },
      uVelocity: { value: null },
      uMorph: { value: 1 },
      uErosionRate: { value: 1.6 },
      uDepositionRate: { value: 1.1 },
      uCapacity: { value: 0.02 },
      uThreshold: { value: 0.3 },
      uRockFactor: { value: 0.0005 },
      uBedMax: { value: 0.0015 },
    });
    this.terrainUpdate = new SimulationPass('TerrainUpdate', terrainFragment, shared, {
      uTerrain: { value: null },
      uExchange: { value: null },
      uWater: { value: null },
      uMorph: { value: 1 },
      uSlumpRate: { value: 0.8 },
    });
  }

  setParams(v: ErosionUniformValues): void {
    const u = this.erosion.uniforms;
    u.uMorph.value = v.morph;
    u.uErosionRate.value = v.erosionRate;
    u.uDepositionRate.value = v.depositionRate;
    u.uCapacity.value = v.capacity;
    u.uThreshold.value = v.threshold;
    u.uRockFactor.value = v.rockFactor;
    u.uBedMax.value = v.bedMax;
    this.terrainUpdate.uniforms.uMorph.value = v.morph;
    this.terrainUpdate.uniforms.uSlumpRate.value = v.slumpRate;
  }

  runErosion(renderer: THREE.WebGLRenderer, s: SimulationState): void {
    this.erosion.setTexture('uTerrain', s.terrain.read.texture);
    this.erosion.setTexture('uWater', s.water.read.texture);
    this.erosion.setTexture('uVelocity', s.velocity.texture);
    this.erosion.render(renderer, s.exchange);
  }

  runTerrainUpdate(renderer: THREE.WebGLRenderer, s: SimulationState): void {
    this.terrainUpdate.setTexture('uTerrain', s.terrain.read.texture);
    this.terrainUpdate.setTexture('uExchange', s.exchange.texture);
    this.terrainUpdate.setTexture('uWater', s.water.read.texture);
    this.terrainUpdate.render(renderer, s.terrain.write);
    s.terrain.swap();
  }

  dispose(): void {
    this.erosion.dispose();
    this.terrainUpdate.dispose();
  }
}
