// アプリケーション全体の組み立てとメインループ
import * as THREE from 'three';
import { createDefaultSettings, type Settings } from './Settings';
import { QUALITY_ORDER, QUALITY_PRESETS, WORLD_SIZE, cellSizeFor, estimateCfl, physicsDtFor, type QualityName } from './Config';
import { createRenderer, detectCapabilities, type GpuCapabilities } from '../core/Renderer';
import { FrameTimer, SimulationClock } from '../core/Clock';
import { GpuReadback } from '../core/GpuReadback';
import { ResourceManager } from '../core/ResourceManager';
import { WaterSimulation } from '../simulation/WaterSimulation';
import { computeBalance } from '../simulation/cpu/CpuReferenceSim';
import { generateTerrain, presetLabel } from '../terrain/TerrainPresets';
import { t, onLanguageChange } from '../i18n/i18n';
import type { TerrainData } from '../terrain/TerrainData';
import { TerrainMesh } from '../terrain/TerrainMesh';
import { WaterMesh } from '../water/WaterMesh';
import { ReflectionRenderer } from '../water/ReflectionRenderer';
import { PropMesh } from '../objects/PropMesh';
import { PixelArtRenderer } from '../rendering/PixelArtRenderer';
import { CameraController, ISO_PITCH } from '../rendering/CameraController';
import { createSceneUniforms, type SceneUniforms } from '../rendering/SceneUniforms';
import { WorldPicking } from '../interaction/WorldPicking';
import { InputController } from '../interaction/InputController';
import { BrushController } from '../interaction/BrushController';
import { FlowArrows, debugViewInfo, debugViewLegend } from '../debug/DebugRenderer';
import { PerformanceMonitor } from '../debug/PerformanceMonitor';
import { ControlPanel } from '../ui/ControlPanel';
import { StatusBar } from '../ui/StatusBar';
import { AnimalSystem } from '../objects/AnimalSystem';
import { SeaLifeSystem } from '../objects/SeaLifeSystem';
import { timeOfDayLook } from '../rendering/TimeOfDay';

/** グリッドに依存する GPU リソース一式（グリッド変更・リセット時に作り直す） */
interface World {
  data: TerrainData;
  sim: WaterSimulation;
  shared: SceneUniforms;
  scene: THREE.Scene;
  terrain: TerrainMesh;
  water: WaterMesh;
  props: PropMesh;
  animals: AnimalSystem;
  seaLife: SeaLifeSystem;
  arrows: FlowArrows;
  picking: WorldPicking;
  resources: ResourceManager;
  initialWater: number;
  sedimentBaseline: number | null;
  sedimentEditCount: number;
}

export interface AppStats {
  fps: number;
  frameMs: number;
  physicsHz: number;
  stepCount: number;
  simTime: number;
  totalWater: number;
  waterError: number;
  totalSediment: number;
  suspended: number;
  sedimentError: number;
  maxDepth: number;
  maxSpeed: number;
  finite: boolean;
  seaFlux: number;
  riverFlux: number;
  otherFlux: number;
  readbackTime: number;
}

export class Application {
  readonly settings: Settings;
  readonly renderer: THREE.WebGLRenderer;
  readonly caps: GpuCapabilities;
  private readonly canvas: HTMLCanvasElement;
  private readonly pixel = new PixelArtRenderer();
  private readonly reflection = new ReflectionRenderer(640, 360);
  private readonly camera = new CameraController();
  private readonly clock: SimulationClock;
  private readonly timer = new FrameTimer();
  private readonly perf = new PerformanceMonitor();
  private readonly readback: GpuReadback;
  private readonly panel: ControlPanel;
  private readonly status: StatusBar;
  private readonly brush: BrushController;
  private readonly input: InputController;
  private world!: World;
  private pendingSteps = 0;
  private readbackTimer = 0;
  private running = false;
  private contextLost = false;
  private statusMessage = '';
  private statusTimer = 0;
  private lastCameraMode = '';
  private rafId = 0;
  readonly stats: AppStats = {
    fps: 0,
    frameMs: 0,
    physicsHz: 0,
    stepCount: 0,
    simTime: 0,
    totalWater: 0,
    waterError: 0,
    totalSediment: 0,
    suspended: 0,
    sedimentError: 0,
    maxDepth: 0,
    maxSpeed: 0,
    finite: true,
    seaFlux: 0,
    riverFlux: 0,
    otherFlux: 0,
    readbackTime: -1,
  };

  constructor(canvas: HTMLCanvasElement, panelRoot: HTMLElement, statusRoot: HTMLElement) {
    this.canvas = canvas;
    this.settings = createDefaultSettings();
    this.renderer = createRenderer(canvas);
    this.renderer.autoClear = false;
    this.caps = detectCapabilities(this.renderer);
    this.readback = new GpuReadback(this.renderer);
    this.chooseInitialQuality();
    this.clock = new SimulationClock(physicsDtFor(this.settings.simulation.substeps), this.settings.simulation.maxStepsPerFrame);
    this.status = new StatusBar(statusRoot);
    this.panel = new ControlPanel(panelRoot, this.settings, {
      togglePlay: () => {
        this.settings.simulation.playing = !this.settings.simulation.playing;
        this.panel.refresh();
      },
      step: () => {
        this.pendingSteps += this.settings.simulation.substeps;
      },
      reset: () => this.rebuild(false),
      regenerate: () => this.rebuild(false),
      removeDam: () => this.removeDam(),
      setGrid: (g) => {
        this.settings.simulation.grid = g;
        this.rebuild(true);
      },
      setQuality: (q) => this.applyQuality(q, false),
      resetCamera: () => this.resetCamera(),
      settingsChanged: () => this.panel.refresh(),
    });
    this.brush = new BrushController(this.settings, (x, y) => this.screenToWorld(x, y));
    this.input = new InputController(canvas, this.camera, this.brush);
    this.buildWorld();
    this.resetCamera();
    this.panel.refresh();
    for (const w of this.caps.warnings) this.flash(t(w), 10);
    // 表示言語が変わったら設定パネルを作り直す（ステータスバーは毎フレーム書き直すので自動で追従する）
    onLanguageChange(() => this.panel.rebuild());
    canvas.addEventListener('webglcontextlost', this.onContextLost, false);
    canvas.addEventListener('webglcontextrestored', this.onContextRestored, false);
  }

  /** 端末に合わせて初期品質を決める（スマートフォンや HalfFloat 環境では軽くする） */
  private chooseInitialQuality(): void {
    const coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
    const small = Math.min(window.innerWidth, window.innerHeight) < 600;
    let q: QualityName = 'high';
    if (coarse || small || this.caps.stateTypeName !== 'Float32') q = 'medium';
    this.applyQuality(q, true);
  }

  private applyQuality(q: QualityName, initial: boolean): void {
    const p = QUALITY_PRESETS[q];
    this.settings.simulation.quality = q;
    this.settings.rendering.resolutionHeight = p.renderHeight;
    const gridChanged = this.settings.simulation.grid !== p.grid;
    this.settings.simulation.grid = p.grid;
    if (!initial) {
      if (gridChanged) this.rebuild(true);
      this.panel.refresh();
    }
  }

  private flash(message: string, seconds = 4): void {
    this.statusMessage = message;
    this.statusTimer = seconds;
  }

  // ---------------------------------------------------------------- ワールドの構築
  private buildWorld(): void {
    const s = this.settings;
    const grid = s.simulation.grid;
    const cell = cellSizeFor(grid);
    const data = generateTerrain(s.terrain.preset, grid, { seed: s.terrain.seed, beachSlope: s.terrain.beachSlope, roughness: s.terrain.roughness });
    const resources = new ResourceManager();
    const sim = resources.track(new WaterSimulation(this.renderer, this.caps.stateType, data, physicsDtFor(s.simulation.substeps)));
    const shared = createSceneUniforms(grid, cell);
    const scene = new THREE.Scene();
    const terrain = resources.track(new TerrainMesh(grid, cell, shared));
    const water = resources.track(new WaterMesh(grid, cell, shared));
    const props = resources.track(new PropMesh(data, shared));
    const arrows = resources.track(new FlowArrows(grid, cell, shared));
    scene.add(terrain.group, props.mesh, water.group, arrows.mesh);
    const surface = new Float32Array(grid * grid);
    for (let k = 0; k < surface.length; k++) surface[k] = data.height[k] + data.water[k];
    const picking = new WorldPicking(grid, cell, surface);
    picking.setInitial(data.height, data.water);
    const animals = resources.track(new AnimalSystem(data, picking, shared, s.terrain.seed));
    const seaLife = resources.track(new SeaLifeSystem(data, picking, shared, s.terrain.seed));
    // イルカの着水はシミュレーションへの水の盛り上がりとして加える（波紋と泡は物理から生まれる）
    seaLife.onSplash = (x, z, size) => sim.addImpulse(x, z, size, 0.16 * size);
    scene.add(animals.group, seaLife.group);
    let initialWater = 0;
    for (let k = 0; k < data.water.length; k++) initialWater += data.water[k];
    initialWater *= cell * cell;
    this.world = {
      data,
      sim,
      shared,
      scene,
      terrain,
      water,
      props,
      animals,
      seaLife,
      arrows,
      picking,
      resources,
      initialWater,
      sedimentBaseline: null,
      sedimentEditCount: sim.terrainEditCount,
    };
    let bed = 0;
    for (let k = 0; k < data.height.length; k++) bed += data.height[k];
    this.world.sedimentBaseline = bed * cell * cell;
    this.clock.reset();
    this.readbackTimer = 0.3;
    this.stats.readbackTime = -1;
    this.perf.resetDegradeTimer();
  }

  /** リセット（keepCamera = true ならカメラ位置を維持） */
  private rebuild(keepCamera: boolean): void {
    this.world.resources.disposeAll();
    this.buildWorld();
    if (!keepCamera) this.resetCamera();
    this.panel.refresh();
    this.flash(t('flash.generated', { preset: presetLabel(this.settings.terrain.preset), seed: this.settings.terrain.seed, grid: this.settings.simulation.grid }));
  }

  private resetCamera(): void {
    const data = this.world.data;
    // 海側から陸を見る：海境界（N=−Z, E=+X, S=+Z, W=−X）の外向き方向の平均にカメラを置き、
    // 少し斜めにずらして奥行きを出す。海が全周（島）や無い場合は南西寄りから
    const [n, e, so, wst] = data.seaEdges;
    const sx = e - wst;
    const sz = so - n;
    const base = Math.hypot(sx, sz) > 0.1 ? Math.atan2(sx, sz) : (200 * Math.PI) / 180;
    this.camera.yaw = base + (28 * Math.PI) / 180;
    // 注視点は海側へ寄せて、手前に浅瀬（魚やサンゴ）が見えるようにする
    const toSea = Math.hypot(sx, sz) > 0.1 ? 6 : 0;
    this.camera.focus(data.focus.x + Math.sin(base) * toSea, data.focus.z + Math.cos(base) * toSea);
    this.camera.orthoHeight = 23;
    this.camera.distance = 30;
    this.camera.pitch = this.settings.rendering.cameraMode === 'topDown' ? Math.PI / 2 : ISO_PITCH;
    this.camera.setMode(this.settings.rendering.cameraMode);
  }

  private removeDam(): void {
    const dam = this.world.data.dam;
    if (!dam) {
      this.flash(t('flash.noDam'));
      return;
    }
    this.world.sim.flattenRect(dam.x0, dam.z0, dam.x1, dam.z1, dam.floor);
    this.flash(t('flash.damRemoved'));
  }

  /** キャンバス上の CSS 座標 → ワールド座標 */
  private screenToWorld(x: number, y: number): THREE.Vector3 | null {
    const dpr = this.canvas.width / Math.max(this.canvas.clientWidth, 1);
    const px = x * dpr;
    const py = this.canvas.height - y * dpr; // 下原点
    const v = this.pixel.layout.viewport;
    const nx = ((px - v.x) / v.w) * 2 - 1;
    const ny = ((py - v.y) / v.h) * 2 - 1;
    if (Math.abs(nx) > 1 || Math.abs(ny) > 1) return null;
    return this.world.picking.pick(nx, ny, this.camera.camera);
  }

  // ---------------------------------------------------------------- メインループ
  start(): void {
    if (this.running) return;
    this.running = true;
    this.timer.reset();
    const loop = (t: number) => {
      if (!this.running) return;
      this.rafId = requestAnimationFrame(loop);
      this.frame(t);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.rafId);
  }

  private resize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const w = Math.max(1, Math.floor(this.canvas.clientWidth * dpr));
    const h = Math.max(1, Math.floor(this.canvas.clientHeight * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) this.renderer.setSize(w, h, false);
    this.pixel.resize(w, h, this.settings.rendering.resolutionHeight);
    const L = this.pixel.layout;
    if (this.reflection.target.width !== L.width || this.reflection.target.height !== L.height) this.reflection.setSize(L.width, L.height);
  }

  private frame(nowMs: number): void {
    if (this.contextLost) return;
    const dt = this.timer.tick(nowMs);
    const s = this.settings;
    const w = this.world;
    this.resize();
    const L = this.pixel.layout;

    // 物理パラメーター
    const dtPhys = physicsDtFor(s.simulation.substeps);
    if (dtPhys !== w.sim.dt) {
      w.sim.setDt(dtPhys);
      this.clock.dt = dtPhys;
    }
    this.clock.maxStepsPerFrame = s.simulation.maxStepsPerFrame;
    this.clock.speed = s.simulation.speed;
    w.sim.setParams(s.sim);

    // カメラ
    if (this.lastCameraMode !== s.rendering.cameraMode) {
      this.camera.setMode(s.rendering.cameraMode);
      this.lastCameraMode = s.rendering.cameraMode;
    }
    this.input.touchMode = s.rendering.touchMode;
    this.camera.update(L.width, L.height, true);

    // ブラシ → シミュレーション入力
    this.brush.update(w.sim, dt, s.simulation.playing || this.pendingSteps > 0);

    // 固定タイムステップで物理を進める
    let steps = 0;
    if (s.simulation.playing) steps = this.clock.advance(dt);
    steps += this.pendingSteps;
    this.pendingSteps = 0;
    w.sim.step(steps);

    // 描画用 uniform
    const u = w.shared;
    u.uTerrain.value = w.sim.terrainTexture;
    u.uWater.value = w.sim.waterTexture;
    u.uVelocity.value = w.sim.velocityTexture;
    u.uTime.value = nowMs / 1000;
    u.uPixelWorld.value = this.camera.worldPerPixel;
    u.uShowGrid.value = s.rendering.showGrid ? 1 : 0;
    u.uMorph.value = s.sim.morphFactor;
    u.uBrushHardness.value = this.brush.hardness;
    const bp = this.brush.position;
    if (bp) u.uBrushCursor.value.set(bp.x, bp.z, s.brush.radius, 1);
    else u.uBrushCursor.value.w = 0;

    {
      const look = timeOfDayLook(s.rendering.timeOfDay);
      u.uLightDir.value.copy(look.lightDir);
      u.uSkyColor.value.copy(look.skyReflect);
      u.uSunColor.value.copy(look.sun);
    }
    const view = debugViewInfo(s.debug.view);
    w.terrain.setDebug(view.mode, new THREE.Vector4(view.range[0], view.range[1], 1, 0));
    const finalView = view.mode === 0;
    w.water.group.visible = finalView;
    w.props.mesh.visible = finalView;
    w.animals.group.visible = finalView;
    w.seaLife.group.visible = finalView;
    const lifeDt = s.simulation.playing ? dt * s.simulation.speed : 0;
    w.animals.update(lifeDt, this.brush.position, this.brush.active);
    w.seaLife.update(lifeDt, this.brush.position, this.brush.active);
    w.arrows.mesh.visible = view.arrows;
    w.terrain.setWireframe(s.rendering.wireframe);
    w.water.setWireframe(s.rendering.wireframe);

    const cam = this.camera.camera;
    const wu = w.water.uniforms;
    wu.uTransparency.value = s.rendering.transparency;
    wu.uBanded.value = s.rendering.waterStyle === 'banded' ? 1 : 0;
    cam.getWorldDirection(wu.uViewDir.value).negate();
    cam.getWorldPosition(wu.uCameraPos.value);
    wu.uPerspective.value = this.camera.isOrtho ? 0 : 1;

    // 平面反射（トップダウンでは省略）
    const reflect = s.rendering.reflection && this.camera.reflectionUseful && finalView;
    wu.uReflEnabled.value = reflect ? 1 : 0;
    if (reflect) this.reflection.render(this.renderer, w.scene, cam, [w.water.group, w.arrows.mesh], u, wu);

    // 時間帯：光の向き・空の色・色調
    const look = timeOfDayLook(s.rendering.timeOfDay);
    this.pixel.setLook(look, nowMs / 1000, this.camera.yaw, finalView);
    this.pixel.setColorOptions(s.rendering.quantization, s.rendering.dithering);
    this.pixel.render(this.renderer, w.scene, cam);

    // 計測・読み戻し・UI
    this.perf.frame(dt, steps);
    this.scheduleReadback(dt);
    if (s.simulation.autoQuality && s.simulation.playing && this.perf.shouldDegrade(dt, this.clock.saturated)) this.degradeQuality();
    this.updateUi(dt);
  }

  private degradeQuality(): void {
    const s = this.settings;
    // まず描画解像度、次に物理グリッドを下げる
    if (s.rendering.resolutionHeight === 0 || s.rendering.resolutionHeight > 360) {
      s.rendering.resolutionHeight = 360;
      this.flash(t('flash.degradeRes'), 6);
    } else {
      const idx = QUALITY_ORDER.indexOf(s.simulation.quality);
      if (idx <= 0) return;
      const next = QUALITY_ORDER[idx - 1];
      this.applyQuality(next, false);
      this.flash(t('flash.degradeQuality', { quality: t(`quality.${next}`) }), 8);
    }
    this.panel.refresh();
  }

  private scheduleReadback(dt: number): void {
    this.readbackTimer -= dt;
    if (this.readbackTimer > 0 || this.readback.busy || !this.readback.available) return;
    this.readbackTimer = this.settings.debug.readbackInterval;
    const w = this.world;
    const st = w.sim.state;
    const targets = [
      { key: 'terrain', target: st.terrain.read },
      { key: 'water', target: st.water.read },
    ];
    if (this.settings.debug.stats) {
      targets.push({ key: 'velocity', target: st.velocity }, { key: 'accum', target: st.accum.read });
    }
    const simTime = w.sim.time;
    const editCount = w.sim.terrainEditCount;
    void this.readback.read(targets).then((res) => {
      if (!res || this.world !== w) return;
      const terrain = res.get('terrain');
      const water = res.get('water');
      if (!terrain || !water) return;
      w.picking.updateFromState(terrain, water, simTime);
      const accum = res.get('accum') ?? null;
      const vel = res.get('velocity');
      if (!accum) return;
      const b = computeBalance(w.sim.grid, w.sim.cell, terrain, water, accum);
      const st2 = this.stats;
      st2.totalWater = b.water;
      st2.waterError = b.water - (w.initialWater + b.sea + b.river + b.other);
      st2.seaFlux = b.sea;
      st2.riverFlux = b.river;
      st2.otherFlux = b.other;
      st2.suspended = b.suspended / Math.max(this.settings.sim.morphFactor, 1);
      const sediment = b.bed + b.suspended - b.riverSediment;
      if (editCount !== w.sedimentEditCount) {
        // ブラシで地形を編集したら土砂収支の基準を取り直す
        w.sedimentBaseline = sediment;
        w.sedimentEditCount = editCount;
      }
      st2.totalSediment = b.bed + b.suspended;
      st2.sedimentError = w.sedimentBaseline === null ? 0 : sediment - w.sedimentBaseline;
      st2.maxDepth = b.maxDepth;
      st2.finite = b.finite;
      let maxSpeed = 0;
      if (vel) {
        for (let k = 0; k < vel.length; k += 4) {
          const sp = Math.hypot(vel[k], vel[k + 1]);
          if (sp > maxSpeed) maxSpeed = sp;
        }
      }
      st2.maxSpeed = maxSpeed;
      st2.readbackTime = simTime;
    });
  }

  private updateUi(dt: number): void {
    const s = this.settings;
    const w = this.world;
    const st = this.stats;
    st.fps = this.perf.fps;
    st.frameMs = this.perf.frameMs;
    st.physicsHz = this.perf.physicsHz;
    st.stepCount = w.sim.stepCount;
    st.simTime = w.sim.time;
    const L = this.pixel.layout;
    const dtPhys = w.sim.dt;
    const cfl = estimateCfl(dtPhys, w.sim.cell, st.maxSpeed, Math.max(st.maxDepth, 0), s.sim.gravity);
    const p = this.panel;
    p.setStat('fps', st.fps.toFixed(1));
    p.setStat('frame', `${st.frameMs.toFixed(2)} ms`);
    p.setStat('steps', t('stat.stepsValue', { n: this.perf.stepsLastFrame, total: st.stepCount }));
    p.setStat('physics', `${st.physicsHz.toFixed(0)} Hz / ${(dtPhys * 1000).toFixed(2)} ms`);
    p.setStat('cfl', st.readbackTime >= 0 ? cfl.toFixed(3) : t('stat.waiting'));
    p.setStat('grid', `${w.sim.grid} × ${w.sim.grid} (${w.sim.cell.toFixed(3)} m)`);
    p.setStat('render', `${L.width} × ${L.height} ×${L.scale}`);
    if (s.debug.stats && st.readbackTime >= 0) {
      p.setStat('water', `${st.totalWater.toFixed(2)} m³`);
      p.setStat('waterBalance', `${st.waterError.toExponential(2)} m³ (${((100 * st.waterError) / Math.max(st.totalWater, 1e-6)).toFixed(4)}%)`);
      p.setStat('sources', `${st.seaFlux.toFixed(1)} / ${st.riverFlux.toFixed(1)} / ${st.otherFlux.toFixed(1)} m³`);
      p.setStat('sediment', t('stat.sedimentValue', { bed: st.totalSediment.toFixed(1), sus: st.suspended.toFixed(3) }));
      p.setStat('sedBalance', `${st.sedimentError.toExponential(2)} m³`);
      p.setStat('depth', `${st.maxDepth.toFixed(2)} m / ${st.maxSpeed.toFixed(2)} m/s${st.finite ? '' : ' (NaN!)'}`);
    } else if (!s.debug.stats) {
      for (const k of ['water', 'waterBalance', 'sources', 'sediment', 'sedBalance', 'depth']) p.setStat(k, t('stat.disabled'));
    }
    p.setStat('gpu', this.caps.gpuName);
    p.setStat('format', `${this.caps.stateTypeName} (FBO ${this.caps.floatFramebufferComplete ? 'OK' : 'NG'})`);
    p.setStat(
      'ext',
      Object.entries(this.caps.extensions)
        .map(([k, v]) => `${k.replace(/^(EXT_|OES_|WEBGL_)/, '')}:${v ? '✓' : '✗'}`)
        .join(' '),
    );

    const sb = this.status;
    sb.set('fps', `FPS ${st.fps.toFixed(0)}`);
    sb.set('gpu', `GPU ${this.caps.stateTypeName}`, this.caps.stateTypeName !== 'Float32');
    sb.set('grid', `Grid ${w.sim.grid}² / Render ${L.width}×${L.height}`);
    const slow = this.clock.saturated;
    sb.set('physics', t('status.physics', { hz: st.physicsHz.toFixed(0), target: Math.round((1 / dtPhys) * s.simulation.speed) }) + (slow ? t('status.slow') : ''), slow);
    this.statusTimer -= dt;
    let msg = this.statusTimer > 0 ? this.statusMessage : '';
    if (!msg) {
      const view = debugViewInfo(s.debug.view);
      const legend = debugViewLegend(view);
      const erosion = s.sim.erosionEnabled ? t('status.erosionOn', { m: s.sim.morphFactor }) : t('status.erosionOff');
      msg = `${s.simulation.playing ? '▶' : '⏸'} t=${w.sim.time.toFixed(1)} s · ${presetLabel(s.terrain.preset)} · ${erosion}${legend ? ` · ${legend}` : ''}`;
    }
    sb.set('status', msg);
  }

  // ---------------------------------------------------------------- WebGL コンテキストロスト
  private onContextLost = (e: Event): void => {
    e.preventDefault();
    this.contextLost = true;
    this.flash(t('flash.contextLost'), 999);
  };

  private onContextRestored = (): void => {
    // GPU 上の状態は失われるので、現在の設定でワールドを作り直す
    this.contextLost = false;
    this.world.resources.disposeAll();
    this.buildWorld();
    this.timer.reset();
    this.flash(t('flash.contextRestored'), 6);
  };

  /** 検証用：ワールド座標から見た状態 */
  get simulation(): WaterSimulation {
    return this.world.sim;
  }

  get terrainData(): TerrainData {
    return this.world.data;
  }

  get worldSize(): number {
    return WORLD_SIZE;
  }

  dispose(): void {
    this.stop();
    this.input.dispose();
    this.world.resources.disposeAll();
    this.pixel.dispose();
    this.reflection.dispose();
    this.readback.dispose();
    this.renderer.dispose();
  }
}
