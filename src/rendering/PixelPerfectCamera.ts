// 正射影カメラの位置を、カメラ空間の水平・垂直方向で低解像度の 1 画素単位にスナップする（移動時のちらつき防止）
import * as THREE from 'three';

const right = new THREE.Vector3();
const up = new THREE.Vector3();

export function snapCameraToPixelGrid(camera: THREE.Camera, worldPerPixel: number): void {
  if (worldPerPixel <= 0) return;
  camera.updateMatrixWorld();
  right.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
  up.setFromMatrixColumn(camera.matrixWorld, 1).normalize();
  const p = camera.position;
  const pr = p.dot(right);
  const pu = p.dot(up);
  const sr = Math.round(pr / worldPerPixel) * worldPerPixel;
  const su = Math.round(pu / worldPerPixel) * worldPerPixel;
  p.addScaledVector(right, sr - pr).addScaledVector(up, su - pu);
  camera.updateMatrixWorld();
}

/** 正射影の視野高さを、1 画素が整数比になるよう量子化する（ズーム時の画素の揺れを抑える） */
export function quantizeOrthoHeight(height: number, lowResHeight: number): number {
  const wpp = height / lowResHeight;
  // 1 画素あたりのワールド長を 1/256 m 単位に丸める
  const q = Math.max(1, Math.round(wpp * 256)) / 256;
  return q * lowResHeight;
}
