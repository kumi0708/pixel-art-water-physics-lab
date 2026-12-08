// 浜辺の動物（カニ・ウミガメ・カモメ）の低ポリゴンモデル。ローカル +X が進行方向、原点が足元。
import * as THREE from 'three';

export const PART = { body: 0, legL: 1, legR: 2, wingL: 3, wingR: 4, claw: 5, head: 6, tail: 7, bell: 8, tentacle: 9, fluke: 10 } as const;

export interface Piece {
  geo: THREE.BufferGeometry;
  color: THREE.Color;
  part: number;
}

export function at(geo: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1): THREE.BufferGeometry {
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(sx, sy, sz),
  );
  return geo.applyMatrix4(m);
}

export function merge(pieces: Piece[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const nrm: number[] = [];
  const col: number[] = [];
  const part: number[] = [];
  for (const p of pieces) {
    const g = p.geo.index ? p.geo.toNonIndexed() : p.geo;
    g.computeVertexNormals();
    const a = g.getAttribute('position');
    const n = g.getAttribute('normal');
    for (let i = 0; i < a.count; i++) {
      pos.push(a.getX(i), a.getY(i), a.getZ(i));
      nrm.push(n.getX(i), n.getY(i), n.getZ(i));
      col.push(p.color.r, p.color.g, p.color.b);
      part.push(p.part);
    }
    if (g !== p.geo) g.dispose();
    p.geo.dispose();
  }
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1));
  return geo;
}

export const BLACK = new THREE.Color(0, 0, 0);
export const WHITE = new THREE.Color(0.97, 0.97, 0.94);

/** カニ：まるい甲羅、大きなはさみ、飛び出た目、左右 3 本ずつの脚（横歩きするので横向き = 進行方向） */
export function createCrabGeometry(): THREE.BufferGeometry {
  const shell = new THREE.Color(0.93, 0.36, 0.24);
  const light = new THREE.Color(1.0, 0.62, 0.45);
  const p: Piece[] = [];
  p.push({ geo: at(new THREE.SphereGeometry(0.16, 8, 5), 0, 0.12, 0, 0, 0, 0, 1, 0.55, 1.25), color: shell, part: PART.body });
  p.push({ geo: at(new THREE.SphereGeometry(0.1, 6, 4), 0, 0.09, 0, 0, 0, 0, 1.1, 0.4, 1.3), color: light, part: PART.body });
  // 目（進行方向は ±X だが、顔は +Z 側）
  for (const s of [-1, 1]) {
    p.push({ geo: at(new THREE.CylinderGeometry(0.012, 0.012, 0.09, 4), s * 0.05, 0.22, 0.12), color: shell, part: PART.head });
    p.push({ geo: at(new THREE.SphereGeometry(0.035, 6, 4), s * 0.05, 0.27, 0.12), color: WHITE, part: PART.head });
    p.push({ geo: at(new THREE.SphereGeometry(0.02, 5, 3), s * 0.05, 0.275, 0.145), color: BLACK, part: PART.head });
    // はさみ
    p.push({ geo: at(new THREE.SphereGeometry(0.07, 6, 4), s * 0.15, 0.13, 0.2, 0, 0, 0, 1, 0.7, 1.3), color: shell, part: PART.claw });
    p.push({ geo: at(new THREE.ConeGeometry(0.03, 0.09, 4), s * 0.15, 0.17, 0.28, Math.PI / 2, 0, 0), color: light, part: PART.claw });
  }
  // 脚：左右（±X）に 3 本ずつ
  for (const s of [-1, 1]) {
    for (let k = 0; k < 3; k++) {
      const z = -0.1 + k * 0.08;
      p.push({ geo: at(new THREE.CylinderGeometry(0.014, 0.01, 0.2, 4), s * 0.2, 0.06, z, 0, 0, s * 1.0), color: shell, part: s < 0 ? PART.legL : PART.legR });
    }
  }
  return merge(p);
}

/** ウミガメ：ドーム型の甲羅と模様、頭、4 本のひれ */
export function createTurtleGeometry(): THREE.BufferGeometry {
  const shell = new THREE.Color(0.36, 0.56, 0.32);
  const pattern = new THREE.Color(0.55, 0.7, 0.36);
  const skin = new THREE.Color(0.62, 0.76, 0.55);
  const p: Piece[] = [];
  p.push({ geo: at(new THREE.SphereGeometry(0.3, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), 0, 0.06, 0, 0, 0, 0, 1.25, 0.75, 1), color: shell, part: PART.body });
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2;
    p.push({ geo: at(new THREE.CircleGeometry(0.07, 6), Math.cos(a) * 0.17, 0.25, Math.sin(a) * 0.14, -1.25, 0, 0), color: pattern, part: PART.body });
  }
  p.push({ geo: at(new THREE.CylinderGeometry(0.31, 0.33, 0.06, 10), 0, 0.05, 0, 0, 0, 0, 1.25, 1, 1), color: skin, part: PART.body });
  p.push({ geo: at(new THREE.SphereGeometry(0.1, 7, 5), 0.44, 0.14, 0), color: skin, part: PART.head });
  for (const s of [-1, 1]) {
    p.push({ geo: at(new THREE.SphereGeometry(0.022, 5, 3), 0.5, 0.18, s * 0.06), color: BLACK, part: PART.head });
    // 前ひれ・後ろひれ
    p.push({ geo: at(new THREE.BoxGeometry(0.2, 0.03, 0.1), 0.2, 0.05, s * 0.32, 0, s * 0.5, 0), color: skin, part: s < 0 ? PART.legL : PART.legR });
    p.push({ geo: at(new THREE.BoxGeometry(0.12, 0.03, 0.08), -0.26, 0.05, s * 0.26, 0, -s * 0.6, 0), color: skin, part: s < 0 ? PART.legR : PART.legL });
  }
  return merge(p);
}

/** カモメ：白い胴体、灰色の翼、黄色いくちばし */
export function createGullGeometry(): THREE.BufferGeometry {
  const wing = new THREE.Color(0.7, 0.74, 0.78);
  const beak = new THREE.Color(1.0, 0.78, 0.25);
  const p: Piece[] = [];
  p.push({ geo: at(new THREE.SphereGeometry(0.1, 7, 5), 0, 0, 0, 0, 0, 0, 1.8, 0.8, 0.8), color: WHITE, part: PART.body });
  p.push({ geo: at(new THREE.SphereGeometry(0.07, 6, 4), 0.17, 0.04, 0), color: WHITE, part: PART.head });
  p.push({ geo: at(new THREE.ConeGeometry(0.025, 0.08, 4), 0.26, 0.03, 0, 0, 0, -Math.PI / 2), color: beak, part: PART.head });
  for (const s of [-1, 1]) {
    p.push({ geo: at(new THREE.SphereGeometry(0.015, 4, 3), 0.21, 0.07, s * 0.045), color: BLACK, part: PART.head });
    const w = new THREE.BufferGeometry();
    // 三角形の翼（付け根 → 翼端）
    w.setAttribute('position', new THREE.Float32BufferAttribute([0.08, 0.02, s * 0.05, -0.1, 0.02, s * 0.05, -0.02, 0.02, s * 0.42, 0.08, 0.02, s * 0.05, -0.02, 0.02, s * 0.42, -0.1, 0.02, s * 0.05], 3));
    p.push({ geo: w, color: wing, part: s < 0 ? PART.wingL : PART.wingR });
  }
  p.push({ geo: at(new THREE.ConeGeometry(0.06, 0.12, 4), -0.2, 0.0, 0, 0, 0, Math.PI / 2, 1, 1, 0.4), color: wing, part: PART.body });
  return merge(p);
}
