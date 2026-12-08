// 岩と植物を 1 つのジオメトリに結合して描画する（ドローコールを 1 回にする）
import * as THREE from 'three';
import type { TerrainData } from '../terrain/TerrainData';
import { createSceneMaterial, type SceneUniforms } from '../rendering/SceneUniforms';
import { createRockGeometry, rockColor } from './RockGenerator';
import { createPlantParts } from './PlantGenerator';
import propVert from '../shaders/objects/prop.vert?raw';
import propFrag from '../shaders/objects/prop.frag?raw';

interface Accum {
  pos: number[];
  nrm: number[];
  col: number[];
  base: number[];
  sway: number[];
}

function append(acc: Accum, geo: THREE.BufferGeometry, color: THREE.Color, base: [number, number, number], swayAmount: number, rootY: number, height: number): void {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.computeVertexNormals();
  const p = g.getAttribute('position');
  const n = g.getAttribute('normal');
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    acc.pos.push(p.getX(i), y, p.getZ(i));
    acc.nrm.push(n.getX(i), n.getY(i), n.getZ(i));
    // 頂点ごとに少し色を揺らしてピクセルアートらしい斑を作る
    const jitter = 1 + 0.06 * Math.sin(i * 12.9898 + base[0] * 3.1);
    acc.col.push(color.r * jitter, color.g * jitter, color.b * jitter);
    acc.base.push(base[0], base[1], base[2]);
    acc.sway.push(swayAmount * Math.max(0, (y - rootY) / Math.max(height, 0.01)));
  }
  if (g !== geo) g.dispose();
  geo.dispose();
}

export class PropMesh {
  readonly mesh: THREE.Mesh;
  private readonly material: THREE.ShaderMaterial;

  constructor(data: TerrainData, shared: SceneUniforms) {
    const acc: Accum = { pos: [], nrm: [], col: [], base: [], sway: [] };
    const cellH = (x: number, z: number): number => {
      const i = Math.min(data.grid - 1, Math.max(0, Math.floor(x / data.cell)));
      const j = Math.min(data.grid - 1, Math.max(0, Math.floor(z / data.cell)));
      return data.height[j * data.grid + i];
    };
    for (const r of data.rocks) {
      const geo = createRockGeometry(r);
      append(acc, geo, rockColor(r), [r.x, r.z, cellH(r.x, r.z)], 0, 0, 1);
    }
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    for (const p of data.props) {
      const h0 = cellH(p.x, p.z);
      m.compose(new THREE.Vector3(p.x, h0 - 0.02, p.z), q.setFromAxisAngle(up, p.rotation), new THREE.Vector3(p.scale, p.scale, p.scale));
      for (const part of createPlantParts(p)) {
        part.geometry.applyMatrix4(m);
        append(acc, part.geometry, part.color, [p.x, p.z, h0], part.sway, h0, 1.2 * p.scale);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(acc.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(acc.nrm, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(acc.col, 3));
    geo.setAttribute('aBase', new THREE.Float32BufferAttribute(acc.base, 3));
    geo.setAttribute('aSway', new THREE.Float32BufferAttribute(acc.sway, 1));
    this.material = createSceneMaterial('Props', propVert, propFrag, shared, { uWind: { value: 0.06 } });
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.name = 'props';
  }

  get vertexCount(): number {
    return this.mesh.geometry.getAttribute('position').count;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
