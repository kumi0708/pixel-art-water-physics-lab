// 2. 水深パス（外部流入・海境界の波・ブラシを含む）。書き込み先は water.write（swap は速度パスの後）
import * as THREE from 'three';
import { SimulationPass, type UniformMap } from './SimulationPass';
import type { SimulationState } from './SimulationState';
import fragment from '../shaders/simulation/depth.frag?raw';

export class WaterDepthPass {
  readonly pass: SimulationPass;

  constructor(shared: UniformMap) {
    this.pass = new SimulationPass('WaterDepth', fragment, shared, {
      uTerrain: { value: null },
      uWater: { value: null },
      uFlux: { value: null },
      uBrushWater: { value: new THREE.Vector4() },
      uBrushHardness: { value: 0.5 },
      uImpulse: { value: new THREE.Vector4() },
    });
  }

  /** (x, z, 半径, 速度 [m/s])。半径 0 で無効 */
  get brushWater(): THREE.Vector4 {
    return this.pass.uniforms.uBrushWater.value as THREE.Vector4;
  }

  get impulse(): THREE.Vector4 {
    return this.pass.uniforms.uImpulse.value as THREE.Vector4;
  }

  set brushHardness(v: number) {
    this.pass.uniforms.uBrushHardness.value = v;
  }

  run(renderer: THREE.WebGLRenderer, s: SimulationState): void {
    this.pass.setTexture('uTerrain', s.terrain.read.texture);
    this.pass.setTexture('uWater', s.water.read.texture);
    this.pass.setTexture('uFlux', s.flux.read.texture);
    this.pass.render(renderer, s.water.write);
  }

  dispose(): void {
    this.pass.dispose();
  }
}
