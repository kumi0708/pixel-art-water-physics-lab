// シード付き乱数と 2D グラディエントノイズ（外部ライブラリなし、再現可能）

/** mulberry32：32bit シードの高速 PRNG */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Rng {
  private next: () => number;

  constructor(seed: number) {
    this.next = mulberry32(seed);
  }

  float(): number {
    return this.next();
  }

  range(a: number, b: number): number {
    return a + (b - a) * this.next();
  }

  int(a: number, b: number): number {
    return Math.floor(this.range(a, b + 1));
  }
}

/** 2D グラディエントノイズ（Perlin 型、出力はおよそ −1..1） */
export class Noise2D {
  private perm = new Uint8Array(512);
  private gx = new Float32Array(256);
  private gz = new Float32Array(256);

  constructor(seed: number) {
    const rng = mulberry32(seed * 7919 + 17);
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const t = p[i];
      p[i] = p[j];
      p[j] = t;
    }
    for (let i = 0; i < 512; i++) this.perm[i] = p[i & 255];
    for (let i = 0; i < 256; i++) {
      const a = rng() * Math.PI * 2;
      this.gx[i] = Math.cos(a);
      this.gz[i] = Math.sin(a);
    }
  }

  private grad(ix: number, iz: number, x: number, z: number): number {
    const h = this.perm[(this.perm[ix & 255] + iz) & 511];
    return this.gx[h] * x + this.gz[h] * z;
  }

  noise(x: number, z: number): number {
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    const fx = x - ix;
    const fz = z - iz;
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
    const v = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
    const a = this.grad(ix, iz, fx, fz);
    const b = this.grad(ix + 1, iz, fx - 1, fz);
    const c = this.grad(ix, iz + 1, fx, fz - 1);
    const d = this.grad(ix + 1, iz + 1, fx - 1, fz - 1);
    return 1.4 * ((a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v);
  }

  /** フラクタル（fBm） */
  fbm(x: number, z: number, octaves: number, lacunarity = 2, gain = 0.5): number {
    let sum = 0;
    let amp = 1;
    let norm = 0;
    let fx = x;
    let fz = z;
    for (let o = 0; o < octaves; o++) {
      sum += amp * this.noise(fx, fz);
      norm += amp;
      amp *= gain;
      fx *= lacunarity;
      fz *= lacunarity;
    }
    return sum / norm;
  }

  /** 稜線状のノイズ（0..1） */
  ridged(x: number, z: number, octaves: number): number {
    let sum = 0;
    let amp = 0.5;
    let fx = x;
    let fz = z;
    let norm = 0;
    for (let o = 0; o < octaves; o++) {
      const n = 1 - Math.abs(this.noise(fx, fz));
      sum += amp * n * n;
      norm += amp;
      amp *= 0.5;
      fx *= 2;
      fz *= 2;
    }
    return sum / norm;
  }
}

export const smoothstep = (a: number, b: number, x: number): number => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
