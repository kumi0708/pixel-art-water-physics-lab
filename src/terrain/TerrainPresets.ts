// 地形プリセット（すべてワールド座標 [m] の関数で定義し、グリッド解像度に依存しない）
// Beach の構成（砂丘 → 砂州のある平地 → 汀線 → 海底、平地を横切る川）は
// godot-pixel-beach-water（MIT, MadManBroz）beach.gd を参考に、閉鎖境界向けに再設計した。
import { WORLD_SIZE as W } from '../app/Config';
import type { PresetName } from '../app/Settings';
import { Noise2D, lerp, smoothstep as ss } from './Noise';
import { TerrainBuilder, type TerrainParams } from './TerrainGenerator';
import type { TerrainData } from './TerrainData';

export const PRESET_LABELS: Record<PresetName, string> = {
  beach: 'Beach',
  river: 'River',
  damBreak: 'Dam Break',
  mountain: 'Mountain',
  island: 'Island',
  sandbox: 'Sandbox',
  erosionCanyon: 'Erosion Canyon',
};

export const PRESET_DESCRIPTIONS: Record<PresetName, string> = {
  beach: '砂丘・砂州・波打ち際・岩。東側の海から波が寄せ、西から川が流れ込む',
  river: '高低差のある蛇行河川が海へ注ぐ',
  damBreak: '西側の貯水池を岩のダムがせき止めている。「Remove Dam」で決壊',
  mountain: '急峻な山地。山頂付近の湧水が谷を流れ下る',
  island: '四方を海に囲まれた島。全周から波が届く',
  sandbox: '平坦な砂地。ブラシで自由に編集する',
  erosionCanyon: '柔らかい砂の台地に強い流れを当て、谷が刻まれる様子を見る',
};

type Builder = (grid: number, p: TerrainParams) => TerrainData;

function beach(grid: number, p: TerrainParams): TerrainData {
  const b = new TerrainBuilder(grid, p.seed);
  const n1 = new Noise2D(p.seed);
  const n2 = new Noise2D(p.seed + 1);
  const n3 = new Noise2D(p.seed + 2);
  const r = p.roughness;
  const chanCenter = (x: number, k: number): number => {
    const base = W * 0.42 + 3.2 * Math.sin(x * 0.215) + 1.2 * n3.noise(x * 0.12, 7.0);
    if (k === 0) return base;
    return base + Math.max(0, x - W * 0.42) * 0.85 + 0.8 * Math.sin(x * 0.55);
  };
  b.forEachCell((x, z, k) => {
    const s = x / W + 0.045 * r * n3.noise(x * 0.06, z * 0.1);
    const dune = 1.75 + 0.8 * r * n1.fbm(x * 0.175, z * 0.175, 3) + 0.07 * r * n2.noise(x * 0.3, z * 0.3);
    const bars = n2.fbm(x * 0.39, z * 0.3, 2);
    const flats = 0.16 + 0.3 * r * bars - 0.1 * Math.max(0, -bars * 2);
    const face = 0.12 - (s - 0.64) * 6.5 * p.beachSlope;
    const sea = -0.62 - 1.35 * ss(0.8, 1.0, s) + 0.14 * r * n1.noise(x * 0.26, z * 0.26);
    let h = dune;
    h = lerp(h, flats, ss(0.28, 0.45, s));
    h = lerp(h, face, ss(0.62, 0.69, s));
    h = lerp(h, sea, ss(0.73, 0.8, s));
    // 川筋：平地を横切って海へ。河床は海へ向かってなだらかに下がる
    let cm = 0;
    if (x < W * 0.74) {
      const bed = 1.3 - (1.5 * x) / (W * 0.72);
      for (let c = 0; c < 2; c++) {
        if (c === 1 && x < W * 0.42) continue;
        const w = (0.64 + (0.6 * x) / W) * (c === 0 ? 1 : 0.75);
        const dz = Math.abs(z - chanCenter(x, c));
        if (dz < w * 2.4) {
          h = Math.min(h, bed + (dz / w) * (dz / w) * 0.32 + (c > 0 ? 0.05 : 0));
          cm = Math.max(cm, 1 - dz / (w * 2.4));
        }
      }
    }
    b.height[k] = h;
    b.channel[k] = cm;
    // 岩盤：砂丘と海底の下は深く、平地の下は浅い
    let thick = lerp(2.6, 0.8 + 0.22 * n1.noise(x * 0.12 + 40, z * 0.12), ss(0.28, 0.45, x / W));
    thick = lerp(thick, 1.4, ss(0.73, 0.82, x / W));
    b.bedrock[k] = h - thick;
    if (cm > 0.55 && x < W * 0.74) b.water[k] = 0.1;
  });
  b.fillErodibility();
  b.fillSeaWater(0);
  // 岩：平地の大岩と波打ち際の岩
  b.addRock(W * 0.6, chanCenter(W * 0.6, 0) + 6, 1.15);
  for (let k = 0; k < 6; k++) {
    const x = b.rng.range(W * 0.5, W * 0.76);
    const z = b.rng.range(2, W - 2);
    if (Math.abs(z - chanCenter(x, 0)) < 2.5) continue;
    b.addRock(x, z, b.rng.range(0.35, 0.75));
  }
  b.scatterPlants({
    count: 170,
    accept: (x, z, h) => h > 0.45 && x < W * 0.47 && b.channelAt(x, z) === 0,
    kinds: [
      ['bush', 0.35],
      ['hibiscus', 0.25],
      ['agave', 0.15],
      ['grass', 0.25],
    ],
  });
  // 浜の後ろに並ぶヤシの木
  b.scatterPlants({
    count: 16,
    accept: (x, z, h) => h > 0.35 && h < 1.6 && x > W * 0.3 && x < W * 0.62 && b.channelAt(x, z) === 0,
    kinds: [['palm', 1]],
    clusterRadius: 2.2,
    minSpacing: 1.3,
  });
  // 川岸の草（水面への映り込み用）
  b.scatterPlants({
    count: 40,
    accept: (x, z, h) => h > 0.15 && x > W * 0.3 && x < W * 0.6 && b.channelAt(x, z) > 0 && b.channelAt(x, z) < 0.3,
    kinds: [
      ['grass', 0.7],
      ['bush', 0.3],
    ],
    clusterRadius: 0.8,
  });
  return b.finish({
    seaEdges: [0, 1, 0, 0],
    waveDirection: 180,
    rivers: [{ x: 0.7, z: chanCenter(0, 0), radius: 0.8, rate: 0.8 }],
    dam: null,
    focus: { x: W * 0.55, z: W * 0.5 },
  });
}

function river(grid: number, p: TerrainParams): TerrainData {
  const b = new TerrainBuilder(grid, p.seed);
  const n1 = new Noise2D(p.seed + 10);
  const n2 = new Noise2D(p.seed + 11);
  const r = p.roughness;
  const center = (x: number): number => W * 0.5 + 5.5 * Math.sin(x * 0.17) + 2.0 * n2.noise(x * 0.08, 3.3);
  b.forEachCell((x, z, k) => {
    const t = x / W;
    const valley = 3.0 * Math.pow(1 - t, 1.2) - 0.2;
    const dz = Math.abs(z - center(x));
    const hills = 1.6 * ss(2, 12, dz) * (1 - 0.6 * t) + 0.5 * r * n1.fbm(x * 0.12, z * 0.12, 4);
    let h = valley + hills;
    const w = 0.9 + 0.8 * t;
    const bed = valley - 0.45;
    h = Math.min(h, bed + (dz / w) * (dz / w) * 0.35);
    const sea = -1.4 + 0.15 * n1.noise(x * 0.3, z * 0.3);
    h = lerp(h, Math.min(h, sea), ss(0.8, 0.92, t + 0.03 * n2.noise(z * 0.2, 1)));
    b.height[k] = h;
    b.channel[k] = dz < w * 2 ? 1 - dz / (w * 2) : 0;
    b.bedrock[k] = h - (1.6 + 0.4 * n2.noise(x * 0.1, z * 0.1));
    if (dz < w * 0.8 && t < 0.85) b.water[k] = 0.12;
  });
  b.fillErodibility();
  b.fillSeaWater(0);
  for (let k = 0; k < 8; k++) {
    const x = b.rng.range(W * 0.15, W * 0.8);
    const z = center(x) + b.rng.range(-3.5, 3.5);
    b.addRock(x, z, b.rng.range(0.35, 0.7));
  }
  b.scatterPlants({
    count: 200,
    accept: (x, z, h) => h > 0.3 && b.channelAt(x, z) < 0.2 && x < W * 0.82,
    kinds: [
      ['bush', 0.4],
      ['grass', 0.35],
      ['hibiscus', 0.15],
      ['palm', 0.1],
    ],
  });
  return b.finish({
    seaEdges: [0, 1, 0, 0],
    waveDirection: 180,
    rivers: [{ x: 0.8, z: center(0.8), radius: 0.9, rate: 1.2 }],
    dam: null,
    focus: { x: W * 0.5, z: W * 0.5 },
  });
}

function damBreak(grid: number, p: TerrainParams): TerrainData {
  const b = new TerrainBuilder(grid, p.seed);
  const n1 = new Noise2D(p.seed + 20);
  const r = p.roughness;
  const dam = { x0: 11.6, x1: 13.2, z0: 0, z1: W, floor: 0.2 };
  b.forEachCell((x, z, k) => {
    let h = 0.5 - 0.5 * (x / W) + 0.12 * r * n1.fbm(x * 0.2, z * 0.2, 3);
    if (x < dam.x0) h = 0.15 + 0.05 * n1.noise(x * 0.3, z * 0.3);
    b.height[k] = h;
    b.bedrock[k] = h - 1.2;
    if (x >= dam.x0 && x <= dam.x1) {
      // ダムは岩（撤去するまで侵食・崩落しない）
      b.height[k] = 2.6;
      b.bedrock[k] = 2.6;
    }
    if (x < dam.x0) b.water[k] = Math.max(0, 2.0 - b.height[k]);
  });
  b.fillErodibility();
  // 下流の障害物
  for (let k = 0; k < 9; k++) b.addRock(b.rng.range(17, 34), b.rng.range(3, W - 3), b.rng.range(0.4, 0.9));
  b.scatterPlants({
    count: 90,
    accept: (x) => x > 15,
    kinds: [
      ['bush', 0.5],
      ['grass', 0.3],
      ['cactus', 0.2],
    ],
  });
  return b.finish({ seaEdges: [0, 0, 0, 0], waveDirection: 180, rivers: [], dam, focus: { x: W * 0.45, z: W * 0.5 } });
}

function mountain(grid: number, p: TerrainParams): TerrainData {
  const b = new TerrainBuilder(grid, p.seed);
  const n1 = new Noise2D(p.seed + 30);
  const n2 = new Noise2D(p.seed + 31);
  const r = p.roughness;
  b.forEachCell((x, z, k) => {
    const t = x / W;
    const ridge = n1.ridged(x * 0.07, z * 0.07, 5);
    const mass = 1 - ss(0.35, 0.95, t);
    let h = 0.3 + 5.2 * mass * (0.35 + 0.65 * ridge) * (0.7 + 0.3 * r) + 0.3 * r * n2.fbm(x * 0.2, z * 0.2, 3);
    h = lerp(h, -1.3 + 0.2 * n2.noise(x * 0.3, z * 0.3), ss(0.82, 0.95, t));
    b.height[k] = h;
    b.bedrock[k] = h - (0.35 + 0.5 * Math.abs(n2.noise(x * 0.15 + 9, z * 0.15)));
  });
  b.fillErodibility(0.9);
  b.fillSeaWater(0);
  // 高所の湧水
  const springs: { x: number; z: number; h: number }[] = [];
  for (let k = 0; k < 400; k++) {
    const x = b.rng.range(3, W * 0.55);
    const z = b.rng.range(3, W - 3);
    springs.push({ x, z, h: b.heightAt(x, z) });
  }
  springs.sort((a, c) => c.h - a.h);
  const chosen: { x: number; z: number }[] = [];
  for (const s of springs) {
    if (chosen.every((c) => Math.hypot(c.x - s.x, c.z - s.z) > 9)) chosen.push(s);
    if (chosen.length >= 3) break;
  }
  b.scatterPlants({
    count: 160,
    accept: (x, _z, h) => h > 0.4 && h < 3.2 && x < W * 0.85,
    kinds: [
      ['bush', 0.5],
      ['grass', 0.3],
      ['agave', 0.2],
    ],
  });
  return b.finish({
    seaEdges: [0, 1, 0, 0],
    waveDirection: 180,
    rivers: chosen.map((c) => ({ x: c.x, z: c.z, radius: 0.7, rate: 0.6 })),
    dam: null,
    focus: { x: W * 0.45, z: W * 0.5 },
  });
}

function island(grid: number, p: TerrainParams): TerrainData {
  const b = new TerrainBuilder(grid, p.seed);
  const n1 = new Noise2D(p.seed + 40);
  const n2 = new Noise2D(p.seed + 41);
  const r = p.roughness;
  const cx = W * 0.5;
  const cz = W * 0.5;
  b.forEachCell((x, z, k) => {
    const d = Math.hypot(x - cx, z - cz) / (W * 0.5) + 0.12 * r * n1.fbm(x * 0.1, z * 0.1, 3);
    const top = 1.4 + 1.2 * r * n2.fbm(x * 0.15, z * 0.15, 3) + 1.2 * (1 - ss(0, 0.35, d));
    const shore = 0.1 - (d - 0.48) * 4.5 * p.beachSlope;
    const sea = -1.9 + 0.2 * n1.noise(x * 0.25, z * 0.25);
    let h = top;
    h = lerp(h, shore, ss(0.32, 0.46, d));
    h = Math.max(lerp(h, sea, ss(0.55, 0.72, d)), sea);
    // 島の中の小さな池
    const lake = Math.hypot(x - cx - 2.5, z - cz + 1.5);
    if (lake < 2.6) h = Math.min(h, 0.9 + 0.15 * (lake / 2.6) * (lake / 2.6) * 6 - 0.4);
    b.height[k] = h;
    b.bedrock[k] = h - lerp(1.6, 1.0, ss(0.3, 0.6, d));
    if (lake < 2.2) b.water[k] = Math.max(0, 0.95 - h);
  });
  b.fillErodibility();
  b.fillSeaWater(0);
  for (let k = 0; k < 7; k++) {
    const a = b.rng.range(0, Math.PI * 2);
    const rr = W * b.rng.range(0.2, 0.3);
    b.addRock(cx + Math.cos(a) * rr, cz + Math.sin(a) * rr, b.rng.range(0.4, 0.85));
  }
  b.scatterPlants({
    count: 200,
    accept: (_x, _z, h) => h > 0.5,
    kinds: [
      ['bush', 0.3],
      ['grass', 0.2],
      ['hibiscus', 0.2],
      ['agave', 0.1],
      ['palm', 0.2],
    ],
    minSpacing: 0.7,
  });
  return b.finish({ seaEdges: [1, 1, 1, 1], waveDirection: 200, rivers: [], dam: null, focus: { x: cx, z: cz } });
}

function sandbox(grid: number, p: TerrainParams): TerrainData {
  const b = new TerrainBuilder(grid, p.seed);
  const n1 = new Noise2D(p.seed + 50);
  b.forEachCell((x, z, k) => {
    const h = 0.4 + 0.03 * p.roughness * n1.noise(x * 0.3, z * 0.3);
    b.height[k] = h;
    b.bedrock[k] = h - 1.4;
  });
  b.fillErodibility();
  return b.finish({ seaEdges: [0, 0, 0, 0], waveDirection: 180, rivers: [], dam: null, focus: { x: W * 0.5, z: W * 0.5 } });
}

function erosionCanyon(grid: number, p: TerrainParams): TerrainData {
  const b = new TerrainBuilder(grid, p.seed);
  const n1 = new Noise2D(p.seed + 60);
  const n2 = new Noise2D(p.seed + 61);
  const r = p.roughness;
  b.forEachCell((x, z, k) => {
    const t = x / W;
    const side = Math.abs(z - W * 0.5) / (W * 0.5);
    let h = 3.4 - 3.0 * t + 0.9 * Math.pow(side, 1.6) + 0.18 * r * n1.fbm(x * 0.2, z * 0.2, 4);
    h = lerp(h, -1.2 + 0.1 * n2.noise(x * 0.3, z * 0.3), ss(0.84, 0.96, t));
    b.height[k] = h;
    // 深い砂層。ところどころに浅い岩盤（硬い層）
    b.bedrock[k] = h - (2.2 + 1.2 * n2.fbm(x * 0.08, z * 0.08, 2));
  });
  b.fillErodibility(1.15, 0.2);
  b.fillSeaWater(0);
  b.scatterPlants({
    count: 120,
    accept: (x, z, h) => h > 0.4 && Math.abs(z - W * 0.5) > 6 && x < W * 0.8,
    kinds: [
      ['cactus', 0.35],
      ['agave', 0.3],
      ['bush', 0.2],
      ['grass', 0.15],
    ],
  });
  return b.finish({
    seaEdges: [0, 1, 0, 0],
    waveDirection: 180,
    rivers: [{ x: 1.0, z: W * 0.5, radius: 1.0, rate: 1.4 }],
    dam: null,
    focus: { x: W * 0.45, z: W * 0.5 },
  });
}

const BUILDERS: Record<PresetName, Builder> = {
  beach,
  river,
  damBreak,
  mountain,
  island,
  sandbox,
  erosionCanyon,
};

export function generateTerrain(preset: PresetName, grid: number, params: TerrainParams): TerrainData {
  return BUILDERS[preset](grid, params);
}
