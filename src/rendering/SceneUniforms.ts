// 描画用マテリアルで共有する uniform（同じオブジェクトを参照するので 1 か所の更新で全マテリアルに反映される）
import * as THREE from 'three';
import sceneGlsl from '../shaders/common/scene.glsl?raw';

export interface SceneUniforms {
  [name: string]: THREE.IUniform;
  uTerrain: THREE.IUniform<THREE.Texture | null>;
  uWater: THREE.IUniform<THREE.Texture | null>;
  uVelocity: THREE.IUniform<THREE.Texture | null>;
  uGrid: THREE.IUniform<THREE.Vector2>;
  uCell: THREE.IUniform<number>;
  uTime: THREE.IUniform<number>;
  uClip: THREE.IUniform<THREE.Vector2>;
  uLightDir: THREE.IUniform<THREE.Vector3>;
  uShowGrid: THREE.IUniform<number>;
  uBrushCursor: THREE.IUniform<THREE.Vector4>;
  uBrushHardness: THREE.IUniform<number>;
  uPixelWorld: THREE.IUniform<number>;
  uMorph: THREE.IUniform<number>;
  /** 水面に映る空の色（時間帯） */
  uSkyColor: THREE.IUniform<THREE.Color>;
  /** 太陽光の色（時間帯） */
  uSunColor: THREE.IUniform<THREE.Color>;
}

export function createSceneUniforms(grid: number, cell: number): SceneUniforms {
  return {
    uTerrain: { value: null },
    uWater: { value: null },
    uVelocity: { value: null },
    uGrid: { value: new THREE.Vector2(grid, grid) },
    uCell: { value: cell },
    uTime: { value: 0 },
    uClip: { value: new THREE.Vector2(0, 0) },
    uLightDir: { value: new THREE.Vector3(-0.62, 0.74, -0.26).normalize() },
    uShowGrid: { value: 0 },
    uBrushCursor: { value: new THREE.Vector4(0, 0, 1, 0) },
    uBrushHardness: { value: 0.5 },
    uPixelWorld: { value: 0.05 },
    uMorph: { value: 12 },
    uSkyColor: { value: new THREE.Color(0.82, 0.95, 0.92) },
    uSunColor: { value: new THREE.Color(1, 1, 0.95) },
  };
}

/** 共通 GLSL を前置した ShaderMaterial を作る */
export function createSceneMaterial(
  name: string,
  vertex: string,
  fragment: string,
  shared: SceneUniforms,
  own: Record<string, THREE.IUniform> = {},
  params: THREE.ShaderMaterialParameters = {},
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name,
    vertexShader: `${sceneGlsl}\n${vertex}`,
    fragmentShader: `#define SCENE_FRAGMENT\n${sceneGlsl}\n${fragment}`,
    uniforms: { ...shared, ...own },
    ...params,
  });
}
