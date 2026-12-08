// シミュレーショングリッドに対応するメッシュ（頂点 = セル中心、高さは頂点シェーダーで決める）
import * as THREE from 'three';

export function createGridGeometry(grid: number, cell: number): THREE.BufferGeometry {
  const positions = new Float32Array(grid * grid * 3);
  for (let j = 0; j < grid; j++) {
    for (let i = 0; i < grid; i++) {
      const k = (j * grid + i) * 3;
      positions[k] = (i + 0.5) * cell;
      positions[k + 1] = 0;
      positions[k + 2] = (j + 0.5) * cell;
    }
  }
  const index = new Uint32Array((grid - 1) * (grid - 1) * 6);
  let n = 0;
  for (let j = 0; j < grid - 1; j++) {
    for (let i = 0; i < grid - 1; i++) {
      const a = j * grid + i;
      // 反時計回り（上から見て）で表面を上向きにする
      index[n++] = a;
      index[n++] = a + grid;
      index[n++] = a + 1;
      index[n++] = a + 1;
      index[n++] = a + grid;
      index[n++] = a + grid + 1;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(new THREE.BufferAttribute(index, 1));
  return geo;
}

/**
 * グリッドの外周に沿った縦の帯（ジオラマ側面用）。aTop = 1 の頂点は上端（シェーダーで高さを決める）。
 * edges: N(z=0), E(x=max), S(z=max), W(x=0) を含めるかどうか
 */
export function createEdgeGeometry(grid: number, cell: number, bottomY: number, edges = [true, true, true, true]): THREE.BufferGeometry {
  const pos: number[] = [];
  const top: number[] = [];
  const idx: number[] = [];
  const max = (grid - 0.5) * cell;
  const min = 0.5 * cell;
  const lines: { x: number; z: number }[][] = [];
  const along = (f: (t: number) => { x: number; z: number }) => {
    const pts: { x: number; z: number }[] = [];
    for (let t = 0; t < grid; t++) pts.push(f((t + 0.5) * cell));
    return pts;
  };
  if (edges[0]) lines.push(along((t) => ({ x: t, z: min })));
  if (edges[1]) lines.push(along((t) => ({ x: max, z: t })));
  if (edges[2]) lines.push(along((t) => ({ x: t, z: max })));
  if (edges[3]) lines.push(along((t) => ({ x: min, z: t })));
  for (const line of lines) {
    for (let k = 0; k < line.length - 1; k++) {
      const base = pos.length / 3;
      for (const p of [line[k], line[k + 1]]) {
        pos.push(p.x, 0, p.z, p.x, bottomY, p.z);
        top.push(1, 0);
      }
      idx.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aTop', new THREE.Float32BufferAttribute(top, 1));
  geo.setIndex(idx);
  return geo;
}
