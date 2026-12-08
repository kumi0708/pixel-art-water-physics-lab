// GPU 物理テスト：WebGL2 上で WaterSimulation を実行し、物理的性質と CPU 参照実装との一致を検証する。
// 結果は表に表示し、window.__gpuTestResults にも入れる（自動化から参照するため）。
// テストのための同期読み戻しはこのページだけで行う（本体アプリは非同期・低頻度の読み戻しのみ）。
import * as THREE from 'three';
import { WORLD_SIZE, physicsDtFor } from './app/Config';
import { createDefaultSimParams, type SimParams } from './app/Settings';
import { createRenderer, detectCapabilities } from './core/Renderer';
import { GpuReadback } from './core/GpuReadback';
import { WaterSimulation } from './simulation/WaterSimulation';
import { CpuReferenceSim, computeBalance } from './simulation/cpu/CpuReferenceSim';
import type { TerrainData } from './terrain/TerrainData';
import { generateTerrain } from './terrain/TerrainPresets';

interface TestResult {
  name: string;
  pass: boolean;
  detail: string;
  ms: number;
}

declare global {
  interface Window {
    __gpuTestResults?: { done: boolean; passed: number; failed: number; results: TestResult[]; gpu: string };
  }
}

const DT = physicsDtFor(4);
const results: TestResult[] = [];
const tbody = document.querySelector('#results tbody') as HTMLTableSectionElement;
const summary = document.getElementById('summary') as HTMLDivElement;

function report(r: TestResult): void {
  results.push(r);
  const tr = document.createElement('tr');
  tr.innerHTML = `<td class="${r.pass ? 'pass' : 'fail'}">${r.pass ? 'PASS' : 'FAIL'}</td><td></td><td class="info"></td>`;
  (tr.children[1] as HTMLElement).textContent = r.name;
  (tr.children[2] as HTMLElement).textContent = `${r.detail}（${r.ms.toFixed(0)} ms）`;
  tbody.appendChild(tr);
}

function params(o: Partial<SimParams> = {}): SimParams {
  return { ...createDefaultSimParams(), erosionEnabled: false, waveHeight: 0, ...o };
}

function makeData(grid: number, fn: (x: number, z: number) => { b: number; d?: number; r?: number }, extra: Partial<TerrainData> = {}): TerrainData {
  const n = grid * grid;
  const cell = WORLD_SIZE / grid;
  const data: TerrainData = {
    grid,
    cell,
    height: new Float32Array(n),
    bedrock: new Float32Array(n),
    erodibility: new Float32Array(n).fill(1),
    water: new Float32Array(n),
    seaEdges: [0, 0, 0, 0],
    waveDirection: 180,
    rivers: [],
    dam: null,
    props: [],
    rocks: [],
    focus: { x: WORLD_SIZE / 2, z: WORLD_SIZE / 2 },
    ...extra,
  };
  for (let j = 0; j < grid; j++) {
    for (let i = 0; i < grid; i++) {
      const k = j * grid + i;
      const v = fn((i + 0.5) * cell, (j + 0.5) * cell);
      data.height[k] = v.b;
      data.bedrock[k] = v.r ?? v.b - 5;
      data.water[k] = v.d ?? 0;
    }
  }
  return data;
}

async function main(): Promise<void> {
  const canvas = document.getElementById('gl') as HTMLCanvasElement;
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = createRenderer(canvas);
  } catch (e) {
    summary.innerHTML = `<span class="fail">WebGL2 を初期化できません：${String(e)}</span>`;
    window.__gpuTestResults = { done: true, passed: 0, failed: 1, results: [], gpu: 'none' };
    return;
  }
  const caps = detectCapabilities(renderer);
  const type = caps.stateType;
  const half = type !== THREE.FloatType;

  /** テスト専用の同期読み戻し */
  const read = (t: THREE.WebGLRenderTarget): Float32Array => {
    const buf = new Float32Array(t.width * t.height * 4);
    renderer.readRenderTargetPixels(t, 0, 0, t.width, t.height, buf);
    return buf;
  };
  const snapshot = (sim: WaterSimulation) => ({
    terrain: read(sim.state.terrain.read),
    water: read(sim.state.water.read),
    flux: read(sim.state.flux.read),
    accum: read(sim.state.accum.read),
  });

  const test = async (name: string, fn: () => string | Promise<string>): Promise<void> => {
    const t0 = performance.now();
    try {
      const detail = await fn();
      report({ name, pass: true, detail, ms: performance.now() - t0 });
    } catch (e) {
      report({ name, pass: false, detail: e instanceof Error ? e.message : String(e), ms: performance.now() - t0 });
    }
    // 1 テストごとに描画を返して UI を更新する
    await new Promise((r) => requestAnimationFrame(() => r(null)));
  };
  const check = (cond: boolean, msg: string): void => {
    if (!cond) throw new Error(msg);
  };

  await test('浮動小数点レンダーターゲット', () => {
    check(caps.webgl2, 'WebGL2 がありません');
    check(caps.floatFramebufferComplete || caps.halfFloatFramebufferComplete, 'Float/HalfFloat の FBO が作れません');
    return `${caps.stateTypeName}、precisionOk=${caps.floatPrecisionOk}、GPU=${caps.gpuName}`;
  });

  // ---- CPU 参照実装との数値一致 -------------------------------------------------
  const compare = (name: string, data: TerrainData, p: SimParams, steps: number[], tol: { d: number; b: number }) =>
    test(name, () => {
      const gpu = new WaterSimulation(renderer, type, data, DT);
      gpu.setParams(p);
      const cpu = new CpuReferenceSim(data, p, DT);
      const lines: string[] = [];
      let done = 0;
      try {
        for (const target of steps) {
          gpu.step(target - done);
          cpu.step(target - done);
          done = target;
          const g = snapshot(gpu);
          let dd = 0;
          let db = 0;
          let df = 0;
          for (let k = 0; k < data.grid * data.grid; k++) {
            dd = Math.max(dd, Math.abs(g.water[k * 4] - cpu.water[k * 4]));
            db = Math.max(db, Math.abs(g.terrain[k * 4] - cpu.terrain[k * 4]));
            for (let c = 0; c < 4; c++) df = Math.max(df, Math.abs(g.flux[k * 4 + c] - cpu.flux[k * 4 + c]));
          }
          lines.push(`${target} step: |Δd|=${dd.toExponential(1)} |Δb|=${db.toExponential(1)} |Δf|=${df.toExponential(1)}`);
          const scale = half ? 50 : 1;
          check(dd < tol.d * scale && db < tol.b * scale, `CPU と不一致：${lines.join(' / ')}`);
        }
      } finally {
        gpu.dispose();
      }
      return lines.join(' / ');
    });

  const G = 48;
  await compare(
    'CPU 一致：ダム決壊（流れ・摩擦・壁）',
    makeData(G, (x, z) => ({ b: 0.15 * Math.sin(x * 0.5) * Math.cos(z * 0.4), d: x < 12 ? 1.2 : 0 })),
    params(),
    [1, 10, 120],
    { d: 2e-4, b: 1e-6 },
  );
  await compare(
    'CPU 一致：海境界の波・河川・泡',
    makeData(G, (x) => ({ b: 1.2 - x * 0.06, d: Math.max(0, -(1.2 - x * 0.06)) }), {
      seaEdges: [0, 1, 0, 0],
      rivers: [{ x: 4, z: WORLD_SIZE / 2, radius: 1.6, rate: 0.2 }],
    }),
    params({ waveHeight: 0.35 }),
    [1, 10, 120],
    { d: 3e-4, b: 1e-6 },
  );
  await compare(
    'CPU 一致：侵食・堆積・崩落（M=24）',
    makeData(G, (x) => ({ b: x < 30 ? 2.4 - x * 0.07 : 0.3 }), { rivers: [{ x: 3, z: WORLD_SIZE / 2, radius: 2.4, rate: 0.25 }] }),
    params({ erosionEnabled: true, morphFactor: 24 }),
    // 河床が動き出す 1200 ステップ（5 秒）まで比べる。それ以降は float32 の丸め差が
    // 侵食しきい値（max(u−uc,0)）で増幅され、セル単位では 1e-4 オーダーずれていく（式の不一致ではない）
    [1, 120, 1200],
    { d: 5e-4, b: 2e-4 },
  );

  // ---- GPU 単独の物理的性質 ---------------------------------------------------
  await test('静水が安定する（GPU）', () => {
    const data = makeData(G, (x, z) => ({ b: 0.2 * Math.sin(x * 0.3) * Math.cos(z * 0.2) }));
    for (let k = 0; k < G * G; k++) data.water[k] = Math.max(0, 1 - data.height[k]);
    const sim = new WaterSimulation(renderer, type, data, DT);
    sim.setParams(params({ erosionEnabled: true }));
    sim.step(240 * 3);
    const s = snapshot(sim);
    sim.dispose();
    let dev = 0;
    let db = 0;
    for (let k = 0; k < G * G; k++) {
      dev = Math.max(dev, Math.abs(s.terrain[k * 4] + s.water[k * 4] - 1));
      db = Math.max(db, Math.abs(s.terrain[k * 4] - data.height[k]));
    }
    check(dev < (half ? 5e-3 : 1e-4), `水面の乱れ ${dev}`);
    check(db < 1e-4, `静水で侵食された ${db}`);
    return `最大水面偏差 ${dev.toExponential(2)} m、地形変化 ${db.toExponential(2)} m`;
  });

  await test('閉じた領域で水量が保存される（GPU・ダム決壊 10 秒）', () => {
    const data = makeData(96, (x) => ({ b: 0, d: x < 10 ? 2 : 0.02 }));
    const sim = new WaterSimulation(renderer, type, data, DT);
    sim.setParams(params());
    const b0 = computeBalance(96, sim.cell, ...snapshotPair(snapshot(sim)));
    sim.step(2400);
    const b1 = computeBalance(96, sim.cell, ...snapshotPair(snapshot(sim)));
    sim.dispose();
    const rel = Math.abs(b1.water - b0.water) / b0.water;
    check(b1.finite, 'NaN/Inf が発生');
    check(b1.minDepth >= 0, `負の水深 ${b1.minDepth}`);
    check(rel < (half ? 1e-2 : 1e-4), `水量誤差 ${rel}`);
    return `水量 ${b0.water.toFixed(3)} → ${b1.water.toFixed(3)} m³（相対誤差 ${rel.toExponential(2)}）`;
  });

  await test('土砂（河床 + 浮遊）が保存される（GPU・M を途中で変更）', () => {
    const data = makeData(64, (x) => ({ b: x < 30 ? 2.4 - x * 0.07 : 0.3 }), { rivers: [{ x: 3, z: WORLD_SIZE / 2, radius: 2.4, rate: 0.25 }] });
    const sim = new WaterSimulation(renderer, type, data, DT);
    sim.setParams(params({ erosionEnabled: true, morphFactor: 24, riverSediment: 0 }));
    const b0 = computeBalance(64, sim.cell, ...snapshotPair(snapshot(sim)));
    sim.step(240 * 8);
    sim.setParams(params({ erosionEnabled: true, morphFactor: 96, riverSediment: 0 }));
    sim.step(240 * 4);
    const b1 = computeBalance(64, sim.cell, ...snapshotPair(snapshot(sim)));
    sim.dispose();
    const t0 = b0.bed + b0.suspended;
    const t1 = b1.bed + b1.suspended;
    const rel = Math.abs(t1 - t0) / Math.abs(t0);
    check(b1.suspended > 0, '浮遊土砂がない（侵食が起きていない）');
    check(rel < (half ? 1e-2 : 1e-4), `土砂誤差 ${rel}`);
    return `土砂 ${t0.toFixed(3)} → ${t1.toFixed(3)} m³（相対誤差 ${rel.toExponential(2)}、浮遊 ${b1.suspended.toFixed(3)} m³）`;
  });

  await test('Morphological Factor 256 で発散しない（GPU・Erosion Canyon）', () => {
    const data = generateTerrain('erosionCanyon', 128, { seed: 3, beachSlope: 1, roughness: 1 });
    const sim = new WaterSimulation(renderer, type, data, DT);
    sim.setParams({ ...createDefaultSimParams(), morphFactor: 256 });
    sim.step(240 * 10);
    const s = snapshot(sim);
    sim.dispose();
    const b = computeBalance(128, WORLD_SIZE / 128, s.terrain, s.water, s.accum);
    let below = 0;
    let maxChange = 0;
    for (let k = 0; k < 128 * 128; k++) {
      if (s.terrain[k * 4] < s.terrain[k * 4 + 1] - 1e-5) below++;
      maxChange = Math.max(maxChange, Math.abs(s.terrain[k * 4] - data.height[k]));
    }
    check(b.finite, 'NaN/Inf が発生');
    check(below === 0, `岩盤より下の地表 ${below} セル`);
    check(maxChange < 0.0015 * 2400 + 1, `地形変化が上限を超えた ${maxChange}`);
    return `最大地形変化 ${maxChange.toFixed(3)} m、最大水深 ${b.maxDepth.toFixed(2)} m`;
  });

  await test('すべてのプリセットが 5 秒間有限値を保つ（GPU）', () => {
    const names = ['beach', 'river', 'damBreak', 'mountain', 'island', 'sandbox', 'erosionCanyon'] as const;
    const out: string[] = [];
    for (const n of names) {
      const data = generateTerrain(n, 128, { seed: 7, beachSlope: 1, roughness: 1 });
      const sim = new WaterSimulation(renderer, type, data, DT);
      sim.setParams(createDefaultSimParams());
      sim.step(1200);
      const s = snapshot(sim);
      sim.dispose();
      const b = computeBalance(128, WORLD_SIZE / 128, s.terrain, s.water, s.accum);
      check(b.finite && b.minDepth >= 0, `${n}: finite=${b.finite} minDepth=${b.minDepth}`);
      out.push(`${n} ${b.maxDepth.toFixed(2)}m`);
    }
    return out.join('、');
  });

  await test('非同期読み戻し（PBO）が動作する', async () => {
    const data = makeData(32, () => ({ b: 0, d: 0.5 }));
    const sim = new WaterSimulation(renderer, type, data, DT);
    const rb = new GpuReadback(renderer);
    try {
      check(rb.available, 'readRenderTargetPixelsAsync が使えません');
      const map = await rb.read([{ key: 'water', target: sim.state.water.read }]);
      check(map !== null, `読み戻し失敗 ${rb.lastError ?? ''}`);
      const w = map!.get('water')!;
      check(Math.abs(w[0] - 0.5) < 1e-3, `値が違う ${w[0]}`);
      return `water[0] = ${w[0]}`;
    } finally {
      rb.dispose();
      sim.dispose();
    }
  });

  const passed = results.filter((r) => r.pass).length;
  const failed = results.length - passed;
  summary.innerHTML = `<span class="${failed ? 'fail' : 'pass'}">${passed} / ${results.length} 合格</span> <span class="info">（${caps.gpuName}、${caps.stateTypeName}）</span>`;
  window.__gpuTestResults = { done: true, passed, failed, results, gpu: caps.gpuName };
  renderer.dispose();
}

function snapshotPair(s: { terrain: Float32Array; water: Float32Array; accum: Float32Array }): [Float32Array, Float32Array, Float32Array] {
  return [s.terrain, s.water, s.accum];
}

void main();
