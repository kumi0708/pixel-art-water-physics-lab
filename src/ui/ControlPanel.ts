// 右側の設定パネル（技術検証用ダッシュボード）。DOM を直接組み立てる。
import type { BrushMode, CameraMode, DebugView, PresetName, Settings, TimeOfDay } from '../app/Settings';
import { GRID_SIZES, MORPH_FACTORS, QUALITY_ORDER, QUALITY_PRESETS, RESOLUTION_MODES, type QualityName } from '../app/Config';
import { PRESET_DESCRIPTIONS, PRESET_LABELS } from '../terrain/TerrainPresets';
import { DEBUG_VIEWS } from '../debug/DebugRenderer';

export interface PanelActions {
  togglePlay(): void;
  step(): void;
  reset(): void;
  regenerate(): void;
  removeDam(): void;
  setGrid(grid: number): void;
  setQuality(q: QualityName): void;
  resetCamera(): void;
  settingsChanged(): void;
}

type Updater = () => void;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export class ControlPanel {
  readonly root: HTMLElement;
  private readonly s: Settings;
  private readonly actions: PanelActions;
  private readonly updaters: Updater[] = [];
  private readonly statEls = new Map<string, HTMLElement>();
  private playButton!: HTMLButtonElement;
  private damButton!: HTMLButtonElement;
  private presetInfo!: HTMLElement;

  constructor(root: HTMLElement, settings: Settings, actions: PanelActions) {
    this.root = root;
    this.s = settings;
    this.actions = actions;
    root.innerHTML = '';
    this.buildSimulation();
    this.buildWater();
    this.buildTerrain();
    this.buildErosion();
    this.buildRendering();
    this.buildDebug();
    // パネル上の入力がワールドへ伝わらないようにする
    for (const type of ['pointerdown', 'wheel', 'contextmenu']) root.addEventListener(type, (e) => e.stopPropagation());
  }

  private section(title: string, open = true): HTMLElement {
    const d = el('details', 'section');
    d.open = open;
    d.appendChild(el('summary', undefined, title));
    const body = el('div', 'section-body');
    d.appendChild(body);
    this.root.appendChild(d);
    return body;
  }

  private row(parent: HTMLElement, label: string, control: HTMLElement, valueEl?: HTMLElement): void {
    const r = el('label', 'row');
    r.appendChild(el('span', 'row-label', label));
    r.appendChild(control);
    if (valueEl) r.appendChild(valueEl);
    parent.appendChild(r);
  }

  private slider(
    parent: HTMLElement,
    label: string,
    opts: { min: number; max: number; step: number; get: () => number; set: (v: number) => void; fmt?: (v: number) => string; onCommit?: () => void },
  ): void {
    const input = el('input');
    input.type = 'range';
    input.min = String(opts.min);
    input.max = String(opts.max);
    input.step = String(opts.step);
    const value = el('span', 'row-value');
    const fmt = opts.fmt ?? ((v: number) => v.toFixed(2));
    const update = () => {
      input.value = String(opts.get());
      value.textContent = fmt(opts.get());
    };
    input.addEventListener('input', () => {
      opts.set(parseFloat(input.value));
      value.textContent = fmt(opts.get());
      this.actions.settingsChanged();
    });
    if (opts.onCommit) input.addEventListener('change', () => opts.onCommit?.());
    this.updaters.push(update);
    update();
    this.row(parent, label, input, value);
  }

  private select<T extends string | number>(parent: HTMLElement, label: string, options: { value: T; label: string }[], get: () => T, set: (v: T) => void): HTMLSelectElement {
    const sel = el('select');
    for (const o of options) {
      const opt = el('option', undefined, o.label);
      opt.value = String(o.value);
      sel.appendChild(opt);
    }
    const update = () => {
      sel.value = String(get());
    };
    sel.addEventListener('change', () => {
      const raw = sel.value;
      const match = options.find((o) => String(o.value) === raw);
      if (match) set(match.value);
      this.actions.settingsChanged();
    });
    this.updaters.push(update);
    update();
    this.row(parent, label, sel);
    return sel;
  }

  private checkbox(parent: HTMLElement, label: string, get: () => boolean, set: (v: boolean) => void): void {
    const input = el('input');
    input.type = 'checkbox';
    const update = () => {
      input.checked = get();
    };
    input.addEventListener('change', () => {
      set(input.checked);
      this.actions.settingsChanged();
    });
    this.updaters.push(update);
    update();
    this.row(parent, label, input);
  }

  private buttons(parent: HTMLElement, defs: { label: string; onClick: () => void; title?: string }[]): HTMLButtonElement[] {
    const wrap = el('div', 'buttons');
    const out: HTMLButtonElement[] = [];
    for (const d of defs) {
      const b = el('button', undefined, d.label);
      b.type = 'button';
      if (d.title) b.title = d.title;
      b.addEventListener('click', d.onClick);
      wrap.appendChild(b);
      out.push(b);
    }
    parent.appendChild(wrap);
    return out;
  }

  private stat(parent: HTMLElement, key: string, label: string): void {
    const r = el('div', 'stat');
    r.appendChild(el('span', 'stat-label', label));
    const v = el('span', 'stat-value', '–');
    r.appendChild(v);
    parent.appendChild(r);
    this.statEls.set(key, v);
  }

  private buildSimulation(): void {
    const s = this.s;
    const body = this.section('Simulation');
    const [play] = this.buttons(body, [
      { label: 'Pause', onClick: () => this.actions.togglePlay() },
      { label: 'Step', onClick: () => this.actions.step(), title: '物理を 1 ティック（substeps 回）進める' },
      { label: 'Reset', onClick: () => this.actions.reset(), title: '現在のプリセットとシードで初期状態に戻す' },
    ]);
    this.playButton = play;
    this.slider(body, 'Simulation Speed', { min: 0.1, max: 4, step: 0.05, get: () => s.simulation.speed, set: (v) => (s.simulation.speed = v), fmt: (v) => `${v.toFixed(2)}×` });
    this.select(
      body,
      'Quality',
      QUALITY_ORDER.map((q) => ({ value: q, label: QUALITY_PRESETS[q].label })),
      () => s.simulation.quality,
      (v) => this.actions.setQuality(v),
    );
    this.select(
      body,
      'Grid Resolution',
      GRID_SIZES.map((g) => ({ value: g, label: `${g} × ${g}（セル ${(38.4 / g).toFixed(3)} m）` })),
      () => s.simulation.grid,
      (v) => this.actions.setGrid(v),
    );
    this.slider(body, 'Physics Substeps', {
      min: 1,
      max: 8,
      step: 1,
      get: () => s.simulation.substeps,
      set: (v) => (s.simulation.substeps = Math.round(v)),
      fmt: (v) => `${v}（${Math.round(60 * v)} Hz）`,
    });
    this.slider(body, 'Max Steps / Frame', { min: 2, max: 32, step: 1, get: () => s.simulation.maxStepsPerFrame, set: (v) => (s.simulation.maxStepsPerFrame = Math.round(v)), fmt: (v) => String(v) });
    this.checkbox(body, 'Auto Quality', () => s.simulation.autoQuality, (v) => (s.simulation.autoQuality = v));
  }

  private buildWater(): void {
    const p = this.s.sim;
    const body = this.section('Water');
    this.slider(body, 'Wave Height', { min: 0, max: 1.2, step: 0.01, get: () => p.waveHeight, set: (v) => (p.waveHeight = v), fmt: (v) => `${v.toFixed(2)} m` });
    this.slider(body, 'Wave Frequency', { min: 0.05, max: 0.8, step: 0.01, get: () => p.waveFrequency, set: (v) => (p.waveFrequency = v), fmt: (v) => `${v.toFixed(2)} Hz（${(1 / v).toFixed(1)} s）` });
    this.slider(body, 'Wave Direction', { min: -60, max: 60, step: 1, get: () => p.waveDirectionOffset, set: (v) => (p.waveDirectionOffset = v), fmt: (v) => `${v.toFixed(0)}°` });
    this.slider(body, 'Gravity', { min: 1, max: 20, step: 0.01, get: () => p.gravity, set: (v) => (p.gravity = v), fmt: (v) => `${v.toFixed(2)} m/s²` });
    this.slider(body, 'Friction', { min: 0, max: 3, step: 0.01, get: () => p.friction, set: (v) => (p.friction = v), fmt: (v) => `${v.toFixed(2)}×` });
    this.slider(body, 'Water Source Strength', { min: 0.1, max: 6, step: 0.1, get: () => this.s.water.waterSourceStrength, set: (v) => (this.s.water.waterSourceStrength = v), fmt: (v) => `${v.toFixed(1)} m/s` });
    this.slider(body, 'River Flow', { min: 0, max: 4, step: 0.05, get: () => p.riverFlow, set: (v) => (p.riverFlow = v), fmt: (v) => `${v.toFixed(2)}×` });
    this.slider(body, 'Foam Strength', { min: 0, max: 3, step: 0.05, get: () => p.foamStrength, set: (v) => (p.foamStrength = v) });
    this.slider(body, 'Foam Decay', { min: 0.2, max: 10, step: 0.1, get: () => p.foamDecay, set: (v) => (p.foamDecay = v), fmt: (v) => `${v.toFixed(1)} s` });
  }

  private buildTerrain(): void {
    const t = this.s.terrain;
    const b = this.s.brush;
    const body = this.section('Terrain');
    this.select(
      body,
      'Terrain Preset',
      (Object.keys(PRESET_LABELS) as PresetName[]).map((k) => ({ value: k, label: PRESET_LABELS[k] })),
      () => t.preset,
      (v) => {
        t.preset = v;
        this.actions.regenerate();
      },
    );
    this.presetInfo = el('div', 'note');
    body.appendChild(this.presetInfo);
    this.updaters.push(() => {
      this.presetInfo.textContent = PRESET_DESCRIPTIONS[t.preset];
    });
    this.slider(body, 'Terrain Seed', { min: 1, max: 999, step: 1, get: () => t.seed, set: (v) => (t.seed = Math.round(v)), fmt: (v) => String(v), onCommit: () => this.actions.regenerate() });
    this.slider(body, 'Beach Slope', { min: 0.4, max: 2.5, step: 0.05, get: () => t.beachSlope, set: (v) => (t.beachSlope = v), fmt: (v) => `${v.toFixed(2)}×`, onCommit: () => this.actions.regenerate() });
    this.slider(body, 'Terrain Roughness', { min: 0, max: 2, step: 0.05, get: () => t.roughness, set: (v) => (t.roughness = v), fmt: (v) => `${v.toFixed(2)}×`, onCommit: () => this.actions.regenerate() });
    const [dam] = this.buttons(body, [
      { label: 'Remove Dam', onClick: () => this.actions.removeDam(), title: 'Dam Break プリセットのダムを撤去する' },
      { label: 'New Seed', onClick: () => { t.seed = 1 + Math.floor(Math.random() * 999); this.actions.regenerate(); } },
    ]);
    this.damButton = dam;
    const modes: { value: BrushMode; label: string }[] = [
      { value: 'addWater', label: 'Add Water' },
      { value: 'removeWater', label: 'Remove Water' },
      { value: 'raiseTerrain', label: 'Raise Terrain' },
      { value: 'lowerTerrain', label: 'Lower Terrain' },
      { value: 'smoothTerrain', label: 'Smooth Terrain' },
      { value: 'addRock', label: 'Add Rock' },
      { value: 'generateWave', label: 'Generate Wave' },
    ];
    this.select(body, 'Brush Mode', modes, () => b.mode, (v) => (b.mode = v));
    this.slider(body, 'Brush Radius', { min: 0.3, max: 6, step: 0.1, get: () => b.radius, set: (v) => (b.radius = v), fmt: (v) => `${v.toFixed(1)} m` });
    this.slider(body, 'Brush Strength', { min: 0.05, max: 1, step: 0.05, get: () => b.strength, set: (v) => (b.strength = v) });
    this.slider(body, 'Brush Falloff', { min: 0, max: 1, step: 0.05, get: () => b.falloff, set: (v) => (b.falloff = v) });
    this.select(
      body,
      'Touch Mode',
      [
        { value: 'brush', label: '1 本指 = ブラシ' },
        { value: 'camera', label: '1 本指 = 回転' },
      ],
      () => this.s.rendering.touchMode,
      (v) => (this.s.rendering.touchMode = v),
    );
  }

  private buildErosion(): void {
    const p = this.s.sim;
    const body = this.section('Erosion', false);
    this.checkbox(body, 'Enable Erosion', () => p.erosionEnabled, (v) => (p.erosionEnabled = v));
    this.slider(body, 'Erosion Strength', { min: 0, max: 5, step: 0.05, get: () => p.erosionStrength, set: (v) => (p.erosionStrength = v), fmt: (v) => `${v.toFixed(2)} /s` });
    this.slider(body, 'Deposition Strength', { min: 0, max: 5, step: 0.05, get: () => p.depositionStrength, set: (v) => (p.depositionStrength = v), fmt: (v) => `${v.toFixed(2)} /s` });
    this.slider(body, 'Sediment Capacity', { min: 0, max: 0.08, step: 0.001, get: () => p.sedimentCapacity, set: (v) => (p.sedimentCapacity = v), fmt: (v) => v.toFixed(3) });
    this.slider(body, 'Erosion Threshold', { min: 0.05, max: 1.5, step: 0.01, get: () => p.erosionThreshold, set: (v) => (p.erosionThreshold = v), fmt: (v) => `${v.toFixed(2)} m/s` });
    this.slider(body, 'Bedrock Resistance', { min: 10, max: 10000, step: 10, get: () => p.bedrockResistance, set: (v) => (p.bedrockResistance = v), fmt: (v) => `${v.toFixed(0)}×` });
    this.select(
      body,
      'Morphological Factor',
      MORPH_FACTORS.map((m) => ({ value: m, label: `${m}×` })),
      () => p.morphFactor,
      (v) => (p.morphFactor = v),
    );
  }

  private buildRendering(): void {
    const r = this.s.rendering;
    const body = this.section('Rendering', false);
    this.select(
      body,
      'Pixel Resolution',
      RESOLUTION_MODES.map((m) => ({ value: m.height, label: m.label })),
      () => r.resolutionHeight,
      (v) => (r.resolutionHeight = v),
    );
    const cams: { value: CameraMode; label: string }[] = [
      { value: 'isometric', label: 'Isometric' },
      { value: 'topDown', label: 'Top Down' },
      { value: 'perspective', label: 'Perspective' },
      { value: 'freeOrbit', label: 'Free Orbit' },
    ];
    this.select(body, 'Camera Mode', cams, () => r.cameraMode, (v) => (r.cameraMode = v));
    this.buttons(body, [{ label: 'Reset Camera', onClick: () => this.actions.resetCamera() }]);
    const times: { value: TimeOfDay; label: string }[] = [
      { value: 'morning', label: '朝（Morning）' },
      { value: 'noon', label: '昼（Noon）' },
      { value: 'sunset', label: '夕焼け（Sunset）' },
      { value: 'night', label: '夜（Night）' },
    ];
    this.select(body, 'Time of Day', times, () => r.timeOfDay, (v) => (r.timeOfDay = v));
    this.checkbox(body, 'Enable Reflection', () => r.reflection, (v) => (r.reflection = v));
    this.slider(body, 'Water Transparency', { min: 0, max: 1, step: 0.05, get: () => r.transparency, set: (v) => (r.transparency = v) });
    this.select(
      body,
      'Water Color',
      [
        { value: 'banded', label: '段階（ピクセルアート）' },
        { value: 'smooth', label: '連続グラデーション' },
      ],
      () => r.waterStyle,
      (v) => (r.waterStyle = v),
    );
    this.select(
      body,
      'Color Quantization',
      [
        { value: 0, label: 'Off' },
        { value: 32, label: '32 階調/ch' },
        { value: 16, label: '16 階調/ch' },
        { value: 8, label: '8 階調/ch' },
        { value: 4, label: '4 階調/ch' },
      ],
      () => r.quantization,
      (v) => (r.quantization = v),
    );
    this.checkbox(body, 'Dithering', () => r.dithering, (v) => (r.dithering = v));
    this.checkbox(body, 'Show Grid', () => r.showGrid, (v) => (r.showGrid = v));
    this.checkbox(body, 'Wireframe', () => r.wireframe, (v) => (r.wireframe = v));
  }

  private buildDebug(): void {
    const d = this.s.debug;
    const body = this.section('Debug', false);
    this.select(
      body,
      'View',
      DEBUG_VIEWS.map((v) => ({ value: v.id as DebugView, label: v.label })),
      () => d.view,
      (v) => (d.view = v),
    );
    this.checkbox(body, 'GPU Readback Stats', () => d.stats, (v) => (d.stats = v));
    this.slider(body, 'Readback Interval', { min: 0.25, max: 5, step: 0.25, get: () => d.readbackInterval, set: (v) => (d.readbackInterval = v), fmt: (v) => `${v.toFixed(2)} s` });
    for (const [k, l] of [
      ['fps', 'FPS'],
      ['frame', 'Frame Time'],
      ['steps', 'Physics Steps'],
      ['physics', 'Physics Rate / dt'],
      ['cfl', 'CFL（推定）'],
      ['grid', 'Simulation Resolution'],
      ['render', 'Render Resolution'],
      ['water', 'Total Water Volume'],
      ['waterBalance', 'Water Balance Error'],
      ['sources', 'Sea / River / Brush'],
      ['sediment', 'Total Sediment'],
      ['sedBalance', 'Sediment Balance Error'],
      ['depth', 'Max Depth / Speed'],
      ['gpu', 'GPU'],
      ['format', 'State Texture'],
      ['ext', 'WebGL Extensions'],
    ] as const) {
      this.stat(body, k, l);
    }
  }

  setStat(key: string, value: string): void {
    const e = this.statEls.get(key);
    if (e && e.textContent !== value) e.textContent = value;
  }

  /** 外部から設定が変わったときに表示を合わせる */
  refresh(): void {
    for (const u of this.updaters) u();
    this.playButton.textContent = this.s.simulation.playing ? 'Pause' : 'Play';
    this.damButton.disabled = this.s.terrain.preset !== 'damBreak';
  }
}
