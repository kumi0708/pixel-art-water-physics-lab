// 海の生き物：熱帯魚の群れ、イルカ（ときどきジャンプし、着水で本物の波を立てる）、クラゲ、
// 海底のサンゴ・ヒトデ・巻き貝。行動判断は読み戻しキャッシュ（WorldPicking）の水深を使い、
// 描画時の高さは頂点シェーダーが GPU の地形・水テクスチャから決める。
import * as THREE from 'three';
import { WORLD_SIZE } from '../app/Config';
import type { TerrainData } from '../terrain/TerrainData';
import type { WorldPicking } from '../interaction/WorldPicking';
import { Rng } from '../terrain/Noise';
import type { SceneUniforms } from '../rendering/SceneUniforms';
import { AnimalGroup, HEIGHT_MODE, type CreatureInstance } from './AnimalGroup';
import {
  createCoralGeometry,
  createDolphinGeometry,
  createFishGeometry,
  createJellyfishGeometry,
  createShellGeometry,
  createStarfishGeometry,
} from './SeaLifeGeometry';

interface Swimmer extends CreatureInstance {
  speed: number;
  timer: number;
  /** 群れの中の位置（角度・半径）と、水深に対する高さの割合 */
  slotA: number;
  slotR: number;
  frac: number;
  /** イルカのジャンプ経過時間（< 0 なら泳いでいる） */
  jump: number;
}

interface School {
  x: number;
  z: number;
  heading: number;
  speed: number;
  timer: number;
  members: Swimmer[];
}

const FISH_COLORS = [
  new THREE.Color(1.0, 0.5, 0.15),
  new THREE.Color(0.25, 0.55, 1.0),
  new THREE.Color(1.0, 0.86, 0.2),
  new THREE.Color(1.0, 0.45, 0.62),
];
const STAR_COLORS = [new THREE.Color(1.0, 0.55, 0.2), new THREE.Color(0.65, 0.38, 0.9), new THREE.Color(0.95, 0.3, 0.32)];
const CORAL_COLORS = [new THREE.Color(1.0, 0.5, 0.62), new THREE.Color(1.0, 0.62, 0.35), new THREE.Color(0.7, 0.45, 0.92), new THREE.Color(0.35, 0.82, 0.75)];

const FISH_DEPTH = 0.45;
const DOLPHIN_DEPTH = 0.9;
const JELLY_DEPTH = 0.6;
const JUMP_TIME = 1.15;

export class SeaLifeSystem {
  readonly group = new THREE.Group();
  private readonly rng: Rng;
  private readonly picking: WorldPicking;
  private readonly fish: AnimalGroup<Swimmer>;
  private readonly dolphins: AnimalGroup<Swimmer>;
  private readonly jellies: AnimalGroup<Swimmer>;
  private readonly decor: AnimalGroup<Swimmer>[] = [];
  private readonly schools: School[] = [];
  /** イルカが着水したときに呼ぶ（シミュレーションへ波を加える） */
  onSplash: ((x: number, z: number, size: number) => void) | null = null;

  constructor(data: TerrainData, picking: WorldPicking, shared: SceneUniforms, seed: number) {
    this.picking = picking;
    this.rng = new Rng(seed * 17 + 11);
    const geo = (g: THREE.BufferGeometry): THREE.InstancedBufferGeometry => g as THREE.InstancedBufferGeometry;
    this.fish = new AnimalGroup<Swimmer>(geo(createFishGeometry()), 48, shared, 'fish');
    this.dolphins = new AnimalGroup<Swimmer>(geo(createDolphinGeometry()), 3, shared, 'dolphins');
    this.jellies = new AnimalGroup<Swimmer>(geo(createJellyfishGeometry()), 8, shared, 'jellyfish');
    const coral = new AnimalGroup<Swimmer>(geo(createCoralGeometry()), 24, shared, 'coral');
    const star = new AnimalGroup<Swimmer>(geo(createStarfishGeometry()), 16, shared, 'starfish');
    const shell = new AnimalGroup<Swimmer>(geo(createShellGeometry()), 10, shared, 'shells');
    this.decor.push(coral, star, shell);
    for (const g of [this.fish, this.dolphins, this.jellies, ...this.decor]) this.group.add(g.mesh);
    if (data.seaEdges.some((e) => e > 0)) this.spawn(coral, star, shell);
    for (const g of this.decor) g.upload();
  }

  get count(): number {
    return this.fish.items.length + this.dolphins.items.length + this.jellies.items.length + this.decor.reduce((s, g) => s + g.items.length, 0);
  }

  private make(x: number, z: number, scale: number, mode: number, tint = new THREE.Color(1, 1, 1)): Swimmer {
    return {
      x,
      z,
      heading: this.rng.range(0, Math.PI * 2),
      phase: this.rng.range(0, 10),
      scale,
      alt: 0,
      moving: 1,
      mode,
      tilt: 0,
      tint,
      speed: 0,
      timer: this.rng.range(1, 4),
      slotA: 0,
      slotR: 0,
      frac: 0.5,
      jump: -1,
    };
  }

  /** 条件を満たす場所を探す */
  private find(accept: (x: number, z: number, d: number, b: number) => boolean): { x: number; z: number } | null {
    for (let t = 0; t < 600; t++) {
      const x = this.rng.range(1, WORLD_SIZE - 1);
      const z = this.rng.range(1, WORLD_SIZE - 1);
      if (accept(x, z, this.picking.depthAt(x, z), this.picking.terrainAt(x, z))) return { x, z };
    }
    return null;
  }

  private pick<T>(list: T[]): T {
    return list[Math.floor(this.rng.float() * list.length) % list.length];
  }

  private spawn(coral: AnimalGroup<Swimmer>, star: AnimalGroup<Swimmer>, shell: AnimalGroup<Swimmer>): void {
    // 魚の群れ：浅すぎず深すぎない、透けて見える深さ
    for (let k = 0; k < 4; k++) {
      const p = this.find((_x, _z, d) => d > 0.6 && d < 1.6);
      if (!p) break;
      const school: School = { x: p.x, z: p.z, heading: this.rng.range(0, Math.PI * 2), speed: 0.7, timer: 2, members: [] };
      const color = FISH_COLORS[k % FISH_COLORS.length];
      const n = this.rng.int(7, 10);
      for (let m = 0; m < n; m++) {
        const f = this.make(p.x, p.z, this.rng.range(2.1, 2.6), HEIGHT_MODE.underwater, color.clone());
        f.slotA = this.rng.range(0, Math.PI * 2);
        f.slotR = this.rng.range(0.25, 1.1);
        // 水面近くを泳がせて、水を通しても色が見えるようにする
        f.frac = this.rng.range(0.62, 0.85);
        if (this.fish.add(f)) school.members.push(f);
      }
      this.schools.push(school);
    }
    // イルカ：深いところ
    for (let k = 0; k < 2; k++) {
      const p = this.find((_x, _z, d) => d > 1.3);
      if (!p) break;
      const dph = this.make(p.x, p.z, 1.4, HEIGHT_MODE.surface);
      dph.speed = 2.2;
      dph.timer = this.rng.range(3, 8);
      dph.alt = -0.22;
      this.dolphins.add(dph);
    }
    // クラゲ
    for (let k = 0; k < 6; k++) {
      const p = this.find((_x, _z, d) => d > 0.9);
      if (!p) break;
      const j = this.make(p.x, p.z, this.rng.range(1.4, 1.9), HEIGHT_MODE.underwater);
      j.frac = this.rng.range(0.45, 0.7);
      j.alt = j.frac;
      j.speed = 0.12;
      this.jellies.add(j);
    }
    // 海底の飾り：サンゴは中くらいの深さ、ヒトデは浅瀬〜波打ち際、巻き貝は乾いた浜
    for (let k = 0; k < 24; k++) {
      const p = this.find((_x, _z, d, b) => d > 0.45 && d < 1.9 && b < -0.35);
      if (!p) break;
      const c = this.make(p.x, p.z, this.rng.range(2.4, 3.6), HEIGHT_MODE.ground, this.pick(CORAL_COLORS).clone());
      c.moving = 0;
      coral.add(c);
    }
    for (let k = 0; k < 14; k++) {
      const p = this.find((_x, _z, d, b) => d > 0.05 && d < 0.8 && b < 0.1);
      if (!p) break;
      const s = this.make(p.x, p.z, this.rng.range(2.0, 2.6), HEIGHT_MODE.ground, this.pick(STAR_COLORS).clone());
      s.moving = 0;
      star.add(s);
    }
    for (let k = 0; k < 10; k++) {
      const p = this.find((_x, _z, d, b) => d === 0 && b > 0.05 && b < 0.6);
      if (!p) break;
      const s = this.make(p.x, p.z, this.rng.range(1.8, 2.3), HEIGHT_MODE.ground);
      s.moving = 0;
      shell.add(s);
    }
  }

  /** 前方の水深が足りなければ、左右に首を振って深い方向を探す */
  private steer(x: number, z: number, heading: number, look: number, minDepth: number): number {
    const ok = (h: number): boolean => {
      const ax = x + Math.cos(h) * look;
      const az = z + Math.sin(h) * look;
      return ax > 1 && az > 1 && ax < WORLD_SIZE - 1 && az < WORLD_SIZE - 1 && this.picking.depthAt(ax, az) > minDepth;
    };
    if (ok(heading)) return heading;
    for (let k = 1; k <= 8; k++) {
      const da = k * 0.4;
      if (ok(heading + da)) return heading + da;
      if (ok(heading - da)) return heading - da;
    }
    return heading + Math.PI;
  }

  update(dt: number, brush: THREE.Vector3 | null, brushActive: boolean): void {
    const step = Math.min(dt, 0.05);
    if (step > 0) {
      for (const s of this.schools) this.updateSchool(s, step, brush, brushActive);
      for (const d of this.dolphins.items) this.updateDolphin(d, step);
      for (const j of this.jellies.items) this.updateJelly(j, step);
    }
    this.fish.upload();
    this.dolphins.upload();
    this.jellies.upload();
  }

  private updateSchool(s: School, dt: number, brush: THREE.Vector3 | null, brushActive: boolean): void {
    s.timer -= dt;
    let want = s.heading;
    let speed = 0.7;
    if (brush && Math.hypot(brush.x - s.x, brush.z - s.z) < (brushActive ? 4 : 2.2)) {
      // ブラシから逃げる
      want = Math.atan2(s.z - brush.z, s.x - brush.x);
      speed = 2.4;
    } else if (s.timer <= 0) {
      want = s.heading + this.rng.range(-1.2, 1.2);
      s.timer = this.rng.range(2, 5);
    }
    want = this.steer(s.x, s.z, want, 1.6, FISH_DEPTH);
    let dh = Math.atan2(Math.sin(want - s.heading), Math.cos(want - s.heading));
    s.heading += dh * Math.min(1, dt * 2.5);
    s.speed += (speed - s.speed) * Math.min(1, dt * 2);
    const nx = s.x + Math.cos(s.heading) * s.speed * dt;
    const nz = s.z + Math.sin(s.heading) * s.speed * dt;
    if (this.picking.depthAt(nx, nz) > FISH_DEPTH * 0.6) {
      s.x = nx;
      s.z = nz;
    } else {
      s.heading += Math.PI * 0.5;
    }
    for (const f of s.members) {
      f.slotA += dt * 0.5;
      const tx = s.x + Math.cos(f.slotA) * f.slotR;
      const tz = s.z + Math.sin(f.slotA) * f.slotR * 0.6;
      const vx = (tx - f.x) * Math.min(1, dt * 3);
      const vz = (tz - f.z) * Math.min(1, dt * 3);
      f.x += vx;
      f.z += vz;
      const mv = Math.hypot(vx, vz);
      if (mv > 1e-4) {
        dh = Math.atan2(vz, vx) - f.heading;
        f.heading += Math.atan2(Math.sin(dh), Math.cos(dh)) * Math.min(1, dt * 6);
      }
      f.alt = f.frac;
      f.phase += dt * (8 + s.speed * 8);
    }
  }

  private updateDolphin(d: Swimmer, dt: number): void {
    d.phase += dt * 6;
    if (d.jump >= 0) {
      // ジャンプ中：弧を描き、機首を上げてから下げる
      d.jump += dt;
      const t = Math.min(d.jump / JUMP_TIME, 1);
      d.alt = -0.22 + 1.35 * Math.sin(Math.PI * t);
      d.tilt = 0.95 * Math.cos(Math.PI * t);
      if (t >= 1) {
        d.jump = -1;
        d.tilt = 0;
        d.alt = -0.22;
        d.timer = this.rng.range(5, 11);
        // 着水：シミュレーションの水面に盛り上がりを加える（本物の波紋と泡になる）
        this.onSplash?.(d.x + Math.cos(d.heading) * 0.6, d.z + Math.sin(d.heading) * 0.6, 0.9);
      }
    } else {
      d.timer -= dt;
      d.alt = -0.22 + Math.sin(d.phase * 0.25) * 0.04;
      d.tilt = Math.cos(d.phase * 0.25) * 0.08;
      if (d.timer <= 0 && this.picking.depthAt(d.x, d.z) > DOLPHIN_DEPTH) {
        d.jump = 0;
        this.onSplash?.(d.x, d.z, 0.6);
      } else if (this.rng.float() < dt * 0.3) {
        d.heading += this.rng.range(-0.8, 0.8);
      }
    }
    d.heading = this.steer(d.x, d.z, d.heading, 2.5, DOLPHIN_DEPTH);
    const speed = d.jump >= 0 ? 3.2 : d.speed;
    d.x += Math.cos(d.heading) * speed * dt;
    d.z += Math.sin(d.heading) * speed * dt;
    d.x = Math.min(Math.max(d.x, 1), WORLD_SIZE - 1);
    d.z = Math.min(Math.max(d.z, 1), WORLD_SIZE - 1);
  }

  private updateJelly(j: Swimmer, dt: number): void {
    j.phase += dt * 3.2;
    j.timer -= dt;
    if (j.timer <= 0) {
      j.heading += this.rng.range(-1, 1);
      j.timer = this.rng.range(3, 7);
    }
    j.heading = this.steer(j.x, j.z, j.heading, 1.2, JELLY_DEPTH);
    // 傘が縮むときに進む
    const push = Math.max(0, Math.sin(j.phase)) * 0.25 + 0.04;
    j.x += Math.cos(j.heading) * push * dt;
    j.z += Math.sin(j.heading) * push * dt;
    j.alt = j.frac + Math.sin(j.phase * 0.3) * 0.06;
  }

  dispose(): void {
    for (const g of [this.fish, this.dolphins, this.jellies, ...this.decor]) g.dispose();
  }
}
