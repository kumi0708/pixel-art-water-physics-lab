// 1 種類の生き物をまとめてインスタンス描画する。CPU は毎フレーム、個体ごとの数値（位置・向き・位相など）だけを書き換える。
import * as THREE from 'three';
import { createSceneMaterial, type SceneUniforms } from '../rendering/SceneUniforms';
import animalVert from '../shaders/objects/animal.vert?raw';
import animalFrag from '../shaders/objects/animal.frag?raw';

/** 高さの決め方（animal.vert の aInfo.w） */
export const HEIGHT_MODE = {
  /** 地面に立つ（水中なら水底） */
  ground: 0,
  /** 陸では地面、水深があれば水面に浮く */
  floatWhenWet: 1,
  /** 地面か水面の高い方 + 高度（空を飛ぶ） */
  fly: 2,
  /** 水中：水底 + 水深 × 高度（割合） */
  underwater: 3,
  /** 水面 + 高度（イルカのジャンプ。負なら水面下） */
  surface: 4,
} as const;

export interface CreatureInstance {
  x: number;
  z: number;
  /** 進行方向 [rad]（ローカル +X が前） */
  heading: number;
  /** アニメーション位相 */
  phase: number;
  scale: number;
  /** 高度（mode により意味が変わる） */
  alt: number;
  /** 移動中 0..1（脚の動き） */
  moving: number;
  mode: number;
  /** 機首の上下 [rad] */
  tilt: number;
  /** マゼンタ (1,0,1) の頂点色をこの色に置き換える（個体ごとの色違い） */
  tint: THREE.Color;
}

export class AnimalGroup<T extends CreatureInstance> {
  readonly mesh: THREE.Mesh;
  readonly items: T[] = [];
  private readonly pose: THREE.InstancedBufferAttribute;
  private readonly info: THREE.InstancedBufferAttribute;
  private readonly extra: THREE.InstancedBufferAttribute;
  private readonly material: THREE.ShaderMaterial;
  private readonly capacity: number;

  constructor(geometry: THREE.InstancedBufferGeometry, capacity: number, shared: SceneUniforms, name: string) {
    this.capacity = capacity;
    // 毎フレーム書き換えるバッファは最初に 1 回だけ確保する
    const make = (): THREE.InstancedBufferAttribute => new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.pose = make();
    this.info = make();
    this.extra = make();
    geometry.setAttribute('aPose', this.pose);
    geometry.setAttribute('aInfo', this.info);
    geometry.setAttribute('aExtra', this.extra);
    geometry.instanceCount = 0;
    // 水面（renderOrder 2、深度を書かない）の後に描く。alpha は常に 1 で深度も書くので、見た目は不透明
    this.material = createSceneMaterial(name, animalVert, animalFrag, shared, {}, { side: THREE.DoubleSide, transparent: true, depthWrite: true });
    this.mesh = new THREE.Mesh(geometry, this.material);
    this.mesh.renderOrder = 3;
    this.mesh.frustumCulled = false;
    this.mesh.name = name;
  }

  add(item: T): boolean {
    if (this.items.length >= this.capacity) return false;
    this.items.push(item);
    return true;
  }

  upload(): void {
    const p = this.pose.array as Float32Array;
    const f = this.info.array as Float32Array;
    const e = this.extra.array as Float32Array;
    this.items.forEach((a, i) => {
      const o = i * 4;
      p[o] = a.x;
      p[o + 1] = a.z;
      p[o + 2] = a.heading;
      p[o + 3] = a.phase;
      f[o] = a.scale;
      f[o + 1] = a.alt;
      f[o + 2] = a.moving;
      f[o + 3] = a.mode;
      e[o] = a.tilt;
      e[o + 1] = a.tint.r;
      e[o + 2] = a.tint.g;
      e[o + 3] = a.tint.b;
    });
    this.pose.needsUpdate = true;
    this.info.needsUpdate = true;
    this.extra.needsUpdate = true;
    (this.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = this.items.length;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
