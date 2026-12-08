// 海の生き物と海底の飾りの低ポリゴンモデル。ローカル +X が進行方向、原点が基準点。
// マゼンタ (1,0,1) の頂点色は個体ごとの色（aExtra.yzw）に置き換わる。
import * as THREE from 'three';
import { BLACK, PART, WHITE, at, merge, type Piece } from './AnimalGeometry';

const TINT = new THREE.Color(1, 0, 1);

/** 熱帯魚：体（色は個体ごと）、白い帯、尾びれ、背びれ */
export function createFishGeometry(): THREE.BufferGeometry {
  const fin = new THREE.Color(0.95, 0.85, 0.4);
  const p: Piece[] = [];
  p.push({ geo: at(new THREE.SphereGeometry(0.07, 7, 5), 0, 0, 0, 0, 0, 0, 1.5, 1.1, 0.55), color: TINT, part: PART.body });
  // 白い帯（クマノミ風）
  p.push({ geo: at(new THREE.CylinderGeometry(0.068, 0.068, 0.025, 8), 0.04, 0, 0, 0, 0, Math.PI / 2, 1, 1.15, 0.6), color: WHITE, part: PART.body });
  for (const sz of [-1, 1]) p.push({ geo: at(new THREE.SphereGeometry(0.014, 4, 3), 0.075, 0.02, sz * 0.033), color: BLACK, part: PART.head });
  // 尾びれ（三角形 2 枚）
  const tail = new THREE.BufferGeometry();
  tail.setAttribute('position', new THREE.Float32BufferAttribute([-0.09, 0, 0, -0.18, 0.06, 0, -0.18, -0.06, 0], 3));
  p.push({ geo: tail, color: TINT, part: PART.tail });
  const dorsal = new THREE.BufferGeometry();
  dorsal.setAttribute('position', new THREE.Float32BufferAttribute([0.04, 0.06, 0, -0.06, 0.06, 0, -0.04, 0.11, 0], 3));
  p.push({ geo: dorsal, color: fin, part: PART.body });
  return merge(p);
}

/** イルカ：流線形の体、白いお腹、背びれ、くちばし、尾びれ */
export function createDolphinGeometry(): THREE.BufferGeometry {
  const back = new THREE.Color(0.42, 0.55, 0.68);
  const belly = new THREE.Color(0.86, 0.9, 0.93);
  const p: Piece[] = [];
  p.push({ geo: at(new THREE.SphereGeometry(0.16, 9, 6), 0, 0, 0, 0, 0, 0, 3.0, 1.0, 1.0), color: back, part: PART.body });
  p.push({ geo: at(new THREE.SphereGeometry(0.14, 8, 5), 0.05, -0.04, 0, 0, 0, 0, 2.6, 0.75, 0.9), color: belly, part: PART.body });
  // くちばしと目
  p.push({ geo: at(new THREE.ConeGeometry(0.05, 0.16, 6), 0.53, -0.02, 0, 0, 0, -Math.PI / 2), color: back, part: PART.head });
  for (const sz of [-1, 1]) p.push({ geo: at(new THREE.SphereGeometry(0.022, 5, 3), 0.36, 0.05, sz * 0.11), color: BLACK, part: PART.head });
  // 背びれ
  const dorsal = new THREE.BufferGeometry();
  dorsal.setAttribute('position', new THREE.Float32BufferAttribute([0.08, 0.13, 0, -0.14, 0.12, 0, -0.1, 0.32, 0], 3));
  p.push({ geo: dorsal, color: back, part: PART.body });
  // 胸びれ
  for (const sz of [-1, 1]) p.push({ geo: at(new THREE.BoxGeometry(0.12, 0.015, 0.1), 0.15, -0.08, sz * 0.17, 0, sz * 0.5, sz * 0.4), color: back, part: PART.body });
  // 尾の付け根と尾びれ（上下に打つ）
  p.push({ geo: at(new THREE.ConeGeometry(0.08, 0.3, 6), -0.55, 0, 0, 0, 0, Math.PI / 2), color: back, part: PART.fluke });
  p.push({ geo: at(new THREE.BoxGeometry(0.1, 0.02, 0.34), -0.72, 0, 0), color: back, part: PART.fluke });
  return merge(p);
}

/** クラゲ：半透明風の傘（拍動）と揺れる触手 */
export function createJellyfishGeometry(): THREE.BufferGeometry {
  const bell = new THREE.Color(1.0, 0.7, 0.88);
  const inner = new THREE.Color(1.0, 0.5, 0.75);
  const tent = new THREE.Color(0.95, 0.78, 0.95);
  const p: Piece[] = [];
  p.push({ geo: at(new THREE.SphereGeometry(0.16, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), 0, 0, 0, 0, 0, 0, 1, 0.8, 1), color: bell, part: PART.bell });
  p.push({ geo: at(new THREE.SphereGeometry(0.06, 6, 4), 0, 0.03, 0), color: inner, part: PART.bell });
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    const len = 0.22 + (k % 2) * 0.08;
    p.push({ geo: at(new THREE.CylinderGeometry(0.008, 0.004, len, 3), Math.cos(a) * 0.1, -len / 2, Math.sin(a) * 0.1), color: tent, part: PART.tentacle });
  }
  return merge(p);
}

/** ヒトデ：5 本の腕（色は個体ごと） */
export function createStarfishGeometry(): THREE.BufferGeometry {
  const dot = new THREE.Color(1.0, 0.95, 0.85);
  const p: Piece[] = [];
  p.push({ geo: at(new THREE.CylinderGeometry(0.05, 0.06, 0.03, 5), 0, 0.015, 0), color: TINT, part: PART.body });
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2;
    const g = new THREE.ConeGeometry(0.035, 0.14, 4);
    g.rotateZ(-Math.PI / 2);
    g.scale(1, 0.45, 1);
    g.rotateY(-a);
    g.translate(Math.cos(a) * 0.08, 0.015, Math.sin(a) * 0.08);
    p.push({ geo: g, color: TINT, part: PART.body });
    p.push({ geo: at(new THREE.SphereGeometry(0.008, 3, 2), Math.cos(a) * 0.06, 0.03, Math.sin(a) * 0.06), color: dot, part: PART.body });
  }
  return merge(p);
}

/** サンゴ：枝分かれした指状の塊とテーブル状の板（色は個体ごと） */
export function createCoralGeometry(): THREE.BufferGeometry {
  const p: Piece[] = [];
  const tip = new THREE.Color(1.0, 0.92, 0.85);
  // 枝サンゴ
  const branches: [number, number, number, number][] = [
    [0, 0, 0.32, 0],
    [0.08, 0.04, 0.24, 0.5],
    [-0.07, 0.05, 0.26, -0.45],
    [0.02, -0.08, 0.2, 0.3],
    [-0.04, -0.05, 0.28, -0.2],
  ];
  for (const [x, z, h, lean] of branches) {
    p.push({ geo: at(new THREE.CylinderGeometry(0.022, 0.035, h, 5), x + Math.sin(lean) * h * 0.25, h / 2, z, lean * 0.6, 0, lean), color: TINT, part: PART.body });
    p.push({ geo: at(new THREE.SphereGeometry(0.03, 5, 3), x + Math.sin(lean) * h * 0.5, h, z), color: tip, part: PART.body });
  }
  // 脳サンゴ（丸い塊）
  p.push({ geo: at(new THREE.SphereGeometry(0.12, 7, 4, 0, Math.PI * 2, 0, Math.PI / 2), 0.22, 0, 0.12), color: TINT, part: PART.body });
  return merge(p);
}

/** 巻き貝：ピンクの螺旋の円錐 */
export function createShellGeometry(): THREE.BufferGeometry {
  const p: Piece[] = [];
  const shell = new THREE.Color(1.0, 0.82, 0.78);
  const stripe = new THREE.Color(0.9, 0.55, 0.5);
  p.push({ geo: at(new THREE.ConeGeometry(0.06, 0.16, 6), 0, 0.05, 0, 0, 0, Math.PI / 2 - 0.25), color: shell, part: PART.body });
  p.push({ geo: at(new THREE.CylinderGeometry(0.045, 0.06, 0.03, 6), -0.03, 0.05, 0, 0, 0, Math.PI / 2 - 0.25), color: stripe, part: PART.body });
  p.push({ geo: at(new THREE.SphereGeometry(0.055, 6, 4), -0.07, 0.045, 0, 0, 0, 0, 0.6, 0.9, 1), color: shell, part: PART.body });
  return merge(p);
}
