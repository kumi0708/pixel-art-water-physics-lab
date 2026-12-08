// 時間帯ごとのライティングと空の色。
// 光の向き・水面に映る空の色は各マテリアルの共有 uniform へ、色調（カラーグレーディング）と空の背景は
// 最終の拡大パス（pixel.frag）へ渡す。物理には影響しない。
import * as THREE from 'three';
import type { TimeOfDay } from '../app/Settings';

export interface TimeOfDayLook {
  /** 太陽の向き（地面 → 太陽） */
  lightDir: THREE.Vector3;
  /** 水面のフレネル反射・水平線の色 */
  skyReflect: THREE.Color;
  /** 太陽光の色（コースティクス・きらめき） */
  sun: THREE.Color;
  /** 色調：明るい所に掛ける色 / 暗い所に掛ける色 */
  gradeLit: THREE.Color;
  gradeShade: THREE.Color;
  /** 空：天頂 / 地平線 / 雲 / 太陽の円 */
  skyTop: THREE.Color;
  skyHorizon: THREE.Color;
  cloud: THREE.Color;
  sunDisc: THREE.Color;
  /** 画面上の太陽の位置（0..1、x は左右、y は下から） */
  sunScreen: THREE.Vector2;
  /** 星を描くか（0..1） */
  stars: number;
}

const c = (r: number, g: number, b: number): THREE.Color => new THREE.Color(r, g, b);
const dir = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z).normalize();

const LOOKS: Record<TimeOfDay, TimeOfDayLook> = {
  morning: {
    lightDir: dir(0.7, 0.45, 0.35),
    skyReflect: c(0.86, 0.9, 0.95),
    sun: c(1.0, 0.93, 0.8),
    gradeLit: c(1.04, 1.0, 0.95),
    gradeShade: c(0.82, 0.86, 1.0),
    skyTop: c(0.42, 0.62, 0.86),
    skyHorizon: c(0.98, 0.86, 0.78),
    cloud: c(1.0, 0.95, 0.92),
    sunDisc: c(1.0, 0.96, 0.84),
    sunScreen: new THREE.Vector2(0.78, 0.72),
    stars: 0,
  },
  noon: {
    lightDir: dir(-0.35, 0.88, -0.3),
    skyReflect: c(0.84, 0.95, 0.98),
    sun: c(1.0, 1.0, 0.94),
    gradeLit: c(1.02, 1.02, 1.0),
    gradeShade: c(0.9, 0.95, 1.02),
    skyTop: c(0.26, 0.56, 0.9),
    skyHorizon: c(0.72, 0.88, 0.98),
    cloud: c(1.0, 1.0, 1.0),
    sunDisc: c(1.0, 1.0, 0.92),
    sunScreen: new THREE.Vector2(0.22, 0.9),
    stars: 0,
  },
  sunset: {
    lightDir: dir(0.82, 0.32, -0.25),
    skyReflect: c(1.0, 0.78, 0.62),
    sun: c(1.0, 0.78, 0.5),
    gradeLit: c(1.1, 0.96, 0.84),
    gradeShade: c(0.9, 0.86, 1.0),
    skyTop: c(0.3, 0.26, 0.55),
    skyHorizon: c(1.0, 0.62, 0.42),
    cloud: c(1.0, 0.7, 0.62),
    sunDisc: c(1.0, 0.88, 0.6),
    sunScreen: new THREE.Vector2(0.8, 0.6),
    stars: 0.15,
  },
  night: {
    lightDir: dir(-0.4, 0.6, 0.5),
    skyReflect: c(0.4, 0.5, 0.75),
    sun: c(0.75, 0.85, 1.0),
    gradeLit: c(0.62, 0.72, 0.95),
    gradeShade: c(0.26, 0.3, 0.52),
    skyTop: c(0.03, 0.04, 0.12),
    skyHorizon: c(0.12, 0.16, 0.32),
    cloud: c(0.22, 0.26, 0.42),
    sunDisc: c(0.95, 0.96, 0.88),
    sunScreen: new THREE.Vector2(0.24, 0.82),
    stars: 1,
  },
};

export function timeOfDayLook(t: TimeOfDay): TimeOfDayLook {
  return LOOKS[t] ?? LOOKS.sunset;
}
