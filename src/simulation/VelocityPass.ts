// 3. 速度パス：water.read（旧）と water.write（新）を読み、最後に water を swap する
import type * as THREE from 'three';
import { SimulationPass, type UniformMap } from './SimulationPass';
import type { SimulationState } from './SimulationState';
import { MAX_FLOW_SPEED } from '../app/Config';
import fragment from '../shaders/simulation/velocity.frag?raw';

export class VelocityPass {
  readonly pass: SimulationPass;

  constructor(shared: UniformMap) {
    this.pass = new SimulationPass('Velocity', fragment, shared, {
      uWaterOld: { value: null },
      uWaterNew: { value: null },
      uFlux: { value: null },
      uMaxSpeed: { value: MAX_FLOW_SPEED },
    });
  }

  run(renderer: THREE.WebGLRenderer, s: SimulationState): void {
    this.pass.setTexture('uWaterOld', s.water.read.texture);
    this.pass.setTexture('uWaterNew', s.water.write.texture);
    this.pass.setTexture('uFlux', s.flux.read.texture);
    this.pass.render(renderer, s.velocity);
    s.water.swap();
  }

  dispose(): void {
    this.pass.dispose();
  }
}
