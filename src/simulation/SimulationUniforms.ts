// 全物理パスで共有する uniform
import * as THREE from 'three';
import type { UniformMap } from './SimulationPass';

export interface SharedUniforms extends UniformMap {
  uGrid: THREE.IUniform<THREE.Vector2>;
  uCell: THREE.IUniform<number>;
  uDt: THREE.IUniform<number>;
  uGravity: THREE.IUniform<number>;
  uSeaEdges: THREE.IUniform<THREE.Vector4>;
  uSpongeWidth: THREE.IUniform<number>;
  uTime: THREE.IUniform<number>;
  uSeaLevel: THREE.IUniform<number>;
  uWaveHeight: THREE.IUniform<number>;
  uWaveOmega: THREE.IUniform<number>;
  uWaveK: THREE.IUniform<number>;
  uWaveDir: THREE.IUniform<THREE.Vector2>;
  uWaveDir2: THREE.IUniform<THREE.Vector2>;
  uRivers: THREE.IUniform<THREE.Vector4[]>;
  uRiverFlow: THREE.IUniform<number>;
}

export function createSharedUniforms(grid: number, cell: number, dt: number): SharedUniforms {
  return {
    uGrid: { value: new THREE.Vector2(grid, grid) },
    uCell: { value: cell },
    uDt: { value: dt },
    uGravity: { value: 9.81 },
    uSeaEdges: { value: new THREE.Vector4() },
    uSpongeWidth: { value: 3.2 },
    uTime: { value: 0 },
    uSeaLevel: { value: 0 },
    uWaveHeight: { value: 0 },
    uWaveOmega: { value: 1 },
    uWaveK: { value: 1 },
    uWaveDir: { value: new THREE.Vector2(-1, 0) },
    uWaveDir2: { value: new THREE.Vector2(-1, 0) },
    uRivers: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] },
    uRiverFlow: { value: 1 },
  };
}
