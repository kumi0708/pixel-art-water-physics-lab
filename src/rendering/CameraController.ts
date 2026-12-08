// カメラモード（Isometric / Top Down / Perspective / Free Orbit）と操作
import * as THREE from 'three';
import type { CameraMode } from '../app/Settings';
import { WORLD_SIZE } from '../app/Config';
import { quantizeOrthoHeight, snapCameraToPixelGrid } from './PixelPerfectCamera';

const DEG = Math.PI / 180;
/** 等角投影モードの俯角。低めにして水平線側（空）も見えるようにする */
export const ISO_PITCH = 24 * DEG;

export class CameraController {
  readonly ortho: THREE.OrthographicCamera;
  readonly persp: THREE.PerspectiveCamera;
  mode: CameraMode = 'isometric';
  readonly target = new THREE.Vector3(WORLD_SIZE / 2, 0.3, WORLD_SIZE / 2);
  yaw = 45 * DEG;
  pitch = 30 * DEG;
  /** 正射影の縦方向の視野 [m] */
  orthoHeight = 30;
  /** 透視投影のカメラ距離 [m] */
  distance = 42;
  /** 現在の 1 低解像度画素のワールド長（正射影時） */
  worldPerPixel = 0.05;
  private readonly orbitPitch = { min: 5 * DEG, max: 89 * DEG };

  constructor() {
    this.ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 400);
    this.persp = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 400);
  }

  get camera(): THREE.OrthographicCamera | THREE.PerspectiveCamera {
    return this.isOrtho ? this.ortho : this.persp;
  }

  get isOrtho(): boolean {
    return this.mode === 'isometric' || this.mode === 'topDown';
  }

  setMode(mode: CameraMode): void {
    this.mode = mode;
    if (mode === 'isometric') this.pitch = ISO_PITCH;
    if (mode === 'topDown') this.pitch = 90 * DEG;
    if (mode === 'perspective') this.pitch = Math.min(Math.max(this.pitch, 20 * DEG), 60 * DEG);
    if (mode === 'freeOrbit') this.pitch = Math.min(this.pitch, this.orbitPitch.max);
  }

  focus(x: number, z: number): void {
    this.target.set(x, 0.3, z);
  }

  /** 画面上のドラッグ量（CSS px）で回転 */
  rotate(dx: number, dy: number): void {
    this.yaw -= dx * 0.006;
    if (this.mode === 'freeOrbit') {
      this.pitch = Math.min(Math.max(this.pitch + dy * 0.005, this.orbitPitch.min), this.orbitPitch.max);
    } else if (this.mode === 'perspective') {
      this.pitch = Math.min(Math.max(this.pitch + dy * 0.004, 15 * DEG), 70 * DEG);
    }
  }

  /** 画面上のドラッグ量（CSS px）で平行移動。viewHeightPx はビューポートの高さ（CSS px） */
  pan(dx: number, dy: number, viewHeightPx: number): void {
    const worldPerPx = this.isOrtho ? this.orthoHeight / viewHeightPx : (2 * this.distance * Math.tan((this.persp.fov * DEG) / 2)) / viewHeightPx;
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const vScale = this.mode === 'topDown' ? 1 : 1 / Math.max(Math.sin(this.pitch), 0.3);
    this.target.addScaledVector(right, -dx * worldPerPx);
    this.target.addScaledVector(forward, dy * worldPerPx * vScale);
    this.target.x = Math.min(Math.max(this.target.x, -2), WORLD_SIZE + 2);
    this.target.z = Math.min(Math.max(this.target.z, -2), WORLD_SIZE + 2);
  }

  zoom(factor: number): void {
    this.orthoHeight = Math.min(Math.max(this.orthoHeight * factor, 3), 70);
    this.distance = Math.min(Math.max(this.distance * factor, 4), 110);
  }

  /** カメラ行列を更新する。lowW/lowH は低解像度の描画サイズ */
  update(lowW: number, lowH: number, pixelSnap: boolean): void {
    const aspect = lowW / lowH;
    const dir = new THREE.Vector3(Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), Math.cos(this.yaw) * Math.cos(this.pitch));
    if (this.isOrtho) {
      const c = this.ortho;
      const h = quantizeOrthoHeight(this.orthoHeight, lowH);
      c.top = h / 2;
      c.bottom = -h / 2;
      c.left = (-h * aspect) / 2;
      c.right = (h * aspect) / 2;
      c.updateProjectionMatrix();
      this.worldPerPixel = h / lowH;
      if (this.mode === 'topDown') {
        c.up.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
        dir.set(0, 1, 0);
      } else {
        c.up.set(0, 1, 0);
      }
      c.position.copy(this.target).addScaledVector(dir, 120);
      c.lookAt(this.target);
      if (pixelSnap) snapCameraToPixelGrid(c, this.worldPerPixel);
      c.updateMatrixWorld();
    } else {
      const c = this.persp;
      c.aspect = aspect;
      c.updateProjectionMatrix();
      c.up.set(0, 1, 0);
      c.position.copy(this.target).addScaledVector(dir, this.distance);
      c.lookAt(this.target);
      c.updateMatrixWorld();
      // 透視投影ではおよその画素サイズ（注視点での値）
      this.worldPerPixel = (2 * this.distance * Math.tan((c.fov * DEG) / 2)) / lowH;
    }
  }

  /** 水面の鏡面反射を省略すべき視点か（真上からは映り込む立体がほぼ見えない） */
  get reflectionUseful(): boolean {
    return this.mode !== 'topDown';
  }
}
