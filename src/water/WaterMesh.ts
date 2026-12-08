// 水面メッシュ（シミュレーショングリッドと同じ頂点配置）とジオラマ側面の水
import * as THREE from 'three';
import { createEdgeGeometry, createGridGeometry } from '../rendering/GridGeometry';
import type { SceneUniforms } from '../rendering/SceneUniforms';
import { createWaterSideMaterial, createWaterSurfaceMaterial, createWaterUniforms, type WaterUniforms } from './WaterMaterial';

export class WaterMesh {
  readonly group = new THREE.Group();
  readonly surface: THREE.Mesh;
  readonly side: THREE.Mesh;
  readonly uniforms: WaterUniforms;
  private readonly surfaceMaterial: THREE.ShaderMaterial;
  private readonly sideMaterial: THREE.ShaderMaterial;

  constructor(grid: number, cell: number, shared: SceneUniforms) {
    this.uniforms = createWaterUniforms();
    this.surfaceMaterial = createWaterSurfaceMaterial(shared, this.uniforms);
    this.sideMaterial = createWaterSideMaterial(shared, this.uniforms);
    this.surface = new THREE.Mesh(createGridGeometry(grid, cell), this.surfaceMaterial);
    this.surface.frustumCulled = false;
    this.surface.renderOrder = 2;
    this.surface.name = 'waterSurface';
    this.side = new THREE.Mesh(createEdgeGeometry(grid, cell, 0), this.sideMaterial);
    this.side.frustumCulled = false;
    this.side.renderOrder = 1;
    this.side.name = 'waterSide';
    this.group.add(this.side, this.surface);
  }

  setWireframe(on: boolean): void {
    this.surfaceMaterial.wireframe = on;
  }

  dispose(): void {
    this.surface.geometry.dispose();
    this.side.geometry.dispose();
    this.surfaceMaterial.dispose();
    this.sideMaterial.dispose();
  }
}
