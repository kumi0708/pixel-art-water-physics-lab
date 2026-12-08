// 4. 泡パス（生成・移流・減衰）と濡れ度
import type * as THREE from 'three';
import { SimulationPass, type UniformMap } from './SimulationPass';
import type { SimulationState } from './SimulationState';
import fragment from '../shaders/simulation/foam.frag?raw';

export class FoamPass {
  readonly pass: SimulationPass;

  constructor(shared: UniformMap) {
    this.pass = new SimulationPass('Foam', fragment, shared, {
      uTerrain: { value: null },
      uWater: { value: null },
      uVelocity: { value: null },
      uFoamStrength: { value: 1 },
      uFoamDecay: { value: 2.6 },
    });
  }

  setParams(strength: number, decay: number): void {
    this.pass.uniforms.uFoamStrength.value = strength;
    this.pass.uniforms.uFoamDecay.value = Math.max(decay, 0.05);
  }

  run(renderer: THREE.WebGLRenderer, s: SimulationState): void {
    this.pass.setTexture('uTerrain', s.terrain.read.texture);
    this.pass.setTexture('uWater', s.water.read.texture);
    this.pass.setTexture('uVelocity', s.velocity.texture);
    this.pass.render(renderer, s.water.write);
    s.water.swap();
  }

  dispose(): void {
    this.pass.dispose();
  }
}
