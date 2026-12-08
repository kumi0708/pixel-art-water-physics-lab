// 浜辺の動物たち：カニ（横歩き・波とブラシから逃げる）、ウミガメ（歩く・水に入ると泳ぐ）、カモメ（上空を旋回）
// 行動は CPU の軽い AI。地形と水の判断には低頻度で読み戻したキャッシュ（WorldPicking）を使い、
// 描画時の接地高さは頂点シェーダーが GPU テクスチャから直接取る。
import * as THREE from 'three';
import { WORLD_SIZE } from '../app/Config';
import type { TerrainData } from '../terrain/TerrainData';
import type { WorldPicking } from '../interaction/WorldPicking';
import { Rng } from '../terrain/Noise';
import { createSceneMaterial, type SceneUniforms } from '../rendering/SceneUniforms';
import { createCrabGeometry, createGullGeometry, createTurtleGeometry } from './AnimalGeometry';
import animalVert from '../shaders/objects/animal.vert?raw';
import animalFrag from '../shaders/objects/animal.frag?raw';

type Kind = 'crab' | 'turtle' | 'gull';

interface Animal {
  kind: Kind;
  x: number;
  z: number;
  heading: number;
  speed: number;
  phase: number;
  scale: number;
  /** 行動の残り時間 */
  timer: number;
  moving: number;
  /** カモメ：旋回の中心と半径 */
  cx: number;
  cz: number;
  radius: number;
  altitude: number;
  scared: number;
}

const PARAMS: Record<Kind, { walk: number; run: number; count: number }> = {
  crab: { walk: 0.6, run: 2.0, count: 12 },
  turtle: { walk: 0.3, run: 0.6, count: 4 },
  gull: { walk: 2.2, run: 2.2, count: 5 },
};

class AnimalGroup {
  readonly mesh: THREE.Mesh;
  readonly animals: Animal[] = [];
  private readonly pose: THREE.InstancedBufferAttribute;
  private readonly info: THREE.InstancedBufferAttribute;
  private readonly material: THREE.ShaderMaterial;

  constructor(geometry: THREE.InstancedBufferGeometry, capacity: number, shared: SceneUniforms, name: string) {
    // 毎フレーム書き換えるバッファは最初に 1 回だけ確保する
    this.pose = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.info = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('aPose', this.pose);
    geometry.setAttribute('aInfo', this.info);
    geometry.instanceCount = 0;
    this.material = createSceneMaterial(name, animalVert, animalFrag, shared, {}, { side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.name = name;
  }

  upload(): void {
    const p = this.pose.array as Float32Array;
    const f = this.info.array as Float32Array;
    this.animals.forEach((a, i) => {
      p[i * 4] = a.x;
      p[i * 4 + 1] = a.z;
      p[i * 4 + 2] = a.heading;
      p[i * 4 + 3] = a.phase;
      f[i * 4] = a.scale;
      f[i * 4 + 1] = a.kind === 'gull' ? a.altitude : 0;
      f[i * 4 + 2] = a.moving;
      f[i * 4 + 3] = a.kind === 'turtle' ? 1 : 0;
    });
    this.pose.needsUpdate = true;
    this.info.needsUpdate = true;
    (this.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = this.animals.length;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}

export class AnimalSystem {
  readonly group = new THREE.Group();
  private readonly groups: Record<Kind, AnimalGroup>;
  private readonly rng: Rng;
  private readonly picking: WorldPicking;
  /** 一時停止中は止まる動物用の時計 */
  private time = 0;

  constructor(data: TerrainData, picking: WorldPicking, shared: SceneUniforms, seed: number) {
    this.picking = picking;
    this.rng = new Rng(seed * 31 + 5);
    this.groups = {
      crab: new AnimalGroup(createCrabGeometry() as THREE.InstancedBufferGeometry, PARAMS.crab.count, shared, 'crabs'),
      turtle: new AnimalGroup(createTurtleGeometry() as THREE.InstancedBufferGeometry, PARAMS.turtle.count, shared, 'turtles'),
      gull: new AnimalGroup(createGullGeometry() as THREE.InstancedBufferGeometry, PARAMS.gull.count, shared, 'gulls'),
    };
    for (const g of Object.values(this.groups)) this.group.add(g.mesh);
    this.spawn(data);
  }

  get count(): number {
    return Object.values(this.groups).reduce((s, g) => s + g.animals.length, 0);
  }

  /** 波打ち際（乾いた低い砂地で、近くに水がある場所）を探す */
  private findShore(data: TerrainData, minH: number, maxH: number): { x: number; z: number } | null {
    for (let t = 0; t < 400; t++) {
      const x = this.rng.range(1, WORLD_SIZE - 1);
      const z = this.rng.range(1, WORLD_SIZE - 1);
      const h = this.picking.terrainAt(x, z);
      if (h < minH || h > maxH || this.picking.depthAt(x, z) > 0) continue;
      if (data.rocks.some((r) => Math.hypot(r.x - x, r.z - z) < Math.max(r.sx, r.sz) + 0.3)) continue;
      // 4 m 以内に水がある
      let wet = false;
      for (let k = 0; k < 8 && !wet; k++) {
        const a = (k / 8) * Math.PI * 2;
        if (this.picking.depthAt(x + Math.cos(a) * 4, z + Math.sin(a) * 4) > 0.02) wet = true;
      }
      if (wet) return { x, z };
    }
    return null;
  }

  private make(kind: Kind, x: number, z: number): Animal {
    return {
      kind,
      x,
      z,
      heading: this.rng.range(0, Math.PI * 2),
      speed: 0,
      phase: this.rng.range(0, 10),
      // ジオラマ表現として実寸より大きくデフォルメする
      scale: kind === 'crab' ? this.rng.range(1.8, 2.4) : kind === 'turtle' ? this.rng.range(1.9, 2.3) : 2.6,
      timer: this.rng.range(0.5, 3),
      moving: 0,
      cx: x,
      cz: z,
      radius: this.rng.range(3, 7),
      altitude: this.rng.range(3.5, 6),
      scared: 0,
    };
  }

  private spawn(data: TerrainData): void {
    // 海のないプリセット（川・ダム湖など）では、水辺のカニを少しだけ置く
    const hasSea = data.seaEdges.some((e) => e > 0);
    const crabCount = hasSea ? PARAMS.crab.count : Math.floor(PARAMS.crab.count / 2);
    for (let k = 0; k < crabCount; k++) {
      const p = this.findShore(data, 0.02, 0.7);
      if (p) this.groups.crab.animals.push(this.make('crab', p.x, p.z));
    }
    if (!hasSea) return;
    for (let k = 0; k < PARAMS.turtle.count; k++) {
      const p = this.findShore(data, 0.02, 0.5);
      if (p) this.groups.turtle.animals.push(this.make('turtle', p.x, p.z));
    }
    // カモメは陸地の上を旋回する
    const land = this.findShore(data, 0.0, 3) ?? { x: data.focus.x, z: data.focus.z };
    for (let k = 0; k < PARAMS.gull.count; k++) {
      const g = this.make('gull', land.x + this.rng.range(-6, 6), land.z + this.rng.range(-6, 6));
      g.cx = Math.min(Math.max(g.x, 6), WORLD_SIZE - 6);
      g.cz = Math.min(Math.max(g.z, 6), WORLD_SIZE - 6);
      g.phase = this.rng.range(0, Math.PI * 2);
      this.groups.gull.animals.push(g);
    }
  }

  /** 地形が高くなる方向（陸側）への単位ベクトル */
  private uphill(x: number, z: number): [number, number] {
    const e = 0.5;
    const gx = this.picking.terrainAt(x + e, z) - this.picking.terrainAt(x - e, z);
    const gz = this.picking.terrainAt(x, z + e) - this.picking.terrainAt(x, z - e);
    const len = Math.hypot(gx, gz) || 1;
    return [gx / len, gz / len];
  }

  /**
   * フレームごとの更新（dt = 0 なら一時停止）
   * @param brush ブラシ位置（null なら無し）。カニはブラシから逃げる
   */
  update(dt: number, brush: THREE.Vector3 | null, brushActive: boolean): void {
    const step = Math.min(dt, 0.05);
    this.time += step;
    const time = this.time;
    for (const a of this.groups.crab.animals) this.updateWalker(a, step, brush, brushActive);
    for (const a of this.groups.turtle.animals) this.updateWalker(a, step, brush, brushActive);
    for (const a of this.groups.gull.animals) this.updateGull(a, step, time);
    for (const g of Object.values(this.groups)) g.upload();
  }

  private updateWalker(a: Animal, dt: number, brush: THREE.Vector3 | null, brushActive: boolean): void {
    const P = PARAMS[a.kind];
    const depth = this.picking.depthAt(a.x, a.z);
    a.timer -= dt;
    let targetSpeed = a.speed;
    let wantHeading = a.heading;

    // カニ：水が来たら陸側へ逃げる。ブラシが近いと反対方向へ逃げる
    if (a.kind === 'crab' && depth > 0.03) {
      const [ux, uz] = this.uphill(a.x, a.z);
      wantHeading = Math.atan2(uz, ux);
      targetSpeed = P.run;
      a.scared = 0.6;
    } else if (brush && Math.hypot(brush.x - a.x, brush.z - a.z) < (brushActive ? 3.2 : 1.6)) {
      wantHeading = Math.atan2(a.z - brush.z, a.x - brush.x);
      targetSpeed = P.run;
      a.scared = 0.8;
    } else if (a.scared > 0) {
      a.scared -= dt;
    } else if (a.timer <= 0) {
      // 歩く・止まるを繰り返す
      if (this.rng.float() < 0.45) {
        targetSpeed = 0;
      } else {
        targetSpeed = P.walk * this.rng.range(0.6, 1.2);
        wantHeading = a.heading + this.rng.range(-1.6, 1.6);
        // 陸に上がりすぎたカニは海側へ、ウミガメは時々海へ向かう
        const h = this.picking.terrainAt(a.x, a.z);
        if ((a.kind === 'crab' && h > 0.6) || (a.kind === 'turtle' && this.rng.float() < 0.3)) {
          const [ux, uz] = this.uphill(a.x, a.z);
          wantHeading = Math.atan2(-uz, -ux) + this.rng.range(-0.6, 0.6);
        }
      }
      a.speed = targetSpeed;
      a.timer = this.rng.range(1, 4);
    }
    if (a.scared > 0) a.speed = targetSpeed;
    // ウミガメは水中ではゆっくり泳ぐ
    const swim = a.kind === 'turtle' && depth > 0.1;
    const speed = swim ? Math.max(a.speed, 0.3) : a.speed;
    // 向きをなめらかに変える（カニは向きを変えず横に歩く感じを残す）
    let dh = wantHeading - a.heading;
    dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    a.heading += dh * Math.min(1, dt * (a.kind === 'crab' ? 6 : 1.5));
    const nx = a.x + Math.cos(a.heading) * speed * dt;
    const nz = a.z + Math.sin(a.heading) * speed * dt;
    // 急斜面・領域外・深すぎる水（カニ）には進まない
    const h0 = this.picking.terrainAt(a.x, a.z);
    const h1 = this.picking.terrainAt(nx, nz);
    const blocked = nx < 0.6 || nz < 0.6 || nx > WORLD_SIZE - 0.6 || nz > WORLD_SIZE - 0.6 || Math.abs(h1 - h0) > 0.12 + speed * dt;
    if (blocked) {
      a.heading += Math.PI * 0.6;
      a.timer = 0.3;
    } else {
      a.x = nx;
      a.z = nz;
    }
    a.moving = speed > 0.02 ? 1 : Math.max(0, a.moving - dt * 4);
    a.phase += dt * (a.kind === 'crab' ? 14 : 5) * Math.max(speed / P.walk, a.moving * 0.3);
  }

  private updateGull(a: Animal, dt: number, time: number): void {
    // 円軌道をゆっくり描き、ときどき高度を変える
    const w = 2.2 / a.radius;
    a.phase += dt * 9;
    const t = time * w + a.cx;
    a.x = a.cx + Math.cos(t) * a.radius;
    a.z = a.cz + Math.sin(t) * a.radius;
    a.heading = t + Math.PI / 2;
    a.altitude = 4.5 + Math.sin(time * 0.3 + a.cz) * 1.2;
    a.moving = 1;
  }

  dispose(): void {
    for (const g of Object.values(this.groups)) g.dispose();
  }
}
