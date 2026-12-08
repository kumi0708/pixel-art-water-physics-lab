// 1. 流量パス
import type * as THREE from 'three';
import { SimulationPass, type UniformMap } from './SimulationPass';
import type { SimulationState } from './SimulationState';
import fragment from '../shaders/simulation/flux.frag?raw';

export class WaterFluxPass {
  readonly pass: SimulationPass;

  constructor(shared: UniformMap) {
    this.pass = new SimulationPass('WaterFlux', fragment, shared, {
      uTerrain: { value: null },
      uWater: { value: null },
      uFlux: { value: null },
      uFriction: { value: 1 },
    });
  }

  set friction(v: number) {
    this.pass.uniforms.uFriction.value = v;
  }

  run(renderer: THREE.WebGLRenderer, s: SimulationState): void {
    this.pass.setTexture('uTerrain', s.terrain.read.texture);
    this.pass.setTexture('uWater', s.water.read.texture);
    this.pass.setTexture('uFlux', s.flux.read.texture);
    this.pass.render(renderer, s.flux.write);
    s.flux.swap();
  }

  dispose(): void {
    this.pass.dispose();
  }
}
