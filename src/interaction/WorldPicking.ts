// ブラシ位置の取得：低頻度で非同期に読み戻した「地形＋水面」の高さキャッシュに対してレイマーチする。
// GPU で地形が変形していても、読み戻し間隔（既定 1 秒）以内の誤差で一致する。毎フレームの読み戻しはしない。
import * as THREE from 'three';
import { WORLD_SIZE } from '../app/Config';

export class WorldPicking {
  readonly grid: number;
  readonly cell: number;
  /** 水面（地形 + 水深）の高さキャッシュ */
  private surface: Float32Array;
  /** 地形高と水深のキャッシュ（動物の行動判定にも使う） */
  private terrain: Float32Array;
  private depth: Float32Array;
  /** キャッシュを最後に更新したシミュレーション時刻 */
  updatedAt = 0;
  private readonly raycaster = new THREE.Raycaster();
  private readonly ndc = new THREE.Vector2();

  constructor(grid: number, cell: number, initialSurface: Float32Array) {
    this.grid = grid;
    this.cell = cell;
    this.surface = new Float32Array(initialSurface);
    this.terrain = new Float32Array(initialSurface);
    this.depth = new Float32Array(initialSurface.length);
  }

  /** 初期の地形と水深を設定する */
  setInitial(terrain: Float32Array, depth: Float32Array): void {
    this.terrain.set(terrain);
    this.depth.set(depth);
  }

  private cellValue(arr: Float32Array, x: number, z: number): number {
    const i = Math.min(this.grid - 1, Math.max(0, Math.floor(x / this.cell)));
    const j = Math.min(this.grid - 1, Math.max(0, Math.floor(z / this.cell)));
    return arr[j * this.grid + i];
  }

  terrainAt(x: number, z: number): number {
    return this.cellValue(this.terrain, x, z);
  }

  depthAt(x: number, z: number): number {
    return this.cellValue(this.depth, x, z);
  }

  /** 読み戻し結果（RGBA の terrain / water）でキャッシュを更新する */
  updateFromState(terrain: Float32Array, water: Float32Array, time: number): void {
    const n = this.grid * this.grid;
    for (let k = 0; k < n; k++) {
      this.terrain[k] = terrain[k * 4];
      this.depth[k] = water[k * 4];
      this.surface[k] = terrain[k * 4] + water[k * 4];
    }
    this.updatedAt = time;
  }

  heightAt(x: number, z: number): number {
    const g = this.grid;
    const fx = Math.min(Math.max(x / this.cell - 0.5, 0), g - 1.0001);
    const fz = Math.min(Math.max(z / this.cell - 0.5, 0), g - 1.0001);
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    const tx = fx - i;
    const tz = fz - j;
    const s = this.surface;
    const a = s[j * g + i];
    const b = s[j * g + i + 1];
    const c = s[(j + 1) * g + i];
    const d = s[(j + 1) * g + i + 1];
    return (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz;
  }

  /** NDC 座標のレイと高さ場の交点（ワールド座標）。外れたら null */
  pick(ndcX: number, ndcY: number, camera: THREE.Camera): THREE.Vector3 | null {
    this.ndc.set(ndcX, ndcY);
    this.raycaster.setFromCamera(this.ndc, camera);
    const ray = this.raycaster.ray;
    // ワールドの箱との交差範囲を求める
    const box = new THREE.Box3(new THREE.Vector3(0, -6, 0), new THREE.Vector3(WORLD_SIZE, 12, WORLD_SIZE));
    const enter = new THREE.Vector3();
    if (!ray.intersectBox(box, enter)) return null;
    let t0 = ray.origin.distanceTo(enter);
    if (box.containsPoint(ray.origin)) t0 = 0;
    const stepLen = this.cell * 0.5;
    const p = new THREE.Vector3();
    let prevT = t0;
    for (let t = t0; t < t0 + 400; t += stepLen) {
      ray.at(t, p);
      if (p.x < -0.01 || p.z < -0.01 || p.x > WORLD_SIZE + 0.01 || p.z > WORLD_SIZE + 0.01 || p.y < -6.5) {
        if (t > t0 + stepLen) break;
        prevT = t;
        continue;
      }
      if (p.y <= this.heightAt(p.x, p.z)) {
        // 二分法で精密化
        let lo = prevT;
        let hi = t;
        for (let k = 0; k < 10; k++) {
          const mid = (lo + hi) / 2;
          ray.at(mid, p);
          if (p.y <= this.heightAt(p.x, p.z)) hi = mid;
          else lo = mid;
        }
        ray.at(hi, p);
        return p;
      }
      prevT = t;
    }
    return null;
  }
}
