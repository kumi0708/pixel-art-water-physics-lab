// 水面・側面水のマテリアル
import * as THREE from 'three';
import { createSceneMaterial, type SceneUniforms } from '../rendering/SceneUniforms';
import waterVert from '../shaders/water/water.vert?raw';
import waterFrag from '../shaders/water/water.frag?raw';
import sideVert from '../shaders/water/waterSide.vert?raw';
import sideFrag from '../shaders/water/waterSide.frag?raw';

export interface WaterUniforms {
  [name: string]: THREE.IUniform;
  uTransparency: THREE.IUniform<number>;
  uBanded: THREE.IUniform<number>;
  uReflTex: THREE.IUniform<THREE.Texture | null>;
  uReflMatrix: THREE.IUniform<THREE.Matrix4>;
  uReflEnabled: THREE.IUniform<number>;
  uReflHeight: THREE.IUniform<number>;
  uReflRes: THREE.IUniform<THREE.Vector2>;
  uViewDir: THREE.IUniform<THREE.Vector3>;
  uCameraPos: THREE.IUniform<THREE.Vector3>;
  uPerspective: THREE.IUniform<number>;
}

export function createWaterUniforms(): WaterUniforms {
  return {
    uTransparency: { value: 0.85 },
    uBanded: { value: 1 },
    uReflTex: { value: null },
    uReflMatrix: { value: new THREE.Matrix4() },
    uReflEnabled: { value: 0 },
    uReflHeight: { value: 0 },
    uReflRes: { value: new THREE.Vector2(640, 360) },
    uViewDir: { value: new THREE.Vector3(0, 1, 0) },
    uCameraPos: { value: new THREE.Vector3() },
    uPerspective: { value: 0 },
  };
}

export function createWaterSurfaceMaterial(shared: SceneUniforms, water: WaterUniforms): THREE.ShaderMaterial {
  return createSceneMaterial('WaterSurface', waterVert, waterFrag, shared, water, {
    transparent: true,
    depthWrite: false,
  });
}

export function createWaterSideMaterial(shared: SceneUniforms, water: WaterUniforms): THREE.ShaderMaterial {
  return createSceneMaterial('WaterSide', sideVert, sideFrag, shared, water, {
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}
