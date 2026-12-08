// 5. 土砂移流パス と 8. 浮遊土砂の更新パス
import type * as THREE from 'three';
import { SimulationPass, type UniformMap } from './SimulationPass';
import type { SimulationState } from './SimulationState';
import advectFragment from '../shaders/simulation/sedimentAdvect.frag?raw';
import applyFragment from '../shaders/simulation/sedimentApply.frag?raw';

export class SedimentPass {
  readonly advect: SimulationPass;
  readonly apply: SimulationPass;

  constructor(shared: UniformMap) {
    this.advect = new SimulationPass('SedimentAdvect', advectFragment, shared, {
      uWater: { value: null },
      uVelocity: { value: null },
      uFlux: { value: null },
      uRiverSediment: { value: 0 },
      uMorph: { value: 1 },
    });
    this.apply = new SimulationPass('SedimentApply', applyFragment, shared, {
      uWater: { value: null },
      uExchange: { value: null },
    });
  }

  setParams(riverSediment: number, morph: number): void {
    this.advect.uniforms.uRiverSediment.value = riverSediment;
    this.advect.uniforms.uMorph.value = morph;
  }

  runAdvect(renderer: THREE.WebGLRenderer, s: SimulationState): void {
    this.advect.setTexture('uWater', s.water.read.texture);
    this.advect.setTexture('uVelocity', s.velocity.texture);
    this.advect.setTexture('uFlux', s.flux.read.texture);
    this.advect.render(renderer, s.water.write);
    s.water.swap();
  }

  runApply(renderer: THREE.WebGLRenderer, s: SimulationState): void {
    this.apply.setTexture('uWater', s.water.read.texture);
    this.apply.setTexture('uExchange', s.exchange.texture);
    this.apply.render(renderer, s.water.write);
    s.water.swap();
  }

  dispose(): void {
    this.advect.dispose();
    this.apply.dispose();
  }
}
