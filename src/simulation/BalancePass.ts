// 9. 収支記録パス：外部ソースの水の出入りと河川からの土砂供給を累積する
import type * as THREE from 'three';
import { SimulationPass, type UniformMap } from './SimulationPass';
import type { SimulationState } from './SimulationState';
import fragment from '../shaders/simulation/accum.frag?raw';

export class BalancePass {
  readonly pass: SimulationPass;

  constructor(shared: UniformMap) {
    this.pass = new SimulationPass('Balance', fragment, shared, {
      uAccum: { value: null },
      uVelocity: { value: null },
      uRiverSediment: { value: 0 },
      uMorph: { value: 1 },
      uSedimentOn: { value: 0 },
    });
  }

  setParams(riverSediment: number, morph: number, sedimentOn: boolean): void {
    this.pass.uniforms.uRiverSediment.value = riverSediment;
    this.pass.uniforms.uMorph.value = morph;
    this.pass.uniforms.uSedimentOn.value = sedimentOn ? 1 : 0;
  }

  run(renderer: THREE.WebGLRenderer, s: SimulationState): void {
    this.pass.setTexture('uAccum', s.accum.read.texture);
    this.pass.setTexture('uVelocity', s.velocity.texture);
    this.pass.render(renderer, s.accum.write);
    s.accum.swap();
  }

  dispose(): void {
    this.pass.dispose();
  }
}
