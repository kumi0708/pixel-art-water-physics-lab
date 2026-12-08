// GPU 水流・侵食シミュレーションの全体制御
import * as THREE from 'three';
import { SimulationState, makeDataTexture } from './SimulationState';
import { SimulationPass } from './SimulationPass';
import { createSharedUniforms, type SharedUniforms } from './SimulationUniforms';
import { WaterFluxPass } from './WaterFluxPass';
import { WaterDepthPass } from './WaterDepthPass';
import { VelocityPass } from './VelocityPass';
import { FoamPass } from './FoamPass';
import { SedimentPass } from './SedimentPass';
import { ErosionPass } from './ErosionPass';
import { BalancePass } from './BalancePass';
import { TerrainBrushPass, type TerrainBrushMode } from '../terrain/TerrainBrushPass';
import type { SimParams } from '../app/Settings';
import type { TerrainData } from '../terrain/TerrainData';
import { BED_MAX_PER_STEP_240, SEA_LEVEL, SPONGE_WIDTH, WORLD_SIZE } from '../app/Config';
import { deriveWaveUniforms } from './WaveModel';
import copyFragment from '../shaders/simulation/copy.frag?raw';

export class WaterSimulation {
  readonly grid: number;
  readonly cell: number;
  readonly state: SimulationState;
  readonly shared: SharedUniforms;
  dt: number;
  /** シミュレーション時刻 [s] */
  time = 0;
  stepCount = 0;
  /** 現在の地形データ（リセット・境界条件の参照用） */
  data: TerrainData;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly fluxPass: WaterFluxPass;
  private readonly depthPass: WaterDepthPass;
  private readonly velocityPass: VelocityPass;
  private readonly foamPass: FoamPass;
  private readonly sedimentPass: SedimentPass;
  private readonly erosionPass: ErosionPass;
  private readonly balancePass: BalancePass;
  private readonly brushPass: TerrainBrushPass;
  private readonly copyPass: SimulationPass;
  private erosionEnabled = true;
  private impulsePending = false;
  /** 地形をブラシで編集した回数（土砂収支の基準を取り直すため） */
  terrainEditCount = 0;

  constructor(renderer: THREE.WebGLRenderer, type: THREE.TextureDataType, data: TerrainData, dt: number) {
    this.renderer = renderer;
    this.grid = data.grid;
    this.cell = WORLD_SIZE / data.grid;
    this.dt = dt;
    this.data = data;
    this.state = new SimulationState(this.grid, type);
    this.shared = createSharedUniforms(this.grid, this.cell, dt);
    this.shared.uSpongeWidth.value = SPONGE_WIDTH;
    this.shared.uSeaLevel.value = SEA_LEVEL;
    this.fluxPass = new WaterFluxPass(this.shared);
    this.depthPass = new WaterDepthPass(this.shared);
    this.velocityPass = new VelocityPass(this.shared);
    this.foamPass = new FoamPass(this.shared);
    this.sedimentPass = new SedimentPass(this.shared);
    this.erosionPass = new ErosionPass(this.shared);
    this.balancePass = new BalancePass(this.shared);
    this.brushPass = new TerrainBrushPass(this.shared);
    this.copyPass = new SimulationPass('Copy', copyFragment, this.shared, { uSource: { value: null } });
    this.load(data);
  }

  /** 地形データから状態を初期化する（GPU へのアップロードはここだけ） */
  load(data: TerrainData): void {
    if (data.grid !== this.grid) throw new Error('グリッドサイズが一致しません');
    this.data = data;
    const { terrain, water } = SimulationState.buildInitialArrays(data);
    const zero = new Float32Array(this.grid * this.grid * 4);
    const terrainTex = makeDataTexture(terrain, this.grid);
    const waterTex = makeDataTexture(water, this.grid);
    const zeroTex = makeDataTexture(zero, this.grid);
    const s = this.state;
    this.withSimState(() => {
      for (const t of [s.terrain.read, s.terrain.write]) this.copy(terrainTex, t);
      for (const t of [s.water.read, s.water.write]) this.copy(waterTex, t);
      for (const t of [s.flux.read, s.flux.write, s.accum.read, s.accum.write, s.velocity, s.exchange]) this.copy(zeroTex, t);
    });
    terrainTex.dispose();
    waterTex.dispose();
    zeroTex.dispose();

    const e = data.seaEdges;
    this.shared.uSeaEdges.value.set(e[0], e[1], e[2], e[3]);
    const rivers = this.shared.uRivers.value;
    for (let k = 0; k < 4; k++) {
      const r = data.rivers[k];
      if (r) rivers[k].set(r.x, r.z, r.radius, r.rate);
      else rivers[k].set(0, 0, 0, 0);
    }
    this.time = 0;
    this.stepCount = 0;
    this.terrainEditCount++;
  }

  private copy(source: THREE.Texture, target: THREE.WebGLRenderTarget): void {
    this.copyPass.setTexture('uSource', source);
    this.copyPass.render(this.renderer, target);
  }

  /** 物理パス用に描画状態を切り替えて fn を実行する */
  private withSimState(fn: () => void): void {
    const r = this.renderer;
    const prevTarget = r.getRenderTarget();
    const prevAutoClear = r.autoClear;
    r.autoClear = false;
    fn();
    r.autoClear = prevAutoClear;
    r.setRenderTarget(prevTarget);
  }

  setDt(dt: number): void {
    this.dt = dt;
    this.shared.uDt.value = dt;
  }

  /** UI のパラメーターを uniform に反映する（フレームごとに 1 回） */
  setParams(p: SimParams): void {
    const g = Math.max(p.gravity, 0.1);
    this.shared.uGravity.value = g;
    this.fluxPass.friction = p.friction;
    const wave = deriveWaveUniforms(p, this.data.waveDirection);
    this.shared.uWaveHeight.value = wave.height;
    this.shared.uWaveOmega.value = wave.omega;
    this.shared.uWaveK.value = wave.k;
    this.shared.uWaveDir.value.set(wave.dir[0], wave.dir[1]);
    this.shared.uWaveDir2.value.set(wave.dir2[0], wave.dir2[1]);
    this.shared.uRiverFlow.value = p.riverFlow;
    this.foamPass.setParams(p.foamStrength, p.foamDecay);
    const morph = Math.max(1, p.morphFactor);
    this.erosionEnabled = p.erosionEnabled;
    this.sedimentPass.setParams(p.riverSediment, morph);
    this.balancePass.setParams(p.riverSediment, morph, p.erosionEnabled);
    this.erosionPass.setParams({
      morph,
      erosionRate: p.erosionStrength,
      depositionRate: p.depositionStrength,
      capacity: p.sedimentCapacity,
      threshold: p.erosionThreshold,
      rockFactor: 1 / Math.max(p.bedrockResistance, 1),
      bedMax: BED_MAX_PER_STEP_240 * 240 * this.dt,
      slumpRate: p.slumpRate,
    });
  }

  /** ブラシによる水の追加・除去（rate [m/s]、0 で解除）。ステップ間で持続する */
  setBrushWater(x: number, z: number, radius: number, rate: number, hardness: number): void {
    this.depthPass.brushWater.set(x, z, rate === 0 ? 0 : radius, rate);
    this.depthPass.brushHardness = hardness;
  }

  clearBrushWater(): void {
    this.depthPass.brushWater.set(0, 0, 0, 0);
  }

  /** 波生成：次のステップで 1 回だけ水を盛り上げる */
  addImpulse(x: number, z: number, radius: number, height: number): void {
    this.depthPass.impulse.set(x, z, radius, height);
    this.impulsePending = true;
  }

  /** 物理ステップを count 回実行する */
  step(count = 1): void {
    if (count <= 0) return;
    const r = this.renderer;
    const s = this.state;
    this.withSimState(() => {
      for (let i = 0; i < count; i++) {
        this.shared.uTime.value = this.time + this.dt;
        this.fluxPass.run(r, s);
        this.depthPass.run(r, s);
        this.velocityPass.run(r, s);
        this.foamPass.run(r, s);
        if (this.erosionEnabled) {
          this.sedimentPass.runAdvect(r, s);
          this.erosionPass.runErosion(r, s);
          this.erosionPass.runTerrainUpdate(r, s);
          this.sedimentPass.runApply(r, s);
        }
        this.balancePass.run(r, s);
        if (this.impulsePending) {
          this.depthPass.impulse.set(0, 0, 0, 0);
          this.impulsePending = false;
        }
        this.time += this.dt;
        this.stepCount++;
      }
    });
  }

  /** 地形ブラシ（GPU 上で地形を編集） */
  applyTerrainBrush(mode: TerrainBrushMode, x: number, z: number, radius: number, amount: number, hardness: number): void {
    this.withSimState(() => this.brushPass.applyBrush(this.renderer, this.state, mode, x, z, radius, amount, hardness));
    this.terrainEditCount++;
  }

  /** ダム撤去などの矩形の地形変更 */
  flattenRect(x0: number, z0: number, x1: number, z1: number, height: number): void {
    this.withSimState(() => this.brushPass.flattenRect(this.renderer, this.state, x0, z0, x1, z1, height));
    this.terrainEditCount++;
  }

  get terrainTexture(): THREE.Texture {
    return this.state.terrain.read.texture;
  }

  get waterTexture(): THREE.Texture {
    return this.state.water.read.texture;
  }

  get velocityTexture(): THREE.Texture {
    return this.state.velocity.texture;
  }

  get fluxTexture(): THREE.Texture {
    return this.state.flux.read.texture;
  }

  dispose(): void {
    this.fluxPass.dispose();
    this.depthPass.dispose();
    this.velocityPass.dispose();
    this.foamPass.dispose();
    this.sedimentPass.dispose();
    this.erosionPass.dispose();
    this.balancePass.dispose();
    this.brushPass.dispose();
    this.copyPass.dispose();
    this.state.dispose();
  }
}
