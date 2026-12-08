// 地形メッシュとジオラマ側面（高さは GPU の地形テクスチャから頂点シェーダーで取得）
import * as THREE from 'three';
import { createEdgeGeometry, createGridGeometry } from '../rendering/GridGeometry';
import { createSceneMaterial, type SceneUniforms } from '../rendering/SceneUniforms';
import { DIORAMA_BOTTOM } from '../app/Config';
import terrainVert from '../shaders/terrain/terrain.vert?raw';
import terrainFrag from '../shaders/terrain/terrain.frag?raw';
import skirtVert from '../shaders/terrain/skirt.vert?raw';
import skirtFrag from '../shaders/terrain/skirt.frag?raw';

export class TerrainMesh {
  readonly group = new THREE.Group();
  readonly surface: THREE.Mesh;
  readonly skirt: THREE.Mesh;
  readonly material: THREE.ShaderMaterial;
  private readonly skirtMaterial: THREE.ShaderMaterial;

  constructor(grid: number, cell: number, shared: SceneUniforms) {
    this.material = createSceneMaterial('Terrain', terrainVert, terrainFrag, shared, {
      uDebugMode: { value: 0 },
      uDebugRange: { value: new THREE.Vector4(0, 1, 1, 0) },
    });
    this.surface = new THREE.Mesh(createGridGeometry(grid, cell), this.material);
    this.surface.frustumCulled = false; // 頂点はシェーダーで動くので CPU 側のバウンディングは使わない
    this.surface.name = 'terrain';
    this.skirtMaterial = createSceneMaterial('TerrainSkirt', skirtVert, skirtFrag, shared, {}, { side: THREE.DoubleSide });
    this.skirt = new THREE.Mesh(createEdgeGeometry(grid, cell, DIORAMA_BOTTOM), this.skirtMaterial);
    this.skirt.frustumCulled = false;
    this.skirt.name = 'terrainSkirt';
    this.group.add(this.surface, this.skirt);
  }

  setDebug(mode: number, range: THREE.Vector4): void {
    this.material.uniforms.uDebugMode.value = mode;
    (this.material.uniforms.uDebugRange.value as THREE.Vector4).copy(range);
  }

  setWireframe(on: boolean): void {
    this.material.wireframe = on;
  }

  dispose(): void {
    this.surface.geometry.dispose();
    this.skirt.geometry.dispose();
    this.material.dispose();
    this.skirtMaterial.dispose();
  }
}
