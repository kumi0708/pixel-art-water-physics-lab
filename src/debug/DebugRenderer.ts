// デバッグ可視化：表示モードの切り替え（カラーマップ・ヒートマップ）と、GPU インスタンス描画の流向矢印
import * as THREE from 'three';
import type { DebugView } from '../app/Settings';
import { createSceneMaterial, type SceneUniforms } from '../rendering/SceneUniforms';
import arrowVert from '../shaders/objects/arrow.vert?raw';
import arrowFrag from '../shaders/objects/arrow.frag?raw';

export interface DebugViewInfo {
  id: DebugView;
  label: string;
  mode: number;
  range: [number, number];
  legend: string;
  arrows: boolean;
}

export const DEBUG_VIEWS: DebugViewInfo[] = [
  { id: 'final', label: 'Final Render', mode: 0, range: [0, 1], legend: '', arrows: false },
  { id: 'waterDepth', label: 'Water Depth', mode: 1, range: [0, 2.5], legend: '水深 0 – 2.5 m（turbo）', arrows: false },
  { id: 'surfaceHeight', label: 'Water Surface Height', mode: 2, range: [-0.6, 1.2], legend: '水面高 −0.6 – 1.2 m', arrows: false },
  { id: 'terrainHeight', label: 'Terrain Height', mode: 3, range: [-2.5, 5], legend: '地形高 −2.5 – 5 m', arrows: false },
  { id: 'flowVelocity', label: 'Flow Velocity', mode: 4, range: [0, 3], legend: '流速 0 – 3 m/s ＋ 矢印', arrows: true },
  { id: 'flowDirection', label: 'Flow Direction', mode: 5, range: [0, 1.5], legend: '色相 = 流向、彩度 = 流速（1.5 m/s で最大）＋ 矢印', arrows: true },
  { id: 'foam', label: 'Foam', mode: 6, range: [0, 1], legend: '泡 0 – 1', arrows: false },
  { id: 'sediment', label: 'Sediment', mode: 7, range: [0, 0.01], legend: '浮遊土砂（実量）0 – 1 cm', arrows: false },
  { id: 'erosion', label: 'Erosion', mode: 8, range: [0, 0.3], legend: '累積侵食量 0 – 30 cm（青）', arrows: false },
  { id: 'deposition', label: 'Deposition', mode: 9, range: [0, 0.3], legend: '累積堆積量 0 – 30 cm（赤）', arrows: false },
  { id: 'bedrock', label: 'Bedrock', mode: 10, range: [0, 3], legend: '岩盤までの砂の厚さ 0 – 3 m（灰 = 露出）', arrows: false },
];

export function debugViewInfo(id: DebugView): DebugViewInfo {
  return DEBUG_VIEWS.find((v) => v.id === id) ?? DEBUG_VIEWS[0];
}

/** 流向矢印（GPU で流速を読むので CPU への読み戻し不要） */
export class FlowArrows {
  readonly mesh: THREE.Mesh;
  private readonly material: THREE.ShaderMaterial;

  constructor(grid: number, cell: number, shared: SceneUniforms) {
    const spacing = Math.max(2, Math.round(grid / 40));
    const base = new THREE.BufferGeometry();
    // XZ 平面の矢印（+X 向き、長さ 1）
    const shape = [
      -0.5, 0, -0.08, 0.2, 0, -0.08, 0.2, 0, 0.08,
      -0.5, 0, -0.08, 0.2, 0, 0.08, -0.5, 0, 0.08,
      0.2, 0, -0.3, 0.5, 0, 0, 0.2, 0, 0.3,
    ];
    const geo = new THREE.InstancedBufferGeometry();
    base.setAttribute('position', new THREE.Float32BufferAttribute(shape, 3));
    geo.setAttribute('position', base.getAttribute('position'));
    const cells: number[] = [];
    for (let j = Math.floor(spacing / 2); j < grid; j += spacing) {
      for (let i = Math.floor(spacing / 2); i < grid; i += spacing) cells.push(i, j);
    }
    geo.setAttribute('aCell', new THREE.InstancedBufferAttribute(new Float32Array(cells), 2));
    geo.instanceCount = cells.length / 2;
    this.material = createSceneMaterial('FlowArrows', arrowVert, arrowFrag, shared, {
      uArrowScale: { value: spacing * cell * 0.95 },
      uSpeedMax: { value: 2 },
    }, { side: THREE.DoubleSide, depthTest: true });
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    this.mesh.visible = false;
    this.mesh.name = 'flowArrows';
    base.dispose();
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
