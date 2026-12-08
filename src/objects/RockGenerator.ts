// 低ポリゴンの岩：メッシュ生成と高さ場への刻印（同じ楕円体から作るので見た目と水の当たりが一致する）
import * as THREE from 'three';
import type { RockPlacement } from '../terrain/TerrainData';
import { Noise2D } from '../terrain/Noise';

interface StampTarget {
  grid: number;
  cell: number;
  height: Float32Array;
  bedrock: Float32Array;
  water: Float32Array;
  heightAt(x: number, z: number): number;
}

/** 岩の楕円体の上面の高さ（外側なら null） */
export function rockTopAt(r: RockPlacement, x: number, z: number): number | null {
  const dx = x - r.x;
  const dz = z - r.z;
  const c = Math.cos(r.rotation);
  const s = Math.sin(r.rotation);
  // ワールド → ローカル（Matrix4.makeRotationY の逆回転）
  const lx = c * dx - s * dz;
  const lz = s * dx + c * dz;
  const q = (lx / r.sx) ** 2 + (lz / r.sz) ** 2;
  if (q >= 1) return null;
  return r.baseY + r.sy * Math.sqrt(1 - q) * 0.92;
}

/** 岩を高さ場に刻む：その範囲は露出した岩盤になり、水は岩をよけて流れる */
export function stampRock(t: StampTarget, r: RockPlacement): void {
  r.baseY = t.heightAt(r.x, r.z) - 0.3 * r.sy;
  const ext = Math.max(r.sx, r.sz);
  const i0 = Math.max(0, Math.floor((r.x - ext) / t.cell));
  const i1 = Math.min(t.grid - 1, Math.ceil((r.x + ext) / t.cell));
  const j0 = Math.max(0, Math.floor((r.z - ext) / t.cell));
  const j1 = Math.min(t.grid - 1, Math.ceil((r.z + ext) / t.cell));
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      const top = rockTopAt(r, (i + 0.5) * t.cell, (j + 0.5) * t.cell);
      if (top === null) continue;
      const k = j * t.grid + i;
      if (top > t.height[k]) {
        t.height[k] = top;
        t.water[k] = 0;
      }
      t.bedrock[k] = t.height[k];
    }
  }
}

/** 岩のメッシュ（ワールド座標、フラットシェーディング用に非インデックス化） */
export function createRockGeometry(r: RockPlacement): THREE.BufferGeometry {
  const base = new THREE.IcosahedronGeometry(1, 1);
  const geo = base.toNonIndexed();
  base.dispose();
  const noise = new Noise2D(r.seed);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    // 同じ頂点位置は同じ変位になるよう、位置の関数でゆがめる
    const disp = 1 + 0.16 * noise.noise(v.x * 1.7 + v.y * 0.9 + 3.1, v.z * 1.7 - v.y * 1.3 + 7.7);
    v.multiplyScalar(disp);
    if (v.y < -0.4) v.y = -0.4;
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(r.x, r.baseY, r.z),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), r.rotation),
    new THREE.Vector3(r.sx, r.sy, r.sz),
  );
  geo.applyMatrix4(m);
  geo.computeVertexNormals();
  return geo;
}

/** 岩の色（灰褐色のばらつき） */
export function rockColor(r: RockPlacement): THREE.Color {
  const t = (r.seed % 1000) / 1000;
  return new THREE.Color(0.5 + 0.08 * t, 0.46 + 0.05 * t, 0.42);
}
