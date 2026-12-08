// CPU 参照実装：src/shaders/simulation/*.frag と同じ式・同じ順序で 1 ステップを計算する。
// GPU 実装の数値比較と、Node 上の物理テスト（Vitest）に使う。GLSL を変えたらここも合わせること。
import type { SimParams } from '../../app/Settings';
import type { TerrainData } from '../../terrain/TerrainData';
import { BED_MAX_PER_STEP_240, MAX_FLOW_SPEED, SEA_LEVEL, SPONGE_WIDTH, WORLD_SIZE } from '../../app/Config';
import { deriveWaveUniforms, type WaveUniforms } from '../WaveModel';

const clamp = (x: number, a: number, b: number): number => Math.min(Math.max(x, a), b);
const smoothstep = (e0: number, e1: number, x: number): number => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};
const step = (edge: number, x: number): number => (x < edge ? 0 : 1);
const mix = (a: number, b: number, t: number): number => a * (1 - t) + b * t;

// 近傍オフセット：N, E, S, W
const DI = [0, 1, 0, -1];
const DJ = [-1, 0, 1, 0];

export interface CpuBalance {
  /** 水の総体積 [m^3] */
  water: number;
  /** 河床（地表）の総体積 Σb·A [m^3] */
  bed: number;
  /** 浮遊土砂（河床換算）の総体積 [m^3] */
  suspended: number;
  /** 外部ソースの累積（海境界・河川・その他）[m^3] */
  sea: number;
  river: number;
  other: number;
  riverSediment: number;
  minDepth: number;
  maxDepth: number;
  finite: boolean;
}

export class CpuReferenceSim {
  readonly grid: number;
  readonly cell: number;
  dt: number;
  time = 0;
  params: SimParams;
  data: TerrainData;
  terrain: Float32Array;
  water: Float32Array;
  flux: Float32Array;
  velocity: Float32Array;
  exchange: Float32Array;
  accum: Float32Array;
  private tmp: Float32Array;
  private wave!: WaveUniforms;
  brushWater = { x: 0, z: 0, radius: 0, rate: 0, hardness: 0.5 };
  impulse = { x: 0, z: 0, radius: 0, height: 0 };

  constructor(data: TerrainData, params: SimParams, dt: number) {
    this.grid = data.grid;
    this.cell = WORLD_SIZE / data.grid;
    this.dt = dt;
    this.params = { ...params };
    this.data = data;
    const n = this.grid * this.grid * 4;
    this.terrain = new Float32Array(n);
    this.water = new Float32Array(n);
    this.flux = new Float32Array(n);
    this.velocity = new Float32Array(n);
    this.exchange = new Float32Array(n);
    this.accum = new Float32Array(n);
    this.tmp = new Float32Array(n);
    for (let k = 0; k < this.grid * this.grid; k++) {
      this.terrain[k * 4] = data.height[k];
      this.terrain[k * 4 + 1] = Math.min(data.bedrock[k], data.height[k]);
      this.terrain[k * 4 + 2] = data.erodibility[k];
      this.water[k * 4] = data.water[k];
      this.water[k * 4 + 3] = data.water[k] > 0.004 ? 1 : 0;
    }
    this.setParams(params);
  }

  setParams(p: SimParams): void {
    this.params = { ...p };
    this.wave = deriveWaveUniforms(p, this.data.waveDirection);
  }

  // ---- 共通関数（common.glsl / sources.glsl と同じ）
  private inside(i: number, j: number): boolean {
    return i >= 0 && j >= 0 && i < this.grid && j < this.grid;
  }

  private idx(i: number, j: number): number {
    return (j * this.grid + i) * 4;
  }

  private clampIdx(i: number, j: number): number {
    const g = this.grid - 1;
    return this.idx(clamp(i, 0, g), clamp(j, 0, g));
  }

  private area(): number {
    return this.cell * this.cell;
  }

  spongeAt(i: number, j: number): number {
    const px = (i + 0.5) * this.cell;
    const pz = (j + 0.5) * this.cell;
    const w = this.grid * this.cell;
    const e = this.data.seaEdges;
    let s = 0;
    s = Math.max(s, e[0] * clamp(1 - pz / SPONGE_WIDTH, 0, 1));
    s = Math.max(s, e[1] * clamp(1 - (w - px) / SPONGE_WIDTH, 0, 1));
    s = Math.max(s, e[2] * clamp(1 - (w - pz) / SPONGE_WIDTH, 0, 1));
    s = Math.max(s, e[3] * clamp(1 - px / SPONGE_WIDTH, 0, 1));
    return s;
  }

  private brushWeight(dist: number, radius: number, hardness: number): number {
    if (dist >= radius) return 0;
    return 1 - smoothstep(radius * hardness, radius, dist);
  }

  waveEta(x: number, z: number, t: number): number {
    const w = this.wave;
    const env = 0.8 + 0.3 * Math.sin(t * 0.19) + 0.1 * Math.sin(t * 0.71 + 1.0);
    const a1 = Math.sin(w.k * (x * w.dir[0] + z * w.dir[1]) - w.omega * t);
    const a2 = Math.sin(1.3 * w.k * (x * w.dir2[0] + z * w.dir2[1]) - 1.3 * w.omega * t + 1.3);
    return SEA_LEVEL + w.height * env * (0.7 * a1 + 0.3 * a2);
  }

  riverRate(x: number, z: number): number {
    let rate = 0;
    for (const r of this.data.rivers.slice(0, 4)) {
      if (r.radius > 0 && Math.hypot(x - r.x, z - r.z) < r.radius) rate += r.rate * this.params.riverFlow;
    }
    return rate;
  }

  private fluxOrZero(i: number, j: number, ch: number): number {
    return this.inside(i, j) ? this.flux[this.idx(i, j) + ch] : 0;
  }

  // ---- 1 ステップ
  step(count = 1): void {
    for (let n = 0; n < count; n++) {
      this.passFlux();
      const old = this.water.slice();
      this.passDepth(old);
      this.passVelocity(old);
      this.passFoam();
      if (this.params.erosionEnabled) {
        this.passSedimentAdvect();
        this.passErosion();
        this.passTerrainUpdate();
        this.passSedimentApply();
      }
      this.passBalance();
      this.impulse.radius = 0;
      this.time += this.dt;
    }
  }

  private passFlux(): void {
    const N = this.grid;
    const dt = this.dt;
    const g = Math.max(this.params.gravity, 0.1);
    const out = this.tmp;
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const c = this.idx(i, j);
        const b0 = this.terrain[c];
        const d0 = this.water[c];
        const h0 = b0 + d0;
        const fr = Math.max(0, 1 - dt * this.params.friction * (0.15 + 2 / (1 + d0 * 25)));
        const f = [0, 0, 0, 0];
        for (let k = 0; k < 4; k++) {
          const nc = this.clampIdx(i + DI[k], j + DJ[k]);
          const bn = this.terrain[nc];
          const hn = bn + this.water[nc];
          const hf = Math.max(0, Math.max(h0, hn) - Math.max(b0, bn));
          let v = this.flux[c + k] * fr;
          v += dt * g * hf * (h0 - hn);
          f[k] = Math.max(v, 0);
        }
        if (j === 0) f[0] = 0;
        if (i === N - 1) f[1] = 0;
        if (j === N - 1) f[2] = 0;
        if (i === 0) f[3] = 0;
        const sp = this.spongeAt(i, j);
        const damp = Math.pow(1 - 0.1 * sp * sp, 240 * dt);
        for (let k = 0; k < 4; k++) f[k] *= damp;
        const total = f[0] + f[1] + f[2] + f[3];
        if (total > 0) {
          const K = Math.min(1, (d0 * this.area()) / (total * dt));
          for (let k = 0; k < 4; k++) f[k] *= K;
        }
        for (let k = 0; k < 4; k++) out[c + k] = f[k];
      }
    }
    this.flux.set(out);
  }

  private passDepth(old: Float32Array): void {
    const N = this.grid;
    const dt = this.dt;
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const c = this.idx(i, j);
        const d0 = old[c];
        const b0 = this.terrain[c];
        const fin = this.fluxOrZero(i, j - 1, 2) + this.fluxOrZero(i + 1, j, 3) + this.fluxOrZero(i, j + 1, 0) + this.fluxOrZero(i - 1, j, 1);
        const fout = this.flux[c] + this.flux[c + 1] + this.flux[c + 2] + this.flux[c + 3];
        let d1 = d0 + (dt * (fin - fout)) / this.area();
        const px = (i + 0.5) * this.cell;
        const pz = (j + 0.5) * this.cell;
        const sp = this.spongeAt(i, j);
        if (sp > 0) {
          const target = Math.max(0, this.waveEta(px, pz, this.time + dt) - b0);
          d1 = mix(d1, target, 1 - Math.pow(1 - 0.06 * sp * sp, 240 * dt));
        }
        d1 += dt * this.riverRate(px, pz);
        const bw = this.brushWater;
        if (bw.radius > 0) d1 += dt * bw.rate * this.brushWeight(Math.hypot(px - bw.x, pz - bw.z), bw.radius, bw.hardness);
        const im = this.impulse;
        if (im.radius > 0) {
          const r = Math.hypot(px - im.x, pz - im.z) / im.radius;
          if (r < 1) d1 += im.height * Math.exp(-4 * r * r);
        }
        this.water[c] = Math.max(d1, 0);
      }
    }
  }

  private passVelocity(old: Float32Array): void {
    const N = this.grid;
    const dt = this.dt;
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const c = this.idx(i, j);
        const d0 = old[c];
        const d1 = this.water[c];
        const fc = [this.flux[c], this.flux[c + 1], this.flux[c + 2], this.flux[c + 3]];
        const fNz = this.fluxOrZero(i, j - 1, 2);
        const fEw = this.fluxOrZero(i + 1, j, 3);
        const fSx = this.fluxOrZero(i, j + 1, 0);
        const fWy = this.fluxOrZero(i - 1, j, 1);
        const fin = fNz + fEw + fSx + fWy;
        const fout = fc[0] + fc[1] + fc[2] + fc[3];
        const dm = Math.max(0.5 * (d0 + d1), 0.002);
        let vx = ((fWy - fc[3] + (fc[1] - fEw)) * 0.5) / (this.cell * dm);
        let vz = ((fNz - fc[0] + (fc[2] - fSx)) * 0.5) / (this.cell * dm);
        const sv = Math.hypot(vx, vz);
        if (sv > MAX_FLOW_SPEED) {
          vx *= MAX_FLOW_SPEED / sv;
          vz *= MAX_FLOW_SPEED / sv;
        }
        this.velocity[c] = vx;
        this.velocity[c + 1] = vz;
        this.velocity[c + 2] = d0;
        this.velocity[c + 3] = d1 - d0 - (dt * (fin - fout)) / this.area();
      }
    }
  }

  private foamAt(qx: number, qz: number): number {
    const px = qx - 0.5;
    const pz = qz - 0.5;
    const i = Math.floor(px);
    const j = Math.floor(pz);
    const fx = px - i;
    const fz = pz - j;
    const a = this.water[this.clampIdx(i, j) + 1];
    const b = this.water[this.clampIdx(i + 1, j) + 1];
    const d = this.water[this.clampIdx(i, j + 1) + 1];
    const e = this.water[this.clampIdx(i + 1, j + 1) + 1];
    return mix(mix(a, b, fx), mix(d, e, fx), fz);
  }

  private wetSurface(i: number, j: number, hSelf: number): number {
    if (!this.inside(i, j)) return hSelf;
    const c = this.idx(i, j);
    const d = this.water[c];
    return d > 0.003 ? this.terrain[c] + d : hSelf;
  }

  private passFoam(): void {
    const N = this.grid;
    const dt = this.dt;
    const g = Math.max(this.params.gravity, 0.1);
    const decay = Math.max(this.params.foamDecay, 0.05);
    const out = this.tmp;
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const c = this.idx(i, j);
        const d1 = this.water[c];
        const vx = this.velocity[c];
        const vz = this.velocity[c + 1];
        const d0 = this.velocity[c + 2];
        const b0 = this.terrain[c];
        const rise = (d1 - d0 - this.velocity[c + 3]) / dt;
        const sp = this.spongeAt(i, j);
        let foam: number;
        if (d1 > 0.003) {
          foam = this.foamAt(i + 0.5 - (vx * dt) / this.cell, j + 0.5 - (vz * dt) / this.cell) * Math.exp(-dt / decay);
          const h0 = b0 + d1;
          const gx = (this.wetSurface(i + 1, j, h0) - this.wetSurface(i - 1, j, h0)) / (2 * this.cell);
          const gz = (this.wetSurface(i, j + 1, h0) - this.wetSurface(i, j - 1, h0)) / (2 * this.cell);
          const breaking = clamp((rise - 0.25 - 0.9 * d1) * 1.8, 0, 1) * step(d1, 0.9) * step(0.03, d0);
          const steep = clamp((Math.hypot(gx, gz) - 0.35) * 3, 0, 1) * step(0.02, d1);
          const froude = Math.hypot(vx, vz) / Math.sqrt(g * Math.max(d1, 1e-4));
          const rapid = clamp((froude - 1.6) * 1.2, 0, 1) * step(d1, 0.5) * step(0.06, d1);
          const vN = this.clampIdx(i, j - 1);
          const vE = this.clampIdx(i + 1, j);
          const vS = this.clampIdx(i, j + 1);
          const vW = this.clampIdx(i - 1, j);
          const curl = (this.velocity[vE + 1] - this.velocity[vW + 1] - (this.velocity[vS] - this.velocity[vN])) / (2 * this.cell);
          const obstacle = clamp((Math.abs(curl) - 6) * 0.3, 0, 1) * step(0.08, d1);
          foam += dt * this.params.foamStrength * (18 * breaking + 8 * steep + 2.5 * rapid + 2 * obstacle) * (1 - sp);
        } else {
          foam = this.water[c + 1] * Math.exp(-dt / 4.5);
        }
        out[c] = d1;
        out[c + 1] = clamp(foam, 0, 1);
        out[c + 2] = this.water[c + 2];
        out[c + 3] = d1 > 0.004 ? 1 : Math.max(0, this.water[c + 3] - dt / 12);
      }
    }
    this.water.set(out);
  }

  private share(i: number, j: number, k: number): number {
    const c = this.idx(i, j);
    const d0 = this.velocity[c + 2];
    const scale = this.dt / (Math.max(d0, 1e-6) * this.area());
    const s0 = this.flux[c] * scale;
    const s1 = this.flux[c + 1] * scale;
    const s2 = this.flux[c + 2] * scale;
    const s3 = this.flux[c + 3] * scale;
    const t = s0 + s1 + s2 + s3;
    const sk = [s0, s1, s2, s3][k];
    return t > 1 ? sk / t : sk;
  }

  private passSedimentAdvect(): void {
    const N = this.grid;
    const M = Math.max(1, this.params.morphFactor);
    const out = this.tmp;
    out.set(this.water);
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const c = this.idx(i, j);
        const q = this.share(i, j, 0) + this.share(i, j, 1) + this.share(i, j, 2) + this.share(i, j, 3);
        let s = this.water[c + 2] * (1 - q);
        if (this.inside(i, j - 1)) s += this.water[this.idx(i, j - 1) + 2] * this.share(i, j - 1, 2);
        if (this.inside(i + 1, j)) s += this.water[this.idx(i + 1, j) + 2] * this.share(i + 1, j, 3);
        if (this.inside(i, j + 1)) s += this.water[this.idx(i, j + 1) + 2] * this.share(i, j + 1, 0);
        if (this.inside(i - 1, j)) s += this.water[this.idx(i - 1, j) + 2] * this.share(i - 1, j, 1);
        s += this.dt * this.riverRate((i + 0.5) * this.cell, (j + 0.5) * this.cell) * this.params.riverSediment * M;
        out[c + 2] = Math.max(s, 0);
      }
    }
    this.water.set(out);
  }

  private passErosion(): void {
    const N = this.grid;
    const p = this.params;
    const dt = this.dt;
    const M = Math.max(1, p.morphFactor);
    const rockFactor = 1 / Math.max(p.bedrockResistance, 1);
    const bedMax = BED_MAX_PER_STEP_240 * 240 * dt;
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const c = this.idx(i, j);
        const b0 = this.terrain[c];
        const r0 = this.terrain[c + 1];
        const d1 = this.water[c];
        const s = this.water[c + 2] / M;
        const vx = this.velocity[c];
        const vz = this.velocity[c + 1];
        const d0 = this.velocity[c + 2];
        const u = Math.hypot(vx, vz);
        const bE = this.inside(i + 1, j) ? this.terrain[this.idx(i + 1, j)] : b0;
        const bW = this.inside(i - 1, j) ? this.terrain[this.idx(i - 1, j)] : b0;
        const bN = this.inside(i, j - 1) ? this.terrain[this.idx(i, j - 1)] : b0;
        const bS = this.inside(i, j + 1) ? this.terrain[this.idx(i, j + 1)] : b0;
        const gx = (bE - bW) / (2 * this.cell);
        const gz = (bS - bN) / (2 * this.cell);
        const down = u > 1e-4 ? -((vx / u) * gx + (vz / u) * gz) : 0;
        const uc = p.erosionThreshold / Math.max(this.terrain[c + 2], 0.05);
        const dm = Math.max(0.5 * (d0 + d1), 0.002);
        const excess = Math.max(u - uc, 0);
        const ce = Math.min(p.sedimentCapacity * excess * excess * clamp(1 + 3 * down, 0.25, 3), 0.08);
        const cap = d1 < 0.002 ? 0 : ce * Math.min(dm, 0.5);
        const avail = Math.max(b0 - r0, 0);
        let erS = 0;
        let erR = 0;
        let dp = 0;
        if (cap > s) {
          const want = p.erosionStrength * dt * (cap - s);
          erS = Math.min(want, (0.2 * avail) / M);
          if (avail < 0.002) erR = (want - erS) * rockFactor;
        } else {
          dp = d1 < 0.002 ? s : p.depositionStrength * dt * (s - cap);
        }
        const lim = bedMax / M;
        erS = Math.min(erS, lim);
        erR = Math.min(erR, lim);
        dp = Math.min(dp, lim);
        const k = 1 - this.spongeAt(i, j);
        erS *= k;
        erR *= k;
        dp *= k;
        const dBed = M * (dp - erS - erR);
        this.exchange[c] = dBed;
        this.exchange[c + 1] = -M * erR;
        this.exchange[c + 2] = -dBed;
        this.exchange[c + 3] = 0;
      }
    }
  }

  private slump(i: number, j: number, b0: number, r0: number, w0: number, sp0: number, ni: number, nj: number): number {
    if (!this.inside(ni, nj)) return 0;
    const n = this.idx(ni, nj);
    const bn = this.terrain[n];
    const diff = bn - b0;
    const wn = step(0.003, this.water[n]);
    const limitH = this.cell * mix(0.72, 0.52, Math.max(w0, wn));
    const over = Math.abs(diff) - limitH;
    if (over <= 0) return 0;
    const sandHigh = diff > 0 ? Math.max(bn - this.terrain[n + 1], 0) : Math.max(b0 - r0, 0);
    let m = Math.min(Math.min(this.params.slumpRate * this.dt * Math.max(1, this.params.morphFactor) * over, over * 0.24), sandHigh * 0.2);
    m *= 1 - Math.max(sp0, this.spongeAt(ni, nj));
    void i;
    void j;
    return diff > 0 ? m : -m;
  }

  private passTerrainUpdate(): void {
    const N = this.grid;
    const out = this.tmp;
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const c = this.idx(i, j);
        const b = this.terrain[c];
        const r = this.terrain[c + 1];
        const w0 = step(0.003, this.water[c]);
        const sp0 = this.spongeAt(i, j);
        let bn = b + this.exchange[c];
        const rn = r + this.exchange[c + 1];
        for (let k = 0; k < 4; k++) bn += this.slump(i, j, b, r, w0, sp0, i + DI[k], j + DJ[k]);
        bn = Math.max(bn, rn);
        out[c] = bn;
        out[c + 1] = rn;
        out[c + 2] = this.terrain[c + 2];
        out[c + 3] = this.terrain[c + 3] + (bn - b);
      }
    }
    this.terrain.set(out);
  }

  private passSedimentApply(): void {
    const n = this.grid * this.grid;
    for (let k = 0; k < n; k++) {
      this.water[k * 4 + 2] = Math.max(this.water[k * 4 + 2] + this.exchange[k * 4 + 2], 0);
    }
  }

  private passBalance(): void {
    const N = this.grid;
    const M = Math.max(1, this.params.morphFactor);
    const sedOn = this.params.erosionEnabled ? 1 : 0;
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const c = this.idx(i, j);
        const src = this.velocity[c + 3] * this.area();
        const river = this.riverRate((i + 0.5) * this.cell, (j + 0.5) * this.cell);
        if (this.spongeAt(i, j) > 0) this.accum[c] += src;
        else if (river > 0) this.accum[c + 1] += src;
        else this.accum[c + 2] += src;
        this.accum[c + 3] += sedOn * this.dt * river * this.params.riverSediment * M * this.area();
      }
    }
  }

  balance(): CpuBalance {
    return computeBalance(this.grid, this.cell, this.terrain, this.water, this.accum);
  }
}

/** 状態配列から収支を集計する（GPU 読み戻し結果にも使う） */
export function computeBalance(grid: number, cell: number, terrain: Float32Array, water: Float32Array, accum: Float32Array | null): CpuBalance {
  const A = cell * cell;
  let w = 0;
  let bed = 0;
  let sus = 0;
  let sea = 0;
  let river = 0;
  let other = 0;
  let rs = 0;
  let minD = Infinity;
  let maxD = -Infinity;
  let finite = true;
  const n = grid * grid;
  for (let k = 0; k < n; k++) {
    const d = water[k * 4];
    const b = terrain[k * 4];
    const s = water[k * 4 + 2];
    if (!Number.isFinite(d) || !Number.isFinite(b) || !Number.isFinite(s)) finite = false;
    w += d;
    bed += b;
    sus += s;
    if (d < minD) minD = d;
    if (d > maxD) maxD = d;
    if (accum) {
      sea += accum[k * 4];
      river += accum[k * 4 + 1];
      other += accum[k * 4 + 2];
      rs += accum[k * 4 + 3];
    }
  }
  return {
    water: w * A,
    bed: bed * A,
    suspended: sus * A,
    sea,
    river,
    other,
    riverSediment: rs,
    minDepth: minD,
    maxDepth: maxD,
    finite,
  };
}
