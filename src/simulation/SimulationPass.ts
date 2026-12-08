// フルスクリーン三角形で 1 枚の状態テクスチャを書く GPU パス
import * as THREE from 'three';
import commonGlsl from '../shaders/simulation/common.glsl?raw';
import sourcesGlsl from '../shaders/simulation/sources.glsl?raw';
import vertexShader from '../shaders/simulation/fullscreen.vert?raw';

let sharedGeometry: THREE.BufferGeometry | null = null;
let geometryUsers = 0;

function acquireGeometry(): THREE.BufferGeometry {
  if (!sharedGeometry) {
    sharedGeometry = new THREE.BufferGeometry();
    // 画面全体を覆う 1 枚の三角形
    sharedGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  }
  geometryUsers++;
  return sharedGeometry;
}

function releaseGeometry(): void {
  geometryUsers--;
  if (geometryUsers <= 0 && sharedGeometry) {
    sharedGeometry.dispose();
    sharedGeometry = null;
    geometryUsers = 0;
  }
}

export type UniformMap = Record<string, THREE.IUniform>;

export class SimulationPass {
  readonly material: THREE.RawShaderMaterial;
  readonly uniforms: UniformMap;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.Camera();
  private readonly mesh: THREE.Mesh;

  /**
   * @param fragmentBody パス固有の GLSL（共通ヘッダーと外部流入の定義の後に連結される）
   * @param shared 全パスで共有する uniform（同じオブジェクトを参照するので値の更新が全パスに反映される）
   * @param own パス固有の uniform
   */
  constructor(name: string, fragmentBody: string, shared: UniformMap, own: UniformMap) {
    this.uniforms = { ...shared, ...own };
    this.material = new THREE.RawShaderMaterial({
      name,
      glslVersion: THREE.GLSL3,
      vertexShader,
      fragmentShader: `${commonGlsl}\n${sourcesGlsl}\n${fragmentBody}`,
      uniforms: this.uniforms,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
    });
    this.mesh = new THREE.Mesh(acquireGeometry(), this.material);
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
  }

  setTexture(name: string, texture: THREE.Texture): void {
    this.uniforms[name].value = texture;
  }

  /** target に書き込む。呼び出し側で autoClear を切っておくこと */
  render(renderer: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget): void {
    renderer.setRenderTarget(target);
    renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.material.dispose();
    releaseGeometry();
  }
}
