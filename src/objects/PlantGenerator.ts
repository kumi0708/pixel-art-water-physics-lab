// 低ポリゴンの植物（サボテン・低木・草・アガベ）をプロシージャル生成する
import * as THREE from 'three';
import type { PropPlacement } from '../terrain/TerrainData';
import { Rng } from '../terrain/Noise';

export interface PlantPart {
  geometry: THREE.BufferGeometry;
  color: THREE.Color;
  /** 風で揺れる強さ（高さに比例して掛かる） */
  sway: number;
}

const UP = new THREE.Vector3(0, 1, 0);

function placed(geo: THREE.BufferGeometry, pos: THREE.Vector3, rot: THREE.Euler, scale = new THREE.Vector3(1, 1, 1)): THREE.BufferGeometry {
  const m = new THREE.Matrix4().compose(pos, new THREE.Quaternion().setFromEuler(rot), scale);
  geo.applyMatrix4(m);
  return geo;
}

function cactus(rng: Rng): PlantPart[] {
  const color = new THREE.Color(0.33, 0.55, 0.3);
  const h = rng.range(0.7, 1.1);
  const r = 0.085;
  const parts: PlantPart[] = [];
  parts.push({ geometry: placed(new THREE.CylinderGeometry(r * 0.85, r, h, 6), new THREE.Vector3(0, h / 2, 0), new THREE.Euler()), color, sway: 0.01 });
  parts.push({ geometry: placed(new THREE.ConeGeometry(r * 0.85, r * 1.2, 6), new THREE.Vector3(0, h + r * 0.6, 0), new THREE.Euler()), color, sway: 0.01 });
  const arms = rng.int(1, 2);
  for (let a = 0; a < arms; a++) {
    const side = a === 0 ? 1 : -1;
    const y = h * rng.range(0.35, 0.6);
    const reach = rng.range(0.16, 0.24);
    const up = rng.range(0.2, 0.36);
    parts.push({ geometry: placed(new THREE.CylinderGeometry(r * 0.6, r * 0.6, reach, 5), new THREE.Vector3((side * reach) / 2, y, 0), new THREE.Euler(0, 0, Math.PI / 2)), color, sway: 0.01 });
    parts.push({ geometry: placed(new THREE.CylinderGeometry(r * 0.55, r * 0.6, up, 5), new THREE.Vector3(side * reach, y + up / 2, 0), new THREE.Euler()), color, sway: 0.01 });
  }
  return parts;
}

function bush(rng: Rng): PlantPart[] {
  const parts: PlantPart[] = [];
  const n = rng.int(2, 4);
  for (let k = 0; k < n; k++) {
    const rad = rng.range(0.14, 0.26);
    const color = new THREE.Color(0.42 + rng.range(-0.04, 0.04), 0.52 + rng.range(-0.05, 0.05), 0.24);
    parts.push({
      geometry: placed(new THREE.IcosahedronGeometry(rad, 0), new THREE.Vector3(rng.range(-0.18, 0.18), rad * 0.8 + rng.range(0, 0.1), rng.range(-0.18, 0.18)), new THREE.Euler(rng.float(), rng.float(), 0)),
      color,
      sway: 0.08,
    });
  }
  return parts;
}

function grass(rng: Rng): PlantPart[] {
  const parts: PlantPart[] = [];
  const n = rng.int(5, 8);
  const color = new THREE.Color(0.66, 0.68, 0.34);
  for (let k = 0; k < n; k++) {
    const h = rng.range(0.25, 0.5);
    const a = rng.range(0, Math.PI * 2);
    const tilt = rng.range(0.1, 0.45);
    const geo = new THREE.ConeGeometry(0.025, h, 3);
    geo.translate(0, h / 2, 0);
    parts.push({ geometry: placed(geo, new THREE.Vector3(Math.cos(a) * 0.05, 0, Math.sin(a) * 0.05), new THREE.Euler(Math.sin(a) * tilt, 0, Math.cos(a) * tilt)), color, sway: 0.35 });
  }
  return parts;
}

function agave(rng: Rng): PlantPart[] {
  const parts: PlantPart[] = [];
  const n = rng.int(7, 10);
  const color = new THREE.Color(0.38, 0.57, 0.5);
  for (let k = 0; k < n; k++) {
    const h = rng.range(0.32, 0.5);
    const a = (k / n) * Math.PI * 2 + rng.range(-0.2, 0.2);
    const geo = new THREE.ConeGeometry(0.055, h, 3);
    geo.scale(1, 1, 0.35);
    geo.translate(0, h / 2, 0);
    const tilt = rng.range(0.6, 1.0);
    const q = new THREE.Quaternion().setFromAxisAngle(UP, -a).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -tilt));
    geo.applyQuaternion(q);
    parts.push({ geometry: geo, color, sway: 0.05 });
  }
  return parts;
}

/** 植物 1 本分の部品（ローカル座標、原点が根元） */
export function createPlantParts(p: PropPlacement): PlantPart[] {
  const rng = new Rng(p.seed);
  switch (p.kind) {
    case 'cactus':
      return cactus(rng);
    case 'bush':
      return bush(rng);
    case 'grass':
      return grass(rng);
    case 'agave':
      return agave(rng);
  }
}
